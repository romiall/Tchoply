'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CloudOff,
  MapPin,
  Navigation,
  RefreshCw,
  Truck,
  Wallet,
  Wifi
} from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  Label,
  MoneyValue,
  PageHeader,
  Separator,
  StatusBadge,
  SurfaceCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatProofTypeLabel,
  getMissionStatusMeta
} from '@/lib/formatters';
import {
  base64ToBlob,
  compressPhotoFileToBase64,
  enqueueOfflineOperation,
  listQueuedOperations,
  loadMissionsCache,
  purgePwaOfflineCache,
  removeQueuedOperation,
  saveMissionsCache,
  type CachedMissionRecord,
  type PendingOfflinePhoto,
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
  const { actor, bootstrap, apiRequest } = useSession();
  const [activeTab, setActiveTab] = useState<'missions' | 'sync' | 'remises'>('missions');
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [missions, setMissions] = useState<CachedMissionRecord[]>([]);
  const [queuedOps, setQueuedOps] = useState<QueuedDeliveryOperation[]>([]);
  const [unremitted, setUnremitted] = useState<UnremittedResponse | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    text: string;
  } | null>(null);

  const [proofCodeByMission, setProofCodeByMission] = useState<Record<string, string>>({});
  const [photoByMission, setPhotoByMission] = useState<Record<string, PendingOfflinePhoto | null>>({});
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
      const factor = 10 ** Math.max(0, bootstrap.currencyExponent);
      setDeclaredRemittance(String(data.expectedTotalMinor / factor));
    } catch {
      // Hors-ligne ou non autorisé
    }
  }, [actor, apiRequest, bootstrap.currencyExponent]);

  const syncPendingBatch = useCallback(async () => {
    if (!actor || !isOnline) return;
    const ops = await listQueuedOperations(actor.userId);
    const toSend = ops.filter((o) => o.syncState !== 'conflict');
    if (toSend.length === 0) return;

    setSyncing(true);
    try {
      // Étape 1 : téléverser vers S3 privé toute photo preuve capturée hors-ligne avant /deliveries/sync (Doc 08 §5.2)
      const preparedOps: QueuedDeliveryOperation[] = [];
      for (const op of toSend) {
        if (op.pendingPhoto) {
          const blob = base64ToBlob(op.pendingPhoto.dataBase64, op.pendingPhoto.mimeType);
          const form = new FormData();
          form.append('category', 'delivery_proof');
          form.append('ownerEntityType', 'delivery_mission');
          form.append('ownerEntityId', op.missionId);
          form.append('file', blob, op.pendingPhoto.filename);

          const uploaded = await apiRequest<{ id: string }>('/api/v1/media/upload', {
            method: 'POST',
            body: form
          });

          const existingProofs = op.proofs ?? [];
          const enrichedOp: QueuedDeliveryOperation = {
            ...op,
            proofs: [
              ...existingProofs,
              {
                proofType: 'photo',
                mediaAssetId: uploaded.id,
                capturedAt: op.createdAtIso
              }
            ],
            pendingPhoto: undefined
          };
          await enqueueOfflineOperation(enrichedOp);
          preparedOps.push(enrichedOp);
        } else {
          preparedOps.push(op);
        }
      }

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
          operations: preparedOps.map((o) => ({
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
        text: 'Réseau indisponible : les opérations restent enregistrées en attente sur cet appareil.'
      });
    } finally {
      setSyncing(false);
    }
  }, [actor, isOnline, apiRequest, refreshLocalQueue, loadMissions, loadUnremitted]);

  useEffect(() => {
    if (!actor) return;
    void loadMissions();
    void refreshLocalQueue();
    void loadUnremitted();
  }, [actor, loadMissions, refreshLocalQueue, loadUnremitted]);

  useEffect(() => {
    if (isOnline && actor) void syncPendingBatch();
  }, [isOnline, actor, syncPendingBatch]);

  const queueMissionAction = async (
    mission: CachedMissionRecord,
    toStatus: QueuedDeliveryOperation['toStatus']
  ) => {
    if (!actor) return;
    setFeedback(null);

    const code = proofCodeByMission[mission.id]?.trim();
    const pendingPhoto = toStatus === 'delivered' ? (photoByMission[mission.id] ?? undefined) : undefined;
    const factor = 10 ** Math.max(0, bootstrap.currencyExponent);
    const cashInput = Number(cashAmountByMission[mission.id] ?? 0);
    const cashMinor = Math.round(cashInput * factor);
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
      pendingPhoto,
      declaredPayment:
        toStatus === 'delivered' && Number.isInteger(cashMinor) && cashMinor > 0
          ? { paymentMethodCode: 'cash', amountMinor: cashMinor }
          : undefined,
      syncState: 'pending',
      createdAtIso: new Date().toISOString()
    };

    await enqueueOfflineOperation(op);
    if (pendingPhoto) {
      setPhotoByMission((prev) => ({ ...prev, [mission.id]: null }));
    }
    await refreshLocalQueue();

    if (isOnline) {
      await syncPendingBatch();
    } else {
      setFeedback({
        tone: 'warning',
        text: `Mode hors-ligne : l’action « ${getMissionStatusMeta(toStatus).label} » sur ${mission.missionNumber} est en attente de synchronisation serveur.`
      });
    }
  };

  const handleSubmitRemittance = async (e: FormEvent) => {
    e.preventDefault();
    if (!unremitted || unremitted.payments.length === 0) return;
    setFeedback(null);
    try {
      const factor = 10 ** Math.max(0, bootstrap.currencyExponent);
      const declaredAmountMinor = Math.round(Number(declaredRemittance) * factor);
      await apiRequest('/api/v1/cash/remittances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentIds: unremitted.payments.map((p) => p.id),
          declaredAmountMinor
        })
      });
      setFeedback({
        tone: 'success',
        text: 'Remise de caisse soumise. Elle reste en attente de contrôle comptable.'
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
        title="Espace livreur"
        subtitle="Vos missions affectées, preuves de remise, mode hors-ligne et déclarations de caisse."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={isOnline ? 'success' : 'warning'}
              icon={isOnline ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
              label={isOnline ? 'En ligne' : 'Hors-ligne (local)'}
            />
            <StatusBadge
              tone={conflictCount > 0 ? 'danger' : queuedOps.length > 0 ? 'warning' : 'success'}
              label={
                conflictCount > 0
                  ? `${conflictCount} conflit(s)`
                  : queuedOps.length > 0
                    ? `${queuedOps.length} à synchroniser`
                    : 'Synchronisé'
              }
            />
          </div>
        }
      />

      {feedback ? (
        <div className="mb-4">
          <InlineAlert
            tone={feedback.tone}
            title="Statut terrain"
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        </div>
      ) : null}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'missions' | 'sync' | 'remises')}>
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="missions" className="flex-1 sm:flex-initial min-h-[40px]">
            <Truck className="h-4 w-4" aria-hidden="true" />
            Mes missions ({missions.length})
          </TabsTrigger>
          <TabsTrigger value="sync" className="flex-1 sm:flex-initial min-h-[40px]">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Sync ({queuedOps.length})
          </TabsTrigger>
          <TabsTrigger value="remises" className="flex-1 sm:flex-initial min-h-[40px]">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            Ma caisse
          </TabsTrigger>
        </TabsList>

        <TabsContent value="missions">
          <div className="space-y-4">
            {missions.length === 0 ? (
              <SurfaceCard>
                <EmptyState
                  icon={<Truck className="h-5 w-5" />}
                  title="Aucune mission affectée"
                  description="Vos prochaines livraisons s’afficheront ici et seront disponibles hors-ligne."
                />
              </SurfaceCard>
            ) : (
              missions.map((m) => {
                const st = getMissionStatusMeta(m.status);
                const pendingOp = queuedOps.find((op) => op.missionId === m.id);
                return (
                  <SurfaceCard
                    key={m.id}
                    title={`${m.missionNumber} — ${m.order.contact.fullName}`}
                    subtitle={`Commande ${m.order.orderNumber ?? 'en cours'}`}
                    action={<StatusBadge tone={st.tone} label={st.label} />}
                  >
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-secondary">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                          {m.deliveryAddress ?? 'Adresse non renseignée'}
                        </span>
                        {m.requiredProofTypes.length > 0 ? (
                          <StatusBadge
                            tone="neutral"
                            label={`Preuve requise : ${m.requiredProofTypes.map(formatProofTypeLabel).join(', ')}`}
                          />
                        ) : null}
                      </div>

                      {pendingOp ? (
                        <InlineAlert
                          tone={pendingOp.syncState === 'conflict' ? 'danger' : 'warning'}
                          title={
                            pendingOp.syncState === 'conflict'
                              ? 'Conflit détecté sur cette mission'
                              : 'Opération locale en attente de synchronisation'
                          }
                        >
                          Action « {getMissionStatusMeta(pendingOp.toStatus).label} » enregistrée localement — non encore confirmée par le serveur.
                        </InlineAlert>
                      ) : null}

                      {m.status !== 'delivered' && m.status !== 'cancelled' ? (
                        <div className="space-y-4">
                          {/* Étapes de déplacement */}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="touch"
                              variant="outline"
                              onClick={() => void queueMissionAction(m, 'in_transit')}
                            >
                              <Navigation className="h-4 w-4" aria-hidden="true" />
                              Démarrer la tournée
                            </Button>
                            <Button
                              size="touch"
                              variant="outline"
                              onClick={() => void queueMissionAction(m, 'arrived')}
                            >
                              <MapPin className="h-4 w-4" aria-hidden="true" />
                              Arrivé sur place
                            </Button>
                          </div>

                          <Separator />

                          {/* Capture photo preuve (caméra / galerie, compressée et stockée hors-ligne IndexedDB) */}
                          <div className="rounded-md border border-line-subtle bg-surface-subtle p-3">
                            <Label htmlFor={`photo-${m.id}`} className="inline-flex items-center gap-1.5 text-ink-secondary">
                              <Camera className="h-4 w-4" aria-hidden="true" />
                              Photo preuve de livraison (caméra / galerie — compatible hors-ligne)
                            </Label>
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              <input
                                id={`photo-${m.id}`}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                onChange={(e) => {
                                  const selected = e.target.files?.[0];
                                  if (!selected) return;
                                  void compressPhotoFileToBase64(selected).then((compressed) => {
                                    setPhotoByMission((prev) => ({ ...prev, [m.id]: compressed }));
                                  });
                                }}
                                className="text-xs text-ink-secondary file:mr-3 file:rounded file:border file:border-line-subtle file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium"
                              />
                              {photoByMission[m.id] ? (
                                <StatusBadge
                                  tone="info"
                                  label={`Photo prête (${Math.max(1, Math.round(photoByMission[m.id]!.sizeBytes / 1024))} Ko)`}
                                />
                              ) : null}
                            </div>
                          </div>

                          {/* Clôture livraison & encaissement déclaré */}
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                            <div className="space-y-1.5">
                              <Label htmlFor={`proof-${m.id}`}>Code / preuve destinataire</Label>
                              <Input
                                id={`proof-${m.id}`}
                                placeholder="Ex. Code client"
                                value={proofCodeByMission[m.id] ?? ''}
                                onChange={(e) =>
                                  setProofCodeByMission((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value
                                  }))
                                }
                                className="h-11"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`cash-${m.id}`}>
                                Déclarer un encaissement ({bootstrap.currencySymbol})
                              </Label>
                              <Input
                                id={`cash-${m.id}`}
                                type="number"
                                min={0}
                                step="any"
                                placeholder="Optionnel"
                                value={cashAmountByMission[m.id] ?? ''}
                                onChange={(e) =>
                                  setCashAmountByMission((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value
                                  }))
                                }
                                className="h-11"
                              />
                            </div>
                            <Button
                              size="touch"
                              onClick={() => void queueMissionAction(m, 'delivered')}
                              className="w-full"
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              Confirmer la livraison
                            </Button>
                          </div>

                          {/* Déclaration d'incident */}
                          <div className="rounded-md border border-line-subtle bg-surface-subtle p-3">
                            <Label htmlFor={`inc-${m.id}`} className="text-ink-secondary">
                              Signaler un incident ou un échec de livraison
                            </Label>
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                              <Input
                                id={`inc-${m.id}`}
                                placeholder="Motif obligatoire (ex. client absent, adresse introuvable)…"
                                value={incidentReasonByMission[m.id] ?? ''}
                                onChange={(e) =>
                                  setIncidentReasonByMission((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value
                                  }))
                                }
                                className="flex-1 bg-surface h-11"
                              />
                              <Button
                                size="touch"
                                variant="destructive-outline"
                                onClick={() => void queueMissionAction(m, 'failed')}
                              >
                                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                                Signaler échec
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </SurfaceCard>
                );
              })
            )}
          </div>
        </TabsContent>

        <TabsContent value="sync">
          <SurfaceCard
            title="File de synchronisation locale"
            subtitle="Les saisies hors-ligne sont transmises au serveur dès le retour du réseau, sans doublon."
            action={
              <Button
                size="sm"
                loading={syncing}
                disabled={!isOnline || queuedOps.length === 0}
                onClick={() => void syncPendingBatch()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Synchroniser maintenant
              </Button>
            }
          >
            {queuedOps.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5" />}
                title="Tout est synchronisé"
                description="Aucune opération en attente d’envoi sur cet appareil."
              />
            ) : (
              <div className="space-y-2.5">
                {queuedOps.map((op) => (
                  <div
                    key={op.clientOperationUuid}
                    className="rounded-lg border border-line-subtle bg-surface-subtle p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {op.missionNumber} → {getMissionStatusMeta(op.toStatus).label}
                      </span>
                      <StatusBadge
                        tone={op.syncState === 'conflict' ? 'danger' : 'warning'}
                        label={
                          op.syncState === 'conflict'
                            ? 'Conflit serveur'
                            : op.syncState === 'failed_temp'
                              ? 'Échec temporaire'
                              : 'En attente de synchronisation'
                        }
                      />
                    </div>
                    {op.lastError ? (
                      <p className="mt-1.5 text-xs text-status-danger-fg">{op.lastError}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </TabsContent>

        <TabsContent value="remises">
          <SurfaceCard
            title="Ma caisse & Remises"
            subtitle="Le montant attendu est calculé par le serveur. La validation finale est assurée par un responsable financier distinct."
          >
            {!unremitted || unremitted.payments.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-5 w-5" />}
                title="Aucun encaissement à remettre"
                description="Vos encaissements déclarés sur le terrain apparaîtront ici jusqu’à leur remise."
              />
            ) : (
              <form onSubmit={(e) => void handleSubmitRemittance(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3.5">
                    <p className="text-xs text-ink-secondary">Encaissements non remis</p>
                    <p className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                      {unremitted.payments.length} opération(s)
                    </p>
                  </div>
                  <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3.5">
                    <p className="text-xs text-ink-secondary">Total attendu (serveur)</p>
                    <p className="mt-1 text-lg font-semibold">
                      <MoneyValue
                        amountMinor={unremitted.expectedTotalMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                      />
                    </p>
                  </div>
                </div>

                <div className="max-w-xs space-y-1.5">
                  <Label htmlFor="remittance-declared">
                    Montant remis déclaré ({bootstrap.currencySymbol}) *
                  </Label>
                  <Input
                    id="remittance-declared"
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={declaredRemittance}
                    onChange={(e) => setDeclaredRemittance(e.target.value)}
                    className="h-11"
                  />
                </div>

                <Button type="submit" size="touch">
                  Soumettre ma remise pour contrôle
                </Button>
              </form>
            )}
          </SurfaceCard>
        </TabsContent>
      </Tabs>
    </BackofficeFrame>
  );
}
