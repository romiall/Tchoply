import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { JournalEntryStatus, LedgerAccountClass, NormalBalanceSide } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import type {
  CreateJournalEntryDto,
  CreateLedgerAccountDto,
  ReverseJournalEntryDto
} from './accounting.dto';

export interface JournalLineBalanceInput {
  accountId: string;
  label: string;
  debitMinor: number;
  creditMinor: number;
}

export const DEFAULT_CHART_OF_ACCOUNTS: Array<{
  code: string;
  label: string;
  accountClass: LedgerAccountClass;
  normalSide: NormalBalanceSide;
}> = [
  { code: '101', label: 'Capital social', accountClass: 'equity', normalSide: 'credit' },
  { code: '401', label: 'Fournisseurs', accountClass: 'liability', normalSide: 'credit' },
  { code: '411', label: 'Clients', accountClass: 'asset', normalSide: 'debit' },
  { code: '512', label: 'Banque et passerelles de règlement', accountClass: 'asset', normalSide: 'debit' },
  { code: '531', label: 'Caisse espèces', accountClass: 'asset', normalSide: 'debit' },
  { code: '601', label: 'Achats de marchandises', accountClass: 'expense', normalSide: 'debit' },
  { code: '620', label: 'Charges opérationnelles', accountClass: 'expense', normalSide: 'debit' },
  { code: '701', label: 'Ventes de marchandises', accountClass: 'revenue', normalSide: 'credit' },
  { code: '706', label: 'Prestations de services', accountClass: 'revenue', normalSide: 'credit' }
];

/**
 * Invariant comptable fondamental en partie double :
 * - au moins 2 lignes
 * - chaque ligne a un débit OU un crédit strictement positif (jamais les deux, jamais nul)
 * - SUM(debitMinor) === SUM(creditMinor) > 0
 */
export function assertBalancedJournalLines(lines: JournalLineBalanceInput[]): {
  totalDebitMinor: number;
  totalCreditMinor: number;
} {
  if (lines.length < 2) {
    throw new UnprocessableEntityException({
      code: 'JOURNAL_ENTRY_TOO_FEW_LINES',
      message: 'Une écriture comptable en partie double exige au moins deux lignes.'
    });
  }

  let totalDebitMinor = 0;
  let totalCreditMinor = 0;

  for (const line of lines) {
    if (!Number.isInteger(line.debitMinor) || !Number.isInteger(line.creditMinor)) {
      throw new UnprocessableEntityException({
        code: 'JOURNAL_LINE_AMOUNT_INVALID',
        message: 'Les montants débit/crédit doivent être des entiers en unités mineures.'
      });
    }
    if (line.debitMinor < 0 || line.creditMinor < 0) {
      throw new UnprocessableEntityException({
        code: 'JOURNAL_LINE_NEGATIVE',
        message: 'Les montants comptables ne peuvent pas être négatifs.'
      });
    }
    if (line.debitMinor > 0 && line.creditMinor > 0) {
      throw new UnprocessableEntityException({
        code: 'JOURNAL_LINE_BOTH_SIDES',
        message: 'Une ligne comptable ne peut pas porter simultanément un débit et un crédit.'
      });
    }
    if (line.debitMinor === 0 && line.creditMinor === 0) {
      throw new UnprocessableEntityException({
        code: 'JOURNAL_LINE_ZERO',
        message: 'Une ligne comptable doit porter un montant strictement positif au débit ou au crédit.'
      });
    }
    totalDebitMinor += line.debitMinor;
    totalCreditMinor += line.creditMinor;
  }

  if (totalDebitMinor <= 0 || totalDebitMinor !== totalCreditMinor) {
    throw new UnprocessableEntityException({
      code: 'ACCOUNTING_ENTRY_UNBALANCED',
      message: `Écriture déséquilibrée : Débit (${totalDebitMinor}) != Crédit (${totalCreditMinor}).`
    });
  }

  return { totalDebitMinor, totalCreditMinor };
}

/**
 * Module Phase 2 M18_ACCOUNTING — Comptabilité Générale en Partie Double,
 * Plan Comptable Configurable, Balance Générale & Export FEC/ERP (ADR-0013).
 */
@Injectable()
export class AccountingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M18_ACCOUNTING' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Comptabilité générale & ERP (M18_ACCOUNTING) n’est pas activé sur cette instance.'
      });
    }
  }

  async listAccounts() {
    await this.assertModuleEnabled();
    return this.prisma.ledgerAccount.findMany({
      orderBy: { code: 'asc' }
    });
  }

  async bootstrapDefaultAccounts(actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const createdCodes: string[] = [];

    for (const acc of DEFAULT_CHART_OF_ACCOUNTS) {
      const existing = await this.prisma.ledgerAccount.findUnique({ where: { code: acc.code } });
      if (!existing) {
        await this.prisma.ledgerAccount.create({ data: acc });
        createdCodes.push(acc.code);
      }
    }

    if (createdCodes.length > 0) {
      await this.audit.record({
        actorType: 'user',
        actorId: actor.userId,
        action: 'accounting.chart_bootstrapped',
        entityType: 'ledger_account',
        entityId: 'chart_bootstrap',
        afterState: { createdCodes },
        correlationId
      });
    }

    const accounts = await this.prisma.ledgerAccount.findMany({ orderBy: { code: 'asc' } });
    return { createdCount: createdCodes.length, createdCodes, accounts };
  }

  async createAccount(
    dto: CreateLedgerAccountDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.ledgerAccount.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'LEDGER_ACCOUNT_EXISTS',
        message: `Le compte comptable "${code}" existe déjà.`
      });
    }

    const account = await this.prisma.ledgerAccount.create({
      data: {
        code,
        label: dto.label.trim(),
        accountClass: dto.accountClass,
        normalSide: dto.normalSide
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'accounting.account_created',
      entityType: 'ledger_account',
      entityId: account.id,
      afterState: { code: account.code, label: account.label, accountClass: account.accountClass },
      correlationId
    });

    return account;
  }

  async listEntries(filters?: { status?: JournalEntryStatus; journalCode?: string }) {
    await this.assertModuleEnabled();
    return this.prisma.accountingJournalEntry.findMany({
      where: {
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.journalCode ? { journalCode: filters.journalCode.toUpperCase() } : {})
      },
      include: {
        lines: {
          include: {
            account: { select: { id: true, code: true, label: true, accountClass: true } }
          }
        }
      },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      take: 100
    });
  }

  async createEntry(
    dto: CreateJournalEntryDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const { totalDebitMinor } = assertBalancedJournalLines(dto.lines);

    const uniqueAccountIds = Array.from(new Set(dto.lines.map((l) => l.accountId)));
    const accounts = await this.prisma.ledgerAccount.findMany({
      where: { id: { in: uniqueAccountIds }, status: 'active' }
    });
    if (accounts.length !== uniqueAccountIds.length) {
      throw new NotFoundException({
        code: 'LEDGER_ACCOUNT_NOT_FOUND',
        message: 'Un ou plusieurs comptes comptables référencés sont introuvables ou archivés.'
      });
    }

    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' }
    });
    const currencyCode = (dto.currencyCode ?? profile?.currencyCode ?? 'XXX').toUpperCase();

    const entry = await this.prisma.$transaction(async (tx) => {
      const entryNumber = await this.numbering.allocateNextNumber('journal_entry', tx);
      return tx.accountingJournalEntry.create({
        data: {
          entryNumber,
          journalCode: dto.journalCode.trim().toUpperCase(),
          entryDate: new Date(dto.entryDate),
          reference: dto.reference.trim(),
          description: dto.description.trim(),
          currencyCode,
          status: 'draft',
          createdById: actor.userId,
          lines: {
            create: dto.lines.map((l) => ({
              accountId: l.accountId,
              label: l.label.trim(),
              debitMinor: l.debitMinor,
              creditMinor: l.creditMinor
            }))
          }
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, label: true } }
            }
          }
        }
      });
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'accounting.entry_created',
      entityType: 'accounting_journal_entry',
      entityId: entry.id,
      afterState: {
        entryNumber: entry.entryNumber,
        journalCode: entry.journalCode,
        totalMinor: totalDebitMinor
      },
      correlationId
    });

    return entry;
  }

  /**
   * Validation définitive (`draft -> posted`) : l'écriture devient immuable.
   */
  async postEntry(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const entry = await this.prisma.accountingJournalEntry.findUnique({
      where: { id },
      include: { lines: true }
    });
    if (!entry) {
      throw new NotFoundException({
        code: 'JOURNAL_ENTRY_NOT_FOUND',
        message: 'Écriture comptable introuvable.'
      });
    }
    if (entry.status !== 'draft') {
      throw new ConflictException({
        code: 'JOURNAL_ENTRY_ALREADY_IMMUTABLE',
        message: `Impossible de valider une écriture en statut "${entry.status}".`
      });
    }

    assertBalancedJournalLines(entry.lines);

    const posted = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.accountingJournalEntry.update({
        where: { id },
        data: {
          status: 'posted',
          postedAt: new Date()
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, label: true } }
            }
          }
        }
      });

      await this.outbox.enqueue(
        {
          eventType: 'accounting.entry_posted',
          aggregateType: 'accounting_journal_entry',
          aggregateId: updated.id,
          payload: {
            entryNumber: updated.entryNumber,
            journalCode: updated.journalCode,
            currencyCode: updated.currencyCode
          },
          correlationId
        },
        tx
      );

      return updated;
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'accounting.entry_posted',
      entityType: 'accounting_journal_entry',
      entityId: id,
      beforeState: { status: 'draft' },
      afterState: { status: 'posted', entryNumber: posted.entryNumber },
      correlationId
    });

    return posted;
  }

  /**
   * Contre-passation comptable immuable (`posted -> reversed`) :
   * crée une écriture miroir exacte (débit <-> crédit) et lie l'écriture d'origine.
   */
  async reverseEntry(
    id: string,
    dto: ReverseJournalEntryDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const original = await this.prisma.accountingJournalEntry.findUnique({
      where: { id },
      include: { lines: true }
    });
    if (!original) {
      throw new NotFoundException({
        code: 'JOURNAL_ENTRY_NOT_FOUND',
        message: 'Écriture comptable introuvable.'
      });
    }
    if (original.status !== 'posted') {
      throw new ConflictException({
        code: 'JOURNAL_ENTRY_NOT_REVERSIBLE',
        message: 'Seule une écriture validée (posted) peut faire l’objet d’une contre-passation.'
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const reversalNumber = await this.numbering.allocateNextNumber('journal_entry', tx);
      const reversal = await tx.accountingJournalEntry.create({
        data: {
          entryNumber: reversalNumber,
          journalCode: original.journalCode,
          entryDate: new Date(),
          reference: `REV-${original.entryNumber}`,
          description: `Contre-passation ${original.entryNumber} : ${dto.reason.trim()}`,
          currencyCode: original.currencyCode,
          status: 'posted',
          sourceType: 'reversal',
          sourceId: original.id,
          postedAt: new Date(),
          createdById: actor.userId,
          lines: {
            create: original.lines.map((l) => ({
              accountId: l.accountId,
              label: `[CONTRE-PASSATION] ${l.label}`,
              debitMinor: l.creditMinor,
              creditMinor: l.debitMinor
            }))
          }
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, label: true } }
            }
          }
        }
      });

      const updatedOriginal = await tx.accountingJournalEntry.update({
        where: { id: original.id },
        data: {
          status: 'reversed',
          reversedByEntryId: reversal.id
        }
      });

      return { original: updatedOriginal, reversal };
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'accounting.entry_reversed',
      entityType: 'accounting_journal_entry',
      entityId: original.id,
      afterState: {
        originalEntryNumber: original.entryNumber,
        reversalEntryNumber: result.reversal.entryNumber,
        reason: dto.reason.trim()
      },
      correlationId
    });

    return result;
  }

  /**
   * Synchronisation idempotente des opérations métier validées vers le grand livre comptable :
   * - Paiements `verified` -> Débit 531/512 / Crédit 701
   * - Dépenses `validated` -> Débit 620 / Crédit 531
   * - Bons de commande fournisseur `received` -> Débit 601 / Crédit 401
   */
  async syncOperationalEntries(actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    await this.bootstrapDefaultAccounts(actor, correlationId);

    const accounts = await this.prisma.ledgerAccount.findMany();
    const byCode = new Map(accounts.map((a) => [a.code, a]));
    const acc401 = byCode.get('401')!;
    const acc512 = byCode.get('512')!;
    const acc531 = byCode.get('531')!;
    const acc601 = byCode.get('601')!;
    const acc620 = byCode.get('620')!;
    const acc701 = byCode.get('701')!;

    const existingSources = await this.prisma.accountingJournalEntry.findMany({
      where: { sourceType: { in: ['payment', 'expense', 'purchase_order'] } },
      select: { sourceType: true, sourceId: true }
    });
    const bookedKeys = new Set(existingSources.map((s) => `${s.sourceType}:${s.sourceId}`));

    const [verifiedPayments, validatedExpenses, receivedPos] = await Promise.all([
      this.prisma.payment.findMany({
        where: { status: 'verified' },
        include: { order: { select: { orderNumber: true } } },
        take: 200
      }),
      this.prisma.expense.findMany({
        where: { status: 'validated' },
        take: 200
      }),
      this.prisma.purchaseOrder.findMany({
        where: { status: 'received' },
        take: 200
      })
    ]);

    let createdCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const pay of verifiedPayments) {
        if (pay.amountMinor <= 0 || bookedKeys.has(`payment:${pay.id}`)) continue;
        const debitAcc = pay.paymentMethodCode.toLowerCase().includes('cash') ? acc531 : acc512;
        const entryNumber = await this.numbering.allocateNextNumber('journal_entry', tx);
        await tx.accountingJournalEntry.create({
          data: {
            entryNumber,
            journalCode: 'CA',
            entryDate: pay.verifiedAt ?? pay.createdAt,
            reference: pay.reference ?? pay.order.orderNumber ?? pay.id.slice(0, 8),
            description: `Encaissement vérifié (${pay.paymentMethodCode})`,
            currencyCode: pay.currencyCode,
            status: 'posted',
            sourceType: 'payment',
            sourceId: pay.id,
            postedAt: new Date(),
            createdById: actor.userId,
            lines: {
              create: [
                {
                  accountId: debitAcc.id,
                  label: `Encaissement ${pay.order.orderNumber ?? ''}`.trim(),
                  debitMinor: pay.amountMinor,
                  creditMinor: 0
                },
                {
                  accountId: acc701.id,
                  label: `Chiffre d’affaires ${pay.order.orderNumber ?? ''}`.trim(),
                  debitMinor: 0,
                  creditMinor: pay.amountMinor
                }
              ]
            }
          }
        });
        createdCount += 1;
      }

      for (const exp of validatedExpenses) {
        if (exp.amountMinor <= 0 || bookedKeys.has(`expense:${exp.id}`)) continue;
        const entryNumber = await this.numbering.allocateNextNumber('journal_entry', tx);
        await tx.accountingJournalEntry.create({
          data: {
            entryNumber,
            journalCode: 'OD',
            entryDate: exp.expenseDate,
            reference: `EXP-${exp.id.slice(0, 8)}`,
            description: `Dépense validée : ${exp.label}`,
            currencyCode: exp.currencyCode,
            status: 'posted',
            sourceType: 'expense',
            sourceId: exp.id,
            postedAt: new Date(),
            createdById: actor.userId,
            lines: {
              create: [
                {
                  accountId: acc620.id,
                  label: `${exp.category} — ${exp.label}`,
                  debitMinor: exp.amountMinor,
                  creditMinor: 0
                },
                {
                  accountId: acc531.id,
                  label: `Décaissement ${exp.label}`,
                  debitMinor: 0,
                  creditMinor: exp.amountMinor
                }
              ]
            }
          }
        });
        createdCount += 1;
      }

      for (const po of receivedPos) {
        if (po.totalMinor <= 0 || bookedKeys.has(`purchase_order:${po.id}`)) continue;
        const entryNumber = await this.numbering.allocateNextNumber('journal_entry', tx);
        await tx.accountingJournalEntry.create({
          data: {
            entryNumber,
            journalCode: 'AC',
            entryDate: po.receivedAt ?? po.createdAt,
            reference: po.poNumber,
            description: `Réception bon de commande ${po.poNumber}`,
            currencyCode: po.currencyCode,
            status: 'posted',
            sourceType: 'purchase_order',
            sourceId: po.id,
            postedAt: new Date(),
            createdById: actor.userId,
            lines: {
              create: [
                {
                  accountId: acc601.id,
                  label: `Achat marchandises ${po.poNumber}`,
                  debitMinor: po.totalMinor,
                  creditMinor: 0
                },
                {
                  accountId: acc401.id,
                  label: `Dette fournisseur ${po.poNumber}`,
                  debitMinor: 0,
                  creditMinor: po.totalMinor
                }
              ]
            }
          }
        });
        createdCount += 1;
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'accounting.operations_synced',
      entityType: 'accounting_journal_entry',
      entityId: 'operations_sync',
      afterState: { createdCount },
      correlationId
    });

    return { createdCount };
  }

  /**
   * Balance générale calculée sur toutes les écritures validées (y compris contre-passations).
   */
  async getTrialBalance() {
    await this.assertModuleEnabled();
    const [accounts, lines] = await Promise.all([
      this.prisma.ledgerAccount.findMany({ orderBy: { code: 'asc' } }),
      this.prisma.accountingJournalLine.findMany({
        where: { entry: { status: { in: ['posted', 'reversed'] } } },
        select: { accountId: true, debitMinor: true, creditMinor: true }
      })
    ]);

    const agg = new Map<string, { debitMinor: number; creditMinor: number }>();
    for (const l of lines) {
      const cur = agg.get(l.accountId) ?? { debitMinor: 0, creditMinor: 0 };
      cur.debitMinor += l.debitMinor;
      cur.creditMinor += l.creditMinor;
      agg.set(l.accountId, cur);
    }

    let grandTotalDebitMinor = 0;
    let grandTotalCreditMinor = 0;

    const rows = accounts.map((acc) => {
      const totals = agg.get(acc.id) ?? { debitMinor: 0, creditMinor: 0 };
      grandTotalDebitMinor += totals.debitMinor;
      grandTotalCreditMinor += totals.creditMinor;
      const diff = totals.debitMinor - totals.creditMinor;
      return {
        accountId: acc.id,
        code: acc.code,
        label: acc.label,
        accountClass: acc.accountClass,
        normalSide: acc.normalSide,
        totalDebitMinor: totals.debitMinor,
        totalCreditMinor: totals.creditMinor,
        debitBalanceMinor: diff > 0 ? diff : 0,
        creditBalanceMinor: diff < 0 ? Math.abs(diff) : 0
      };
    });

    return {
      isBalanced: grandTotalDebitMinor === grandTotalCreditMinor,
      grandTotalDebitMinor,
      grandTotalCreditMinor,
      rows
    };
  }

  /**
   * Export tabulaire FEC/ERP standard UTF-8 des écritures validées.
   */
  async exportFecTsv(): Promise<{ fileName: string; content: string; rowsCount: number }> {
    await this.assertModuleEnabled();
    const entries = await this.prisma.accountingJournalEntry.findMany({
      where: { status: { in: ['posted', 'reversed'] } },
      include: {
        lines: {
          include: {
            account: { select: { code: true, label: true } }
          }
        }
      },
      orderBy: [{ entryDate: 'asc' }, { entryNumber: 'asc' }]
    });

    const sanitize = (v: string) => v.replace(/[\t\r\n]+/g, ' ').trim();
    const header = [
      'JournalCode',
      'EcritureNum',
      'EcritureDate',
      'CompteNum',
      'CompteLib',
      'PieceRef',
      'EcritureLib',
      'DebitMinor',
      'CreditMinor',
      'Devise'
    ].join('\t');

    const lines: string[] = [header];
    for (const entry of entries) {
      const dateYmd = entry.entryDate.toISOString().slice(0, 10).replace(/-/g, '');
      for (const l of entry.lines) {
        lines.push(
          [
            sanitize(entry.journalCode),
            sanitize(entry.entryNumber),
            dateYmd,
            sanitize(l.account.code),
            sanitize(l.account.label),
            sanitize(entry.reference),
            sanitize(l.label),
            String(l.debitMinor),
            String(l.creditMinor),
            sanitize(entry.currencyCode)
          ].join('\t')
        );
      }
    }

    return {
      fileName: `tchoply-fec-${new Date().toISOString().slice(0, 10)}.tsv`,
      content: lines.join('\n'),
      rowsCount: lines.length - 1
    };
  }
}
