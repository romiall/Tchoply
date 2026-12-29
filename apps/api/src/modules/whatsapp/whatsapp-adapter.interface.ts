export interface SendWhatsAppTextInput {
  phoneNumberId: string;
  apiVersion: string;
  toPhone: string;
  bodyText: string;
}

export interface SendWhatsAppTemplateInput {
  phoneNumberId: string;
  apiVersion: string;
  toPhone: string;
  templateName: string;
  languageCode: string;
  variables?: string[];
}

export interface WhatsAppSendResult {
  externalMessageId: string;
}

export interface DownloadWhatsAppMediaInput {
  mediaId: string;
  apiVersion: string;
  maxBytes?: number;
}

export interface DownloadedWhatsAppMedia {
  buffer: Buffer;
  mimeType: string;
  sha256?: string;
  sizeBytes: number;
}

export interface SyncedMetaTemplate {
  name: string;
  languageCode: string;
  category: 'utility' | 'marketing' | 'authentication';
  status: 'pending' | 'approved' | 'rejected' | 'paused';
  bodyPreview: string;
}

export interface SendSocialTextInput {
  channel: 'facebook_messenger' | 'instagram_dm';
  pageOrIgId: string;
  apiVersion: string;
  recipientPsid: string;
  bodyText: string;
}

/**
 * Interface d'abstraction WhatsApp Cloud API & Meta Omnicanal (ADR-0007 / ADR-0012).
 * Isole totalement les appels HTTP Meta des services domaine.
 */
export interface WhatsAppChannelAdapter {
  sendTextMessage(input: SendWhatsAppTextInput): Promise<WhatsAppSendResult>;
  sendTemplateMessage(input: SendWhatsAppTemplateInput): Promise<WhatsAppSendResult>;
  sendSocialTextMessage?(input: SendSocialTextInput): Promise<WhatsAppSendResult>;
  downloadMedia?(input: DownloadWhatsAppMediaInput): Promise<DownloadedWhatsAppMedia>;
  fetchTemplates?(input: { accountExternalId: string; apiVersion: string }): Promise<SyncedMetaTemplate[]>;
}

export const WHATSAPP_ADAPTER_TOKEN = Symbol('WHATSAPP_ADAPTER_TOKEN');

const ALLOWED_META_MEDIA_HOSTS = new Set(['graph.facebook.com', 'lookaside.fbsbx.com']);

/**
 * Garde-fou anti-SSRF strict sur les téléchargements médias WhatsApp (Doc 08 §4.5) :
 * autorise exclusivement HTTPS vers graph.facebook.com ou *.fbsbx.com.
 */
export function assertAllowedMetaMediaUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('META_MEDIA_URL_INVALID');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('META_MEDIA_SSRF_BLOCKED_PROTOCOL');
  }
  const host = parsed.hostname.toLowerCase();
  const allowed =
    ALLOWED_META_MEDIA_HOSTS.has(host) ||
    host.endsWith('.fbsbx.com') ||
    host.endsWith('.fbcdn.net');
  if (!allowed) {
    throw new Error(`META_MEDIA_SSRF_BLOCKED_HOST:${host}`);
  }
  return parsed;
}

async function formatMetaHttpError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { code?: number; error_subcode?: number; message?: string };
    };
    if (body?.error?.code !== undefined) {
      const msg = (body.error.message ?? '').slice(0, 160);
      return `META_HTTP_${response.status}:${body.error.code}:${msg}`;
    }
  } catch {
    // corps non JSON
  }
  return `META_HTTP_${response.status}`;
}

export class MetaCloudWhatsAppAdapter implements WhatsAppChannelAdapter {
  private readonly graphBaseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly accessToken: string | undefined,
    options?: { graphBaseUrl?: string; fetchImpl?: typeof fetch }
  ) {
    this.graphBaseUrl = (options?.graphBaseUrl ?? 'https://graph.facebook.com').replace(/\/$/, '');
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  async sendTextMessage(input: SendWhatsAppTextInput): Promise<WhatsAppSendResult> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const url = `${this.graphBaseUrl}/${input.apiVersion}/${input.phoneNumberId}/messages`;
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: input.toPhone.replace(/^\+/, ''),
        type: 'text',
        text: { body: input.bodyText }
      }),
      signal: AbortSignal.timeout(15_000)
    });

    if (!response.ok) {
      throw new Error(await formatMetaHttpError(response));
    }
    const data = (await response.json()) as { messages?: Array<{ id: string }> };
    return { externalMessageId: data.messages?.[0]?.id ?? `wamid.unknown.${Date.now()}` };
  }

  async sendTemplateMessage(input: SendWhatsAppTemplateInput): Promise<WhatsAppSendResult> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const url = `${this.graphBaseUrl}/${input.apiVersion}/${input.phoneNumberId}/messages`;
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: input.toPhone.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: input.templateName,
          language: { code: input.languageCode },
          ...(input.variables && input.variables.length > 0
            ? {
                components: [
                  {
                    type: 'body',
                    parameters: input.variables.map((v) => ({ type: 'text', text: v }))
                  }
                ]
              }
            : {})
        }
      }),
      signal: AbortSignal.timeout(15_000)
    });

    if (!response.ok) {
      throw new Error(await formatMetaHttpError(response));
    }
    const data = (await response.json()) as { messages?: Array<{ id: string }> };
    return { externalMessageId: data.messages?.[0]?.id ?? `wamid.tpl.${Date.now()}` };
  }

  /**
   * Envoi sortant Facebook Messenger & Instagram DM via Meta Send API (Phase 2 — M08_OMNICHANNEL).
   */
  async sendSocialTextMessage(input: SendSocialTextInput): Promise<WhatsAppSendResult> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const url = `${this.graphBaseUrl}/${input.apiVersion}/${encodeURIComponent(input.pageOrIgId)}/messages`;
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        recipient: { id: input.recipientPsid },
        messaging_type: 'RESPONSE',
        message: { text: input.bodyText }
      }),
      signal: AbortSignal.timeout(15_000)
    });

    if (!response.ok) {
      throw new Error(await formatMetaHttpError(response));
    }
    const data = (await response.json()) as { message_id?: string };
    return { externalMessageId: data.message_id ?? `mid.social.${Date.now()}` };
  }

  /**
   * Télécharge un média WhatsApp en 2 étapes (métadonnées Graph API -> flux binaire)
   * avec protection anti-SSRF stricte et plafond de taille (Doc 08 §4.5).
   */
  async downloadMedia(input: DownloadWhatsAppMediaInput): Promise<DownloadedWhatsAppMedia> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const maxBytes = input.maxBytes ?? 15 * 1024 * 1024;
    const metaRes = await this.fetchImpl(
      `${this.graphBaseUrl}/${input.apiVersion}/${encodeURIComponent(input.mediaId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.accessToken}` },
        signal: AbortSignal.timeout(15_000)
      }
    );
    if (!metaRes.ok) {
      throw new Error(await formatMetaHttpError(metaRes));
    }
    const meta = (await metaRes.json()) as {
      url?: string;
      mime_type?: string;
      sha256?: string;
      file_size?: number;
    };
    if (!meta.url) {
      throw new Error('META_MEDIA_METADATA_URL_MISSING');
    }
    if (meta.file_size && meta.file_size > maxBytes) {
      throw new Error('META_MEDIA_SIZE_LIMIT_EXCEEDED');
    }

    const safeUrl = assertAllowedMetaMediaUrl(meta.url);
    const binRes = await this.fetchImpl(safeUrl.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.accessToken}` },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000)
    });
    if (!binRes.ok) {
      throw new Error(`META_MEDIA_DOWNLOAD_HTTP_${binRes.status}`);
    }
    const arrayBuf = await binRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.byteLength > maxBytes) {
      throw new Error('META_MEDIA_SIZE_LIMIT_EXCEEDED');
    }

    return {
      buffer,
      mimeType: meta.mime_type ?? binRes.headers.get('content-type') ?? 'application/octet-stream',
      sha256: meta.sha256,
      sizeBytes: buffer.byteLength
    };
  }

  /**
   * Synchronise la liste des templates WhatsApp depuis le compte WABA Meta.
   */
  async fetchTemplates(input: {
    accountExternalId: string;
    apiVersion: string;
  }): Promise<SyncedMetaTemplate[]> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const url = `${this.graphBaseUrl}/${input.apiVersion}/${encodeURIComponent(input.accountExternalId)}/message_templates?limit=100`;
    const res = await this.fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.accessToken}` },
      signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) {
      throw new Error(await formatMetaHttpError(res));
    }
    const payload = (await res.json()) as {
      data?: Array<{
        name?: string;
        language?: string;
        category?: string;
        status?: string;
        components?: Array<{ type?: string; text?: string }>;
      }>;
    };

    const results: SyncedMetaTemplate[] = [];
    for (const item of payload.data ?? []) {
      if (!item.name) continue;
      const bodyComp = item.components?.find((c) => c.type?.toUpperCase() === 'BODY');
      const catRaw = (item.category ?? 'UTILITY').toUpperCase();
      const category: SyncedMetaTemplate['category'] =
        catRaw === 'MARKETING'
          ? 'marketing'
          : catRaw === 'AUTHENTICATION'
            ? 'authentication'
            : 'utility';
      const stRaw = (item.status ?? 'PENDING').toUpperCase();
      const status: SyncedMetaTemplate['status'] =
        stRaw === 'APPROVED'
          ? 'approved'
          : stRaw === 'REJECTED'
            ? 'rejected'
            : stRaw === 'PAUSED'
              ? 'paused'
              : 'pending';

      results.push({
        name: item.name,
        languageCode: item.language ?? 'fr',
        category,
        status,
        bodyPreview: (bodyComp?.text ?? item.name).slice(0, 1000)
      });
    }
    return results;
  }
}

export class InMemoryWhatsAppAdapter implements WhatsAppChannelAdapter {
  public readonly sentMessages: Array<Record<string, unknown>> = [];
  public failNextWith: string | null = null;
  public mockTemplates: SyncedMetaTemplate[] = [];

  async sendTextMessage(input: SendWhatsAppTextInput): Promise<WhatsAppSendResult> {
    if (this.failNextWith) {
      const err = this.failNextWith;
      this.failNextWith = null;
      throw new Error(err);
    }
    const id = `wamid.mock.text.${this.sentMessages.length + 1}`;
    this.sentMessages.push({ kind: 'text', id, ...input });
    return { externalMessageId: id };
  }

  async sendTemplateMessage(input: SendWhatsAppTemplateInput): Promise<WhatsAppSendResult> {
    if (this.failNextWith) {
      const err = this.failNextWith;
      this.failNextWith = null;
      throw new Error(err);
    }
    const id = `wamid.mock.tpl.${this.sentMessages.length + 1}`;
    this.sentMessages.push({ kind: 'template', id, ...input });
    return { externalMessageId: id };
  }

  async sendSocialTextMessage(input: SendSocialTextInput): Promise<WhatsAppSendResult> {
    if (this.failNextWith) {
      const err = this.failNextWith;
      this.failNextWith = null;
      throw new Error(err);
    }
    const id = `mid.mock.${input.channel}.${this.sentMessages.length + 1}`;
    this.sentMessages.push({ kind: input.channel, id, ...input });
    return { externalMessageId: id };
  }

  async fetchTemplates(): Promise<SyncedMetaTemplate[]> {
    return this.mockTemplates;
  }
}
