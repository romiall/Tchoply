import { Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import {
  AiGatewayService,
  AutomationsService,
  ExtensionsService,
  PrismaService,
  StructuredLoggerService,
  WHATSAPP_ADAPTER_TOKEN,
  type WhatsAppChannelAdapter
} from '@tchoply/api';
import type { WorkerConfig } from '@tchoply/config';
import { Job, Worker } from 'bullmq';
import {
  buildRedisConnectionOptions,
  type DomainEventPublisher
} from './bullmq-event.publisher';
import {
  DOMAIN_EVENTS_QUEUE_NAME,
  DomainEventJobData,
  EVENT_PUBLISHER_TOKEN,
  WORKER_CONFIG_TOKEN
} from './queue.constants';

/**
 * Consommateur BullMQ métier des événements domaine (ADR-0005 / v1.2.0) :
 * - `whatsapp.message_received` / omnicanal -> téléchargement vocal anti-SSRF + STT + passerelle IA contrôlée
 * - événements métier (`order.confirmed`, `conversation.waiting_followup`, etc.) -> moteur d'automatisations
 */
@Injectable()
export class DomainEventsProcessor implements OnModuleInit, OnModuleDestroy {
  private worker: Worker<DomainEventJobData> | null = null;

  constructor(
    @Inject(WORKER_CONFIG_TOKEN) private readonly config: WorkerConfig,
    @Inject(EVENT_PUBLISHER_TOKEN) private readonly publisher: DomainEventPublisher,
    private readonly logger: StructuredLoggerService,
    private readonly prisma: PrismaService,
    private readonly aiGateway: AiGatewayService,
    private readonly automations: AutomationsService,
    @Inject(WHATSAPP_ADAPTER_TOKEN) private readonly whatsappAdapter: WhatsAppChannelAdapter,
    @Optional() private readonly extensions?: ExtensionsService
  ) {}

  onModuleInit(): void {
    if (this.config.NODE_ENV === 'test') {
      return;
    }

    this.worker = new Worker<DomainEventJobData>(
      DOMAIN_EVENTS_QUEUE_NAME,
      async (job: Job<DomainEventJobData>) => {
        await this.handleJob(job);
      },
      {
        connection: buildRedisConnectionOptions(this.config.REDIS_URL),
        concurrency: this.config.WORKER_CONCURRENCY
      }
    );

    this.worker.on('failed', (job, err) => {
      if (!job) return;
      const maxAttempts = job.opts.attempts ?? 1;
      if (job.attemptsMade >= maxAttempts) {
        void this.publisher.enqueueDeadLetter({
          sourceQueue: DOMAIN_EVENTS_QUEUE_NAME,
          outboxEventId: job.data.outboxEventId,
          eventType: job.data.eventType,
          correlationId: job.data.correlationId,
          attemptsMade: job.attemptsMade,
          reason: err.message,
          failedAt: new Date().toISOString()
        });
      }
      this.logger.error('Échec traitement job BullMQ', {
        module: 'worker-domain-events',
        correlationId: job.data.correlationId,
        status: 'failed',
        jobId: job.id,
        eventType: job.data.eventType,
        attemptsMade: job.attemptsMade
      });
    });
  }

  async handleJob(job: Job<DomainEventJobData>): Promise<void> {
    const { eventType, correlationId, outboxEventId, aggregateType, aggregateId } = job.data;

    // Résoudre le payload depuis PostgreSQL (Redis ne transporte que les références minimales — ADR-0005)
    let payload: Record<string, unknown> = job.data.payload ?? {};
    if (!job.data.payload) {
      const row = await this.prisma.outboxEvent.findUnique({
        where: { id: outboxEventId },
        select: { payload: true }
      });
      if (row?.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)) {
        payload = row.payload as Record<string, unknown>;
      }
    }

    // 1. Messages entrants WhatsApp / Messenger / Instagram -> STT vocal + Assistant IA contrôlé
    if (
      eventType === 'whatsapp.message_received' ||
      eventType === 'meta_messenger.message_received' ||
      eventType === 'meta_instagram.message_received'
    ) {
      const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : null;
      const messageId = typeof payload.messageId === 'string' ? payload.messageId : null;
      const messageType = typeof payload.messageType === 'string' ? payload.messageType : 'text';
      const externalMediaId =
        typeof payload.externalMediaId === 'string' ? payload.externalMediaId : null;
      const apiVersion = typeof payload.apiVersion === 'string' ? payload.apiVersion : 'v21.0';
      const optedOut = payload.optedOut === true;

      if (conversationId && !optedOut) {
        // Transcription vocale automatique si note audio reçue avec mediaId Meta
        if (
          messageType === 'audio' &&
          messageId &&
          externalMediaId &&
          this.whatsappAdapter.downloadMedia
        ) {
          try {
            const media = await this.whatsappAdapter.downloadMedia({
              mediaId: externalMediaId,
              apiVersion
            });
            await this.aiGateway.processVoiceMessage({
              conversationId,
              messageId,
              audioBuffer: media.buffer,
              mimeType: media.mimeType,
              correlationId
            });
          } catch (voiceErr) {
            this.logger.warn('Échec téléchargement ou transcription vocale (fallback humain)', {
              module: 'worker-domain-events',
              correlationId,
              conversationId,
              messageId,
              error: voiceErr instanceof Error ? voiceErr.message : 'VOICE_ERROR'
            });
          }
        }

        // Déclenchement contrôlé de l'assistant IA (vérifie controlMode, budget & activation côté serveur)
        await this.aiGateway.processInboundMessage({
          conversationId,
          sourceMessageId: messageId ?? undefined,
          correlationId
        });
      }
    }

    // 2. Routage vers le moteur d'automatisations commerciales (order.confirmed, etc.)
    const contactId = typeof payload.contactId === 'string' ? payload.contactId : null;
    const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : null;
    await this.automations.handleDomainEvent({
      sourceEventId: outboxEventId,
      eventType,
      contactId,
      conversationId,
      payload,
      correlationId
    });

    // 3. Diffusion sécurisée HMAC-SHA256 vers les extensions/ERP abonnés (Phase 2 — M19_EXTENSIONS)
    if (this.extensions) {
      await this.extensions.dispatchEventToExtensions({
        outboxEventId,
        eventType,
        payload,
        correlationId
      });
    }

    this.logger.info('Événement domaine traité par le worker', {
      module: 'worker-domain-events',
      correlationId,
      status: 'processed',
      eventType,
      aggregateType,
      aggregateId
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }
}
