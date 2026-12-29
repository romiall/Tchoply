'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Boxes,
  Download,
  RefreshCw,
  ShoppingBag,
  Truck,
  Wallet
} from 'lucide-react';
import {
  Button,
  InlineAlert,
  MoneyValue,
  PageHeader,
  Skeleton,
  StatCard,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface DashboardResponse {
  computedAtUtc: string;
  period: { from: string; to: string };
  currencyCode: string;
  currencyExponent: number;
  currencySymbol: string;
  definitions: Record<string, string>;
  commercial?: {
    scope: string;
    contactsCount: number;
    totalOrdersCount: number;
    confirmedOrdersCount: number;
    deliveredOrdersCount: number;
    cancelledOrdersCount: number;
    confirmedRevenueMinor: number;
  };
  stocks?: {
    trackedBalanceLines: number;
    lowStockAlertsCount: number;
    activeReservationsCount: number;
  };
  deliveries?: {
    totalMissions: number;
    plannedOrAssignedCount: number;
    inTransitCount: number;
    deliveredCount: number;
    failedOrRescheduledCount: number;
    openSyncConflictsCount: number;
  };
  finances?: {
    declaredPendingMinor: number;
    verifiedCollectedMinor: number;
    validatedRefundsMinor: number;
    pendingRemittancesCount: number;
    openDiscrepanciesCount: number;
    openDiscrepanciesNetMinor: number;
  };
  ai?: {
    totalCalls: number;
    totalEstimatedCostMinor: number;
    fallbackCount: number;
    cancelledByTakeoverCount: number;
  };
}

interface MarginsResponse {
  currencyCode: string;
  currencyExponent: number;
  currencySymbol: string;
  hasUnknownCosts: boolean;
  unknownCostLinesCount: number;
  knownGrossMarginMinor: number;
  validatedExpensesMinor: number;
  netOperatingResultMinor: number;
  netOperatingStatus: 'complete' | 'partial_unknown_costs';
  byProduct: Array<{
    sku: string;
    productName: string;
    revenueMinor: number;
    grossMarginMinor: number | null;
    marginStatus: 'known' | 'unknown';
  }>;
}

const DEFINITION_LABELS: Record<string, string> = {
  confirmedRevenueMinor: 'Chiffre d’affaires confirmé',
  verifiedCollectedMinor: 'Encaissements vérifiés',
  declaredPendingMinor: 'Encaissements déclarés (en attente)',
  lowStockAlertsCount: 'Alertes de stock bas',
  openSyncConflictsCount: 'Conflits terrain ouverts',
  openDiscrepanciesCount: 'Écarts de caisse ouverts'
};

export default function RapportsPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [margins, setMargins] = useState<MarginsResponse | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const expensesEnabled = bootstrap.enabledModules.includes('M12_EXPENSES');
  const advExportsEnabled = bootstrap.enabledModules.includes('M13_EXPORTS_ADV');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const canSeeMargins =
        expensesEnabled && (actor?.permissions.includes('catalog:view_cost:all') ?? false);
      const [res, m] = await Promise.all([
        apiRequest<DashboardResponse>('/api/v1/reports/dashboard'),
        canSeeMargins
          ? apiRequest<MarginsResponse>('/api/v1/reports/margins').catch(() => null)
          : Promise.resolve(null)
      ]);
      setData(res);
      setMargins(m);
    } catch {
      setError('Impossible de charger les indicateurs du tableau de bord.');
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest, expensesEnabled]);

  const handleAnalyticalExport = async (
    dataset: 'orders' | 'stocks' | 'deliveries' | 'finances',
    format: 'xlsx' | 'pdf'
  ) => {
    setExportNotice(null);
    setError(null);
    const key = `${dataset}-${format}`;
    setExportingKey(key);
    try {
      const res = await apiRequest<{ job: { id: string }; rowCount: number }>(
        '/api/v1/exports/analytical',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataset, format })
        }
      );
      setExportNotice(
        `Export ${format.toUpperCase()} généré (${res.rowCount} ligne(s)). Disponible au téléchargement dans Imports & Exports.`
      );
    } catch {
      setError('Export analytique refusé ou non autorisé pour ce jeu de données.');
    } finally {
      setExportingKey(null);
    }
  };

  useEffect(() => {
    if (actor) void loadDashboard();
  }, [actor, loadDashboard]);

  return (
    <BackofficeFrame
      requiredModule="M13"
      requiredPermissions={[
        'reports:view:all',
        'orders:view:all',
        'orders:view:assigned_only',
        'stocks:view:all',
        'deliveries:view:all',
        'finances:view:all'
      ]}
    >
      <PageHeader
        title="Tableau de bord"
        subtitle={
          data
            ? `Données calculées le ${formatDateTime(data.computedAtUtc)} · Devise ${data.currencyCode}`
            : 'Indicateurs vérifiés sur le périmètre autorisé par votre rôle.'
        }
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadDashboard()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      {error ? (
        <div className="mb-5">
          <InlineAlert tone="danger" title="Erreur de chargement" onDismiss={() => setError(null)}>
            {error}
          </InlineAlert>
        </div>
      ) : null}

      {/* US-13.01 / UX/UI §4.2 : squelettes dédiés, jamais de zéros provisoires */}
      {loading || !data ? (
        <div className="space-y-5" aria-busy="true">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Rangée de KPIs synthétiques (strictement les métriques réelles autorisées) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.commercial ? (
              <StatCard
                label="Ventes confirmées"
                href="/commandes"
                icon={<ShoppingBag className="h-4 w-4" />}
                value={
                  <MoneyValue
                    amountMinor={data.commercial.confirmedRevenueMinor}
                    exponent={data.currencyExponent}
                    currencySymbol={data.currencySymbol}
                  />
                }
                helper={`${data.commercial.confirmedOrdersCount} confirmée(s) · ${data.commercial.deliveredOrdersCount} livrée(s)`}
                badge={
                  <StatusBadge
                    tone="info"
                    label={data.commercial.scope === 'all' ? 'Périmètre global' : 'Mon périmètre'}
                  />
                }
              />
            ) : null}

            {data.finances ? (
              <StatCard
                label="Encaissements vérifiés"
                href="/finances"
                icon={<Wallet className="h-4 w-4" />}
                value={
                  <MoneyValue
                    amountMinor={data.finances.verifiedCollectedMinor}
                    exponent={data.currencyExponent}
                    currencySymbol={data.currencySymbol}
                    tone="verified"
                  />
                }
                helper="Paiements contrôlés uniquement"
                badge={
                  <StatusBadge
                    tone="warning"
                    label={`Déclarés : ${data.finances.declaredPendingMinor > 0 ? 'en attente' : '0'}`}
                  />
                }
              />
            ) : null}

            {data.stocks ? (
              <StatCard
                label="Alertes stock"
                href="/stocks"
                icon={<Boxes className="h-4 w-4" />}
                value={data.stocks.lowStockAlertsCount}
                helper={`${data.stocks.trackedBalanceLines} ligne(s) · ${data.stocks.activeReservationsCount} réservation(s)`}
                badge={
                  <StatusBadge
                    tone={data.stocks.lowStockAlertsCount > 0 ? 'warning' : 'success'}
                    label={data.stocks.lowStockAlertsCount > 0 ? 'À surveiller' : 'Normal'}
                  />
                }
              />
            ) : null}

            {data.deliveries ? (
              <StatCard
                label="Missions de livraison"
                href="/livraisons"
                icon={<Truck className="h-4 w-4" />}
                value={data.deliveries.totalMissions}
                helper={`${data.deliveries.inTransitCount} en tournée · ${data.deliveries.deliveredCount} livrée(s)`}
                badge={
                  data.deliveries.openSyncConflictsCount > 0 ? (
                    <StatusBadge
                      tone="danger"
                      label={`${data.deliveries.openSyncConflictsCount} conflit(s)`}
                    />
                  ) : (
                    <StatusBadge tone="success" label="Synchronisé" />
                  )
                }
              />
            ) : null}
          </div>

          {/* Détails par domaine autorisé */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {data.commercial ? (
              <SurfaceCard
                title="Activité commerciale"
                subtitle="Commandes et base contacts sur la période"
                action={
                  <Button asChild variant="ghost" size="sm">
                    <a href="/commandes">
                      Voir commandes
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                }
              >
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Total commandes</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.commercial.totalOrdersCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Contacts actifs</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.commercial.contactsCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Commandes livrées</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.commercial.deliveredOrdersCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Commandes annulées</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.commercial.cancelledOrdersCount}
                    </dd>
                  </div>
                </dl>
              </SurfaceCard>
            ) : null}

            {data.finances ? (
              <SurfaceCard
                title="Finances & Caisse"
                subtitle="Distinction stricte entre montants déclarés et vérifiés"
                action={
                  <Button asChild variant="ghost" size="sm">
                    <a href="/finances">
                      Ouvrir finances
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                }
              >
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md bg-status-success-bg/50 p-3 border border-status-success-border">
                    <dt className="text-xs text-status-success-fg font-medium">Paiements vérifiés</dt>
                    <dd className="mt-1 text-lg font-semibold">
                      <MoneyValue
                        amountMinor={data.finances.verifiedCollectedMinor}
                        exponent={data.currencyExponent}
                        currencySymbol={data.currencySymbol}
                        tone="verified"
                      />
                    </dd>
                  </div>
                  <div className="rounded-md bg-status-warning-bg/60 p-3 border border-status-warning-border">
                    <dt className="text-xs text-status-warning-fg font-medium">
                      Déclarés (non vérifiés)
                    </dt>
                    <dd className="mt-1 text-lg font-semibold">
                      <MoneyValue
                        amountMinor={data.finances.declaredPendingMinor}
                        exponent={data.currencyExponent}
                        currencySymbol={data.currencySymbol}
                        tone="declared"
                      />
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Remises en attente</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.finances.pendingRemittancesCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Écarts de caisse ouverts</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.finances.openDiscrepanciesCount}
                    </dd>
                  </div>
                </dl>
              </SurfaceCard>
            ) : null}

            {data.deliveries ? (
              <SurfaceCard
                title="Livraisons & Terrain"
                subtitle="Suivi des tournées et incidents"
                action={
                  <Button asChild variant="ghost" size="sm">
                    <a href="/livraisons">
                      Voir missions
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                }
              >
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Planifiées / Affectées</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.deliveries.plannedOrAssignedCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">En tournée</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.deliveries.inTransitCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Échecs / Reports</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.deliveries.failedOrRescheduledCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Conflits de synchronisation</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.deliveries.openSyncConflictsCount}
                    </dd>
                  </div>
                </dl>
              </SurfaceCard>
            ) : null}

            {data.ai ? (
              <SurfaceCard
                title="Gouvernance & Coûts IA"
                subtitle="Suivi des appels et reprises humaines"
                action={
                  <Button asChild variant="ghost" size="sm">
                    <a href="/administration/ia">
                      Gérer l’IA
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                }
              >
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary flex items-center gap-1.5">
                      <Bot className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                      Appels sur la période
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.ai.totalCalls}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Coût estimé</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      <MoneyValue
                        amountMinor={data.ai.totalEstimatedCostMinor}
                        exponent={data.currencyExponent}
                        currencySymbol={data.currencySymbol}
                      />
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Bascules repli</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.ai.fallbackCount}
                    </dd>
                  </div>
                  <div className="rounded-md bg-surface-subtle p-3 border border-line-subtle">
                    <dt className="text-xs text-ink-secondary">Annulés (reprise humaine)</dt>
                    <dd className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {data.ai.cancelledByTakeoverCount}
                    </dd>
                  </div>
                </dl>
              </SurfaceCard>
            ) : null}
          </div>

          {/* Marges et résultat opérationnel (si module activé) */}
          {margins ? (
            <SurfaceCard
              title="Marges et résultat net opérationnel"
              subtitle={
                margins.hasUnknownCosts
                  ? `${margins.unknownCostLinesCount} ligne(s) sans coût d’achat renseigné (exclues du calcul plutôt que forcées à 0).`
                  : 'Couverture complète des coûts d’achat sur la période.'
              }
              action={
                margins.hasUnknownCosts ? (
                  <StatusBadge
                    tone="warning"
                    icon={<AlertTriangle className="h-3.5 w-3.5" />}
                    label="Calcul partiel"
                  />
                ) : (
                  <StatusBadge tone="success" label="Complet" />
                )
              }
            >
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
                <div className="rounded-md bg-surface-subtle p-3.5 border border-line-subtle">
                  <dt className="text-xs text-ink-secondary">Marge brute connue</dt>
                  <dd className="mt-1 text-xl font-semibold">
                    <MoneyValue
                      amountMinor={margins.knownGrossMarginMinor}
                      exponent={margins.currencyExponent}
                      currencySymbol={margins.currencySymbol}
                    />
                  </dd>
                </div>
                <div className="rounded-md bg-surface-subtle p-3.5 border border-line-subtle">
                  <dt className="text-xs text-ink-secondary">Dépenses validées</dt>
                  <dd className="mt-1 text-xl font-semibold">
                    <MoneyValue
                      amountMinor={margins.validatedExpensesMinor}
                      exponent={margins.currencyExponent}
                      currencySymbol={margins.currencySymbol}
                    />
                  </dd>
                </div>
                <div className="rounded-md bg-surface-subtle p-3.5 border border-line-subtle">
                  <dt className="text-xs text-ink-secondary">Résultat net opérationnel</dt>
                  <dd className="mt-1 text-xl font-semibold">
                    <MoneyValue
                      amountMinor={margins.netOperatingResultMinor}
                      exponent={margins.currencyExponent}
                      currencySymbol={margins.currencySymbol}
                      tone={margins.netOperatingResultMinor >= 0 ? 'verified' : 'discrepancy'}
                    />
                  </dd>
                </div>
              </dl>
            </SurfaceCard>
          ) : null}

          {/* Exports analytiques si activés */}
          {advExportsEnabled ? (
            <SurfaceCard
              title="Exports analytiques"
              subtitle="Génération asynchrone filtrée selon les permissions de votre rôle."
            >
              {exportNotice ? (
                <div className="mb-4">
                  <InlineAlert tone="success" title="Export prêt" onDismiss={() => setExportNotice(null)}>
                    {exportNotice}
                  </InlineAlert>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { ds: 'orders', fmt: 'xlsx', label: 'Commandes (.xlsx)' },
                    { ds: 'orders', fmt: 'pdf', label: 'Commandes (.pdf)' },
                    { ds: 'stocks', fmt: 'xlsx', label: 'Stocks (.xlsx)' },
                    { ds: 'finances', fmt: 'pdf', label: 'Finances (.pdf)' }
                  ] as const
                ).map((item) => (
                  <Button
                    key={`${item.ds}-${item.fmt}`}
                    variant="outline"
                    size="sm"
                    loading={exportingKey === `${item.ds}-${item.fmt}`}
                    onClick={() => void handleAnalyticalExport(item.ds, item.fmt)}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.label}
                  </Button>
                ))}
              </div>
            </SurfaceCard>
          ) : null}

          {/* Règles de calcul des indicateurs */}
          <SurfaceCard
            title="Règles de calcul des indicateurs"
            subtitle="Transparence des périmètres et statuts pris en compte."
          >
            <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-sm">
              {Object.entries(data.definitions).map(([k, desc]) => (
                <div key={k} className="rounded-md bg-surface-subtle px-3.5 py-2.5 border border-line-subtle">
                  <dt className="text-xs font-semibold text-ink-primary">
                    {DEFINITION_LABELS[k] ?? k}
                  </dt>
                  <dd className="mt-0.5 text-xs text-ink-secondary">{desc}</dd>
                </div>
              ))}
            </dl>
          </SurfaceCard>
        </div>
      )}
    </BackofficeFrame>
  );
}
