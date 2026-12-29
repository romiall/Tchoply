import {
  BadRequestException,
  UnauthorizedException,
  UnprocessableEntityException
} from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import {
  PaymentGatewaysService,
  verifyPaymentWebhookSignature
} from '../payment-gateways.service';

const ACTOR: AuthenticatedActor = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'finance@tchoply.test',
  fullName: 'Responsable Finances',
  roles: ['accountant'],
  permissions: ['payments:gateways:manage'],
  sessionId: 'sess-2'
};

describe('PaymentGatewaysService (M12_PAYMENT_GATEWAYS)', () => {
  const TEST_SECRET_ENV = 'TEST_TCHOP_PAY_WH_SECRET';
  const TEST_SECRET_VALUE = 'super-webhook-signing-secret-v2';

  beforeEach(() => {
    process.env[TEST_SECRET_ENV] = TEST_SECRET_VALUE;
  });

  afterEach(() => {
    delete process.env[TEST_SECRET_ENV];
  });

  function buildHarness() {
    const tx = {
      paymentGatewayConfig: {
        updateMany: vi.fn(),
        upsert: vi.fn()
      },
      paymentLink: {
        create: vi.fn(),
        update: vi.fn()
      },
      salesOrder: {
        findUnique: vi.fn()
      },
      payment: {
        findUnique: vi.fn(),
        create: vi.fn()
      },
      paymentTransition: {
        create: vi.fn()
      }
    };
    const prisma = {
      moduleActivation: {
        findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M12_PAYMENT_GATEWAYS', enabled: true })
      },
      paymentGatewayConfig: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        findFirst: vi.fn()
      },
      paymentLink: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        update: vi.fn()
      },
      salesOrder: {
        findUnique: vi.fn()
      },
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx))
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const outbox = { enqueue: vi.fn().mockResolvedValue(undefined) };

    const service = new PaymentGatewaysService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      outbox as unknown as OutboxService
    );
    return { service, prisma, tx, audit, outbox };
  }

  it('vérifie la signature HMAC-SHA256 à temps constant et rejette une signature falsifiée', () => {
    const body = JSON.stringify({ token: 'pay_abc', status: 'paid', amountMinor: 15000 });
    const sig = `sha256=${createHmac('sha256', TEST_SECRET_VALUE).update(body).digest('hex')}`;
    expect(verifyPaymentWebhookSignature(body, sig, TEST_SECRET_VALUE)).toBe(true);
    expect(verifyPaymentWebhookSignature(body, 'sha256=deadbeef', TEST_SECRET_VALUE)).toBe(false);
    expect(verifyPaymentWebhookSignature(`${body} `, sig, TEST_SECRET_VALUE)).toBe(false);
  });

  it('refuse le stockage d’un secret brut dans secretRef / webhookSecretRef', async () => {
    const { service } = buildHarness();
    await expect(
      service.upsertConfig(
        {
          code: 'stripe_1',
          provider: 'stripe',
          displayName: 'Stripe Prod',
          secretRef: 'sk_live_51RawSecretShouldFail',
          webhookSecretRef: 'TEST_TCHOP_PAY_WH_SECRET'
        },
        ACTOR,
        'corr-1'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('valide un webhook signé HMAC, crée un encaissement verified et est 100% idempotent au rejeu', async () => {
    const { service, prisma, tx, outbox } = buildHarness();

    const gateway = {
      id: 'gw-1',
      code: 'cinetpay_main',
      provider: 'cinetpay',
      displayName: 'Passerelle Agrégateur',
      webhookSecretRef: TEST_SECRET_ENV,
      status: 'active'
    };
    prisma.paymentGatewayConfig.findUnique.mockResolvedValue(gateway);

    const payload = {
      token: 'pay_123456',
      status: 'paid',
      amountMinor: 25000,
      currencyCode: 'EUR',
      eventId: 'evt_999'
    };
    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    const validSig = `sha256=${createHmac('sha256', TEST_SECRET_VALUE).update(rawBody).digest('hex')}`;

    // 1er appel : signature invalide -> 401
    await expect(
      service.processSignedWebhook({
        gatewayCode: 'cinetpay_main',
        rawBody,
        signatureHeader: 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
        payload,
        correlationId: 'corr-bad'
      })
    ).rejects.toThrow(UnauthorizedException);

    // 2e appel : montant altéré -> 422
    const tamperedPayload = { ...payload, amountMinor: 100 };
    const tamperedRaw = Buffer.from(JSON.stringify(tamperedPayload), 'utf8');
    const tamperedSig = `sha256=${createHmac('sha256', TEST_SECRET_VALUE).update(tamperedRaw).digest('hex')}`;
    prisma.paymentLink.findUnique.mockResolvedValueOnce({
      id: 'link-1',
      token: 'pay_123456',
      orderId: 'ord-1',
      gatewayConfigId: 'gw-1',
      amountMinor: 25000,
      currencyCode: 'EUR',
      status: 'pending',
      paymentId: null,
      createdById: ACTOR.userId
    });
    await expect(
      service.processSignedWebhook({
        gatewayCode: 'cinetpay_main',
        rawBody: tamperedRaw,
        signatureHeader: tamperedSig,
        payload: tamperedPayload,
        correlationId: 'corr-tampered'
      })
    ).rejects.toThrow(UnprocessableEntityException);

    // 3e appel : webhook légitime -> crée Payment verified + outbox payment.verified
    prisma.paymentLink.findUnique.mockResolvedValueOnce({
      id: 'link-1',
      token: 'pay_123456',
      orderId: 'ord-1',
      gatewayConfigId: 'gw-1',
      providerRef: 'cinetpay_main_pay_123456',
      amountMinor: 25000,
      currencyCode: 'EUR',
      status: 'pending',
      paymentId: null,
      createdById: ACTOR.userId
    });
    tx.salesOrder.findUnique.mockResolvedValue({
      id: 'ord-1',
      currencyCode: 'EUR',
      currencyExponent: 2
    });
    tx.payment.findUnique.mockResolvedValue(null);
    tx.payment.create.mockResolvedValue({
      id: 'pay-verified-1',
      amountMinor: 25000,
      currencyCode: 'EUR',
      status: 'verified'
    });
    tx.paymentLink.update.mockResolvedValue({
      id: 'link-1',
      status: 'paid',
      paymentId: 'pay-verified-1'
    });

    const first = await service.processSignedWebhook({
      gatewayCode: 'cinetpay_main',
      rawBody,
      signatureHeader: validSig,
      payload,
      correlationId: 'corr-ok'
    });
    expect(first.ok).toBe(true);
    expect(first.deduplicated).toBe(false);
    expect(first.paymentId).toBe('pay-verified-1');
    expect(tx.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'verified', amountMinor: 25000 })
      })
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'payment.verified' }),
      tx
    );

    // 4e appel : rejeu idempotent -> deduplicated: true sans nouveau paiement
    prisma.paymentLink.findUnique.mockResolvedValueOnce({
      id: 'link-1',
      token: 'pay_123456',
      orderId: 'ord-1',
      gatewayConfigId: 'gw-1',
      amountMinor: 25000,
      currencyCode: 'EUR',
      status: 'paid',
      paymentId: 'pay-verified-1',
      createdById: ACTOR.userId
    });
    const replay = await service.processSignedWebhook({
      gatewayCode: 'cinetpay_main',
      rawBody,
      signatureHeader: validSig,
      payload,
      correlationId: 'corr-replay'
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.paymentId).toBe('pay-verified-1');
  });
});
