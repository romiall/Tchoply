export const DOMAIN_EVENTS_QUEUE_NAME = 'tchoply.domain-events';
export const DEAD_LETTER_QUEUE_NAME = 'tchoply.dlq';

export interface DomainEventJobData {
  outboxEventId: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  schemaVersion: number;
  correlationId: string;
  payload?: Record<string, unknown>;
}

export interface DeadLetterJobData {
  sourceQueue: string;
  outboxEventId?: string;
  eventType?: string;
  correlationId?: string;
  attemptsMade: number;
  reason: string;
  failedAt: string;
}

export const WORKER_CONFIG_TOKEN = Symbol('WORKER_CONFIG_TOKEN');
export const EVENT_PUBLISHER_TOKEN = Symbol('EVENT_PUBLISHER_TOKEN');
