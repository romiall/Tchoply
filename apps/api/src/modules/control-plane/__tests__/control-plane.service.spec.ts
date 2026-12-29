import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import { ControlPlaneService, type ProbeFetcher } from '../control-plane.service';

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'admin@tchoply.test',
  fullName: 'Admin Flotte',
  roles: ['admin'],
  permissions: ['control_plane:manage:all'],
  sessionId: 'sess-1'
};

describe('ControlPlaneService (M20_CONTROL_PLANE)', () => {
  function buildHarness(options: { enabled?: boolean; fetcher?: ProbeFetcher } = {}) {
    const enabled = options.enabled ?? true;
    const tx = {
      instanceRolloutJob: {
        create: vi.fn(),
        update: vi.fn()
      },
      managedInstance: {
        update: vi.fn()
      }
    };
    const prisma = {
      moduleActivation: {
        findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M20_CONTROL_PLANE', enabled })
      },
      managedInstance: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn()
      },
      instanceRolloutJob: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn()
      },
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx))
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const outbox = { enqueue: vi.fn().mockResolvedValue(undefined) };

    const service = new ControlPlaneService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      outbox as unknown as OutboxService,
      options.fetcher
    );
    return { service, prisma, tx, audit, outbox };
  }

  it('refuse tout accès si M20_CONTROL_PLANE est désactivé sur l’instance', async () => {
    const { service } = buildHarness({ enabled: false });
    await expect(service.getFleetOverview()).rejects.toThrow(ForbiddenException);
  });

  it('bloque l’enregistrement d’un domaine interne/SSRF lors de la création', async () => {
    const { service } = buildHarness();
    await expect(
      service.createInstance(
        {
          code: 'BAD-1',
          companyDisplayName: 'Test Local',
          domain: 'app.service.internal',
          currentReleaseTag: 'v2.0.0'
        },
        ADMIN_ACTOR,
        'corr-1'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('sonde /health/ready en HTTPS et met à jour santé, latence et version détectée', async () => {
    const fetcher: ProbeFetcher = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: 'ok', version: '2.0.0' })
    });
    const { service, prisma, audit } = buildHarness({ fetcher });

    prisma.managedInstance.findUnique.mockResolvedValue({
      id: 'inst-1',
      code: 'CLI-A',
      domain: 'app.client-a.example',
      currentReleaseTag: 'v1.2.0',
      healthStatus: 'provisioning'
    });
    prisma.managedInstance.update.mockResolvedValue({
      id: 'inst-1',
      code: 'CLI-A',
      domain: 'app.client-a.example',
      currentReleaseTag: 'v2.0.0',
      healthStatus: 'healthy',
      lastLatencyMs: 12
    });

    const result = await service.probeInstanceHealth('inst-1', ADMIN_ACTOR, 'corr-probe');

    expect(fetcher).toHaveBeenCalledWith(
      'https://app.client-a.example/health/ready',
      expect.objectContaining({ method: 'GET' })
    );
    expect(result.probe.healthStatus).toBe('healthy');
    expect(result.probe.detectedVersion).toBe('2.0.0');
    expect(prisma.managedInstance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          healthStatus: 'healthy',
          currentReleaseTag: 'v2.0.0'
        })
      })
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'control_plane.instance_probed' })
    );
  });

  it('promouvoit currentReleaseTag sur rollout succeeded et bloque toute transition après état terminal', async () => {
    const { service, prisma, tx } = buildHarness();
    prisma.instanceRolloutJob.findUnique.mockResolvedValueOnce({
      id: 'job-1',
      instanceId: 'inst-1',
      fromTag: 'v1.2.0',
      toTag: 'v2.0.0',
      status: 'running'
    });
    tx.instanceRolloutJob.update.mockResolvedValue({
      id: 'job-1',
      instanceId: 'inst-1',
      fromTag: 'v1.2.0',
      toTag: 'v2.0.0',
      status: 'succeeded'
    });

    const updated = await service.updateRolloutJob(
      'job-1',
      { status: 'succeeded', logSummary: 'Migrations + smoke checks OK' },
      ADMIN_ACTOR,
      'corr-rollout'
    );

    expect(updated.status).toBe('succeeded');
    expect(tx.managedInstance.update).toHaveBeenCalledWith({
      where: { id: 'inst-1' },
      data: { currentReleaseTag: 'v2.0.0', targetReleaseTag: null }
    });

    prisma.instanceRolloutJob.findUnique.mockResolvedValueOnce({
      id: 'job-1',
      instanceId: 'inst-1',
      fromTag: 'v1.2.0',
      toTag: 'v2.0.0',
      status: 'succeeded'
    });

    await expect(
      service.updateRolloutJob('job-1', { status: 'rolled_back' }, ADMIN_ACTOR, 'corr-rollout-2')
    ).rejects.toThrow(ConflictException);
  });
});
