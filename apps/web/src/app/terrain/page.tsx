'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  EmptyState,
  InlineAlert,
  PageHeader,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  enqueueOfflineOperation,
  listQueuedOperations,
  loadMissionsCache,
  purgePwaOfflineCache,
  removeQueuedOperation,
  saveMissionsCache,
  type CachedMissionRecord,
  type QueuedDeliveryOperation
} from '@/lib/pwa-offline-queue';
import { useSession } from '@/lib/session-provider';

interface UnremittedResponse {
  expectedTotalMinor: number;
  payments: Array<{
    id: string;
    amountMinor: number;
    currencyCode: string;
    paymentMethodCode: string;
    status: string;
    order?: { orderNumber: string | null };
  }>;
}

export default function TerrainPwaPage() {
  const { actor, apiRequest } = useSession();
  const [activeTab, setActiveTab] = useState<'missions' | 'sync' | 'remises'>('missions');
  const [isOnline, setIsOnline] = useState(true);
  const [missions, setMissions] = useState<CachedMissionRecord[]>([]);
  const [queuedOps, setQueuedOps] = useState<QueuedDeliveryOperation[]>([]);
  const [unremitted, setUnremitted] = useState<UnremittedResponse | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning' | 'danger' | 'info'; text: string } | null>(null);

  // Saisie rapide livraison par mission
  const [proofCodeByMission, setProofCodeByMission] = useState<Record<string, string>>({});
  const [cashAmountByMission, setCashAmountByMission] = useState<Record<string, string>>({});
  const [incidentReasonByMission, setIncidentReasonByMission] = useState<Record<string, string>>({});
  const [declaredRemittance, setDeclaredRemittance] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(window.navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshLocalQueue = useCallback(async () => {
    if (!actor) return;
    const ops = await listQueuedOperations(actor.userId);
    setQueuedOps(ops);
  }, [actor]);

  const loadMissions = useCallback(async () => {
    if (!actor) return;
    try {
      const serverMissions = await apiRequest<
        Array<{
          id: string;
          missionNumber: string;
          status: string;
          version: number;
          deliveryAddress: string | null;
          requiredProofTypes: string[];
          order: CachedMissionRecord['order'];
        }>
      >('/api/v1/deliveries/missions');

      const cached: CachedMissionRecord[] = serverMissions.map((m) => ({
        ...m,
        requiredProofTypes: Array.isArray(m.requiredProofTypes) ? m.requiredProofTypes : [],
        cachedAtIso: new Date().toISOString()
      }));
      setMissions(cached);
      await saveMissionsCache(actor.userId, cached);
    } catch {
      const offlineCache = await loadMissionsCache(actor.userId);
      setMissions(offlineCache);
    }
  }, [actor, apiRequest]);

  const loadUnremitted = useCallback(async () => {
    if (!actor) return;
    try {
      const data = await apiRequest<UnremittedResponse>('/api/v1/cash/remittances/unremitted');
      setUnremitted(data);
      setDeclaredRemittance(String(data.expectedTotalMinor));
    } catch {
      // Hors-ligne ou non autorisé
    }
  }, [actor, apiRequest]);

  const syncPendingBatch = useCallback(async () => {
    if (!actor || !isOnline) return;
    const ops = await listQueuedOperations(actor.userId);
    const toSend = ops.filter((o) => o.syncState !== 'conflict');
    if (toSend.length === 0) return;

    try {
      const res = await apiRequest<{
        results: Array<{
          clientOperationUuid: string;
          outcome: 'confirmed' | 'already_processed' | 'rejected' | 'conflict';
          message?: string;
        }>;
      }>('/api/v1/deliveries/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operations: toSend.map((o) => ({
            clientOperationUuid: o.clientOperationUuid,
            missionId: o.missionId,
            expectedVersion: o.expectedVersion,
            toStatus: o.toStatus,
            reason: o.reason,
            reasonCode: o.reasonCode,
            proofs: o.proofs,
            declaredPayment: o.declaredPayment
          }))
        })
      });

      let confirmedCount = 0;
      let conflictCount = 0;

      for (const item of res.results) {
        if (item.outcome === 'confirmed' || item.outcome === 'already_processed') {
          await removeQueuedOperation(item.clientOperationUuid);
          confirmedCount += 1;
        } else if (item.outcome === 'conflict') {
          const original = toSend.find((o) => o.clientOperationUuid === item.clientOperationUuid);
          if (original) {
            await enqueueOfflineOperation({
              ...original,
              syncState: 'conflict',
              lastError: item.message ?? 'Conflit de version détecté côté serveur.'
            });
          }
          conflictCount += 1;
        } else {
          const original = toSend.find((o) => o.clientOperationUuid === item.clientOperationUuid);
          if (original) {
            await enqueueOfflineOperation({
              ...original,
              syncState: 'failed_temp',
              lastError: item.message ?? 'Opération refusée par le serveur.'
            });
          }
        }
      }

      await refreshLocalQueue();
      await loadMissions();
      await loadUnremitted();

      setFeedback({
        tone: conflictCount > 0 ? 'danger' : 'success',
        text: `Synchronisation terminée : ${confirmedCount} confirmée(s), ${conflictCount} conflit(s).`
      });
    } catch (err) {
      // ADR-0011 / QA-WF-17 : si compte révoqué (401/403), purger immédiatement le cache local
      if (err instanceof TchoplyApiError && (err.status === 401 || err.status === 403)) {
        await purgePwaOfflineCache();
        setQueuedOps([]);
        setMissions([]);
        setFeedback({
          tone: 'danger',
          text: 'Session révoquée ou non autorisée : synchronisation bloquée et cache local purgé.'
        });
        return;
      }
      setFeedback({
        tone: 'warning',
        text: 'Réseau indisponible : les opérations restent conservées en attente sur votre appareil.'
      });
    }
  }, [actor, isOnline, apiRequest, refreshLocalQueue, loadMissions, loadUnremitted]);

  useEffect(() => {
    if (!actor) return;
    void loadMissions();
    void refreshLocalQueue();
    void loadUnremitted();
  }, [actor, loadMissions, refreshLocalQueue, loadUnremitted]);

  useEffect(() => {
    if (isOnline && actor) {
      void syncPendingBatch();
    }
  }, [isOnline, actor, syncPendingBatch]);

  const queueMissionAction = async (
    mission: CachedMissionRecord,
    toStatus: QueuedDeliveryOperation['toStatus']
  ) => {
    if (!actor) return;
    setFeedback(null);

    const code = proofCodeByMission[mission.id]?.trim();
    const cashAmount = Number(cashAmountByMission[mission.id] ?? 0);
    const incidentReason = incidentReasonByMission[mission.id]?.trim();

    if ((toStatus === 'failed' || toStatus === 'rescheduled') && !incidentReason) {
      setFeedback({ tone: 'danger', text: 'Veuillez saisir le motif d’incident avant de valider.' });
      return;
    }

    const op: QueuedDeliveryOperation = {
      clientOperationUuid:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `op-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      ownerUserId: actor.userId,
      missionId: mission.id,
      missionNumber: mission.missionNumber,
      expectedVersion: mission.version,
      toStatus,
      reason: incidentReason || undefined,
      reasonCode: toStatus === 'failed' ? 'field_incident' : undefined,
      proofs:
        toStatus === 'delivered' && code
          ? [{ proofType: 'recipient_code', codeValue: code, capturedAt: new Date().toISOString() }]
          : undefined,
      declaredPayment:
        toStatus === 'delivered' && Number.isInteger(cashAmount) && cashAmount > 0
          ? { paymentMethodCode: 'cash', amountMinor: cashAmount }
          : undefined,
      syncState: 'pending',
      createdAtIso: new Date().toISOString()
    };

    await enqueueOfflineOperation(op);
    await refreshLocalQueue();

    if (isOnline) {
      await syncPendingBatch();
    } else {
      setFeedback({
        tone: 'warning',
        text: `Hors-ligne : l’action "${toStatus}" sur ${mission.missionNumber} est enregistrée EN ATTENTE DE SYNCHRONISATION (non encore confirmée).`
      });
    }
  };

  const handleSubmitRemittance = async (e: FormEvent) => {
    e.preventDefault();
    if (!unremitted || unremitted.payments.length === 0) return;
    setFeedback(null);
    try {
      await apiRequest('/api/v1/cash/remittances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentIds: unremitted.payments.map((p) => p.id),
          declaredAmountMinor: Number(declaredRemittance)
        })
      });
      setFeedback({
        tone: 'success',
        text: 'Remise de caisse soumise pour vérification comptable (en attente de validation).'
      });
      await loadUnremitted();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de soumission de la remise.'
      });
    }
  };

  const conflictCount = queuedOps.filter((o) => o.syncState === 'conflict').length;

  return (
    <BackofficeFrame
      requiredModule="M11"
      requiredPermissions={['deliveries:execute:own', 'deliveries:manage:all']}
    >
      <PageHeader
        title="PWA Livreur — Terrain"
        subtitle="Missions affectées, mode hors-ligne IndexedDB, capture de preuves et soumission de remises"
        actions={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusBadge
              label={isOnline ? 'En ligne' : 'Hors-ligne (Mode local)'}
              tone={isOnline ? 'success' : 'warning'}
            />
            <StatusBadge
              label={
                conflictCount > 0
                  ? `${conflictCount} conflit(s)`
                  : queuedOps.length > 0
                    ? `${queuedOps.length} en attente sync`
                    : 'Synchronisé'
              }
              tone={conflictCount > 0 ? 'danger' : queuedOps.length > 0 ? 'warning' : 'success'}
            />
          </div>
        }
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title="Statut terrain">
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('missions')}
          style={{ padding: '0.45rem 0.85rem', fontWeight: activeTab === 'missions' ? 700 : 400 }}
        >
          Mes missions ({missions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sync')}
          style={{ padding: '0.45rem 0.85rem', fontWeight: activeTab === 'sync' ? 700 : 400 }}
        >
          Synchronisation ({queuedOps.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('remises')}
          style={{ padding: '0.45rem 0.85rem', fontWeight: activeTab === 'remises' ? 700 : 400 }}
        >
          Ma caisse / Remises
        </button>
      </div>

      {activeTab === 'missions' && (
        <div style={{ display: 'grid', gap: '0.85rem' }}>
          {missions.length === 0 ? (
            <EmptyState
              title="Aucune mission affectée"
              description="Vos missions de livraison assignées s’afficheront ici et seront mises en cache pour le terrain."
            />
          ) : (
            missions.map((m) => (
              <SurfaceCard
                key={m.id}
                title={`${m.missionNumber} — ${m.order.contact.fullName}`}
                subtitle={`Commande ${m.order.orderNumber ?? m.order.id.slice(0, 8)} · ${m.deliveryAddress ?? 'Adresse non renseignée'} · v${m.version}`}
              >
                <div style={{ display: 'grid', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <StatusBadge label={`Statut serveur : ${m.status}`} tone="info" />
                    <StatusBadge
                      label={`Preuves requises : ${m.requiredProofTypes.join(', ') || 'aucune'}`}
                      tone="neutral"
                    />
                  </div>

                  {m.status !== 'delivered' && m.status !== 'cancelled' && (
                    <div style={{ display: 'grid', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => void queueMissionAction(m, 'in_transit')}
                          style={{ padding: '0.4rem 0.7rem', cursor: 'pointer' }}
                        >
                          Démarrer tournée
                        </button>
                        <button
                          type="button"
                          onClick={() => void queueMissionAction(m, 'arrived')}
                          style={{ padding: '0.4rem 0.7rem', cursor: 'pointer' }}
                        >
                          Arrivé sur place
                        </button>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))',
                          gap: '0.45rem'
                        }}
                      >
                        <input
                          placeholder="Preuve (code destinataire / réf)"
                          value={proofCodeByMission[m.id] ?? ''}
                          onChange={(e) =>
                            setProofCodeByMission((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          style={{ padding: '0.4rem' }}
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Encaissement déclaré (optionnel)"
                          value={cashAmountByMission[m.id] ?? ''}
                          onChange={(e) =>
                            setCashAmountByMission((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          style={{ padding: '0.4rem' }}
                        />
                        <button
                          type="button"
                          onClick={() => void queueMissionAction(m, 'delivered')}
                          style={{
                            padding: '0.45rem 0.8rem',
                            border: 'none',
                            borderRadius: 'var(--tchoply-radius-sm)',
                            background: 'var(--tchoply-brand-accent)',
                            color: 'var(--tchoply-ink-inverse)',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Valider la livraison
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <input
                          placeholder="Motif d’incident / échec obligatoire…"
                          value={incidentReasonByMission[m.id] ?? ''}
                          onChange={(e) =>
                            setIncidentReasonByMission((prev) => ({
                              ...prev,
                              [m.id]: e.target.value
                            }))
                          }
                          style={{ flex: 1, minWidth: '13rem', padding: '0.4rem' }}
                        />
                        <button
                          type="button"
                          onClick={() => void queueMissionAction(m, 'failed')}
                          style={{ padding: '0.4rem 0.7rem', cursor: 'pointer' }}
                        >
                          Signaler échec
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </SurfaceCard>
            ))
          )}
        </div>
      )}

      {activeTab === 'sync' && (
        <SurfaceCard
          title="File locale de synchronisation (IndexedDB)"
          subtitle="Les opérations en attente ne sont jamais présentées comme confirmées avant retour serveur."
        >
          <div style={{ marginBottom: '0.75rem' }}>
            <button
              type="button"
              disabled={!isOnline || queuedOps.length === 0}
              onClick={() => void syncPendingBatch()}
              style={{ padding: '0.45rem 0.85rem', cursor: 'pointer' }}
            >
              Synchroniser maintenant
            </button>
          </div>
          {queuedOps.length === 0 ? (
            <EmptyState
              title="Tout est synchronisé"
              description="Aucune opération locale en attente d’envoi sur cet appareil."
            />
          ) : (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {queuedOps.map((op) => (
                <div
                  key={op.clientOperationUuid}
                  style={{
                    padding: '0.6rem',
                    border: '1px solid var(--tchoply-border)',
                    borderRadius: 'var(--tchoply-radius-sm)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <strong>
                      {op.missionNumber} → {op.toStatus}
                    </strong>
                    <StatusBadge
                      label={
                        op.syncState === 'conflict'
                          ? 'Conflit serveur'
                          : op.syncState === 'failed_temp'
                            ? 'Refusé / Erreur'
                            : 'En attente de synchronisation'
                      }
                      tone={op.syncState === 'conflict' ? 'danger' : 'warning'}
                    />
                  </div>
                  {op.lastError && <p style={{ margin: '0.3rem 0 0', fontSize: '0.82rem' }}>{op.lastError}</p>}
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      )}

      {activeTab === 'remises' && (
        <SurfaceCard
          title="Ma caisse & Remises"
          subtitle="Total attendu calculé par le serveur — la validation finale relève exclusivement d’un comptable."
        >
          {!unremitted || unremitted.payments.length === 0 ? (
            <EmptyState
              title="Aucun encaissement en attente de remise"
              description="Vos encaissements déclarés sur le terrain apparaîtront ici jusqu’à leur inclusion dans une remise."
            />
          ) : (
            <form onSubmit={(e) => void handleSubmitRemittance(e)} style={{ display: 'grid', gap: '0.75rem' }}>
              <div>
                <strong>Encaissements non remis :</strong> {unremitted.payments.length} ·{' '}
                <strong>Total attendu serveur :</strong> {unremitted.expectedTotalMinor}
              </div>
              <input
                type="number"
                min={0}
                required
                placeholder="Montant physique déclaré"
                value={declaredRemittance}
                onChange={(e) => setDeclaredRemittance(e.target.value)}
                style={{ maxWidth: '16rem', padding: '0.45rem' }}
              />
              <button
                type="submit"
                style={{
                  justifySelf: 'start',
                  padding: '0.5rem 0.9rem',
                  border: 'none',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Soumettre ma remise pour contrôle
              </button>
            </form>
          )}
        </SurfaceCard>
      )}
    </BackofficeFrame>
  );
}
