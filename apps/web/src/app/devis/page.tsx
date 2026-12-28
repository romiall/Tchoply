'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  DataTable,
  InlineAlert,
  PageHeader,
  PermissionGate,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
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

function quoteTone(q: QuoteRow): StatusTone {
  if (q.status === 'converted' || q.status === 'accepted') return 'success';
  if (q.status === 'cancelled' || q.isExpired) return 'danger';
  return 'info';
}

export default function DevisPage() {
  const { actor, apiRequest } = useSession();
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [contactId, setContactId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [validDays, setValidDays] = useState('7');

  const loadQuotes = useCallback(async () => {
    const list = await apiRequest<QuoteRow[]>('/api/v1/quotes');
    setQuotes(list);
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadQuotes();
  }, [actor, loadQuotes]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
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
      setFeedback({ tone: 'success', text: 'Devis formel numéroté créé avec tarifs serveur.' });
      await loadQuotes();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du devis.'
      });
    }
  };

  const handleConvert = async (q: QuoteRow, revalidateCurrentPrices: boolean) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/quotes/${q.id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revalidateCurrentPrices })
      });
      setFeedback({
        tone: 'success',
        text: `Devis ${q.quoteNumber} converti en brouillon de commande.`
      });
      await loadQuotes();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Conversion refusée.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M06_QUOTES"
      requiredPermissions={['orders:view:all', 'orders:view:assigned_only']}
    >
      <PageHeader
        title="Devis formels (V1 Extended)"
        subtitle="Numérotation atomique dédiée, date de validité et revalidation obligatoire des tarifs si expiré"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
          <SurfaceCard title="Émettre un nouveau devis">
            <form
              onSubmit={(e) => void handleCreate(e)}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))',
                gap: '0.6rem'
              }}
            >
              <input
                required
                placeholder="UUID Contact"
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                required
                placeholder="UUID Variante"
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                type="number"
                min={1}
                required
                placeholder="Quantité"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                type="number"
                min={1}
                required
                placeholder="Validité (jours)"
                value={validDays}
                onChange={(e) => setValidDays(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <button
                type="submit"
                style={{
                  padding: '0.5rem 0.9rem',
                  border: 'none',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Créer le devis
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <SurfaceCard title="Liste des devis">
          <DataTable
            columns={[
              { key: 'num', header: 'Numéro', render: (r) => <strong>{r.quoteNumber}</strong> },
              { key: 'cli', header: 'Client', render: (r) => r.contact.fullName },
              {
                key: 'tot',
                header: 'Total',
                render: (r) =>
                  `${(r.totalMinor / 10 ** Math.max(0, r.currencyExponent)).toFixed(Math.max(0, r.currencyExponent))} ${r.currencyCode}`
              },
              {
                key: 'val',
                header: 'Valide jusqu’au',
                render: (r) => new Date(r.validUntil).toLocaleDateString('fr-FR')
              },
              {
                key: 'st',
                header: 'Statut',
                render: (r) => (
                  <StatusBadge
                    label={r.isExpired ? 'expiré' : r.status}
                    tone={quoteTone(r)}
                  />
                )
              },
              {
                key: 'act',
                header: 'Conversion',
                render: (r) =>
                  r.status !== 'converted' && r.status !== 'cancelled' ? (
                    <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['orders:create:all']}>
                      <button
                        type="button"
                        onClick={() => void handleConvert(r, r.isExpired)}
                        style={{ padding: '0.3rem 0.6rem', cursor: 'pointer' }}
                      >
                        {r.isExpired ? 'Revalider tarifs & Convertir' : 'Convertir en commande'}
                      </button>
                    </PermissionGate>
                  ) : (
                    r.convertedOrderId ? `Cmd ${r.convertedOrderId.slice(0, 8)}` : '—'
                  )
              }
            ]}
            rows={quotes}
            rowKey={(r) => r.id}
            emptyTitle="Aucun devis enregistré."
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
