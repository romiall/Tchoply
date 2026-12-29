import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { assertSafeOutboundUrl, assertSafeSecretRef } from '../url-safety';

describe('url-safety (anti-SSRF & secretRef)', () => {
  it('autorise une URL HTTPS publique valide', () => {
    const parsed = assertSafeOutboundUrl('https://erp.partner.example/webhooks/tchoply');
    expect(parsed.protocol).toBe('https:');
    expect(parsed.hostname).toBe('erp.partner.example');
  });

  it('refuse HTTP non chiffré par défaut, identifiants embarqués et hôtes internes/privés (anti-SSRF)', () => {
    const forbidden = [
      'http://erp.partner.example/hook',
      'https://user:pass@erp.partner.example/hook',
      'https://localhost/health/ready',
      'https://127.0.0.1/admin',
      'https://10.0.0.5/internal',
      'https://172.16.4.2/internal',
      'https://192.168.1.10/router',
      'https://169.254.169.254/latest/meta-data/',
      'https://[::1]/secret',
      'https://[fe80::1]/link-local',
      'https://[fd12:3456::1]/ula',
      'https://service.internal/api',
      'https://printer.local/api',
      'https://2130706433/obfuscated',
      'https://0x7f000001/hex'
    ];

    for (const url of forbidden) {
      expect(() => assertSafeOutboundUrl(url)).toThrow(BadRequestException);
    }
  });

  it('valide les références de variables d’environnement et refuse les secrets bruts', () => {
    expect(assertSafeSecretRef('PAYMENT_STRIPE_WEBHOOK_SECRET', 'webhookSecretRef')).toBe(
      'PAYMENT_STRIPE_WEBHOOK_SECRET'
    );
    expect(() => assertSafeSecretRef('whsec_live_supersecret123', 'webhookSecretRef')).toThrow(
      BadRequestException
    );
    expect(() => assertSafeSecretRef('sk-live-abc123', 'secretRef')).toThrow(BadRequestException);
  });
});
