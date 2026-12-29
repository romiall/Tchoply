'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  XCircle
} from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  ConfirmDialog,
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
  ReasonField,
  SearchableSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  SheetContent,
  StatCard,
  StatusBadge,
  SurfaceCard,
  type SearchableOption
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatCurrency,
  getOrderStatusMeta,
  getReturnStatusMeta
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface OrderLine {
  id: string;
  skuSnapshot: string;
  productNameSnapshot?: string;
  quantity: number;
  unitPriceMinor?: number;
  lineTotalMinor: number;
}

interface OrderItem {
  id: string;
  orderNumber: string | null;
  status: string;
  returnStatus: 'none' | 'partial' | 'full';
  summaryRevision: number;
  totalMinor: number;
  currencyCode: string;
  currencyExponent: number;
  createdAt?: string;
  contact: { id: string; fullName: string };
  lines: OrderLine[];
}

interface ContactLookupItem {
  id: string;
  fullName: string;
  lifecycleStatus: string;
  identities: Array<{ normalizedValue: string }>;
}

interface CatalogProductLookupItem {
  id: string;
  reference: string;
  name: string;
  status: 'active' | 'archived';
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    effectivePrice: {
      appliedType: 'promo' | 'sale';
      amountMinor: number;
      currencyExponent: number;
    } | null;
    indicativeStock: { availableQty: number };
  }>;
}

interface DraftLineInput {
  key: string;
  variantId: string;
  quantity: string;
}

const ORDER_STATUS_OPTIONS = [
  { value: 'all', label: 'Tous les statuts' },
  { value: 'draft', label: 'Brouillon' },
  { value: 'awaiting_confirmation', label: 'En attente de confirmation' },
  { value: 'confirmed', label: 'Confirmée' },
  { value: 'preparing', label: 'En préparation' },
  { value: 'ready', label: 'Prête à livrer' },
  { value: 'in_delivery', label: 'En livraison' },
  { value: 'delivery_issue', label: 'Incident livraison' },
  { value: 'delivered', label: 'Livrée' },
  { value: 'cancelled', label: 'Annulée' }
];

export default function CommandesPage() {
  const { actor, bootstrap, apiRequest } = useSession();

  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [orders, setOrders] = useState<OrderItem[]>([]);

  // Référentiels pour sélecteurs recherchables (aucune saisie d'UUID)
  const [contacts, setContacts] = useState<ContactLookupItem[]>([]);
  const [products, setProducts] = useState<CatalogProductLookupItem[]>([]);

  // Dialogue création de brouillon
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLineInput[]>([
    { key: 'line-1', variantId: '', quantity: '1' }
  ]);
  const [submitting, setSubmitting] = useState(false);

  // Tiroir détail & confirmations
  const [detailOrder, setDetailOrder] = useState<OrderItem | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<OrderItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
      const data = await apiRequest<{ items: OrderItem[] }>(`/api/v1/orders?${params.toString()}`);
      setOrders(data.items);
      setDetailOrder((prev) => (prev ? data.items.find((i) => i.id === prev.id) ?? null : null));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les commandes.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest, statusFilter]);

  const loadLookups = useCallback(async () => {
    const [cRes, pRes] = await Promise.all([
      apiRequest<{ items: ContactLookupItem[] }>('/api/v1/contacts?pageSize=100').catch(() => ({ items: [] })),
      apiRequest<{ items: CatalogProductLookupItem[] }>('/api/v1/catalog/products?status=active').catch(() => ({
        items: []
      }))
    ]);
    setContacts(cRes.items);
    setProducts(pRes.items.filter((p) => p.status === 'active'));
  }, [apiRequest]);

  useEffect(() => {
    if (!actor) return;
    void loadOrders();
    void loadLookups();
  }, [actor, loadOrders, loadLookups]);

  const contactOptions: SearchableOption[] = useMemo(
    () =>
      contacts.map((c) => ({
        value: c.id,
        label: c.fullName,
        description: c.identities.map((i) => i.normalizedValue).join(' · ') || 'Aucune coordonnée',
        badge: c.lifecycleStatus === 'customer' ? 'Client' : 'Prospect',
        keywords: `${c.fullName} ${c.identities.map((i) => i.normalizedValue).join(' ')}`
      })),
    [contacts]
  );

  const variantOptions: SearchableOption[] = useMemo(() => {
    const opts: SearchableOption[] = [];
    for (const product of products) {
      for (const variant of product.variants) {
        const priceLabel = variant.effectivePrice
          ? formatCurrency(
              variant.effectivePrice.amountMinor,
              variant.effectivePrice.currencyExponent,
              bootstrap.currencySymbol
            )
          : 'Prix à définir';
        opts.push({
          value: variant.id,
          label: `${product.name}${variant.label && variant.label !== product.name ? ` — ${variant.label}` : ''}`,
          description: `Réf. ${variant.sku} · ${priceLabel}`,
          badge: `${variant.indicativeStock.availableQty} dispo`,
          keywords: `${product.name} ${product.reference} ${variant.sku} ${variant.label}`
        });
      }
    }
    return opts;
  }, [products, bootstrap.currencySymbol]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => {
      const num = (o.orderNumber ?? `brouillon`).toLowerCase();
      const client = o.contact.fullName.toLowerCase();
      const skus = o.lines.map((l) => l.skuSnapshot.toLowerCase()).join(' ');
      return num.includes(q) || client.includes(q) || skus.includes(q);
    });
  }, [orders, searchQuery]);

  const metrics = useMemo(() => {
    const draftOrPending = orders.filter(
      (o) => o.status === 'draft' || o.status === 'awaiting_confirmation'
    ).length;
    const inProgress = orders.filter((o) =>
      ['confirmed', 'preparing', 'ready', 'in_delivery'].includes(o.status)
    ).length;
    const delivered = orders.filter((o) => o.status === 'delivered').length;
    return { total: orders.length, draftOrPending, inProgress, delivered };
  }, [orders]);

  const handleAddLine = () => {
    setDraftLines((prev) => [
      ...prev,
      { key: `line-${Date.now()}-${prev.length}`, variantId: '', quantity: '1' }
    ]);
  };

  const handleRemoveLine = (key: string) => {
    setDraftLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  };

  const handleCreateDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedContactId) {
      setFeedback({ tone: 'danger', text: 'Veuillez sélectionner un client.' });
      return;
    }
    const validLines = draftLines
      .filter((l) => l.variantId && Number(l.quantity) > 0)
      .map((l) => ({ variantId: l.variantId, quantity: Number(l.quantity) }));

    if (validLines.length === 0) {
      setFeedback({ tone: 'danger', text: 'Ajoutez au moins un produit avec une quantité valide.' });
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: selectedContactId,
          lines: validLines
        })
      });
      setCreateOpen(false);
      setSelectedContactId('');
      setDraftLines([{ key: 'line-1', variantId: '', quantity: '1' }]);
      setFeedback({
        tone: 'success',
        text: 'Brouillon de commande créé avec tarifs calculés côté serveur.'
      });
      await loadOrders();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du brouillon.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (order: OrderItem) => {
    setFeedback(null);
    setActionBusyId(order.id);
    setConfirmTarget(null);
    try {
      const idempotencyKey = `confirm-${order.id}-rev-${order.summaryRevision}`;
      await apiRequest(`/api/v1/orders/${order.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedSummaryRevision: order.summaryRevision,
          idempotencyKey
        })
      });
      setFeedback({
        tone: 'success',
        text: 'Commande confirmée, numérotée et stock réservé.'
      });
      await loadOrders();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de confirmation de la commande.'
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handlePreparationStep = async (orderId: string, step: 'prepare' | 'ready') => {
    setFeedback(null);
    setActionBusyId(orderId);
    try {
      await apiRequest(`/api/v1/orders/${orderId}/${step}`, { method: 'POST' });
      setFeedback({
        tone: 'success',
        text: step === 'prepare' ? 'Commande passée en préparation.' : 'Commande marquée prête à livrer.'
      });
      await loadOrders();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Transition refusée.'
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || cancelReason.trim().length < 3) return;
    setFeedback(null);
    setActionBusyId(cancelTarget.id);
    try {
      await apiRequest(`/api/v1/orders/${cancelTarget.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason.trim() })
      });
      setCancelTarget(null);
      setCancelReason('');
      setDetailOrder(null);
      setFeedback({
        tone: 'success',
        text: 'Commande annulée et réservations de stock libérées.'
      });
      await loadOrders();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Annulation refusée par le serveur.'
      });
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M06"
      requiredPermissions={['orders:view:all', 'orders:view:assigned_only']}
    >
      <PageHeader
        title="Commandes"
        subtitle="Suivi des brouillons, confirmations avec réservation de stock et préparation logistique."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadOrders()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouvelle commande
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'success' ? 'Opération enregistrée' : 'Action impossible'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        {/* Synthèse sobre des statuts (données réelles issues de la liste chargée) */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Commandes affichées"
            value={metrics.total}
            loading={loading}
            icon={<ShoppingBag className="h-4 w-4" />}
          />
          <StatCard
            label="Brouillons & à confirmer"
            value={metrics.draftOrPending}
            loading={loading}
            icon={<ClipboardList className="h-4 w-4" />}
          />
          <StatCard
            label="En cours de traitement"
            value={metrics.inProgress}
            loading={loading}
            icon={<Truck className="h-4 w-4" />}
          />
          <StatCard
            label="Livrées"
            value={metrics.delivered}
            loading={loading}
            icon={<CheckCircle2 className="h-4 w-4" />}
          />
        </div>

        {/* Barre de recherche et filtre statut */}
        <FilterBar>
          <div className="relative flex-1 min-w-[14rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par numéro, client ou référence produit…"
              aria-label="Rechercher une commande"
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-56">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Filtrer par statut">
                <SelectValue placeholder="Tous les statuts" />
              </SelectTrigger>
              <SelectContent>
                {ORDER_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(searchQuery || statusFilter !== 'all') ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
            >
              Réinitialiser
            </Button>
          ) : null}
        </FilterBar>

        {/* Tableau principal */}
        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={filteredOrders}
            rowKey={(o) => o.id}
            emptyTitle="Aucune commande trouvée"
            emptyDescription={
              searchQuery || statusFilter !== 'all'
                ? 'Essayez d’élargir votre recherche ou de réinitialiser les filtres.'
                : 'Créez un premier brouillon de commande pour démarrer un cycle de vente.'
            }
            emptyAction={
              <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Nouvelle commande
                </Button>
              </PermissionGate>
            }
            columns={[
              {
                key: 'num',
                header: 'Référence',
                render: (o) => (
                  <div>
                    <span className="font-semibold text-ink-primary">
                      {o.orderNumber ?? 'Brouillon'}
                    </span>
                    <span className="block text-xs text-ink-muted">
                      Révision {o.summaryRevision} · {o.lines.length} article(s)
                    </span>
                  </div>
                )
              },
              {
                key: 'contact',
                header: 'Client',
                render: (o) => <span className="font-medium text-ink-primary">{o.contact.fullName}</span>
              },
              {
                key: 'status',
                header: 'Statut',
                render: (o) => {
                  const st = getOrderStatusMeta(o.status);
                  const ret = getReturnStatusMeta(o.returnStatus);
                  return (
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge tone={st.tone} label={st.label} />
                      {ret ? <StatusBadge tone={ret.tone} label={ret.label} /> : null}
                    </div>
                  );
                }
              },
              {
                key: 'total',
                header: 'Total',
                align: 'right',
                numeric: true,
                render: (o) => (
                  <MoneyValue
                    amountMinor={o.totalMinor}
                    exponent={o.currencyExponent}
                    currencySymbol={bootstrap.currencySymbol}
                    className="font-semibold"
                  />
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (o) => (
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {(o.status === 'draft' || o.status === 'awaiting_confirmation') ? (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['orders:confirm:all']}
                      >
                        <Button
                          size="sm"
                          loading={actionBusyId === o.id}
                          onClick={() => setConfirmTarget(o)}
                        >
                          Confirmer
                        </Button>
                      </PermissionGate>
                    ) : null}
                    {o.status === 'confirmed' ? (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['orders:prepare:assigned_only', 'orders:confirm:all']}
                      >
                        <Button
                          size="sm"
                          variant="outline"
                          loading={actionBusyId === o.id}
                          onClick={() => void handlePreparationStep(o.id, 'prepare')}
                        >
                          Préparer
                        </Button>
                      </PermissionGate>
                    ) : null}
                    {o.status === 'preparing' ? (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['orders:prepare:assigned_only', 'orders:confirm:all']}
                      >
                        <Button
                          size="sm"
                          variant="outline"
                          loading={actionBusyId === o.id}
                          onClick={() => void handlePreparationStep(o.id, 'ready')}
                        >
                          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Prête
                        </Button>
                      </PermissionGate>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setDetailOrder(o)}
                      aria-label={`Consulter ${o.orderNumber ?? 'le brouillon'}`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Détail
                    </Button>
                  </div>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Modal création de brouillon (sélecteurs avec recherche) */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Nouvelle commande (brouillon)</DialogTitle>
            <DialogDescription>
              Sélectionnez le client et les articles. Les tarifs, promotions et disponibilités sont vérifiés par le serveur à la confirmation.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleCreateDraft(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="order-contact">Client *</Label>
              <SearchableSelect
                id="order-contact"
                options={contactOptions}
                value={selectedContactId}
                onChange={setSelectedContactId}
                placeholder="Sélectionner un client…"
                searchPlaceholder="Rechercher par nom ou téléphone…"
                emptyText="Aucun contact trouvé. Créez d’abord le contact dans CRM."
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label>Articles commandés *</Label>
                <Button type="button" variant="ghost" size="sm" onClick={handleAddLine}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Ajouter une ligne
                </Button>
              </div>

              {draftLines.map((line, idx) => (
                <div
                  key={line.key}
                  className="flex flex-col gap-2 rounded-md border border-line-subtle bg-surface-subtle p-3 sm:flex-row sm:items-end"
                >
                  <div className="flex-1 space-y-1">
                    <Label htmlFor={`order-variant-${idx}`} className="text-[11px] text-ink-secondary">
                      Produit / Variante
                    </Label>
                    <SearchableSelect
                      id={`order-variant-${idx}`}
                      options={variantOptions}
                      value={line.variantId}
                      onChange={(val) =>
                        setDraftLines((prev) =>
                          prev.map((item) => (item.key === line.key ? { ...item, variantId: val } : item))
                        )
                      }
                      placeholder="Choisir un article…"
                      searchPlaceholder="Rechercher par nom ou référence…"
                      emptyText="Aucun produit actif disponible."
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="w-24 space-y-1">
                      <Label htmlFor={`order-qty-${idx}`} className="text-[11px] text-ink-secondary">
                        Quantité
                      </Label>
                      <Input
                        id={`order-qty-${idx}`}
                        type="number"
                        min={1}
                        required
                        value={line.quantity}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((item) =>
                              item.key === line.key ? { ...item, quantity: e.target.value } : item
                            )
                          )
                        }
                      />
                    </div>
                    {draftLines.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveLine(line.key)}
                        aria-label="Retirer cette ligne"
                      >
                        <Trash2 className="h-4 w-4 text-status-danger-fg" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer le brouillon
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Tiroir détail commande */}
      <Dialog open={Boolean(detailOrder)} onOpenChange={(open) => { if (!open) setDetailOrder(null); }}>
        <SheetContent side="right" className="max-w-md p-0">
          {detailOrder ? (
            <div className="flex h-full flex-col">
              <div className="border-b border-line-subtle px-5 py-4 pr-12">
                <DialogTitle>{detailOrder.orderNumber ?? 'Brouillon de commande'}</DialogTitle>
                <p className="mt-1 text-sm text-ink-secondary">{detailOrder.contact.fullName}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <StatusBadge
                    tone={getOrderStatusMeta(detailOrder.status).tone}
                    label={getOrderStatusMeta(detailOrder.status).label}
                  />
                  <StatusBadge tone="neutral" label={`Révision ${detailOrder.summaryRevision}`} />
                </div>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Articles ({detailOrder.lines.length})
                  </h3>
                  <div className="mt-2 divide-y divide-line-subtle rounded-lg border border-line-subtle bg-surface-subtle">
                    {detailOrder.lines.map((line) => (
                      <div key={line.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink-primary">
                            {line.productNameSnapshot ?? line.skuSnapshot}
                          </p>
                          <p className="text-xs text-ink-secondary">
                            Réf. {line.skuSnapshot} · Qté {line.quantity}
                          </p>
                        </div>
                        <MoneyValue
                          amountMinor={line.lineTotalMinor}
                          exponent={detailOrder.currencyExponent}
                          currencySymbol={bootstrap.currencySymbol}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <Separator />

                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-ink-secondary">Total calculé serveur</span>
                  <MoneyValue
                    amountMinor={detailOrder.totalMinor}
                    exponent={detailOrder.currencyExponent}
                    currencySymbol={bootstrap.currencySymbol}
                    className="text-lg font-semibold"
                  />
                </div>
              </div>

              <div className="border-t border-line-subtle bg-surface-subtle p-4 flex flex-wrap justify-end gap-2">
                {!['delivered', 'cancelled', 'in_delivery'].includes(detailOrder.status) ? (
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['orders:cancel:all']}
                  >
                    <Button
                      variant="destructive-outline"
                      size="sm"
                      onClick={() => {
                        setCancelReason('');
                        setCancelTarget(detailOrder);
                      }}
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Annuler la commande
                    </Button>
                  </PermissionGate>
                ) : null}
                {(detailOrder.status === 'draft' || detailOrder.status === 'awaiting_confirmation') ? (
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['orders:confirm:all']}
                  >
                    <Button size="sm" onClick={() => setConfirmTarget(detailOrder)}>
                      Confirmer & Réserver stock
                    </Button>
                  </PermissionGate>
                ) : null}
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Dialog>

      {/* Confirmation atomique de commande (UX/UI §8.3) */}
      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="Confirmer la commande ?"
        description={
          confirmTarget
            ? `La commande pour ${confirmTarget.contact.fullName} (${formatCurrency(confirmTarget.totalMinor, confirmTarget.currencyExponent, bootstrap.currencySymbol)}) recevra un numéro définitif et réservera immédiatement les quantités en stock.`
            : ''
        }
        confirmLabel="Confirmer et réserver"
        onConfirm={() => {
          if (confirmTarget) void handleConfirm(confirmTarget);
        }}
        onCancel={() => setConfirmTarget(null)}
      />

      {/* Dialogue annulation avec motif obligatoire */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => { if (!open) setCancelTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Annuler la commande</DialogTitle>
            <DialogDescription>
              Cette action est définitive. Les réservations de stock encore actives seront libérées automatiquement.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCancelOrder(e)} className="space-y-4">
            <ReasonField
              id="cancel-order-reason"
              label="Motif d’annulation"
              value={cancelReason}
              onChange={setCancelReason}
              placeholder="Ex. Désistement du client avant expédition…"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
                Conserver la commande
              </Button>
              <Button type="submit" variant="destructive" loading={actionBusyId === cancelTarget?.id}>
                Confirmer l’annulation
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
