import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CashDiscrepancyStatus, CashRemittanceStatus, ExpenseStatus, PaymentStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CompensateExpenseDto,
  CreateExpenseDto,
  CreateRefundDto,
  DeclarePaymentDto,
  ResolveDiscrepancyDto,
  ReviewPaymentDto,
  SubmitRemittanceDto,
  ValidateRemittanceDto
} from './finances.dto';
import { FinancesService } from './finances.service';

@ApiTags('finances')
@Controller()
export class FinancesController {
  constructor(private readonly finances: FinancesService) {}

  @Get('payments')
  @RequirePermissions('finances:view:all', 'finances:validate:all', 'finances:declare:own')
  @ApiOperation({ summary: 'Lister les paiements (déclarés vs vérifiés, filtrés par rôle)' })
  listPayments(
    @Query('status') status: PaymentStatus | undefined,
    @Query('orderId') orderId: string | undefined,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.finances.listPayments({ status, orderId }, actor);
  }

  @Get('payments/orders/:orderId/summary')
  @RequirePermissions('finances:view:all', 'finances:validate:all', 'orders:view:all')
  @ApiOperation({ summary: 'Solde financier serveur d’une commande (déclaré vs vérifié vs restant dû)' })
  getOrderSummary(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.finances.getOrderFinancialSummary(orderId);
  }

  @Post('payments')
  @RequirePermissions('finances:declare:own', 'finances:validate:all')
  @ApiOperation({ summary: 'Déclarer un encaissement (créé au statut declared, jamais auto-vérifié)' })
  declarePayment(
    @Body() dto: DeclarePaymentDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.declarePayment(dto, actor, req.correlationId ?? 'pay-declare');
  }

  @Post('payments/:id/review')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Vérifier ou rejeter un encaissement déclaré' })
  reviewPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewPaymentDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.reviewPayment(id, dto, actor, req.correlationId ?? 'pay-review');
  }

  @Post('payments/refunds')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Créer une demande de remboursement / écriture compensatoire' })
  createRefund(
    @Body() dto: CreateRefundDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.createRefund(dto, actor, req.correlationId ?? 'ref-create');
  }

  @Post('payments/refunds/:id/validate')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Valider un remboursement compensatoire' })
  validateRefund(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.validateRefund(id, actor, req.correlationId ?? 'ref-validate');
  }

  @Get('cash/remittances/unremitted')
  @RequirePermissions('finances:declare:own', 'finances:view:all')
  @ApiOperation({ summary: 'Encaissements non encore remis du livreur connecté et total attendu serveur' })
  listUnremitted(@CurrentActor() actor: AuthenticatedActor) {
    return this.finances.listUnremittedPaymentsForCourier(actor);
  }

  @Get('cash/remittances')
  @RequirePermissions('finances:view:all', 'finances:validate:all', 'finances:declare:own')
  @ApiOperation({ summary: 'Lister les remises de caisse' })
  listRemittances(
    @Query('status') status: CashRemittanceStatus | undefined,
    @Query('courierUserId') courierUserId: string | undefined,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.finances.listRemittances({ status, courierUserId }, actor);
  }

  @Post('cash/remittances')
  @RequirePermissions('finances:declare:own', 'finances:validate:all')
  @ApiOperation({ summary: 'Soumettre une remise de caisse avec verrou anti-double-rapprochement' })
  submitRemittance(
    @Body() dto: SubmitRemittanceDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.submitRemittance(dto, actor, req.correlationId ?? 'rem-submit');
  }

  @Post('cash/remittances/:id/validate')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Valider une remise de caisse (séparation des tâches et trace d’écart)' })
  validateRemittance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ValidateRemittanceDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.validateRemittance(id, dto, actor, req.correlationId ?? 'rem-validate');
  }

  @Get('cash/discrepancies')
  @RequirePermissions('finances:view:all', 'finances:validate:all')
  @ApiOperation({ summary: 'Lister les écarts de caisse ouverts et résolus' })
  listDiscrepancies(@Query('status') status?: CashDiscrepancyStatus) {
    return this.finances.listDiscrepancies(status);
  }

  @Post('cash/discrepancies/:id/resolve')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Clôturer un écart de caisse avec motif et justificatif éventuel' })
  resolveDiscrepancy(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveDiscrepancyDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.resolveDiscrepancy(id, dto, actor, req.correlationId ?? 'disc-resolve');
  }

  @Get('expenses')
  @RequirePermissions('finances:view:all', 'finances:validate:all')
  @ApiOperation({ summary: 'Lister les dépenses opérationnelles (V1 Extended M12_EXPENSES)' })
  listExpenses(
    @Query('status') status?: ExpenseStatus,
    @Query('category') category?: string
  ) {
    return this.finances.listExpenses({ status, category });
  }

  @Post('expenses')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Créer une dépense opérationnelle en brouillon' })
  createExpense(
    @Body() dto: CreateExpenseDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.createExpense(dto, actor, req.correlationId ?? 'exp-create');
  }

  @Post('expenses/:id/validate')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Valider une dépense opérationnelle' })
  validateExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.validateExpense(id, actor, req.correlationId ?? 'exp-validate');
  }

  @Post('expenses/:id/compensate')
  @RequirePermissions('finances:validate:all')
  @ApiOperation({ summary: 'Annuler par compensation une dépense opérationnelle avec motif' })
  compensateExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompensateExpenseDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.finances.compensateExpense(id, dto, actor, req.correlationId ?? 'exp-comp');
  }
}
