import type { CSSProperties, ReactNode } from 'react';
import type { StatusTone } from './StatusBadge';

export interface InlineAlertProps {
  tone: StatusTone;
  title: string;
  children?: ReactNode;
}

export function InlineAlert({ tone, title, children }: InlineAlertProps) {
  const style: CSSProperties = {
    padding: '0.875rem 1rem',
    borderRadius: 'var(--tchoply-radius-md)',
    backgroundColor: `var(--tchoply-status-${tone}-bg)`,
    color: `var(--tchoply-status-${tone}-fg)`,
    border: `1px solid var(--tchoply-status-${tone}-border)`,
    fontSize: '0.9rem'
  };

  return (
    <div style={style} role={tone === 'danger' ? 'alert' : 'status'}>
      <strong style={{ display: 'block', marginBottom: children ? '0.25rem' : 0 }}>{title}</strong>
      {children}
    </div>
  );
}
