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

interface OrderItem {
  id: string;
  orderNumber: string | null;
  status: string;
  returnStatus: 'none' | 'partial' | 'full';
  summaryRevision: number;
  totalMinor: number;
  currencyCode: string;
  currencyExponent: number;
  contact: { id: string; fullName: string };
  lines: Array<{ id: string; skuSnapshot: string; quantity: number; lineTotalMinor: number }>;
}

function statusTone(status: string): StatusTone {
  if (status === 'delivered') return 'success';
  if (status === 'cancelled' || status === 'delivery_issue') return 'danger';
  if (status === 'awaiting_confirmation' || status === 'draft') return 'warning';
  return 'info';
}

export default function CommandesPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [statusFilter, setStatusFilter] = useState('');
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [contactId, setContactId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const loadOrders = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    const data = await apiRequest<{ items: OrderItem[] }>(`/api/v1/orders?${params.toString()}`);
    setOrders(data.items);
  }, [apiRequest, statusFilter]);

  useEffect(() => {
    if (actor) void loadOrders();
  }, [actor, loadOrders]);

  const handleCreateDraft = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId,
          lines: [{ variantId, quantity: Number(quantity) }]
        })
      });
      setFeedback({ tone: 'success', text: 'Brouillon créé avec tarifs calculés côté serveur.' });
      await loadOrders();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du brouillon.'
      });
    }
  };

  const handleConfirm = async (order: OrderItem) => {
    setFeedback(null);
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
      setFeedback({ tone: 'success', text: 'Commande confirmée, numérotée et stock réservé atomiquement.' });
      await loadOrders();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Échec de confirmation.'
      });
    }
  };

  const handlePreparationStep = async (orderId: string, step: 'prepare' | 'ready') => {
    setFeedback(null);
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
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M06"
      requiredPermissions={['orders:view:all', 'orders:view:assigned_only']}
    >
      <PageHeader
        title="Commandes commerciales"
        subtitle="Brouillons, récapitulatifs versionnés, confirmations atomiques avec réservation de stock et retours"
      />

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {feedback && (
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Succès' : 'Erreur métier'}>
            {feedback.text}
          </InlineAlert>
        )}

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
          <SurfaceCard
            title="Nouveau brouillon de commande"
            subtitle="Les prix, promotions et frais sont calculés exclusivement par le serveur"
          >
            <form
              onSubmit={(e) => void handleCreateDraft(e)}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}
            >
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', minWidth: '14rem' }}>
                Contact (UUID)
                <input
                  required
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', minWidth: '14rem' }}>
                Variante produit (UUID)
                <input
                  required
                  value={variantId}
                  onChange={(e) => setVariantId(e.target.value)}
                  style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', width: '7rem', minWidth: 0 }}>
                Quantité
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  style={{ width: '100%', minWidth: 0, padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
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
                Créer le brouillon
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <FilterBar>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
          >
            <option value="">Tous les statuts</option>
            <option value="draft">Brouillon</option>
            <option value="awaiting_confirmation">En attente de confirmation</option>
            <option value="confirmed">Confirmée</option>
            <option value="preparing">En préparation</option>
            <option value="ready">Prête</option>
            <option value="in_delivery">En livraison</option>
            <option value="delivery_issue">Incident livraison</option>
            <option value="delivered">Livrée</option>
            <option value="cancelled">Annulée</option>
          </select>
          <button
            type="button"
            onClick={() => void loadOrders()}
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '6px',
              border: '1px solid var(--tchoply-border-strong)',
              backgroundColor: 'var(--tchoply-surface-card)',
              cursor: 'pointer'
            }}
          >
            Actualiser
          </button>
        </FilterBar>

        <SurfaceCard>
          <DataTable
            rows={orders}
            rowKey={(o) => o.id}
            emptyTitle="Aucune commande dans votre périmètre"
            columns={[
              { key: 'num', header: 'Numéro', render: (o) => <code>{o.orderNumber ?? `BROUILLON (rev.${o.summaryRevision})`}</code> },
              { key: 'contact', header: 'Client', render: (o) => o.contact.fullName },
              {
                key: 'status',
                header: 'Statut',
                render: (o) => (
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <StatusBadge tone={statusTone(o.status)} label={o.status} />
                    {o.returnStatus !== 'none' && (
                      <StatusBadge tone="warning" label={`retour: ${o.returnStatus}`} />
                    )}
                  </div>
                )
              },
              {
                key: 'total',
                header: 'Total serveur',
                align: 'right',
                render: (o) => {
                  const div = Math.pow(10, o.currencyExponent);
                  return `${(o.totalMinor / div).toFixed(o.currencyExponent)} ${bootstrap.currencySymbol}`;
                }
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (o) => (
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    {(o.status === 'draft' || o.status === 'awaiting_confirmation') && (
                      <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:confirm:all']}>
                        <button
                          type="button"
                          onClick={() => void handleConfirm(o)}
                          style={{
                            padding: '0.3rem 0.6rem',
                            borderRadius: '6px',
                            border: 'none',
                            backgroundColor: 'var(--tchoply-brand-accent)',
                            color: 'var(--tchoply-ink-inverse)',
                            cursor: 'pointer',
                            fontSize: '0.8rem'
                          }}
                        >
                          Confirmer
                        </button>
                      </PermissionGate>
                    )}
                    {o.status === 'confirmed' && (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['orders:prepare:assigned_only', 'orders:confirm:all']}
                      >
                        <button
                          type="button"
                          onClick={() => void handlePreparationStep(o.id, 'prepare')}
                          style={{
                            padding: '0.3rem 0.6rem',
                            borderRadius: '6px',
                            border: '1px solid var(--tchoply-border-strong)',
                            backgroundColor: 'var(--tchoply-surface-card)',
                            cursor: 'pointer',
                            fontSize: '0.8rem'
                          }}
                        >
                          Préparer
                        </button>
                      </PermissionGate>
                    )}
                    {o.status === 'preparing' && (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['orders:prepare:assigned_only', 'orders:confirm:all']}
                      >
                        <button
                          type="button"
                          onClick={() => void handlePreparationStep(o.id, 'ready')}
                          style={{
                            padding: '0.3rem 0.6rem',
                            borderRadius: '6px',
                            border: '1px solid var(--tchoply-border-strong)',
                            backgroundColor: 'var(--tchoply-surface-card)',
                            cursor: 'pointer',
                            fontSize: '0.8rem'
                          }}
                        >
                          Marquer prête
                        </button>
                      </PermissionGate>
                    )}
                  </div>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
