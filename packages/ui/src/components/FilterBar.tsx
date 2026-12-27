import type { ReactNode } from 'react';

export interface FilterBarProps {
  children: ReactNode;
}

export function FilterBar({ children }: FilterBarProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '0.75rem',
        marginBottom: '1rem',
        padding: '0.75rem',
        backgroundColor: 'var(--tchoply-surface-muted)',
        borderRadius: 'var(--tchoply-radius-md)',
        border: '1px solid var(--tchoply-border-subtle)'
      }}
    >
      {children}
    </div>
  );
}
