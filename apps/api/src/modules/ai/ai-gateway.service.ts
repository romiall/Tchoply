import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { ConversationsService } from '../conversations/conversations.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import {
  AI_MEDIA_ADAPTER_TOKEN,
  AI_STT_ADAPTER_TOKEN,
  AI_TEXT_ADAPTER_TOKEN,
  MediaAnalysisAdapter,
  SpeechToTextAdapter,
  TextProviderAdapter,
  type AiTextGenerationResult
} from './ai-provider.interfaces';
import { ALL_REGISTERED_AI_TOOLS, AiToolsService, V1_CORE_AI_TOOLS } from './ai-tools.service';
import type { CreateAiPromptProfileDto, UpsertAiConfigurationDto } from './ai.dto';

const RAW_SECRET_PATTERN = /(sk-[A-Za-z0-9_-]{10,}|Bearer\s+|EAA[A-Za-z0-9]{12,}|AIza[0-9A-Za-z_-]{20,})/i;

function getCurrentSpendPeriod(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Passerelle IA contrôlée (M09 — ADR-0007, Workflows §6, QA-WF-12/13, QA-IA-01..04).
 * Gère les capacités dissociées (texte, vocal, média, outils), les plafonds mensuels,
 * le re-contrôle control_version avant envoi et la dégradation gracieuse vers l'humain.
 */
@Injectable()
export class AiGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tools: AiToolsService,
    private readonly whatsapp: WhatsAppService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeEventsService,
    private readonly audit: AuditService,
    @Inject(AI_TEXT_ADAPTER_TOKEN) private readonly textAdapter: TextProviderAdapter,
    @Inject(AI_STT_ADAPTER_TOKEN) private readonly sttAdapter: SpeechToTextAdapter,
    @Optional() @Inject(AI_MEDIA_ADAPTER_TOKEN) private readonly mediaAdapter?: MediaAnalysisAdapter
  ) {}

  async listConfigurations() {
    return this.prisma.aiConfiguration.findMany({ orderBy: { category: 'asc' } });
  }

  async upsertConfiguration(
    dto: UpsertAiConfigurationDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (dto.secretRef && RAW_SECRET_PATTERN.test(dto.secretRef)) {
      throw new BadRequestException({
        code: 'AI_RAW_SECRET_FORBIDDEN',
        message: 'Aucune clé API brute ne doit être stockée en base : indiquez uniquement une référence de variable serveur.'
      });
    }

    const period = getCurrentSpendPeriod();
    const existing = await this.prisma.aiConfiguration.findUnique({
      where: { category: dto.category }
    });

    const config = await this.prisma.aiConfiguration.upsert({
      where: { category: dto.category },
      create: {
        category: dto.category,
        enabled: dto.enabled,
        primaryProvider: dto.primaryProvider.trim(),
        primaryModel: dto.primaryModel.trim(),
        fallbackProvider: dto.fallbackProvider?.trim() ?? null,
        fallbackModel: dto.fallbackModel?.trim() ?? null,
        secretRef: dto.secretRef?.trim() ?? null,
        monthlyBudgetMinor: dto.monthlyBudgetMinor,
        alertThresholdPct: dto.alertThresholdPct ?? 80,
        currentSpendMinor: 0,
        spendPeriod: period,
        updatedById: actor.userId
      },
      update: {
        enabled: dto.enabled,
        primaryProvider: dto.primaryProvider.trim(),
        primaryModel: dto.primaryModel.trim(),
        fallbackProvider: dto.fallbackProvider !== undefined ? (dto.fallbackProvider?.trim() ?? null) : undefined,
        fallbackModel: dto.fallbackModel !== undefined ? (dto.fallbackModel?.trim() ?? null) : undefined,
        secretRef: dto.secretRef !== undefined ? (dto.secretRef?.trim() ?? null) : undefined,
        monthlyBudgetMinor: dto.monthlyBudgetMinor,
        alertThresholdPct: dto.alertThresholdPct ?? existing?.alertThresholdPct ?? 80,
        updatedById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'ai.configuration_updated',
      entityType: 'ai_configuration',
      entityId: config.id,
      beforeState: existing
        ? { enabled: existing.enabled, primaryProvider: existing.primaryProvider, monthlyBudgetMinor: existing.monthlyBudgetMinor }
        : null,
      afterState: {
        category: config.category,
        enabled: config.enabled,
        primaryProvider: config.primaryProvider,
        primaryModel: config.primaryModel,
        monthlyBudgetMinor: config.monthlyBudgetMinor
      },
      correlationId
    });

    return config;
  }

  async listPromptProfiles() {
    return this.prisma.aiPromptProfile.findMany({ orderBy: { version: 'desc' }, take: 30 });
  }

  async createPromptProfile(
    dto: CreateAiPromptProfileDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const requestedTools = dto.allowedTools ?? [...V1_CORE_AI_TOOLS];
    const invalidTools = requestedTools.filter((t) => !ALL_REGISTERED_AI_TOOLS.has(t));
    if (invalidTools.length > 0) {
      throw new BadRequestException({
        code: 'AI_UNKNOWN_TOOLS_IN_PROFILE',
        message: `Outils inconnus dans le profil : ${invalidTools.join(', ')}.`
      });
    }

    const activate = dto.activateImmediately ?? true;

    return this.prisma.$transaction(async (tx) => {
      const latest = await tx.aiPromptProfile.findFirst({ orderBy: { version: 'desc' } });
      const nextVersion = (latest?.version ?? 0) + 1;

      if (activate) {
        await tx.aiPromptProfile.updateMany({
          where: { isActive: true },
          data: { isActive: false }
        });
      }

      const profile = await tx.aiPromptProfile.create({
        data: {
          version: nextVersion,
          isActive: activate,
          businessInstructions: dto.businessInstructions.trim(),
          tone: dto.tone?.trim() ?? 'professionnel, clair et concis',
          faqContext: dto.faqContext?.trim() ?? '',
          escalationRules: dto.escalationRules?.trim() ?? '',
          allowedTools: requestedTools as Prisma.InputJsonValue,
          authorId: actor.userId
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'ai.prompt_profile_created',
          entityType: 'ai_prompt_profile',
          entityId: profile.id,
          afterState: { version: profile.version, isActive: profile.isActive, allowedTools: requestedTools },
          correlationId
        },
        tx
      );

      return profile;
    });
  }

  async getUsageSummary() {
    const [configs, interactions] = await Promise.all([
      this.prisma.aiConfiguration.findMany({ orderBy: { category: 'asc' } }),
      this.prisma.aiInteraction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 500
      })
    ]);

    const totals = interactions.reduce(
      (acc, item) => {
        acc.totalCalls += 1;
        acc.totalInputTokens += item.inputTokens;
        acc.totalOutputTokens += item.outputTokens;
        acc.totalEstimatedCostMinor += item.estimatedCostMinor;
        acc.byStatus[item.status] = (acc.byStatus[item.status] ?? 0) + 1;
        return acc;
      },
      {
        totalCalls: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalEstimatedCostMinor: 0,
        byStatus: {} as Record<string, number>
      }
    );

    return {
      period: getCurrentSpendPeriod(),
      configurations: configs.map((c) => ({
        ...c,
        utilizationPct:
          c.monthlyBudgetMinor > 0
            ? Math.min(100, Math.round((c.currentSpendMinor / c.monthlyBudgetMinor) * 100))
            : 0,
        budgetReached: c.monthlyBudgetMinor > 0 && c.currentSpendMinor >= c.monthlyBudgetMinor
      })),
      totals
    };
  }

  async listInteractions(limit = 50) {
    return this.prisma.aiInteraction.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
      include: { toolCalls: { orderBy: { createdAt: 'asc' } } }
    });
  }

  /**
   * Traitement IA d'un message entrant sur une conversation (Workflows §6.1, QA-WF-12, QA-IA-03/04).
   */
  async processInboundMessage(params: {
    conversationId: string;
    sourceMessageId?: string;
    correlationId: string;
    now?: Date;
  }) {
    const now = params.now ?? new Date();
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: params.conversationId },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 12 }
      }
    });

    if (!conversation) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation introuvable.'
      });
    }

    if (conversation.controlMode !== 'ai_active') {
      return { status: 'skipped_human_control' as const, sentMessageId: null };
    }

    const textConfig = await this.prisma.aiConfiguration.findUnique({
      where: { category: 'text' }
    });
    if (!textConfig || !textConfig.enabled) {
      return { status: 'disabled' as const, sentMessageId: null };
    }

    // Réinitialisation mensuelle du compteur de dépenses si changement de période UTC
    const currentPeriod = getCurrentSpendPeriod(now);
    let currentSpendMinor = textConfig.currentSpendMinor;
    if (textConfig.spendPeriod !== currentPeriod) {
      await this.prisma.aiConfiguration.update({
        where: { id: textConfig.id },
        data: { spendPeriod: currentPeriod, currentSpendMinor: 0 }
      });
      currentSpendMinor = 0;
    }

    const controlVersionAtStart = conversation.controlVersion;

    // 1. Contrôle plafond mensuel AVANT tout appel fournisseur (QA-IA-03)
    if (textConfig.monthlyBudgetMinor > 0 && currentSpendMinor >= textConfig.monthlyBudgetMinor) {
      const blocked = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.sourceMessageId ?? null,
          category: 'text',
          controlVersionAtStart,
          provider: textConfig.primaryProvider,
          model: textConfig.primaryModel,
          status: 'fallback',
          errorCode: 'AI_MONTHLY_BUDGET_EXCEEDED',
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });

      await this.audit.record({
        actorType: 'system',
        action: 'ai.budget_exceeded',
        entityType: 'ai_configuration',
        entityId: textConfig.id,
        afterState: {
          category: 'text',
          currentSpendMinor,
          monthlyBudgetMinor: textConfig.monthlyBudgetMinor
        },
        correlationId: params.correlationId
      });

      this.realtime.publish({
        type: 'ai.budget_exceeded',
        requiredPermissions: ['ai:manage:all', 'ai:view_costs:all', 'admin:view:all'],
        payload: {
          category: 'text',
          currentSpendMinor,
          monthlyBudgetMinor: textConfig.monthlyBudgetMinor,
          conversationId: conversation.id
        }
      });

      await this.conversations.escalateToHuman(
        conversation.id,
        'Plafond mensuel IA atteint : reprise humaine requise.',
        params.correlationId
      );

      return {
        status: 'blocked_budget' as const,
        interactionId: blocked.id,
        sentMessageId: null
      };
    }

    const activeProfile = await this.prisma.aiPromptProfile.findFirst({
      where: { isActive: true },
      orderBy: { version: 'desc' }
    });

    const profileAllowedTools = Array.isArray(activeProfile?.allowedTools)
      ? (activeProfile.allowedTools as string[]).filter((t) => ALL_REGISTERED_AI_TOOLS.has(t))
      : [...V1_CORE_AI_TOOLS];

    const interaction = await this.prisma.aiInteraction.create({
      data: {
        conversationId: conversation.id,
        sourceMessageId: params.sourceMessageId ?? null,
        category: 'text',
        promptProfileId: activeProfile?.id ?? null,
        controlVersionAtStart,
        provider: textConfig.primaryProvider,
        model: textConfig.primaryModel,
        status: 'running',
        correlationId: params.correlationId
      }
    });

    const orderedMessages = [...conversation.messages].reverse();
    const latestCustomerMsg =
      orderedMessages.find((m) => m.id === params.sourceMessageId) ??
      [...orderedMessages].reverse().find((m) => m.direction === 'inbound');

    const userMessage =
      latestCustomerMsg?.transcriptionText ?? latestCustomerMsg?.bodyText ?? '';

    const systemPrompt = [
      activeProfile?.businessInstructions ??
        'Tu es l’assistant commercial Tchoply. Tu ne fixes jamais de prix ni de stocks sans outil serveur.',
      activeProfile?.tone ? `Ton : ${activeProfile.tone}` : '',
      activeProfile?.faqContext ? `FAQ : ${activeProfile.faqContext}` : '',
      activeProfile?.escalationRules ? `Règles d’escalade : ${activeProfile.escalationRules}` : ''
    ]
      .filter(Boolean)
      .join('\n\n');

    const history = orderedMessages
      .filter((m) => m.bodyText || m.transcriptionText)
      .map((m) => ({
        role: (m.direction === 'inbound' ? 'customer' : 'assistant') as 'customer' | 'assistant',
        content: m.transcriptionText ?? m.bodyText ?? ''
      }));

    const startMs = Date.now();
    let generation: AiTextGenerationResult;
    let usedProvider = textConfig.primaryProvider;
    let usedModel = textConfig.primaryModel;

    try {
      generation = await this.textAdapter.generate({
        provider: textConfig.primaryProvider,
        model: textConfig.primaryModel,
        secretRef: textConfig.secretRef,
        systemPrompt,
        userMessage,
        conversationHistory: history,
        allowedTools: profileAllowedTools,
        correlationId: params.correlationId
      });
    } catch (primaryError) {
      if (textConfig.fallbackProvider && textConfig.fallbackModel) {
        try {
          usedProvider = textConfig.fallbackProvider;
          usedModel = textConfig.fallbackModel;
          generation = await this.textAdapter.generate({
            provider: usedProvider,
            model: usedModel,
            secretRef: textConfig.secretRef,
            systemPrompt,
            userMessage,
            conversationHistory: history,
            allowedTools: profileAllowedTools,
            correlationId: params.correlationId
          });
        } catch (fallbackError) {
          return this.handleProviderFailure({
            interactionId: interaction.id,
            conversationId: conversation.id,
            durationMs: Date.now() - startMs,
            error: fallbackError,
            correlationId: params.correlationId
          });
        }
      } else {
        return this.handleProviderFailure({
          interactionId: interaction.id,
          conversationId: conversation.id,
          durationMs: Date.now() - startMs,
          error: primaryError,
          correlationId: params.correlationId
        });
      }
    }

    // 2. Exécution des outils serveur contrôlés (QA-IA-01 / QA-IA-02 / QA-WF-13)
    const toolResults = [];
    for (const tc of generation.toolCalls ?? []) {
      const res = await this.tools.executeTool(tc.toolName, tc.args ?? {}, {
        interactionId: interaction.id,
        conversationId: conversation.id,
        contactId: conversation.contactId,
        assignedToId: conversation.assignedToId,
        profileAllowedTools,
        correlationId: params.correlationId
      });
      toolResults.push(res);
    }

    const durationMs = Date.now() - startMs;

    // 3. Re-contrôle atomique de reprise humaine AVANT tout envoi (QA-WF-12)
    const [freshConv, freshInteraction] = await Promise.all([
      this.prisma.conversation.findUnique({ where: { id: conversation.id } }),
      this.prisma.aiInteraction.findUnique({ where: { id: interaction.id } })
    ]);

    if (
      !freshConv ||
      freshConv.controlMode !== 'ai_active' ||
      freshConv.controlVersion !== controlVersionAtStart ||
      freshInteraction?.status === 'cancelled_by_takeover'
    ) {
      await this.prisma.aiInteraction.update({
        where: { id: interaction.id },
        data: {
          status: 'cancelled_by_takeover',
          provider: usedProvider,
          model: usedModel,
          inputTokens: generation.inputTokens,
          outputTokens: generation.outputTokens,
          durationMs,
          estimatedCostMinor: generation.estimatedCostMinor,
          completedAt: new Date()
        }
      });
      await this.recordSpendAndThresholdAlert(textConfig.id, generation.estimatedCostMinor, params.correlationId);

      return {
        status: 'cancelled_by_takeover' as const,
        interactionId: interaction.id,
        sentMessageId: null,
        toolResults
      };
    }

    // 4. Envoi contrôlé via WhatsAppService (protégé aussi par expectedControlVersion)
    let sentMessageId: string | null = null;
    if (generation.replyText.trim().length > 0) {
      try {
        const sent = await this.whatsapp.sendOutboundMessage({
          conversationId: conversation.id,
          origin: 'ai',
          messageType: 'text',
          bodyText: generation.replyText.trim(),
          purpose: 'transactional',
          expectedControlVersion: controlVersionAtStart,
          idempotencyKey: `ai-reply:${interaction.id}`,
          correlationId: params.correlationId
        });
        sentMessageId = sent.message.id;
      } catch (sendError) {
        if (sendError instanceof ConflictException) {
          await this.prisma.aiInteraction.update({
            where: { id: interaction.id },
            data: {
              status: 'cancelled_by_takeover',
              provider: usedProvider,
              model: usedModel,
              inputTokens: generation.inputTokens,
              outputTokens: generation.outputTokens,
              durationMs,
              estimatedCostMinor: generation.estimatedCostMinor,
              completedAt: new Date()
            }
          });
          await this.recordSpendAndThresholdAlert(
            textConfig.id,
            generation.estimatedCostMinor,
            params.correlationId
          );
          return {
            status: 'cancelled_by_takeover' as const,
            interactionId: interaction.id,
            sentMessageId: null,
            toolResults
          };
        }
        throw sendError;
      }
    }

    await this.prisma.aiInteraction.update({
      where: { id: interaction.id },
      data: {
        status: 'completed',
        provider: usedProvider,
        model: usedModel,
        inputTokens: generation.inputTokens,
        outputTokens: generation.outputTokens,
        durationMs,
        estimatedCostMinor: generation.estimatedCostMinor,
        completedAt: new Date()
      }
    });

    await this.recordSpendAndThresholdAlert(
      textConfig.id,
      generation.estimatedCostMinor,
      params.correlationId
    );

    return {
      status: 'completed' as const,
      interactionId: interaction.id,
      sentMessageId,
      toolResults
    };
  }

  /**
   * Traitement vocal conditionné par activation et capacité du fournisseur (US-09.03, FR-IA-008/009).
   * En cas de désactivation, non-support ou échec : passe explicitement en fallback sans inventer de texte.
   */
  async processVoiceMessage(params: {
    conversationId: string;
    messageId: string;
    audioBuffer: Buffer;
    mimeType: string;
    correlationId: string;
  }) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: params.conversationId }
    });
    if (!conversation) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }

    const voiceConfig = await this.prisma.aiConfiguration.findUnique({
      where: { category: 'voice' }
    });

    const unavailableReason =
      !voiceConfig || !voiceConfig.enabled
        ? 'VOICE_CAPABILITY_DISABLED'
        : !this.sttAdapter.supportsProvider(voiceConfig.primaryProvider)
          ? 'VOICE_PROVIDER_UNSUPPORTED'
          : voiceConfig.monthlyBudgetMinor > 0 &&
              voiceConfig.currentSpendMinor >= voiceConfig.monthlyBudgetMinor
            ? 'VOICE_MONTHLY_BUDGET_EXCEEDED'
            : null;

    if (unavailableReason) {
      await this.prisma.message.update({
        where: { id: params.messageId },
        data: { transcriptionStatus: 'fallback' }
      });

      const interaction = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.messageId,
          category: 'voice',
          controlVersionAtStart: conversation.controlVersion,
          provider: voiceConfig?.primaryProvider ?? 'none',
          model: voiceConfig?.primaryModel ?? 'none',
          status: 'fallback',
          errorCode: unavailableReason,
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });

      await this.conversations.escalateToHuman(
        conversation.id,
        `Note vocale non transcrite (${unavailableReason}) : reprise humaine requise.`,
        params.correlationId
      );

      return { status: 'fallback' as const, reason: unavailableReason, interactionId: interaction.id };
    }

    const activeVoiceConfig = voiceConfig!;
    const startMs = Date.now();
    try {
      const result = await this.sttAdapter.transcribe({
        provider: activeVoiceConfig.primaryProvider,
        model: activeVoiceConfig.primaryModel,
        secretRef: activeVoiceConfig.secretRef,
        audioBuffer: params.audioBuffer,
        mimeType: params.mimeType,
        correlationId: params.correlationId
      });

      await this.prisma.message.update({
        where: { id: params.messageId },
        data: {
          transcriptionText: result.transcript,
          transcriptionStatus: 'completed'
        }
      });

      const interaction = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.messageId,
          category: 'voice',
          controlVersionAtStart: conversation.controlVersion,
          provider: result.provider,
          model: result.model,
          status: 'completed',
          durationMs: Date.now() - startMs,
          estimatedCostMinor: result.estimatedCostMinor,
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });

      await this.recordSpendAndThresholdAlert(
        activeVoiceConfig.id,
        result.estimatedCostMinor,
        params.correlationId
      );

      return {
        status: 'completed' as const,
        transcript: result.transcript,
        interactionId: interaction.id
      };
    } catch (err) {
      await this.prisma.message.update({
        where: { id: params.messageId },
        data: { transcriptionStatus: 'fallback' }
      });

      const interaction = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.messageId,
          category: 'voice',
          controlVersionAtStart: conversation.controlVersion,
          provider: activeVoiceConfig.primaryProvider,
          model: activeVoiceConfig.primaryModel,
          status: 'fallback',
          durationMs: Date.now() - startMs,
          errorCode: err instanceof Error ? err.message.slice(0, 80) : 'STT_PROVIDER_ERROR',
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });

      await this.conversations.escalateToHuman(
        conversation.id,
        'Échec de transcription vocale : reprise humaine requise.',
        params.correlationId
      );

      return { status: 'fallback' as const, reason: 'STT_PROVIDER_ERROR', interactionId: interaction.id };
    }
  }

  private async handleProviderFailure(params: {
    interactionId: string;
    conversationId: string;
    durationMs: number;
    error: unknown;
    correlationId: string;
  }) {
    const errorCode =
      params.error instanceof Error ? params.error.message.slice(0, 80) : 'AI_PROVIDER_ERROR';

    await this.prisma.aiInteraction.update({
      where: { id: params.interactionId },
      data: {
        status: 'fallback',
        durationMs: params.durationMs,
        errorCode,
        completedAt: new Date()
      }
    });

    await this.conversations.escalateToHuman(
      params.conversationId,
      `Indisponibilité ou erreur du fournisseur IA (${errorCode}) : reprise humaine.`,
      params.correlationId
    );

    return {
      status: 'fallback' as const,
      interactionId: params.interactionId,
      sentMessageId: null,
      errorCode
    };
  }

  /**
   * Analyse d'image / média conditionnée par activation d'instance et support fournisseur
   * (V1 Extended US-14.03, QA-EXT-03) : fallback humain explicite si désactivé/non supporté.
   */
  async analyzeMediaMessage(params: {
    conversationId: string;
    messageId: string;
    mediaBuffer: Buffer;
    mimeType: string;
    instruction: string;
    correlationId: string;
  }) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: params.conversationId }
    });
    if (!conversation) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }

    const mediaConfig = await this.prisma.aiConfiguration.findUnique({
      where: { category: 'media' }
    });

    const unavailableReason =
      !mediaConfig || !mediaConfig.enabled
        ? 'MEDIA_CAPABILITY_DISABLED'
        : !this.mediaAdapter || !this.mediaAdapter.supportsProvider(mediaConfig.primaryProvider)
          ? 'MEDIA_PROVIDER_UNSUPPORTED'
          : mediaConfig.monthlyBudgetMinor > 0 &&
              mediaConfig.currentSpendMinor >= mediaConfig.monthlyBudgetMinor
            ? 'MEDIA_MONTHLY_BUDGET_EXCEEDED'
            : null;

    if (unavailableReason) {
      const interaction = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.messageId,
          category: 'media',
          controlVersionAtStart: conversation.controlVersion,
          provider: mediaConfig?.primaryProvider ?? 'none',
          model: mediaConfig?.primaryModel ?? 'none',
          status: 'fallback',
          errorCode: unavailableReason,
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });

      return {
        status: 'fallback' as const,
        reason: unavailableReason,
        summary: null,
        interactionId: interaction.id
      };
    }

    const activeCfg = mediaConfig!;
    const startMs = Date.now();
    try {
      const res = await this.mediaAdapter!.analyze({
        provider: activeCfg.primaryProvider,
        model: activeCfg.primaryModel,
        secretRef: activeCfg.secretRef,
        mediaBuffer: params.mediaBuffer,
        mimeType: params.mimeType,
        instruction: params.instruction,
        correlationId: params.correlationId
      });

      const interaction = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.messageId,
          category: 'media',
          controlVersionAtStart: conversation.controlVersion,
          provider: res.provider,
          model: res.model,
          status: 'completed',
          durationMs: Date.now() - startMs,
          estimatedCostMinor: res.estimatedCostMinor,
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });
      await this.recordSpendAndThresholdAlert(activeCfg.id, res.estimatedCostMinor, params.correlationId);

      return { status: 'completed' as const, summary: res.summary, interactionId: interaction.id };
    } catch (err) {
      const interaction = await this.prisma.aiInteraction.create({
        data: {
          conversationId: conversation.id,
          sourceMessageId: params.messageId,
          category: 'media',
          controlVersionAtStart: conversation.controlVersion,
          provider: activeCfg.primaryProvider,
          model: activeCfg.primaryModel,
          status: 'fallback',
          durationMs: Date.now() - startMs,
          errorCode: err instanceof Error ? err.message.slice(0, 80) : 'MEDIA_ANALYSIS_ERROR',
          correlationId: params.correlationId,
          completedAt: new Date()
        }
      });
      return { status: 'fallback' as const, reason: 'MEDIA_ANALYSIS_ERROR', summary: null, interactionId: interaction.id };
    }
  }

  /**
   * Assistance interne IA dans Discussions (US-14.03, QA-EXT-03) :
   * génère un résumé ou brouillon de réponse / relance STRICTEMENT interne.
   * Ne déclenche JAMAIS d'envoi WhatsApp client sans clic explicite de l'opérateur.
   */
  async generateInternalSuggestion(params: {
    conversationId: string;
    kind: 'summary' | 'reply_draft' | 'followup_draft';
    actor: AuthenticatedActor;
    correlationId: string;
  }) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: params.conversationId },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 10 } }
    });
    if (!conversation) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation introuvable.' });
    }

    const textConfig = await this.prisma.aiConfiguration.findUnique({ where: { category: 'text' } });
    const ordered = [...conversation.messages].reverse();
    const lastCustomer = [...ordered].reverse().find((m) => m.direction === 'inbound');

    const promptInstruction =
      params.kind === 'summary'
        ? 'Résume en 2 phrases l’échange client pour un opérateur interne.'
        : params.kind === 'followup_draft'
          ? 'Propose un brouillon court de relance courtoise pour validation humaine.'
          : 'Propose un brouillon de réponse claire pour validation humaine avant envoi.';

    const generated = await this.textAdapter.generate({
      provider: textConfig?.primaryProvider ?? 'stub',
      model: textConfig?.primaryModel ?? 'default',
      secretRef: textConfig?.secretRef,
      systemPrompt: promptInstruction,
      userMessage: lastCustomer?.bodyText ?? 'Aucun message client récent.',
      conversationHistory: ordered
        .filter((m) => Boolean(m.bodyText))
        .map((m) => ({
          role: (m.direction === 'inbound' ? 'customer' : 'assistant') as 'customer' | 'assistant',
          content: m.bodyText!
        })),
      allowedTools: [],
      correlationId: params.correlationId
    });

    const interaction = await this.prisma.aiInteraction.create({
      data: {
        conversationId: conversation.id,
        category: 'text',
        controlVersionAtStart: conversation.controlVersion,
        provider: generated.provider,
        model: generated.model,
        status: 'completed',
        inputTokens: generated.inputTokens,
        outputTokens: generated.outputTokens,
        estimatedCostMinor: generated.estimatedCostMinor,
        correlationId: params.correlationId,
        completedAt: new Date()
      }
    });

    return {
      isInternalSuggestion: true as const,
      sentToCustomer: false as const,
      kind: params.kind,
      suggestedText: generated.replyText,
      interactionId: interaction.id
    };
  }

  private async recordSpendAndThresholdAlert(
    configId: string,
    deltaMinor: number,
    correlationId: string
  ): Promise<void> {
    if (deltaMinor <= 0) return;
    const updated = await this.prisma.aiConfiguration.update({
      where: { id: configId },
      data: { currentSpendMinor: { increment: deltaMinor } }
    });

    if (updated.monthlyBudgetMinor > 0) {
      const pct = Math.round((updated.currentSpendMinor / updated.monthlyBudgetMinor) * 100);
      if (pct >= updated.alertThresholdPct) {
        this.realtime.publish({
          type: 'ai.budget_threshold_reached',
          requiredPermissions: ['ai:manage:all', 'ai:view_costs:all', 'admin:view:all'],
          payload: {
            category: updated.category,
            currentSpendMinor: updated.currentSpendMinor,
            monthlyBudgetMinor: updated.monthlyBudgetMinor,
            utilizationPct: pct
          }
        });
        await this.audit.record({
          actorType: 'system',
          action: 'ai.budget_threshold_alert',
          entityType: 'ai_configuration',
          entityId: updated.id,
          afterState: { category: updated.category, utilizationPct: pct },
          correlationId
        });
      }
    }
  }
}
