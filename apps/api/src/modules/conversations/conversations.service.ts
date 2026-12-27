import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  ConversationControlMode,
  ConversationCycleStatus,
  ConversationPriority,
  Prisma
} from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { isWithinMeta24hWindow } from '../whatsapp/whatsapp-signature';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import type {
  AddConversationNoteDto,
  AssignConversationDto,
  SendConversationReplyDto,
  UpdateConversationCycleDto
} from './conversations.dto';

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppService,
    private readonly realtime: RealtimeEventsService,
    private readonly audit: AuditService
  ) {}

  private assertConversationScope(
    conv: { assignedToId: string | null },
    actor: AuthenticatedActor
  ): void {
    if (actor.permissions.includes('conversations:view:all')) return;
    if (conv.assignedToId !== actor.userId) {
      throw new ForbiddenException({
        code: 'CONVERSATION_SCOPE_FORBIDDEN',
        message: 'Vous ne pouvez accéder qu’aux conversations qui vous sont affectées.'
      });
    }
  }

  async listConversations(
    params: {
      cycleStatus?: ConversationCycleStatus;
      controlMode?: ConversationControlMode;
      priority?: ConversationPriority;
      unreadOnly?: boolean;
    },
    actor: AuthenticatedActor
  ) {
    const hasGlobal = actor.permissions.includes('conversations:view:all');
    const where: Prisma.ConversationWhereInput = {
      ...(hasGlobal ? {} : { assignedToId: actor.userId }),
      ...(params.cycleStatus ? { cycleStatus: params.cycleStatus } : {}),
      ...(params.controlMode ? { controlMode: params.controlMode } : {}),
      ...(params.priority ? { priority: params.priority } : {}),
      ...(params.unreadOnly ? { unreadCount: { gt: 0 } } : {})
    };

    const items = await this.prisma.conversation.findMany({
      where,
      orderBy: [{ priority: 'desc' }, { lastMessageAt: 'desc' }],
      take: 100
    });

    const now = new Date();
    return items.map((c) => ({
      ...c,
      isWithin24hWindow: isWithinMeta24hWindow(c.lastInboundAt, now)
    }));
  }

  async getConversationDetail(conversationId: string, actor: AuthenticatedActor) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 200 },
        notes: { orderBy: { createdAt: 'asc' }, take: 100 },
        events: { orderBy: { createdAt: 'desc' }, take: 50 }
      }
    });
    if (!conv) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation introuvable.'
      });
    }
    this.assertConversationScope(conv, actor);

    return {
      ...conv,
      isWithin24hWindow: isWithinMeta24hWindow(conv.lastInboundAt)
    };
  }

  /**
   * Note interne stockée strictement dans conversation_note : ne déclenche JAMAIS d'envoi client (US-08.01).
   */
  async addInternalNote(
    conversationId: string,
    dto: AddConversationNoteDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }
    this.assertConversationScope(conv, actor);

    const note = await this.prisma.conversationNote.create({
      data: {
        conversationId,
        authorId: actor.userId,
        content: dto.content.trim()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'conversations.internal_note_added',
      entityType: 'conversation_note',
      entityId: note.id,
      afterState: { conversationId },
      correlationId
    });
    return note;
  }

  async sendHumanReply(
    conversationId: string,
    dto: SendConversationReplyDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }
    this.assertConversationScope(conv, actor);

    return this.whatsapp.sendOutboundMessage({
      conversationId,
      origin: 'human',
      authorUserId: actor.userId,
      messageType: dto.messageType,
      bodyText: dto.bodyText,
      templateName: dto.templateName,
      templateLanguage: dto.templateLanguage,
      templateVariables: dto.templateVariables,
      purpose: 'transactional',
      idempotencyKey: dto.idempotencyKey,
      correlationId
    });
  }

  /**
   * Reprise humaine immédiate (FR-CONV-005/006, Workflows §8.3, QA-WF-12) :
   * incrémente atomiquement control_version et annule toute interaction IA en cours.
   */
  async takeover(
    conversationId: string,
    actor: AuthenticatedActor,
    reason: string | undefined,
    correlationId: string
  ) {
    return this.setControlMode({
      conversationId,
      targetMode: 'human_active',
      assignToUserId: actor.userId,
      actorType: 'user',
      actorId: actor.userId,
      reason: reason ?? 'Reprise humaine opérateur',
      correlationId
    });
  }

  async pauseAi(
    conversationId: string,
    actor: AuthenticatedActor,
    reason: string | undefined,
    correlationId: string
  ) {
    return this.setControlMode({
      conversationId,
      targetMode: 'ai_paused',
      actorType: 'user',
      actorId: actor.userId,
      reason: reason ?? 'Pause IA demandée',
      correlationId
    });
  }

  async escalateToHuman(
    conversationId: string,
    reason: string,
    correlationId: string
  ) {
    const updated = await this.setControlMode({
      conversationId,
      targetMode: 'ai_paused',
      actorType: 'ai',
      actorId: null,
      reason,
      correlationId,
      elevatePriority: 'high'
    });
    return updated;
  }

  /**
   * Réactivation explicite de l'IA (FR-CONV-007, Workflows §8.4) :
   * incrémente control_version sans jamais rejouer d'anciens jobs IA.
   */
  async resumeAi(
    conversationId: string,
    actor: AuthenticatedActor,
    reason: string | undefined,
    correlationId: string
  ) {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }
    if (conv.cycleStatus === 'closed') {
      throw new ConflictException({
        code: 'CONVERSATION_CLOSED',
        message: 'Impossible de réactiver l’IA sur une conversation fermée.'
      });
    }

    const aiTextConfig = await this.prisma.aiConfiguration.findUnique({
      where: { category: 'text' }
    });
    if (aiTextConfig && !aiTextConfig.enabled) {
      throw new ConflictException({
        code: 'AI_TEXT_CAPABILITY_DISABLED',
        message: 'La capacité IA textuelle est désactivée sur cette instance.'
      });
    }

    return this.setControlMode({
      conversationId,
      targetMode: 'ai_active',
      actorType: 'user',
      actorId: actor.userId,
      reason: reason ?? 'Réactivation explicite de l’IA',
      correlationId
    });
  }

  /**
   * Changement d'état de cycle (new/open/waiting/resolved/closed) :
   * ne réactive JAMAIS l'IA implicitement (US-08.01, Workflows §8.1).
   */
  async updateCycleStatus(
    conversationId: string,
    dto: UpdateConversationCycleDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }
    this.assertConversationScope(existing, actor);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.conversation.update({
        where: { id: conversationId },
        data: {
          cycleStatus: dto.cycleStatus,
          ...(dto.cycleStatus === 'resolved' || dto.cycleStatus === 'closed'
            ? { unreadCount: 0 }
            : {})
        }
      });

      await tx.conversationEvent.create({
        data: {
          conversationId,
          eventType: 'cycle_status_changed',
          previousCycleStatus: existing.cycleStatus,
          newCycleStatus: dto.cycleStatus,
          controlVersion: existing.controlVersion,
          actorType: 'user',
          actorId: actor.userId,
          reason: dto.reason ?? null
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'conversations.cycle_updated',
          entityType: 'conversation',
          entityId: conversationId,
          beforeState: { cycleStatus: existing.cycleStatus, controlMode: existing.controlMode },
          afterState: { cycleStatus: updated.cycleStatus, controlMode: updated.controlMode },
          correlationId
        },
        tx
      );
      return updated;
    });
  }

  async assignConversation(
    conversationId: string,
    dto: AssignConversationDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.conversation.update({
        where: { id: conversationId },
        data: { assignedToId: dto.assignedToId }
      });

      await tx.conversationAssignmentHistory.create({
        data: {
          conversationId,
          previousAssigneeId: existing.assignedToId,
          newAssigneeId: dto.assignedToId,
          actorId: actor.userId,
          reason: dto.reason ?? null
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'conversations.assigned',
          entityType: 'conversation',
          entityId: conversationId,
          beforeState: { assignedToId: existing.assignedToId },
          afterState: { assignedToId: dto.assignedToId },
          correlationId
        },
        tx
      );

      return updated;
    });
  }

  async updatePriority(
    conversationId: string,
    priority: ConversationPriority,
    actor: AuthenticatedActor
  ) {
    const existing = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }
    this.assertConversationScope(existing, actor);
    return this.prisma.conversation.update({
      where: { id: conversationId },
      data: { priority }
    });
  }

  private async setControlMode(params: {
    conversationId: string;
    targetMode: ConversationControlMode;
    assignToUserId?: string;
    actorType: 'user' | 'ai' | 'system';
    actorId: string | null;
    reason: string;
    correlationId: string;
    elevatePriority?: ConversationPriority;
  }) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.conversation.findUnique({
        where: { id: params.conversationId }
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'CONVERSATION_NOT_FOUND',
          message: 'Conversation introuvable.'
        });
      }

      const nextVersion = existing.controlVersion + 1;
      const conv = await tx.conversation.update({
        where: { id: params.conversationId },
        data: {
          controlMode: params.targetMode,
          controlVersion: nextVersion,
          ...(params.assignToUserId ? { assignedToId: params.assignToUserId } : {}),
          ...(params.elevatePriority ? { priority: params.elevatePriority } : {}),
          ...(existing.cycleStatus === 'new' && params.targetMode === 'human_active'
            ? { cycleStatus: 'open' }
            : {})
        }
      });

      // Annuler immédiatement les jobs/interactions IA en attente ou en cours si reprise humaine ou pause
      if (params.targetMode !== 'ai_active') {
        await tx.aiInteraction.updateMany({
          where: {
            conversationId: params.conversationId,
            status: { in: ['requested', 'running'] }
          },
          data: {
            status: 'cancelled_by_takeover',
            completedAt: new Date()
          }
        });
      }

      await tx.conversationEvent.create({
        data: {
          conversationId: params.conversationId,
          eventType: `control_mode_${params.targetMode}`,
          previousControlMode: existing.controlMode,
          newControlMode: params.targetMode,
          controlVersion: nextVersion,
          actorType: params.actorType,
          actorId: params.actorId,
          reason: params.reason
        }
      });

      await this.audit.record(
        {
          actorType: params.actorType,
          actorId: params.actorId,
          action: `conversations.control_${params.targetMode}`,
          entityType: 'conversation',
          entityId: params.conversationId,
          beforeState: {
            controlMode: existing.controlMode,
            controlVersion: existing.controlVersion
          },
          afterState: {
            controlMode: conv.controlMode,
            controlVersion: conv.controlVersion
          },
          reason: params.reason,
          correlationId: params.correlationId
        },
        tx
      );

      return conv;
    });

    this.realtime.publish({
      type: 'conversation.control_changed',
      requiredPermissions: ['conversations:view:all', 'conversations:view:assigned_only'],
      globalViewPermission: 'conversations:view:all',
      assignedUserId: updated.assignedToId,
      payload: {
        conversationId: updated.id,
        controlMode: updated.controlMode,
        controlVersion: updated.controlVersion,
        priority: updated.priority
      }
    });

    return updated;
  }
}
