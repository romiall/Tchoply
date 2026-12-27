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
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [items, setItems] = useState<CatalogProductItem[]>([]);
  const [newRef, setNewRef] = useState('');
  const [newName, setNewName] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const canViewCost = actor?.permissions.includes('catalog:view_cost:all') ?? false;

  const loadProducts = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    const data = await apiRequest<{ items: CatalogProductItem[] }>(
      `/api/v1/catalog/products?${params.toString()}`
    );
    setItems(data.items);
  }, [apiRequest, search, status]);

  useEffect(() => {
    if (actor) void loadProducts();
  }, [actor, loadProducts]);

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/catalog/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: newRef, name: newName })
      });
      setNewRef('');
      setNewName('');
      setFeedback({ tone: 'success', text: 'Produit et variante par défaut créés.' });
      await loadProducts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur lors de la création.'
      });
    }
  };

  return (
    <BackofficeFrame requiredModule="M04" requiredPermissions={['catalog:view:all']}>
      <PageHeader
        title="Catalogue produits"
        subtitle="Référentiel produits, variantes et tarification serveur"
      />

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {feedback && (
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Succès' : 'Erreur'}>
            {feedback.text}
          </InlineAlert>
        )}

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['catalog:create:all']}>
          <SurfaceCard title="Nouveau produit">
            <form
              onSubmit={(e) => void handleCreateProduct(e)}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}
            >
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Référence / SKU
                <input
                  required
                  value={newRef}
                  onChange={(e) => setNewRef(e.target.value)}
                  placeholder="PRD-001"
                  style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', flex: 1, minWidth: '14rem' }}>
                Désignation
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nom du produit"
                  style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                />
              </label>
              <button
                type="submit"
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Ajouter
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <FilterBar>
          <input
            placeholder="Rechercher par nom, référence ou SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: '14rem', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
          >
            <option value="">Tous les statuts</option>
            <option value="active">Actifs</option>
            <option value="archived">Archivés</option>
          </select>
          <button
            type="button"
            onClick={() => void loadProducts()}
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '6px',
              border: '1px solid var(--tchoply-border-strong)',
              backgroundColor: 'var(--tchoply-surface-card)',
              cursor: 'pointer'
            }}
          >
            Rechercher
          </button>
        </FilterBar>

        <SurfaceCard>
          <DataTable
            rows={items}
            rowKey={(p) => p.id}
            emptyTitle="Aucun produit trouvé"
            emptyDescription="Créez un premier produit ou élargissez vos critères de recherche."
            columns={[
              { key: 'ref', header: 'Référence', render: (p) => <code>{p.reference}</code> },
              { key: 'name', header: 'Produit', render: (p) => p.name },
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
                header: 'Prix serveur',
                align: 'right',
                render: (p) => {
                  const eff = p.variants[0]?.effectivePrice;
                  if (!eff) return 'Non défini';
                  const divisor = Math.pow(10, eff.currencyExponent);
                  return `${(eff.amountMinor / divisor).toFixed(eff.currencyExponent)} ${bootstrap.currencySymbol} ${eff.appliedType === 'promo' ? '(Promo)' : ''}`;
                }
              },
              ...(canViewCost
                ? [
                    {
                      key: 'cost',
                      header: 'Coût (restreint)',
                      align: 'right' as const,
                      render: (p: CatalogProductItem) => {
                        const cost = p.variants[0]?.prices.find((pr) => pr.priceType === 'cost');
                        return cost ? `${cost.amountMinor} ${cost.currencyCode}` : '—';
                      }
                    }
                  ]
                : []),
              {
                key: 'stock',
                header: 'Dispo indicative',
                align: 'right',
                render: (p) => p.variants[0]?.indicativeStock.availableQty ?? 0
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
