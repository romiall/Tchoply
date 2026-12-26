import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { StructuredLoggerService } from '@tchoply/api';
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
 * Consommateur BullMQ des événements domaine (ADR-0005).
 * Les gestionnaires métier (WhatsApp, IA, automatisations, exports) s'y enregistrent
 * dans les jalons suivants sans dupliquer les règles de apps/api.
 */
@Injectable()
export class DomainEventsProcessor implements OnModuleInit, OnModuleDestroy {
  private worker: Worker<DomainEventJobData> | null = null;

  constructor(
    @Inject(WORKER_CONFIG_TOKEN) private readonly config: WorkerConfig,
    @Inject(EVENT_PUBLISHER_TOKEN) private readonly publisher: DomainEventPublisher,
    private readonly logger: StructuredLoggerService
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
    this.logger.info('Événement domaine reçu par le worker', {
      module: 'worker-domain-events',
      correlationId: job.data.correlationId,
      status: 'processed',
      eventType: job.data.eventType,
      aggregateType: job.data.aggregateType,
      aggregateId: job.data.aggregateId
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }
}
