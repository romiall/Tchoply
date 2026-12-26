const SENSITIVE_KEY_PATTERN =
  /(pass(word|phrase)?|secret|token|api[-_]?key|authorization|cookie|credential|private[-_]?key|signature|access[-_]?key|database_url|redis_url)/i;

const SENSITIVE_VALUE_PATTERNS: ReadonlyArray<RegExp> = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\bEAA[A-Za-z0-9]{16,}\b/g,
  /(postgres(?:ql)?|rediss?):\/\/[^:\s]+:[^@\s]+@/gi
];

export const REDACTED_MARKER = '[REDACTED]';

export function redactString(input: string): string {
  let result = input;
  for (const pattern of SENSITIVE_VALUE_PATTERNS) {
    result = result.replace(pattern, (match, protocol?: string) => {
      if (protocol && match.includes('://')) {
        return `${protocol}://${REDACTED_MARKER}@`;
      }
      return REDACTED_MARKER;
    });
  }
  return result;
}

/**
 * Expurge récursivement les clés et valeurs sensibles avant toute écriture
 * dans les journaux applicatifs ou la table audit_event (NFR-SEC-003 / 005).
 */
export function redactSecrets<T>(value: T, maxDepth = 8): T {
  if (maxDepth <= 0 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactString(value) as unknown as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, maxDepth - 1)) as unknown as T;
  }

  if (value instanceof Date) {
    return value;
  }

  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = REDACTED_MARKER;
      } else {
        output[key] = redactSecrets(entry, maxDepth - 1);
      }
    }
    return output as T;
  }

  return value;
}
