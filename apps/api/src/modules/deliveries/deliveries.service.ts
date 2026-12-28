import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { DeliveryMissionStatus, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import { SettingsService } from '../settings/settings.service';
import { StockLedgerService } from '../stocks/stock-ledger.service';
import type {
  AssignMissionDto,
  CreateMissionDto,
  DeliveryProofInputDto,
  ResolveSyncConflictDto,
  SyncDeliveryBatchDto,
  SyncDeliveryOperationDto,
  TransitionMissionDto
} from './deliveries.dto';
import { assertMissionTransitionAllowed } from './mission-state-machine';

const ELIGIBLE_ORDER_STATUSES_FOR_MISSION = new Set([
  'confirmed',
  'preparing',
  'ready',
  'delivery_issue'
]);

const ACTIVE_MISSION_STATUSES: DeliveryMissionStatus[] = [
  'planned',
  'assigned',
  'in_transit',
  'arrived'
];

export interface SyncOperationOutcome {
  clientOperationUuid: string;
  missionId: string;
  outcome: 'confirmed' | 'already_processed' | 'rejected' | 'conflict';
  status?: DeliveryMissionStatus;
  serverVersion?: number;
  code?: string;
  message?: string;
  conflictId?: string;
  declaredPaymentId?: string | null;
}

function isProofPayloadValid(proof: DeliveryProofInputDto): boolean {
  if (proof.proofType === 'photo' || proof.proofType === 'signature') {
    return Boolean(proof.mediaAssetId);
  }
  if (proof.proofType === 'recipient_code') {
    return Boolean(proof.codeValue && proof.codeValue.trim().length > 0);
  }
  return Boolean(proof.notes && proof.notes.trim().length > 0);
}

/**
 * Module M11 — Missions de livraison Back-Office, preuves, incidents et synchronisation
 * par lot idempotente de la PWA hors-ligne (ADR-0006, ADR-0009, ADR-0011, QA-WF-04..07, QA-WF-17).
 */
@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLedger: StockLedgerService,
    private readonly numbering: NumberingService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeEventsService
  ) {}

  private hasGlobalView(actor: AuthenticatedActor): boolean {
    return (
      actor.permissions.includes('deliveries:view:all') ||
      actor.permissions.includes('deliveries:manage:all')
    );
  }

  private assertMissionScope(
    mission: { courierUserId: string | null },
    actor: AuthenticatedActor
  ): void {
    if (this.hasGlobalView(actor)) return;
    if (mission.courierUserId !== actor.userId) {
      throw new ForbiddenException({
        code: 'MISSION_SCOPE_FORBIDDEN',
        message: 'Vous ne pouvez accéder qu’aux missions de livraison qui vous sont affectées.'
      });
    }
  }

  async listMissions(
    params: { status?: DeliveryMissionStatus; courierUserId?: string },
    actor: AuthenticatedActor
  ) {
    const globalView = this.hasGlobalView(actor);
    const where: Prisma.DeliveryMissionWhereInput = {
      ...(globalView
        ? params.courierUserId
          ? { courierUserId: params.courierUserId }
          : {}
        : { courierUserId: actor.userId }),
      ...(params.status ? { status: params.status } : {})
    };

    const missions = await this.prisma.deliveryMission.findMany({
      where,
      orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalMinor: true,
            currencyCode: true,
            currencyExponent: true,
            contact: { select: { id: true, fullName: true } }
          }
        },
        lines: true,
        proofs: true,
        incidents: true,
        syncConflicts: { where: { status: 'open' } }
      }
    });

    return missions.map((m) => ({
      ...m,
      lines: m.lines.map((l) => ({
        ...l,
        plannedQty: Number(l.plannedQty),
        deliveredQty: Number(l.deliveredQty),
        refusedQty: Number(l.refusedQty)
      }))
    }));
  }

  async getMission(missionId: string, actor: AuthenticatedActor) {
    const mission = await this.prisma.deliveryMission.findUnique({
      where: { id: missionId },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalMinor: true,
            currencyCode: true,
            currencyExponent: true,
            deliveryAddress: true,
            deliveryNotes: true,
            contact: { select: { id: true, fullName: true } }
          }
        },
        lines: true,
        assignmentHistory: { orderBy: { createdAt: 'desc' } },
        transitions: { orderBy: { createdAt: 'asc' } },
        proofs: { orderBy: { createdAt: 'asc' } },
        incidents: { orderBy: { createdAt: 'desc' } },
        syncConflicts: { orderBy: { createdAt: 'desc' } },
        payments: { orderBy: { createdAt: 'desc' } }
      }
    });

    if (!mission) {
      throw new NotFoundException({
        code: 'DELIVERY_MISSION_NOT_FOUND',
        message: 'Mission de livraison introuvable.'
      });
    }
    this.assertMissionScope(mission, actor);

    return {
      ...mission,
      lines: mission.lines.map((l) => ({
        ...l,
        plannedQty: Number(l.plannedQty),
        deliveredQty: Number(l.deliveredQty),
        refusedQty: Number(l.refusedQty)
      }))
    };
  }

  async createMission(
    dto: CreateMissionDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const defaultProofTypes = await this.settings.getSettingValue<string[]>(
      'deliveries.required_proof_types',
      ['photo']
    );

    const mission = await this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({
        where: { id: dto.orderId },
        include: { lines: true }
      });
      if (!order) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Commande introuvable.'
        });
      }
      if (!ELIGIBLE_ORDER_STATUSES_FOR_MISSION.has(order.status)) {
        throw new ConflictException({
          code: 'ORDER_NOT_ELIGIBLE_FOR_DELIVERY',
          message: `Impossible de créer une mission pour une commande au statut "${order.status}".`
        });
      }

      const activeExisting = await tx.deliveryMission.findFirst({
        where: { orderId: order.id, status: { in: ACTIVE_MISSION_STATUSES } }
      });
      if (activeExisting) {
        throw new ConflictException({
          code: 'ACTIVE_MISSION_ALREADY_EXISTS',
          message: `Une mission active (${activeExisting.missionNumber}) existe déjà pour cette commande.`
        });
      }

      const missionNumber = await this.numbering.allocateNextNumber('delivery_mission', tx);
      const initialStatus: DeliveryMissionStatus = dto.courierUserId ? 'assigned' : 'planned';
      const proofTypes = dto.requiredProofTypes ?? defaultProofTypes;

      const created = await tx.deliveryMission.create({
        data: {
          missionNumber,
          orderId: order.id,
          status: initialStatus,
          courierUserId: dto.courierUserId ?? null,
          deliveryZoneId: order.deliveryZoneId,
          deliveryAddress: order.deliveryAddress,
          requiredProofTypes: proofTypes as Prisma.InputJsonValue,
          scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
          version: 1,
          createdById: actor.userId,
          lines: {
            create: order.lines.map((l) => ({
              orderLineId: l.id,
              variantId: l.variantId,
              plannedQty: l.quantity,
              deliveredQty: 0,
              refusedQty: 0
            }))
          },
          transitions: {
            create: {
              fromStatus: null,
              toStatus: initialStatus,
              actorId: actor.userId,
              source: 'online',
              reason: 'Création de la mission',
              correlationId
            }
          },
          ...(dto.courierUserId
            ? {
                assignmentHistory: {
                  create: {
                    previousCourierId: null,
                    newCourierId: dto.courierUserId,
                    actorId: actor.userId,
                    reason: 'Affectation initiale'
                  }
                }
              }
            : {})
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'deliveries.mission_created',
          entityType: 'delivery_mission',
          entityId: created.id,
          afterState: {
            missionNumber: created.missionNumber,
            orderId: order.id,
            status: created.status,
            courierUserId: created.courierUserId
          },
          correlationId
        },
        tx
      );

      return created;
    });

    this.realtime.publish({
      type: 'delivery.mission_created',
      requiredPermissions: ['deliveries:view:all', 'deliveries:manage:all', 'deliveries:execute:own'],
      globalViewPermission: 'deliveries:view:all',
      assignedUserId: mission.courierUserId,
      payload: { missionId: mission.id, missionNumber: mission.missionNumber, status: mission.status }
    });

    return mission;
  }

  async assignMission(
    missionId: string,
    dto: AssignMissionDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.deliveryMission.findUnique({ where: { id: missionId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'DELIVERY_MISSION_NOT_FOUND',
          message: 'Mission de livraison introuvable.'
        });
      }
      if (existing.status === 'delivered' || existing.status === 'cancelled') {
        throw new ConflictException({
          code: 'MISSION_TERMINAL_NOT_ASSIGNABLE',
          message: `Impossible de réaffecter une mission au statut "${existing.status}".`
        });
      }

      const nextStatus: DeliveryMissionStatus =
        existing.status === 'planned' ||
        existing.status === 'failed' ||
        existing.status === 'rescheduled'
          ? 'assigned'
          : existing.status;

      const mission = await tx.deliveryMission.update({
        where: { id: missionId },
        data: {
          courierUserId: dto.courierUserId,
          status: nextStatus,
          version: { increment: 1 }
        }
      });

      await tx.missionAssignmentHistory.create({
        data: {
          missionId,
          previousCourierId: existing.courierUserId,
          newCourierId: dto.courierUserId,
          actorId: actor.userId,
          reason: dto.reason?.trim() ?? null
        }
      });

      if (nextStatus !== existing.status) {
        await tx.missionTransition.create({
          data: {
            missionId,
            fromStatus: existing.status,
            toStatus: nextStatus,
            actorId: actor.userId,
            source: 'online',
            reason: dto.reason?.trim() ?? 'Affectation livreur',
            correlationId
          }
        });
      }

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'deliveries.mission_assigned',
          entityType: 'delivery_mission',
          entityId: missionId,
          beforeState: { courierUserId: existing.courierUserId, version: existing.version },
          afterState: { courierUserId: mission.courierUserId, version: mission.version },
          reason: dto.reason ?? null,
          correlationId
        },
        tx
      );

      return mission;
    });

    this.realtime.publish({
      type: 'delivery.mission_assigned',
      requiredPermissions: ['deliveries:view:all', 'deliveries:manage:all', 'deliveries:execute:own'],
      globalViewPermission: 'deliveries:view:all',
      assignedUserId: updated.courierUserId,
      payload: { missionId: updated.id, courierUserId: updated.courierUserId, version: updated.version }
    });

    // V1 Extended US-15.03 : notification de secours terrain configurable sur mission urgente
    if (dto.urgent) {
      const fallbackCfg = await this.settings.getSettingValue<{
        enabled?: boolean;
        channel?: string;
        templateName?: string | null;
      }>('deliveries.fallback_alert_channel', { enabled: false, channel: 'internal_sse', templateName: null });

      if (fallbackCfg?.enabled) {
        await this.outbox.enqueue({
          aggregateType: 'delivery_mission',
          aggregateId: updated.id,
          eventType: 'delivery.urgent_fallback_alert',
          payload: {
            missionId: updated.id,
            missionNumber: updated.missionNumber,
            courierUserId: updated.courierUserId,
            channel: fallbackCfg.channel ?? 'internal_sse',
            templateName: fallbackCfg.templateName ?? null
          },
          correlationId
        });

        this.realtime.publish({
          type: 'delivery.urgent_fallback_alert',
          requiredPermissions: ['deliveries:execute:own', 'deliveries:manage:all'],
          globalViewPermission: 'deliveries:manage:all',
          assignedUserId: updated.courierUserId,
          payload: {
            missionId: updated.id,
            missionNumber: updated.missionNumber,
            channel: fallbackCfg.channel ?? 'internal_sse',
            urgent: true
          }
        });
      }
    }

    return updated;
  }

  /**
   * Transition en ligne d'une mission (Back-Office ou livreur connecté).
   */
  async transitionMission(
    missionId: string,
    dto: TransitionMissionDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.deliveryMission.findUnique({ where: { id: missionId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'DELIVERY_MISSION_NOT_FOUND',
        message: 'Mission de livraison introuvable.'
      });
    }
    this.assertMissionScope(existing, actor);

    const opUuid =
      dto.clientOperationUuid ?? `online:${missionId}:${dto.toStatus}:v${existing.version}:${correlationId}`;

    const result = await this.executeSingleOperation(
      {
        missionId,
        clientOperationUuid: opUuid,
        expectedVersion: existing.version,
        toStatus: dto.toStatus,
        reasonCode: dto.reasonCode,
        reason: dto.reason,
        proofs: dto.proofs,
        declaredPayment: dto.declaredPayment
      },
      actor,
      'online',
      correlationId
    );

    if (result.outcome === 'rejected') {
      throw new UnprocessableEntityException({
        code: result.code ?? 'DELIVERY_TRANSITION_REJECTED',
        message: result.message ?? 'Transition de mission refusée.'
      });
    }
    if (result.outcome === 'conflict') {
      throw new ConflictException({
        code: result.code ?? 'DELIVERY_VERSION_CONFLICT',
        message: result.message ?? 'Conflit de version sur la mission.'
      });
    }
    return result;
  }

  /**
   * Synchronisation par lot idempotente des opérations hors-ligne PWA (Domain Model §8.2,
   * US-11.02, QA-WF-04, QA-WF-05, QA-WF-06, QA-WF-07, QA-WF-17).
   */
  async syncOfflineBatch(
    dto: SyncDeliveryBatchDto,
    actor: AuthenticatedActor,
    correlationId: string
  ): Promise<{ results: SyncOperationOutcome[] }> {
    // Contrôle de révocation actif (ADR-0011, QA-WF-17)
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { id: true, status: true }
    });
    if (!user || user.status !== 'active') {
      await this.audit.record({
        actorType: 'user',
        actorId: actor.userId,
        action: 'deliveries.sync_blocked_revoked_user',
        entityType: 'user',
        entityId: actor.userId,
        reason: 'Tentative de synchronisation PWA avec compte désactivé/révoqué',
        correlationId
      });
      throw new UnauthorizedException({
        code: 'COURIER_ACCOUNT_REVOKED',
        message: 'Compte livreur désactivé ou session révoquée : synchronisation refusée.'
      });
    }

    const results: SyncOperationOutcome[] = [];
    for (const op of dto.operations) {
      const outcome = await this.executeSingleOperation(op, actor, 'offline_pwa', correlationId);
      results.push(outcome);
    }

    return { results };
  }

  async listConflicts(status?: 'open' | 'resolved') {
    return this.prisma.deliverySyncConflict.findMany({
      where: status ? { status } : undefined,
      include: {
        mission: { select: { id: true, missionNumber: true, status: true, courierUserId: true, version: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
  }

  async resolveConflict(
    conflictId: string,
    dto: ResolveSyncConflictDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const conflict = await this.prisma.deliverySyncConflict.findUnique({ where: { id: conflictId } });
    if (!conflict) {
      throw new NotFoundException({
        code: 'SYNC_CONFLICT_NOT_FOUND',
        message: 'Conflit de synchronisation introuvable.'
      });
    }
    if (conflict.status === 'resolved') {
      return conflict;
    }

    const updated = await this.prisma.deliverySyncConflict.update({
      where: { id: conflictId },
      data: {
        status: 'resolved',
        resolvedById: actor.userId,
        resolutionNotes: `[${dto.action}] ${dto.resolutionNotes.trim()}`,
        resolvedAt: new Date()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'deliveries.sync_conflict_resolved',
      entityType: 'delivery_sync_conflict',
      entityId: conflictId,
      afterState: { action: dto.action, missionId: conflict.missionId },
      reason: dto.resolutionNotes.trim(),
      correlationId
    });

    return updated;
  }

  private async executeSingleOperation(
    op: SyncDeliveryOperationDto,
    actor: AuthenticatedActor,
    source: 'online' | 'offline_pwa',
    correlationId: string
  ): Promise<SyncOperationOutcome> {
    // 1. Idempotence stricte par UUID local (QA-WF-04) : rejouer retourne already_processed sans second effet
    const existingTransition = await this.prisma.missionTransition.findUnique({
      where: { clientOperationUuid: op.clientOperationUuid }
    });
    if (existingTransition) {
      const current = await this.prisma.deliveryMission.findUnique({
        where: { id: existingTransition.missionId }
      });
      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: existingTransition.missionId,
        outcome: 'already_processed',
        status: current?.status ?? existingTransition.toStatus,
        serverVersion: current?.version
      };
    }

    const existingConflict = await this.prisma.deliverySyncConflict.findUnique({
      where: { clientOperationUuid: op.clientOperationUuid }
    });
    if (existingConflict) {
      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: existingConflict.missionId,
        outcome: 'conflict',
        conflictId: existingConflict.id,
        serverVersion: existingConflict.serverVersion,
        code: 'SYNC_CONFLICT_ALREADY_RECORDED',
        message: existingConflict.conflictReason
      };
    }

    const mission = await this.prisma.deliveryMission.findUnique({
      where: { id: op.missionId },
      include: { order: true, proofs: true, lines: true }
    });
    if (!mission) {
      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: op.missionId,
        outcome: 'rejected',
        code: 'DELIVERY_MISSION_NOT_FOUND',
        message: 'Mission de livraison introuvable.'
      };
    }

    const isManager = actor.permissions.includes('deliveries:manage:all');

    // 2. Détection de conflit d'affectation / version / annulation (QA-WF-05)
    const courierMismatch = !isManager && mission.courierUserId !== actor.userId;
    const versionMismatch = source === 'offline_pwa' && mission.version !== op.expectedVersion;
    const alreadyCancelledOrDelivered =
      source === 'offline_pwa' &&
      (mission.status === 'cancelled' || mission.status === 'delivered');

    if (courierMismatch || versionMismatch || alreadyCancelledOrDelivered) {
      const conflictReason = courierMismatch
        ? 'Mission réaffectée à un autre livreur côté serveur avant synchronisation.'
        : alreadyCancelledOrDelivered
          ? `Mission déjà clôturée côté serveur (${mission.status}) avant synchronisation.`
          : `Version serveur modifiée (attendu v${op.expectedVersion}, serveur v${mission.version}).`;

      const conflict = await this.prisma.deliverySyncConflict.create({
        data: {
          missionId: mission.id,
          courierUserId: actor.userId,
          clientOperationUuid: op.clientOperationUuid,
          expectedVersion: op.expectedVersion,
          serverVersion: mission.version,
          attemptedPayload: op as unknown as Prisma.InputJsonValue,
          conflictReason,
          status: 'open'
        }
      });

      await this.audit.record({
        actorType: 'user',
        actorId: actor.userId,
        action: 'deliveries.sync_conflict_detected',
        entityType: 'delivery_sync_conflict',
        entityId: conflict.id,
        afterState: {
          missionId: mission.id,
          expectedVersion: op.expectedVersion,
          serverVersion: mission.version
        },
        reason: conflictReason,
        correlationId
      });

      this.realtime.publish({
        type: 'delivery.sync_conflict',
        requiredPermissions: ['deliveries:view:all', 'deliveries:manage:all'],
        payload: { conflictId: conflict.id, missionId: mission.id, conflictReason }
      });

      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: mission.id,
        outcome: 'conflict',
        conflictId: conflict.id,
        serverVersion: mission.version,
        code: 'DELIVERY_SYNC_CONFLICT',
        message: conflictReason
      };
    }

    // 3. Vérification de la machine à états canonique
    try {
      assertMissionTransitionAllowed(mission.status, op.toStatus);
    } catch (err) {
      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: mission.id,
        outcome: 'rejected',
        code: 'MISSION_INVALID_TRANSITION',
        message: err instanceof Error ? err.message : 'Transition non autorisée.'
      };
    }

    // 4. Contrôle strict des preuves obligatoires avant passage à delivered (QA-WF-06)
    if (op.toStatus === 'delivered') {
      const requiredTypes = Array.isArray(mission.requiredProofTypes)
        ? (mission.requiredProofTypes as string[])
        : [];
      const incomingValidTypes = new Set(
        (op.proofs ?? []).filter(isProofPayloadValid).map((p) => p.proofType)
      );
      const existingTypes = new Set(mission.proofs.map((p) => p.proofType));

      const missing = requiredTypes.filter(
        (reqType) => !existingTypes.has(reqType as never) && !incomingValidTypes.has(reqType as never)
      );
      if (missing.length > 0) {
        return {
          clientOperationUuid: op.clientOperationUuid,
          missionId: mission.id,
          outcome: 'rejected',
          code: 'DELIVERY_PROOF_REQUIRED',
          message: `Preuve(s) obligatoire(s) manquante(s) pour clôturer la livraison : ${missing.join(', ')}.`
        };
      }
    }

    if ((op.toStatus === 'failed' || op.toStatus === 'rescheduled') && !op.reason?.trim()) {
      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: mission.id,
        outcome: 'rejected',
        code: 'DELIVERY_INCIDENT_REASON_REQUIRED',
        message: 'Un motif explicite est obligatoire pour enregistrer un échec ou un report.'
      };
    }

    // 5. Exécution atomique PostgreSQL (Domain Model §8.2)
    try {
      const committed = await this.prisma.$transaction(async (tx) => {
        // Enregistrement des preuves fournies
        for (const proof of op.proofs ?? []) {
          if (!isProofPayloadValid(proof)) continue;
          await tx.deliveryProof.create({
            data: {
              missionId: mission.id,
              proofType: proof.proofType,
              mediaAssetId: proof.mediaAssetId ?? null,
              codeValue: proof.codeValue?.trim() ?? null,
              notes: proof.notes?.trim() ?? null,
              capturedAt: proof.capturedAt ? new Date(proof.capturedAt) : new Date(),
              uploadedById: actor.userId,
              clientOperationUuid: op.clientOperationUuid
            }
          });
        }

        const nextMission = await tx.deliveryMission.update({
          where: { id: mission.id },
          data: {
            status: op.toStatus,
            version: { increment: 1 },
            ...(op.toStatus === 'delivered' ? { deliveredAt: new Date() } : {})
          }
        });

        await tx.missionTransition.create({
          data: {
            missionId: mission.id,
            fromStatus: mission.status,
            toStatus: op.toStatus,
            actorId: actor.userId,
            source,
            clientOperationUuid: op.clientOperationUuid,
            reason: op.reason?.trim() ?? null,
            correlationId
          }
        });

        let declaredPaymentId: string | null = null;

        if (op.toStatus === 'in_transit' && mission.order.status !== 'in_delivery') {
          await tx.salesOrder.update({
            where: { id: mission.orderId },
            data: { status: 'in_delivery', version: { increment: 1 } }
          });
          await tx.orderTransition.create({
            data: {
              orderId: mission.orderId,
              fromStatus: mission.order.status,
              toStatus: 'in_delivery',
              actorType: 'user',
              actorId: actor.userId,
              reason: `Mission ${mission.missionNumber} en tournée`,
              summaryRevision: mission.order.summaryRevision,
              correlationId
            }
          });
        }

        if (op.toStatus === 'failed' || op.toStatus === 'rescheduled') {
          await tx.deliveryIncident.create({
            data: {
              missionId: mission.id,
              reasonCode: op.reasonCode?.trim() || op.toStatus,
              description: op.reason!.trim(),
              actorId: actor.userId
            }
          });
          // Règle ADR-0009 : passe la commande en delivery_issue et MAINTIENT la réservation stock active !
          if (mission.order.status !== 'delivery_issue') {
            await tx.salesOrder.update({
              where: { id: mission.orderId },
              data: { status: 'delivery_issue', version: { increment: 1 } }
            });
            await tx.orderTransition.create({
              data: {
                orderId: mission.orderId,
                fromStatus: mission.order.status,
                toStatus: 'delivery_issue',
                actorType: 'user',
                actorId: actor.userId,
                reason: `Incident livraison (${op.toStatus}) : ${op.reason!.trim()} — réservation stock maintenue`,
                summaryRevision: mission.order.summaryRevision,
                correlationId
              }
            });
          }
        }

        if (op.toStatus === 'delivered') {
          for (const line of mission.lines) {
            await tx.deliveryMissionLine.update({
              where: { id: line.id },
              data: { deliveredQty: line.plannedQty, refusedQty: 0 }
            });
          }

          // Consommation atomique unique de la réservation + sortie stock physique (QA-WF-04)
          const reservation = await tx.stockReservation.findFirst({
            where: { orderId: mission.orderId, status: 'active' }
          });
          if (reservation) {
            await this.stockLedger.consumeReservationOnDeliveryTx(
              tx,
              reservation.id,
              op.clientOperationUuid,
              actor,
              correlationId
            );
          }

          await tx.salesOrder.update({
            where: { id: mission.orderId },
            data: { status: 'delivered', version: { increment: 1 } }
          });
          await tx.orderTransition.create({
            data: {
              orderId: mission.orderId,
              fromStatus: mission.order.status,
              toStatus: 'delivered',
              actorType: 'user',
              actorId: actor.userId,
              reason: `Livraison validée (${mission.missionNumber})`,
              summaryRevision: mission.order.summaryRevision,
              correlationId
            }
          });

          // Déclaration d'encaissement terrain : JAMAIS automatiquement verified (QA-WF-07)
          if (op.declaredPayment && op.declaredPayment.amountMinor > 0) {
            const payMethod = await tx.paymentMethod.findUnique({
              where: { code: op.declaredPayment.paymentMethodCode.trim().toLowerCase() }
            });
            if (!payMethod || payMethod.status !== 'active') {
              throw new BadRequestException({
                code: 'PAYMENT_METHOD_INVALID',
                message: `Mode de paiement inconnu ou inactif : ${op.declaredPayment.paymentMethodCode}.`
              });
            }

            const payment = await tx.payment.create({
              data: {
                orderId: mission.orderId,
                missionId: mission.id,
                paymentMethodCode: payMethod.code,
                amountMinor: op.declaredPayment.amountMinor,
                currencyCode: mission.order.currencyCode,
                currencyExponent: mission.order.currencyExponent,
                reference: op.declaredPayment.reference?.trim() ?? null,
                status: 'declared',
                declaredById: actor.userId,
                clientOperationUuid: `pay:${op.clientOperationUuid}`,
                notes: op.declaredPayment.notes?.trim() ?? null,
                transitions: {
                  create: {
                    fromStatus: null,
                    toStatus: 'declared',
                    actorId: actor.userId,
                    reason: `Encaissement déclaré à la livraison (${mission.missionNumber})`,
                    correlationId
                  }
                }
              }
            });
            declaredPaymentId = payment.id;
          }
        }

        await this.outbox.enqueue(
          {
            aggregateType: 'delivery_mission',
            aggregateId: mission.id,
            eventType: `delivery.${op.toStatus}`,
            payload: {
              missionId: mission.id,
              orderId: mission.orderId,
              status: op.toStatus,
              declaredPaymentId
            },
            correlationId
          },
          tx
        );

        await this.audit.record(
          {
            actorType: 'user',
            actorId: actor.userId,
            action: `deliveries.mission_${op.toStatus}`,
            entityType: 'delivery_mission',
            entityId: mission.id,
            beforeState: { status: mission.status, version: mission.version },
            afterState: { status: nextMission.status, version: nextMission.version, declaredPaymentId },
            reason: op.reason ?? null,
            correlationId
          },
          tx
        );

        return { nextMission, declaredPaymentId };
      });

      this.realtime.publish({
        type: `delivery.mission_${op.toStatus}`,
        requiredPermissions: ['deliveries:view:all', 'deliveries:manage:all', 'deliveries:execute:own'],
        globalViewPermission: 'deliveries:view:all',
        assignedUserId: committed.nextMission.courierUserId,
        payload: {
          missionId: mission.id,
          status: committed.nextMission.status,
          version: committed.nextMission.version
        }
      });

      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: mission.id,
        outcome: 'confirmed',
        status: committed.nextMission.status,
        serverVersion: committed.nextMission.version,
        declaredPaymentId: committed.declaredPaymentId
      };
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'response' in error
          ? String(((error as { response?: { code?: string } }).response?.code) ?? 'DELIVERY_SYNC_ERROR')
          : 'DELIVERY_SYNC_ERROR';
      return {
        clientOperationUuid: op.clientOperationUuid,
        missionId: mission.id,
        outcome: 'rejected',
        code,
        message: error instanceof Error ? error.message : 'Échec de mise à jour de la mission.'
      };
    }
  }
}
