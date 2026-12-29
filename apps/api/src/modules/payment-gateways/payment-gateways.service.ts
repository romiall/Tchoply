import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { PaymentLinkStatus, Prisma } from '@prisma/client';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { assertSafeOutboundUrl, assertSafeSecretRef } from '../../common/security/url-safety';
import type { AuthenticatedActor } from '../auth/auth.types';
import type {
  CreatePaymentLinkDto,
  PaymentWebhookPayloadDto,
  UpsertPaymentGatewayConfigDto
} from './payment-gateways.dto';

/**
 * Vérification cryptographique HMAC-SHA256 à temps constant sur le corps HTTP brut
 * des webhooks de paiement entrants (`X-Payment-Signature: sha256=<hex>` ou `<hex>`).
 */
export function verifyPaymentWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined,
  secret: string | undefined
): boolean {
  if (!rawBody || !signatureHeader || !secret) {
    return false;
  }
  const normalized = signatureHeader.trim().startsWith('sha256=')
    ? signatureHeader.trim().slice('sha256='.length)
    : signatureHeader.trim();

  if (!/^[a-fA-F0-9]{64}$/.test(normalized)) {
    return false;
  }

  const expectedHex = createHmac('sha256', secret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(normalized, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Module Phase 2 M12_PAYMENT_GATEWAYS — Connecteurs de paiement automatisés,
 * liens de règlement et webhooks signés HMAC idempotents (ADR-0013).
 */
@Injectable()
export class PaymentGatewaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M12_PAYMENT_GATEWAYS' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Connecteurs de paiement automatisés (M12_PAYMENT_GATEWAYS) n’est pas activé sur cette instance.'
      });
    }
  }

  async listConfigs() {
    await this.assertModuleEnabled();
    const configs = await this.prisma.paymentGatewayConfig.findMany({
      orderBy: [{ isDefault: 'desc' }, { displayName: 'asc' }]
    });
    return configs.map((cfg) => ({
      ...cfg,
      secretConfigured: Boolean(process.env[cfg.secretRef]),
      webhookSecretConfigured: Boolean(process.env[cfg.webhookSecretRef])
    }));
  }

  async upsertConfig(
    dto: UpsertPaymentGatewayConfigDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const code = dto.code.trim().toLowerCase();
    const secretRef = assertSafeSecretRef(dto.secretRef, 'secretRef');
    const webhookSecretRef = assertSafeSecretRef(dto.webhookSecretRef, 'webhookSecretRef');

    let normalizedBaseUrl: string | null = null;
    if (dto.apiBaseUrl && dto.apiBaseUrl.trim().length > 0) {
      normalizedBaseUrl = assertSafeOutboundUrl(dto.apiBaseUrl, { fieldName: 'apiBaseUrl' })
        .toString()
        .replace(/\/$/, '');
    }

    const currencies = (dto.supportedCurrencies ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean);

    const saved = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.paymentGatewayConfig.updateMany({
          where: { isDefault: true },
          data: { isDefault: false }
        });
      }

      return tx.paymentGatewayConfig.upsert({
        where: { code },
        create: {
          code,
          provider: dto.provider,
          displayName: dto.displayName.trim(),
          apiBaseUrl: normalizedBaseUrl,
          secretRef,
          webhookSecretRef,
          supportedCurrencies: currencies as Prisma.InputJsonValue,
          isDefault: dto.isDefault ?? false,
          status: dto.status ?? 'active'
        },
        update: {
          provider: dto.provider,
          displayName: dto.displayName.trim(),
          apiBaseUrl: normalizedBaseUrl,
          secretRef,
          webhookSecretRef,
          supportedCurrencies: currencies as Prisma.InputJsonValue,
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {})
        }
      });
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'payment_gateways.config_upserted',
      entityType: 'payment_gateway_config',
      entityId: saved.id,
      afterState: {
        code: saved.code,
        provider: saved.provider,
        isDefault: saved.isDefault,
        status: saved.status
      },
      correlationId
    });

    return saved;
  }

  async listPaymentLinks(filters?: { orderId?: string; status?: PaymentLinkStatus }) {
    await this.assertModuleEnabled();
    return this.prisma.paymentLink.findMany({
      where: {
        ...(filters?.orderId ? { orderId: filters.orderId } : {}),
        ...(filters?.status ? { status: filters.status } : {})
      },
      include: {
        gateway: { select: { id: true, code: true, provider: true, displayName: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
  }

  async createPaymentLink(
    dto: CreatePaymentLinkDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();

    const order = await this.prisma.salesOrder.findUnique({
      where: { id: dto.orderId },
      include: { payments: true, refunds: true }
    });
    if (!order) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
    }
    if (order.status === 'cancelled') {
      throw new ConflictException({
        code: 'PAYMENT_LINK_ON_CANCELLED_ORDER',
        message: 'Impossible de générer un lien de paiement sur une commande annulée.'
      });
    }

    const gateway = dto.gatewayCode
      ? await this.prisma.paymentGatewayConfig.findUnique({
          where: { code: dto.gatewayCode.trim().toLowerCase() }
        })
      : await this.prisma.paymentGatewayConfig.findFirst({
          where: { status: 'active', isDefault: true }
        });

    if (!gateway || gateway.status !== 'active') {
      throw new NotFoundException({
        code: 'PAYMENT_GATEWAY_NOT_FOUND',
        message: 'Aucune passerelle de paiement active trouvée.'
      });
    }

    const supported = Array.isArray(gateway.supportedCurrencies)
      ? (gateway.supportedCurrencies as string[])
      : [];
    if (supported.length > 0 && !supported.includes(order.currencyCode.toUpperCase())) {
      throw new BadRequestException({
        code: 'GATEWAY_CURRENCY_UNSUPPORTED',
        message: `La passerelle "${gateway.displayName}" ne supporte pas la devise ${order.currencyCode}.`
      });
    }

    const verifiedPaidMinor = order.payments
      .filter((p) => p.status === 'verified')
      .reduce((sum, p) => sum + p.amountMinor, 0);
    const validatedRefundedMinor = order.refunds
      .filter((r) => r.status === 'validated')
      .reduce((sum, r) => sum + r.amountMinor, 0);
    const netVerifiedMinor = Math.max(0, verifiedPaidMinor - validatedRefundedMinor);
    const remainingDueMinor = Math.max(0, order.totalMinor - netVerifiedMinor);

    const amountMinor = dto.amountMinor ?? remainingDueMinor;
    if (amountMinor <= 0) {
      throw new ConflictException({
        code: 'ORDER_ALREADY_SETTLED',
        message: 'Cette commande est déjà intégralement soldée.'
      });
    }
    if (amountMinor > remainingDueMinor) {
      throw new BadRequestException({
        code: 'PAYMENT_LINK_EXCEEDS_DUE',
        message: `Le montant demandé (${amountMinor}) dépasse le solde restant dû (${remainingDueMinor}).`
      });
    }

    const token = `pay_${randomBytes(16).toString('hex')}`;
    const providerRef = `${gateway.code}_${token}`;
    const baseCheckout = gateway.apiBaseUrl ?? 'https://checkout.tchoply.invalid';
    const checkoutUrl = `${baseCheckout}/checkout/${token}`;
    const expiresInHours = dto.expiresInHours ?? 24;
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    const link = await this.prisma.$transaction(async (tx) => {
      const created = await tx.paymentLink.create({
        data: {
          token,
          orderId: order.id,
          gatewayConfigId: gateway.id,
          providerRef,
          checkoutUrl,
          amountMinor,
          currencyCode: order.currencyCode,
          status: 'pending',
          expiresAt,
          createdById: actor.userId
        },
        include: {
          gateway: { select: { id: true, code: true, provider: true, displayName: true } }
        }
      });

      await this.outbox.enqueue(
        {
          eventType: 'payment_link.created',
          aggregateType: 'payment_link',
          aggregateId: created.id,
          payload: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            gatewayCode: gateway.code,
            amountMinor,
            currencyCode: order.currencyCode
          },
          correlationId
        },
        tx
      );

      return created;
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'payment_gateways.link_created',
      entityType: 'payment_link',
      entityId: link.id,
      afterState: {
        orderId: order.id,
        gatewayCode: gateway.code,
        amountMinor,
        currencyCode: order.currencyCode
      },
      correlationId
    });

    return link;
  }

  async cancelPaymentLink(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const link = await this.prisma.paymentLink.findUnique({ where: { id } });
    if (!link) {
      throw new NotFoundException({ code: 'PAYMENT_LINK_NOT_FOUND', message: 'Lien de paiement introuvable.' });
    }
    if (link.status !== 'pending') {
      throw new ConflictException({
        code: 'PAYMENT_LINK_NOT_CANCELLABLE',
        message: `Impossible d’annuler un lien déjà en statut "${link.status}".`
      });
    }

    const updated = await this.prisma.paymentLink.update({
      where: { id },
      data: { status: 'cancelled' }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'payment_gateways.link_cancelled',
      entityType: 'payment_link',
      entityId: id,
      beforeState: { status: link.status },
      afterState: { status: 'cancelled' },
      correlationId
    });

    return updated;
  }

  /**
   * Ingestion de webhook signé HMAC-SHA256 d'un connecteur de paiement externe.
   * Valide cryptographiquement la signature sur `rawBody`, vérifie montant & devise,
   * puis crée idempotemment un encaissement `verified` sur la commande dans une transaction ACID.
   */
  async processSignedWebhook(params: {
    gatewayCode: string;
    rawBody: Buffer | string | undefined;
    signatureHeader: string | undefined;
    payload: PaymentWebhookPayloadDto;
    correlationId: string;
  }) {
    await this.assertModuleEnabled();
    const code = params.gatewayCode.trim().toLowerCase();
    const gateway = await this.prisma.paymentGatewayConfig.findUnique({ where: { code } });
    if (!gateway || gateway.status !== 'active') {
      throw new NotFoundException({
        code: 'PAYMENT_GATEWAY_NOT_FOUND',
        message: `Passerelle de paiement "${code}" introuvable ou inactive.`
      });
    }

    const webhookSecret = process.env[gateway.webhookSecretRef];
    if (!webhookSecret) {
      throw new ServiceUnavailableException({
        code: 'WEBHOOK_SECRET_NOT_CONFIGURED',
        message: `La variable d’environnement ${gateway.webhookSecretRef} n’est pas définie sur cette instance.`
      });
    }

    const bodyToVerify = params.rawBody ?? JSON.stringify(params.payload);
    if (!verifyPaymentWebhookSignature(bodyToVerify, params.signatureHeader, webhookSecret)) {
      throw new UnauthorizedException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Signature HMAC-SHA256 du webhook de paiement invalide.'
      });
    }

    const link = params.payload.token
      ? await this.prisma.paymentLink.findUnique({ where: { token: params.payload.token } })
      : params.payload.providerRef
        ? await this.prisma.paymentLink.findUnique({ where: { providerRef: params.payload.providerRef } })
        : null;

    if (!link || link.gatewayConfigId !== gateway.id) {
      throw new NotFoundException({
        code: 'PAYMENT_LINK_NOT_FOUND',
        message: 'Lien de paiement correspondant au webhook introuvable.'
      });
    }

    // Idempotence forte : un lien déjà réglé renvoie immédiatement le paiement existant
    if (link.status === 'paid' && link.paymentId) {
      return {
        ok: true,
        deduplicated: true,
        paymentLinkId: link.id,
        paymentId: link.paymentId,
        status: link.status
      };
    }

    const rawStatus = params.payload.status.trim().toLowerCase();
    const isPaidEvent = ['paid', 'succeeded', 'completed', 'successful', 'accepted'].includes(rawStatus);
    const isFailedEvent = ['failed', 'declined', 'refused', 'error'].includes(rawStatus);
    const isExpiredEvent = ['expired', 'timed_out'].includes(rawStatus);

    if (isPaidEvent) {
      if (params.payload.amountMinor !== undefined && params.payload.amountMinor !== link.amountMinor) {
        throw new UnprocessableEntityException({
          code: 'WEBHOOK_AMOUNT_MISMATCH',
          message: `Montant webhook (${params.payload.amountMinor}) différent du lien attendu (${link.amountMinor}).`
        });
      }
      if (
        params.payload.currencyCode !== undefined &&
        params.payload.currencyCode.trim().toUpperCase() !== link.currencyCode.toUpperCase()
      ) {
        throw new UnprocessableEntityException({
          code: 'WEBHOOK_CURRENCY_MISMATCH',
          message: `Devise webhook (${params.payload.currencyCode}) différente du lien attendu (${link.currencyCode}).`
        });
      }

      const result = await this.prisma.$transaction(async (tx) => {
        const order = await tx.salesOrder.findUnique({ where: { id: link.orderId } });
        if (!order) {
          throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
        }

        const clientOpId = `gateway:${gateway.code}:${link.token}`;
        let payment = await tx.payment.findUnique({
          where: { clientOperationUuid: clientOpId }
        });

        if (!payment) {
          payment = await tx.payment.create({
            data: {
              orderId: order.id,
              paymentMethodCode: `gateway_${gateway.provider}`,
              amountMinor: link.amountMinor,
              currencyCode: order.currencyCode,
              currencyExponent: order.currencyExponent,
              reference: params.payload.eventId ?? link.providerRef ?? link.token,
              status: 'verified',
              declaredById: link.createdById,
              verifiedById: link.createdById,
              verifiedAt: new Date(),
              clientOperationUuid: clientOpId,
              notes: `Paiement en ligne vérifié par webhook HMAC (${gateway.displayName}).`
            }
          });

          await tx.paymentTransition.create({
            data: {
              paymentId: payment.id,
              fromStatus: null,
              toStatus: 'verified',
              actorId: link.createdById,
              reason: `Webhook signé HMAC confirmé (${gateway.code})`,
              correlationId: params.correlationId
            }
          });
        }

        const updatedLink = await tx.paymentLink.update({
          where: { id: link.id },
          data: {
            status: 'paid',
            paymentId: payment.id,
            rawProviderStatus: rawStatus,
            paidAt: new Date()
          }
        });

        await this.outbox.enqueue(
          {
            eventType: 'payment.verified',
            aggregateType: 'payment',
            aggregateId: payment.id,
            payload: {
              orderId: order.id,
              paymentId: payment.id,
              paymentLinkId: updatedLink.id,
              gatewayCode: gateway.code,
              amountMinor: payment.amountMinor,
              currencyCode: payment.currencyCode
            },
            correlationId: params.correlationId
          },
          tx
        );

        return { payment, link: updatedLink };
      });

      await this.audit.record({
        actorType: 'system',
        actorId: null,
        action: 'payment_gateways.webhook_verified',
        entityType: 'payment',
        entityId: result.payment.id,
        afterState: {
          gatewayCode: gateway.code,
          paymentLinkId: result.link.id,
          amountMinor: result.payment.amountMinor
        },
        correlationId: params.correlationId
      });

      return {
        ok: true,
        deduplicated: false,
        paymentLinkId: result.link.id,
        paymentId: result.payment.id,
        status: result.link.status
      };
    }

    const nextStatus: PaymentLinkStatus = isFailedEvent
      ? 'failed'
      : isExpiredEvent
        ? 'expired'
        : link.status;

    const updated = await this.prisma.paymentLink.update({
      where: { id: link.id },
      data: {
        status: nextStatus,
        rawProviderStatus: rawStatus
      }
    });

    await this.audit.record({
      actorType: 'system',
      actorId: null,
      action: 'payment_gateways.webhook_status_updated',
      entityType: 'payment_link',
      entityId: updated.id,
      afterState: { gatewayCode: gateway.code, status: nextStatus, rawStatus },
      correlationId: params.correlationId
    });

    return {
      ok: true,
      deduplicated: false,
      paymentLinkId: updated.id,
      paymentId: updated.paymentId,
      status: updated.status
    };
  }
}
