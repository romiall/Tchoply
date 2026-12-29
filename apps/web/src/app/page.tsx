'use client';

import type { ReactNode } from 'react';
import {
  ArrowDownUp,
  ArrowRight,
  BarChart3,
  Bot,
  Boxes,
  Clock,
  Coins,
  FileText,
  Kanban,
  Megaphone,
  MessageSquare,
  Package,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
  Wallet,
  Zap
} from 'lucide-react';
import { PageHeader, StatusBadge, SurfaceCard } from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatRoleLabel,
  sanitizeBrandName,
  sanitizeUserName
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface WorkspaceShortcut {
  href: string;
  title: string;
  desc: string;
  moduleCode?: string;
  anyPermissions?: string[];
  icon: ReactNode;
  group: string;
}

const WORKSPACE_SHORTCUTS: WorkspaceShortcut[] = [
  {
    href: '/rapports',
    title: 'Tableau de bord',
    desc: 'Chiffre d’affaires confirmé, stocks, livraisons et indicateurs financiers.',
    moduleCode: 'M13',
    anyPermissions: ['reports:view:all', 'orders:view:all', 'orders:view:assigned_only', 'stocks:view:all', 'deliveries:view:all', 'finances:view:all'],
    icon: <BarChart3 className="h-4 w-4" />,
    group: 'Pilotage'
  },
  {
    href: '/discussions',
    title: 'Discussions WhatsApp',
    desc: 'Boîte de réception temps réel, reprise humaine immédiate et notes internes.',
    moduleCode: 'M07',
    anyPermissions: ['conversations:view:all', 'conversations:view:assigned_only'],
    icon: <MessageSquare className="h-4 w-4" />,
    group: 'Relation client'
  },
  {
    href: '/commercial/contacts',
    title: 'Contacts & CRM',
    desc: 'Fiches clients et prospects, consentements et gestion des doublons.',
    moduleCode: 'M03',
    anyPermissions: ['crm:view:all', 'crm:view:assigned_only'],
    icon: <Users className="h-4 w-4" />,
    group: 'Relation client'
  },
  {
    href: '/commercial/pipeline',
    title: 'Pipeline commercial',
    desc: 'Suivi des opportunités commerciales étape par étape.',
    moduleCode: 'M03',
    anyPermissions: ['crm:view:all', 'crm:view:assigned_only'],
    icon: <Kanban className="h-4 w-4" />,
    group: 'Relation client'
  },
  {
    href: '/commandes',
    title: 'Commandes',
    desc: 'Préparation des brouillons, confirmations avec réservation de stock et suivi.',
    moduleCode: 'M06',
    anyPermissions: ['orders:view:all', 'orders:view:assigned_only'],
    icon: <ShoppingBag className="h-4 w-4" />,
    group: 'Ventes & Stocks'
  },
  {
    href: '/devis',
    title: 'Devis',
    desc: 'Émission de devis numérotés avec validité et conversion en commande.',
    moduleCode: 'M06_QUOTES',
    anyPermissions: ['orders:view:all', 'orders:view:assigned_only'],
    icon: <FileText className="h-4 w-4" />,
    group: 'Ventes & Stocks'
  },
  {
    href: '/catalogue',
    title: 'Catalogue & Tarifs',
    desc: 'Produits, variantes, prix de vente, promotions et disponibilités.',
    moduleCode: 'M04',
    anyPermissions: ['catalog:view:all'],
    icon: <Package className="h-4 w-4" />,
    group: 'Ventes & Stocks'
  },
  {
    href: '/stocks',
    title: 'Stocks & Mouvements',
    desc: 'Quantités physiques, réservées et disponibles, alertes et journal des mouvements.',
    moduleCode: 'M05',
    anyPermissions: ['stocks:view:all'],
    icon: <Boxes className="h-4 w-4" />,
    group: 'Ventes & Stocks'
  },
  {
    href: '/livraisons',
    title: 'Livraisons',
    desc: 'Planification des missions, affectation des livreurs, preuves et conflits terrain.',
    moduleCode: 'M11',
    anyPermissions: ['deliveries:view:all', 'deliveries:manage:all'],
    icon: <Truck className="h-4 w-4" />,
    group: 'Opérations & Finance'
  },
  {
    href: '/terrain',
    title: 'Espace livreur mobile',
    desc: 'Exécution des tournées, mode hors-ligne et soumission des remises.',
    moduleCode: 'M11',
    anyPermissions: ['deliveries:execute:own', 'deliveries:manage:all'],
    icon: <Smartphone className="h-4 w-4" />,
    group: 'Opérations & Finance'
  },
  {
    href: '/finances',
    title: 'Finances & Caisse',
    desc: 'Contrôle des encaissements déclarés, paiements vérifiés et remises de caisse.',
    moduleCode: 'M12',
    anyPermissions: ['finances:view:all', 'finances:validate:all'],
    icon: <Wallet className="h-4 w-4" />,
    group: 'Opérations & Finance'
  },
  {
    href: '/automatisations',
    title: 'Automatisations',
    desc: 'Notifications événementielles, relances contrôlées et suivi d’exécution.',
    moduleCode: 'M10',
    anyPermissions: ['automations:manage:all', 'admin:view:all'],
    icon: <Zap className="h-4 w-4" />,
    group: 'Croissance'
  },
  {
    href: '/campagnes',
    title: 'Campagnes',
    desc: 'Préparation d’audiences ciblées et validation avant diffusion WhatsApp.',
    moduleCode: 'M10_CAMPAIGNS',
    anyPermissions: ['automations:manage:all', 'admin:view:all'],
    icon: <Megaphone className="h-4 w-4" />,
    group: 'Croissance'
  },
  {
    href: '/imports-exports',
    title: 'Imports & Exports',
    desc: 'Import CSV avec prévisualisation et export complet de portabilité.',
    moduleCode: 'M14',
    anyPermissions: ['imports:execute:all', 'reports:export:all'],
    icon: <ArrowDownUp className="h-4 w-4" />,
    group: 'Administration'
  },
  {
    href: '/administration/ia',
    title: 'Gouvernance IA',
    desc: 'Capacités IA actives, consignes métier versionnées et suivi budgétaire.',
    moduleCode: 'M09',
    anyPermissions: ['ai:manage:all', 'ai:view_costs:all'],
    icon: <Bot className="h-4 w-4" />,
    group: 'Administration'
  },
  {
    href: '/administration',
    title: 'Paramètres d’instance',
    desc: 'Identité entreprise, devise, utilisateurs, modules et numérotation.',
    anyPermissions: ['admin:view:all', 'admin:manage:all'],
    icon: <Settings className="h-4 w-4" />,
    group: 'Administration'
  },
  {
    href: '/administration/audit',
    title: 'Journal d’audit',
    desc: 'Historique horodaté et traçable des opérations sensibles.',
    anyPermissions: ['audit:view:all', 'audit:view:finance'],
    icon: <ShieldCheck className="h-4 w-4" />,
    group: 'Administration'
  }
];

export default function HomePage() {
  const { actor, bootstrap } = useSession();

  const brandName = sanitizeBrandName(bootstrap.displayName);
  const userName = sanitizeUserName(actor?.fullName, actor?.roleCodes ?? []);
  const permSet = new Set(actor?.permissions ?? []);
  const moduleSet = new Set(bootstrap.enabledModules);

  const visibleShortcuts = WORKSPACE_SHORTCUTS.filter((item) => {
    const modOk = !item.moduleCode || moduleSet.has(item.moduleCode);
    const permOk =
      !item.anyPermissions || item.anyPermissions.some((code) => permSet.has(code));
    return modOk && permOk;
  });

  return (
    <BackofficeFrame>
      <PageHeader
        title={`Bonjour, ${userName}`}
        subtitle={`Accédez rapidement aux modules actifs de votre espace ${brandName}.`}
      />

      <div className="space-y-6">
        {/* Bandeau de contexte session sobre */}
        <SurfaceCard>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {actor?.roleCodes.map((code) => (
                <StatusBadge key={code} tone="info" label={formatRoleLabel(code)} />
              ))}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                <Coins className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                Devise : {bootstrap.currencyCode} ({bootstrap.currencySymbol})
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                <Clock className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                Fuseau : {bootstrap.timezone}
              </span>
            </div>
            <p className="text-xs text-ink-secondary">
              {visibleShortcuts.length} espace(s) disponible(s) selon vos droits
            </p>
          </div>
        </SurfaceCard>

        {/* Grille d'accès aux modules autorisés */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleShortcuts.map((mod) => (
            <a
              key={mod.href}
              href={mod.href}
              className="group flex flex-col justify-between rounded-lg border border-line-subtle bg-surface p-5 shadow-card transition-all hover:border-brand-border hover:shadow-popover no-underline"
            >
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-brand border border-brand-border">
                    {mod.icon}
                  </span>
                  <span className="text-[11px] font-medium text-ink-muted">{mod.group}</span>
                </div>
                <h2 className="text-[15px] font-semibold text-ink-primary group-hover:text-brand-strong transition-colors">
                  {mod.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{mod.desc}</p>
              </div>
              <div className="mt-4 flex items-center gap-1 text-xs font-medium text-brand">
                <span>Ouvrir</span>
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
            </a>
          ))}
        </div>
      </div>
    </BackofficeFrame>
  );
}
