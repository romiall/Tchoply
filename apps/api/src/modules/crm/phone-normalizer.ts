/**
 * Normalisation d'identités contact (US-05.01, Domain Model §5.2).
 * Utilise exclusivement l'indicatif pays configuré sur company_profile de l'instance :
 * aucune constante géographique n'est codée en dur dans le socle.
 */
export function normalizePhoneNumber(rawValue: string, instanceDialCode: string): string {
  const cleaned = rawValue.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';

  const dialDigits = instanceDialCode.replace(/\D/g, '');

  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2).replace(/\D/g, '')}`;
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (!digitsOnly) return '';

  // Déjà préfixé par l'indicatif configuré (ex. 221771234567 avec dial +221)
  if (dialDigits && digitsOnly.startsWith(dialDigits) && digitsOnly.length > dialDigits.length + 5) {
    return `+${digitsOnly}`;
  }

  // Numéro local avec ou sans 0 de préfixe national
  const national = digitsOnly.replace(/^0+/, '');
  return dialDigits ? `+${dialDigits}${national}` : `+${national}`;
}

export function normalizeContactIdentity(
  identityType: 'phone' | 'whatsapp' | 'email' | 'social',
  rawValue: string,
  instanceDialCode: string
): string {
  if (identityType === 'phone' || identityType === 'whatsapp') {
    return normalizePhoneNumber(rawValue, instanceDialCode);
  }
  return rawValue.trim().toLowerCase();
}
