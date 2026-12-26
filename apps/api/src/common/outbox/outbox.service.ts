import { Injectable } from '@nestjs/common';
import type { OutboxEvent, Prisma } from '@prisma/client';
import { redactSecrets } from '@tchoply/config';
import { PrismaService } from '../prisma/prisma.service';

export interface OutboxEnqueueInput {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  schemaVersion?: number;
  payload: Record<string, unknown>;
  correlationId: string;
  nextAttemptAt?: Date;
}

export type OutboxDbClient = Pick<Prisma.TransactionClient, 'outboxEvent'>;

/**
 * Service d'outbox transactionnelle (Architecture v0.4 §8.2).
 * L'écriture s'effectue dans la même transaction PostgreSQL que la mutation métier,
 * garantissant l'absence de perte d'événement même si Redis est indisponible.
 */
@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueue(input: OutboxEnqueueInput, tx?: OutboxDbClient): Promise<OutboxEvent> {
    const client = tx ?? this.prisma;
    const sanitizedPayload = redactSecrets(input.payload) as Prisma.InputJsonValue;

    return client.outboxEvent.create({
      data: {
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        eventType: input.eventType,
        schemaVersion: input.schemaVersion ?? 1,
        payload: sanitizedPayload,
        correlationId: input.correlationId,
        status: 'pending',
        nextAttemptAt: input.nextAttemptAt ?? new Date()
      }
    });
  }

  async fetchDueEvents(batchSize: number, now: Date = new Date()): Promise<OutboxEvent[]> {
    return this.prisma.outboxEvent.findMany({
      where: {
        status: 'pending',
        nextAttemptAt: { lte: now }
      },
      orderBy: { createdAt: 'asc' },
      take: batchSize
    });
  }

  async markProcessing(id: string): Promise<boolean> {
    const updated = await this.prisma.outboxEvent.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'processing', attempts: { increment: 1 } }
    });
    return updated.count === 1;
  }

  async markPublished(id: string): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'published',
        publishedAt: new Date(),
        lastError: null
      }
    });
  }

  async markRetryOrFailed(
    id: string,
    attempts: number,
    maxAttempts: number,
    errorMessage: string
  ): Promise<'pending' | 'failed'> {
    const safeError = String(redactSecrets(errorMessage)).slice(0, 1000);
    if (attempts >= maxAttempts) {
      await this.prisma.outboxEvent.update({
        where: { id },
        data: { status: 'failed', lastError: safeError }
      });
      return 'failed';
    }

    const backoffSeconds = Math.min(300, Math.pow(2, attempts) * 5);
    const nextAttemptAt = new Date(Date.now() + backoffSeconds * 1000);

    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'pending',
        nextAttemptAt,
        lastError: safeError
      }
    });
    return 'pending';
  }
}
