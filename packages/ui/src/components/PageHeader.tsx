import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '0.75rem',
        marginBottom: '1.25rem'
      }}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: '1.5rem', color: 'var(--tchoply-ink-primary)' }}>
          {title}
        </h1>
        {subtitle && (
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.9rem', color: 'var(--tchoply-ink-secondary)' }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}
