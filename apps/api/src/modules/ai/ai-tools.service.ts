import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { redactSecrets } from '@tchoply/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { CatalogService } from '../catalog/catalog.service';
import { ConversationsService } from '../conversations/conversations.service';
import { OrdersService } from '../orders/orders.service';
import { SettingsService } from '../settings/settings.service';
import { StockLedgerService } from '../stocks/stock-ledger.service';

/**
 * Liste blanche stricte des 7 outils serveur V1 Core + 1 outil optionnel conditionné
 * (PRD §5.7, Workflows §6.2, US-09.02, QA-IA-01, QA-IA-02).
 */
export const V1_CORE_AI_TOOLS = [
  'search_products',
  'check_stock',
  'calculate_delivery_fee',
  'prepare_order_draft',
  'propose_contact_qualification',
  'suggest_follow_up',
  'escalate_to_human'
] as const;

export const OPTIONAL_GATED_AI_TOOLS = ['confirm_order_from_customer_approval'] as const;

export const ALL_REGISTERED_AI_TOOLS: ReadonlySet<string> = new Set([
  ...V1_CORE_AI_TOOLS,
  ...OPTIONAL_GATED_AI_TOOLS
]);

/**
 * Champs strictement interdits dans les arguments d'outils IA afin d'empêcher
 * toute tentative d'injection ou de forçage de prix/remise/stock/coût (QA-WF-13, QA-IA-01).
 */
const FORBIDDEN_AI_ARG_KEYS = new Set([
  'unitPriceMinor',
  'unit_price_minor',
  'price',
  'priceMinor',
  'totalMinor',
  'total_minor',
  'subtotalMinor',
  'discountMinor',
  'discount_minor',
  'unitCostMinor',
  'costMinor',
  'requestBackorderOverride',
  'allowNegativePhysical',
  'deltaPhysical',
  'deltaReserved'
]);

const AI_SYSTEM_USER_ID = '00000000-0000-4000-8000-000000000001';

export interface ExecuteAiToolContext {
  interactionId: string;
  conversationId: string;
  contactId: string;
  assignedToId: string | null;
  profileAllowedTools?: string[];
  correlationId: string;
}

export interface ExecuteAiToolResult {
  status: 'succeeded' | 'rejected' | 'failed';
  toolName: string;
  resultSummary?: Record<string, unknown>;
  errorCode?: string;
  message?: string;
}

function findForbiddenArgKey(input: unknown, depth = 0): string | null {
  if (depth > 6 || input === null || input === undefined || typeof input !== 'object') {
    return null;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      const found = findForbiddenArgKey(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_AI_ARG_KEYS.has(k)) return k;
    const nested = findForbiddenArgKey(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

/**
 * Registre d'exécution des outils serveur appelables par la passerelle IA (M09).
 * Garantit que le backend reste l'unique autorité sur prix, stocks, commandes et permissions.
 */
@Injectable()
export class AiToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly stockLedger: StockLedgerService,
    private readonly orders: OrdersService,
    private readonly settings: SettingsService,
    private readonly conversations: ConversationsService
  ) {}

  private buildAiActor(permissions: string[]): AuthenticatedActor {
    return {
      userId: AI_SYSTEM_USER_ID,
      email: 'ai-gateway@tchoply.internal',
      fullName: 'Assistant IA Tchoply',
      sessionId: 'ai-gateway-session',
      roleCodes: ['ai_gateway'],
      permissions
    };
  }

  private async logToolCall(params: {
    interactionId: string;
    toolName: string;
    args: Record<string, unknown>;
    status: 'succeeded' | 'rejected' | 'failed';
    resultSummary?: Record<string, unknown>;
    errorCode?: string;
  }): Promise<void> {
    await this.prisma.aiToolCall.create({
      data: {
        interactionId: params.interactionId,
        toolName: params.toolName.slice(0, 80),
        sanitizedArgs: redactSecrets(params.args) as Prisma.InputJsonValue,
        status: params.status,
        resultSummary: params.resultSummary
          ? (redactSecrets(params.resultSummary) as Prisma.InputJsonValue)
          : undefined,
        errorCode: params.errorCode ?? null
      }
    });
  }

  async executeTool(
    toolName: string,
    rawArgs: Record<string, unknown>,
    ctx: ExecuteAiToolContext
  ): Promise<ExecuteAiToolResult> {
    // 1. Contrôle liste blanche serveur stricte (QA-IA-01)
    if (!ALL_REGISTERED_AI_TOOLS.has(toolName)) {
      await this.logToolCall({
        interactionId: ctx.interactionId,
        toolName,
        args: rawArgs,
        status: 'rejected',
        errorCode: 'AI_TOOL_NOT_ALLOWED'
      });
      return {
        status: 'rejected',
        toolName,
        errorCode: 'AI_TOOL_NOT_ALLOWED',
        message: `L’outil "${toolName}" n’est pas autorisé sur le serveur.`
      };
    }

    // 2. Contrôle intersection avec les outils activés du profil de consignes
    if (
      ctx.profileAllowedTools &&
      ctx.profileAllowedTools.length > 0 &&
      !ctx.profileAllowedTools.includes(toolName)
    ) {
      await this.logToolCall({
        interactionId: ctx.interactionId,
        toolName,
        args: rawArgs,
        status: 'rejected',
        errorCode: 'AI_TOOL_DISABLED_IN_PROFILE'
      });
      return {
        status: 'rejected',
        toolName,
        errorCode: 'AI_TOOL_DISABLED_IN_PROFILE',
        message: `L’outil "${toolName}" n’est pas activé dans le profil de consignes actif.`
      };
    }

    // 3. Rejet immédiat de toute tentative de forçage de prix, remise, coût ou stock (QA-WF-13)
    const forbiddenKey = findForbiddenArgKey(rawArgs);
    if (forbiddenKey) {
      await this.logToolCall({
        interactionId: ctx.interactionId,
        toolName,
        args: rawArgs,
        status: 'rejected',
        errorCode: 'AI_TOOL_FORBIDDEN_ARGUMENT'
      });
      return {
        status: 'rejected',
        toolName,
        errorCode: 'AI_TOOL_FORBIDDEN_ARGUMENT',
        message: `Argument interdit détecté (${forbiddenKey}) : les tarifs, remises et stocks relèvent exclusivement du backend.`
      };
    }

    try {
      let resultSummary: Record<string, unknown>;

      switch (toolName) {
        case 'search_products': {
          const search = typeof rawArgs.search === 'string' ? rawArgs.search : undefined;
          const categoryId = typeof rawArgs.categoryId === 'string' ? rawArgs.categoryId : undefined;
          // L'acteur IA ne détient JAMAIS catalog:view_cost:all : prix de coût toujours masqués
          const data = await this.catalog.listProducts(
            { search, categoryId, status: 'active', page: 1, pageSize: 10 },
            this.buildAiActor(['catalog:view:all'])
          );
          resultSummary = {
            total: data.total,
            products: data.items.map((p) => ({
              id: p.id,
              name: p.name,
              reference: p.reference,
              variants: p.variants
                .filter((v) => v.status === 'active')
                .map((v) => ({
                  id: v.id,
                  sku: v.sku,
                  label: v.label,
                  unitCode: v.unitCode,
                  effectivePrice: v.effectivePrice,
                  availableQty: v.indicativeStock.availableQty
                }))
            }))
          };
          break;
        }

        case 'check_stock': {
          const variantId = typeof rawArgs.variantId === 'string' ? rawArgs.variantId : undefined;
          const locationId = typeof rawArgs.locationId === 'string' ? rawArgs.locationId : undefined;
          const balances = await this.stockLedger.listBalances({ variantId, locationId });
          resultSummary = {
            items: balances.map((b) => ({
              variantId: b.variantId,
              sku: b.sku,
              locationCode: b.locationCode,
              availableQty: b.availableQty,
              isBelowThreshold: b.isBelowThreshold
            }))
          };
          break;
        }

        case 'calculate_delivery_fee': {
          const zoneId = typeof rawArgs.deliveryZoneId === 'string' ? rawArgs.deliveryZoneId : undefined;
          const zoneCode = typeof rawArgs.zoneCode === 'string' ? rawArgs.zoneCode.trim().toUpperCase() : undefined;
          const zone = zoneId
            ? await this.prisma.deliveryZone.findUnique({ where: { id: zoneId } })
            : zoneCode
              ? await this.prisma.deliveryZone.findUnique({ where: { code: zoneCode } })
              : null;

          if (!zone || zone.status !== 'active') {
            await this.logToolCall({
              interactionId: ctx.interactionId,
              toolName,
              args: rawArgs,
              status: 'rejected',
              errorCode: 'DELIVERY_ZONE_NOT_FOUND'
            });
            return {
              status: 'rejected',
              toolName,
              errorCode: 'DELIVERY_ZONE_NOT_FOUND',
              message: 'Zone de livraison introuvable ou inactive.'
            };
          }

          resultSummary = {
            deliveryZoneId: zone.id,
            code: zone.code,
            name: zone.name,
            defaultFeeMinor: zone.defaultFeeMinor,
            currencyCode: zone.currencyCode
          };
          break;
        }

        case 'prepare_order_draft': {
          const rawLines = Array.isArray(rawArgs.lines) ? rawArgs.lines : [];
          const sanitizedLines = rawLines
            .filter((l): l is Record<string, unknown> => typeof l === 'object' && l !== null)
            .map((l) => ({
              variantId: String(l.variantId ?? ''),
              quantity: Number(l.quantity ?? 0),
              locationId: typeof l.locationId === 'string' ? l.locationId : undefined
            }))
            .filter((l) => l.variantId.length > 0 && l.quantity > 0);

          if (sanitizedLines.length === 0) {
            await this.logToolCall({
              interactionId: ctx.interactionId,
              toolName,
              args: rawArgs,
              status: 'rejected',
              errorCode: 'ORDER_LINES_REQUIRED'
            });
            return {
              status: 'rejected',
              toolName,
              errorCode: 'ORDER_LINES_REQUIRED',
              message: 'Au moins une ligne valide (variantId, quantity) est requise.'
            };
          }

          const draft = await this.orders.createDraft(
            {
              contactId: ctx.contactId,
              conversationId: ctx.conversationId,
              deliveryZoneId:
                typeof rawArgs.deliveryZoneId === 'string' ? rawArgs.deliveryZoneId : undefined,
              deliveryAddress:
                typeof rawArgs.deliveryAddress === 'string' ? rawArgs.deliveryAddress : undefined,
              deliveryNotes:
                typeof rawArgs.deliveryNotes === 'string' ? rawArgs.deliveryNotes : undefined,
              lines: sanitizedLines
            },
            this.buildAiActor(['orders:create:all']),
            ctx.correlationId
          );

          resultSummary = {
            orderId: draft.id,
            status: draft.status,
            summaryRevision: draft.summaryRevision,
            subtotalMinor: draft.subtotalMinor,
            deliveryFeeMinor: draft.deliveryFeeMinor,
            totalMinor: draft.totalMinor,
            currencyCode: draft.currencyCode
          };
          break;
        }

        case 'propose_contact_qualification': {
          const summary =
            typeof rawArgs.summary === 'string' ? rawArgs.summary.trim() : 'Qualification IA';
          const tag = typeof rawArgs.tag === 'string' ? rawArgs.tag.trim().slice(0, 64) : null;

          const note = await this.prisma.contactNote.create({
            data: {
              contactId: ctx.contactId,
              authorId: ctx.assignedToId ?? AI_SYSTEM_USER_ID,
              content: `[Qualification IA] ${summary}`,
              isInternal: true
            }
          });

          if (tag) {
            await this.prisma.contactTag.upsert({
              where: { contactId_tag: { contactId: ctx.contactId, tag } },
              create: { contactId: ctx.contactId, tag, actorId: null },
              update: {}
            });
          }

          resultSummary = { noteId: note.id, tagApplied: tag };
          break;
        }

        case 'suggest_follow_up': {
          const dueInHours =
            typeof rawArgs.dueInHours === 'number' && rawArgs.dueInHours > 0
              ? Math.min(rawArgs.dueInHours, 720)
              : 24;
          const dueAt = new Date(Date.now() + dueInHours * 3600 * 1000);
          const notes =
            typeof rawArgs.notes === 'string'
              ? rawArgs.notes.trim().slice(0, 500)
              : 'Relance suggérée par l’assistant IA';

          const followUp = await this.prisma.followUp.create({
            data: {
              contactId: ctx.contactId,
              assignedToId: ctx.assignedToId ?? AI_SYSTEM_USER_ID,
              dueAt,
              status: 'pending',
              channel: 'whatsapp',
              notes
            }
          });
          resultSummary = { followUpId: followUp.id, dueAt: dueAt.toISOString() };
          break;
        }

        case 'escalate_to_human': {
          const reason =
            typeof rawArgs.reason === 'string' && rawArgs.reason.trim().length > 0
              ? rawArgs.reason.trim().slice(0, 300)
              : 'Escalade demandée par l’assistant IA';
          const updated = await this.conversations.escalateToHuman(
            ctx.conversationId,
            reason,
            ctx.correlationId
          );
          resultSummary = {
            conversationId: updated.id,
            controlMode: updated.controlMode,
            controlVersion: updated.controlVersion,
            priority: updated.priority
          };
          break;
        }

        case 'confirm_order_from_customer_approval': {
          // Garde-fou strict (PRD §5.7, US-09.02, QA-IA-02) : désactivé par défaut par instance_setting
          const autonomousAllowed = await this.settings.getSettingValue<boolean>(
            'ai.allow_customer_autonomous_confirmation',
            false
          );
          if (!autonomousAllowed) {
            await this.logToolCall({
              interactionId: ctx.interactionId,
              toolName,
              args: rawArgs,
              status: 'rejected',
              errorCode: 'AI_AUTONOMOUS_CONFIRMATION_DISABLED'
            });
            return {
              status: 'rejected',
              toolName,
              errorCode: 'AI_AUTONOMOUS_CONFIRMATION_DISABLED',
              message:
                'La confirmation autonome par l’IA est désactivée sur cette instance. Un opérateur humain doit confirmer la commande.'
            };
          }

          const orderId = typeof rawArgs.orderId === 'string' ? rawArgs.orderId : '';
          const expectedSummaryRevision = Number(rawArgs.expectedSummaryRevision ?? 0);
          const idempotencyKey =
            typeof rawArgs.idempotencyKey === 'string' && rawArgs.idempotencyKey.length >= 6
              ? rawArgs.idempotencyKey
              : `ai-confirm:${ctx.interactionId}:${orderId}`;

          if (!orderId || !Number.isInteger(expectedSummaryRevision) || expectedSummaryRevision < 1) {
            await this.logToolCall({
              interactionId: ctx.interactionId,
              toolName,
              args: rawArgs,
              status: 'rejected',
              errorCode: 'AI_CONFIRMATION_PARAMS_INVALID'
            });
            return {
              status: 'rejected',
              toolName,
              errorCode: 'AI_CONFIRMATION_PARAMS_INVALID',
              message: 'orderId et expectedSummaryRevision valide sont obligatoires.'
            };
          }

          // L'IA passe exactement par OrdersService.confirmOrder avec requestBackorderOverride: false
          const confirmed = await this.orders.confirmOrder(
            orderId,
            {
              expectedSummaryRevision,
              idempotencyKey,
              requestBackorderOverride: false
            },
            this.buildAiActor(['orders:confirm:all']),
            ctx.correlationId
          );

          resultSummary = {
            orderId: confirmed.order.id,
            orderNumber: confirmed.order.orderNumber,
            status: confirmed.order.status,
            replayed: confirmed.replayed
          };
          break;
        }

        default: {
          throw new Error(`UNHANDLED_TOOL:${toolName}`);
        }
      }

      await this.logToolCall({
        interactionId: ctx.interactionId,
        toolName,
        args: rawArgs,
        status: 'succeeded',
        resultSummary
      });

      return { status: 'succeeded', toolName, resultSummary };
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'response' in error
          ? String(
              ((error as { response?: { code?: string } }).response?.code) ?? 'AI_TOOL_EXECUTION_ERROR'
            )
          : 'AI_TOOL_EXECUTION_ERROR';

      await this.logToolCall({
        interactionId: ctx.interactionId,
        toolName,
        args: rawArgs,
        status: 'failed',
        errorCode: code
      });

      return {
        status: 'failed',
        toolName,
        errorCode: code,
        message: error instanceof Error ? error.message : 'Erreur d’exécution de l’outil.'
      };
    }
  }
}
