'use client';

import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, CircleDot, Info } from 'lucide-react';
import { cn } from '../lib/utils';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  marker?: string;
  icon?: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-status-success-bg text-status-success-fg border-status-success-border',
  warning: 'bg-status-warning-bg text-status-warning-fg border-status-warning-border',
  danger: 'bg-status-danger-bg text-status-danger-fg border-status-danger-border',
  info: 'bg-status-info-bg text-status-info-fg border-status-info-border',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border'
};

function DefaultToneIcon({ tone }: { tone: StatusTone }) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'danger':
      return <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'info':
      return <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <CircleDot className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
}

/**
 * Badge d'état accessible : ne véhicule jamais un état par la couleur seule
 * (icône/marqueur explicite + libellé textuel — UX/UI v0.3 §10 critère 11).
 */
export function StatusBadge({ tone, label, marker, icon, className }: StatusBadgeProps) {
  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 whitespace-nowrap',
        TONE_CLASSES[tone],
        className
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {icon}
        </span>
      ) : marker ? (
        <span aria-hidden="true">{marker}</span>
      ) : (
        <DefaultToneIcon tone={tone} />
      )}
      <span>{label}</span>
    </span>
  );
}
