import { BadRequestException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import {
  ExtensionsService,
  signExtensionWebhookPayload,
  type ExtensionWebhookFetcher
} from '../extensions.service';

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: '44444444-4444-4444-8444-444444444444',
  email: 'admin@tchoply.test',
  fullName: 'Admin Extensions',
  roles: ['admin'],
  permissions: ['extensions:manage:all'],
  sessionId: 'sess-4'
};

describe('ExtensionsService (M19_EXTENSIONS)', () => {
  const SECRET_ENV = 'TEST_TCHOP_EXT_SECRET';
  const SECRET_VAL = 'ext-hmac-secret-v2';

  beforeEach(() => {
    process.env[SECRET_ENV] = SECRET_VAL;
  });

  afterEach(() => {
    delete process.env[SECRET_ENV];
  });

  function buildHarness(fetcher?: ExtensionWebhookFetcher) {
    const prisma = {
      moduleActivation: {
        findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M19_EXTENSIONS', enabled: true })
      },
      installedExtension: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn()
      },
      extensionWebhookDelivery: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'deliv-1',
          ...data
        }))
      }
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };

    const service = new ExtensionsService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      fetcher
    );
    return { service, prisma, audit };
  }

  it('refuse toute URL de webhook interne/SSRF lors de l’installation', async () => {
    const { service } = buildHarness();
    await expect(
      service.installExtension(
        {
          slug: 'bad-ext',
          name: 'Extension SSRF',
          version: '1.0.0',
          category: 'erp',
          description: 'Tentative SSRF vers métadonnées cloud',
          webhookUrl: 'https://169.254.169.254/latest/meta-data/'
        },
        ADMIN_ACTOR,
        'corr-ssrf'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('diffuse un événement domaine avec signature HMAC-SHA256 vérifiable et journalise la livraison', async () => {
    let capturedBody = '';
    let capturedSignature = '';
    const fetcher: ExtensionWebhookFetcher = vi.fn(async (_url, init) => {
      capturedBody = init.body;
      capturedSignature = init.headers['X-Tchoply-Signature-256'] ?? '';
      return {
        ok: true,
        status: 202,
        text: async () => '{"accepted":true}'
      };
    });

    const { service, prisma } = buildHarness(fetcher);
    prisma.installedExtension.findMany.mockResolvedValue([
      {
        id: 'ext-1',
        slug: 'erp-ledger-sync',
        webhookUrl: 'https://erp.partner.example/hooks/tchoply',
        webhookSecretRef: SECRET_ENV,
        subscribedEvents: ['payment.verified'],
        status: 'active'
      },
      {
        id: 'ext-2',
        slug: 'ignored-ext',
        webhookUrl: 'https://bi.partner.example/hooks',
        webhookSecretRef: null,
        subscribedEvents: ['delivery.completed'],
        status: 'active'
      }
    ]);

    const res = await service.dispatchEventToExtensions({
      outboxEventId: 'out-1',
      eventType: 'payment.verified',
      payload: { paymentId: 'p-1', amountMinor: 50000 },
      correlationId: 'corr-evt'
    });

    expect(res).toEqual({ dispatched: 1, succeeded: 1, failed: 0 });
    const expectedSig = `sha256=${createHmac('sha256', SECRET_VAL).update(capturedBody, 'utf8').digest('hex')}`;
    expect(capturedSignature).toBe(expectedSig);
    expect(signExtensionWebhookPayload('abc', SECRET_VAL)).toMatch(/^sha256=[a-f0-9]{64}$/);
    expect(prisma.extensionWebhookDelivery.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          extensionId: 'ext-1',
          httpStatus: 202,
          status: 'delivered'
        })
      })
    );
  });
});
