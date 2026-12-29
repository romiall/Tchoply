'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeftRight, Boxes, History, Plus, RefreshCw } from 'lucide-react';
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
  PermissionGate,
  ReasonField,
  SearchableSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatCard,
  StatusBadge,
  SurfaceCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type SearchableOption
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime, getStockMovementMeta } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface BalanceRow {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  locationId: string;
  locationLabel: string;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  isBelowThreshold: boolean;
}

interface MovementRow {
  id: string;
  movementType: string;
  deltaPhysical: string | number;
  deltaReserved: string | number;
  reason: string;
  createdAt: string;
  variant: { sku: string; label: string };
  location: { code: string; label: string };
}

interface LocationOptionItem {
  id: string;
  code: string;
  label: string;
  isDefault: boolean;
}

interface CatalogLookupItem {
  id: string;
  reference: string;
  name: string;
  variants: Array<{ id: string; sku: string; label: string }>;
}

function formatSignedDelta(value: string | number): string {
  const n = Number(value);
  if (Number.isNaN(n) || n === 0) return '0';
  return n > 0 ? `+${n}` : `${n}`;
}

export default function StocksPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [alerts, setAlerts] = useState<BalanceRow[]>([]);
  const [locations, setLocations] = useState<LocationOptionItem[]>([]);
  const [products, setProducts] = useState<CatalogLookupItem[]>([]);

  // Modal nouveau mouvement motivé (zéro UUID)
  const [moveOpen, setMoveOpen] = useState(false);
  const [movementKind, setMovementKind] = useState<'entries' | 'exits' | 'losses'>('entries');
  const [variantId, setVariantId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const loadStocks = useCallback(async () => {
    setLoading(true);
    try {
      const [b, m, a, locs, prodRes] = await Promise.all([
        apiRequest<BalanceRow[]>('/api/v1/stocks/balances'),
        apiRequest<MovementRow[]>('/api/v1/stocks/movements?limit=40'),
        apiRequest<BalanceRow[]>('/api/v1/stocks/alerts'),
        apiRequest<LocationOptionItem[]>('/api/v1/stocks/locations').catch(() => []),
        apiRequest<{ items: CatalogLookupItem[] }>('/api/v1/catalog/products').catch(() => ({
          items: []
        }))
      ]);
      setBalances(b);
      setMovements(m);
      setAlerts(a);
      setLocations(locs);
      setProducts(prodRes.items);
      const defaultLoc = locs.find((l) => l.isDefault) ?? locs[0];
      if (defaultLoc) {
        setLocationId((prev) => prev || defaultLoc.id);
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les stocks.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadStocks();
  }, [actor, loadStocks]);

  const variantOptions: SearchableOption[] = useMemo(() => {
    const opts: SearchableOption[] = [];
    for (const p of products) {
      for (const v of p.variants) {
        opts.push({
          value: v.id,
          label: `${p.name}${v.label && v.label !== p.name ? ` — ${v.label}` : ''}`,
          description: `Réf. ${v.sku}`,
          keywords: `${p.name} ${p.reference} ${v.sku} ${v.label}`
        });
      }
    }
    return opts;
  }, [products]);

  const locationOptions: SearchableOption[] = useMemo(
    () =>
      locations.map((loc) => ({
        value: loc.id,
        label: loc.label,
        description: `Code ${loc.code}`,
        badge: loc.isDefault ? 'Principal' : undefined
      })),
    [locations]
  );

  const totals = useMemo(() => {
    const physical = balances.reduce((s, b) => s + b.physicalQty, 0);
    const reserved = balances.reduce((s, b) => s + b.reservedQty, 0);
    const available = balances.reduce((s, b) => s + b.availableQty, 0);
    return { physical, reserved, available };
  }, [balances]);

  const handleSubmitMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!variantId || !locationId) {
      setFeedback({
        tone: 'danger',
        text: 'Sélectionnez un produit et un emplacement avant de valider.'
      });
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/stocks/${movementKind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId,
          locationId,
          quantity: Number(quantity),
          reason
        })
      });
      setReason('');
      setQuantity('1');
      setMoveOpen(false);
      setFeedback({ tone: 'success', text: 'Mouvement enregistré dans le journal de stock.' });
      await loadStocks();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Mouvement refusé par le serveur.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BackofficeFrame requiredModule="M05" requiredPermissions={['stocks:view:all']}>
      <PageHeader
        title="Stocks & Mouvements"
        subtitle="Séparation stricte entre stock physique, réservé et disponible. Seule la confirmation serveur réserve réellement les unités."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadStocks()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['stocks:entry:all']}>
              <Button onClick={() => setMoveOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Enregistrer un mouvement
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {alerts.length > 0 ? (
          <InlineAlert tone="warning" title={`${alerts.length} référence(s) sous le seuil d’alerte`}>
            {alerts.map((a) => `${a.productName} (${a.sku} : ${a.availableQty} dispo)`).join(' · ')}
          </InlineAlert>
        ) : null}

        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'success' ? 'Mouvement validé' : 'Erreur stock'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Stock physique total" value={totals.physical} loading={loading} icon={<Boxes className="h-4 w-4" />} />
          <StatCard label="Quantités réservées" value={totals.reserved} loading={loading} icon={<ArrowLeftRight className="h-4 w-4" />} />
          <StatCard label="Quantités disponibles" value={totals.available} loading={loading} icon={<Boxes className="h-4 w-4" />} />
          <StatCard
            label="Alertes seuil bas"
            value={alerts.length}
            loading={loading}
            icon={<AlertTriangle className="h-4 w-4" />}
            badge={
              <StatusBadge
                tone={alerts.length > 0 ? 'warning' : 'success'}
                label={alerts.length > 0 ? 'À réapprovisionner' : 'Conforme'}
              />
            }
          />
        </div>

        <Tabs defaultValue="balances">
          <TabsList>
            <TabsTrigger value="balances">
              <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
              Disponibilités ({balances.length})
            </TabsTrigger>
            <TabsTrigger value="movements">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Journal des mouvements ({movements.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="balances">
            <SurfaceCard noPadding>
              <DataTable
                loading={loading}
                rows={balances}
                rowKey={(b) => b.id}
                emptyTitle="Aucun solde de stock enregistré"
                emptyDescription="Enregistrez une première entrée de stock motivée pour initialiser vos quantités."
                emptyAction={
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['stocks:entry:all']}
                  >
                    <Button size="sm" onClick={() => setMoveOpen(true)}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Enregistrer une entrée
                    </Button>
                  </PermissionGate>
                }
                columns={[
                  {
                    key: 'prod',
                    header: 'Produit',
                    render: (b) => (
                      <div>
                        <span className="font-semibold text-ink-primary">{b.productName}</span>
                        <span className="block font-mono text-xs text-ink-muted">{b.sku}</span>
                      </div>
                    )
                  },
                  { key: 'loc', header: 'Emplacement', render: (b) => b.locationLabel },
                  {
                    key: 'phys',
                    header: 'Physique',
                    align: 'right',
                    numeric: true,
                    render: (b) => <span className="font-medium">{b.physicalQty}</span>
                  },
                  {
                    key: 'res',
                    header: 'Réservé',
                    align: 'right',
                    numeric: true,
                    render: (b) => <span className="text-ink-secondary">{b.reservedQty}</span>
                  },
                  {
                    key: 'avail',
                    header: 'Disponible',
                    align: 'right',
                    numeric: true,
                    render: (b) => (
                      <StatusBadge
                        tone={b.isBelowThreshold ? 'warning' : 'success'}
                        label={`${b.availableQty} unité(s)`}
                      />
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          <TabsContent value="movements">
            <SurfaceCard noPadding>
              <DataTable
                loading={loading}
                rows={movements}
                rowKey={(m) => m.id}
                emptyTitle="Aucun mouvement enregistré"
                columns={[
                  {
                    key: 'date',
                    header: 'Date',
                    render: (m) => (
                      <span className="text-xs text-ink-secondary whitespace-nowrap">
                        {formatDateTime(m.createdAt)}
                      </span>
                    )
                  },
                  {
                    key: 'type',
                    header: 'Type',
                    render: (m) => {
                      const meta = getStockMovementMeta(m.movementType);
                      return <StatusBadge tone={meta.tone} label={meta.label} />;
                    }
                  },
                  {
                    key: 'sku',
                    header: 'Article',
                    render: (m) => (
                      <div>
                        <span className="font-medium text-ink-primary">{m.variant.label}</span>
                        <span className="block font-mono text-xs text-ink-muted">{m.variant.sku}</span>
                      </div>
                    )
                  },
                  { key: 'loc', header: 'Emplacement', render: (m) => m.location.label },
                  {
                    key: 'dp',
                    header: 'Var. physique',
                    align: 'right',
                    numeric: true,
                    render: (m) => (
                      <span className="font-semibold">{formatSignedDelta(m.deltaPhysical)}</span>
                    )
                  },
                  {
                    key: 'dr',
                    header: 'Var. réservé',
                    align: 'right',
                    numeric: true,
                    render: (m) => (
                      <span className="text-ink-secondary">{formatSignedDelta(m.deltaReserved)}</span>
                    )
                  },
                  { key: 'reason', header: 'Motif', render: (m) => m.reason }
                ]}
              />
            </SurfaceCard>
          </TabsContent>
        </Tabs>
      </div>

      {/* Modal mouvement de stock tracé (sélecteurs recherchables) */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Enregistrer un mouvement de stock</DialogTitle>
            <DialogDescription>
              Toute variation est inscrite dans le journal immuable avec son motif métier.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSubmitMovement(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="stock-kind">Type de mouvement *</Label>
              <Select
                value={movementKind}
                onValueChange={(v) => setMovementKind(v as 'entries' | 'exits' | 'losses')}
              >
                <SelectTrigger id="stock-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="entries">Entrée de stock (réception)</SelectItem>
                  <SelectItem value="exits">Sortie de stock</SelectItem>
                  <SelectItem value="losses">Déclaration de perte / casse</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-variant">Produit / Variante *</Label>
              <SearchableSelect
                id="stock-variant"
                options={variantOptions}
                value={variantId}
                onChange={setVariantId}
                placeholder="Choisir un article…"
                searchPlaceholder="Rechercher par nom ou référence SKU…"
                emptyText="Aucun article trouvé dans le catalogue."
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="stock-location">Emplacement *</Label>
                <SearchableSelect
                  id="stock-location"
                  options={locationOptions}
                  value={locationId}
                  onChange={setLocationId}
                  placeholder="Choisir un emplacement…"
                  searchPlaceholder="Rechercher un dépôt…"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stock-qty">Quantité *</Label>
                <Input
                  id="stock-qty"
                  type="number"
                  min="0.001"
                  step="any"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
            </div>

            <ReasonField
              id="stock-movement-reason"
              label="Motif du mouvement"
              value={reason}
              onChange={setReason}
              placeholder="Ex. Réception bon fournisseur n°…, casse constatée en magasin…"
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMoveOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Valider le mouvement
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
