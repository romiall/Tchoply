import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service';
import { IdempotencyService } from '../idempotency.service';

interface MockRecord {
  id: string;
  scope: string;
  idempotencyKey: string;
  requestHash: string;
  status: 'in_progress' | 'completed' | 'failed';
  responseStatus: number | null;
  responseBody: unknown;
  expiresAt: Date;
}

function createFakePrisma() {
  const store = new Map<string, MockRecord>();

  return {
    store,
    idempotencyRecord: {
      findUnique: vi.fn(async ({ where }: { where: { scope_idempotencyKey: { scope: string; idempotencyKey: string } } }) => {
        const key = `${where.scope_idempotencyKey.scope}:${where.scope_idempotencyKey.idempotencyKey}`;
        return store.get(key) ?? null;
      }),
      upsert: vi.fn(async ({ where, create, update }: {
        where: { scope_idempotencyKey: { scope: string; idempotencyKey: string } };
        create: Omit<MockRecord, 'id' | 'responseStatus' | 'responseBody'>;
        update: Partial<MockRecord>;
      }) => {
        const key = `${where.scope_idempotencyKey.scope}:${where.scope_idempotencyKey.idempotencyKey}`;
        const existing = store.get(key);
        const rec: MockRecord = existing
          ? { ...existing, ...update }
          : {
              id: `rec-${store.size + 1}`,
              responseStatus: null,
              responseBody: null,
              ...create
            };
        store.set(key, rec);
        return rec;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockRecord> }) => {
        for (const [k, v] of store.entries()) {
          if (v.id === where.id) {
            const updated = { ...v, ...data };
            store.set(k, updated);
            return updated;
          }
        }
        throw new Error('Record not found');
      })
    }
  };
}

describe('IdempotencyService (US-01.02)', () => {
  it('rejoue le résultat initial sans réexécuter le cas d’usage pour une même clé et un même payload', async () => {
    const prisma = createFakePrisma();
    const service = new IdempotencyService(prisma as unknown as PrismaService);
    const handler = vi.fn(async () => ({ status: 201, body: { orderId: 'ord-001' } }));

    const first = await service.execute({
      scope: 'orders.confirm',
      idempotencyKey: 'key-123',
      requestPayload: { orderId: 'ord-001', revision: 1 },
      execute: handler
    });

    const second = await service.execute({
      scope: 'orders.confirm',
      idempotencyKey: 'key-123',
      requestPayload: { revision: 1, orderId: 'ord-001' }, // ordre des clés différent -> même empreinte
      execute: handler
    });

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.body).toEqual({ orderId: 'ord-001' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('rejette avec 409 IDEMPOTENCY_PAYLOAD_MISMATCH si la même clé est réutilisée avec un payload modifié', async () => {
    const prisma = createFakePrisma();
    const service = new IdempotencyService(prisma as unknown as PrismaService);

    await service.execute({
      scope: 'orders.confirm',
      idempotencyKey: 'key-456',
      requestPayload: { amount: 1000 },
      execute: async () => ({ status: 200, body: { ok: true } })
    });

    await expect(
      service.execute({
        scope: 'orders.confirm',
        idempotencyKey: 'key-456',
        requestPayload: { amount: 2500 },
        execute: async () => ({ status: 200, body: { ok: true } })
      })
    ).rejects.toThrow(ConflictException);
  });
});
