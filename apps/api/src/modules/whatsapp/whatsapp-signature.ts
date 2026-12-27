import { createHmac, timingSafeEqual } from 'node:crypto';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const DEFAULT_OPT_OUT_KEYWORDS = new Set(['stop', 'arret', 'arrêt', 'desinscription', 'désinscription', 'unsubscribe']);

/**
 * Vérification cryptographique HMAC-SHA256 Meta sur le corps HTTP brut (NFR-SEC-008).
 * Comparaison à temps constant pour prévenir toute attaque temporelle.
 */
export function verifyMetaHmacSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): boolean {
  if (!rawBody || !signatureHeader || !appSecret) {
    return false;
  }
  if (!signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const providedHex = signatureHeader.slice('sha256='.length).trim();
  if (!/^[a-fA-F0-9]{64}$/.test(providedHex)) {
    return false;
  }

  const expectedHex = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Vérifie si la fenêtre conversationnelle Meta de 24h depuis le dernier message entrant
 * est ouverte à l'instant UTC fourni (FR-WHA-004, Workflows §7.2).
 */
export function isWithinMeta24hWindow(
  lastInboundAt: Date | null | undefined,
  now: Date = new Date()
): boolean {
  if (!lastInboundAt) return false;
  const elapsed = now.getTime() - lastInboundAt.getTime();
  return elapsed >= 0 && elapsed <= TWENTY_FOUR_HOURS_MS;
}

export function isOptOutMessage(text: string | null | undefined): boolean {
  if (!text) return false;
  const normalized = text.trim().toLowerCase().replace(/[!.,?]+$/g, '');
  return DEFAULT_OPT_OUT_KEYWORDS.has(normalized);
}
