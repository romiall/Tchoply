import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { OrdersService } from '../../orders/orders.service';
import type { NumberingService } from '../../settings/numbering.service';
import { QuotesService } from '../quotes.service';

const SALES: AuthenticatedActor = {
  userId: 'usr-sales',
  email: 'sales@instance.invalid',
  fullName: 'Commercial',
  sessionId: 'sess-s',
  roleCodes: ['sales_rep'],
  permissions: ['orders:view:all', 'orders:create:all']
};

function createQuoteHarness(validUntil: Date) {
  let quote = {
    id: 'quo-1',
    quoteNumber: 'QUO-2026-000001',
    contactId: 'cnt-1',
    conversationId: null,
    assignedToId: SALES.userId,
    createdById: SALES.userId,
    status: 'sent',
    validUntil,
    deliveryZoneId: null,
    deliveryAddress: null,
    notes: null,
    totalMinor: 5000,
    lines: [{ variantId: 'var-1', locationId: null, quantity: 2, discountMinor: 200 }]
  };

  const prisma = {
    quote: {
      findUnique: vi.fn(async () => quote),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        quote = { ...quote, ...data } as typeof quote;
        return quote;
      })
    }
  } as unknown as PrismaService;

  const numbering = { allocateNextNumber: vi.fn(async () => 'QUO-2026-000001') } as unknown as NumberingService;
  const orders = {
    createDraft: vi.fn(async () => ({ id: 'ord-from-quote', totalMinor: 6000 }))
  } as unknown as OrdersService;
  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;

  return { service: new QuotesService(prisma, numbering, orders, audit), orders, getQuote: () => quote };
}

describe('QuotesService — QA-EXT-04 (Devis expiré non convertible sans revalidation)', () => {
  it('bloque la conversion d’un devis expiré tant que revalidateCurrentPrices !== true', async () => {
    const expiredDate = new Date('2026-12-01T00:00:00Z');
    const now = new Date('2026-12-28T00:00:00Z');
    const { service, orders, getQuote } = createQuoteHarness(expiredDate);

    await expect(
      service.convertToOrder('quo-1', {}, SALES, 'corr-exp', now)
    ).rejects.toThrow(ConflictException);

    expect(getQuote().status).toBe('expired');
    expect(orders.createDraft).not.toHaveBeenCalled();
  });

  it('autorise la conversion après revalidation explicite aux tarifs courants du catalogue', async () => {
    const expiredDate = new Date('2026-12-01T00:00:00Z');
    const now = new Date('2026-12-28T00:00:00Z');
    const { service, orders, getQuote } = createQuoteHarness(expiredDate);

    const converted = await service.convertToOrder(
      'quo-1',
      { revalidateCurrentPrices: true },
      SALES,
      'corr-reval',
      now
    );

    expect(converted.revalidatedAtCurrentPrices).toBe(true);
    expect(getQuote().status).toBe('converted');
    expect(orders.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [expect.objectContaining({ variantId: 'var-1', discountMinor: 0 })]
      }),
      SALES,
      'corr-reval'
    );
  });
});
