'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  DataTable,
  FilterBar,
  InlineAlert,
  PageHeader,
  PermissionGate,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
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

function missionTone(status: string): StatusTone {
  if (status === 'delivered') return 'success';
  if (status === 'failed' || status === 'cancelled') return 'danger';
  if (status === 'rescheduled' || status === 'planned') return 'warning';
  return 'info';
}

export default function LivraisonsPage() {
  const { actor, apiRequest } = useSession();
  const [statusFilter, setStatusFilter] = useState('');
  const [missions, setMissions] = useState<MissionRow[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflictRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [orderId, setOrderId] = useState('');
  const [courierId, setCourierId] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const [m, c] = await Promise.all([
      apiRequest<MissionRow[]>(`/api/v1/deliveries/missions${query}`),
      apiRequest<SyncConflictRow[]>('/api/v1/deliveries/conflicts?status=open')
    ]);
    setMissions(m);
    setConflicts(c);
  }, [apiRequest, statusFilter]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleCreateMission = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/deliveries/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          ...(courierId.trim() ? { courierUserId: courierId.trim() } : {})
        })
      });
      setOrderId('');
      setCourierId('');
      setFeedback({ tone: 'success', text: 'Mission de livraison créée.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Échec de création.'
      });
    }
  };

  const handleResolveConflict = async (conflictId: string, action: 'discard_offline' | 'acknowledge_manual') => {
    const notes = resolutionNotes[conflictId]?.trim();
    if (!notes || notes.length < 3) {
      setFeedback({ tone: 'danger', text: 'Veuillez saisir un motif de résolution (min 3 caractères).' });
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
        title="Livraisons Back-Office"
        subtitle="Pilotage des missions (8 statuts canoniques), preuves terrain, incidents et résolution des conflits PWA"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['deliveries:manage:all']}>
          <SurfaceCard title="Créer une mission depuis une commande confirmée / prête">
            <form
              onSubmit={(e) => void handleCreateMission(e)}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(14rem, 1fr))',
                gap: '0.6rem'
              }}
            >
              <input
                required
                placeholder="UUID de la commande"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                placeholder="UUID livreur (optionnel)"
                value={courierId}
                onChange={(e) => setCourierId(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <button
                type="submit"
                style={{
                  padding: '0.5rem 0.9rem',
                  border: 'none',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Créer la mission
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <SurfaceCard title="Missions de livraison">
          <FilterBar>
            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: '0.4rem' }}
            >
              <option value="">Tous statuts</option>
              <option value="planned">Planifiée</option>
              <option value="assigned">Affectée</option>
              <option value="in_transit">En tournée</option>
              <option value="arrived">Arrivé</option>
              <option value="delivered">Livrée</option>
              <option value="failed">Échec</option>
              <option value="rescheduled">Reportée</option>
              <option value="cancelled">Annulée</option>
            </select>
          </FilterBar>

          <DataTable
            columns={[
              { key: 'num', header: 'Mission', render: (r) => <strong>{r.missionNumber}</strong> },
              { key: 'ord', header: 'Commande', render: (r) => r.order.orderNumber ?? r.order.id.slice(0, 8) },
              { key: 'cli', header: 'Client', render: (r) => r.order.contact.fullName },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => <StatusBadge label={r.status} tone={missionTone(r.status)} />
              },
              { key: 'ver', header: 'Version', render: (r) => `v${r.version}` },
              { key: 'proofs', header: 'Preuves', render: (r) => String(r.proofs.length) },
              {
                key: 'conflicts',
                header: 'Conflits PWA',
                render: (r) =>
                  r.syncConflicts.length > 0 ? (
                    <StatusBadge label={`${r.syncConflicts.length} ouvert(s)`} tone="danger" />
                  ) : (
                    '0'
                  )
              }
            ]}
            rows={missions}
            rowKey={(r) => r.id}
            emptyTitle="Aucune mission enregistrée."
          />
        </SurfaceCard>

        {conflicts.length > 0 && (
          <SurfaceCard
            title={`Conflits de synchronisation PWA à arbitrer (${conflicts.length})`}
            subtitle="Les saisies terrain en conflit sont préservées sans écraser l’état serveur."
          >
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {conflicts.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: '0.75rem',
                    border: '1px solid #dc2626',
                    borderRadius: 'var(--tchoply-radius-sm)',
                    display: 'grid',
                    gap: '0.45rem'
                  }}
                >
                  <div>
                    <strong>{c.mission?.missionNumber ?? c.missionId}</strong> —{' '}
                    <StatusBadge
                      label={`Attendu v${c.expectedVersion} vs Serveur v${c.serverVersion}`}
                      tone="danger"
                    />
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem' }}>{c.conflictReason}</p>
                  <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['deliveries:manage:all']}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <input
                        placeholder="Motif d’arbitrage obligatoire…"
                        value={resolutionNotes[c.id] ?? ''}
                        onChange={(e) =>
                          setResolutionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        style={{ flex: 1, minWidth: '14rem', padding: '0.4rem' }}
                      />
                      <button
                        type="button"
                        onClick={() => void handleResolveConflict(c.id, 'discard_offline')}
                        style={{ padding: '0.4rem 0.7rem', cursor: 'pointer' }}
                      >
                        Écarter la saisie locale
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveConflict(c.id, 'acknowledge_manual')}
                        style={{ padding: '0.4rem 0.7rem', cursor: 'pointer' }}
                      >
                        Arbitré manuellement
                      </button>
                    </div>
                  </PermissionGate>
                </div>
              ))}
            </div>
          </SurfaceCard>
        )}
      </div>
    </BackofficeFrame>
  );
}
