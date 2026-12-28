import type { ApiConfig } from '@tchoply/config';
import {
  type AiMediaAnalysisRequest,
  type AiMediaAnalysisResult,
  type AiSttRequest,
  type AiSttResult,
  type AiTextGenerationRequest,
  type AiTextGenerationResult,
  type AiToolCallIntent,
  type MediaAnalysisAdapter,
  type SpeechToTextAdapter,
  StubMediaAnalysisAdapter,
  StubSpeechToTextAdapter,
  StubTextProviderAdapter,
  type TextProviderAdapter
} from './ai-provider.interfaces';

const VALID_ENV_REF_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

interface ToolSchemaDeclaration {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
}

/**
 * Déclarations d'outils exposées aux LLM (sans jamais exposer de champs prix/coût/stock modifiables — QA-IA-01).
 */
const TCHOPLY_AI_TOOL_DECLARATIONS: Record<string, ToolSchemaDeclaration> = {
  search_products: {
    name: 'search_products',
    description: 'Recherche des produits actifs dans le catalogue serveur de l’instance.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Mot-clé produit ou référence SKU.' }
      },
      required: ['query']
    }
  },
  check_stock: {
    name: 'check_stock',
    description: 'Consulte la quantité disponible réelle en stock pour une variante produit.',
    parameters: {
      type: 'object',
      properties: {
        variantId: { type: 'string', description: 'UUID de la variante produit.' }
      },
      required: ['variantId']
    }
  },
  calculate_delivery_fee: {
    name: 'calculate_delivery_fee',
    description: 'Calcule les frais de livraison officiels pour une zone configurée.',
    parameters: {
      type: 'object',
      properties: {
        zoneCode: { type: 'string', description: 'Code de la zone de livraison.' }
      },
      required: ['zoneCode']
    }
  },
  prepare_order_draft: {
    name: 'prepare_order_draft',
    description: 'Prépare un brouillon de commande calculé exclusivement côté serveur.',
    parameters: {
      type: 'object',
      properties: {
        deliveryAddress: { type: 'string', description: 'Adresse de livraison indiquée par le client.' }
      }
    }
  },
  propose_contact_qualification: {
    name: 'propose_contact_qualification',
    description: 'Met à jour la qualification commerciale du contact.',
    parameters: {
      type: 'object',
      properties: {
        notes: { type: 'string', description: 'Synthèse de qualification.' }
      }
    }
  },
  suggest_follow_up: {
    name: 'suggest_follow_up',
    description: 'Planifie une suggestion de relance commerciale.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Motif de la relance.' }
      }
    }
  },
  escalate_to_human: {
    name: 'escalate_to_human',
    description: 'Transfère immédiatement la conversation à un conseiller humain.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Motif de l’escalade humaine.' }
      },
      required: ['reason']
    }
  },
  confirm_order_from_customer_approval: {
    name: 'confirm_order_from_customer_approval',
    description: 'Sollicite la confirmation serveur si activée explicitement sur l’instance.',
    parameters: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'UUID du brouillon de commande.' },
        expectedSummaryRevision: { type: 'number', description: 'Révision exacte du récapitulatif approuvé.' }
      },
      required: ['orderId', 'expectedSummaryRevision']
    }
  }
};

/**
 * Résout une clé API exclusivement depuis les variables d'environnement serveur (jamais stockée brute en DB).
 */
export function resolveProviderApiKey(
  provider: string,
  secretRef: string | null | undefined,
  config: Partial<ApiConfig>,
  env: Record<string, string | undefined> = process.env
): string {
  if (secretRef && VALID_ENV_REF_PATTERN.test(secretRef.trim())) {
    const fromRef = env[secretRef.trim()];
    if (fromRef && fromRef.trim().length > 0) {
      return fromRef.trim();
    }
  }
  const normalized = provider.toLowerCase();
  if (normalized === 'gemini' && (config.GEMINI_API_KEY || env.GEMINI_API_KEY)) {
    return (config.GEMINI_API_KEY ?? env.GEMINI_API_KEY)!.trim();
  }
  if (
    (normalized === 'openai' || normalized === 'openai_compatible') &&
    (config.OPENAI_API_KEY || env.OPENAI_API_KEY)
  ) {
    return (config.OPENAI_API_KEY ?? env.OPENAI_API_KEY)!.trim();
  }
  if (config.AI_PROVIDER_API_KEY || env.AI_PROVIDER_API_KEY) {
    return (config.AI_PROVIDER_API_KEY ?? env.AI_PROVIDER_API_KEY)!.trim();
  }
  throw new Error(`AI_PROVIDER_API_KEY_MISSING:${provider}`);
}

function estimateCostMinor(inputTokens: number, outputTokens: number): number {
  const totalUnits = Math.ceil((inputTokens + outputTokens * 3) / 1000);
  return Math.max(1, totalUnits);
}

/**
 * Adaptateur texte multi-fournisseurs (Gemini, OpenAI / OpenAI-compatible, Stub — ADR-0007).
 * Permet de changer de fournisseur uniquement par configuration d'instance (QA-IA-06).
 */
export class RoutingTextProviderAdapter implements TextProviderAdapter {
  private readonly stub = new StubTextProviderAdapter();
  private readonly fetchImpl: typeof fetch;
  private readonly env: Record<string, string | undefined>;

  constructor(
    private readonly config: Partial<ApiConfig>,
    options?: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> }
  ) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.env = options?.env ?? process.env;
  }

  async generate(request: AiTextGenerationRequest): Promise<AiTextGenerationResult> {
    const provider = request.provider.trim().toLowerCase();
    if (provider === 'stub') {
      return this.stub.generate(request);
    }
    if (provider === 'gemini') {
      return this.generateWithGemini(request);
    }
    if (provider === 'openai' || provider === 'openai_compatible') {
      return this.generateWithOpenAi(request);
    }
    throw new Error(`AI_TEXT_PROVIDER_UNSUPPORTED:${request.provider}`);
  }

  private async generateWithGemini(request: AiTextGenerationRequest): Promise<AiTextGenerationResult> {
    const apiKey = resolveProviderApiKey('gemini', request.secretRef, this.config, this.env);
    const model = request.model.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const contents = [
      ...request.conversationHistory.map((m) => ({
        role: m.role === 'customer' ? 'user' : 'model',
        parts: [{ text: m.content }]
      })),
      { role: 'user', parts: [{ text: request.userMessage }] }
    ];

    const functionDeclarations = request.allowedTools
      .map((name) => TCHOPLY_AI_TOOL_DECLARATIONS[name])
      .filter((d): d is ToolSchemaDeclaration => Boolean(d));

    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.systemPrompt }] },
        contents,
        ...(functionDeclarations.length > 0 ? { tools: [{ functionDeclarations }] } : {})
      }),
      signal: AbortSignal.timeout(25_000)
    });

    if (!response.ok) {
      throw new Error(`GEMINI_HTTP_${response.status}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name?: string; args?: Record<string, unknown> };
          }>;
        };
      }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const replyText = parts
      .map((p) => p.text ?? '')
      .filter(Boolean)
      .join('\n')
      .trim();

    const toolCalls: AiToolCallIntent[] = parts
      .filter((p) => Boolean(p.functionCall?.name))
      .map((p) => ({
        toolName: p.functionCall!.name!,
        args: p.functionCall!.args ?? {}
      }));

    const inputTokens = data.usageMetadata?.promptTokenCount ?? Math.max(10, Math.ceil(request.userMessage.length / 4));
    const outputTokens = data.usageMetadata?.candidatesTokenCount ?? Math.ceil(replyText.length / 4);

    return {
      replyText,
      toolCalls,
      inputTokens,
      outputTokens,
      estimatedCostMinor: estimateCostMinor(inputTokens, outputTokens),
      provider: 'gemini',
      model
    };
  }

  private async generateWithOpenAi(request: AiTextGenerationRequest): Promise<AiTextGenerationResult> {
    const apiKey = resolveProviderApiKey(request.provider, request.secretRef, this.config, this.env);
    const baseUrl = (this.config.AI_PROVIDER_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    const model = request.model.trim() || 'gpt-4o-mini';

    const messages = [
      { role: 'system', content: request.systemPrompt },
      ...request.conversationHistory.map((m) => ({
        role: m.role === 'customer' ? 'user' : 'assistant',
        content: m.content
      })),
      { role: 'user', content: request.userMessage }
    ];

    const tools = request.allowedTools
      .map((name) => TCHOPLY_AI_TOOL_DECLARATIONS[name])
      .filter((d): d is ToolSchemaDeclaration => Boolean(d))
      .map((d) => ({
        type: 'function',
        function: { name: d.name, description: d.description, parameters: d.parameters }
      }));

    const response = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages,
        ...(tools.length > 0 ? { tools } : {})
      }),
      signal: AbortSignal.timeout(25_000)
    });

    if (!response.ok) {
      throw new Error(`OPENAI_HTTP_${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{ function?: { name?: string; arguments?: string } }>;
        };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const msg = data.choices?.[0]?.message;
    const replyText = (msg?.content ?? '').trim();
    const toolCalls: AiToolCallIntent[] = [];
    for (const tc of msg?.tool_calls ?? []) {
      if (!tc.function?.name) continue;
      let parsedArgs: Record<string, unknown> = {};
      if (tc.function.arguments) {
        try {
          parsedArgs = JSON.parse(tc.function.arguments) as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }
      }
      toolCalls.push({ toolName: tc.function.name, args: parsedArgs });
    }

    const inputTokens = data.usage?.prompt_tokens ?? Math.max(10, Math.ceil(request.userMessage.length / 4));
    const outputTokens = data.usage?.completion_tokens ?? Math.ceil(replyText.length / 4);

    return {
      replyText,
      toolCalls,
      inputTokens,
      outputTokens,
      estimatedCostMinor: estimateCostMinor(inputTokens, outputTokens),
      provider: request.provider,
      model
    };
  }
}

/**
 * Adaptateur vocal STT multi-fournisseurs (Gemini audio inline, OpenAI Whisper, Stub).
 */
export class RoutingSpeechToTextAdapter implements SpeechToTextAdapter {
  private readonly stub = new StubSpeechToTextAdapter();
  private readonly fetchImpl: typeof fetch;
  private readonly env: Record<string, string | undefined>;

  constructor(
    private readonly config: Partial<ApiConfig>,
    options?: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> }
  ) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.env = options?.env ?? process.env;
  }

  supportsProvider(provider: string): boolean {
    const p = provider.trim().toLowerCase();
    return p === 'gemini' || p === 'openai' || p === 'openai_compatible' || p === 'stub_stt';
  }

  async transcribe(request: AiSttRequest): Promise<AiSttResult> {
    const provider = request.provider.trim().toLowerCase();
    if (provider === 'stub_stt') {
      return this.stub.transcribe(request);
    }
    const startMs = Date.now();

    if (provider === 'gemini') {
      const apiKey = resolveProviderApiKey('gemini', request.secretRef, this.config, this.env);
      const model = request.model.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: 'Transcris fidèlement cette note vocale sans commentaire additionnel.' },
                {
                  inlineData: {
                    mimeType: request.mimeType,
                    data: request.audioBuffer.toString('base64')
                  }
                }
              ]
            }
          ]
        }),
        signal: AbortSignal.timeout(30_000)
      });
      if (!response.ok) {
        throw new Error(`GEMINI_STT_HTTP_${response.status}`);
      }
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const transcript = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join(' ')
        .trim();
      return {
        transcript,
        durationMs: Date.now() - startMs,
        estimatedCostMinor: Math.max(1, Math.ceil(request.audioBuffer.byteLength / 32768)),
        provider: 'gemini',
        model
      };
    }

    if (provider === 'openai' || provider === 'openai_compatible') {
      const apiKey = resolveProviderApiKey(provider, request.secretRef, this.config, this.env);
      const baseUrl = (this.config.AI_PROVIDER_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
      const model = request.model.trim() || 'whisper-1';
      const form = new FormData();
      form.append('model', model);
      form.append('file', new Blob([new Uint8Array(request.audioBuffer)], { type: request.mimeType }), 'voice.ogg');
      const response = await this.fetchImpl(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(30_000)
      });
      if (!response.ok) {
        throw new Error(`OPENAI_STT_HTTP_${response.status}`);
      }
      const data = (await response.json()) as { text?: string };
      return {
        transcript: (data.text ?? '').trim(),
        durationMs: Date.now() - startMs,
        estimatedCostMinor: Math.max(1, Math.ceil(request.audioBuffer.byteLength / 32768)),
        provider,
        model
      };
    }

    throw new Error(`VOICE_PROVIDER_UNSUPPORTED:${request.provider}`);
  }
}

/**
 * Adaptateur vision / analyse médias multi-fournisseurs (Gemini Vision, OpenAI Vision, Stub).
 */
export class RoutingMediaAnalysisAdapter implements MediaAnalysisAdapter {
  private readonly stub = new StubMediaAnalysisAdapter();
  private readonly fetchImpl: typeof fetch;
  private readonly env: Record<string, string | undefined>;

  constructor(
    private readonly config: Partial<ApiConfig>,
    options?: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> }
  ) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.env = options?.env ?? process.env;
  }

  supportsProvider(provider: string): boolean {
    const p = provider.trim().toLowerCase();
    return p === 'gemini' || p === 'openai' || p === 'openai_compatible' || p === 'stub_vision';
  }

  async analyze(request: AiMediaAnalysisRequest): Promise<AiMediaAnalysisResult> {
    const provider = request.provider.trim().toLowerCase();
    if (provider === 'stub_vision') {
      return this.stub.analyze(request);
    }

    if (provider === 'gemini') {
      const apiKey = resolveProviderApiKey('gemini', request.secretRef, this.config, this.env);
      const model = request.model.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: request.instruction },
                {
                  inlineData: {
                    mimeType: request.mimeType,
                    data: request.mediaBuffer.toString('base64')
                  }
                }
              ]
            }
          ]
        }),
        signal: AbortSignal.timeout(25_000)
      });
      if (!response.ok) {
        throw new Error(`GEMINI_MEDIA_HTTP_${response.status}`);
      }
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const summary = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('\n')
        .trim();
      return {
        summary,
        estimatedCostMinor: 2,
        provider: 'gemini',
        model
      };
    }

    if (provider === 'openai' || provider === 'openai_compatible') {
      const apiKey = resolveProviderApiKey(provider, request.secretRef, this.config, this.env);
      const baseUrl = (this.config.AI_PROVIDER_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
      const model = request.model.trim() || 'gpt-4o-mini';
      const dataUrl = `data:${request.mimeType};base64,${request.mediaBuffer.toString('base64')}`;
      const response = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: request.instruction },
                { type: 'image_url', image_url: { url: dataUrl } }
              ]
            }
          ]
        }),
        signal: AbortSignal.timeout(25_000)
      });
      if (!response.ok) {
        throw new Error(`OPENAI_MEDIA_HTTP_${response.status}`);
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      return {
        summary: (data.choices?.[0]?.message?.content ?? '').trim(),
        estimatedCostMinor: 2,
        provider,
        model
      };
    }

    throw new Error(`MEDIA_PROVIDER_UNSUPPORTED:${request.provider}`);
  }
}
