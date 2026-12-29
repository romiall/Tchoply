'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, MapPin, Navigation, RefreshCw, Send, XCircle } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface DeliveryMissionOption {
  id: string;
  missionNumber: string;
  status: string;
  deliveryAddress: string | null;
}

interface RouteStopRow {
  id: string;
  missionId: string;
  sequenceOrder: number;
  latitude: number;
  longitude: number;
  label: string;
  distanceFromPrevKm: number;
  etaMinutesFromStart: number;
}

interface DeliveryRouteRow {
  id: string;
  routeNumber: string;
  courierUserId: string | null;
  plannedDate: string;
  status: 'draft' | 'optimized' | 'dispatched' | 'completed' | 'cancelled';
  totalDistanceKm: number;
  estimatedDurationMin: number;
  stops: RouteStopRow[];
}

interface StopDraft {
  missionId: string;
  label: string;
  latitude: string;
  longitude: string;
}

function routeStatusMeta(status: DeliveryRouteRow['status']): { label: string; tone: StatusTone } {
  switch (status) {
    case 'completed':
      return { label: 'Clôturée', tone: 'success' };
    case 'dispatched':
      return { label: 'Expédiée', tone: 'info' };
    case 'optimized':
      return { label: 'Optimisée', tone: 'warning' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'danger' };
    default:
      return { label: 'Brouillon', tone: 'neutral' };
  }
}

export default function RouteOptimizationPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [routes, setRoutes] = useState<DeliveryRouteRow[]>([]);
  const [missions, setMissions] = useState<DeliveryMissionOption[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [depotLat, setDepotLat] = useState('4.0483');
  const [depotLng, setDepotLng] = useState('9.7043');
  const [maxStops, setMaxStops] = useState('8');
  const [avgSpeed, setAvgSpeed] = useState('25');
  const [stopDrafts, setStopDrafts] = useState<StopDraft[]>([]);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [rts, msns] = await Promise.all([
        apiRequest<DeliveryRouteRow[]>('/api/v1/routes'),
        apiRequest<DeliveryMissionOption[]>('/api/v1/deliveries/missions')
      ]);
      setRoutes(rts);
      const openMissions = msns.filter((m) => ['planned', 'assigned'].includes(m.status));
      setMissions(openMissions);
      setStopDrafts((prev) =>
        prev.length > 0
          ? prev
          : openMissions.slice(0, 5).map((m, idx) => ({
              missionId: m.id,
              label: m.deliveryAddress ?? m.missionNumber,
              latitude: (4.05 + idx * 0.015).toFixed(4),
              longitude: (9.71 + (idx % 2 === 0 ? 0.02 : -0.015) * (idx + 1)).toFixed(4)
            }))
      );
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement optimisation de tournées.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOptimize = async (e: FormEvent) => {
    e.preventDefault();
    if (stopDrafts.length === 0) return;
    setFeedback(null);
    try {
      const res = await apiRequest<{
        summary: {
          routesCount: number;
          totalBeforeDistanceKm: number;
          totalAfterDistanceKm: number;
          totalSavedPct: number;
        };
      }>('/api/v1/routes/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plannedDate: new Date().toISOString(),
          depotLat: Number(depotLat),
          depotLng: Number(depotLng),
          maxStopsPerRoute: Number(maxStops) || 10,
          averageSpeedKmh: Number(avgSpeed) || 25,
          stops: stopDrafts.map((s) => ({
            missionId: s.missionId,
            label: s.label,
            latitude: Number(s.latitude),
            longitude: Number(s.longitude)
          }))
        })
      });
      setFeedback({
        tone: 'success',
        text: `${res.summary.routesCount} tournée(s) optimisée(s) : ${res.summary.totalBeforeDistanceKm} km → ${res.summary.totalAfterDistanceKm} km (gain ${res.summary.totalSavedPct}%).`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de l’optimisation.'
      });
    }
  };

  const handleTransition = async (id: string, action: 'dispatch' | 'complete' | 'cancel') => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/routes/${id}/${action}`, { method: 'POST' });
      setFeedback({ tone: 'success', text: `Tournée mise à jour (${action}).` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Transition impossible.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M11_ROUTE_OPTIMIZATION"
      requiredPermissions={['deliveries:optimize:all', 'deliveries:manage:all']}
    >
      <PageHeader
        title="Optimisation algorithmique des tournées"
        subtitle="Calcul géodésique Haversine + plus proche voisin + décroisement 2-opt et découpage multi-livreurs."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert tone={feedback.tone} title="Tournées" onDismiss={() => setFeedback(null)}>
            {feedback.text}
          </InlineAlert>
        ) : null}

        <SurfaceCard
          title="Calculer une tournée optimisée"
          subtitle={`${missions.length} mission(s) planifiée(s)/assignée(s) disponible(s)`}
        >
          <form onSubmit={(e) => void handleOptimize(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="dep-lat">Latitude dépôt</Label>
                <Input id="dep-lat" type="number" step="0.0001" value={depotLat} onChange={(e) => setDepotLat(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dep-lng">Longitude dépôt</Label>
                <Input id="dep-lng" type="number" step="0.0001" value={depotLng} onChange={(e) => setDepotLng(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="max-st">Arrêts max / tournée</Label>
                <Input id="max-st" type="number" min={1} max={50} value={maxStops} onChange={(e) => setMaxStops(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="avg-sp">Vitesse moy. (km/h)</Label>
                <Input id="avg-sp" type="number" min={5} max={100} value={avgSpeed} onChange={(e) => setAvgSpeed(e.target.value)} />
              </div>
            </div>

            {stopDrafts.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-ink-secondary">
                  Points GPS des missions incluses ({stopDrafts.length}) :
                </p>
                {stopDrafts.map((st, idx) => (
                  <div key={st.missionId} className="grid gap-2 md:grid-cols-4 items-center">
                    <div className="md:col-span-2 text-xs font-medium text-ink-primary flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-brand-primary shrink-0" aria-hidden="true" />
                      <span className="truncate">{st.label}</span>
                    </div>
                    <Input
                      aria-label={`Latitude arrêt ${idx + 1}`}
                      type="number"
                      step="0.0001"
                      value={st.latitude}
                      onChange={(e) =>
                        setStopDrafts((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, latitude: e.target.value } : row))
                        )
                      }
                    />
                    <Input
                      aria-label={`Longitude arrêt ${idx + 1}`}
                      type="number"
                      step="0.0001"
                      value={st.longitude}
                      onChange={(e) =>
                        setStopDrafts((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, longitude: e.target.value } : row))
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Créez d’abord des missions de livraison depuis l’écran Livraisons pour lancer l’optimisation 2-opt.
              </p>
            )}

            <Button type="submit" disabled={stopDrafts.length === 0}>
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Optimiser les tournées (Haversine + 2-opt)
            </Button>
          </form>
        </SurfaceCard>

        <SurfaceCard title={`Tournées enregistrées (${routes.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={routes}
            rowKey={(r) => r.id}
            emptyTitle="Aucune tournée calculée"
            emptyDescription="Lancez une optimisation ci-dessus pour séquencer les arrêts et réduire la distance parcourue."
            columns={[
              {
                key: 'num',
                header: 'Tournée',
                render: (r) => (
                  <div>
                    <div className="font-mono font-semibold text-ink-primary">{r.routeNumber}</div>
                    <div className="text-xs text-ink-secondary">{formatDateTime(r.plannedDate)}</div>
                  </div>
                )
              },
              {
                key: 'metrics',
                header: 'Distance & Durée',
                render: (r) => (
                  <div className="text-xs tabular-nums">
                    <span className="font-semibold text-ink-primary">{r.totalDistanceKm} km</span> · ~{r.estimatedDurationMin} min
                    <div className="text-ink-muted">{r.stops.length} arrêt(s) séquencé(s)</div>
                  </div>
                )
              },
              {
                key: 'seq',
                header: 'Ordre optimisé',
                render: (r) => (
                  <div className="text-xs text-ink-secondary max-w-xs truncate">
                    {r.stops.map((s) => `${s.sequenceOrder}. ${s.label} (+${s.distanceFromPrevKm}km)`).join(' → ')}
                  </div>
                )
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => {
                  const meta = routeStatusMeta(r.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex flex-wrap gap-1.5">
                    {r.status === 'optimized' ? (
                      <>
                        <Button size="sm" onClick={() => void handleTransition(r.id, 'dispatch')}>
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          Expédier
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void handleTransition(r.id, 'cancel')}>
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Annuler
                        </Button>
                      </>
                    ) : null}
                    {r.status === 'dispatched' ? (
                      <Button size="sm" onClick={() => void handleTransition(r.id, 'complete')}>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Clôturer
                      </Button>
                    ) : null}
                  </div>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
