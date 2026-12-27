import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import { NumberingService } from '../numbering.service';
import { SettingsService } from '../settings.service';

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: 'usr-admin-1',
  email: 'admin@instance.invalid',
  fullName: 'Administrateur',
  sessionId: 'sess-1',
  roleCodes: ['admin'],
  permissions: ['admin:manage:all']
};

describe('EP-02 — SettingsService & NumberingService (US-02.03)', () => {
  it('interdit la désactivation des modules obligatoires de sécurité (M01, M02, M15) et autorise les modules optionnels', async () => {
    const modules = new Map([
      ['M01', { id: 'm1', moduleCode: 'M01', enabled: true, isMandatory: true }],
      ['M10_CAMPAIGNS', { id: 'm10', moduleCode: 'M10_CAMPAIGNS', enabled: true, isMandatory: false }]
    ]);
    const prisma = {
      moduleActivation: {
        findUnique: vi.fn(async ({ where }: { where: { moduleCode: string } }) => modules.get(where.moduleCode) ?? null),
        update: vi.fn(async ({ where, data }: { where: { moduleCode: string }; data: { enabled: boolean } }) => {
          const cur = modules.get(where.moduleCode)!;
          const next = { ...cur, enabled: data.enabled };
          modules.set(where.moduleCode, next);
          return next;
        })
      }
    };
    const audit = { record: vi.fn(async () => ({})) };
    const service = new SettingsService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService
    );

    await expect(
      service.toggleModule('M01', { enabled: false }, ADMIN_ACTOR, 'corr-1')
    ).rejects.toThrow(BadRequestException);

    const toggled = await service.toggleModule('M10_CAMPAIGNS', { enabled: false }, ADMIN_ACTOR, 'corr-2');
    expect(toggled.enabled).toBe(false);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('rejette tout stockage de secret ou contournement sécurité dans instance_setting', async () => {
    const service = new SettingsService(
      {} as unknown as PrismaService,
      { record: vi.fn() } as unknown as AuditService
    );

    await expect(
      service.upsertSettingValue('meta_api_secret', 'raw-secret', ADMIN_ACTOR, 'corr-3')
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.upsertSettingValue('disable_rbac', true, ADMIN_ACTOR, 'corr-4')
    ).rejects.toThrow(BadRequestException);
  });

  it('alloue des numéros séquentiels atomiques avec remise à zéro lors du changement d’année', async () => {
    const state = {
      id: 'nr-1',
      document_type: 'sales_order',
      prefix: 'ORD',
      period_format: 'YYYY' as const,
      current_period: '2026',
      next_number: 1,
      pad_length: 6
    };

    const tx = {
      $queryRaw: vi.fn(async () => [{ ...state }]),
      numberingRule: {
        update: vi.fn(async ({ data }: { data: { currentPeriod: string | null; nextNumber: number } }) => {
          state.current_period = data.currentPeriod ?? '';
          state.next_number = data.nextNumber;
          return state;
        })
      }
    };

    const prisma = {
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<string>) => cb(tx))
    };

    const numbering = new NumberingService(prisma as unknown as PrismaService);

    const n1 = await numbering.allocateNextNumber('sales_order', undefined, new Date('2026-12-27T10:00:00Z'));
    const n2 = await numbering.allocateNextNumber('sales_order', undefined, new Date('2026-12-27T10:05:00Z'));
    const n3 = await numbering.allocateNextNumber('sales_order', undefined, new Date('2027-01-01T00:01:00Z'));

    expect(n1).toBe('ORD-2026-000001');
    expect(n2).toBe('ORD-2026-000002');
    expect(n3).toBe('ORD-2027-000001');
  });
});
