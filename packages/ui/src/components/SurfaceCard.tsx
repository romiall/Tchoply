import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

export interface SurfaceCardProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  noPadding?: boolean;
  className?: string;
  children: ReactNode;
}

export function SurfaceCard({
  title,
  subtitle,
  action,
  noPadding = false,
  className,
  children
}: SurfaceCardProps) {
  return (
    <section
      className={cn(
        'rounded-lg border border-line-subtle bg-surface shadow-card',
        noPadding ? 'overflow-hidden' : 'p-5',
        className
      )}
    >
      {(title || subtitle || action) ? (
        <header
          className={cn(
            'flex flex-wrap items-start justify-between gap-3',
            noPadding ? 'border-b border-line-subtle px-5 py-4' : 'mb-4'
          )}
        >
          <div className="min-w-0">
            {title ? (
              <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink-primary">
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="mt-0.5 text-sm text-ink-secondary">{subtitle}</p>
            ) : null}
          </div>
          {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}
