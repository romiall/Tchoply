import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional
} from '@nestjs/common';
import type {
  LicenseStatus,
  ManagedInstanceHealth,
  Prisma,
  RolloutJobStatus
} from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { assertSafeOutboundUrl } from '../../common/security/url-safety';
import type { AuthenticatedActor } from '../auth/auth.types';
import type {
  CreateManagedInstanceDto,
  CreateRolloutJobDto,
  UpdateManagedInstanceDto,
  UpdateRolloutJobDto
} from './control-plane.dto';

export const CONTROL_PLANE_PROBE_FETCHER = Symbol('CONTROL_PLANE_PROBE_FETCHER');

export type ProbeFetcher = (
  url: string,
  init: { method: 'GET'; signal: AbortSignal; headers: Record<string, string> }
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

const ROLLOUT_ALLOWED_TRANSITIONS: Record<RolloutJobStatus, RolloutJobStatus[]> = {
  planned: ['running', 'succeeded', 'failed'],
  running: ['succeeded', 'rolled_back', 'failed'],
  succeeded: [],
  rolled_back: [],
  failed: []
};

/**
 * Module Phase 2 M20_CONTROL_PLANE — Registre de flotte des instances dédiées Tchoply (ADR-0013).
 * Aucune donnée métier des clients n'est mutualisée ici : uniquement métadonnées de cycle de vie,
 * licences, santé `/health/ready` et campagnes de mise à jour SemVer.
 */
@Injectable()
export class ControlPlaneService {
  private readonly probeFetch: ProbeFetcher;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Optional() @Inject(CONTROL_PLANE_PROBE_FETCHER) customFetch?: ProbeFetcher
  ) {
    this.probeFetch =
      customFetch ??
      ((url, init) => fetch(url, init));
  }

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M20_CONTROL_PLANE' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Control Plane éditeur (M20_CONTROL_PLANE) n’est pas activé sur cette instance.'
      });
    }
  }

  async getFleetOverview(filters?: {
    licenseStatus?: LicenseStatus;
    healthStatus?: ManagedInstanceHealth;
  }) {
    await this.assertModuleEnabled();
    const instances = await this.prisma.managedInstance.findMany({
      where: {
        ...(filters?.licenseStatus ? { licenseStatus: filters.licenseStatus } : {}),
        ...(filters?.healthStatus ? { healthStatus: filters.healthStatus } : {})
      },
      include: {
        rollouts: {
          orderBy: { startedAt: 'desc' },
          take: 5
        }
      },
      orderBy: [{ licenseStatus: 'asc' }, { companyDisplayName: 'asc' }]
    });

    const byHealth: Record<ManagedInstanceHealth, number> = {
      healthy: 0,
      degraded: 0,
      unreachable: 0,
      provisioning: 0
    };
    const byLicense: Record<LicenseStatus, number> = {
      trial: 0,
      active: 0,
      suspended: 0,
      expired: 0
    };
    const byReleaseTag: Record<string, number> = {};

    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    let expiringSoonCount = 0;
    let pendingRolloutCount = 0;

    for (const inst of instances) {
      byHealth[inst.healthStatus] += 1;
      byLicense[inst.licenseStatus] += 1;
      byReleaseTag[inst.currentReleaseTag] = (byReleaseTag[inst.currentReleaseTag] ?? 0) + 1;
      if (
        inst.licenseExpiresAt &&
        inst.licenseExpiresAt.getTime() > now &&
        inst.licenseExpiresAt.getTime() - now <= thirtyDaysMs
      ) {
        expiringSoonCount += 1;
      }
      if (inst.targetReleaseTag && inst.targetReleaseTag !== inst.currentReleaseTag) {
        pendingRolloutCount += 1;
      }
    }

    return {
      summary: {
        totalInstances: instances.length,
        byHealth,
        byLicense,
        byReleaseTag,
        expiringSoonCount,
        pendingRolloutCount
      },
      instances
    };
  }

  async createInstance(
    dto: CreateManagedInstanceDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const code = dto.code.trim().toUpperCase();
    const domain = dto.domain.trim().toLowerCase();

    // Vérifier dès l'enregistrement que le domaine est sûr pour les sondes HTTPS sortantes
    assertSafeOutboundUrl(`https://${domain}/health/ready`, { fieldName: 'domain' });

    const existing = await this.prisma.managedInstance.findFirst({
      where: { OR: [{ code }, { domain }] }
    });
    if (existing) {
      throw new ConflictException({
        code: 'MANAGED_INSTANCE_EXISTS',
        message: `Une instance avec le code "${code}" ou le domaine "${domain}" existe déjà.`
      });
    }

    const created = await this.prisma.managedInstance.create({
      data: {
        code,
        companyDisplayName: dto.companyDisplayName.trim(),
        domain,
        tier: dto.tier ?? 'standard',
        currentReleaseTag: dto.currentReleaseTag.trim(),
        targetReleaseTag: dto.targetReleaseTag?.trim() ?? null,
        healthStatus: 'provisioning',
        licenseStatus: dto.licenseStatus ?? 'active',
        licenseExpiresAt: dto.licenseExpiresAt ? new Date(dto.licenseExpiresAt) : null,
        enabledModulesSnapshot: (dto.enabledModulesSnapshot ?? []) as Prisma.InputJsonValue,
        notes: dto.notes?.trim() ?? null
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'control_plane.instance_registered',
      entityType: 'managed_instance',
      entityId: created.id,
      afterState: {
        code: created.code,
        domain: created.domain,
        tier: created.tier,
        currentReleaseTag: created.currentReleaseTag,
        licenseStatus: created.licenseStatus
      },
      correlationId
    });

    return created;
  }

  async updateInstance(
    id: string,
    dto: UpdateManagedInstanceDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const existing = await this.prisma.managedInstance.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'MANAGED_INSTANCE_NOT_FOUND',
        message: 'Instance gérée introuvable.'
      });
    }

    const updated = await this.prisma.managedInstance.update({
      where: { id },
      data: {
        ...(dto.companyDisplayName !== undefined
          ? { companyDisplayName: dto.companyDisplayName.trim() }
          : {}),
        ...(dto.tier !== undefined ? { tier: dto.tier } : {}),
        ...(dto.targetReleaseTag !== undefined
          ? { targetReleaseTag: dto.targetReleaseTag ? dto.targetReleaseTag.trim() : null }
          : {}),
        ...(dto.licenseStatus !== undefined ? { licenseStatus: dto.licenseStatus } : {}),
        ...(dto.licenseExpiresAt !== undefined
          ? { licenseExpiresAt: dto.licenseExpiresAt ? new Date(dto.licenseExpiresAt) : null }
          : {}),
        ...(dto.enabledModulesSnapshot !== undefined
          ? { enabledModulesSnapshot: dto.enabledModulesSnapshot as Prisma.InputJsonValue }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes ? dto.notes.trim() : null } : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'control_plane.instance_updated',
      entityType: 'managed_instance',
      entityId: updated.id,
      beforeState: {
        tier: existing.tier,
        licenseStatus: existing.licenseStatus,
        targetReleaseTag: existing.targetReleaseTag
      },
      afterState: {
        tier: updated.tier,
        licenseStatus: updated.licenseStatus,
        targetReleaseTag: updated.targetReleaseTag
      },
      correlationId
    });

    return updated;
  }

  /**
   * Sonde active `/health/ready` en HTTPS avec protection anti-SSRF et timeout strict de 5 s.
   */
  async probeInstanceHealth(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const instance = await this.prisma.managedInstance.findUnique({ where: { id } });
    if (!instance) {
      throw new NotFoundException({
        code: 'MANAGED_INSTANCE_NOT_FOUND',
        message: 'Instance gérée introuvable.'
      });
    }

    const target = assertSafeOutboundUrl(`https://${instance.domain}/health/ready`, {
      fieldName: 'domain'
    });

    const startedAt = Date.now();
    let healthStatus: ManagedInstanceHealth = 'unreachable';
    let httpStatus: number | null = null;
    let detectedVersion: string | null = null;
    let probeError: string | null = null;

    try {
      const response = await this.probeFetch(target.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Tchoply-ControlPlane/2.0'
        }
      });
      httpStatus = response.status;
      const bodyText = await response.text();
      if (response.ok) {
        healthStatus = 'healthy';
        try {
          const parsed = JSON.parse(bodyText) as Record<string, unknown>;
          if (typeof parsed.version === 'string' && parsed.version.trim().length > 0) {
            detectedVersion = parsed.version.trim();
          }
          if (parsed.status === 'degraded') {
            healthStatus = 'degraded';
          }
        } catch {
          // Réponse non JSON mais HTTP 200 -> instance joignable
        }
      } else if (response.status >= 500) {
        healthStatus = 'degraded';
      } else {
        healthStatus = 'degraded';
      }
    } catch (err) {
      healthStatus = 'unreachable';
      probeError = err instanceof Error ? err.message.slice(0, 200) : 'PROBE_NETWORK_ERROR';
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const updated = await this.prisma.managedInstance.update({
      where: { id },
      data: {
        healthStatus,
        lastHeartbeatAt: new Date(),
        lastLatencyMs: latencyMs,
        ...(detectedVersion ? { currentReleaseTag: detectedVersion.startsWith('v') ? detectedVersion : `v${detectedVersion}` } : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'control_plane.instance_probed',
      entityType: 'managed_instance',
      entityId: updated.id,
      afterState: {
        healthStatus,
        httpStatus,
        latencyMs,
        detectedVersion,
        probeError
      },
      correlationId
    });

    return {
      instance: updated,
      probe: {
        url: target.toString(),
        healthStatus,
        httpStatus,
        latencyMs,
        detectedVersion,
        probeError
      }
    };
  }

  async createRolloutJob(
    instanceId: string,
    dto: CreateRolloutJobDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const instance = await this.prisma.managedInstance.findUnique({ where: { id: instanceId } });
    if (!instance) {
      throw new NotFoundException({
        code: 'MANAGED_INSTANCE_NOT_FOUND',
        message: 'Instance gérée introuvable.'
      });
    }

    const activeJob = await this.prisma.instanceRolloutJob.findFirst({
      where: {
        instanceId,
        status: { in: ['planned', 'running'] }
      }
    });
    if (activeJob) {
      throw new ConflictException({
        code: 'ROLLOUT_ALREADY_IN_PROGRESS',
        message: `Un déploiement vers ${activeJob.toTag} est déjà actif sur cette instance.`
      });
    }

    const toTag = dto.toTag.trim();
    const result = await this.prisma.$transaction(async (tx) => {
      const job = await tx.instanceRolloutJob.create({
        data: {
          instanceId,
          fromTag: instance.currentReleaseTag,
          toTag,
          status: dto.initialStatus ?? 'planned',
          startedById: actor.userId,
          logSummary: dto.logSummary?.trim() ?? null
        }
      });

      await tx.managedInstance.update({
        where: { id: instanceId },
        data: { targetReleaseTag: toTag }
      });

      await this.outbox.enqueue(
        {
          eventType: 'control_plane.rollout_planned',
          aggregateType: 'instance_rollout_job',
          aggregateId: job.id,
          payload: {
            instanceId,
            instanceCode: instance.code,
            fromTag: job.fromTag,
            toTag: job.toTag
          },
          correlationId
        },
        tx
      );

      return job;
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'control_plane.rollout_created',
      entityType: 'instance_rollout_job',
      entityId: result.id,
      afterState: {
        instanceId,
        fromTag: result.fromTag,
        toTag: result.toTag,
        status: result.status
      },
      correlationId
    });

    return result;
  }

  async updateRolloutJob(
    jobId: string,
    dto: UpdateRolloutJobDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const job = await this.prisma.instanceRolloutJob.findUnique({ where: { id: jobId } });
    if (!job) {
      throw new NotFoundException({
        code: 'ROLLOUT_JOB_NOT_FOUND',
        message: 'Tâche de déploiement introuvable.'
      });
    }

    const allowed = ROLLOUT_ALLOWED_TRANSITIONS[job.status];
    if (!allowed.includes(dto.status)) {
      throw new ConflictException({
        code: 'ROLLOUT_TRANSITION_INVALID',
        message: `Transition de déploiement invalide : ${job.status} -> ${dto.status}.`
      });
    }

    const isTerminal = dto.status === 'succeeded' || dto.status === 'rolled_back' || dto.status === 'failed';

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextJob = await tx.instanceRolloutJob.update({
        where: { id: jobId },
        data: {
          status: dto.status,
          ...(dto.logSummary !== undefined ? { logSummary: dto.logSummary.trim() } : {}),
          ...(isTerminal ? { completedAt: new Date() } : {})
        }
      });

      if (dto.status === 'succeeded') {
        await tx.managedInstance.update({
          where: { id: job.instanceId },
          data: {
            currentReleaseTag: job.toTag,
            targetReleaseTag: null
          }
        });
      } else if (dto.status === 'rolled_back' || dto.status === 'failed') {
        await tx.managedInstance.update({
          where: { id: job.instanceId },
          data: { targetReleaseTag: null }
        });
      }

      return nextJob;
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'control_plane.rollout_updated',
      entityType: 'instance_rollout_job',
      entityId: updated.id,
      beforeState: { status: job.status },
      afterState: { status: updated.status, toTag: updated.toTag },
      correlationId
    });

    return updated;
  }
}
