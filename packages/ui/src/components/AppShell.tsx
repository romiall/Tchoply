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
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', width: '100%' }}>
      <header
        style={{
          backgroundColor: 'var(--tchoply-surface-card)',
          borderBottom: '1px solid var(--tchoply-border-subtle)',
          width: '100%'
        }}
      >
        <div
          style={{
            maxWidth: '82rem',
            margin: '0 auto',
            padding: '0.75rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem'
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem'
            }}
          >
            <a
              href="/"
              style={{
                fontWeight: 700,
                fontSize: '1.15rem',
                color: 'var(--tchoply-brand-accent)',
                textDecoration: 'none'
              }}
            >
              {brandName}
            </a>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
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
          </div>

          <nav
            aria-label="Navigation principale"
            style={{
              display: 'flex',
              gap: '0.35rem',
              flexWrap: 'wrap',
              paddingTop: '0.4rem',
              borderTop: '1px solid var(--tchoply-border-subtle)'
            }}
          >
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                style={{
                  padding: '0.35rem 0.7rem',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  textDecoration: 'none',
                  fontSize: '0.875rem',
                  whiteSpace: 'nowrap',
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
      </header>

      <main
        style={{
          flex: 1,
          width: '100%',
          maxWidth: '82rem',
          margin: '0 auto',
          padding: '1.5rem 1.25rem'
        }}
      >
        {children}
      </main>
    </div>
  );
}
