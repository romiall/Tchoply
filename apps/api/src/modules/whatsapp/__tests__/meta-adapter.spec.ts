import { describe, expect, it, vi } from 'vitest';
import {
  MetaCloudWhatsAppAdapter,
  assertAllowedMetaMediaUrl
} from '../whatsapp-adapter.interface';

describe('MetaCloudWhatsAppAdapter — production & anti-SSRF (Doc 08 §4.5)', () => {
  it('bloque toute tentative SSRF sur téléchargement média WhatsApp', () => {
    expect(() => assertAllowedMetaMediaUrl('http://169.254.169.254/latest/meta-data')).toThrow(
      /META_MEDIA_SSRF_BLOCKED_PROTOCOL/
    );
    expect(() => assertAllowedMetaMediaUrl('https://169.254.169.254/secret')).toThrow(
      /META_MEDIA_SSRF_BLOCKED_HOST/
    );
    expect(() => assertAllowedMetaMediaUrl('https://evil.invalid/media.jpg')).toThrow(
      /META_MEDIA_SSRF_BLOCKED_HOST/
    );
    expect(assertAllowedMetaMediaUrl('https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=123').hostname).toBe(
      'lookaside.fbsbx.com'
    );
  });

  it('envoie un message texte et parse correctement les erreurs Meta Graph API', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.live.001' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 131030, message: 'Recipient phone number not in allowed list' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const adapter = new MetaCloudWhatsAppAdapter('token-test', { fetchImpl: fetchMock });

    const ok = await adapter.sendTextMessage({
      phoneNumberId: '123456',
      apiVersion: 'v21.0',
      toPhone: '+000600000001',
      bodyText: 'Bonjour'
    });
    expect(ok.externalMessageId).toBe('wamid.live.001');

    await expect(
      adapter.sendTextMessage({
        phoneNumberId: '123456',
        apiVersion: 'v21.0',
        toPhone: '+000600000002',
        bodyText: 'Test'
      })
    ).rejects.toThrow(/META_HTTP_400:131030/);
  });

  it('télécharge un média Meta autorisé et synchronise les templates WABA', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=99',
            mime_type: 'audio/ogg',
            file_size: 4
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                name: 'order_confirmed',
                language: 'fr',
                category: 'UTILITY',
                status: 'APPROVED',
                components: [{ type: 'BODY', text: 'Votre commande {{1}} est confirmée.' }]
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const adapter = new MetaCloudWhatsAppAdapter('token-test', { fetchImpl: fetchMock });
    const media = await adapter.downloadMedia({ mediaId: '99', apiVersion: 'v21.0' });
    expect(media.sizeBytes).toBe(4);
    expect(media.mimeType).toBe('audio/ogg');

    const templates = await adapter.fetchTemplates({ accountExternalId: 'waba-1', apiVersion: 'v21.0' });
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({
      name: 'order_confirmed',
      status: 'approved',
      category: 'utility'
    });
  });

  it('envoie un message sortant Facebook Messenger / Instagram DM via Meta Send API', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message_id: 'mid.social.9001' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );

    const adapter = new MetaCloudWhatsAppAdapter('token-social', { fetchImpl: fetchMock });
    const res = await adapter.sendSocialTextMessage({
      channel: 'instagram_dm',
      pageOrIgId: 'ig-acc-42',
      apiVersion: 'v21.0',
      recipientPsid: 'ig-user-77',
      bodyText: 'Merci pour votre message sur Instagram !'
    });

    expect(res.externalMessageId).toBe('mid.social.9001');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://graph.facebook.com/v21.0/ig-acc-42/messages',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
