'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppShell, InlineAlert, SurfaceCard, type NavItem } from '@tchoply/ui';
import { useSession } from '@/lib/session-provider';

interface BackofficeFrameProps {
  requiredPermissions?: string[];
  requiredModule?: string;
  children: ReactNode;
}

/**
 * Enveloppe adaptative par rôle et activation de module (US-02.04, UX/UI §10 critère 1).
 * Masque les menus inaccessibles et bloque les accès directs par URL sans fuite de données.
 */
export function BackofficeFrame({
  requiredPermissions,
  requiredModule,
  children
}: BackofficeFrameProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, actor, bootstrap, logout } = useSession();

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  if (loading) {
    return (
      <main style={{ maxWidth: '52rem', margin: '3rem auto', padding: '1rem' }}>
        <InlineAlert tone="info" title="Chargement de la session…">
          Vérification des accès de votre instance {bootstrap.displayName}.
        </InlineAlert>
      </main>
    );
  }

  if (!actor) {
    return (
      <main style={{ maxWidth: '36rem', margin: '3rem auto', padding: '1rem' }}>
        <SurfaceCard title="Connexion requise" subtitle={bootstrap.displayName}>
          <p style={{ marginTop: 0, fontSize: '0.9rem', color: 'var(--tchoply-ink-secondary)' }}>
            Votre session n’est pas active. Connectez-vous pour accéder à cet espace.
          </p>
          <a
            href="/login"
            style={{
              display: 'inline-block',
              padding: '0.5rem 1rem',
              borderRadius: 'var(--tchoply-radius-sm)',
              backgroundColor: 'var(--tchoply-brand-accent)',
              color: 'var(--tchoply-ink-inverse)',
              textDecoration: 'none',
              fontWeight: 600
            }}
          >
            Aller à la connexion
          </a>
        </SurfaceCard>
      </main>
    );
  }

  const permSet = new Set(actor.permissions);
  const enabledModules = new Set(bootstrap.enabledModules);

  const navItems: NavItem[] = [];
  navItems.push({ href: '/', label: 'Accueil', active: pathname === '/' });

  if (
    enabledModules.has('M13') &&
    (permSet.has('reports:view:all') ||
      permSet.has('orders:view:all') ||
      permSet.has('orders:view:assigned_only') ||
      permSet.has('stocks:view:all') ||
      permSet.has('deliveries:view:all') ||
      permSet.has('finances:view:all'))
  ) {
    navItems.push({
      href: '/rapports',
      label: 'Tableau de bord',
      active: pathname.startsWith('/rapports')
    });
  }
  if (
    enabledModules.has('M07') &&
    (permSet.has('conversations:view:all') || permSet.has('conversations:view:assigned_only'))
  ) {
    navItems.push({
      href: '/discussions',
      label: 'Discussions',
      active: pathname.startsWith('/discussions')
    });
  }
  if (
    enabledModules.has('M03') &&
    (permSet.has('crm:view:all') || permSet.has('crm:view:assigned_only'))
  ) {
    navItems.push({
      href: '/commercial/contacts',
      label: 'Contacts',
      active: pathname.startsWith('/commercial/contacts')
    });
    navItems.push({
      href: '/commercial/pipeline',
      label: 'Pipeline',
      active: pathname.startsWith('/commercial/pipeline')
    });
  }
  if (
    enabledModules.has('M06') &&
    (permSet.has('orders:view:all') || permSet.has('orders:view:assigned_only'))
  ) {
    navItems.push({
      href: '/commandes',
      label: 'Commandes',
      active: pathname.startsWith('/commandes')
    });
  }
  if (
    enabledModules.has('M06_QUOTES') &&
    (permSet.has('orders:view:all') || permSet.has('orders:view:assigned_only'))
  ) {
    navItems.push({
      href: '/devis',
      label: 'Devis',
      active: pathname.startsWith('/devis')
    });
  }
  if (enabledModules.has('M04') && permSet.has('catalog:view:all')) {
    navItems.push({ href: '/catalogue', label: 'Catalogue', active: pathname.startsWith('/catalogue') });
  }
  if (enabledModules.has('M05') && permSet.has('stocks:view:all')) {
    navItems.push({ href: '/stocks', label: 'Stocks', active: pathname.startsWith('/stocks') });
  }
  if (
    enabledModules.has('M11') &&
    (permSet.has('deliveries:view:all') || permSet.has('deliveries:manage:all'))
  ) {
    navItems.push({
      href: '/livraisons',
      label: 'Livraisons',
      active: pathname.startsWith('/livraisons')
    });
  }
  if (
    enabledModules.has('M11') &&
    (permSet.has('deliveries:execute:own') || permSet.has('deliveries:manage:all'))
  ) {
    navItems.push({
      href: '/terrain',
      label: 'PWA Terrain',
      active: pathname.startsWith('/terrain')
    });
  }
  if (
    enabledModules.has('M12') &&
    (permSet.has('finances:view:all') || permSet.has('finances:validate:all'))
  ) {
    navItems.push({
      href: '/finances',
      label: 'Finances & Caisse',
      active: pathname.startsWith('/finances')
    });
  }
  if (
    enabledModules.has('M10') &&
    (permSet.has('automations:manage:all') || permSet.has('admin:view:all'))
  ) {
    navItems.push({
      href: '/automatisations',
      label: 'Automatisations',
      active: pathname.startsWith('/automatisations')
    });
  }
  if (
    enabledModules.has('M10_CAMPAIGNS') &&
    (permSet.has('automations:manage:all') || permSet.has('admin:view:all'))
  ) {
    navItems.push({
      href: '/campagnes',
      label: 'Campagnes',
      active: pathname.startsWith('/campagnes')
    });
  }
  if (
    enabledModules.has('M09') &&
    (permSet.has('ai:manage:all') || permSet.has('ai:view_costs:all'))
  ) {
    navItems.push({
      href: '/administration/ia',
      label: 'Admin IA',
      active: pathname.startsWith('/administration/ia')
    });
  }
  if (
    enabledModules.has('M14') &&
    (permSet.has('imports:execute:all') || permSet.has('reports:export:all'))
  ) {
    navItems.push({
      href: '/imports-exports',
      label: 'Imports & Exports',
      active: pathname.startsWith('/imports-exports')
    });
  }
  if (permSet.has('admin:view:all') || permSet.has('admin:manage:all')) {
    navItems.push({
      href: '/administration',
      label: 'Administration',
      active: pathname === '/administration'
    });
  }
  if (permSet.has('audit:view:all') || permSet.has('audit:view:finance')) {
    navItems.push({
      href: '/administration/audit',
      label: 'Journal d’audit',
      active: pathname.startsWith('/administration/audit')
    });
  }

  const moduleAllowed = !requiredModule || enabledModules.has(requiredModule);
  const permissionAllowed =
    !requiredPermissions ||
    requiredPermissions.length === 0 ||
    requiredPermissions.some((code) => permSet.has(code));

  return (
    <AppShell
      brandName={bootstrap.displayName}
      userLabel={`${actor.fullName} (${actor.roleCodes.join(', ')})`}
      navItems={navItems}
      onLogout={() => void handleLogout()}
    >
      {!moduleAllowed || !permissionAllowed ? (
        <InlineAlert tone="danger" title="Accès refusé (403)">
          {!moduleAllowed
            ? 'Ce module est désactivé sur votre instance.'
            : 'Votre rôle ne dispose pas des permissions nécessaires pour consulter cet écran.'}
        </InlineAlert>
      ) : (
        children
      )}
    </AppShell>
  );
}
