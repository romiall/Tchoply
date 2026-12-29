import type { ReactNode } from 'react';
import { cn } from '../lib/utils';
import { Skeleton } from '../primitives/controls';

export interface StatCardProps {
  label: string;
  value?: ReactNode;
  helper?: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  loading?: boolean;
  href?: string;
  className?: string;
}

/**
 * Tuile KPI sobre avec chiffres tabulaires et squelette de chargement (aucun 0 provisoire — UX/UI §4.2).
 */
export function StatCard({
  label,
  value,
  helper,
  icon,
  badge,
  loading = false,
  href,
  className
}: StatCardProps) {
  const inner = (
    <div
      className={cn(
        'flex h-full flex-col justify-between rounded-lg border border-line-subtle bg-surface p-4 shadow-card transition-colors',
        href ? 'hover:border-brand-border hover:bg-surface-subtle/40' : undefined,
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-ink-secondary">{label}</span>
        {icon ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-muted text-ink-secondary">
            {icon}
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        {loading ? (
          <Skeleton className="h-7 w-28" />
        ) : (
          <div className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary tabular-nums">
            {value}
          </div>
        )}
      </div>

      {(helper || badge) ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle/70 pt-2.5 text-xs text-ink-secondary">
          <div className="min-w-0">{loading ? <Skeleton className="h-4 w-24" /> : helper}</div>
          {!loading && badge ? badge : null}
        </div>
      ) : null}
    </div>
  );

  if (href) {
    return (
      <a href={href} className="block no-underline">
        {inner}
      </a>
    );
  }
  return inner;
}
