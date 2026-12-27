'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  DataTable,
  FilterBar,
  InlineAlert,
  PageHeader,
  PermissionGate,
  ReasonField,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface ContactItem {
  id: string;
  fullName: string;
  lifecycleStatus: 'prospect' | 'customer' | 'archived';
  identities: Array<{ id: string; identityType: string; normalizedValue: string }>;
  consents: Array<{ channel: string; purpose: string; status: 'unknown' | 'opt_in' | 'opt_out' }>;
  _count: { opportunities: number; orders: number };
}

export default function ContactsPage() {
  const { actor, apiRequest } = useSession();
  const [search, setSearch] = useState('');
  const [lifecycle, setLifecycle] = useState('');
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [fullName, setFullName] = useState('');
  const [identityValue, setIdentityValue] = useState('');
  const [sourceContactId, setSourceContactId] = useState('');
  const [targetContactId, setTargetContactId] = useState('');
  const [mergeReason, setMergeReason] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const loadContacts = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (lifecycle) params.set('lifecycleStatus', lifecycle);
    const data = await apiRequest<{ items: ContactItem[] }>(
      `/api/v1/contacts?${params.toString()}`
    );
    setContacts(data.items);
  }, [apiRequest, search, lifecycle]);

  useEffect(() => {
    if (actor) void loadContacts();
  }, [actor, loadContacts]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          identityType: 'phone',
          identityValue
        })
      });
      setFullName('');
      setIdentityValue('');
      setFeedback({ tone: 'success', text: 'Contact créé avec identité normalisée.' });
      await loadContacts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du contact.'
      });
    }
  };

  const handleMerge = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const merged = await apiRequest<{ optOutPreserved: boolean; mergedIdentitiesCount: number }>(
        '/api/v1/contacts/merge',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceContactId,
            targetContactId,
            reason: mergeReason
          })
        }
      );
      setSourceContactId('');
      setTargetContactId('');
      setMergeReason('');
      setFeedback({
        tone: 'success',
        text: `Fusion effectuée (${merged.mergedIdentitiesCount} alias conservé(s)${merged.optOutPreserved ? ', opt-out prioritaire préservé' : ''}).`
      });
      await loadContacts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de la fusion.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M03"
      requiredPermissions={['crm:view:all', 'crm:view:assigned_only']}
    >
      <PageHeader
        title="Contacts & CRM"
        subtitle="Fiches prospects/clients, identités normalisées, consentements et fusion sans perte d’historique"
      />

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {feedback && (
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Succès' : 'Erreur'}>
            {feedback.text}
          </InlineAlert>
        )}

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['crm:create:all']}>
          <SurfaceCard title="Nouveau contact">
            <form
              onSubmit={(e) => void handleCreate(e)}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}
            >
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', flex: 1, minWidth: '14rem' }}>
                Nom / Raison sociale
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem', minWidth: '14rem' }}>
                Téléphone (normalisé selon l’indicatif d’instance)
                <input
                  required
                  value={identityValue}
                  onChange={(e) => setIdentityValue(e.target.value)}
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
                Créer
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <FilterBar>
          <input
            placeholder="Rechercher par nom ou numéro…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: '14rem', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
          />
          <select
            value={lifecycle}
            onChange={(e) => setLifecycle(e.target.value)}
            style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
          >
            <option value="">Tous les cycles</option>
            <option value="prospect">Prospects</option>
            <option value="customer">Clients</option>
            <option value="archived">Archivés</option>
          </select>
          <button
            type="button"
            onClick={() => void loadContacts()}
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
            rows={contacts}
            rowKey={(c) => c.id}
            emptyTitle="Aucun contact trouvé"
            columns={[
              { key: 'name', header: 'Nom', render: (c) => c.fullName },
              {
                key: 'identities',
                header: 'Identités normalisées',
                render: (c) => c.identities.map((i) => i.normalizedValue).join(', ') || '—'
              },
              {
                key: 'lifecycle',
                header: 'Cycle',
                render: (c) => (
                  <StatusBadge
                    tone={c.lifecycleStatus === 'customer' ? 'success' : c.lifecycleStatus === 'prospect' ? 'info' : 'neutral'}
                    label={c.lifecycleStatus}
                  />
                )
              },
              {
                key: 'consent',
                header: 'Consentement / Opt-out',
                render: (c) => {
                  const hasOptOut = c.consents.some((x) => x.status === 'opt_out');
                  return hasOptOut ? (
                    <StatusBadge tone="danger" label="Opt-out actif" />
                  ) : (
                    <StatusBadge tone="neutral" label="Standard" />
                  );
                }
              },
              {
                key: 'orders',
                header: 'Commandes',
                align: 'right',
                render: (c) => c._count.orders
              }
            ]}
          />
        </SurfaceCard>

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['crm:assign:all']}>
          <SurfaceCard
            title="Fusion contrôlée de doublons"
            subtitle="Les identités sources deviennent des alias ; tout opt-out présent sur l’une des deux fiches prévaut obligatoirement."
          >
            <form onSubmit={(e) => void handleMerge(e)} style={{ display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  Contact source (absorbé) — UUID
                  <input
                    required
                    value={sourceContactId}
                    onChange={(e) => setSourceContactId(e.target.value)}
                    style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  Contact cible (conservé) — UUID
                  <input
                    required
                    value={targetContactId}
                    onChange={(e) => setTargetContactId(e.target.value)}
                    style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  />
                </label>
              </div>
              <ReasonField
                id="merge-reason"
                value={mergeReason}
                onChange={setMergeReason}
                placeholder="Ex. Doublon vérifié par téléphone et historique de commande…"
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
                  Fusionner les fiches
                </button>
              </div>
            </form>
          </SurfaceCard>
        </PermissionGate>
      </div>
    </BackofficeFrame>
  );
}
