import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

export interface FilterBarProps {
  children: ReactNode;
  className?: string;
}

export function FilterBar({ children, className }: FilterBarProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2.5 rounded-lg border border-line-subtle bg-surface p-3 shadow-card',
        className
      )}
    >
      {children}
    </div>
  );
}
