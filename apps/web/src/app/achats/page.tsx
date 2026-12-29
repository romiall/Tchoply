'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Building2, PackagePlus, Plus, RefreshCw } from 'lucide-react';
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
  MoneyValue,
  PageHeader,
  SearchableSelect,
  StatusBadge,
  SurfaceCard,
  type SearchableOption,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface Supplier {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  currencyCode: string;
  paymentTermsDays: number;
  status: string;
}

interface PurchaseOrderLine {
  id: string;
  variantId: string;
  skuSnapshot: string;
  productNameSnapshot: string;
  orderedQty: number;
  receivedQty: number;
  unitCostMinor: number;
  lineTotalMinor: number;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: 'draft' | 'ordered' | 'partially_received' | 'received' | 'cancelled';
  currencyCode: string;
  totalMinor: number;
  supplier: { id: string; code: string; name: string };
  lines: PurchaseOrderLine[];
}

interface LocationOption {
  id: string;
  code: string;
  label: string;
}

interface ProductItem {
  id: string;
  name: string;
  variants: Array<{ id: string; sku: string; label: string }>;
}

function getPoStatusMeta(status: PurchaseOrder['status']): { label: string; tone: StatusTone } {
  switch (status) {
    case 'received':
      return { label: 'Réceptionnée', tone: 'success' };
    case 'ordered':
      return { label: 'Commandée', tone: 'info' };
    case 'partially_received':
      return { label: 'Réception partielle', tone: 'warning' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'danger' };
    default:
      return { label: 'Brouillon', tone: 'neutral' };
  }
}

export default function ProcurementPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [variants, setVariants] = useState<Array<{ id: string; sku: string; name: string }>>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [supOpen, setSupOpen] = useState(false);
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supTerms, setSupTerms] = useState('30');

  const [poOpen, setPoOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poLocationId, setPoLocationId] = useState('');
  const [poVariantId, setPoVariantId] = useState('');
  const [poQty, setPoQty] = useState('10');
  const [poUnitCost, setPoUnitCost] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const factor = 10 ** Math.max(0, bootstrap.currencyExponent);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [sups, pos, locs, prods] = await Promise.all([
        apiRequest<Supplier[]>('/api/v1/procurement/suppliers'),
        apiRequest<PurchaseOrder[]>('/api/v1/procurement/purchase-orders'),
        apiRequest<LocationOption[]>('/api/v1/stocks/locations'),
        apiRequest<{ items: ProductItem[] }>('/api/v1/catalog/products?pageSize=100')
      ]);
      setSuppliers(sups);
      setOrders(pos);
      setLocations(locs);
      const flatVars = prods.items.flatMap((p) =>
        p.variants.map((v) => ({ id: v.id, sku: v.sku, name: p.name }))
      );
      setVariants(flatVars);
      if (sups[0]) setPoSupplierId((prev) => prev || sups[0]!.id);
      if (locs[0]) setPoLocationId((prev) => prev || locs[0]!.id);
      if (flatVars[0]) setPoVariantId((prev) => prev || flatVars[0]!.id);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur de chargement des achats.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const supplierOptions: SearchableOption[] = useMemo(
    () => suppliers.map((s) => ({ value: s.id, label: s.name, description: `Code ${s.code}` })),
    [suppliers]
  );

  const locationOptions: SearchableOption[] = useMemo(
    () => locations.map((l) => ({ value: l.id, label: l.label, description: `Code ${l.code}` })),
    [locations]
  );

  const variantOptions: SearchableOption[] = useMemo(
    () => variants.map((v) => ({ value: v.id, label: v.name, description: `Réf. ${v.sku}` })),
    [variants]
  );

  const handleCreateSupplier = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/procurement/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: supCode.trim(),
          name: supName.trim(),
          phone: supPhone.trim() || undefined,
          paymentTermsDays: Number(supTerms) || 0
        })
      });
      setSupCode('');
      setSupName('');
      setSupPhone('');
      setSupOpen(false);
      setFeedback({ tone: 'success', text: 'Fournisseur enregistré.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création fournisseur.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePo = async (e: FormEvent) => {
    e.preventDefault();
    if (!poSupplierId || !poLocationId || !poVariantId) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/procurement/purchase-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId: poSupplierId,
          destinationLocationId: poLocationId,
          lines: [
            {
              variantId: poVariantId,
              orderedQty: Number(poQty),
              unitCostMinor: Math.round(Number(poUnitCost || 0) * factor)
            }
          ]
        })
      });
      setPoOpen(false);
      setFeedback({ tone: 'success', text: 'Bon de commande fournisseur créé en brouillon.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du bon de commande.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePoAction = async (po: PurchaseOrder, action: 'order' | 'receive' | 'cancel') => {
    setFeedback(null);
    try {
      if (action === 'receive') {
        const remainingLines = po.lines
          .map((l) => ({ lineId: l.id, quantityReceived: Math.max(0, l.orderedQty - l.receivedQty) }))
          .filter((l) => l.quantityReceived > 0);
        if (remainingLines.length === 0) return;
        await apiRequest(`/api/v1/procurement/purchase-orders/${po.id}/receive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lines: remainingLines, updateCatalogCost: true })
        });
        setFeedback({
          tone: 'success',
          text: `Réception enregistrée pour ${po.poNumber} : stocks et coûts mis à jour.`
        });
      } else {
        await apiRequest(`/api/v1/procurement/purchase-orders/${po.id}/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        setFeedback({ tone: 'success', text: `Statut mis à jour sur ${po.poNumber}.` });
      }
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Action achat refusée.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M16_PROCUREMENT"
      requiredPermissions={['procurement:view:all']}
    >
      <PageHeader
        title="Achats & Fournisseurs"
        subtitle="Gestion du référentiel fournisseurs, bons de commande et réceptions en stock."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <Button variant="outline" onClick={() => setSupOpen(true)}>
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Nouveau fournisseur
            </Button>
            <Button onClick={() => setPoOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouveau bon de commande
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Achats'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <SurfaceCard title={`Bons de commande (${orders.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={orders}
            rowKey={(po) => po.id}
            emptyTitle="Aucun bon de commande fournisseur"
            emptyDescription="Créez un fournisseur puis émettez votre premier bon de commande."
            columns={[
              {
                key: 'num',
                header: 'Numéro',
                render: (po) => <span className="font-semibold text-ink-primary">{po.poNumber}</span>
              },
              { key: 'sup', header: 'Fournisseur', render: (po) => po.supplier.name },
              {
                key: 'lines',
                header: 'Lignes',
                align: 'right',
                numeric: true,
                render: (po) => String(po.lines.length)
              },
              {
                key: 'tot',
                header: 'Total',
                align: 'right',
                numeric: true,
                render: (po) => (
                  <MoneyValue
                    amountMinor={po.totalMinor}
                    exponent={bootstrap.currencyExponent}
                    currencySymbol={bootstrap.currencySymbol}
                    className="font-semibold"
                  />
                )
              },
              {
                key: 'st',
                header: 'Statut',
                render: (po) => {
                  const meta = getPoStatusMeta(po.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'act',
                header: 'Actions',
                align: 'right',
                render: (po) => (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {po.status === 'draft' ? (
                      <Button size="sm" variant="outline" onClick={() => void handlePoAction(po, 'order')}>
                        Émettre
                      </Button>
                    ) : null}
                    {(po.status === 'ordered' || po.status === 'partially_received') ? (
                      <Button size="sm" onClick={() => void handlePoAction(po, 'receive')}>
                        <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Réceptionner
                      </Button>
                    ) : null}
                    {(po.status === 'draft' || po.status === 'ordered') ? (
                      <Button
                        size="sm"
                        variant="destructive-outline"
                        onClick={() => void handlePoAction(po, 'cancel')}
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

      {/* Modal fournisseur */}
      <Dialog open={supOpen} onOpenChange={setSupOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau fournisseur</DialogTitle>
            <DialogDescription>Ajoutez un fournisseur au référentiel de votre instance.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateSupplier(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sup-code">Code fournisseur *</Label>
              <Input id="sup-code" required placeholder="Ex. SUP-01" value={supCode} onChange={(e) => setSupCode(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-name">Nom commercial *</Label>
              <Input id="sup-name" required value={supName} onChange={(e) => setSupName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sup-phone">Téléphone</Label>
                <Input id="sup-phone" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-terms">Délai de paiement (jours)</Label>
                <Input id="sup-terms" type="number" min={0} value={supTerms} onChange={(e) => setSupTerms(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSupOpen(false)}>Annuler</Button>
              <Button type="submit" loading={submitting}>Enregistrer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal bon de commande */}
      <Dialog open={poOpen} onOpenChange={setPoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau bon de commande fournisseur</DialogTitle>
            <DialogDescription>La réception alimentera automatiquement l’emplacement sélectionné.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreatePo(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Fournisseur *</Label>
              <SearchableSelect options={supplierOptions} value={poSupplierId} onChange={setPoSupplierId} placeholder="Sélectionner un fournisseur…" />
            </div>
            <div className="space-y-1.5">
              <Label>Emplacement de réception *</Label>
              <SearchableSelect options={locationOptions} value={poLocationId} onChange={setPoLocationId} placeholder="Sélectionner un dépôt…" />
            </div>
            <div className="space-y-1.5">
              <Label>Produit / Variante *</Label>
              <SearchableSelect options={variantOptions} value={poVariantId} onChange={setPoVariantId} placeholder="Sélectionner un article…" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="po-qty">Quantité *</Label>
                <Input id="po-qty" type="number" min={1} required value={poQty} onChange={(e) => setPoQty(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-cost">Coût unitaire ({bootstrap.currencySymbol}) *</Label>
                <Input id="po-cost" type="number" min={0} step="any" required value={poUnitCost} onChange={(e) => setPoUnitCost(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPoOpen(false)}>Annuler</Button>
              <Button type="submit" loading={submitting}>Créer le bon de commande</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
