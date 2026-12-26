import type { CSSProperties } from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  marker?: string;
}

const DEFAULT_MARKERS: Record<StatusTone, string> = {
  success: '✓',
  warning: '!',
  danger: '×',
  info: 'i',
  neutral: '•'
};

/**
 * Badge d'état accessible : ne véhicule jamais un état par la couleur seule
 * (marqueur explicite + libellé textuel — UX/UI v0.3 §10 critère 11).
 */
export function StatusBadge({ tone, label, marker }: StatusBadgeProps) {
  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.375rem',
    padding: '0.2rem 0.625rem',
    borderRadius: '9999px',
    fontSize: '0.8125rem',
    fontWeight: 600,
    lineHeight: 1.25,
    backgroundColor: `var(--tchoply-status-${tone}-bg)`,
    color: `var(--tchoply-status-${tone}-fg)`,
    border: `1px solid var(--tchoply-status-${tone}-border)`
  };

  return (
    <span style={style} role="status">
      <span aria-hidden="true">{marker ?? DEFAULT_MARKERS[tone]}</span>
      <span>{label}</span>
    </span>
  );
}
