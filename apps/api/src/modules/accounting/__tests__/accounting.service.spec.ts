import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { NumberingService } from '../../settings/numbering.service';
import { AccountingService, assertBalancedJournalLines } from '../accounting.service';

const ACCOUNTANT: AuthenticatedActor = {
  userId: '33333333-3333-4333-8333-333333333333',
  email: 'compta@tchoply.test',
  fullName: 'Comptable Principal',
  roles: ['accountant'],
  permissions: ['accounting:view:all', 'accounting:manage:all'],
  sessionId: 'sess-3'
};

describe('AccountingService (M18_ACCOUNTING)', () => {
  it('rejette toute écriture déséquilibrée, à 1 ligne, ou débit+crédit simultané', () => {
    expect(() =>
      assertBalancedJournalLines([
        { accountId: 'a1', label: 'Unique', debitMinor: 1000, creditMinor: 0 }
      ])
    ).toThrow(UnprocessableEntityException);

    expect(() =>
      assertBalancedJournalLines([
        { accountId: 'a1', label: 'Débit', debitMinor: 1000, creditMinor: 0 },
        { accountId: 'a2', label: 'Crédit insuffisant', debitMinor: 0, creditMinor: 900 }
      ])
    ).toThrow(UnprocessableEntityException);

    expect(() =>
      assertBalancedJournalLines([
        { accountId: 'a1', label: 'Mixte interdit', debitMinor: 500, creditMinor: 500 },
        { accountId: 'a2', label: 'Autre', debitMinor: 0, creditMinor: 0 }
      ])
    ).toThrow(UnprocessableEntityException);

    expect(
      assertBalancedJournalLines([
        { accountId: 'a1', label: 'Banque', debitMinor: 25000, creditMinor: 0 },
        { accountId: 'a2', label: 'Ventes', debitMinor: 0, creditMinor: 25000 }
      ])
    ).toEqual({ totalDebitMinor: 25000, totalCreditMinor: 25000 });
  });

  it('génère une écriture miroir exacte lors de la contre-passation et refuse de contre-passer un brouillon', async () => {
    const tx = {
      accountingJournalEntry: {
        create: vi.fn().mockResolvedValue({
          id: 'rev-1',
          entryNumber: 'ECR-2026-0002',
          status: 'posted',
          lines: []
        }),
        update: vi.fn().mockResolvedValue({
          id: 'orig-1',
          status: 'reversed',
          reversedByEntryId: 'rev-1'
        })
      }
    };
    const prisma = {
      moduleActivation: {
        findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M18_ACCOUNTING', enabled: true })
      },
      accountingJournalEntry: {
        findUnique: vi.fn()
      },
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx))
    };
    const numbering = { allocateNextNumber: vi.fn().mockResolvedValue('ECR-2026-0002') };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const outbox = { enqueue: vi.fn().mockResolvedValue(undefined) };

    const service = new AccountingService(
      prisma as unknown as PrismaService,
      numbering as unknown as NumberingService,
      audit as unknown as AuditService,
      outbox as unknown as OutboxService
    );

    // Brouillon non contre-passable
    prisma.accountingJournalEntry.findUnique.mockResolvedValueOnce({
      id: 'draft-1',
      status: 'draft',
      lines: []
    });
    await expect(
      service.reverseEntry('draft-1', { reason: 'Test erreur' }, ACCOUNTANT, 'corr-1')
    ).rejects.toThrow(ConflictException);

    // Écriture validée -> crée miroir débit <-> crédit
    prisma.accountingJournalEntry.findUnique.mockResolvedValueOnce({
      id: 'orig-1',
      entryNumber: 'ECR-2026-0001',
      journalCode: 'CA',
      currencyCode: 'EUR',
      status: 'posted',
      lines: [
        { accountId: 'acc-512', label: 'Banque', debitMinor: 12000, creditMinor: 0 },
        { accountId: 'acc-701', label: 'Ventes', debitMinor: 0, creditMinor: 12000 }
      ]
    });

    const reversed = await service.reverseEntry(
      'orig-1',
      { reason: 'Erreur montant' },
      ACCOUNTANT,
      'corr-2'
    );
    expect(reversed.original.status).toBe('reversed');
    expect(tx.accountingJournalEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'posted',
          lines: {
            create: [
              expect.objectContaining({ accountId: 'acc-512', debitMinor: 0, creditMinor: 12000 }),
              expect.objectContaining({ accountId: 'acc-701', debitMinor: 12000, creditMinor: 0 })
            ]
          }
        })
      })
    );
  });
});
