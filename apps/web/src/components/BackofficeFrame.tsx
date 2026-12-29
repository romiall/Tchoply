'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowDownUp,
  BarChart3,
  BookOpen,
  Bot,
  Boxes,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Home,
  Kanban,
  Lock,
  Megaphone,
  MessageSquare,
  Navigation,
  Package,
  Plug,
  Server,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Zap
} from 'lucide-react';
import {
  AppShell,
  Button,
  InlineAlert,
  Skeleton,
  SurfaceCard,
  type BreadcrumbItem,
  type NavGroup,
  type NavItem,
  type ShellNotification
} from '@tchoply/ui';
import {
  formatRoleList,
  sanitizeBrandName,
  sanitizeUserName
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface BackofficeFrameProps {
  requiredPermissions?: string[];
  requiredModule?: string;
  children: ReactNode;
}

interface DashboardAlertSnapshot {
  stocks?: { lowStockAlertsCount: number };
  deliveries?: { openSyncConflictsCount: number; failedOrRescheduledCount: number };
  finances?: { pendingRemittancesCount: number; openDiscrepanciesCount: number };
}

function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  if (pathname === '/') return [{ label: 'Accueil' }];

  const map: Record<string, BreadcrumbItem[]> = {
    '/rapports': [{ label: 'Accueil', href: '/' }, { label: 'Tableau de bord' }],
    '/discussions': [{ label: 'Accueil', href: '/' }, { label: 'Relation client' }, { label: 'Discussions' }],
    '/commercial/contacts': [{ label: 'Accueil', href: '/' }, { label: 'Relation client' }, { label: 'Contacts' }],
    '/commercial/pipeline': [{ label: 'Accueil', href: '/' }, { label: 'Relation client' }, { label: 'Pipeline' }],
    '/commandes': [{ label: 'Accueil', href: '/' }, { label: 'Ventes & Stocks' }, { label: 'Commandes' }],
    '/devis': [{ label: 'Accueil', href: '/' }, { label: 'Ventes & Stocks' }, { label: 'Devis' }],
    '/catalogue': [{ label: 'Accueil', href: '/' }, { label: 'Ventes & Stocks' }, { label: 'Catalogue' }],
    '/stocks': [{ label: 'Accueil', href: '/' }, { label: 'Ventes & Stocks' }, { label: 'Stocks' }],
    '/stocks/transferts': [
      { label: 'Accueil', href: '/' },
      { label: 'Ventes & Stocks' },
      { label: 'Stocks', href: '/stocks' },
      { label: 'Transferts' }
    ],
    '/achats': [{ label: 'Accueil', href: '/' }, { label: 'Ventes & Stocks' }, { label: 'Achats' }],
    '/livraisons': [{ label: 'Accueil', href: '/' }, { label: 'Opérations' }, { label: 'Livraisons' }],
    '/livraisons/tournees': [
      { label: 'Accueil', href: '/' },
      { label: 'Opérations' },
      { label: 'Livraisons', href: '/livraisons' },
      { label: 'Tournées optimisées' }
    ],
    '/terrain': [{ label: 'Accueil', href: '/' }, { label: 'Opérations' }, { label: 'Terrain' }],
    '/finances': [{ label: 'Accueil', href: '/' }, { label: 'Opérations' }, { label: 'Finances & Caisse' }],
    '/paiements-en-ligne': [{ label: 'Accueil', href: '/' }, { label: 'Opérations' }, { label: 'Paiements en ligne' }],
    '/comptabilite': [{ label: 'Accueil', href: '/' }, { label: 'Opérations' }, { label: 'Comptabilité & ERP' }],
    '/devises': [{ label: 'Accueil', href: '/' }, { label: 'Opérations' }, { label: 'Multi-devises' }],
    '/analytique-predictive': [{ label: 'Accueil', href: '/' }, { label: 'Pilotage' }, { label: 'Analytique prédictive' }],
    '/automatisations': [{ label: 'Accueil', href: '/' }, { label: 'Croissance' }, { label: 'Automatisations' }],
    '/campagnes': [{ label: 'Accueil', href: '/' }, { label: 'Croissance' }, { label: 'Campagnes' }],
    '/canaux': [{ label: 'Accueil', href: '/' }, { label: 'Administration' }, { label: 'Canaux' }],
    '/extensions': [{ label: 'Accueil', href: '/' }, { label: 'Administration' }, { label: 'Extensions & Webhooks' }],
    '/control-plane': [{ label: 'Accueil', href: '/' }, { label: 'Administration' }, { label: 'Control Plane Flotte' }],
    '/imports-exports': [{ label: 'Accueil', href: '/' }, { label: 'Système' }, { label: 'Imports & Exports' }],
    '/administration': [{ label: 'Accueil', href: '/' }, { label: 'Administration' }, { label: 'Paramètres' }],
    '/administration/ia': [
      { label: 'Accueil', href: '/' },
      { label: 'Administration', href: '/administration' },
      { label: 'Gouvernance IA' }
    ],
    '/administration/audit': [
      { label: 'Accueil', href: '/' },
      { label: 'Administration', href: '/administration' },
      { label: 'Journal d’audit' }
    ]
  };

  return map[pathname] ?? [{ label: 'Accueil', href: '/' }, { label: pathname.replace('/', '') }];
}

/**
 * Enveloppe adaptative par rôle et activation de module (US-02.04, UX/UI §3.2 & §10).
 * Masque les modules inaccessibles, bloque les accès directs sans fuite de données
 * et regroupe la navigation par activités métier.
 */
export function BackofficeFrame({
  requiredPermissions,
  requiredModule,
  children
}: BackofficeFrameProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, actor, bootstrap, logout, apiRequest } = useSession();
  const [notifications, setNotifications] = useState<ShellNotification[]>([]);

  const brandName = sanitizeBrandName(bootstrap.displayName);

  const canReadDashboardAlerts = useMemo(() => {
    if (!actor) return false;
    if (!bootstrap.enabledModules.includes('M13')) return false;
    const perms = new Set(actor.permissions);
    return (
      perms.has('reports:view:all') ||
      perms.has('stocks:view:all') ||
      perms.has('deliveries:view:all') ||
      perms.has('finances:view:all')
    );
  }, [actor, bootstrap.enabledModules]);

  useEffect(() => {
    if (!canReadDashboardAlerts) {
      setNotifications([]);
      return;
    }
    let cancelled = false;
    void apiRequest<DashboardAlertSnapshot>('/api/v1/reports/dashboard')
      .then((snap) => {
        if (cancelled) return;
        const list: ShellNotification[] = [];
        if (snap.stocks && snap.stocks.lowStockAlertsCount > 0) {
          list.push({
            id: 'low-stock',
            title: `${snap.stocks.lowStockAlertsCount} alerte(s) de stock bas`,
            description: 'Des articles sont passés sous leur seuil d’alerte.',
            href: '/stocks',
            tone: 'warning'
          });
        }
        if (snap.deliveries && snap.deliveries.openSyncConflictsCount > 0) {
          list.push({
            id: 'sync-conflicts',
            title: `${snap.deliveries.openSyncConflictsCount} conflit(s) terrain à arbitrer`,
            description: 'Des saisies hors-ligne nécessitent une décision logistique.',
            href: '/livraisons',
            tone: 'danger'
          });
        }
        if (snap.finances && snap.finances.openDiscrepanciesCount > 0) {
          list.push({
            id: 'cash-discrepancies',
            title: `${snap.finances.openDiscrepanciesCount} écart(s) de caisse ouverts`,
            description: 'Des écarts de remise attendent une clôture comptable.',
            href: '/finances',
            tone: 'danger'
          });
        }
        if (snap.finances && snap.finances.pendingRemittancesCount > 0) {
          list.push({
            id: 'pending-remittances',
            title: `${snap.finances.pendingRemittancesCount} remise(s) en attente`,
            description: 'Des remises de caisse soumises sont à contrôler.',
            href: '/finances',
            tone: 'info'
          });
        }
        setNotifications(list);
      })
      .catch(() => {
        if (!cancelled) setNotifications([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canReadDashboardAlerts, apiRequest]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-line-subtle bg-surface p-6 shadow-card">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <Skeleton className="h-20 w-full" />
          <p className="text-xs text-ink-secondary">
            Vérification de votre session sur {brandName}…
          </p>
        </div>
      </div>
    );
  }

  if (!actor) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
        <div className="w-full max-w-md">
          <SurfaceCard
            title="Connexion requise"
            subtitle={brandName}
          >
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-md bg-surface-subtle p-3 text-sm text-ink-secondary border border-line-subtle">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                <p>
                  Votre session n’est pas active ou a expiré. Connectez-vous pour accéder à votre espace de travail.
                </p>
              </div>
              <Button asChild className="w-full">
                <a href="/login">Se connecter</a>
              </Button>
            </div>
          </SurfaceCard>
        </div>
      </main>
    );
  }

  const permSet = new Set(actor.permissions);
  const enabledModules = new Set(bootstrap.enabledModules);

  const pilotageItems: NavItem[] = [
    {
      href: '/',
      label: 'Accueil',
      shortLabel: 'Accueil',
      active: pathname === '/',
      icon: <Home className="h-4 w-4" />
    }
  ];

  if (
    enabledModules.has('M13') &&
    (permSet.has('reports:view:all') ||
      permSet.has('orders:view:all') ||
      permSet.has('orders:view:assigned_only') ||
      permSet.has('stocks:view:all') ||
      permSet.has('deliveries:view:all') ||
      permSet.has('finances:view:all'))
  ) {
    pilotageItems.push({
      href: '/rapports',
      label: 'Tableau de bord',
      shortLabel: 'Pilotage',
      active: pathname.startsWith('/rapports'),
      icon: <BarChart3 className="h-4 w-4" />
    });
  }

  if (
    enabledModules.has('M13_PREDICTIVE_ANALYTICS') &&
    (permSet.has('analytics:predictive:view') || permSet.has('reporting:view:all'))
  ) {
    pilotageItems.push({
      href: '/analytique-predictive',
      label: 'Analytique prédictive',
      shortLabel: 'Prédictif',
      active: pathname.startsWith('/analytique-predictive'),
      icon: <TrendingUp className="h-4 w-4" />
    });
  }

  const relationItems: NavItem[] = [];
  if (
    enabledModules.has('M07') &&
    (permSet.has('conversations:view:all') || permSet.has('conversations:view:assigned_only'))
  ) {
    relationItems.push({
      href: '/discussions',
      label: 'Discussions',
      shortLabel: 'Messages',
      active: pathname.startsWith('/discussions'),
      icon: <MessageSquare className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M03') &&
    (permSet.has('crm:view:all') || permSet.has('crm:view:assigned_only'))
  ) {
    relationItems.push({
      href: '/commercial/contacts',
      label: 'Contacts',
      shortLabel: 'Contacts',
      active: pathname.startsWith('/commercial/contacts'),
      icon: <Users className="h-4 w-4" />
    });
    relationItems.push({
      href: '/commercial/pipeline',
      label: 'Pipeline',
      shortLabel: 'Pipeline',
      active: pathname.startsWith('/commercial/pipeline'),
      icon: <Kanban className="h-4 w-4" />
    });
  }

  const commerceItems: NavItem[] = [];
  if (
    enabledModules.has('M06') &&
    (permSet.has('orders:view:all') || permSet.has('orders:view:assigned_only'))
  ) {
    commerceItems.push({
      href: '/commandes',
      label: 'Commandes',
      shortLabel: 'Commandes',
      active: pathname.startsWith('/commandes'),
      icon: <ShoppingBag className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M06_QUOTES') &&
    (permSet.has('orders:view:all') || permSet.has('orders:view:assigned_only'))
  ) {
    commerceItems.push({
      href: '/devis',
      label: 'Devis',
      shortLabel: 'Devis',
      active: pathname.startsWith('/devis'),
      icon: <FileText className="h-4 w-4" />
    });
  }
  if (enabledModules.has('M04') && permSet.has('catalog:view:all')) {
    commerceItems.push({
      href: '/catalogue',
      label: 'Catalogue',
      shortLabel: 'Catalogue',
      active: pathname.startsWith('/catalogue'),
      icon: <Package className="h-4 w-4" />
    });
  }
  if (enabledModules.has('M05') && permSet.has('stocks:view:all')) {
    commerceItems.push({
      href: '/stocks',
      label: 'Stocks',
      shortLabel: 'Stocks',
      active: pathname === '/stocks',
      icon: <Boxes className="h-4 w-4" />
    });
  }
  if (enabledModules.has('M05_TRANSFERS') && permSet.has('stocks:view:all')) {
    commerceItems.push({
      href: '/stocks/transferts',
      label: 'Transferts stock',
      shortLabel: 'Transferts',
      active: pathname.startsWith('/stocks/transferts'),
      icon: <ArrowDownUp className="h-4 w-4" />
    });
  }
  if (enabledModules.has('M16_PROCUREMENT') && permSet.has('procurement:view:all')) {
    commerceItems.push({
      href: '/achats',
      label: 'Achats & Fournisseurs',
      shortLabel: 'Achats',
      active: pathname.startsWith('/achats'),
      icon: <ShoppingBag className="h-4 w-4" />
    });
  }

  const operationsItems: NavItem[] = [];
  if (
    enabledModules.has('M11') &&
    (permSet.has('deliveries:view:all') || permSet.has('deliveries:manage:all'))
  ) {
    operationsItems.push({
      href: '/livraisons',
      label: 'Livraisons',
      shortLabel: 'Livraisons',
      active: pathname === '/livraisons',
      icon: <Truck className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M11_ROUTE_OPTIMIZATION') &&
    (permSet.has('deliveries:optimize:all') || permSet.has('deliveries:manage:all'))
  ) {
    operationsItems.push({
      href: '/livraisons/tournees',
      label: 'Tournées optimisées',
      shortLabel: 'Tournées',
      active: pathname.startsWith('/livraisons/tournees'),
      icon: <Navigation className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M11') &&
    (permSet.has('deliveries:execute:own') || permSet.has('deliveries:manage:all'))
  ) {
    operationsItems.push({
      href: '/terrain',
      label: 'Espace livreur',
      shortLabel: 'Terrain',
      active: pathname.startsWith('/terrain'),
      icon: <Smartphone className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M12') &&
    (permSet.has('finances:view:all') || permSet.has('finances:validate:all'))
  ) {
    operationsItems.push({
      href: '/finances',
      label: 'Finances & Caisse',
      shortLabel: 'Finances',
      active: pathname.startsWith('/finances'),
      icon: <Wallet className="h-4 w-4" />
    });
  }

  if (
    enabledModules.has('M12_PAYMENT_GATEWAYS') &&
    (permSet.has('payments:gateways:manage') || permSet.has('finances:view:all'))
  ) {
    operationsItems.push({
      href: '/paiements-en-ligne',
      label: 'Paiements en ligne',
      shortLabel: 'Paiements',
      active: pathname.startsWith('/paiements-en-ligne'),
      icon: <CreditCard className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M18_ACCOUNTING') &&
    (permSet.has('accounting:view:all') || permSet.has('accounting:manage:all'))
  ) {
    operationsItems.push({
      href: '/comptabilite',
      label: 'Comptabilité & ERP',
      shortLabel: 'Compta',
      active: pathname.startsWith('/comptabilite'),
      icon: <BookOpen className="h-4 w-4" />
    });
  }

  if (
    enabledModules.has('M17_MULTICURRENCY') &&
    (permSet.has('finances:view:all') || permSet.has('admin:view:all'))
  ) {
    operationsItems.push({
      href: '/devises',
      label: 'Multi-devises',
      shortLabel: 'Devises',
      active: pathname.startsWith('/devises'),
      icon: <FileSpreadsheet className="h-4 w-4" />
    });
  }

  const growthItems: NavItem[] = [];
  if (
    enabledModules.has('M10') &&
    (permSet.has('automations:manage:all') || permSet.has('admin:view:all'))
  ) {
    growthItems.push({
      href: '/automatisations',
      label: 'Automatisations',
      shortLabel: 'Auto',
      active: pathname.startsWith('/automatisations'),
      icon: <Zap className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M10_CAMPAIGNS') &&
    (permSet.has('automations:manage:all') || permSet.has('admin:view:all'))
  ) {
    growthItems.push({
      href: '/campagnes',
      label: 'Campagnes',
      shortLabel: 'Campagnes',
      active: pathname.startsWith('/campagnes'),
      icon: <Megaphone className="h-4 w-4" />
    });
  }

  const adminItems: NavItem[] = [];
  if (
    enabledModules.has('M14') &&
    (permSet.has('imports:execute:all') || permSet.has('reports:export:all'))
  ) {
    adminItems.push({
      href: '/imports-exports',
      label: 'Imports & Exports',
      shortLabel: 'Imports',
      active: pathname.startsWith('/imports-exports'),
      icon: <ArrowDownUp className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M08_OMNICHANNEL') &&
    (permSet.has('admin:view:all') || permSet.has('admin:manage:all'))
  ) {
    adminItems.push({
      href: '/canaux',
      label: 'Canaux omnicanaux',
      shortLabel: 'Canaux',
      active: pathname.startsWith('/canaux'),
      icon: <MessageSquare className="h-4 w-4" />
    });
  }
  if (enabledModules.has('M19_EXTENSIONS') && permSet.has('extensions:manage:all')) {
    adminItems.push({
      href: '/extensions',
      label: 'Extensions & Webhooks',
      shortLabel: 'Extensions',
      active: pathname.startsWith('/extensions'),
      icon: <Plug className="h-4 w-4" />
    });
  }
  if (enabledModules.has('M20_CONTROL_PLANE') && permSet.has('control_plane:manage:all')) {
    adminItems.push({
      href: '/control-plane',
      label: 'Control Plane Flotte',
      shortLabel: 'Flotte',
      active: pathname.startsWith('/control-plane'),
      icon: <Server className="h-4 w-4" />
    });
  }
  if (permSet.has('admin:view:all') || permSet.has('admin:manage:all')) {
    adminItems.push({
      href: '/administration',
      label: 'Paramètres',
      shortLabel: 'Admin',
      active: pathname === '/administration',
      icon: <Settings className="h-4 w-4" />
    });
  }
  if (
    enabledModules.has('M09') &&
    (permSet.has('ai:manage:all') || permSet.has('ai:view_costs:all'))
  ) {
    adminItems.push({
      href: '/administration/ia',
      label: 'Gouvernance IA',
      shortLabel: 'IA',
      active: pathname.startsWith('/administration/ia'),
      icon: <Bot className="h-4 w-4" />
    });
  }
  if (permSet.has('audit:view:all') || permSet.has('audit:view:finance')) {
    adminItems.push({
      href: '/administration/audit',
      label: 'Journal d’audit',
      shortLabel: 'Audit',
      active: pathname.startsWith('/administration/audit'),
      icon: <ShieldCheck className="h-4 w-4" />
    });
  }

  const navGroups: NavGroup[] = [
    { id: 'pilotage', label: 'Pilotage', items: pilotageItems },
    { id: 'relation', label: 'Relation client', items: relationItems },
    { id: 'commerce', label: 'Ventes & Stocks', items: commerceItems },
    { id: 'operations', label: 'Opérations & Finance', items: operationsItems },
    { id: 'growth', label: 'Croissance', items: growthItems },
    { id: 'system', label: 'Administration', items: adminItems }
  ].filter((g) => g.items.length > 0);

  // Destinations rapides mobile adaptées au profil utilisateur (UX/UI §3.2)
  const allAccessible = navGroups.flatMap((g) => g.items);
  const preferredOrder = actor.roleCodes.includes('courier')
    ? ['/terrain', '/']
    : actor.roleCodes.includes('accountant')
      ? ['/rapports', '/finances', '/commandes', '/administration/audit']
      : actor.roleCodes.includes('stock_manager')
        ? ['/stocks', '/commandes', '/catalogue', '/rapports']
        : actor.roleCodes.includes('logistics_manager')
          ? ['/livraisons', '/commandes', '/terrain', '/rapports']
          : ['/rapports', '/discussions', '/commandes', '/commercial/contacts'];

  const mobileQuickItems: NavItem[] = [];
  for (const href of preferredOrder) {
    const match = allAccessible.find((item) => item.href === href);
    if (match && mobileQuickItems.length < 4) {
      mobileQuickItems.push(match);
    }
  }
  for (const item of allAccessible) {
    if (mobileQuickItems.length >= 4) break;
    if (!mobileQuickItems.some((m) => m.href === item.href)) {
      mobileQuickItems.push(item);
    }
  }

  const moduleAllowed = !requiredModule || enabledModules.has(requiredModule);
  const permissionAllowed =
    !requiredPermissions ||
    requiredPermissions.length === 0 ||
    requiredPermissions.some((code) => permSet.has(code));

  const cleanUserName = sanitizeUserName(actor.fullName, actor.roleCodes);
  const roleLabel = formatRoleList(actor.roleCodes);
  const hasAdminAccess = permSet.has('admin:view:all') || permSet.has('admin:manage:all');

  return (
    <AppShell
      brandName={brandName}
      brandSubtitle="Gestion commerciale"
      userName={cleanUserName}
      userEmail={actor.email}
      userRoleLabel={roleLabel}
      adminHref={hasAdminAccess ? '/administration' : undefined}
      navGroups={navGroups}
      mobileQuickItems={mobileQuickItems}
      breadcrumbs={buildBreadcrumbs(pathname)}
      notifications={notifications}
      onLogout={() => void handleLogout()}
    >
      {!moduleAllowed || !permissionAllowed ? (
        <div className="mx-auto max-w-xl py-8">
          <InlineAlert tone="danger" title="Accès restreint">
            <p>
              {!moduleAllowed
                ? 'Ce module est actuellement désactivé sur votre instance.'
                : 'Votre rôle ne dispose pas des autorisations nécessaires pour consulter cet écran.'}
            </p>
            <div className="mt-4">
              <Button asChild variant="outline" size="sm">
                <a href="/">
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  Retourner à l’accueil
                </a>
              </Button>
            </div>
          </InlineAlert>
        </div>
      ) : (
        children
      )}
    </AppShell>
  );
}
