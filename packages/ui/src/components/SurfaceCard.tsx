import type { CSSProperties, ReactNode } from 'react';

export interface SurfaceCardProps {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}

export function SurfaceCard({ title, subtitle, children }: SurfaceCardProps) {
  const style: CSSProperties = {
    backgroundColor: 'var(--tchoply-surface-card)',
    border: '1px solid var(--tchoply-border-subtle)',
    borderRadius: 'var(--tchoply-radius-lg)',
    boxShadow: 'var(--tchoply-shadow-sm)',
    padding: '1.25rem'
  };

  return (
    <section style={style}>
      {(title || subtitle) && (
        <header style={{ marginBottom: '0.875rem' }}>
          {title && (
            <h2
              style={{
                margin: 0,
                fontSize: '1.05rem',
                fontWeight: 600,
                color: 'var(--tchoply-ink-primary)'
              }}
            >
              {title}
            </h2>
          )}
          {subtitle && (
            <p
              style={{
                margin: '0.25rem 0 0',
                fontSize: '0.875rem',
                color: 'var(--tchoply-ink-secondary)'
              }}
            >
              {subtitle}
            </p>
          )}
        </header>
      )}
      {children}
    </section>
  );
}
