'use client';

import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../lib/utils';
import type { StatusTone } from './StatusBadge';

export interface InlineAlertProps {
  tone: StatusTone;
  title: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

const ALERT_CLASSES: Record<StatusTone, string> = {
  success: 'bg-status-success-bg text-status-success-fg border-status-success-border',
  warning: 'bg-status-warning-bg text-status-warning-fg border-status-warning-border',
  danger: 'bg-status-danger-bg text-status-danger-fg border-status-danger-border',
  info: 'bg-status-info-bg text-status-info-fg border-status-info-border',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border'
};

function AlertIcon({ tone }: { tone: StatusTone }) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'danger':
      return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
    default:
      return <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function InlineAlert({ tone, title, children, onDismiss, className }: InlineAlertProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        ALERT_CLASSES[tone],
        className
      )}
    >
      <AlertIcon tone={tone} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-snug">{title}</p>
        {children ? <div className="mt-1 text-sm opacity-95 leading-relaxed">{children}</div> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fermer l’alerte"
          className="rounded-sm p-1 opacity-75 transition-opacity hover:opacity-100 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
