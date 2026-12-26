import { createHash } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface IdempotentExecutionOptions<TResponse> {
  scope: string;
  idempotencyKey: string;
  requestPayload: unknown;
  ttlSeconds?: number;
  execute: () => Promise<{ status: number; body: TResponse }>;
}

export interface IdempotentExecutionResult<TResponse> {
  replayed: boolean;
  status: number;
  body: TResponse;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function computeRequestHash(payload: unknown): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex');
}

/**
 * Enveloppe d'idempotence persistée dans PostgreSQL (NFR-REL-003, US-01.02).
 * - Même clé + même empreinte SHA-256 -> renvoie le résultat initial sans rejouer l'effet métier.
 * - Même clé + payload différent -> refus 409 IDEMPOTENCY_PAYLOAD_MISMATCH.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async execute<TResponse>(
    options: IdempotentExecutionOptions<TResponse>
  ): Promise<IdempotentExecutionResult<TResponse>> {
    const requestHash = computeRequestHash(options.requestPayload);
    const now = new Date();
    const ttlMs = (options.ttlSeconds ?? 86400) * 1000;

    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: {
        scope_idempotencyKey: {
          scope: options.scope,
          idempotencyKey: options.idempotencyKey
        }
      }
    });

    if (existing && existing.expiresAt > now) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
          message:
            'Cette clé d’idempotence a déjà été utilisée avec un contenu différent.'
        });
      }

      if (existing.status === 'completed') {
        return {
          replayed: true,
          status: existing.responseStatus ?? 200,
          body: existing.responseBody as TResponse
        };
      }

      if (existing.status === 'in_progress') {
        throw new ConflictException({
          code: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'Une opération identique est déjà en cours de traitement.'
        });
      }
    }

    const expiresAt = new Date(now.getTime() + ttlMs);

    const record = await this.prisma.idempotencyRecord.upsert({
      where: {
        scope_idempotencyKey: {
          scope: options.scope,
          idempotencyKey: options.idempotencyKey
        }
      },
      create: {
        scope: options.scope,
        idempotencyKey: options.idempotencyKey,
        requestHash,
        status: 'in_progress',
        expiresAt
      },
      update: {
        requestHash,
        status: 'in_progress',
        responseStatus: null,
        responseBody: undefined,
        expiresAt
      }
    });

    try {
      const outcome = await options.execute();

      await this.prisma.idempotencyRecord.update({
        where: { id: record.id },
        data: {
          status: 'completed',
          responseStatus: outcome.status,
          responseBody: outcome.body as Prisma.InputJsonValue
        }
      });

      return {
        replayed: false,
        status: outcome.status,
        body: outcome.body
      };
    } catch (error) {
      await this.prisma.idempotencyRecord.update({
        where: { id: record.id },
        data: { status: 'failed' }
      });
      throw error;
    }
  }
}
