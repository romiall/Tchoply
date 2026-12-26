import { Injectable } from '@nestjs/common';
import type { AuditActorType, AuditEvent, Prisma } from '@prisma/client';
import { redactSecrets } from '@tchoply/config';
import { PrismaService } from '../prisma/prisma.service';

export interface RecordAuditInput {
  actorType: AuditActorType;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  reason?: string | null;
  correlationId: string;
}

export type AuditDbClient = Pick<Prisma.TransactionClient, 'auditEvent'>;

/**
 * Service de journalisation d'audit append-only (NFR-SEC-005, Domain Model §9.2).
 * Aucune méthode de mise à jour ni de suppression n'est exposée.
 * Les secrets sont systématiquement expurgés avant persistance.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: RecordAuditInput, tx?: AuditDbClient): Promise<AuditEvent> {
    const client = tx ?? this.prisma;
    const beforeState = input.beforeState
      ? (redactSecrets(input.beforeState) as Prisma.InputJsonValue)
      : undefined;
    const afterState = input.afterState
      ? (redactSecrets(input.afterState) as Prisma.InputJsonValue)
      : undefined;
    const safeReason = input.reason ? String(redactSecrets(input.reason)).slice(0, 500) : null;

    return client.auditEvent.create({
      data: {
        actorType: input.actorType,
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        beforeState,
        afterState,
        reason: safeReason,
        correlationId: input.correlationId
      }
    });
  }
}
