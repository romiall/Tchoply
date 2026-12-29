import { BadRequestException } from '@nestjs/common';

const SECRET_REF_REGEX = /^[A-Z][A-Z0-9_]{2,95}$/;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::',
  '::1'
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.arpa', '.home.arpa', '.localdomain'];

function isPrivateOrReservedIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) {
    return false;
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => n < 0 || n > 255)) {
    return true;
  }
  const a = nums[0] ?? 0;
  const b = nums[1] ?? 0;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
  if (a === 192 && b === 168) return true; // RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT RFC 6598
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIpv6(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!normalized.includes(':')) {
    return false;
  }
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
  if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return true; // link-local
  }
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    return isPrivateOrReservedIpv4(mapped) || mapped === '127.0.0.1';
  }
  return false;
}

/**
 * Garde anti-SSRF partagée pour tous les appels HTTP sortants configurables
 * (sondes Control Plane, connecteurs paiement, webhooks sortants d'extensions).
 */
export function assertSafeOutboundUrl(
  rawUrl: string,
  options: { allowHttpForTesting?: boolean; fieldName?: string } = {}
): URL {
  const fieldName = options.fieldName ?? 'url';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestException({
      code: 'OUTBOUND_URL_INVALID',
      message: `L’URL fournie pour ${fieldName} est invalide.`
    });
  }

  const allowedProtocols = options.allowHttpForTesting ? new Set(['https:', 'http:']) : new Set(['https:']);
  if (!allowedProtocols.has(parsed.protocol)) {
    throw new BadRequestException({
      code: 'OUTBOUND_URL_PROTOCOL_FORBIDDEN',
      message: `Seul le protocole HTTPS est autorisé pour ${fieldName}.`
    });
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException({
      code: 'OUTBOUND_URL_CREDENTIALS_FORBIDDEN',
      message: `Les identifiants intégrés dans l’URL (${fieldName}) sont interdits.`
    });
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    throw new BadRequestException({
      code: 'OUTBOUND_URL_INVALID',
      message: `Nom d’hôte absent dans ${fieldName}.`
    });
  }

  // Rejeter les notations IP entières/octales/hexadécimales obfusquées (ex. 2130706433, 0x7f000001)
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) {
    throw new BadRequestException({
      code: 'OUTBOUND_URL_SSRF_BLOCKED',
      message: `Hôte obfusqué refusé par la protection anti-SSRF (${fieldName}).`
    });
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix)) ||
    isPrivateOrReservedIpv4(hostname) ||
    isPrivateOrReservedIpv6(hostname)
  ) {
    throw new BadRequestException({
      code: 'OUTBOUND_URL_SSRF_BLOCKED',
      message: `Adresse privée, locale ou réservée refusée par la protection anti-SSRF (${hostname}).`
    });
  }

  return parsed;
}

/**
 * Impose que les références de secrets stockées en base soient strictement des noms
 * de variables d'environnement (`^[A-Z][A-Z0-9_]{2,95}$`) et jamais des secrets bruts.
 */
export function assertSafeSecretRef(ref: string, fieldName: string): string {
  const normalized = ref.trim();
  if (!SECRET_REF_REGEX.test(normalized)) {
    throw new BadRequestException({
      code: 'SECRET_REF_INVALID',
      message: `${fieldName} doit référencer un nom de variable d’environnement valide (ex. PAYMENT_WEBHOOK_SECRET) et jamais un secret brut.`
    });
  }
  return normalized;
}
