'use client';

import * as React from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronRight,
  Info,
  LogOut,
  Menu,
  Settings,
  User as UserIcon
} from 'lucide-react';
import { cn } from '../lib/utils';
import { Avatar, AvatarFallback } from '../primitives/controls';
import { Dialog, DialogTitle, SheetContent } from '../primitives/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '../primitives/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '../primitives/popover';
import type { StatusTone } from './StatusBadge';

export interface NavItem {
  href: string;
  label: string;
  shortLabel?: string;
  active?: boolean;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface ShellNotification {
  id: string;
  title: string;
  description?: string;
  href?: string;
  tone?: StatusTone;
}

export interface AppShellProps {
  brandName: string;
  brandSubtitle?: string;
  userLabel?: string;
  userName?: string;
  userEmail?: string;
  userRoleLabel?: string;
  adminHref?: string;
  navItems?: NavItem[];
  navGroups?: NavGroup[];
  mobileQuickItems?: NavItem[];
  breadcrumbs?: BreadcrumbItem[];
  notifications?: ShellNotification[];
  onLogout?: () => void;
  children: React.ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TC';
  if (parts.length === 1) return (parts[0] ?? 'T').slice(0, 2).toUpperCase();
  return `${(parts[0] ?? '')[0] ?? ''}${(parts[parts.length - 1] ?? '')[0] ?? ''}`.toUpperCase();
}

function BrandMark({ name, subtitle }: { name: string; subtitle?: string }) {
  return (
    <a href="/" className="flex items-center gap-2.5 no-underline group min-w-0">
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-ink-inverse font-semibold text-sm shadow-card transition-transform group-hover:scale-[1.02]"
        aria-hidden="true"
      >
        {name.trim().slice(0, 1).toUpperCase() || 'T'}
      </div>
      <div className="min-w-0">
        <span className="block truncate text-[15px] font-semibold tracking-[-0.02em] text-ink-primary">
          {name}
        </span>
        {subtitle ? (
          <span className="block truncate text-[11px] font-medium text-ink-muted">
            {subtitle}
          </span>
        ) : null}
      </div>
    </a>
  );
}

function SidebarNav({
  groups,
  onNavigate
}: {
  groups: NavGroup[];
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {groups
        .filter((g) => g.items.length > 0)
        .map((group) => (
          <div key={group.id}>
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              {group.label}
            </p>
            <ul className="m-0 list-none space-y-0.5 p-0">
              {group.items.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={item.active ? 'page' : undefined}
                    className={cn(
                      'relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors no-underline',
                      item.active
                        ? 'bg-brand-soft font-semibold text-brand-strong'
                        : 'font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink-primary'
                    )}
                  >
                    {item.active ? (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand"
                        aria-hidden="true"
                      />
                    ) : null}
                    {item.icon ? (
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center',
                          item.active ? 'text-brand' : 'text-ink-muted'
                        )}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    ) : null}
                    <span className="truncate flex-1">{item.label}</span>
                    {item.badge !== undefined && item.badge !== 0 ? (
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                          item.active
                            ? 'bg-brand text-ink-inverse'
                            : 'bg-surface-muted text-ink-secondary'
                        )}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </nav>
  );
}

/**
 * Coque SaaS moderne et responsive Tchoply (UX/UI v0.3 §3.2) :
 * - Navigation latérale regroupée par activités sur desktop
 * - Fil d'Ariane, centre de notifications et menu profil dans la barre supérieure
 * - Tiroir mobile + barre inférieure compacte avec libellés visibles sur petit écran
 */
export function AppShell({
  brandName,
  brandSubtitle = 'Espace opérationnel',
  userLabel,
  userName,
  userEmail,
  userRoleLabel,
  adminHref,
  navItems = [],
  navGroups,
  mobileQuickItems,
  breadcrumbs = [],
  notifications = [],
  onLogout,
  children
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const resolvedGroups: NavGroup[] = React.useMemo(() => {
    if (navGroups && navGroups.length > 0) return navGroups;
    return [{ id: 'main', label: 'Navigation', items: navItems }];
  }, [navGroups, navItems]);

  const allItems = React.useMemo(
    () => resolvedGroups.flatMap((g) => g.items),
    [resolvedGroups]
  );

  const bottomItems = React.useMemo(() => {
    if (mobileQuickItems && mobileQuickItems.length > 0) {
      return mobileQuickItems.slice(0, 4);
    }
    return allItems.slice(0, 4);
  }, [mobileQuickItems, allItems]);

  const displayName = userName ?? userLabel ?? 'Utilisateur';
  const initials = getInitials(displayName);

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-canvas text-ink-primary">
      {/* Navigation latérale desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-line-subtle bg-surface sticky top-0 h-screen">
        <div className="flex h-14 items-center border-b border-line-subtle px-4">
          <BrandMark name={brandName} subtitle={brandSubtitle} />
        </div>
        <SidebarNav groups={resolvedGroups} />
        <div className="border-t border-line-subtle px-4 py-3 text-xs text-ink-muted">
          <span className="font-medium text-ink-secondary">{brandName}</span>
          <span className="mx-1.5">·</span>
          <span>Instance dédiée</span>
        </div>
      </aside>

      {/* Tiroir mobile (Radix Dialog Sheet) */}
      <Dialog open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="p-0 lg:hidden">
          <DialogTitle className="sr-only">Navigation {brandName}</DialogTitle>
          <div className="flex h-14 items-center border-b border-line-subtle px-4 pr-12">
            <BrandMark name={brandName} subtitle={brandSubtitle} />
          </div>
          <SidebarNav groups={resolvedGroups} onNavigate={() => setMobileMenuOpen(false)} />
          {onLogout ? (
            <div className="border-t border-line-subtle p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-status-danger-fg hover:bg-status-danger-bg cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Déconnexion</span>
              </button>
            </div>
          ) : null}
        </SheetContent>
      </Dialog>

      {/* Colonne principale */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barre supérieure */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line-subtle bg-surface/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu de navigation"
              className="flex h-10 w-10 items-center justify-center rounded-md border border-line-subtle bg-surface text-ink-primary hover:bg-surface-muted lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <a
              href="/"
              className="text-sm font-semibold text-ink-primary no-underline lg:hidden truncate"
            >
              {brandName}
            </a>

            {/* Fil d'Ariane */}
            {breadcrumbs.length > 0 ? (
              <nav aria-label="Fil d’Ariane" className="hidden sm:flex items-center gap-1.5 text-sm min-w-0">
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={`${crumb.label}-${idx}`}>
                      {idx > 0 ? (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                      ) : null}
                      {crumb.href && !isLast ? (
                        <a
                          href={crumb.href}
                          className="truncate text-ink-secondary hover:text-ink-primary no-underline transition-colors"
                        >
                          {crumb.label}
                        </a>
                      ) : (
                        <span
                          className={cn(
                            'truncate',
                            isLast ? 'font-medium text-ink-primary' : 'text-ink-secondary'
                          )}
                          aria-current={isLast ? 'page' : undefined}
                        >
                          {crumb.label}
                        </span>
                      )}
                    </React.Fragment>
                  );
                })}
              </nav>
            ) : null}
          </div>

          {/* Utilitaires droite : Notifications & Profil */}
          <div className="flex shrink-0 items-center gap-2">
            {/* Notifications */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={
                    notifications.length > 0
                      ? `Notifications (${notifications.length})`
                      : 'Notifications'
                  }
                  className="relative flex h-9 w-9 items-center justify-center rounded-md border border-line-subtle bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink-primary cursor-pointer"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {notifications.length > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-status-danger-fg px-1 text-[10px] font-semibold text-ink-inverse tabular-nums">
                      {notifications.length > 9 ? '9+' : notifications.length}
                    </span>
                  ) : null}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="flex items-center justify-between border-b border-line-subtle px-3.5 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    Notifications
                  </span>
                  {notifications.length > 0 ? (
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-primary tabular-nums">
                      {notifications.length}
                    </span>
                  ) : null}
                </div>
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center">
                    <CheckCircle2 className="mx-auto h-6 w-6 text-status-success-fg" aria-hidden="true" />
                    <p className="mt-2 text-sm font-medium text-ink-primary">Tout est à jour</p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      Aucune alerte opérationnelle en attente sur votre périmètre.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-72 divide-y divide-line-subtle overflow-y-auto">
                    {notifications.map((notif) => {
                      const content = (
                        <div className="flex items-start gap-2.5 px-3.5 py-3 transition-colors hover:bg-surface-subtle">
                          {notif.tone === 'danger' || notif.tone === 'warning' ? (
                            <AlertTriangle
                              className={cn(
                                'mt-0.5 h-4 w-4 shrink-0',
                                notif.tone === 'danger'
                                  ? 'text-status-danger-fg'
                                  : 'text-status-warning-fg'
                              )}
                              aria-hidden="true"
                            />
                          ) : (
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-info-fg" aria-hidden="true" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-ink-primary">{notif.title}</p>
                            {notif.description ? (
                              <p className="mt-0.5 text-xs text-ink-secondary">{notif.description}</p>
                            ) : null}
                          </div>
                        </div>
                      );
                      return notif.href ? (
                        <a key={notif.id} href={notif.href} className="block no-underline">
                          {content}
                        </a>
                      ) : (
                        <div key={notif.id}>{content}</div>
                      );
                    })}
                  </div>
                )}
              </PopoverContent>
            </Popover>

            {/* Menu Profil */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Menu du profil utilisateur"
                  className="flex items-center gap-2.5 rounded-md border border-line-subtle bg-surface py-1 pl-1.5 pr-2.5 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  <Avatar className="h-7 w-7">
                    <AvatarFallback className="text-[11px]">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="hidden sm:block max-w-[11rem]">
                    <p className="truncate text-xs font-semibold leading-tight text-ink-primary">
                      {displayName}
                    </p>
                    {userRoleLabel ? (
                      <p className="truncate text-[11px] leading-tight text-ink-secondary">
                        {userRoleLabel}
                      </p>
                    ) : null}
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-0.5">
                    <p className="text-sm font-semibold text-ink-primary">{displayName}</p>
                    {userEmail ? (
                      <p className="truncate text-xs text-ink-secondary">{userEmail}</p>
                    ) : null}
                    {userRoleLabel ? (
                      <p className="pt-1 text-[11px] font-medium text-brand">{userRoleLabel}</p>
                    ) : null}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href="/" className="no-underline">
                    <UserIcon aria-hidden="true" />
                    <span>Mon espace</span>
                  </a>
                </DropdownMenuItem>
                {adminHref ? (
                  <DropdownMenuItem asChild>
                    <a href={adminHref} className="no-underline">
                      <Settings aria-hidden="true" />
                      <span>Paramètres d’instance</span>
                    </a>
                  </DropdownMenuItem>
                ) : null}
                {onLogout ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={onLogout}>
                      <LogOut aria-hidden="true" />
                      <span>Déconnexion</span>
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Contenu principal */}
        <main className="mx-auto w-full max-w-[84rem] flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Barre inférieure mobile compacte avec libellés visibles (UX/UI §3.2) */}
      {bottomItems.length > 0 ? (
        <nav
          aria-label="Accès rapide mobile"
          className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-line-subtle bg-surface/95 backdrop-blur-sm lg:hidden"
        >
          {bottomItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={cn(
                'flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium no-underline transition-colors',
                item.active ? 'text-brand font-semibold' : 'text-ink-secondary'
              )}
            >
              {item.icon ? (
                <span className="flex h-5 w-5 items-center justify-center" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              <span className="truncate max-w-[5rem]">{item.shortLabel ?? item.label}</span>
            </a>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
