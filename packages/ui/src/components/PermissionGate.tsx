import type { ReactNode } from 'react';

export interface PermissionGateProps {
  actorPermissions: ReadonlyArray<string>;
  anyOf: ReadonlyArray<string>;
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Masque conditionnel d'éléments d'interface selon les permissions de l'acteur.
 * Ne remplace jamais le contrôle RBAC serveur (UX/UI v0.3 §10 critère 1).
 */
export function PermissionGate({
  actorPermissions,
  anyOf,
  fallback = null,
  children
}: PermissionGateProps) {
  const permSet = new Set(actorPermissions);
  const allowed = anyOf.some((code) => permSet.has(code));
  return <>{allowed ? children : fallback}</>;
}
