import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { WorkerConfig } from '@tchoply/config';
import {
  DEAD_LETTER_QUEUE_NAME,
  DOMAIN_EVENTS_QUEUE_NAME,
  DeadLetterJobData,
  DomainEventJobData,
  WORKER_CONFIG_TOKEN
} from './queue.constants';

export interface DomainEventPublisher {
  enqueueDomainEvent(job: DomainEventJobData, maxAttempts: number): Promise<void>;
  enqueueDeadLetter(job: DeadLetterJobData): Promise<void>;
}

export function buildRedisConnectionOptions(redisUrl: string) {
  const parsed = new URL(redisUrl);
  const db = parsed.pathname && parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0;
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db: Number.isNaN(db) ? 0 : db,
    maxRetriesPerRequest: null as null
  };
}

@Injectable()
export class BullMqEventPublisher implements DomainEventPublisher, OnModuleDestroy {
  private readonly domainQueue: Queue<DomainEventJobData>;
  private readonly dlq: Queue<DeadLetterJobData>;

  constructor(@Inject(WORKER_CONFIG_TOKEN) config: WorkerConfig) {
    const connection = buildRedisConnectionOptions(config.REDIS_URL);
    this.domainQueue = new Queue<DomainEventJobData>(DOMAIN_EVENTS_QUEUE_NAME, { connection });
    this.dlq = new Queue<DeadLetterJobData>(DEAD_LETTER_QUEUE_NAME, { connection });
  }

  async enqueueDomainEvent(job: DomainEventJobData, maxAttempts: number): Promise<void> {
    await this.domainQueue.add(job.eventType, job, {
      jobId: job.outboxEventId,
      attempts: maxAttempts,
      backoff: {
        type: 'exponential',
        delay: 5000
      },
      removeOnComplete: { count: 1000 },
      removeOnFail: false
    });
  }

  async enqueueDeadLetter(job: DeadLetterJobData): Promise<void> {
    await this.dlq.add('dead-letter', job, {
      removeOnComplete: false,
      removeOnFail: false
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.domainQueue.close(), this.dlq.close()]);
  }
}
