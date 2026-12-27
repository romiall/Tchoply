import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../../common/realtime/realtime-events.service';
import type { ConversationsService } from '../../conversations/conversations.service';
import type { WhatsAppService } from '../../whatsapp/whatsapp.service';
import { AutomationsService } from '../automations.service';

function createAutomationsHarness(opts?: {
  ruleStatus?: 'active' | 'paused';
  optOut?: boolean;
  hasConvertedOrder?: boolean;
  controlMode?: 'ai_active' | 'human_active' | 'ai_paused';
  lastInboundAt?: Date;
  templateApproved?: boolean;
  whatsappThrows?: boolean;
}) {
  const createdAt = new Date('2026-12-27T10:00:00Z');
  const definition = {
    id: 'def-1',
    code: 'ORDER_OR_FOLLOWUP',
    name: 'Règle test',
    triggerEvent: 'order.confirmed',
    version: 1,
    conditions: {},
    actionType: 'send_whatsapp_template' as const,
    actionConfig: { templateName: 'order_confirmed', templateLanguage: 'fr' },
    status: opts?.ruleStatus ?? 'active'
  };

  const executions: Array<Record<string, unknown>> = [
    {
      id: 'exec-followup-1',
      definitionId: definition.id,
      definitionVersion: 1,
      sourceEventId: 'manual:1',
      actionKey: 'followup_primary',
      contactId: 'cnt-1',
      conversationId: 'conv-1',
      status: 'pending',
      skipOrErrorReason: null,
      attempts: 0,
      scheduledFor: new Date('2026-12-27T12:00:00Z'),
      createdAt,
      definition
    }
  ];

  const prisma = {
    automationDefinition: {
      findMany: vi.fn(async ({ where }: { where: { triggerEvent: string; status: string } }) =>
        definition.triggerEvent === where.triggerEvent && definition.status === where.status
          ? [definition]
          : []
      )
    },
    automationExecution: {
      findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        if (typeof where.id === 'string') {
          return executions.find((e) => e.id === where.id) ?? null;
        }
        const key = where.definitionId_definitionVersion_sourceEventId_actionKey as {
          definitionId: string;
          sourceEventId: string;
          actionKey: string;
        };
        return (
          executions.find(
            (e) =>
              e.definitionId === key.definitionId &&
              e.sourceEventId === key.sourceEventId &&
              e.actionKey === key.actionKey
          ) ?? null
        );
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `exec-${executions.length + 1}`, createdAt, definition, ...data };
        executions.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = executions.findIndex((e) => e.id === where.id);
        if (idx >= 0) {
          executions[idx] = { ...executions[idx], ...data };
          return executions[idx];
        }
        return { id: where.id, ...data };
      })
    },
    communicationConsent: {
      findMany: vi.fn(async () => (opts?.optOut ? [{ status: 'opt_out' }] : []))
    },
    salesOrder: {
      findFirst: vi.fn(async () => (opts?.hasConvertedOrder ? { id: 'ord-conv-1' } : null))
    },
    conversation: {
      findUnique: vi.fn(async () => ({
        id: 'conv-1',
        contactId: 'cnt-1',
        integrationId: 'int-1',
        controlMode: opts?.controlMode ?? 'ai_active',
        lastInboundAt: opts?.lastInboundAt ?? new Date('2026-12-27T09:00:00Z')
      })),
      findFirst: vi.fn(async () => ({
        id: 'conv-1',
        contactId: 'cnt-1',
        integrationId: 'int-1',
        controlMode: opts?.controlMode ?? 'ai_active',
        lastInboundAt: opts?.lastInboundAt ?? new Date('2026-12-27T09:00:00Z')
      }))
    },
    messageTemplate: {
      findUnique: vi.fn(async () =>
        opts?.templateApproved === false
          ? { name: 'order_confirmed', status: 'pending' }
          : { name: 'order_confirmed', status: 'approved' }
      )
    }
  } as unknown as PrismaService;

  const whatsapp = {
    sendOutboundMessage: vi.fn(async () => {
      if (opts?.whatsappThrows) {
        throw new Error('META_API_503_UNAVAILABLE');
      }
      return { message: { id: 'msg-auto-1', currentStatus: 'sent' }, deduplicated: false };
    })
  } as unknown as WhatsAppService;

  const conversations = {
    escalateToHuman: vi.fn(async () => ({}))
  } as unknown as ConversationsService;

  const realtime = new RealtimeEventsService();
  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;

  const service = new AutomationsService(prisma, whatsapp, conversations, realtime, audit);
  return { service, whatsapp, executions };
}

describe('AutomationsService — QA-WF-11, QA-WF-15, Revalidations & Idempotence', () => {
  it('QA-WF-11 : saute une relance planifiée si le contact s’est désinscrit (opt_out)', async () => {
    const { service, whatsapp } = createAutomationsHarness({ optOut: true });

    const res = await service.executeScheduledFollowUp(
      'exec-followup-1',
      'corr-skip-optout',
      new Date('2026-12-27T12:00:00Z')
    );

    expect(res.status).toBe('skipped');
    expect(res.skipOrErrorReason).toBe('contact_opted_out');
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
  });

  it('saute une relance si le contact a déjà converti en commande confirmée ou repris par humain', async () => {
    const converted = createAutomationsHarness({ hasConvertedOrder: true });
    const r1 = await converted.service.executeScheduledFollowUp(
      'exec-followup-1',
      'corr-conv',
      new Date('2026-12-27T12:00:00Z')
    );
    expect(r1.status).toBe('skipped');
    expect(r1.skipOrErrorReason).toBe('contact_already_converted');
    expect(converted.whatsapp.sendOutboundMessage).not.toHaveBeenCalled();

    const takeover = createAutomationsHarness({ controlMode: 'human_active' });
    const r2 = await takeover.service.executeScheduledFollowUp(
      'exec-followup-1',
      'corr-hum',
      new Date('2026-12-27T12:00:00Z')
    );
    expect(r2.status).toBe('skipped');
    expect(r2.skipOrErrorReason).toBe('human_takeover_active');
    expect(takeover.whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
  });

  it('saute une relance hors fenêtre 24h si le template Meta n’est pas approuvé', async () => {
    const { service, whatsapp } = createAutomationsHarness({
      lastInboundAt: new Date('2026-12-25T08:00:00Z'),
      templateApproved: false
    });

    const res = await service.executeScheduledFollowUp(
      'exec-followup-1',
      'corr-tpl-unapproved',
      new Date('2026-12-27T12:00:00Z')
    );

    expect(res.status).toBe('skipped');
    expect(res.skipOrErrorReason).toBe('whatsapp_template_not_approved');
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
  });

  it('rejouer le même événement métier est idempotent et une règle en pause ne produit aucune exécution', async () => {
    const active = createAutomationsHarness({ ruleStatus: 'active' });
    const first = await active.service.handleDomainEvent({
      sourceEventId: 'evt-order-1',
      eventType: 'order.confirmed',
      contactId: 'cnt-1',
      conversationId: 'conv-1',
      correlationId: 'c1'
    });
    const replay = await active.service.handleDomainEvent({
      sourceEventId: 'evt-order-1',
      eventType: 'order.confirmed',
      contactId: 'cnt-1',
      conversationId: 'conv-1',
      correlationId: 'c2'
    });

    expect(first).toEqual({ processed: 1, deduplicated: 0, failed: 0 });
    expect(replay).toEqual({ processed: 0, deduplicated: 1, failed: 0 });
    expect(active.whatsapp.sendOutboundMessage).toHaveBeenCalledTimes(1);

    const paused = createAutomationsHarness({ ruleStatus: 'paused' });
    const pausedRes = await paused.service.handleDomainEvent({
      sourceEventId: 'evt-order-2',
      eventType: 'order.confirmed',
      contactId: 'cnt-1',
      conversationId: 'conv-1',
      correlationId: 'c3'
    });
    expect(pausedRes).toEqual({ processed: 0, deduplicated: 0, failed: 0 });
    expect(paused.whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
  });

  it('QA-WF-15 : un échec d’envoi WhatsApp est isolé dans automation_execution sans propager d’erreur métier', async () => {
    const { service, executions } = createAutomationsHarness({ whatsappThrows: true });

    const res = await service.handleDomainEvent({
      sourceEventId: 'evt-order-fail-1',
      eventType: 'order.confirmed',
      contactId: 'cnt-1',
      conversationId: 'conv-1',
      correlationId: 'corr-iso'
    });

    expect(res).toEqual({ processed: 0, deduplicated: 0, failed: 1 });
    const lastExec = executions[executions.length - 1];
    expect(lastExec?.status).toBe('failed');
    expect(lastExec?.skipOrErrorReason).toContain('META_API_503_UNAVAILABLE');
  });
});
