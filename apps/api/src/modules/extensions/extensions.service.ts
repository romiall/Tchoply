import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHmac, randomUUID } from 'node:crypto';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { assertSafeOutboundUrl, assertSafeSecretRef } from '../../common/security/url-safety';
import type { AuthenticatedActor } from '../auth/auth.types';
import type { InstallExtensionDto, UpdateExtensionDto } from './extensions.dto';

export const EXTENSION_WEBHOOK_FETCHER = Symbol('EXTENSION_WEBHOOK_FETCHER');

export type ExtensionWebhookFetcher = (
  url: string,
  init: {
    method: 'POST';
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  }
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export interface ExtensionCatalogEntry {
  slug: string;
  name: string;
  version: string;
  category: string;
  description: string;
  recommendedEvents: string[];
  requiredScopes: string[];
}

export const BUILTIN_EXTENSION_CATALOG: ExtensionCatalogEntry[] = [
  {
    slug: 'erp-ledger-sync',
    name: 'Synchronisation ERP & Grand Livre',
    version: '2.0.0',
    category: 'erp',
    description:
      'Diffuse automatiquement les paiements vérifiés, commandes confirmées et écritures comptables validées vers un ERP externe via webhook signé HMAC-SHA256.',
    recommendedEvents: ['order.confirmed', 'payment.verified', 'accounting.entry_posted'],
    requiredScopes: ['orders:read', 'finances:read', 'accounting:read']
  },
  {
    slug: 'bi-warehouse-stream',
    name: 'Connecteur Entrepôt BI & Analytique',
    version: '2.0.0',
    category: 'analytics',
    description:
      'Alimente un entrepôt décisionnel externe avec les événements commerciaux, stocks et livraisons en temps réel.',
    recommendedEvents: ['order.confirmed', 'delivery.completed', 'payment.verified'],
    requiredScopes: ['reporting:read', 'stocks:read']
  },
  {
    slug: 'sms-fallback-hook',
    name: 'Passerelle Notification SMS / Email Externe',
    version: '2.0.0',
    category: 'messaging',
    description:
      'Déclenche des notifications transactionnelles via un prestataire SMS ou e-mail configuré lors des confirmations de commande et livraisons.',
    recommendedEvents: ['order.confirmed', 'delivery_route.optimized', 'payment_link.created'],
    requiredScopes: ['orders:read', 'deliveries:read']
  },
  {
    slug: 'custom-automation-webhook',
    name: 'Webhook Métier Personnalisé',
    version: '2.0.0',
    category: 'automation',
    description:
      'Connecteur générique sécurisé permettant d’abonner un orchestrateur interne ou tiers aux événements domaine de votre instance Tchoply.',
    recommendedEvents: ['*'],
    requiredScopes: ['events:subscribe']
  }
];

/**
 * Génère la signature HMAC-SHA256 sortante (`sha256=<hex>`) des webhooks d'extensions.
 */
export function signExtensionWebhookPayload(rawBody: string, secret: string): string {
  const hex = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${hex}`;
}

/**
 * Module Phase 2 M19_EXTENSIONS — Marketplace d'extensions locales et Webhooks sortants
 * signés HMAC-SHA256 avec protection anti-SSRF (ADR-0013).
 */
@Injectable()
export class ExtensionsService {
  private readonly webhookFetch: ExtensionWebhookFetcher;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() @Inject(EXTENSION_WEBHOOK_FETCHER) customFetch?: ExtensionWebhookFetcher
  ) {
    this.webhookFetch = customFetch ?? ((url, init) => fetch(url, init));
  }

  private async isModuleEnabled(): Promise<boolean> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M19_EXTENSIONS' }
    });
    return Boolean(mod?.enabled);
  }

  private async assertModuleEnabled(): Promise<void> {
    if (!(await this.isModuleEnabled())) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Marketplace d’extensions & webhooks sortants (M19_EXTENSIONS) n’est pas activé sur cette instance.'
      });
    }
  }

  async getCatalog() {
    await this.assertModuleEnabled();
    const installed = await this.prisma.installedExtension.findMany({
      select: { slug: true, status: true, id: true }
    });
    const bySlug = new Map(installed.map((i) => [i.slug, i]));
    return BUILTIN_EXTENSION_CATALOG.map((item) => ({
      ...item,
      installed: bySlug.has(item.slug),
      installedId: bySlug.get(item.slug)?.id ?? null,
      installedStatus: bySlug.get(item.slug)?.status ?? null
    }));
  }

  async listInstalled() {
    await this.assertModuleEnabled();
    const list = await this.prisma.installedExtension.findMany({
      include: {
        deliveries: {
          orderBy: { deliveredAt: 'desc' },
          take: 10
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    return list.map((ext) => ({
      ...ext,
      webhookSecretConfigured: ext.webhookSecretRef ? Boolean(process.env[ext.webhookSecretRef]) : false
    }));
  }

  async installExtension(
    dto: InstallExtensionDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const slug = dto.slug.trim().toLowerCase();
    const existing = await this.prisma.installedExtension.findUnique({ where: { slug } });
    if (existing) {
      throw new ConflictException({
        code: 'EXTENSION_ALREADY_INSTALLED',
        message: `L’extension "${slug}" est déjà installée sur cette instance.`
      });
    }

    let safeWebhookUrl: string | null = null;
    if (dto.webhookUrl && dto.webhookUrl.trim().length > 0) {
      safeWebhookUrl = assertSafeOutboundUrl(dto.webhookUrl, { fieldName: 'webhookUrl' }).toString();
    }
    const safeSecretRef =
      dto.webhookSecretRef && dto.webhookSecretRef.trim().length > 0
        ? assertSafeSecretRef(dto.webhookSecretRef, 'webhookSecretRef')
        : null;

    const installed = await this.prisma.installedExtension.create({
      data: {
        slug,
        name: dto.name.trim(),
        version: dto.version.trim(),
        category: dto.category.trim().toLowerCase(),
        description: dto.description.trim(),
        webhookUrl: safeWebhookUrl,
        webhookSecretRef: safeSecretRef,
        subscribedEvents: (dto.subscribedEvents ?? []) as Prisma.InputJsonValue,
        grantedScopes: (dto.grantedScopes ?? []) as Prisma.InputJsonValue,
        status: 'active',
        installedById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'extensions.installed',
      entityType: 'installed_extension',
      entityId: installed.id,
      afterState: {
        slug: installed.slug,
        webhookConfigured: Boolean(installed.webhookUrl),
        subscribedEvents: dto.subscribedEvents ?? []
      },
      correlationId
    });

    return installed;
  }

  async updateExtension(
    id: string,
    dto: UpdateExtensionDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const existing = await this.prisma.installedExtension.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'EXTENSION_NOT_FOUND', message: 'Extension introuvable.' });
    }

    let safeWebhookUrl: string | null | undefined = undefined;
    if (dto.webhookUrl !== undefined) {
      safeWebhookUrl =
        dto.webhookUrl && dto.webhookUrl.trim().length > 0
          ? assertSafeOutboundUrl(dto.webhookUrl, { fieldName: 'webhookUrl' }).toString()
          : null;
    }

    let safeSecretRef: string | null | undefined = undefined;
    if (dto.webhookSecretRef !== undefined) {
      safeSecretRef =
        dto.webhookSecretRef && dto.webhookSecretRef.trim().length > 0
          ? assertSafeSecretRef(dto.webhookSecretRef, 'webhookSecretRef')
          : null;
    }

    const updated = await this.prisma.installedExtension.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(safeWebhookUrl !== undefined ? { webhookUrl: safeWebhookUrl } : {}),
        ...(safeSecretRef !== undefined ? { webhookSecretRef: safeSecretRef } : {}),
        ...(dto.subscribedEvents !== undefined
          ? { subscribedEvents: dto.subscribedEvents as Prisma.InputJsonValue }
          : {}),
        ...(dto.grantedScopes !== undefined
          ? { grantedScopes: dto.grantedScopes as Prisma.InputJsonValue }
          : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'extensions.updated',
      entityType: 'installed_extension',
      entityId: id,
      beforeState: { status: existing.status, webhookUrl: existing.webhookUrl },
      afterState: { status: updated.status, webhookUrl: updated.webhookUrl },
      correlationId
    });

    return updated;
  }

  async sendTestWebhook(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const ext = await this.prisma.installedExtension.findUnique({ where: { id } });
    if (!ext) {
      throw new NotFoundException({ code: 'EXTENSION_NOT_FOUND', message: 'Extension introuvable.' });
    }
    if (!ext.webhookUrl) {
      throw new ConflictException({
        code: 'EXTENSION_NO_WEBHOOK',
        message: 'Cette extension ne dispose d’aucune URL de webhook configurée.'
      });
    }

    const delivery = await this.deliverSingleWebhook({
      extension: ext,
      outboxEventId: `ping-${randomUUID()}`,
      eventType: 'extension.ping',
      payload: {
        message: 'Test de connectivité webhook signé Tchoply',
        extensionSlug: ext.slug,
        triggeredBy: actor.email
      },
      correlationId
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'extensions.webhook_tested',
      entityType: 'installed_extension',
      entityId: id,
      afterState: { status: delivery.status, httpStatus: delivery.httpStatus },
      correlationId
    });

    return delivery;
  }

  /**
   * Diffusion asynchrone depuis le worker BullMQ (`DomainEventsProcessor`) vers toutes les
   * extensions actives abonnées à `eventType` (ou `*`). Silencieux si M19_EXTENSIONS désactivé.
   */
  async dispatchEventToExtensions(params: {
    outboxEventId: string;
    eventType: string;
    payload: Record<string, unknown>;
    correlationId: string;
  }): Promise<{ dispatched: number; succeeded: number; failed: number }> {
    if (!(await this.isModuleEnabled())) {
      return { dispatched: 0, succeeded: 0, failed: 0 };
    }

    const activeExtensions = await this.prisma.installedExtension.findMany({
      where: { status: 'active', webhookUrl: { not: null } }
    });

    const matching = activeExtensions.filter((ext) => {
      const events = Array.isArray(ext.subscribedEvents)
        ? (ext.subscribedEvents as string[])
        : [];
      return events.includes('*') || events.includes(params.eventType);
    });

    let succeeded = 0;
    let failed = 0;

    for (const ext of matching) {
      const delivery = await this.deliverSingleWebhook({
        extension: ext,
        outboxEventId: params.outboxEventId,
        eventType: params.eventType,
        payload: params.payload,
        correlationId: params.correlationId
      });
      if (delivery.status === 'delivered') succeeded += 1;
      else failed += 1;
    }

    return { dispatched: matching.length, succeeded, failed };
  }

  private async deliverSingleWebhook(params: {
    extension: {
      id: string;
      slug: string;
      webhookUrl: string | null;
      webhookSecretRef: string | null;
    };
    outboxEventId: string;
    eventType: string;
    payload: Record<string, unknown>;
    correlationId: string;
  }) {
    const urlStr = params.extension.webhookUrl!;
    const deliveryId = randomUUID();
    const timestamp = new Date().toISOString();

    const bodyObject = {
      deliveryId,
      eventType: params.eventType,
      outboxEventId: params.outboxEventId,
      timestamp,
      correlationId: params.correlationId,
      data: params.payload
    };
    const rawBody = JSON.stringify(bodyObject);

    let status: 'delivered' | 'failed' = 'failed';
    let httpStatus: number | null = null;
    let responseSnippet: string | null = null;

    try {
      const safeUrl = assertSafeOutboundUrl(urlStr, { fieldName: 'webhookUrl' });
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'Tchoply-Extensions/2.0',
        'X-Tchoply-Event': params.eventType,
        'X-Tchoply-Delivery-Id': deliveryId,
        'X-Tchoply-Timestamp': timestamp
      };

      const secret = params.extension.webhookSecretRef
        ? process.env[params.extension.webhookSecretRef]
        : undefined;
      if (secret) {
        headers['X-Tchoply-Signature-256'] = signExtensionWebhookPayload(rawBody, secret);
      }

      const res = await this.webhookFetch(safeUrl.toString(), {
        method: 'POST',
        headers,
        body: rawBody,
        signal: AbortSignal.timeout(10000)
      });

      httpStatus = res.status;
      const text = await res.text();
      responseSnippet = text.slice(0, 380);
      status = res.ok ? 'delivered' : 'failed';
    } catch (err) {
      status = 'failed';
      responseSnippet = err instanceof Error ? err.message.slice(0, 380) : 'WEBHOOK_DELIVERY_ERROR';
    }

    return this.prisma.extensionWebhookDelivery.create({
      data: {
        extensionId: params.extension.id,
        outboxEventId: params.outboxEventId,
        eventType: params.eventType,
        targetUrl: urlStr,
        httpStatus,
        status,
        attemptCount: 1,
        responseSnippet
      }
    });
  }
}
