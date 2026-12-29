import { describe, expect, it, vi } from 'vitest';
import { OpsObservabilityService } from '../ops-observability.service';

describe('OpsObservabilityService — Prometheus /metrics & Outbox/DLQ (Doc 08 §7.2)', () => {
  it('produit des métriques Prometheus valides sans aucune donnée métier sensible ni secret', async () => {
    const prisma = {
      outboxEvent: {
        groupBy: vi.fn().mockResolvedValue([
          { status: 'published', _count: { _all: 42 } },
          { status: 'failed', _count: { _all: 2 } }
        ])
      },
      message: { count: vi.fn().mockResolvedValue(1) },
      deliverySyncConflict: { count: vi.fn().mockResolvedValue(3) },
      userSession: { count: vi.fn().mockResolvedValue(7) },
      automationExecution: { count: vi.fn().mockResolvedValue(4) }
    };

    const svc = new OpsObservabilityService(prisma as never, { record: vi.fn() } as never, {} as never);
    const text = await svc.renderPrometheusMetrics();

    expect(text).toContain('tchoply_outbox_events_total{status="published"} 42');
    expect(text).toContain('tchoply_outbox_events_total{status="failed"} 2');
    expect(text).toContain('tchoply_failed_messages_total 1');
    expect(text).toContain('tchoply_open_sync_conflicts_total 3');
    expect(text).toContain('tchoply_active_sessions_total 7');
    expect(text).toContain('tchoply_pending_automations_total 4');
    expect(text).not.toMatch(/Bearer|sk-|password|SESSION_SECRET/i);
  });

  it('remet un événement outbox en échec dans la file pending et trace dans audit_event', async () => {
    const auditMock = { record: vi.fn().mockResolvedValue({}) };
    const prisma = {
      outboxEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'evt-dlq-1',
          eventType: 'order.confirmed',
          status: 'failed'
        }),
        update: vi.fn().mockResolvedValue({ id: 'evt-dlq-1', status: 'pending', attempts: 0 })
      }
    };

    const svc = new OpsObservabilityService(prisma as never, auditMock as never, {} as never);
    const res = await svc.retryOutboxEvent(
      'evt-dlq-1',
      {
        userId: 'u-admin',
        email: 'admin@test.invalid',
        fullName: 'Admin',
        sessionId: 's1',
        roleCodes: ['admin'],
        permissions: ['admin:manage:all']
      },
      'corr-ops-1'
    );

    expect(res.status).toBe('pending');
    expect(auditMock.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ops.outbox_event_retried', entityId: 'evt-dlq-1' })
    );
  });
});
