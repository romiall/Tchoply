import { Injectable } from '@nestjs/common';

export const AI_TEXT_ADAPTER_TOKEN = Symbol('AI_TEXT_ADAPTER_TOKEN');
export const AI_STT_ADAPTER_TOKEN = Symbol('AI_STT_ADAPTER_TOKEN');
export const AI_MEDIA_ADAPTER_TOKEN = Symbol('AI_MEDIA_ADAPTER_TOKEN');

export interface AiToolCallIntent {
  toolName: string;
  args: Record<string, unknown>;
}

export interface AiTextGenerationRequest {
  provider: string;
  model: string;
  secretRef?: string | null;
  systemPrompt: string;
  userMessage: string;
  conversationHistory: Array<{ role: 'customer' | 'assistant'; content: string }>;
  allowedTools: string[];
  correlationId: string;
}

export interface AiTextGenerationResult {
  replyText: string;
  toolCalls?: AiToolCallIntent[];
  inputTokens: number;
  outputTokens: number;
  estimatedCostMinor: number;
  provider: string;
  model: string;
}

export interface TextProviderAdapter {
  generate(request: AiTextGenerationRequest): Promise<AiTextGenerationResult>;
}

export interface AiSttRequest {
  provider: string;
  model: string;
  secretRef?: string | null;
  audioBuffer: Buffer;
  mimeType: string;
  correlationId: string;
}

export interface AiSttResult {
  transcript: string;
  durationMs: number;
  estimatedCostMinor: number;
  provider: string;
  model: string;
}

export interface SpeechToTextAdapter {
  supportsProvider(provider: string): boolean;
  transcribe(request: AiSttRequest): Promise<AiSttResult>;
}

export interface AiMediaAnalysisRequest {
  provider: string;
  model: string;
  secretRef?: string | null;
  mediaBuffer: Buffer;
  mimeType: string;
  instruction: string;
  correlationId: string;
}

export interface AiMediaAnalysisResult {
  summary: string;
  estimatedCostMinor: number;
  provider: string;
  model: string;
}

export interface MediaAnalysisAdapter {
  supportsProvider(provider: string): boolean;
  analyze(request: AiMediaAnalysisRequest): Promise<AiMediaAnalysisResult>;
}

/**
 * Adaptateur texte déterministe hors-ligne (ADR-0007) :
 * utilisé par défaut tant qu'aucun fournisseur externe n'est branché,
 * ainsi que pour les tests automatisés et environnements isolés.
 */
@Injectable()
export class StubTextProviderAdapter implements TextProviderAdapter {
  async generate(request: AiTextGenerationRequest): Promise<AiTextGenerationResult> {
    const promptLen = request.userMessage.trim().length;
    const replyText =
      promptLen > 0
        ? 'Merci pour votre message. Un conseiller ou notre assistant vient de prendre en compte votre demande.'
        : 'Bonjour, comment pouvons-nous vous aider aujourd’hui ?';

    return {
      replyText,
      toolCalls: [],
      inputTokens: Math.max(20, Math.ceil(promptLen / 4)),
      outputTokens: Math.ceil(replyText.length / 4),
      estimatedCostMinor: 1,
      provider: request.provider,
      model: request.model
    };
  }
}

/**
 * Adaptateur STT par défaut : signale explicitement la non-disponibilité
 * tant qu'un fournisseur vocal compatible n'est pas configuré (US-09.03).
 */
@Injectable()
export class StubSpeechToTextAdapter implements SpeechToTextAdapter {
  supportsProvider(provider: string): boolean {
    return provider === 'stub_stt';
  }

  async transcribe(request: AiSttRequest): Promise<AiSttResult> {
    if (!this.supportsProvider(request.provider)) {
      throw new Error(`VOICE_PROVIDER_UNSUPPORTED:${request.provider}`);
    }
    return {
      transcript: '[Transcription de démonstration]',
      durationMs: 120,
      estimatedCostMinor: 2,
      provider: request.provider,
      model: request.model
    };
  }
}

@Injectable()
export class StubMediaAnalysisAdapter implements MediaAnalysisAdapter {
  supportsProvider(provider: string): boolean {
    return provider === 'stub_vision';
  }

  async analyze(request: AiMediaAnalysisRequest): Promise<AiMediaAnalysisResult> {
    if (!this.supportsProvider(request.provider)) {
      throw new Error(`MEDIA_PROVIDER_UNSUPPORTED:${request.provider}`);
    }
    return {
      summary: '[Analyse média de démonstration]',
      estimatedCostMinor: 2,
      provider: request.provider,
      model: request.model
    };
  }
}
