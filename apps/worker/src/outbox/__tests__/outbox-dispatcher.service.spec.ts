import { describe, expect, it, vi } from 'vitest';
import type { OutboxService, StructuredLoggerService } from '@tchoply/api';
import type { WorkerConfig } from '@tchoply/config';
import type { DomainEventPublisher } from '../../queues/bullmq-event.publisher';
import { OutboxDispatcherService } from '../outbox-dispatcher.service';

interface FakeOutboxRow {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  schemaVersion: number;
  correlationId: string;
  status: 'pending' | 'processing' | 'published' | 'failed';
  attempts: number;
}

describe('OutboxDispatcherService (US-01.02 — survivance coupure Redis & DLQ)', () => {
  const baseConfig = {
    NODE_ENV: 'test',
    OUTBOX_BATCH_SIZE: 10,
    OUTBOX_MAX_ATTEMPTS: 2,
    OUTBOX_POLL_INTERVAL_MS: 1000
  } as WorkerConfig;

  const silentLogger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  } as unknown as StructuredLoggerService;

  it('conserve un événement lors d’une coupure Redis puis le publie au retour de Redis', async () => {
    const rows: FakeOutboxRow[] = [
      {
        id: 'evt-redis-outage-1',
        aggregateType: 'sales_order',
        aggregateId: 'ord-99',
        eventType: 'order.confirmed',
        schemaVersion: 1,
        correlationId: 'corr-99',
        status: 'pending',
        attempts: 0
      }
    ];

    const outbox = {
      fetchDueEvents: vi.fn(async () => rows.filter((r) => r.status === 'pending')),
      markProcessing: vi.fn(async (id: string) => {
        const row = rows.find((r) => r.id === id && r.status === 'pending');
        if (!row) return false;
        row.status = 'processing';
        row.attempts += 1;
        return true;
      }),
      markPublished: vi.fn(async (id: string) => {
        const row = rows.find((r) => r.id === id);
        if (row) row.status = 'published';
      }),
      markRetryOrFailed: vi.fn(async (id: string, attempts: number, maxAttempts: number) => {
        const row = rows.find((r) => r.id === id);
        if (!row) return 'failed';
        row.status = attempts >= maxAttempts ? 'failed' : 'pending';
        return row.status;
      })
    };

    let redisAvailable = false;
    const publisher: DomainEventPublisher = {
      enqueueDomainEvent: vi.fn(async () => {
        if (!redisAvailable) {
          throw new Error('ECONNREFUSED Redis');
        }
      }),
      enqueueDeadLetter: vi.fn(async () => undefined)
    };

    const dispatcher = new OutboxDispatcherService(
      outbox as unknown as OutboxService,
      publisher,
      silentLogger,
      baseConfig
    );

    // 1. Coupure Redis : l'événement reste conservé en statut pending pour reprise
    const duringOutage = await dispatcher.dispatchOnce();
    expect(duringOutage.requeued).toBe(1);
    expect(duringOutage.published).toBe(0);
    expect(rows[0]?.status).toBe('pending');

    // 2. Retour de Redis : le worker publie immédiatement l'événement conservé
    redisAvailable = true;
    const afterRecovery = await dispatcher.dispatchOnce();
    expect(afterRecovery.published).toBe(1);
    expect(rows[0]?.status).toBe('published');
  });

  it('bascule en DLQ lorsqu’un événement atteint le plafond de tentatives', async () => {
    const rows: FakeOutboxRow[] = [
      {
        id: 'evt-permanent-fail',
        aggregateType: 'media_asset',
        aggregateId: 'med-1',
        eventType: 'media.uploaded',
        schemaVersion: 1,
        correlationId: 'corr-dlq',
        status: 'pending',
        attempts: 1 // prochaine tentative = 2 == OUTBOX_MAX_ATTEMPTS
      }
    ];

    const outbox = {
      fetchDueEvents: vi.fn(async () => rows.filter((r) => r.status === 'pending')),
      markProcessing: vi.fn(async () => {
        rows[0]!.status = 'processing';
        rows[0]!.attempts += 1;
        return true;
      }),
      markPublished: vi.fn(),
      markRetryOrFailed: vi.fn(async () => {
        rows[0]!.status = 'failed';
        return 'failed' as const;
      })
    };

    const publisher: DomainEventPublisher = {
      enqueueDomainEvent: vi.fn(async () => {
        throw new Error('Permanent serialization failure');
      }),
      enqueueDeadLetter: vi.fn(async () => undefined)
    };

    const dispatcher = new OutboxDispatcherService(
      outbox as unknown as OutboxService,
      publisher,
      silentLogger,
      baseConfig
    );

    const result = await dispatcher.dispatchOnce();
    expect(result.failed).toBe(1);
    expect(publisher.enqueueDeadLetter).toHaveBeenCalledTimes(1);
  });
});
