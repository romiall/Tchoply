'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  DataTable,
  InlineAlert,
  PageHeader,
  PermissionGate,
  ReasonField,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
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

/**
 * Interface Stocks append-only (US-04.04, UX/UI §5.4).
 * Sépare strictement Physique / Réservé / Disponible ; aucune édition libre
 * en ligne des quantités : toute variation passe par un formulaire motivé.
 */
export default function StocksPage() {
  const { actor, apiRequest } = useSession();
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [alerts, setAlerts] = useState<BalanceRow[]>([]);

  const [movementKind, setMovementKind] = useState<'entries' | 'exits' | 'losses'>('entries');
  const [variantId, setVariantId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const loadStocks = useCallback(async () => {
    const [b, m, a] = await Promise.all([
      apiRequest<BalanceRow[]>('/api/v1/stocks/balances'),
      apiRequest<MovementRow[]>('/api/v1/stocks/movements?limit=30'),
      apiRequest<BalanceRow[]>('/api/v1/stocks/alerts')
    ]);
    setBalances(b);
    setMovements(m);
    setAlerts(a);
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadStocks();
  }, [actor, loadStocks]);

  const handleSubmitMovement = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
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
      setFeedback({ tone: 'success', text: 'Mouvement enregistré dans le grand livre append-only.' });
      await loadStocks();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Mouvement refusé par le serveur.'
      });
    }
  };

  return (
    <BackofficeFrame requiredModule="M05" requiredPermissions={['stocks:view:all']}>
      <PageHeader
        title="Stocks et mouvements"
        subtitle="Grand livre append-only (ADR-0009) : physique, réservé et disponible par emplacement"
      />

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {alerts.length > 0 && (
          <InlineAlert tone="warning" title={`${alerts.length} alerte(s) de seuil minimal`}>
            {alerts.map((a) => `${a.sku} (${a.availableQty} dispo)`).join(' • ')}
          </InlineAlert>
        )}

        {feedback && (
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Succès' : 'Erreur'}>
            {feedback.text}
          </InlineAlert>
        )}

        <SurfaceCard title="Disponibilités par emplacement">
          <DataTable
            rows={balances}
            rowKey={(b) => b.id}
            emptyTitle="Aucun solde de stock enregistré"
            emptyDescription="Enregistrez une première entrée tracée ci-dessous."
            columns={[
              { key: 'sku', header: 'SKU', render: (b) => <code>{b.sku}</code> },
              { key: 'prod', header: 'Produit', render: (b) => b.productName },
              { key: 'loc', header: 'Emplacement', render: (b) => b.locationLabel },
              { key: 'phys', header: 'Physique', align: 'right', render: (b) => b.physicalQty },
              { key: 'res', header: 'Réservé', align: 'right', render: (b) => b.reservedQty },
              {
                key: 'avail',
                header: 'Disponible',
                align: 'right',
                render: (b) => (
                  <StatusBadge
                    tone={b.isBelowThreshold ? 'warning' : 'success'}
                    label={String(b.availableQty)}
                  />
                )
              }
            ]}
          />
        </SurfaceCard>

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['stocks:entry:all']}>
          <SurfaceCard
            title="Enregistrer un mouvement tracé"
            subtitle="Aucune quantité n’est modifiable sans écriture compensatoire et motif obligatoire"
          >
            <form onSubmit={(e) => void handleSubmitMovement(e)} style={{ display: 'grid', gap: '0.85rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  Type de mouvement
                  <select
                    value={movementKind}
                    onChange={(e) => setMovementKind(e.target.value as 'entries' | 'exits' | 'losses')}
                    style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  >
                    <option value="entries">Entrée de stock</option>
                    <option value="exits">Sortie de stock</option>
                    <option value="losses">Déclaration de perte</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  Identifiant variante (UUID)
                  <input
                    required
                    value={variantId}
                    onChange={(e) => setVariantId(e.target.value)}
                    style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  Identifiant emplacement (UUID)
                  <input
                    required
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  Quantité
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  />
                </label>
              </div>

              <ReasonField
                id="stock-movement-reason"
                value={reason}
                onChange={setReason}
                placeholder="Ex. Réception fournisseur bon n°…, casse constatée…"
              />

              <div>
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
                  Valider le mouvement
                </button>
              </div>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <SurfaceCard title="Journal des mouvements (append-only)">
          <DataTable
            rows={movements}
            rowKey={(m) => m.id}
            emptyTitle="Aucun mouvement enregistré"
            columns={[
              { key: 'date', header: 'Date', render: (m) => new Date(m.createdAt).toLocaleString() },
              { key: 'type', header: 'Type', render: (m) => <StatusBadge tone="info" label={m.movementType} /> },
              { key: 'sku', header: 'SKU', render: (m) => <code>{m.variant.sku}</code> },
              { key: 'loc', header: 'Emplacement', render: (m) => m.location.label },
              { key: 'dp', header: 'Δ Physique', align: 'right', render: (m) => String(m.deltaPhysical) },
              { key: 'dr', header: 'Δ Réservé', align: 'right', render: (m) => String(m.deltaReserved) },
              { key: 'reason', header: 'Motif', render: (m) => m.reason }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
