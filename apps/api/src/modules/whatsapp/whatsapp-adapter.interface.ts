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

/**
 * Interface d'abstraction WhatsApp Cloud API (ADR-0007).
 * Isole totalement les appels HTTP Meta des services domaine.
 */
export interface WhatsAppChannelAdapter {
  sendTextMessage(input: SendWhatsAppTextInput): Promise<WhatsAppSendResult>;
  sendTemplateMessage(input: SendWhatsAppTemplateInput): Promise<WhatsAppSendResult>;
}

export const WHATSAPP_ADAPTER_TOKEN = Symbol('WHATSAPP_ADAPTER_TOKEN');

export class MetaCloudWhatsAppAdapter implements WhatsAppChannelAdapter {
  constructor(private readonly accessToken: string | undefined) {}

  async sendTextMessage(input: SendWhatsAppTextInput): Promise<WhatsAppSendResult> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const url = `https://graph.facebook.com/${input.apiVersion}/${input.phoneNumberId}/messages`;
    const response = await fetch(url, {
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
      })
    });

    if (!response.ok) {
      throw new Error(`META_HTTP_${response.status}`);
    }
    const data = (await response.json()) as { messages?: Array<{ id: string }> };
    return { externalMessageId: data.messages?.[0]?.id ?? `wamid.unknown.${Date.now()}` };
  }

  async sendTemplateMessage(input: SendWhatsAppTemplateInput): Promise<WhatsAppSendResult> {
    if (!this.accessToken) {
      throw new Error('META_ACCESS_TOKEN non configuré sur cette instance.');
    }
    const url = `https://graph.facebook.com/${input.apiVersion}/${input.phoneNumberId}/messages`;
    const response = await fetch(url, {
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
      })
    });

    if (!response.ok) {
      throw new Error(`META_HTTP_${response.status}`);
    }
    const data = (await response.json()) as { messages?: Array<{ id: string }> };
    return { externalMessageId: data.messages?.[0]?.id ?? `wamid.tpl.${Date.now()}` };
  }
}

export class InMemoryWhatsAppAdapter implements WhatsAppChannelAdapter {
  public readonly sentMessages: Array<Record<string, unknown>> = [];
  public failNextWith: string | null = null;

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
}
