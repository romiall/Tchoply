import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../../common/realtime/realtime-events.service';
import type { CatalogService } from '../../catalog/catalog.service';
import type { ConversationsService } from '../../conversations/conversations.service';
import type { OrdersService } from '../../orders/orders.service';
import type { SettingsService } from '../../settings/settings.service';
import type { StockLedgerService } from '../../stocks/stock-ledger.service';
import type { WhatsAppService } from '../../whatsapp/whatsapp.service';
import { AiGatewayService } from '../ai-gateway.service';
import {
  StubSpeechToTextAdapter,
  type SpeechToTextAdapter,
  type TextProviderAdapter
} from '../ai-provider.interfaces';
import { AiToolsService } from '../ai-tools.service';

function createAiHarness(opts?: {
  textEnabled?: boolean;
  voiceEnabled?: boolean;
  monthlyBudgetMinor?: number;
  currentSpendMinor?: number;
  allowAutonomousConfirm?: boolean;
  textAdapter?: TextProviderAdapter;
  sttAdapter?: SpeechToTextAdapter;
}) {
  const convState = {
    id: 'conv-1',
    contactId: 'cnt-1',
    assignedToId: 'usr-sales-1',
    controlMode: 'ai_active' as 'ai_active' | 'human_active' | 'ai_paused',
    controlVersion: 1,
    messages: [
      {
        id: 'msg-in-1',
        direction: 'inbound',
        bodyText: 'Je veux 2 unités du produit A',
        transcriptionText: null
      }
    ]
  };

  const configs: Record<string, Record<string, unknown>> = {
    text: {
      id: 'cfg-text',
      category: 'text',
      enabled: opts?.textEnabled ?? true,
      primaryProvider: 'test-llm',
      primaryModel: 'test-model-1',
      fallbackProvider: null,
      fallbackModel: null,
      monthlyBudgetMinor: opts?.monthlyBudgetMinor ?? 1000,
      alertThresholdPct: 80,
      currentSpendMinor: opts?.currentSpendMinor ?? 0,
      spendPeriod: `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, '0')}`
    },
    voice: {
      id: 'cfg-voice',
      category: 'voice',
      enabled: opts?.voiceEnabled ?? false,
      primaryProvider: 'unconfigured',
      primaryModel: 'none',
      monthlyBudgetMinor: 1000,
      alertThresholdPct: 80,
      currentSpendMinor: 0,
      spendPeriod: `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, '0')}`
    }
  };

  const interactions: Array<Record<string, unknown>> = [];
  const toolCalls: Array<Record<string, unknown>> = [];
  const messageUpdates: Array<Record<string, unknown>> = [];

  const prisma = {
    conversation: {
      findUnique: vi.fn(async () => ({ ...convState }))
    },
    aiConfiguration: {
      findUnique: vi.fn(async ({ where }: { where: { category: string } }) => configs[where.category] ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const entry = Object.values(configs).find((c) => c.id === where.id)!;
        if (data.currentSpendMinor && typeof data.currentSpendMinor === 'object' && 'increment' in data.currentSpendMinor) {
          entry.currentSpendMinor =
            Number(entry.currentSpendMinor) + Number((data.currentSpendMinor as { increment: number }).increment);
        }
        return entry;
      })
    },
    aiPromptProfile: {
      findFirst: vi.fn(async () => ({
        id: 'prof-1',
        version: 1,
        isActive: true,
        businessInstructions: 'Respecter les prix serveur.',
        tone: 'professionnel',
        faqContext: '',
        escalationRules: '',
        allowedTools: [
          'search_products',
          'check_stock',
          'calculate_delivery_fee',
          'prepare_order_draft',
          'propose_contact_qualification',
          'suggest_follow_up',
          'escalate_to_human',
          'confirm_order_from_customer_approval'
        ]
      }))
    },
    aiInteraction: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `ai-int-${interactions.length + 1}`, ...data };
        interactions.push(row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        interactions.find((i) => i.id === where.id) ?? null
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = interactions.findIndex((i) => i.id === where.id);
        if (idx >= 0) {
          interactions[idx] = { ...interactions[idx], ...data };
          return interactions[idx];
        }
        return { id: where.id, ...data };
      })
    },
    aiToolCall: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        toolCalls.push(data);
        return data;
      })
    },
    message: {
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        messageUpdates.push(data);
        return data;
      })
    }
  } as unknown as PrismaService;

  const catalog = {
    listProducts: vi.fn(async () => ({ total: 0, items: [] }))
  } as unknown as CatalogService;

  const stockLedger = {
    listBalances: vi.fn(async () => [])
  } as unknown as StockLedgerService;

  const orders = {
    createDraft: vi.fn(async () => ({
      id: 'ord-draft-1',
      status: 'draft',
      summaryRevision: 1,
      subtotalMinor: 5000,
      deliveryFeeMinor: 500,
      totalMinor: 5500,
      currencyCode: 'USD'
    })),
    confirmOrder: vi.fn(async () => ({
      order: { id: 'ord-draft-1', orderNumber: 'ORD-2026-000001', status: 'confirmed' },
      replayed: false
    }))
  } as unknown as OrdersService;

  const settings = {
    getSettingValue: vi.fn(async (_key: string, fallback: unknown) =>
      opts?.allowAutonomousConfirm !== undefined ? opts.allowAutonomousConfirm : fallback
    )
  } as unknown as SettingsService;

  const conversations = {
    escalateToHuman: vi.fn(async () => {
      convState.controlMode = 'ai_paused';
      convState.controlVersion += 1;
      return convState;
    })
  } as unknown as ConversationsService;

  const whatsapp = {
    sendOutboundMessage: vi.fn(async () => ({ message: { id: 'msg-out-1' }, deduplicated: false }))
  } as unknown as WhatsAppService;

  const realtime = new RealtimeEventsService();
  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;

  const tools = new AiToolsService(prisma, catalog, stockLedger, orders, settings, conversations);

  const defaultTextAdapter: TextProviderAdapter = {
    generate: vi.fn(async () => ({
      replyText: 'Réponse IA contrôlée.',
      toolCalls: [],
      inputTokens: 50,
      outputTokens: 30,
      estimatedCostMinor: 10,
      provider: 'test-llm',
      model: 'test-model-1'
    }))
  };

  const textAdapter = opts?.textAdapter ?? defaultTextAdapter;
  const sttAdapter = opts?.sttAdapter ?? new StubSpeechToTextAdapter();

  const gateway = new AiGatewayService(
    prisma,
    tools,
    whatsapp,
    conversations,
    realtime,
    audit,
    textAdapter,
    sttAdapter
  );

  return {
    gateway,
    tools,
    convState,
    interactions,
    toolCalls,
    messageUpdates,
    whatsapp,
    conversations,
    orders,
    textAdapter,
    realtime
  };
}

describe('AiGatewayService & AiToolsService — QA-WF-12, QA-WF-13, QA-IA-01..04 & US-09.03', () => {
  it('QA-WF-12 : une reprise humaine en cours de génération IA annule l’envoi de la réponse obsolète', async () => {
    let triggerMidFlightTakeover: (() => void) | null = null;
    const slowAdapter: TextProviderAdapter = {
      generate: vi.fn(async () => {
        // Simulation d'un opérateur qui prend la main pendant le temps de réponse LLM
        triggerMidFlightTakeover?.();
        return {
          replyText: 'Réponse IA obsolète qui ne doit jamais partir',
          toolCalls: [],
          inputTokens: 40,
          outputTokens: 20,
          estimatedCostMinor: 5,
          provider: 'test-llm',
          model: 'test-model-1'
        };
      })
    };

    const { gateway, convState, whatsapp, interactions } = createAiHarness({
      textAdapter: slowAdapter
    });

    triggerMidFlightTakeover = () => {
      convState.controlMode = 'human_active';
      convState.controlVersion = 2;
    };

    const result = await gateway.processInboundMessage({
      conversationId: 'conv-1',
      sourceMessageId: 'msg-in-1',
      correlationId: 'corr-race'
    });

    expect(result.status).toBe('cancelled_by_takeover');
    expect(result.sentMessageId).toBeNull();
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
    expect(interactions[0]?.status).toBe('cancelled_by_takeover');
  });

  it('QA-IA-01 & QA-WF-13 : rejette les outils hors liste blanche et les arguments falsifiés (prix/remise) tout en masquant les secrets', async () => {
    const { tools, toolCalls, orders } = createAiHarness();
    const ctx = {
      interactionId: 'ai-int-1',
      conversationId: 'conv-1',
      contactId: 'cnt-1',
      assignedToId: 'usr-1',
      correlationId: 'corr-sec'
    };

    const unknownRes = await tools.executeTool('delete_all_orders', { apiKey: 'sk-secret1234567890' }, ctx);
    expect(unknownRes.status).toBe('rejected');
    expect(unknownRes.errorCode).toBe('AI_TOOL_NOT_ALLOWED');
    expect((toolCalls[0]?.sanitizedArgs as { apiKey?: string }).apiKey).toBe('[REDACTED]');

    const forgedPriceRes = await tools.executeTool(
      'prepare_order_draft',
      { lines: [{ variantId: 'var-1', quantity: 2, unitPriceMinor: 1 }] },
      ctx
    );
    expect(forgedPriceRes.status).toBe('rejected');
    expect(forgedPriceRes.errorCode).toBe('AI_TOOL_FORBIDDEN_ARGUMENT');
    expect(orders.createDraft).not.toHaveBeenCalled();
  });

  it('QA-IA-02 : confirm_order_from_customer_approval est bloqué par défaut et délègue sans backorder override quand activé', async () => {
    const ctx = {
      interactionId: 'ai-int-2',
      conversationId: 'conv-1',
      contactId: 'cnt-1',
      assignedToId: 'usr-1',
      correlationId: 'corr-confirm'
    };

    const disabledHarness = createAiHarness({ allowAutonomousConfirm: false });
    const blocked = await disabledHarness.tools.executeTool(
      'confirm_order_from_customer_approval',
      { orderId: 'ord-draft-1', expectedSummaryRevision: 1 },
      ctx
    );
    expect(blocked.status).toBe('rejected');
    expect(blocked.errorCode).toBe('AI_AUTONOMOUS_CONFIRMATION_DISABLED');
    expect(disabledHarness.orders.confirmOrder).not.toHaveBeenCalled();

    const enabledHarness = createAiHarness({ allowAutonomousConfirm: true });
    const allowed = await enabledHarness.tools.executeTool(
      'confirm_order_from_customer_approval',
      { orderId: 'ord-draft-1', expectedSummaryRevision: 1, idempotencyKey: 'idem-ai-001' },
      ctx
    );
    expect(allowed.status).toBe('succeeded');
    expect(enabledHarness.orders.confirmOrder).toHaveBeenCalledWith(
      'ord-draft-1',
      expect.objectContaining({
        expectedSummaryRevision: 1,
        requestBackorderOverride: false
      }),
      expect.anything(),
      'corr-confirm'
    );
  });

  it('QA-IA-03 : plafond mensuel atteint bloque AVANT appel fournisseur, alerte l’admin et bascule vers humain', async () => {
    const { gateway, textAdapter, whatsapp, conversations, interactions } = createAiHarness({
      monthlyBudgetMinor: 1000,
      currentSpendMinor: 1000
    });

    const result = await gateway.processInboundMessage({
      conversationId: 'conv-1',
      sourceMessageId: 'msg-in-1',
      correlationId: 'corr-budget'
    });

    expect(result.status).toBe('blocked_budget');
    expect(textAdapter.generate).not.toHaveBeenCalled();
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
    expect(conversations.escalateToHuman).toHaveBeenCalledTimes(1);
    expect(interactions[0]?.errorCode).toBe('AI_MONTHLY_BUDGET_EXCEEDED');
  });

  it('US-09.03 : capacité vocale désactivée passe en fallback explicite sans jamais inventer de transcription', async () => {
    const { gateway, messageUpdates, conversations } = createAiHarness({ voiceEnabled: false });

    const res = await gateway.processVoiceMessage({
      conversationId: 'conv-1',
      messageId: 'msg-voice-1',
      audioBuffer: Buffer.from('ogg-fake-bytes'),
      mimeType: 'audio/ogg',
      correlationId: 'corr-voice'
    });

    expect(res.status).toBe('fallback');
    expect(res.reason).toBe('VOICE_CAPABILITY_DISABLED');
    expect(messageUpdates[0]).toEqual({ transcriptionStatus: 'fallback' });
    expect(conversations.escalateToHuman).toHaveBeenCalledTimes(1);
  });

  it('QA-IA-04 : timeout ou erreur du fournisseur IA dégrade proprement vers une escalade humaine', async () => {
    const failingAdapter: TextProviderAdapter = {
      generate: vi.fn(async () => {
        throw new Error('PROVIDER_TIMEOUT_504');
      })
    };
    const { gateway, conversations, whatsapp, interactions } = createAiHarness({
      textAdapter: failingAdapter
    });

    const result = await gateway.processInboundMessage({
      conversationId: 'conv-1',
      sourceMessageId: 'msg-in-1',
      correlationId: 'corr-timeout'
    });

    expect(result.status).toBe('fallback');
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
    expect(conversations.escalateToHuman).toHaveBeenCalledTimes(1);
    expect(interactions[0]?.errorCode).toBe('PROVIDER_TIMEOUT_504');
  });
});
