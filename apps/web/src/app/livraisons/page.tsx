'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Plus, RefreshCw, Search, Truck } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FilterBar,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  PermissionGate,
  SearchableSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatCard,
  StatusBadge,
  SurfaceCard,
  type SearchableOption
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  getMissionStatusMeta,
  getOrderStatusMeta,
  sanitizeUserName
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface MissionRow {
  id: string;
  missionNumber: string;
  status: string;
  courierUserId: string | null;
  deliveryAddress: string | null;
  version: number;
  order: {
    id: string;
    orderNumber: string | null;
    totalMinor: number;
    currencyCode: string;
    contact: { fullName: string };
  };
  proofs: Array<{ id: string; proofType: string; codeValue: string | null }>;
  incidents: Array<{ id: string; reasonCode: string; description: string }>;
  syncConflicts: Array<{ id: string }>;
}

interface SyncConflictRow {
  id: string;
  missionId: string;
  courierUserId: string;
  expectedVersion: number;
  serverVersion: number;
  conflictReason: string;
  status: 'open' | 'resolved';
  createdAt: string;
  mission?: { missionNumber: string; status: string };
}

interface EligibleOrderLookup {
  id: string;
  orderNumber: string | null;
  status: string;
  contact: { fullName: string };
}

interface UserLookup {
  id: string;
  fullName: string;
  email: string;
  status: string;
  roles: Array<{ code: string; label: string }>;
}

const ELIGIBLE_ORDER_STATUSES = new Set(['confirmed', 'preparing', 'ready', 'delivery_issue']);

export default function LivraisonsPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [missions, setMissions] = useState<MissionRow[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflictRow[]>([]);
  const [orders, setOrders] = useState<EligibleOrderLookup[]>([]);
  const [users, setUsers] = useState<UserLookup[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  // Modal création mission (sélecteurs recherchables, zéro UUID)
  const [createOpen, setCreateOpen] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [courierId, setCourierId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const query =
        statusFilter && statusFilter !== 'all'
          ? `?status=${encodeURIComponent(statusFilter)}`
          : '';
      const canListUsers =
        (actor?.permissions.includes('admin:view:all') ?? false) ||
        (actor?.permissions.includes('admin:manage:all') ?? false);

      const [m, c, ordRes, usrRes] = await Promise.all([
        apiRequest<MissionRow[]>(`/api/v1/deliveries/missions${query}`),
        apiRequest<SyncConflictRow[]>('/api/v1/deliveries/conflicts?status=open'),
        apiRequest<{ items: EligibleOrderLookup[] }>('/api/v1/orders').catch(() => ({ items: [] })),
        canListUsers
          ? apiRequest<UserLookup[]>('/api/v1/admin/users').catch(() => [])
          : Promise.resolve([])
      ]);
      setMissions(m);
      setConflicts(c);
      setOrders(ordRes.items.filter((o) => ELIGIBLE_ORDER_STATUSES.has(o.status)));
      setUsers(usrRes.filter((u) => u.status === 'active'));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les livraisons.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest, statusFilter]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const usersById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of users) {
      map[u.id] = sanitizeUserName(
        u.fullName,
        u.roles.map((r) => r.code)
      );
    }
    return map;
  }, [users]);

  const orderOptions: SearchableOption[] = useMemo(
    () =>
      orders.map((o) => ({
        value: o.id,
        label: `${o.orderNumber ?? 'Commande'} — ${o.contact.fullName}`,
        description: `Statut : ${getOrderStatusMeta(o.status).label}`,
        badge: getOrderStatusMeta(o.status).label
      })),
    [orders]
  );

  const courierOptions: SearchableOption[] = useMemo(() => {
    const couriers = users.filter((u) =>
      u.roles.some((r) => r.code === 'courier' || r.code === 'logistics_manager')
    );
    const list = couriers.length > 0 ? couriers : users;
    return list.map((u) => ({
      value: u.id,
      label: sanitizeUserName(
        u.fullName,
        u.roles.map((r) => r.code)
      ),
      description: u.email,
      badge: u.roles[0]?.label
    }));
  }, [users]);

  const filteredMissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return missions;
    return missions.filter((m) => {
      const text = `${m.missionNumber} ${m.order.orderNumber ?? ''} ${m.order.contact.fullName} ${m.deliveryAddress ?? ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [missions, searchQuery]);

  const metrics = useMemo(() => {
    const active = missions.filter((m) => ['planned', 'assigned', 'in_transit', 'arrived'].includes(m.status)).length;
    const delivered = missions.filter((m) => m.status === 'delivered').length;
    const issues = missions.filter((m) => m.status === 'failed' || m.status === 'rescheduled').length;
    return { total: missions.length, active, delivered, issues };
  }, [missions]);

  const handleCreateMission = async (e: FormEvent) => {
    e.preventDefault();
    if (!orderId) {
      setFeedback({ tone: 'danger', text: 'Veuillez sélectionner une commande éligible.' });
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/deliveries/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          ...(courierId ? { courierUserId: courierId } : {})
        })
      });
      setOrderId('');
      setCourierId('');
      setCreateOpen(false);
      setFeedback({ tone: 'success', text: 'Mission de livraison créée.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création de la mission.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveConflict = async (
    conflictId: string,
    action: 'discard_offline' | 'acknowledge_manual'
  ) => {
    const notes = resolutionNotes[conflictId]?.trim();
    if (!notes || notes.length < 3) {
      setFeedback({
        tone: 'danger',
        text: 'Veuillez saisir un motif d’arbitrage (3 caractères minimum).'
      });
      return;
    }
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/deliveries/conflicts/${conflictId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, resolutionNotes: notes })
      });
      setFeedback({ tone: 'success', text: 'Conflit de synchronisation arbitré et journalisé.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de résolution du conflit.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M11"
      requiredPermissions={['deliveries:view:all', 'deliveries:manage:all']}
    >
      <PageHeader
        title="Livraisons"
        subtitle="Planification des missions, affectation des livreurs, preuves terrain et arbitrage des conflits hors-ligne."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['deliveries:manage:all']}>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouvelle mission
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Opération enregistrée'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Missions affichées" value={metrics.total} loading={loading} icon={<Truck className="h-4 w-4" />} />
          <StatCard label="Actives / en cours" value={metrics.active} loading={loading} icon={<Truck className="h-4 w-4" />} />
          <StatCard label="Livrées" value={metrics.delivered} loading={loading} icon={<CheckCircle2 className="h-4 w-4" />} />
          <StatCard
            label="Conflits terrain ouverts"
            value={conflicts.length}
            loading={loading}
            icon={<AlertTriangle className="h-4 w-4" />}
            badge={
              <StatusBadge
                tone={conflicts.length > 0 ? 'danger' : 'success'}
                label={conflicts.length > 0 ? 'À arbitrer' : 'Aucun conflit'}
              />
            }
          />
        </div>

        <FilterBar>
          <div className="relative flex-1 min-w-[14rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par numéro de mission, commande ou client…"
              aria-label="Rechercher une mission"
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-52">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Filtrer par statut de mission">
                <SelectValue placeholder="Tous les statuts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les statuts</SelectItem>
                <SelectItem value="planned">Planifiée</SelectItem>
                <SelectItem value="assigned">Affectée</SelectItem>
                <SelectItem value="in_transit">En tournée</SelectItem>
                <SelectItem value="arrived">Arrivé sur place</SelectItem>
                <SelectItem value="delivered">Livrée</SelectItem>
                <SelectItem value="failed">Échec livraison</SelectItem>
                <SelectItem value="rescheduled">Reportée</SelectItem>
                <SelectItem value="cancelled">Annulée</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </FilterBar>

        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={filteredMissions}
            rowKey={(r) => r.id}
            emptyTitle="Aucune mission enregistrée"
            emptyDescription="Créez une mission à partir d’une commande confirmée ou prête à livrer."
            emptyAction={
              <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['deliveries:manage:all']}>
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Nouvelle mission
                </Button>
              </PermissionGate>
            }
            columns={[
              {
                key: 'num',
                header: 'Mission',
                render: (r) => (
                  <div>
                    <span className="font-semibold text-ink-primary">{r.missionNumber}</span>
                    {r.deliveryAddress ? (
                      <span className="block max-w-xs truncate text-xs text-ink-secondary">
                        {r.deliveryAddress}
                      </span>
                    ) : null}
                  </div>
                )
              },
              {
                key: 'ord',
                header: 'Commande',
                render: (r) => (
                  <span className="font-medium text-ink-primary">
                    {r.order.orderNumber ?? 'Référence en attente'}
                  </span>
                )
              },
              { key: 'cli', header: 'Client', render: (r) => r.order.contact.fullName },
              {
                key: 'courier',
                header: 'Livreur',
                render: (r) =>
                  r.courierUserId
                    ? usersById[r.courierUserId] ?? 'Livreur affecté'
                    : <span className="text-xs text-ink-muted">Non affectée</span>
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => {
                  const meta = getMissionStatusMeta(r.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'proofs',
                header: 'Preuves',
                align: 'right',
                numeric: true,
                render: (r) => `${r.proofs.length}`
              },
              {
                key: 'conflicts',
                header: 'Sync terrain',
                render: (r) =>
                  r.syncConflicts.length > 0 ? (
                    <StatusBadge tone="danger" label={`${r.syncConflicts.length} conflit(s)`} />
                  ) : (
                    <StatusBadge tone="success" label="Synchronisée" />
                  )
              }
            ]}
          />
        </SurfaceCard>

        {conflicts.length > 0 ? (
          <SurfaceCard
            title={`Conflits de synchronisation terrain à arbitrer (${conflicts.length})`}
            subtitle="Les saisies hors-ligne en conflit sont conservées sans écraser l’état validé sur le serveur."
          >
            <div className="space-y-3">
              {conflicts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-status-danger-border bg-status-danger-bg/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm text-ink-primary">
                      Mission {c.mission?.missionNumber ?? 'en conflit'}
                    </strong>
                    <StatusBadge
                      tone="danger"
                      label={`Version locale v${c.expectedVersion} vs Serveur v${c.serverVersion}`}
                    />
                  </div>
                  <p className="text-sm text-ink-secondary">{c.conflictReason}</p>
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['deliveries:manage:all']}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        placeholder="Motif d’arbitrage obligatoire (min. 3 caractères)…"
                        value={resolutionNotes[c.id] ?? ''}
                        onChange={(e) =>
                          setResolutionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        className="flex-1 bg-surface"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleResolveConflict(c.id, 'discard_offline')}
                        >
                          Écarter la saisie locale
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void handleResolveConflict(c.id, 'acknowledge_manual')}
                        >
                          Valider l’arbitrage
                        </Button>
                      </div>
                    </div>
                  </PermissionGate>
                </div>
              ))}
            </div>
          </SurfaceCard>
        ) : null}
      </div>

      {/* Modal nouvelle mission */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Créer une mission de livraison</DialogTitle>
            <DialogDescription>
              Sélectionnez une commande confirmée ou prête à livrer, puis affectez un livreur si souhaité.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateMission(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="mission-order">Commande éligible *</Label>
              <SearchableSelect
                id="mission-order"
                options={orderOptions}
                value={orderId}
                onChange={setOrderId}
                placeholder="Sélectionner une commande…"
                searchPlaceholder="Rechercher par numéro ou client…"
                emptyText="Aucune commande confirmée ou prête à livrer."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mission-courier">Livreur affecté (optionnel)</Label>
              {courierOptions.length > 0 ? (
                <SearchableSelect
                  id="mission-courier"
                  options={courierOptions}
                  value={courierId}
                  onChange={setCourierId}
                  clearable
                  placeholder="Laisser non affectée ou choisir un livreur…"
                  searchPlaceholder="Rechercher un collaborateur…"
                />
              ) : (
                <p className="rounded-md border border-line-subtle bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
                  La mission sera créée à l’état « Planifiée » et pourra être affectée ensuite.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer la mission
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
