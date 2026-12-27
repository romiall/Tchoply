import { createHmac } from 'node:crypto';
import { UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import type { ApiConfig } from '@tchoply/config';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../../common/realtime/realtime-events.service';
import type { CrmService } from '../../crm/crm.service';
import { InMemoryWhatsAppAdapter } from '../whatsapp-adapter.interface';
import { WhatsAppService, type MetaWebhookPayload } from '../whatsapp.service';

const TEST_SECRET = 'test-meta-webhook-secret-value';

function signBody(raw: string): string {
  return `sha256=${createHmac('sha256', TEST_SECRET).update(raw).digest('hex')}`;
}

function createWhatsAppHarness(opts?: {
  lastInboundAt?: Date | null;
  templateStatus?: 'approved' | 'pending' | 'rejected';
  optOutPurpose?: 'marketing' | 'followup';
}) {
  const webhookInbox = new Map<string, Record<string, unknown>>();
  const messages: Array<Record<string, unknown>> = [];
  const consents = new Map<string, { status: string }>();
  const consentEvents: Array<Record<string, unknown>> = [];
  const sourceEvents: Array<Record<string, unknown>> = [];
  const cancelledAutomations: Array<Record<string, unknown>> = [];

  if (opts?.optOutPurpose) {
    consents.set(`cnt-1:whatsapp:${opts.optOutPurpose}`, { status: 'opt_out' });
  }

  const integration = {
    id: 'int-1',
    channel: 'whatsapp',
    accountExternalId: 'waba-1',
    phoneNumberId: 'pn-100',
    displayPhone: '+000600000000',
    apiVersion: 'v21.0',
    secretRef: 'META_ACCESS_TOKEN',
    status: 'active'
  };

  let conversation: Record<string, unknown> = {
    id: 'conv-1',
    contactId: 'cnt-1',
    integrationId: 'int-1',
    cycleStatus: 'open',
    controlMode: 'ai_active',
    controlVersion: 1,
    assignedToId: 'usr-1',
    lastInboundAt: opts?.lastInboundAt === undefined ? new Date() : opts.lastInboundAt,
    lastMessageAt: new Date(),
    unreadCount: 0,
    integration
  };

  const prisma = {
    channelIntegration: {
      findUnique: vi.fn(async ({ where }: { where: { phoneNumberId: string } }) =>
        where.phoneNumberId === 'pn-100' ? integration : null
      )
    },
    webhookInbox: {
      findUnique: vi.fn(
        async ({
          where
        }: {
          where: { integrationId_externalEventId: { integrationId: string; externalEventId: string } };
        }) => {
          const k = `${where.integrationId_externalEventId.integrationId}:${where.integrationId_externalEventId.externalEventId}`;
          return webhookInbox.get(k) ?? null;
        }
      ),
      create: vi.fn(async ({ data }: { data: { integrationId: string; externalEventId: string } }) => {
        const k = `${data.integrationId}:${data.externalEventId}`;
        webhookInbox.set(k, data);
        return data;
      }),
      update: vi.fn(async () => ({}))
    },
    acquisitionSource: {
      findUnique: vi.fn(async ({ where }: { where: { code: string } }) =>
        where.code === 'social_inbound' ? { id: 'src-social', code: 'social_inbound' } : null
      )
    },
    contactSourceEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        sourceEvents.push(data);
        return data;
      })
    },
    conversation: {
      findFirst: vi.fn(async () => conversation),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === 'conv-1' ? conversation : null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        conversation = { id: 'conv-1', ...data, integration };
        return conversation;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        conversation = { ...conversation, ...data };
        return conversation;
      })
    },
    message: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey?: string; externalMessageId?: string } }) => {
        if (where.idempotencyKey) {
          return messages.find((m) => m.idempotencyKey === where.idempotencyKey) ?? null;
        }
        return messages.find((m) => m.externalMessageId === where.externalMessageId) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `msg-${messages.length + 1}`, ...data };
        messages.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = messages.findIndex((m) => m.id === where.id);
        if (idx >= 0) {
          messages[idx] = { ...messages[idx], ...data };
          return messages[idx];
        }
        return { id: where.id, ...data };
      })
    },
    messageStatusEvent: { create: vi.fn(async () => ({})) },
    automationExecution: {
      updateMany: vi.fn(async (args: Record<string, unknown>) => {
        cancelledAutomations.push(args);
        return { count: 1 };
      })
    },
    communicationConsent: {
      findUnique: vi.fn(
        async ({
          where
        }: {
          where: { contactId_channel_purpose: { contactId: string; channel: string; purpose: string } };
        }) => {
          const k = `${where.contactId_channel_purpose.contactId}:${where.contactId_channel_purpose.channel}:${where.contactId_channel_purpose.purpose}`;
          return consents.get(k) ?? null;
        }
      ),
      upsert: vi.fn(
        async ({
          where,
          create
        }: {
          where: { contactId_channel_purpose: { contactId: string; channel: string; purpose: string } };
          create: { status: string };
        }) => {
          const k = `${where.contactId_channel_purpose.contactId}:${where.contactId_channel_purpose.channel}:${where.contactId_channel_purpose.purpose}`;
          consents.set(k, { status: create.status });
          return { status: create.status };
        }
      )
    },
    consentEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        consentEvents.push(data);
        return data;
      })
    },
    messageTemplate: {
      findUnique: vi.fn(async () =>
        opts?.templateStatus
          ? {
              id: 'tpl-1',
              name: 'order_confirmed',
              languageCode: 'fr',
              status: opts.templateStatus,
              bodyPreview: 'Votre commande est confirmée.'
            }
          : null
      )
    },
    contactIdentity: {
      findFirst: vi.fn(async () => ({
        id: 'cid-1',
        contactId: 'cnt-1',
        identityType: 'whatsapp',
        normalizedValue: '+000600000001'
      }))
    }
  } as unknown as PrismaService;

  const crm = {
    findOrCreateByIdentity: vi.fn(async () => ({
      contact: { id: 'cnt-1', assignedToId: 'usr-1' },
      created: false
    }))
  } as unknown as CrmService;

  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;
  const outbox = { enqueue: vi.fn(async () => undefined) } as unknown as OutboxService;
  const realtime = new RealtimeEventsService();
  const adapter = new InMemoryWhatsAppAdapter();
  const config = {
    META_VERIFY_TOKEN: 'verify-tok-123',
    META_APP_SECRET: TEST_SECRET
  } as ApiConfig;

  const service = new WhatsAppService(prisma, crm, audit, outbox, realtime, adapter, config);
  return {
    service,
    adapter,
    messages,
    consents,
    consentEvents,
    sourceEvents,
    cancelledAutomations,
    outbox
  };
}

describe('WhatsAppService — HMAC, QA-WF-10, QA-WF-11 & QA-WF-14', () => {
  it('rejette un webhook Meta avec signature HMAC absente ou falsifiée (401)', async () => {
    const { service } = createWhatsAppHarness();
    const payload: MetaWebhookPayload = { object: 'whatsapp_business_account', entry: [] };
    const raw = JSON.stringify(payload);

    await expect(
      service.ingestMetaWebhook({
        rawBody: raw,
        signatureHeader: 'sha256=deadbeef',
        payload,
        correlationId: 'corr-bad-sig'
      })
    ).rejects.toThrow(UnauthorizedException);
  });

  it('QA-WF-10 : rejouer 3 fois exactement le même webhook ne crée qu’un seul message', async () => {
    const { service, messages, outbox } = createWhatsAppHarness();
    const payload: MetaWebhookPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: 'pn-100' },
                contacts: [{ wa_id: '000600000001', profile: { name: 'Client A' } }],
                messages: [
                  {
                    id: 'wamid.duplicate.001',
                    from: '+000600000001',
                    type: 'text',
                    text: { body: 'Bonjour, prix du produit ?' },
                    referral: { source_type: 'ad', source_id: 'ad-campaign-42' }
                  }
                ]
              }
            }
          ]
        }
      ]
    };
    const raw = JSON.stringify(payload);
    const sig = signBody(raw);

    const r1 = await service.ingestMetaWebhook({ rawBody: raw, signatureHeader: sig, payload, correlationId: 'c1' });
    const r2 = await service.ingestMetaWebhook({ rawBody: raw, signatureHeader: sig, payload, correlationId: 'c2' });
    const r3 = await service.ingestMetaWebhook({ rawBody: raw, signatureHeader: sig, payload, correlationId: 'c3' });

    expect(r1).toEqual({ accepted: 1, deduplicated: 0, statusesUpdated: 0 });
    expect(r2).toEqual({ accepted: 0, deduplicated: 1, statusesUpdated: 0 });
    expect(r3).toEqual({ accepted: 0, deduplicated: 1, statusesUpdated: 0 });
    expect(messages).toHaveLength(1);
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('QA-WF-11 : mot-clé STOP enregistre opt_out et annule les relances en attente', async () => {
    const { service, consents, consentEvents, cancelledAutomations, sourceEvents } =
      createWhatsAppHarness();

    const payload: MetaWebhookPayload = {
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: 'pn-100' },
                messages: [
                  {
                    id: 'wamid.optout.001',
                    from: '+000600000001',
                    type: 'text',
                    text: { body: 'STOP' },
                    referral: { source_type: 'ad', source_id: 'ad-99' }
                  }
                ]
              }
            }
          ]
        }
      ]
    };
    const raw = JSON.stringify(payload);

    await service.ingestMetaWebhook({
      rawBody: raw,
      signatureHeader: signBody(raw),
      payload,
      correlationId: 'corr-stop'
    });

    expect(consents.get('cnt-1:whatsapp:marketing')?.status).toBe('opt_out');
    expect(consents.get('cnt-1:whatsapp:followup')?.status).toBe('opt_out');
    expect(consentEvents).toHaveLength(2);
    expect(cancelledAutomations).toHaveLength(1);
    expect(sourceEvents).toHaveLength(1);
  });

  it('QA-WF-14 : bloque texte libre hors fenêtre 24h et bloque template non approuvé sans substitution', async () => {
    const oldDate = new Date(Date.now() - 26 * 3600 * 1000);
    const { service, adapter } = createWhatsAppHarness({
      lastInboundAt: oldDate,
      templateStatus: 'pending'
    });

    await expect(
      service.sendOutboundMessage({
        conversationId: 'conv-1',
        origin: 'human',
        messageType: 'text',
        bodyText: 'Relance libre hors 24h',
        purpose: 'transactional',
        correlationId: 'corr-24h'
      })
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      service.sendOutboundMessage({
        conversationId: 'conv-1',
        origin: 'automation',
        messageType: 'template',
        templateName: 'order_confirmed',
        templateLanguage: 'fr',
        purpose: 'transactional',
        correlationId: 'corr-tpl'
      })
    ).rejects.toThrow(UnprocessableEntityException);

    expect(adapter.sentMessages).toHaveLength(0);
  });

  it('bloque un envoi marketing/relance si le contact est opt_out', async () => {
    const { service, adapter } = createWhatsAppHarness({
      lastInboundAt: new Date(),
      optOutPurpose: 'followup'
    });

    await expect(
      service.sendOutboundMessage({
        conversationId: 'conv-1',
        origin: 'automation',
        messageType: 'text',
        bodyText: 'Relance commerciale',
        purpose: 'followup',
        correlationId: 'corr-optout-block'
      })
    ).rejects.toThrow(UnprocessableEntityException);

    expect(adapter.sentMessages).toHaveLength(0);
  });
});
