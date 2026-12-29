'use client';

import type { ReactNode } from 'react';
import { cn } from '../lib/utils';
import { Skeleton } from '../primitives/controls';
import { EmptyState } from './EmptyState';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  numeric?: boolean;
  hideOnMobile?: boolean;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  skeletonRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  onRowClick?: (row: T) => void;
  className?: string;
}

/**
 * Tableau de données lisible sur desktop + cartes empilées automatiques sur mobile (UX/UI §7.3).
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  skeletonRows = 4,
  emptyTitle = 'Aucune donnée à afficher',
  emptyDescription,
  emptyAction,
  onRowClick,
  className
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className={cn('space-y-2.5 p-4', className)} aria-busy="true" aria-label="Chargement des données">
        {Array.from({ length: skeletonRows }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-4">
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className={cn('p-4', className)}>
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      </div>
    );
  }

  return (
    <div className={cn('w-full', className)}>
      {/* Vue tableau desktop */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line-subtle bg-surface-subtle">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    'whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary',
                    col.align === 'right' ? 'text-right' : 'text-left'
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle bg-surface">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'transition-colors hover:bg-surface-subtle/80',
                  onRowClick ? 'cursor-pointer' : undefined
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-3.5 align-middle text-ink-primary',
                      col.align === 'right' ? 'text-right' : 'text-left',
                      col.numeric || col.align === 'right' ? 'tabular-nums' : undefined
                    )}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Vue cartes structurées mobile (< 768px) */}
      <div className="divide-y divide-line-subtle md:hidden">
        {rows.map((row) => {
          const visibleCols = columns.filter((col) => !col.hideOnMobile);
          return (
            <div
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'space-y-2.5 bg-surface px-4 py-3.5',
                onRowClick ? 'cursor-pointer active:bg-surface-muted' : undefined
              )}
            >
              {visibleCols.map((col, idx) => (
                <div
                  key={col.key}
                  className={cn(
                    'flex items-start justify-between gap-3 text-sm',
                    idx === 0 ? 'pb-1 border-b border-line-subtle/70' : undefined
                  )}
                >
                  <span className="shrink-0 text-xs font-medium text-ink-secondary">
                    {col.header}
                  </span>
                  <div
                    className={cn(
                      'min-w-0 text-right text-ink-primary',
                      col.numeric || col.align === 'right' ? 'tabular-nums' : undefined,
                      idx === 0 ? 'font-semibold' : undefined
                    )}
                  >
                    {col.render(row)}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
