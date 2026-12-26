import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OutboxService, StructuredLoggerService } from '@tchoply/api';
import type { WorkerConfig } from '@tchoply/config';
import type { DomainEventPublisher } from '../queues/bullmq-event.publisher';
import {
  DOMAIN_EVENTS_QUEUE_NAME,
  EVENT_PUBLISHER_TOKEN,
  WORKER_CONFIG_TOKEN
} from '../queues/queue.constants';

export interface OutboxDispatchSummary {
  claimed: number;
  published: number;
  requeued: number;
  failed: number;
}

/**
 * Dispatcher d'outbox transactionnelle (US-01.02, Architecture §8.2).
 * Lit périodiquement PostgreSQL et publie les références minimales dans BullMQ/Redis.
 * En cas de coupure Redis, les événements restent en base et sont publiés dès le retour.
 */
@Injectable()
export class OutboxDispatcherService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly outbox: OutboxService,
    @Inject(EVENT_PUBLISHER_TOKEN) private readonly publisher: DomainEventPublisher,
    private readonly logger: StructuredLoggerService,
    @Inject(WORKER_CONFIG_TOKEN) private readonly config: WorkerConfig
  ) {}

  onModuleInit(): void {
    if (this.config.NODE_ENV === 'test') {
      return;
    }
    this.timer = setInterval(() => {
      void this.dispatchOnce();
    }, this.config.OUTBOX_POLL_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async dispatchOnce(): Promise<OutboxDispatchSummary> {
    const summary: OutboxDispatchSummary = {
      claimed: 0,
      published: 0,
      requeued: 0,
      failed: 0
    };

    if (this.running) {
      return summary;
    }
    this.running = true;

    try {
      const dueEvents = await this.outbox.fetchDueEvents(this.config.OUTBOX_BATCH_SIZE);

      for (const evt of dueEvents) {
        const currentAttempt = evt.attempts + 1;
        const claimed = await this.outbox.markProcessing(evt.id);
        if (!claimed) {
          continue;
        }
        summary.claimed += 1;

        try {
          await this.publisher.enqueueDomainEvent(
            {
              outboxEventId: evt.id,
              aggregateType: evt.aggregateType,
              aggregateId: evt.aggregateId,
              eventType: evt.eventType,
              schemaVersion: evt.schemaVersion,
              correlationId: evt.correlationId
            },
            this.config.OUTBOX_MAX_ATTEMPTS
          );
          await this.outbox.markPublished(evt.id);
          summary.published += 1;
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          const nextState = await this.outbox.markRetryOrFailed(
            evt.id,
            currentAttempt,
            this.config.OUTBOX_MAX_ATTEMPTS,
            reason
          );

          if (nextState === 'failed') {
            summary.failed += 1;
            await this.publisher
              .enqueueDeadLetter({
                sourceQueue: DOMAIN_EVENTS_QUEUE_NAME,
                outboxEventId: evt.id,
                eventType: evt.eventType,
                correlationId: evt.correlationId,
                attemptsMade: currentAttempt,
                reason,
                failedAt: new Date().toISOString()
              })
              .catch(() => undefined);

            this.logger.error('Événement outbox basculé en échec permanent (DLQ)', {
              module: 'worker-outbox',
              correlationId: evt.correlationId,
              status: 'failed',
              outboxEventId: evt.id,
              eventType: evt.eventType,
              attempts: currentAttempt
            });
          } else {
            summary.requeued += 1;
            this.logger.warn('Échec temporaire de publication outbox, reprise planifiée', {
              module: 'worker-outbox',
              correlationId: evt.correlationId,
              status: 'requeued',
              outboxEventId: evt.id,
              attempts: currentAttempt
            });
          }
        }
      }

      return summary;
    } finally {
      this.running = false;
    }
  }
}
