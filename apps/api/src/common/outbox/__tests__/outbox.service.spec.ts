import { describe, expect, it, vi } from 'vitest';
import { REDACTED_MARKER } from '@tchoply/config';
import type { PrismaService } from '../../prisma/prisma.service';
import { OutboxService } from '../outbox.service';

describe('OutboxService (US-01.02)', () => {
  it('persiste l’événement transactionnellement et expurge les secrets du payload', async () => {
    const createMock = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'evt-001',
      ...data
    }));
    const prisma = { outboxEvent: { create: createMock } };
    const service = new OutboxService(prisma as unknown as PrismaService);

    const event = await service.enqueue({
      aggregateType: 'sales_order',
      aggregateId: 'ord-001',
      eventType: 'order.confirmed',
      payload: {
        orderId: 'ord-001',
        metaToken: 'EAA1234567890ABCDEFGHIJK'
      },
      correlationId: 'corr-001'
    });

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(event.status).toBe('pending');
    expect((event.payload as Record<string, unknown>).metaToken).toBe(REDACTED_MARKER);
  });

  it('applique un backoff exponentiel puis passe en failed au plafond de tentatives', async () => {
    const updateMock = vi.fn(async () => ({}));
    const prisma = { outboxEvent: { update: updateMock } };
    const service = new OutboxService(prisma as unknown as PrismaService);

    const statusRetry = await service.markRetryOrFailed('evt-1', 2, 5, 'Redis timeout');
    expect(statusRetry).toBe('pending');

    const statusFailed = await service.markRetryOrFailed('evt-1', 5, 5, 'Redis timeout');
    expect(statusFailed).toBe('failed');
  });
});
