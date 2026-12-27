import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div
      style={{
        padding: '2rem 1.25rem',
        textAlign: 'center',
        borderRadius: 'var(--tchoply-radius-md)',
        border: '1px dashed var(--tchoply-border-strong)',
        backgroundColor: 'var(--tchoply-surface-muted)'
      }}
    >
      <p style={{ margin: 0, fontWeight: 600, color: 'var(--tchoply-ink-primary)' }}>{title}</p>
      {description && (
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: 'var(--tchoply-ink-secondary)' }}>
          {description}
        </p>
      )}
      {action && <div style={{ marginTop: '0.85rem' }}>{action}</div>}
    </div>
  );
}
