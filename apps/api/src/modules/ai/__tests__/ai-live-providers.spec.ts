import { describe, expect, it, vi } from 'vitest';
import {
  RoutingMediaAnalysisAdapter,
  RoutingSpeechToTextAdapter,
  RoutingTextProviderAdapter,
  resolveProviderApiKey
} from '../ai-live-providers';

describe('Adaptateurs IA multi-fournisseurs (Gemini, OpenAI, Stub — ADR-0007 / QA-IA-06)', () => {
  it('résout les secrets uniquement via variables serveur et refuse une clé absente', () => {
    const key = resolveProviderApiKey(
      'gemini',
      'CUSTOM_GEMINI_KEY',
      {},
      { CUSTOM_GEMINI_KEY: 'live-key-from-env' }
    );
    expect(key).toBe('live-key-from-env');

    expect(() => resolveProviderApiKey('gemini', null, {}, {})).toThrow(
      /AI_PROVIDER_API_KEY_MISSING:gemini/
    );
  });

  it('route vers Google Gemini REST API avec tool calling contrôlé et comptage tokens', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'Je vérifie le catalogue pour vous.' },
                  { functionCall: { name: 'search_products', args: { query: 'lampe' } } }
                ]
              }
            }
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const adapter = new RoutingTextProviderAdapter(
      { GEMINI_API_KEY: 'test-gemini-key' },
      { fetchImpl: fetchMock, env: {} }
    );

    const res = await adapter.generate({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      systemPrompt: 'Assistant Tchoply',
      userMessage: 'Avez-vous des lampes ?',
      conversationHistory: [],
      allowedTools: ['search_products', 'check_stock'],
      correlationId: 'corr-gemini-1'
    });

    expect(res.provider).toBe('gemini');
    expect(res.inputTokens).toBe(120);
    expect(res.outputTokens).toBe(45);
    expect(res.toolCalls).toEqual([{ toolName: 'search_products', args: { query: 'lampe' } }]);
  });

  it('route vers OpenAI / OpenAI-compatible avec tool calling (substituabilité QA-IA-06)', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Je vérifie le stock disponible.',
                tool_calls: [
                  { function: { name: 'check_stock', arguments: '{"variantId":"var-1"}' } }
                ]
              }
            }
          ],
          usage: { prompt_tokens: 90, completion_tokens: 30 }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const adapter = new RoutingTextProviderAdapter(
      { OPENAI_API_KEY: 'test-openai-key', AI_PROVIDER_BASE_URL: 'https://llm.exemple.invalid/v1' },
      { fetchImpl: fetchMock, env: {} }
    );

    const res = await adapter.generate({
      provider: 'openai_compatible',
      model: 'gpt-4o-mini',
      systemPrompt: 'Assistant Tchoply',
      userMessage: 'Combien en stock ?',
      conversationHistory: [],
      allowedTools: ['check_stock'],
      correlationId: 'corr-openai-1'
    });

    expect(res.provider).toBe('openai_compatible');
    expect(res.toolCalls).toEqual([{ toolName: 'check_stock', args: { variantId: 'var-1' } }]);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://llm.exemple.invalid/v1/chat/completions',
      expect.any(Object)
    );
  });

  it('transcrit une note vocale (STT Gemini & OpenAI) et analyse une image (Vision)', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Je veux 3 unités.' }] } }] }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: 'Commande urgente svp.' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'Photo d’un colis intact.' } }] }),
          { status: 200 }
        )
      );

    const stt = new RoutingSpeechToTextAdapter(
      { GEMINI_API_KEY: 'g-key', OPENAI_API_KEY: 'o-key' },
      { fetchImpl: fetchMock, env: {} }
    );
    expect(stt.supportsProvider('gemini')).toBe(true);
    expect(stt.supportsProvider('openai')).toBe(true);

    const sttG = await stt.transcribe({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      audioBuffer: Buffer.from('fake-ogg'),
      mimeType: 'audio/ogg',
      correlationId: 'c1'
    });
    expect(sttG.transcript).toBe('Je veux 3 unités.');

    const sttO = await stt.transcribe({
      provider: 'openai',
      model: 'whisper-1',
      audioBuffer: Buffer.from('fake-ogg'),
      mimeType: 'audio/ogg',
      correlationId: 'c2'
    });
    expect(sttO.transcript).toBe('Commande urgente svp.');

    const vision = new RoutingMediaAnalysisAdapter(
      { OPENAI_API_KEY: 'o-key' },
      { fetchImpl: fetchMock, env: {} }
    );
    const visRes = await vision.analyze({
      provider: 'openai',
      model: 'gpt-4o-mini',
      mediaBuffer: Buffer.from('fake-png'),
      mimeType: 'image/png',
      instruction: 'Décris le colis',
      correlationId: 'c3'
    });
    expect(visRes.summary).toBe('Photo d’un colis intact.');
  });
});
