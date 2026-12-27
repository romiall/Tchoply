import type { ReactNode } from 'react';

export interface NavItem {
  href: string;
  label: string;
  active?: boolean;
}

export interface AppShellProps {
  brandName: string;
  userLabel?: string;
  navItems: NavItem[];
  onLogout?: () => void;
  children: ReactNode;
}

/**
 * Coque responsive du back-office Tchoply (US-02.04, UX/UI v0.3 §4).
 * S'adapte aux rôles et aux modules activés sur l'instance.
 */
export function AppShell({
  brandName,
  userLabel,
  navItems,
  onLogout,
  children
}: AppShellProps) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header
        style={{
          backgroundColor: 'var(--tchoply-surface-card)',
          borderBottom: '1px solid var(--tchoply-border-subtle)',
          padding: '0.75rem 1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <a
            href="/"
            style={{
              fontWeight: 700,
              fontSize: '1.1rem',
              color: 'var(--tchoply-brand-accent)',
              textDecoration: 'none'
            }}
          >
            {brandName}
          </a>
          <nav aria-label="Navigation principale" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  textDecoration: 'none',
                  fontSize: '0.9rem',
                  fontWeight: item.active ? 600 : 500,
                  backgroundColor: item.active ? 'var(--tchoply-brand-accent-soft)' : 'transparent',
                  color: item.active ? 'var(--tchoply-brand-accent)' : 'var(--tchoply-ink-primary)'
                }}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {userLabel && (
            <span style={{ fontSize: '0.85rem', color: 'var(--tchoply-ink-secondary)' }}>
              {userLabel}
            </span>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: 'var(--tchoply-radius-sm)',
                border: '1px solid var(--tchoply-border-strong)',
                backgroundColor: 'var(--tchoply-surface-card)',
                color: 'var(--tchoply-ink-primary)',
                cursor: 'pointer',
                fontSize: '0.85rem'
              }}
            >
              Déconnexion
            </button>
          )}
        </div>
      </header>

      <main
        style={{
          flex: 1,
          width: '100%',
          maxWidth: '76rem',
          margin: '0 auto',
          padding: '1.5rem 1.25rem'
        }}
      >
        {children}
      </main>
    </div>
  );
}
