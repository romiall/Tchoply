'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRightLeft, FileText, Plus, RefreshCw } from 'lucide-react';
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
  InlineAlert,
  Input,
  Label,
  MoneyValue,
  PageHeader,
  PermissionGate,
  SearchableSelect,
  StatusBadge,
  SurfaceCard,
  type SearchableOption
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatCurrency, formatDate, getQuoteStatusMeta } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface QuoteRow {
  id: string;
  quoteNumber: string;
  status: string;
  isExpired: boolean;
  validUntil: string;
  totalMinor: number;
  currencyCode: string;
  currencyExponent: number;
  convertedOrderId: string | null;
  contact: { fullName: string };
}

interface ContactLookup {
  id: string;
  fullName: string;
  identities: Array<{ normalizedValue: string }>;
}

interface ProductLookup {
  id: string;
  reference: string;
  name: string;
  status: string;
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    effectivePrice: { amountMinor: number; currencyExponent: number } | null;
  }>;
}

export default function DevisPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [contacts, setContacts] = useState<ContactLookup[]>([]);
  const [products, setProducts] = useState<ProductLookup[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [contactId, setContactId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [validDays, setValidDays] = useState('7');
  const [submitting, setSubmitting] = useState(false);

  const [convertTarget, setConvertTarget] = useState<QuoteRow | null>(null);

  const loadQuotes = useCallback(async () => {
    setLoading(true);
    try {
      const [list, cRes, pRes] = await Promise.all([
        apiRequest<QuoteRow[]>('/api/v1/quotes'),
        apiRequest<{ items: ContactLookup[] }>('/api/v1/contacts?pageSize=100').catch(() => ({
          items: []
        })),
        apiRequest<{ items: ProductLookup[] }>('/api/v1/catalog/products?status=active').catch(
          () => ({ items: [] })
        )
      ]);
      setQuotes(list);
      setContacts(cRes.items);
      setProducts(pRes.items.filter((p) => p.status === 'active'));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les devis.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadQuotes();
  }, [actor, loadQuotes]);

  const contactOptions: SearchableOption[] = useMemo(
    () =>
      contacts.map((c) => ({
        value: c.id,
        label: c.fullName,
        description: c.identities[0]?.normalizedValue ?? ''
      })),
    [contacts]
  );

  const variantOptions: SearchableOption[] = useMemo(() => {
    const opts: SearchableOption[] = [];
    for (const p of products) {
      for (const v of p.variants) {
        opts.push({
          value: v.id,
          label: `${p.name}${v.label && v.label !== p.name ? ` — ${v.label}` : ''}`,
          description: v.effectivePrice
            ? `Réf. ${v.sku} · ${formatCurrency(v.effectivePrice.amountMinor, v.effectivePrice.currencyExponent, bootstrap.currencySymbol)}`
            : `Réf. ${v.sku}`
        });
      }
    }
    return opts;
  }, [products, bootstrap.currencySymbol]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!contactId || !variantId) {
      setFeedback({ tone: 'danger', text: 'Sélectionnez un client et un article.' });
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    const validUntil = new Date(Date.now() + Number(validDays) * 86400 * 1000).toISOString();
    try {
      await apiRequest('/api/v1/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId,
          validUntil,
          lines: [{ variantId, quantity: Number(quantity) }]
        })
      });
      setCreateOpen(false);
      setContactId('');
      setVariantId('');
      setQuantity('1');
      setFeedback({ tone: 'success', text: 'Devis numéroté créé avec tarifs calculés serveur.' });
      await loadQuotes();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du devis.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvert = async (q: QuoteRow) => {
    setConvertTarget(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/quotes/${q.id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revalidateCurrentPrices: q.isExpired })
      });
      setFeedback({
        tone: 'success',
        text: `Devis ${q.quoteNumber} converti en brouillon de commande.`
      });
      await loadQuotes();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Conversion refusée.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M06_QUOTES"
      requiredPermissions={['orders:view:all', 'orders:view:assigned_only']}
    >
      <PageHeader
        title="Devis"
        subtitle="Propositions commerciales numérotées, suivi de validité et conversion en commande."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadQuotes()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouveau devis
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

        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={quotes}
            rowKey={(r) => r.id}
            emptyTitle="Aucun devis enregistré"
            emptyDescription="Émettez un premier devis chiffré pour un prospect ou un client."
            emptyAction={
              <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Nouveau devis
                </Button>
              </PermissionGate>
            }
            columns={[
              {
                key: 'num',
                header: 'Numéro',
                render: (r) => <span className="font-semibold text-ink-primary">{r.quoteNumber}</span>
              },
              { key: 'cli', header: 'Client', render: (r) => r.contact.fullName },
              {
                key: 'tot',
                header: 'Montant',
                align: 'right',
                numeric: true,
                render: (r) => (
                  <MoneyValue
                    amountMinor={r.totalMinor}
                    exponent={r.currencyExponent}
                    currencySymbol={bootstrap.currencySymbol}
                    className="font-semibold"
                  />
                )
              },
              {
                key: 'val',
                header: 'Valide jusqu’au',
                render: (r) => (
                  <span className="text-ink-secondary">{formatDate(r.validUntil)}</span>
                )
              },
              {
                key: 'st',
                header: 'Statut',
                render: (r) => {
                  const meta = getQuoteStatusMeta(r.status, r.isExpired);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'act',
                header: 'Action',
                align: 'right',
                render: (r) =>
                  r.status !== 'converted' && r.status !== 'cancelled' ? (
                    <PermissionGate
                      actorPermissions={actor?.permissions ?? []}
                      anyOf={['orders:create:all']}
                    >
                      <Button
                        size="sm"
                        variant={r.isExpired ? 'outline' : 'default'}
                        onClick={() => setConvertTarget(r)}
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        {r.isExpired ? 'Revalider & Convertir' : 'Convertir en commande'}
                      </Button>
                    </PermissionGate>
                  ) : r.convertedOrderId ? (
                    <Button asChild variant="ghost" size="sm">
                      <a href="/commandes">Voir commandes</a>
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-muted">—</span>
                  )
              }
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Modal création devis */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Émettre un nouveau devis</DialogTitle>
            <DialogDescription>
              Le numéro et les tarifs sont calculés par le serveur selon la grille en vigueur.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="quote-contact">Client *</Label>
              <SearchableSelect
                id="quote-contact"
                options={contactOptions}
                value={contactId}
                onChange={setContactId}
                placeholder="Sélectionner un client…"
                searchPlaceholder="Rechercher par nom ou téléphone…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quote-variant">Produit / Variante *</Label>
              <SearchableSelect
                id="quote-variant"
                options={variantOptions}
                value={variantId}
                onChange={setVariantId}
                placeholder="Sélectionner un article…"
                searchPlaceholder="Rechercher par nom ou référence…"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="quote-qty">Quantité *</Label>
                <Input
                  id="quote-qty"
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quote-days">Validité (jours) *</Label>
                <Input
                  id="quote-days"
                  type="number"
                  min={1}
                  required
                  value={validDays}
                  onChange={(e) => setValidDays(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer le devis
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(convertTarget)}
        title="Convertir ce devis en commande ?"
        description={
          convertTarget
            ? convertTarget.isExpired
              ? `Le devis ${convertTarget.quoteNumber} est expiré : les tarifs actuels du catalogue seront réappliqués lors de la création du brouillon de commande.`
              : `Le devis ${convertTarget.quoteNumber} pour ${convertTarget.contact.fullName} va créer un nouveau brouillon de commande.`
            : ''
        }
        confirmLabel="Convertir en commande"
        onConfirm={() => {
          if (convertTarget) void handleConvert(convertTarget);
        }}
        onCancel={() => setConvertTarget(null)}
      />
    </BackofficeFrame>
  );
}
