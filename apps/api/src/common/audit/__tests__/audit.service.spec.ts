import { describe, expect, it, vi } from 'vitest';
import { REDACTED_MARKER } from '@tchoply/config';
import type { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit.service';

describe('AuditService (US-01.02 — NFR-SEC-003 / 005)', () => {
  it('enregistre un événement append-only en expurgeant tout secret des états avant/après', async () => {
    const createMock = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'aud-001',
      ...data
    }));
    const prisma = { auditEvent: { create: createMock } };
    const service = new AuditService(prisma as unknown as PrismaService);

    const event = await service.record({
      actorType: 'user',
      actorId: 'usr-1',
      action: 'settings.updated',
      entityType: 'instance_setting',
      entityId: 'set-1',
      afterState: {
        apiKey: 'sk-live_secretvalue123456',
        currency: 'USD'
      },
      reason: 'Mise à jour avec Bearer secret-token-value',
      correlationId: 'corr-audit-1'
    });

    expect((event.afterState as Record<string, unknown>).apiKey).toBe(REDACTED_MARKER);
    expect((event.afterState as Record<string, unknown>).currency).toBe('USD');
    expect(event.reason).not.toContain('secret-token-value');
  });
});
