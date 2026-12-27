'use client';

import { useCallback, useEffect, useState } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import { DataTable, InlineAlert, PageHeader, StatusBadge, SurfaceCard } from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface StageItem {
  code: string;
  label: string;
  outcomeCategory: 'open' | 'won' | 'lost';
}

interface OpportunityItem {
  id: string;
  title: string;
  stageCode: string;
  status: 'open' | 'won' | 'lost';
  estimatedValueMinor: number;
  currencyCode: string;
  contact: { id: string; fullName: string };
}

export default function PipelinePage() {
  const { actor, apiRequest } = useSession();
  const [stages, setStages] = useState<StageItem[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const loadPipeline = useCallback(async () => {
    const data = await apiRequest<{ stages: StageItem[]; opportunities: OpportunityItem[] }>(
      '/api/v1/opportunities'
    );
    setStages(data.stages);
    setOpportunities(data.opportunities);
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadPipeline();
  }, [actor, loadPipeline]);

  const handleStageChange = async (oppId: string, nextStage: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/opportunities/${oppId}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stageCode: nextStage })
      });
      setFeedback({ tone: 'success', text: 'Étape pipeline mise à jour et historisée.' });
      await loadPipeline();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Transition refusée.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M03"
      requiredPermissions={['crm:view:all', 'crm:view:assigned_only']}
    >
      <PageHeader
        title="Pipeline commercial"
        subtitle="Suivi des opportunités par étape configurable et historique des transitions"
      />

      <div style={{ display: 'grid', gap: '1rem' }}>
        {feedback && (
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Succès' : 'Erreur'}>
            {feedback.text}
          </InlineAlert>
        )}

        <SurfaceCard>
          <DataTable
            rows={opportunities}
            rowKey={(o) => o.id}
            emptyTitle="Aucune opportunité dans votre périmètre"
            columns={[
              { key: 'title', header: 'Opportunité', render: (o) => o.title },
              { key: 'contact', header: 'Contact', render: (o) => o.contact.fullName },
              {
                key: 'stage',
                header: 'Étape',
                render: (o) => (
                  <select
                    value={o.stageCode}
                    onChange={(e) => void handleStageChange(o.id, e.target.value)}
                    style={{ padding: '0.3rem 0.5rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
                  >
                    {stages.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                )
              },
              {
                key: 'status',
                header: 'Résultat',
                render: (o) => (
                  <StatusBadge
                    tone={o.status === 'won' ? 'success' : o.status === 'lost' ? 'danger' : 'info'}
                    label={o.status}
                  />
                )
              },
              {
                key: 'val',
                header: 'Valeur estimée',
                align: 'right',
                render: (o) => `${o.estimatedValueMinor} ${o.currencyCode}`
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
