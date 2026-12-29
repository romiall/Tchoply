'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRightLeft, Building2, Plus, RefreshCw } from 'lucide-react';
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
  InlineAlert,
  Input,
  Label,
  PageHeader,
  ReasonField,
  SearchableSelect,
  StatusBadge,
  SurfaceCard,
  type SearchableOption,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface LocationItem {
  id: string;
  code: string;
  label: string;
  locationType: string;
}

interface TransferItem {
  id: string;
  transferNumber: string;
  sourceLocationId: string;
  destinationLocationId: string;
  status: 'draft' | 'in_transit' | 'received' | 'cancelled';
  reason: string;
  lines: Array<{ id: string; variantId: string; quantity: number }>;
}

function getTransferStatusMeta(status: TransferItem['status']): { label: string; tone: StatusTone } {
  switch (status) {
    case 'received':
      return { label: 'Réceptionné', tone: 'success' };
    case 'in_transit':
      return { label: 'En transit', tone: 'info' };
    case 'cancelled':
      return { label: 'Annulé', tone: 'danger' };
    default:
      return { label: 'Brouillon', tone: 'neutral' };
  }
}

export default function StockTransfersPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [variants, setVariants] = useState<Array<{ id: string; sku: string; name: string }>>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [locOpen, setLocOpen] = useState(false);
  const [locCode, setLocCode] = useState('');
  const [locLabel, setLocLabel] = useState('');

  const [trfOpen, setTrfOpen] = useState(false);
  const [srcId, setSrcId] = useState('');
  const [dstId, setDstId] = useState('');
  const [varId, setVarId] = useState('');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('Rééquilibrage inter-sites');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [locs, trfs, prods] = await Promise.all([
        apiRequest<LocationItem[]>('/api/v1/stocks/locations'),
        apiRequest<TransferItem[]>('/api/v1/stocks/transfers'),
        apiRequest<{ items: Array<{ name: string; variants: Array<{ id: string; sku: string }> }> }>(
          '/api/v1/catalog/products?pageSize=100'
        )
      ]);
      setLocations(locs);
      setTransfers(trfs);
      const flat = prods.items.flatMap((p) =>
        p.variants.map((v) => ({ id: v.id, sku: v.sku, name: p.name }))
      );
      setVariants(flat);
      if (locs[0]) setSrcId((prev) => prev || locs[0]!.id);
      if (locs[1]) setDstId((prev) => prev || locs[1]!.id);
      if (flat[0]) setVarId((prev) => prev || flat[0]!.id);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur de chargement des transferts.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const locLabelById = useMemo(
    () => new Map(locations.map((l) => [l.id, `${l.label} (${l.code})`])),
    [locations]
  );

  const locationOptions: SearchableOption[] = useMemo(
    () => locations.map((l) => ({ value: l.id, label: l.label, description: `Code ${l.code}` })),
    [locations]
  );

  const variantOptions: SearchableOption[] = useMemo(
    () => variants.map((v) => ({ value: v.id, label: v.name, description: `Réf. ${v.sku}` })),
    [variants]
  );

  const handleAddLocation = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/stocks/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: locCode.trim(), label: locLabel.trim(), locationType: 'warehouse' })
      });
      setLocCode('');
      setLocLabel('');
      setLocOpen(false);
      setFeedback({ tone: 'success', text: 'Nouvel emplacement de stock créé.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de créer l’emplacement.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTransfer = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/stocks/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceLocationId: srcId,
          destinationLocationId: dstId,
          reason: reason.trim(),
          lines: [{ variantId: varId, quantity: Number(qty) }]
        })
      });
      setTrfOpen(false);
      setFeedback({ tone: 'success', text: 'Ordre de transfert créé en brouillon.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du transfert.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (id: string, action: 'dispatch' | 'receive' | 'cancel') => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/stocks/transfers/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const label = action === 'dispatch' ? 'Expédition enregistrée' : action === 'receive' ? 'Réception enregistrée' : 'Transfert annulé';
      setFeedback({ tone: 'success', text: `${label} avec mise à jour du journal de stock.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Transition refusée.'
      });
    }
  };

  return (
    <BackofficeFrame requiredModule="M05_TRANSFERS" requiredPermissions={['stocks:view:all']}>
      <PageHeader
        title="Transferts multi-entrepôts"
        subtitle="Gestion des emplacements et transferts inter-sites en deux étapes (expédition puis réception)."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <Button variant="outline" onClick={() => setLocOpen(true)}>
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Nouvel emplacement
            </Button>
            <Button onClick={() => setTrfOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouveau transfert
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Transferts'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <SurfaceCard title={`Transferts enregistrés (${transfers.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={transfers}
            rowKey={(t) => t.id}
            emptyTitle="Aucun transfert enregistré"
            emptyDescription="Créez au moins deux emplacements puis initiez un transfert inter-sites."
            columns={[
              {
                key: 'num',
                header: 'Numéro',
                render: (t) => <span className="font-semibold text-ink-primary">{t.transferNumber}</span>
              },
              {
                key: 'route',
                header: 'Trajet',
                render: (t) => (
                  <span className="inline-flex items-center gap-1.5 text-sm">
                    <span>{locLabelById.get(t.sourceLocationId) ?? 'Origine'}</span>
                    <ArrowRightLeft className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                    <span>{locLabelById.get(t.destinationLocationId) ?? 'Destination'}</span>
                  </span>
                )
              },
              { key: 'reason', header: 'Motif', render: (t) => t.reason },
              {
                key: 'st',
                header: 'Statut',
                render: (t) => {
                  const meta = getTransferStatusMeta(t.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'act',
                header: 'Actions',
                align: 'right',
                render: (t) => (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {t.status === 'draft' ? (
                      <Button size="sm" variant="outline" onClick={() => void runAction(t.id, 'dispatch')}>
                        Expédier
                      </Button>
                    ) : null}
                    {t.status === 'in_transit' ? (
                      <Button size="sm" onClick={() => void runAction(t.id, 'receive')}>
                        Réceptionner
                      </Button>
                    ) : null}
                    {(t.status === 'draft' || t.status === 'in_transit') ? (
                      <Button
                        size="sm"
                        variant="destructive-outline"
                        onClick={() => void runAction(t.id, 'cancel')}
                      >
                        Annuler
                      </Button>
                    ) : null}
                  </div>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Modal nouvel emplacement */}
      <Dialog open={locOpen} onOpenChange={setLocOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvel emplacement de stock</DialogTitle>
            <DialogDescription>Ajoutez un dépôt ou un point de vente à votre instance.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleAddLocation(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="loc-code">Code *</Label>
              <Input id="loc-code" required placeholder="Ex. DEPOT-NORD" value={locCode} onChange={(e) => setLocCode(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loc-label">Libellé *</Label>
              <Input id="loc-label" required placeholder="Ex. Entrepôt Nord" value={locLabel} onChange={(e) => setLocLabel(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLocOpen(false)}>Annuler</Button>
              <Button type="submit" loading={submitting}>Créer l’emplacement</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal transfert */}
      <Dialog open={trfOpen} onOpenChange={setTrfOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvel ordre de transfert</DialogTitle>
            <DialogDescription>Le stock disponible (hors réservations) est contrôlé à l’expédition.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateTransfer(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Emplacement source *</Label>
                <SearchableSelect options={locationOptions} value={srcId} onChange={setSrcId} placeholder="Source…" />
              </div>
              <div className="space-y-1.5">
                <Label>Emplacement destination *</Label>
                <SearchableSelect options={locationOptions} value={dstId} onChange={setDstId} placeholder="Destination…" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Article *</Label>
              <SearchableSelect options={variantOptions} value={varId} onChange={setVarId} placeholder="Sélectionner un article…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trf-qty">Quantité *</Label>
              <Input id="trf-qty" type="number" min={1} required value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <ReasonField id="trf-reason" label="Motif du transfert" value={reason} onChange={setReason} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTrfOpen(false)}>Annuler</Button>
              <Button type="submit" loading={submitting}>Créer le transfert</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
