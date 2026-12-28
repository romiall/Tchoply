import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { CashDiscrepancyStatus, CashRemittanceStatus, ExpenseStatus, PaymentStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import { SettingsService } from '../settings/settings.service';
import type {
  CompensateExpenseDto,
  CreateExpenseDto,
  CreateRefundDto,
  DeclarePaymentDto,
  ResolveDiscrepancyDto,
  ReviewPaymentDto,
  SubmitRemittanceDto,
  ValidateRemittanceDto
} from './finances.dto';

/**
 * Module M12 — Finances opérationnelles, paiements déclarés vs vérifiés, remboursements,
 * remises de caisse et écarts tracés (Domain Model §5.8/§6.4/§8.3, QA-WF-07, QA-WF-08, QA-WF-09).
 */
@Injectable()
export class FinancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private hasGlobalFinanceView(actor: AuthenticatedActor): boolean {
    return (
      actor.permissions.includes('finances:view:all') ||
      actor.permissions.includes('finances:validate:all')
    );
  }

  async listPayments(
    params: { status?: PaymentStatus; orderId?: string },
    actor: AuthenticatedActor
  ) {
    const globalView = this.hasGlobalFinanceView(actor);
    return this.prisma.payment.findMany({
      where: {
        ...(globalView ? {} : { declaredById: actor.userId }),
        ...(params.status ? { status: params.status } : {}),
        ...(params.orderId ? { orderId: params.orderId } : {})
      },
      include: {
        order: { select: { id: true, orderNumber: true, totalMinor: true, currencyCode: true } },
        remittanceLines: {
          include: { remittance: { select: { id: true, remittanceNumber: true, status: true } } }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
  }

  /**
   * Calcule côté serveur le solde financier d'une commande :
   * distingue strictement encaissements `declared` (en attente) et paiements `verified` (QA-WF-07).
   */
  async getOrderFinancialSummary(orderId: string) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id: orderId },
      include: { payments: true, refunds: true }
    });
    if (!order) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
    }

    const declaredPendingMinor = order.payments
      .filter((p) => p.status === 'declared')
      .reduce((sum, p) => sum + p.amountMinor, 0);

    const verifiedPaidMinor = order.payments
      .filter((p) => p.status === 'verified')
      .reduce((sum, p) => sum + p.amountMinor, 0);

    const validatedRefundedMinor = order.refunds
      .filter((r) => r.status === 'validated')
      .reduce((sum, r) => sum + r.amountMinor, 0);

    const netVerifiedMinor = Math.max(0, verifiedPaidMinor - validatedRefundedMinor);
    const remainingDueMinor = Math.max(0, order.totalMinor - netVerifiedMinor);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      currencyCode: order.currencyCode,
      currencyExponent: order.currencyExponent,
      orderTotalMinor: order.totalMinor,
      declaredPendingMinor,
      verifiedPaidMinor,
      validatedRefundedMinor,
      netVerifiedMinor,
      remainingDueMinor
    };
  }

  /**
   * Déclaration d'un encaissement (toujours créé à `declared`, jamais auto-vérifié — QA-WF-07).
   */
  async declarePayment(
    dto: DeclarePaymentDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (dto.amountMinor <= 0) {
      throw new BadRequestException({
        code: 'PAYMENT_AMOUNT_INVALID',
        message: 'Le montant d’un encaissement doit être strictement positif.'
      });
    }

    if (dto.clientOperationUuid) {
      const existing = await this.prisma.payment.findUnique({
        where: { clientOperationUuid: dto.clientOperationUuid }
      });
      if (existing) {
        return { payment: existing, deduplicated: true };
      }
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({ where: { id: dto.orderId } });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      if (order.status === 'cancelled') {
        throw new ConflictException({
          code: 'PAYMENT_ON_CANCELLED_ORDER',
          message: 'Impossible de déclarer un encaissement sur une commande annulée.'
        });
      }

      const method = await tx.paymentMethod.findUnique({
        where: { code: dto.paymentMethodCode.trim().toLowerCase() }
      });
      if (!method || method.status !== 'active') {
        throw new BadRequestException({
          code: 'PAYMENT_METHOD_INVALID',
          message: `Mode de paiement inconnu ou inactif : ${dto.paymentMethodCode}.`
        });
      }

      const created = await tx.payment.create({
        data: {
          orderId: order.id,
          missionId: dto.missionId ?? null,
          paymentMethodCode: method.code,
          amountMinor: dto.amountMinor,
          currencyCode: order.currencyCode,
          currencyExponent: order.currencyExponent,
          reference: dto.reference?.trim() ?? null,
          status: 'declared',
          declaredById: actor.userId,
          clientOperationUuid: dto.clientOperationUuid ?? null,
          notes: dto.notes?.trim() ?? null,
          transitions: {
            create: {
              fromStatus: null,
              toStatus: 'declared',
              actorId: actor.userId,
              reason: dto.notes?.trim() ?? 'Déclaration d’encaissement',
              correlationId
            }
          }
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'finances.payment_declared',
          entityType: 'payment',
          entityId: created.id,
          afterState: {
            orderId: created.orderId,
            amountMinor: created.amountMinor,
            currencyCode: created.currencyCode,
            status: 'declared'
          },
          correlationId
        },
        tx
      );

      return created;
    });

    return { payment, deduplicated: false };
  }

  /**
   * Vérification ou rejet financier explicite d'un encaissement déclaré (US-12.01).
   */
  async reviewPayment(
    paymentId: string,
    dto: ReviewPaymentDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (dto.decision === 'reject' && !dto.reason?.trim()) {
      throw new BadRequestException({
        code: 'PAYMENT_REJECT_REASON_REQUIRED',
        message: 'Un motif est obligatoire pour rejeter une déclaration de paiement.'
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!existing) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Paiement introuvable.' });
      }
      if (existing.status !== 'declared') {
        throw new ConflictException({
          code: 'PAYMENT_NOT_IN_DECLARED_STATE',
          message: `Ce paiement est déjà au statut "${existing.status}" et ne peut plus être révisé directement.`
        });
      }

      const nextStatus: PaymentStatus = dto.decision === 'verify' ? 'verified' : 'rejected';
      const updated = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: nextStatus,
          verifiedById: actor.userId,
          verifiedAt: new Date()
        }
      });

      await tx.paymentTransition.create({
        data: {
          paymentId,
          fromStatus: existing.status,
          toStatus: nextStatus,
          actorId: actor.userId,
          reason: dto.reason?.trim() ?? (dto.decision === 'verify' ? 'Paiement vérifié' : 'Paiement rejeté'),
          correlationId
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: `finances.payment_${nextStatus}`,
          entityType: 'payment',
          entityId: paymentId,
          beforeState: { status: existing.status },
          afterState: { status: nextStatus, amountMinor: existing.amountMinor },
          reason: dto.reason?.trim() ?? null,
          correlationId
        },
        tx
      );

      return updated;
    });
  }

  /**
   * Création et validation d'un remboursement / écriture compensatoire (jamais de montant négatif ni de suppression).
   */
  async createRefund(dto: CreateRefundDto, actor: AuthenticatedActor, correlationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({ where: { id: dto.orderId } });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }

      const refund = await tx.refund.create({
        data: {
          orderId: order.id,
          paymentId: dto.paymentId ?? null,
          amountMinor: dto.amountMinor,
          currencyCode: order.currencyCode,
          paymentMethodCode: dto.paymentMethodCode.trim().toLowerCase(),
          reason: dto.reason.trim(),
          status: 'requested',
          createdById: actor.userId
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'finances.refund_requested',
          entityType: 'refund',
          entityId: refund.id,
          afterState: { orderId: order.id, amountMinor: refund.amountMinor },
          reason: refund.reason,
          correlationId
        },
        tx
      );

      return refund;
    });
  }

  async validateRefund(refundId: string, actor: AuthenticatedActor, correlationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.refund.findUnique({ where: { id: refundId } });
      if (!existing) {
        throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Remboursement introuvable.' });
      }
      if (existing.status !== 'requested') {
        throw new ConflictException({
          code: 'REFUND_ALREADY_DECIDED',
          message: `Ce remboursement est déjà au statut "${existing.status}".`
        });
      }

      const updated = await tx.refund.update({
        where: { id: refundId },
        data: { status: 'validated', validatedById: actor.userId, validatedAt: new Date() }
      });

      if (existing.paymentId) {
        const pay = await tx.payment.findUnique({ where: { id: existing.paymentId } });
        if (pay && pay.status === 'verified' && existing.amountMinor >= pay.amountMinor) {
          await tx.payment.update({
            where: { id: pay.id },
            data: { status: 'compensated' }
          });
          await tx.paymentTransition.create({
            data: {
              paymentId: pay.id,
              fromStatus: 'verified',
              toStatus: 'compensated',
              actorId: actor.userId,
              reason: `Compensé par remboursement ${refundId}`,
              correlationId
            }
          });
        }
      }

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'finances.refund_validated',
          entityType: 'refund',
          entityId: refundId,
          afterState: { status: 'validated', amountMinor: existing.amountMinor },
          correlationId
        },
        tx
      );

      return updated;
    });
  }

  /**
   * Liste les encaissements non encore inclus dans une remise de caisse active/validée pour un livreur.
   */
  async listUnremittedPaymentsForCourier(actor: AuthenticatedActor) {
    const payments = await this.prisma.payment.findMany({
      where: {
        declaredById: actor.userId,
        status: { in: ['declared', 'verified'] },
        remittanceLines: {
          none: {
            remittance: {
              status: { in: ['draft', 'submitted', 'under_review', 'validated', 'validated_with_discrepancy'] }
            }
          }
        }
      },
      include: {
        order: { select: { id: true, orderNumber: true } }
      },
      orderBy: { createdAt: 'asc' }
    });

    const expectedTotalMinor = payments.reduce((sum, p) => sum + p.amountMinor, 0);
    return {
      courierUserId: actor.userId,
      expectedTotalMinor,
      payments
    };
  }

  async listRemittances(
    params: { status?: CashRemittanceStatus; courierUserId?: string },
    actor: AuthenticatedActor
  ) {
    const globalView = this.hasGlobalFinanceView(actor);
    return this.prisma.cashRemittance.findMany({
      where: {
        ...(globalView
          ? params.courierUserId
            ? { courierUserId: params.courierUserId }
            : {}
          : { courierUserId: actor.userId }),
        ...(params.status ? { status: params.status } : {})
      },
      include: {
        lines: { include: { payment: { select: { id: true, orderId: true, amountMinor: true, status: true } } } },
        discrepancies: true
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
  }

  /**
   * Soumission d'une remise de caisse avec protection absolue contre le double rapprochement (QA-WF-08).
   */
  async submitRemittance(
    dto: SubmitRemittanceDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const uniquePaymentIds = Array.from(new Set(dto.paymentIds));

    return this.prisma.$transaction(async (tx) => {
      const payments = await tx.payment.findMany({
        where: { id: { in: uniquePaymentIds } },
        include: {
          remittanceLines: {
            include: { remittance: { select: { id: true, remittanceNumber: true, status: true } } }
          }
        }
      });

      if (payments.length !== uniquePaymentIds.length) {
        throw new NotFoundException({
          code: 'REMITTANCE_PAYMENTS_NOT_FOUND',
          message: 'Un ou plusieurs paiements sélectionnés sont introuvables.'
        });
      }

      const currencies = new Set<string>();
      let expectedAmountMinor = 0;

      for (const payment of payments) {
        if (!this.hasGlobalFinanceView(actor) && payment.declaredById !== actor.userId) {
          throw new ForbiddenException({
            code: 'REMITTANCE_PAYMENT_OWNERSHIP_FORBIDDEN',
            message: 'Vous ne pouvez remettre que vos propres encaissements déclarés.'
          });
        }
        if (payment.status === 'rejected' || payment.status === 'compensated') {
          throw new ConflictException({
            code: 'REMITTANCE_PAYMENT_INELIGIBLE',
            message: `Le paiement ${payment.id} est au statut "${payment.status}" et ne peut être remis.`
          });
        }

        // Contrôle anti-double-remise (QA-WF-08)
        const alreadyAllocated = payment.remittanceLines
          .filter((rl) => rl.remittance.status !== 'rejected')
          .reduce((sum, rl) => sum + rl.allocatedAmountMinor, 0);

        if (alreadyAllocated + payment.amountMinor > payment.amountMinor) {
          throw new ConflictException({
            code: 'PAYMENT_ALREADY_ALLOCATED_TO_REMITTANCE',
            message: `Le paiement ${payment.id} est déjà rattaché à une remise de caisse active ou validée.`
          });
        }

        currencies.add(payment.currencyCode);
        expectedAmountMinor += payment.amountMinor;
      }

      if (currencies.size > 1) {
        throw new BadRequestException({
          code: 'REMITTANCE_MIXED_CURRENCIES',
          message: 'Une remise de caisse ne peut regrouper que des paiements d’une même devise.'
        });
      }

      const currencyCode = [...currencies][0] ?? 'XXX';
      const remittanceNumber = await this.numbering.allocateNextNumber('cash_remittance', tx);

      const remittance = await tx.cashRemittance.create({
        data: {
          remittanceNumber,
          courierUserId: actor.userId,
          currencyCode,
          expectedAmountMinor,
          declaredAmountMinor: dto.declaredAmountMinor,
          status: 'submitted',
          submittedAt: new Date(),
          notes: dto.notes?.trim() ?? null,
          lines: {
            create: payments.map((p) => ({
              paymentId: p.id,
              allocatedAmountMinor: p.amountMinor
            }))
          }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'finances.remittance_submitted',
          entityType: 'cash_remittance',
          entityId: remittance.id,
          afterState: {
            remittanceNumber,
            expectedAmountMinor,
            declaredAmountMinor: dto.declaredAmountMinor,
            paymentCount: payments.length
          },
          correlationId
        },
        tx
      );

      return remittance;
    });
  }

  /**
   * Validation financière d'une remise de caisse (Domain Model §8.3, US-12.02, QA-WF-09) :
   * - impose la séparation des tâches si configurée ;
   * - en cas d'écart, crée un `cash_discrepancy` sans jamais altérer les montants payés par les clients.
   */
  async validateRemittance(
    remittanceId: string,
    dto: ValidateRemittanceDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const enforceSeparation = await this.settings.getSettingValue<boolean>(
      'finances.enforce_remittance_separation',
      true
    );

    return this.prisma.$transaction(async (tx) => {
      const remittance = await tx.cashRemittance.findUnique({
        where: { id: remittanceId },
        include: { lines: { include: { payment: true } } }
      });

      if (!remittance) {
        throw new NotFoundException({
          code: 'CASH_REMITTANCE_NOT_FOUND',
          message: 'Remise de caisse introuvable.'
        });
      }

      if (enforceSeparation && remittance.courierUserId === actor.userId) {
        throw new ForbiddenException({
          code: 'REMITTANCE_SELF_VALIDATION_FORBIDDEN',
          message:
            'Séparation des tâches active : un livreur/déclarant ne peut pas valider sa propre remise de caisse.'
        });
      }

      if (remittance.status !== 'submitted' && remittance.status !== 'under_review') {
        throw new ConflictException({
          code: 'REMITTANCE_NOT_VALIDATABLE',
          message: `La remise ${remittance.remittanceNumber} est déjà au statut "${remittance.status}".`
        });
      }

      const discrepancyAmountMinor = dto.observedAmountMinor - remittance.expectedAmountMinor;
      const hasDiscrepancy = discrepancyAmountMinor !== 0;

      if (hasDiscrepancy && !dto.reason?.trim()) {
        throw new BadRequestException({
          code: 'CASH_DISCREPANCY_REASON_REQUIRED',
          message:
            'Un motif explicite est obligatoire lorsque le montant constaté diffère du montant attendu.'
        });
      }

      const nextStatus: CashRemittanceStatus = hasDiscrepancy
        ? 'validated_with_discrepancy'
        : 'validated';

      const updated = await tx.cashRemittance.update({
        where: { id: remittanceId },
        data: {
          status: nextStatus,
          verifiedAmountMinor: dto.observedAmountMinor,
          validatedById: actor.userId,
          validatedAt: new Date()
        }
      });

      // Lorsqu'il n'y a pas d'écart, les encaissements déclarés inclus sont promus vérifiés.
      // En cas d'écart (QA-WF-09), les montants clients initiaux restent STRICTEMENT intacts.
      if (!hasDiscrepancy) {
        for (const line of remittance.lines) {
          if (line.payment.status === 'declared') {
            await tx.payment.update({
              where: { id: line.payment.id },
              data: {
                status: 'verified',
                verifiedById: actor.userId,
                verifiedAt: new Date()
              }
            });
            await tx.paymentTransition.create({
              data: {
                paymentId: line.payment.id,
                fromStatus: 'declared',
                toStatus: 'verified',
                actorId: actor.userId,
                reason: `Vérifié via validation remise ${remittance.remittanceNumber}`,
                correlationId
              }
            });
          }
        }
      }

      let discrepancy = null;
      if (hasDiscrepancy) {
        discrepancy = await tx.cashDiscrepancy.create({
          data: {
            remittanceId: remittance.id,
            expectedAmountMinor: remittance.expectedAmountMinor,
            observedAmountMinor: dto.observedAmountMinor,
            discrepancyAmountMinor,
            reason: dto.reason!.trim(),
            status: 'open',
            openedById: actor.userId
          }
        });
      }

      await this.outbox.enqueue(
        {
          aggregateType: 'cash_remittance',
          aggregateId: remittance.id,
          eventType: hasDiscrepancy
            ? 'finances.remittance_validated_with_discrepancy'
            : 'finances.remittance_validated',
          payload: {
            remittanceId: remittance.id,
            expectedAmountMinor: remittance.expectedAmountMinor,
            observedAmountMinor: dto.observedAmountMinor,
            discrepancyAmountMinor
          },
          correlationId
        },
        tx
      );

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: hasDiscrepancy
            ? 'finances.remittance_validated_with_discrepancy'
            : 'finances.remittance_validated',
          entityType: 'cash_remittance',
          entityId: remittance.id,
          afterState: {
            status: nextStatus,
            expectedAmountMinor: remittance.expectedAmountMinor,
            observedAmountMinor: dto.observedAmountMinor,
            discrepancyId: discrepancy?.id ?? null
          },
          reason: dto.reason?.trim() ?? null,
          correlationId
        },
        tx
      );

      return { remittance: updated, discrepancy };
    });
  }

  async listDiscrepancies(status?: CashDiscrepancyStatus) {
    return this.prisma.cashDiscrepancy.findMany({
      where: status ? { status } : undefined,
      include: {
        remittance: { select: { id: true, remittanceNumber: true, courierUserId: true, currencyCode: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
  }

  async resolveDiscrepancy(
    discrepancyId: string,
    dto: ResolveDiscrepancyDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.cashDiscrepancy.findUnique({ where: { id: discrepancyId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'CASH_DISCREPANCY_NOT_FOUND',
        message: 'Écart de caisse introuvable.'
      });
    }
    if (existing.status === 'resolved') {
      return existing;
    }

    const updated = await this.prisma.cashDiscrepancy.update({
      where: { id: discrepancyId },
      data: {
        status: 'resolved',
        resolvedById: actor.userId,
        resolutionNotes: dto.resolutionNotes.trim(),
        resolutionProofMediaId: dto.resolutionProofMediaId ?? null,
        resolvedAt: new Date()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'finances.discrepancy_resolved',
      entityType: 'cash_discrepancy',
      entityId: discrepancyId,
      afterState: { status: 'resolved', resolutionProofMediaId: updated.resolutionProofMediaId },
      reason: dto.resolutionNotes.trim(),
      correlationId
    });

    return updated;
  }

  // =========================================================================
  // V1 Extended M12_EXPENSES — Dépenses opérationnelles (US-15.01, QA-EXT-05)
  // =========================================================================

  async listExpenses(params?: { status?: ExpenseStatus; category?: string }) {
    return this.prisma.expense.findMany({
      where: {
        ...(params?.status ? { status: params.status } : {}),
        ...(params?.category ? { category: params.category } : {})
      },
      orderBy: { expenseDate: 'desc' },
      take: 100
    });
  }

  async createExpense(dto: CreateExpenseDto, actor: AuthenticatedActor, correlationId: string) {
    const profile = await this.prisma.companyProfile.findUnique({ where: { singletonKey: 'default' } });
    const expense = await this.prisma.expense.create({
      data: {
        category: dto.category.trim().toLowerCase(),
        label: dto.label.trim(),
        amountMinor: dto.amountMinor,
        currencyCode: profile?.currencyCode ?? 'XXX',
        currencyExponent: profile?.currencyExponent ?? 0,
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
        proofMediaAssetId: dto.proofMediaAssetId ?? null,
        status: 'draft',
        reason: dto.reason?.trim() ?? null,
        createdById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'finances.expense_created',
      entityType: 'expense',
      entityId: expense.id,
      afterState: { category: expense.category, amountMinor: expense.amountMinor, status: 'draft' },
      correlationId
    });
    return expense;
  }

  async validateExpense(expenseId: string, actor: AuthenticatedActor, correlationId: string) {
    const existing = await this.prisma.expense.findUnique({ where: { id: expenseId } });
    if (!existing) {
      throw new NotFoundException({ code: 'EXPENSE_NOT_FOUND', message: 'Dépense introuvable.' });
    }
    if (existing.status !== 'draft') {
      throw new ConflictException({
        code: 'EXPENSE_NOT_DRAFT',
        message: `Cette dépense est déjà au statut "${existing.status}".`
      });
    }

    const updated = await this.prisma.expense.update({
      where: { id: expenseId },
      data: { status: 'validated', validatedById: actor.userId, validatedAt: new Date() }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'finances.expense_validated',
      entityType: 'expense',
      entityId: expenseId,
      afterState: { status: 'validated', amountMinor: existing.amountMinor },
      correlationId
    });
    return updated;
  }

  async compensateExpense(
    expenseId: string,
    dto: CompensateExpenseDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.expense.findUnique({ where: { id: expenseId } });
    if (!existing) {
      throw new NotFoundException({ code: 'EXPENSE_NOT_FOUND', message: 'Dépense introuvable.' });
    }
    if (existing.status === 'compensated') {
      return existing;
    }

    const updated = await this.prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: 'compensated',
        reason: dto.reason.trim(),
        compensatedById: actor.userId,
        compensatedAt: new Date()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'finances.expense_compensated',
      entityType: 'expense',
      entityId: expenseId,
      beforeState: { status: existing.status },
      afterState: { status: 'compensated' },
      reason: dto.reason.trim(),
      correlationId
    });
    return updated;
  }
}
