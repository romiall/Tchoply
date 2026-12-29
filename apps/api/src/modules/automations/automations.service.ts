import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { AutomationExecutionStatus, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { ConversationsService } from '../conversations/conversations.service';
import { isWithinMeta24hWindow } from '../whatsapp/whatsapp-signature';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import type {
  CreateAutomationDefinitionDto,
  ScheduleFollowUpAutomationDto,
  ScheduleMultiStepSequenceDto,
  UpdateAutomationStatusDto
} from './automations.dto';

export interface DomainEventAutomationInput {
  sourceEventId: string;
  eventType: string;
  contactId?: string | null;
  conversationId?: string | null;
  payload?: Record<string, unknown>;
  correlationId: string;
}

function matchesConditions(
  conditions: Record<string, unknown>,
  payload: Record<string, unknown>
): boolean {
  for (const [key, expected] of Object.entries(conditions)) {
    if (expected === undefined || expected === null) continue;
    if (payload[key] !== expected) {
      return false;
    }
  }
  return true;
}

function isWithinQuietHoursUtc(
  quietHours: unknown,
  now: Date
): boolean {
  if (!quietHours || typeof quietHours !== 'object') return false;
  const startHour = Number((quietHours as { startHour?: unknown }).startHour);
  const endHour = Number((quietHours as { endHour?: unknown }).endHour);
  if (!Number.isInteger(startHour) || !Number.isInteger(endHour)) return false;
  const currentHour = now.getUTCHours();
  if (startHour <= endHour) {
    return currentHour >= startHour && currentHour < endHour;
  }
  // Plage nocturne traversant minuit (ex: 21h -> 7h)
  return currentHour >= startHour || currentHour < endHour;
}

/**
 * Moteur d'automatisations commerciales essentielles et de relances individuelles
 * (M10 — Workflows §7, US-10.01..03, QA-WF-11, QA-WF-14, QA-WF-15).
 */
@Injectable()
export class AutomationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeEventsService,
    private readonly audit: AuditService
  ) {}

  async listDefinitions() {
    return this.prisma.automationDefinition.findMany({
      orderBy: [{ status: 'asc' }, { code: 'asc' }]
    });
  }

  async createDefinition(
    dto: CreateAutomationDefinitionDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.automationDefinition.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'AUTOMATION_CODE_EXISTS',
        message: 'Une règle d’automatisation existe déjà avec ce code.'
      });
    }

    const definition = await this.prisma.automationDefinition.create({
      data: {
        code,
        name: dto.name.trim(),
        triggerEvent: dto.triggerEvent.trim(),
        version: 1,
        conditions: (dto.conditions ?? {}) as Prisma.InputJsonValue,
        actionType: dto.actionType,
        actionConfig: (dto.actionConfig ?? {}) as Prisma.InputJsonValue,
        status: dto.status ?? 'active',
        createdById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'automations.definition_created',
      entityType: 'automation_definition',
      entityId: definition.id,
      afterState: {
        code: definition.code,
        triggerEvent: definition.triggerEvent,
        actionType: definition.actionType,
        status: definition.status
      },
      correlationId
    });

    return definition;
  }

  async updateStatus(
    definitionId: string,
    dto: UpdateAutomationStatusDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.automationDefinition.findUnique({
      where: { id: definitionId }
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'AUTOMATION_DEFINITION_NOT_FOUND',
        message: 'Règle d’automatisation introuvable.'
      });
    }

    const updated = await this.prisma.automationDefinition.update({
      where: { id: definitionId },
      data: { status: dto.status }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'automations.definition_status_updated',
      entityType: 'automation_definition',
      entityId: updated.id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
      reason: dto.reason ?? null,
      correlationId
    });

    return updated;
  }

  async listExecutions(params: {
    definitionId?: string;
    status?: AutomationExecutionStatus;
    limit?: number;
  }) {
    const take = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.automationExecution.findMany({
      where: {
        ...(params.definitionId ? { definitionId: params.definitionId } : {}),
        ...(params.status ? { status: params.status } : {})
      },
      include: {
        definition: { select: { id: true, code: true, name: true, actionType: true, status: true } }
      },
      orderBy: { createdAt: 'desc' },
      take
    });
  }

  /**
   * Traite un événement métier de façon strictement idempotente et isolée (QA-WF-15) :
   * un échec de notification WhatsApp est journalisé sans jamais interrompre ni annuler
   * l'opération métier source (commande, livraison, etc.).
   */
  async handleDomainEvent(event: DomainEventAutomationInput): Promise<{
    processed: number;
    deduplicated: number;
    failed: number;
  }> {
    const definitions = await this.prisma.automationDefinition.findMany({
      where: { triggerEvent: event.eventType, status: 'active' }
    });

    let processed = 0;
    let deduplicated = 0;
    let failed = 0;
    const payload = event.payload ?? {};

    for (const def of definitions) {
      const conds = (def.conditions ?? {}) as Record<string, unknown>;
      if (!matchesConditions(conds, payload)) {
        continue;
      }

      const actionKey = `${def.actionType}:${def.code}`;
      const existing = await this.prisma.automationExecution.findUnique({
        where: {
          definitionId_definitionVersion_sourceEventId_actionKey: {
            definitionId: def.id,
            definitionVersion: def.version,
            sourceEventId: event.sourceEventId,
            actionKey
          }
        }
      });
      if (existing) {
        deduplicated += 1;
        continue;
      }

      const cfg = (def.actionConfig ?? {}) as Record<string, unknown>;
      const delayMinutes = typeof cfg.delayMinutes === 'number' && cfg.delayMinutes > 0 ? cfg.delayMinutes : 0;
      const scheduledFor = new Date(Date.now() + delayMinutes * 60 * 1000);

      const execution = await this.prisma.automationExecution.create({
        data: {
          definitionId: def.id,
          definitionVersion: def.version,
          sourceEventId: event.sourceEventId,
          actionKey,
          contactId: event.contactId ?? null,
          conversationId: event.conversationId ?? null,
          status: 'pending',
          scheduledFor
        }
      });

      // Si différé (ex. relance), on laisse le worker/scheduler exécuter avec revalidation
      if (delayMinutes > 0 || def.actionType === 'schedule_followup') {
        processed += 1;
        continue;
      }

      // Exécution immédiate isolée (QA-WF-15 : aucune exception propagée)
      try {
        await this.runImmediateAction(execution.id, def, event);
        processed += 1;
      } catch (err) {
        failed += 1;
        const reason = err instanceof Error ? err.message.slice(0, 480) : 'AUTOMATION_ACTION_ERROR';
        await this.prisma.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'failed',
            attempts: { increment: 1 },
            skipOrErrorReason: reason,
            executedAt: new Date()
          }
        });
      }
    }

    return { processed, deduplicated, failed };
  }

  /**
   * Planifie une relance commerciale individuelle encadrée (US-10.01).
   */
  async scheduleFollowUp(
    dto: ScheduleFollowUpAutomationDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const def = await this.prisma.automationDefinition.findUnique({
      where: { id: dto.definitionId }
    });
    if (!def) {
      throw new NotFoundException({
        code: 'AUTOMATION_DEFINITION_NOT_FOUND',
        message: 'Règle d’automatisation introuvable.'
      });
    }
    if (def.status !== 'active') {
      throw new BadRequestException({
        code: 'AUTOMATION_RULE_PAUSED',
        message: 'Impossible de planifier une relance sur une règle en pause.'
      });
    }

    const scheduledFor = new Date(dto.scheduledFor);
    const sourceEventId = `manual-followup:${actor.userId}:${dto.contactId}:${scheduledFor.toISOString()}`;
    const actionKey = dto.actionKey?.trim() || 'followup_primary';

    const execution = await this.prisma.automationExecution.create({
      data: {
        definitionId: def.id,
        definitionVersion: def.version,
        sourceEventId,
        actionKey,
        contactId: dto.contactId,
        conversationId: dto.conversationId ?? null,
        status: 'pending',
        scheduledFor
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'automations.followup_scheduled',
      entityType: 'automation_execution',
      entityId: execution.id,
      afterState: {
        definitionId: def.id,
        contactId: dto.contactId,
        scheduledFor: scheduledFor.toISOString()
      },
      correlationId
    });

    return execution;
  }

  /**
   * Planifie une séquence de relances multi-étapes (V1 Extended US-14.02, QA-EXT-02)
   * avec plafond de fréquence par contact et annulation automatique des étapes 2..N sur réponse/conversion.
   */
  async scheduleMultiStepSequence(
    dto: ScheduleMultiStepSequenceDto,
    actor: AuthenticatedActor,
    correlationId: string,
    now: Date = new Date()
  ) {
    const def = await this.prisma.automationDefinition.findUnique({
      where: { id: dto.definitionId }
    });
    if (!def || def.status !== 'active') {
      throw new BadRequestException({
        code: 'AUTOMATION_RULE_UNAVAILABLE',
        message: 'La règle d’automatisation est introuvable ou en pause.'
      });
    }

    const delays = Array.isArray(dto.stepDelayMinutes)
      ? dto.stepDelayMinutes.filter((d) => typeof d === 'number' && d > 0)
      : [];
    if (delays.length === 0) {
      throw new BadRequestException({
        code: 'SEQUENCE_STEPS_REQUIRED',
        message: 'Au moins une étape de délai positif est requise.'
      });
    }

    const maxCap = Math.min(Math.max(dto.maxPerContact7d ?? 3, 1), 10);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400 * 1000);
    const recentCount = await this.prisma.automationExecution.count({
      where: {
        contactId: dto.contactId,
        createdAt: { gte: sevenDaysAgo },
        status: { in: ['pending', 'succeeded'] }
      }
    });

    if (recentCount + delays.length > maxCap) {
      throw new ConflictException({
        code: 'CONTACT_FREQUENCY_CAP_REACHED',
        message: `Plafond de fréquence atteint pour ce contact (${recentCount}/${maxCap} sur 7 jours).`
      });
    }

    const seqId = `seq:${def.id}:${dto.contactId}:${now.getTime()}`;
    const createdSteps = [];
    for (let idx = 0; idx < delays.length; idx += 1) {
      const scheduledFor = new Date(now.getTime() + delays[idx]! * 60 * 1000);
      const stepExec = await this.prisma.automationExecution.create({
        data: {
          definitionId: def.id,
          definitionVersion: def.version,
          sourceEventId: seqId,
          actionKey: `seq_step_${idx + 1}`,
          contactId: dto.contactId,
          conversationId: dto.conversationId ?? null,
          status: 'pending',
          scheduledFor
        }
      });
      createdSteps.push(stepExec);
    }

    return { sequenceId: seqId, steps: createdSteps };
  }

  /**
   * Annule immédiatement les étapes restantes 2..N d'une séquence pour un contact (QA-EXT-02).
   */
  async cancelPendingStepsForContact(contactId: string, reason: string) {
    return this.prisma.automationExecution.updateMany({
      where: { contactId, status: 'pending' },
      data: { status: 'cancelled', skipOrErrorReason: reason }
    });
  }

  /**
   * Exécute une relance planifiée en appliquant les 7 revalidations préalables obligatoires
   * (Workflows §7.3, US-10.01, QA-WF-11, QA-WF-14).
   */
  async executeScheduledFollowUp(
    executionId: string,
    correlationId: string,
    now: Date = new Date()
  ) {
    const execution = await this.prisma.automationExecution.findUnique({
      where: { id: executionId },
      include: { definition: true }
    });
    if (!execution) {
      throw new NotFoundException({
        code: 'AUTOMATION_EXECUTION_NOT_FOUND',
        message: 'Exécution d’automatisation introuvable.'
      });
    }

    // 1. Déjà exécutée ou annulée (idempotence)
    if (execution.status !== 'pending' && execution.status !== 'retryable') {
      return execution;
    }

    const skip = async (reason: string, cancelSubsequent = false) => {
      const updated = await this.prisma.automationExecution.update({
        where: { id: execution.id },
        data: {
          status: 'skipped',
          skipOrErrorReason: reason,
          executedAt: now
        }
      });
      // QA-EXT-02 : une conversion, réponse entrante ou opt-out à l'étape 1 annule immédiatement les étapes 2..N
      if (cancelSubsequent && execution.contactId && typeof this.prisma.automationExecution.updateMany === 'function') {
        await this.prisma.automationExecution.updateMany({
          where: {
            contactId: execution.contactId,
            status: 'pending',
            id: { not: execution.id }
          },
          data: { status: 'cancelled', skipOrErrorReason: reason }
        });
      }
      return updated;
    };

    // 2. Règle toujours active ?
    if (execution.definition.status !== 'active') {
      return skip('rule_paused');
    }

    // 3. Vérification opt-out (QA-WF-11)
    if (execution.contactId) {
      const consents = await this.prisma.communicationConsent.findMany({
        where: {
          contactId: execution.contactId,
          channel: 'whatsapp',
          purpose: { in: ['followup', 'marketing'] }
        }
      });
      if (consents.some((c) => c.status === 'opt_out')) {
        return skip('contact_opted_out', true);
      }

      // 4. Conversion commande confirmée depuis la planification ?
      const convertedOrder = await this.prisma.salesOrder.findFirst({
        where: {
          contactId: execution.contactId,
          confirmedAt: { gte: execution.createdAt },
          status: { not: 'cancelled' }
        }
      });
      if (convertedOrder) {
        return skip('contact_already_converted', true);
      }
    }

    // Résolution de la conversation cible
    const conversation = execution.conversationId
      ? await this.prisma.conversation.findUnique({ where: { id: execution.conversationId } })
      : execution.contactId
        ? await this.prisma.conversation.findFirst({
            where: { contactId: execution.contactId, cycleStatus: { not: 'closed' } },
            orderBy: { updatedAt: 'desc' }
          })
        : null;

    if (!conversation) {
      return skip('conversation_missing');
    }

    // 5. Reprise humaine active ou réponse client survenue depuis la planification ?
    if (conversation.controlMode === 'human_active') {
      return skip('human_takeover_active', true);
    }
    if (conversation.lastInboundAt && conversation.lastInboundAt > execution.createdAt) {
      return skip('customer_replied', true);
    }

    // 6. Plages horaires silencieuses (quiet hours)
    const cfg = (execution.definition.actionConfig ?? {}) as Record<string, unknown>;
    if (isWithinQuietHoursUtc(cfg.quietHoursUtc, now)) {
      return skip('quiet_hours_active');
    }

    // 7. Fenêtre WhatsApp 24h et approbation template Meta (QA-WF-14)
    const within24h = isWithinMeta24hWindow(conversation.lastInboundAt, now);
    const templateName = typeof cfg.templateName === 'string' ? cfg.templateName.trim() : undefined;
    const templateLanguage =
      typeof cfg.templateLanguage === 'string' ? cfg.templateLanguage.trim() : 'fr';
    const bodyText = typeof cfg.bodyText === 'string' ? cfg.bodyText.trim() : undefined;

    const useTemplate = !within24h || Boolean(templateName);

    if (useTemplate) {
      if (!templateName) {
        return skip('outside_24h_window_without_template');
      }
      const tpl = await this.prisma.messageTemplate.findUnique({
        where: {
          integrationId_name_languageCode: {
            integrationId: conversation.integrationId,
            name: templateName,
            languageCode: templateLanguage
          }
        }
      });
      if (!tpl || tpl.status !== 'approved') {
        return skip('whatsapp_template_not_approved');
      }
    }

    try {
      const sent = await this.whatsapp.sendOutboundMessage(
        {
          conversationId: conversation.id,
          origin: 'automation',
          messageType: useTemplate ? 'template' : 'text',
          bodyText: useTemplate ? undefined : (bodyText ?? 'Bonjour, nous revenons vers vous concernant votre demande.'),
          templateName: useTemplate ? templateName : undefined,
          templateLanguage: useTemplate ? templateLanguage : undefined,
          purpose: 'followup',
          idempotencyKey: `auto-exec:${execution.id}`,
          correlationId
        },
        now
      );

      if (sent.message.currentStatus === 'failed') {
        return this.prisma.automationExecution.update({
          where: { id: execution.id },
          data: {
            status: 'retryable',
            attempts: { increment: 1 },
            skipOrErrorReason: sent.message.errorMessage ?? 'WHATSAPP_SEND_FAILED',
            executedAt: now
          }
        });
      }

      return this.prisma.automationExecution.update({
        where: { id: execution.id },
        data: {
          status: 'succeeded',
          attempts: { increment: 1 },
          skipOrErrorReason: null,
          executedAt: now
        }
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message.slice(0, 480) : 'AUTOMATION_SEND_ERROR';
      return this.prisma.automationExecution.update({
        where: { id: execution.id },
        data: {
          status: 'failed',
          attempts: { increment: 1 },
          skipOrErrorReason: reason,
          executedAt: now
        }
      });
    }
  }

  private async runImmediateAction(
    executionId: string,
    def: {
      id: string;
      code: string;
      actionType:
        | 'send_whatsapp_template'
        | 'send_whatsapp_text'
        | 'schedule_followup'
        | 'escalate_human'
        | 'internal_alert';
      actionConfig: Prisma.JsonValue;
    },
    event: DomainEventAutomationInput
  ): Promise<void> {
    const cfg = (def.actionConfig ?? {}) as Record<string, unknown>;

    if (def.actionType === 'internal_alert') {
      this.realtime.publish({
        type: 'automation.internal_alert',
        requiredPermissions: ['automations:manage:all', 'orders:view:all', 'conversations:view:all'],
        payload: {
          ruleCode: def.code,
          sourceEventId: event.sourceEventId,
          eventType: event.eventType,
          message: typeof cfg.message === 'string' ? cfg.message : `Alerte automatisation ${def.code}`
        }
      });
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'succeeded', attempts: { increment: 1 }, executedAt: new Date() }
      });
      return;
    }

    if (def.actionType === 'escalate_human') {
      if (!event.conversationId) {
        await this.prisma.automationExecution.update({
          where: { id: executionId },
          data: { status: 'skipped', skipOrErrorReason: 'conversation_missing', executedAt: new Date() }
        });
        return;
      }
      await this.conversations.escalateToHuman(
        event.conversationId,
        typeof cfg.reason === 'string' ? cfg.reason : `Escalade règle ${def.code}`,
        event.correlationId
      );
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'succeeded', attempts: { increment: 1 }, executedAt: new Date() }
      });
      return;
    }

    // Notifications WhatsApp transactionnelles (commande confirmée, livraison en cours, etc.)
    const conversationId =
      event.conversationId ??
      (event.contactId
        ? (
            await this.prisma.conversation.findFirst({
              where: { contactId: event.contactId },
              orderBy: { updatedAt: 'desc' }
            })
          )?.id
        : undefined);

    if (!conversationId) {
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'skipped', skipOrErrorReason: 'conversation_missing', executedAt: new Date() }
      });
      return;
    }

    const isTemplate = def.actionType === 'send_whatsapp_template';
    const sent = await this.whatsapp.sendOutboundMessage({
      conversationId,
      origin: 'automation',
      messageType: isTemplate ? 'template' : 'text',
      bodyText: !isTemplate && typeof cfg.bodyText === 'string' ? cfg.bodyText : undefined,
      templateName: isTemplate && typeof cfg.templateName === 'string' ? cfg.templateName : undefined,
      templateLanguage:
        isTemplate && typeof cfg.templateLanguage === 'string' ? cfg.templateLanguage : 'fr',
      purpose: 'transactional',
      idempotencyKey: `auto-exec:${executionId}`,
      correlationId: event.correlationId
    });

    if (sent.message.currentStatus === 'failed') {
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: {
          status: 'retryable',
          attempts: { increment: 1 },
          skipOrErrorReason: sent.message.errorMessage ?? 'WHATSAPP_SEND_FAILED',
          executedAt: new Date()
        }
      });
      return;
    }

    await this.prisma.automationExecution.update({
      where: { id: executionId },
      data: { status: 'succeeded', attempts: { increment: 1 }, executedAt: new Date() }
    });
  }

  /**
   * Dépile par lot toutes les relances et étapes de séquences planifiées arrivées à échéance
   * (appelé périodiquement par apps/worker — v1.2.0).
   */
  async processDueFollowUps(
    now: Date = new Date(),
    limit = 25
  ): Promise<{ scanned: number; processed: number; failed: number }> {
    const due = await this.prisma.automationExecution.findMany({
      where: {
        status: 'pending',
        scheduledFor: { lte: now }
      },
      orderBy: { scheduledFor: 'asc' },
      take: Math.min(Math.max(limit, 1), 100),
      select: { id: true }
    });

    let processed = 0;
    let failed = 0;
    for (const item of due) {
      try {
        await this.executeScheduledFollowUp(item.id, `worker-followup-${item.id}`, now);
        processed += 1;
      } catch {
        failed += 1;
      }
    }
    return { scanned: due.length, processed, failed };
  }
}
