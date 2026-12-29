import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { WhatsAppService } from '../whatsapp/whatsapp.service';

/**
 * Service d'observabilité Prometheus (interne uniquement) et d'exploitation Outbox / DLQ
 * (Doc 08 §7.2 — zéro secret ni donnée client personnelle dans les métriques).
 */
@Injectable()
export class OpsObservabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly whatsapp: WhatsAppService
  ) {}

  async renderPrometheusMetrics(): Promise<string> {
    const [outboxGroups, failedMessages, openConflicts, activeSessions, pendingAutomations] =
      await Promise.all([
        this.prisma.outboxEvent.groupBy({
          by: ['status'],
          _count: { _all: true }
        }),
        this.prisma.message.count({ where: { currentStatus: 'failed' } }),
        this.prisma.deliverySyncConflict.count({ where: { status: 'open' } }),
        this.prisma.userSession.count({
          where: { revokedAt: null, expiresAt: { gt: new Date() } }
        }),
        this.prisma.automationExecution.count({ where: { status: 'pending' } })
      ]);

    const outboxByStatus = new Map<string, number>([
      ['pending', 0],
      ['processing', 0],
      ['published', 0],
      ['failed', 0]
    ]);
    for (const row of outboxGroups) {
      outboxByStatus.set(row.status, row._count._all);
    }

    const mem = process.memoryUsage();
    const lines: string[] = [
      '# HELP tchoply_process_uptime_seconds Durée de fonctionnement du processus API en secondes.',
      '# TYPE tchoply_process_uptime_seconds gauge',
      `tchoply_process_uptime_seconds ${Math.floor(process.uptime())}`,
      '# HELP tchoply_process_resident_memory_bytes Mémoire résidente RSS en octets.',
      '# TYPE tchoply_process_resident_memory_bytes gauge',
      `tchoply_process_resident_memory_bytes ${mem.rss}`,
      '# HELP tchoply_outbox_events_total Nombre d événements dans l outbox transactionnelle par statut.',
      '# TYPE tchoply_outbox_events_total gauge',
      ...[...outboxByStatus.entries()].map(
        ([status, count]) => `tchoply_outbox_events_total{status="${status}"} ${count}`
      ),
      '# HELP tchoply_failed_messages_total Nombre de messages sortants en échec.',
      '# TYPE tchoply_failed_messages_total gauge',
      `tchoply_failed_messages_total ${failedMessages}`,
      '# HELP tchoply_open_sync_conflicts_total Nombre d opérations terrain PWA en conflit.',
      '# TYPE tchoply_open_sync_conflicts_total gauge',
      `tchoply_open_sync_conflicts_total ${openConflicts}`,
      '# HELP tchoply_active_sessions_total Nombre de sessions PostgreSQL actives.',
      '# TYPE tchoply_active_sessions_total gauge',
      `tchoply_active_sessions_total ${activeSessions}`,
      '# HELP tchoply_pending_automations_total Nombre de relances ou automatisations en attente.',
      '# TYPE tchoply_pending_automations_total gauge',
      `tchoply_pending_automations_total ${pendingAutomations}`
    ];

    return `${lines.join('\n')}\n`;
  }

  async getOpsOverview() {
    const [outboxGroups, failedOutboxEvents, failedMessages, pendingAutomationsCount] =
      await Promise.all([
        this.prisma.outboxEvent.groupBy({
          by: ['status'],
          _count: { _all: true }
        }),
        this.prisma.outboxEvent.findMany({
          where: { status: { in: ['failed', 'pending'] } },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            aggregateType: true,
            aggregateId: true,
            eventType: true,
            status: true,
            attempts: true,
            lastError: true,
            correlationId: true,
            createdAt: true
          }
        }),
        this.prisma.message.findMany({
          where: { direction: 'outbound', currentStatus: 'failed' },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            conversationId: true,
            origin: true,
            messageType: true,
            templateName: true,
            errorCode: true,
            errorMessage: true,
            createdAt: true
          }
        }),
        this.prisma.automationExecution.count({ where: { status: 'pending' } })
      ]);

    const counts = { pending: 0, processing: 0, published: 0, failed: 0 };
    for (const row of outboxGroups) {
      if (row.status in counts) {
        counts[row.status as keyof typeof counts] = row._count._all;
      }
    }

    return {
      outboxCounts: counts,
      failedMessagesCount: failedMessages.length,
      pendingAutomationsCount,
      failedOutboxEvents,
      failedMessages
    };
  }

  async retryOutboxEvent(id: string, actor: AuthenticatedActor, correlationId: string) {
    const existing = await this.prisma.outboxEvent.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'OUTBOX_EVENT_NOT_FOUND',
        message: 'Événement outbox introuvable.'
      });
    }
    if (existing.status === 'published') {
      throw new ConflictException({
        code: 'OUTBOX_ALREADY_PUBLISHED',
        message: 'Cet événement a déjà été publié avec succès.'
      });
    }

    const updated = await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'pending',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'ops.outbox_event_retried',
      entityType: 'outbox_event',
      entityId: id,
      afterState: { eventType: existing.eventType, status: 'pending' },
      correlationId
    });

    return updated;
  }

  async retryFailedMessage(messageId: string, actor: AuthenticatedActor, correlationId: string) {
    const msg = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!msg) {
      throw new NotFoundException({
        code: 'MESSAGE_NOT_FOUND',
        message: 'Message introuvable.'
      });
    }
    if (msg.direction !== 'outbound' || msg.currentStatus !== 'failed') {
      throw new ConflictException({
        code: 'MESSAGE_NOT_RETRYABLE',
        message: 'Seul un message sortant en échec peut être relancé.'
      });
    }

    const resent = await this.whatsapp.sendOutboundMessage({
      conversationId: msg.conversationId,
      origin: 'human',
      authorUserId: actor.userId,
      messageType: msg.messageType === 'template' ? 'template' : 'text',
      bodyText: msg.bodyText ?? undefined,
      templateName: msg.templateName ?? undefined,
      purpose: 'transactional',
      idempotencyKey: `ops-retry:${msg.id}:${Date.now()}`,
      correlationId
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'ops.failed_message_retried',
      entityType: 'message',
      entityId: msg.id,
      afterState: { newMessageId: resent.message.id, status: resent.message.currentStatus },
      correlationId
    });

    return resent;
  }
}
