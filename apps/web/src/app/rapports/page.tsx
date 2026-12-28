'use client';

import { useCallback, useEffect, useState } from 'react';
import { InlineAlert, PageHeader, StatusBadge, SurfaceCard } from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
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

function formatDashAmount(amountMinor: number, exponent: number, symbol: string): string {
  const factor = 10 ** Math.max(0, exponent);
  return `${(amountMinor / factor).toFixed(Math.max(0, exponent))} ${symbol}`;
}

export default function RapportsPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardResponse>('/api/v1/reports/dashboard');
      setData(res);
    } catch {
      setError('Impossible de charger les indicateurs du tableau de bord.');
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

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
        title="Tableau de bord & Rapports essentiels"
        subtitle={
          data
            ? `Calculé le ${new Date(data.computedAtUtc).toLocaleString('fr-FR')} · Devise d’instance : ${data.currencyCode}`
            : 'Indicateurs opérationnels calculés sur les données autorisées de votre rôle'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadDashboard()}
            style={{ padding: '0.4rem 0.75rem', cursor: 'pointer' }}
          >
            Actualiser
          </button>
        }
      />

      {error && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone="danger" title="Erreur">
            {error}
          </InlineAlert>
        </div>
      )}

      {/* US-13.01 : ne jamais afficher un 0 provisoire pendant le chargement */}
      {loading || !data ? (
        <InlineAlert tone="info" title="Calcul des indicateurs en cours…">
          Agrégation des données métier autorisées pour votre profil.
        </InlineAlert>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(17rem, 1fr))',
              gap: '0.85rem'
            }}
          >
            {data.commercial && (
              <SurfaceCard
                title="Activité commerciale"
                subtitle={`Périmètre : ${data.commercial.scope === 'all' ? 'Global' : 'Affecté uniquement'}`}
              >
                <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
                  <div>
                    CA confirmé :{' '}
                    <strong>
                      {formatDashAmount(
                        data.commercial.confirmedRevenueMinor,
                        data.currencyExponent,
                        data.currencySymbol
                      )}
                    </strong>
                  </div>
                  <div>Commandes confirmées : {data.commercial.confirmedOrdersCount}</div>
                  <div>Commandes livrées : {data.commercial.deliveredOrdersCount}</div>
                  <div>Contacts actifs : {data.commercial.contactsCount}</div>
                </div>
              </SurfaceCard>
            )}

            {data.stocks && (
              <SurfaceCard title="Stocks & Réservations">
                <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
                  <div>Lignes de stock suivies : {data.stocks.trackedBalanceLines}</div>
                  <div>Réservations actives : {data.stocks.activeReservationsCount}</div>
                  <div>
                    Alertes seuil bas :{' '}
                    <StatusBadge
                      label={String(data.stocks.lowStockAlertsCount)}
                      tone={data.stocks.lowStockAlertsCount > 0 ? 'warning' : 'success'}
                    />
                  </div>
                </div>
              </SurfaceCard>
            )}

            {data.deliveries && (
              <SurfaceCard title="Livraisons & Terrain">
                <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
                  <div>Total missions : {data.deliveries.totalMissions}</div>
                  <div>En tournée : {data.deliveries.inTransitCount}</div>
                  <div>Livrées : {data.deliveries.deliveredCount}</div>
                  <div>Échecs / Reports : {data.deliveries.failedOrRescheduledCount}</div>
                  <div>
                    Conflits PWA ouverts :{' '}
                    <StatusBadge
                      label={String(data.deliveries.openSyncConflictsCount)}
                      tone={data.deliveries.openSyncConflictsCount > 0 ? 'danger' : 'success'}
                    />
                  </div>
                </div>
              </SurfaceCard>
            )}

            {data.finances && (
              <SurfaceCard title="Finances opérationnelles">
                <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
                  <div>
                    Encaissements vérifiés :{' '}
                    <strong>
                      {formatDashAmount(
                        data.finances.verifiedCollectedMinor,
                        data.currencyExponent,
                        data.currencySymbol
                      )}
                    </strong>
                  </div>
                  <div>
                    Déclarés (non vérifiés) :{' '}
                    <StatusBadge
                      label={formatDashAmount(
                        data.finances.declaredPendingMinor,
                        data.currencyExponent,
                        data.currencySymbol
                      )}
                      tone="warning"
                    />
                  </div>
                  <div>Remboursements validés : {data.finances.validatedRefundsMinor}</div>
                  <div>Remises en attente : {data.finances.pendingRemittancesCount}</div>
                  <div>Écarts ouverts : {data.finances.openDiscrepanciesCount}</div>
                </div>
              </SurfaceCard>
            )}

            {data.ai && (
              <SurfaceCard title="Gouvernance & Coûts IA">
                <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
                  <div>Appels IA sur la période : {data.ai.totalCalls}</div>
                  <div>Coût estimé : {data.ai.totalEstimatedCostMinor}</div>
                  <div>Bascules fallback : {data.ai.fallbackCount}</div>
                  <div>Annulés par reprise humaine : {data.ai.cancelledByTakeoverCount}</div>
                </div>
              </SurfaceCard>
            )}
          </div>

          <SurfaceCard title="Définitions des indicateurs">
            <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem' }}>
              {Object.entries(data.definitions).map(([k, desc]) => (
                <li key={k}>
                  <code>{k}</code> : {desc}
                </li>
              ))}
            </ul>
          </SurfaceCard>
        </div>
      )}
    </BackofficeFrame>
  );
}
