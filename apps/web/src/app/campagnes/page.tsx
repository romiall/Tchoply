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

interface CampaignRow {
  id: string;
  code: string;
  name: string;
  templateName: string;
  templateLanguage: string;
  status: string;
  revision: number;
  approvedRevision: number | null;
  _count?: { recipients: number };
}

function campTone(status: string): StatusTone {
  if (status === 'completed' || status === 'approved') return 'success';
  if (status === 'cancelled') return 'danger';
  if (status === 'pending_approval' || status === 'paused') return 'warning';
  return 'info';
}

export default function CampagnesPage() {
  const { actor, apiRequest } = useSession();
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [lifecycleStatus, setLifecycleStatus] = useState('');

  const loadData = useCallback(async () => {
    const list = await apiRequest<CampaignRow[]>('/api/v1/campaigns');
    setCampaigns(list);
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          name,
          templateName,
          templateLanguage: 'fr',
          audienceFilter: lifecycleStatus ? { lifecycleStatus } : {}
        })
      });
      setCode('');
      setName('');
      setTemplateName('');
      setFeedback({ tone: 'success', text: 'Brouillon de campagne créé. Préparez ensuite l’audience puis approuvez.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création.'
      });
    }
  };

  const handleAction = async (
    id: string,
    action: 'prepare-audience' | 'approve' | 'launch'
  ) => {
    setFeedback(null);
    try {
      const res = await apiRequest<Record<string, unknown>>(`/api/v1/campaigns/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      setFeedback({
        tone: 'success',
        text:
          action === 'prepare-audience'
            ? `Audience prête : ${String(res.eligibleCount ?? 0)} éligible(s), ${String(res.excludedOptOutCount ?? 0)} exclu(s) opt-out.`
            : action === 'approve'
              ? 'Campagne approuvée humainement sur sa révision courante.'
              : `Campagne lancée : ${String(res.sentCount ?? 0)} envoyé(s), ${String(res.skippedOptOutCount ?? 0)} bloqué(s) opt-out.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Action refusée.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M10_CAMPAIGNS"
      requiredPermissions={['automations:manage:all', 'admin:view:all']}
    >
      <PageHeader
        title="Campagnes ciblées (V1 Extended)"
        subtitle="Validation humaine obligatoire, templates Meta approuvés uniquement et recontrôle individuel de l’opt-out avant chaque envoi"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['automations:manage:all']}>
          <SurfaceCard title="Nouveau brouillon de campagne">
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
                placeholder="Code (ex: REACTIVATION_01)"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                required
                placeholder="Nom de la campagne"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                required
                placeholder="Nom du template Meta approuvé"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <select
                value={lifecycleStatus}
                onChange={(e) => setLifecycleStatus(e.target.value)}
                style={{ padding: '0.45rem' }}
              >
                <option value="">Tous contacts actifs</option>
                <option value="prospect">Prospects uniquement</option>
                <option value="customer">Clients uniquement</option>
              </select>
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
                Enregistrer brouillon
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <SurfaceCard title="Campagnes de l’instance">
          <DataTable
            columns={[
              { key: 'code', header: 'Code', render: (r) => <code>{r.code}</code> },
              { key: 'name', header: 'Nom', render: (r) => r.name },
              { key: 'tpl', header: 'Template Meta', render: (r) => `${r.templateName} (${r.templateLanguage})` },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => <StatusBadge label={r.status} tone={campTone(r.status)} />
              },
              { key: 'rev', header: 'Rév. / Approuvée', render: (r) => `v${r.revision} / ${r.approvedRevision ?? '—'}` },
              { key: 'cnt', header: 'Destinataires', render: (r) => String(r._count?.recipients ?? 0) },
              {
                key: 'act',
                header: 'Actions contrôlées',
                render: (r) => (
                  <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['automations:manage:all']}>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {r.status === 'draft' && (
                        <button type="button" onClick={() => void handleAction(r.id, 'prepare-audience')}>
                          1. Préparer audience
                        </button>
                      )}
                      {(r.status === 'pending_approval' || r.status === 'audience_ready') && (
                        <button type="button" onClick={() => void handleAction(r.id, 'approve')}>
                          2. Approuver (humain)
                        </button>
                      )}
                      {r.status === 'approved' && (
                        <button type="button" onClick={() => void handleAction(r.id, 'launch')}>
                          3. Lancer l’envoi
                        </button>
                      )}
                    </div>
                  </PermissionGate>
                )
              }
            ]}
            rows={campaigns}
            rowKey={(r) => r.id}
            emptyTitle="Aucune campagne créée."
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
