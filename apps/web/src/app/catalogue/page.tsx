'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Package, Plus, RefreshCw, Search, Tag } from 'lucide-react';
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
  MoneyValue,
  PageHeader,
  PermissionGate,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatCard,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface CatalogProductItem {
  id: string;
  reference: string;
  name: string;
  status: 'active' | 'archived';
  category: { id: string; code: string; name: string } | null;
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    effectivePrice: {
      appliedType: 'promo' | 'sale';
      amountMinor: number;
      currencyCode: string;
      currencyExponent: number;
    } | null;
    prices: Array<{ priceType: 'sale' | 'promo' | 'cost'; amountMinor: number; currencyCode: string }>;
    indicativeStock: { physicalQty: number; reservedQty: number; availableQty: number };
  }>;
}

export default function CataloguePage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [items, setItems] = useState<CatalogProductItem[]>([]);

  // Modal nouveau produit
  const [createOpen, setCreateOpen] = useState(false);
  const [newRef, setNewRef] = useState('');
  const [newName, setNewName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal définir tarif
  const [priceTarget, setPriceTarget] = useState<{
    productName: string;
    variantId: string;
    sku: string;
  } | null>(null);
  const [priceType, setPriceType] = useState<'sale' | 'promo' | 'cost'>('sale');
  const [priceAmount, setPriceAmount] = useState('');

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const canViewCost = actor?.permissions.includes('catalog:view_cost:all') ?? false;
  const canManagePrices =
    (actor?.permissions.includes('catalog:manage_prices:all') ?? false) ||
    (actor?.permissions.includes('catalog:manage_cost:all') ?? false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (status && status !== 'all') params.set('status', status);
      const data = await apiRequest<{ items: CatalogProductItem[] }>(
        `/api/v1/catalog/products?${params.toString()}`
      );
      setItems(data.items);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger le catalogue.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest, search, status]);

  useEffect(() => {
    if (actor) void loadProducts();
  }, [actor, loadProducts]);

  const metrics = useMemo(() => {
    const active = items.filter((p) => p.status === 'active').length;
    const archived = items.filter((p) => p.status === 'archived').length;
    const withPromo = items.filter((p) => p.variants[0]?.effectivePrice?.appliedType === 'promo').length;
    return { total: items.length, active, archived, withPromo };
  }, [items]);

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/catalog/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: newRef.trim(), name: newName.trim() })
      });
      setNewRef('');
      setNewName('');
      setCreateOpen(false);
      setFeedback({ tone: 'success', text: 'Produit et variante par défaut créés.' });
      await loadProducts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur lors de la création.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePrice = async (e: FormEvent) => {
    e.preventDefault();
    if (!priceTarget) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const factor = 10 ** Math.max(0, bootstrap.currencyExponent);
      const amountMinor = Math.round(Number(priceAmount) * factor);
      await apiRequest(`/api/v1/catalog/variants/${priceTarget.variantId}/prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priceType,
          amountMinor,
          currencyCode: bootstrap.currencyCode
        })
      });
      setPriceTarget(null);
      setPriceAmount('');
      setFeedback({ tone: 'success', text: 'Tarif enregistré côté serveur.' });
      await loadProducts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de mise à jour du tarif.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BackofficeFrame requiredModule="M04" requiredPermissions={['catalog:view:all']}>
      <PageHeader
        title="Catalogue produits"
        subtitle="Référentiel articles, tarification centralisée côté serveur et disponibilités indicatives."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadProducts()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['catalog:create:all']}>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouveau produit
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'success' ? 'Catalogue mis à jour' : 'Action impossible'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Produits affichés" value={metrics.total} loading={loading} icon={<Package className="h-4 w-4" />} />
          <StatCard label="Actifs" value={metrics.active} loading={loading} icon={<Package className="h-4 w-4" />} />
          <StatCard label="En promotion" value={metrics.withPromo} loading={loading} icon={<Tag className="h-4 w-4" />} />
          <StatCard label="Archivés" value={metrics.archived} loading={loading} icon={<Package className="h-4 w-4" />} />
        </div>

        <FilterBar>
          <div className="relative flex-1 min-w-[14rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              placeholder="Rechercher par nom, référence ou SKU…"
              aria-label="Rechercher un produit"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadProducts();
              }}
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-48">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="Filtrer par statut produit">
                <SelectValue placeholder="Tous les statuts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les statuts</SelectItem>
                <SelectItem value="active">Actifs</SelectItem>
                <SelectItem value="archived">Archivés</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadProducts()}>
            Rechercher
          </Button>
        </FilterBar>

        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={items}
            rowKey={(p) => p.id}
            emptyTitle="Aucun produit trouvé"
            emptyDescription="Créez un premier produit ou élargissez vos critères de recherche."
            emptyAction={
              <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['catalog:create:all']}>
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Nouveau produit
                </Button>
              </PermissionGate>
            }
            columns={[
              {
                key: 'name',
                header: 'Produit',
                render: (p) => (
                  <div>
                    <span className="font-semibold text-ink-primary">{p.name}</span>
                    {p.category ? (
                      <span className="block text-xs text-ink-secondary">{p.category.name}</span>
                    ) : null}
                  </div>
                )
              },
              {
                key: 'ref',
                header: 'Référence',
                render: (p) => (
                  <span className="rounded bg-surface-muted px-2 py-0.5 font-mono text-xs text-ink-primary">
                    {p.reference}
                  </span>
                )
              },
              {
                key: 'status',
                header: 'Statut',
                render: (p) => (
                  <StatusBadge
                    tone={p.status === 'active' ? 'success' : 'neutral'}
                    label={p.status === 'active' ? 'Actif' : 'Archivé'}
                  />
                )
              },
              {
                key: 'price',
                header: 'Prix de vente',
                align: 'right',
                numeric: true,
                render: (p) => {
                  const eff = p.variants[0]?.effectivePrice;
                  if (!eff) return <span className="text-xs text-ink-muted">Non défini</span>;
                  return (
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <MoneyValue
                        amountMinor={eff.amountMinor}
                        exponent={eff.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                        className="font-semibold"
                      />
                      {eff.appliedType === 'promo' ? (
                        <StatusBadge tone="info" label="Promo" />
                      ) : null}
                    </div>
                  );
                }
              },
              ...(canViewCost
                ? [
                    {
                      key: 'cost',
                      header: 'Coût d’achat',
                      align: 'right' as const,
                      numeric: true,
                      render: (p: CatalogProductItem) => {
                        const cost = p.variants[0]?.prices.find((pr) => pr.priceType === 'cost');
                        return cost ? (
                          <MoneyValue
                            amountMinor={cost.amountMinor}
                            exponent={bootstrap.currencyExponent}
                            currencySymbol={bootstrap.currencySymbol}
                          />
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        );
                      }
                    }
                  ]
                : []),
              {
                key: 'stock',
                header: 'Dispo. indicative',
                align: 'right',
                numeric: true,
                render: (p) => {
                  const qty = p.variants[0]?.indicativeStock.availableQty ?? 0;
                  return (
                    <StatusBadge
                      tone={qty > 0 ? 'success' : 'warning'}
                      label={`${qty} unité(s)`}
                    />
                  );
                }
              },
              ...(canManagePrices
                ? [
                    {
                      key: 'actions',
                      header: 'Tarification',
                      align: 'right' as const,
                      render: (p: CatalogProductItem) => {
                        const firstVar = p.variants[0];
                        if (!firstVar) return null;
                        return (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPriceTarget({
                                productName: p.name,
                                variantId: firstVar.id,
                                sku: firstVar.sku
                              });
                              setPriceType('sale');
                              setPriceAmount('');
                            }}
                          >
                            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                            Tarifier
                          </Button>
                        );
                      }
                    }
                  ]
                : [])
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Modal nouveau produit */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau produit</DialogTitle>
            <DialogDescription>
              Une variante par défaut est créée automatiquement avec la référence indiquée.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateProduct(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="prod-ref">Référence / SKU *</Label>
              <Input
                id="prod-ref"
                required
                placeholder="Ex. PRD-001"
                value={newRef}
                onChange={(e) => setNewRef(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prod-name">Désignation du produit *</Label>
              <Input
                id="prod-name"
                required
                placeholder="Ex. Panneau solaire 300W"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer le produit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal tarification */}
      <Dialog open={Boolean(priceTarget)} onOpenChange={(o) => { if (!o) setPriceTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Définir un tarif</DialogTitle>
            <DialogDescription>
              {priceTarget
                ? `${priceTarget.productName} (Réf. ${priceTarget.sku}) — les tarifs font foi côté serveur.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSavePrice(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="price-type">Type de tarif</Label>
              <Select value={priceType} onValueChange={(v) => setPriceType(v as 'sale' | 'promo' | 'cost')}>
                <SelectTrigger id="price-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sale">Prix de vente standard</SelectItem>
                  <SelectItem value="promo">Prix promotionnel</SelectItem>
                  {actor?.permissions.includes('catalog:manage_cost:all') ? (
                    <SelectItem value="cost">Coût d’achat (confidentiel)</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price-amount">Montant ({bootstrap.currencySymbol}) *</Label>
              <Input
                id="price-amount"
                type="number"
                min={0}
                step="any"
                required
                placeholder="0"
                value={priceAmount}
                onChange={(e) => setPriceAmount(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPriceTarget(null)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Enregistrer le tarif
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
