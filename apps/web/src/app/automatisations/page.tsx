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

interface AutomationRuleItem {
  id: string;
  code: string;
  name: string;
  triggerEvent: string;
  version: number;
  actionType: string;
  status: 'active' | 'paused';
}

interface AutomationExecutionItem {
  id: string;
  sourceEventId: string;
  actionKey: string;
  status: 'pending' | 'running' | 'succeeded' | 'skipped' | 'retryable' | 'failed' | 'cancelled';
  skipOrErrorReason: string | null;
  attempts: number;
  scheduledFor: string;
  executedAt: string | null;
  definition?: { code: string; name: string };
}

function executionTone(status: AutomationExecutionItem['status']): StatusTone {
  if (status === 'succeeded') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'skipped' || status === 'cancelled' || status === 'retryable') return 'warning';
  return 'info';
}

export default function AutomatisationsPage() {
  const { actor, apiRequest } = useSession();
  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [executions, setExecutions] = useState<AutomationExecutionItem[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [triggerEvent, setTriggerEvent] = useState('order.confirmed');
  const [actionType, setActionType] = useState<
    'send_whatsapp_template' | 'send_whatsapp_text' | 'schedule_followup' | 'escalate_human' | 'internal_alert'
  >('send_whatsapp_template');
  const [templateName, setTemplateName] = useState('');

  const loadData = useCallback(async () => {
    const [r, ex] = await Promise.all([
      apiRequest<AutomationRuleItem[]>('/api/v1/automations'),
      apiRequest<AutomationExecutionItem[]>('/api/v1/automations/executions?limit=50')
    ]);
    setRules(r);
    setExecutions(ex);
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleToggleRule = async (rule: AutomationRuleItem) => {
    setFeedback(null);
    const nextStatus = rule.status === 'active' ? 'paused' : 'active';
    try {
      await apiRequest(`/api/v1/automations/${rule.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      setFeedback({
        tone: 'success',
        text: `Règle ${rule.code} passée en statut "${nextStatus}".`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de changement de statut.'
      });
    }
  };

  const handleCreateRule = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          name,
          triggerEvent,
          actionType,
          actionConfig: templateName ? { templateName, templateLanguage: 'fr' } : {},
          status: 'paused'
        })
      });
      setCode('');
      setName('');
      setTemplateName('');
      setFeedback({ tone: 'success', text: 'Règle créée en pause (prête à être activée après vérification).' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création de la règle.'
      });
    }
  };

  const handleRunExecution = async (executionId: string) => {
    setFeedback(null);
    try {
      const result = await apiRequest<AutomationExecutionItem>(
        `/api/v1/automations/executions/${executionId}/run`,
        { method: 'POST' }
      );
      setFeedback({
        tone: 'success',
        text: `Exécution traitée : ${result.status}${result.skipOrErrorReason ? ` (${result.skipOrErrorReason})` : ''}.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’exécution.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M10"
      requiredPermissions={['automations:manage:all', 'admin:view:all']}
    >
      <PageHeader
        title="Automatisations essentielles"
        subtitle="Règles événementielles bornées, relances individuelles revalidées (opt-out, conversion, 24h) et journal d’exécution"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        <SurfaceCard title="Règles d’automatisation de l’instance">
          <DataTable
            columns={[
              { key: 'code', header: 'Code', render: (r) => <code>{r.code}</code> },
              { key: 'name', header: 'Intitulé', render: (r) => r.name },
              { key: 'trigger', header: 'Événement déclencheur', render: (r) => <code>{r.triggerEvent}</code> },
              { key: 'action', header: 'Action bornée', render: (r) => r.actionType },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => (
                  <StatusBadge
                    label={r.status === 'active' ? 'Active' : 'En pause'}
                    tone={r.status === 'active' ? 'success' : 'warning'}
                  />
                )
              },
              {
                key: 'toggle',
                header: 'Action',
                render: (r) => (
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['automations:manage:all']}
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleRule(r)}
                      style={{ padding: '0.3rem 0.65rem', cursor: 'pointer' }}
                    >
                      {r.status === 'active' ? 'Mettre en pause' : 'Activer'}
                    </button>
                  </PermissionGate>
                )
              }
            ]}
            rows={rules}
            rowKey={(r) => r.id}
            emptyTitle="Aucune règle configurée."
          />
        </SurfaceCard>

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['automations:manage:all']}>
          <SurfaceCard title="Créer une nouvelle règle déclarative">
            <form
              onSubmit={(e) => void handleCreateRule(e)}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(13rem, 1fr))',
                gap: '0.6rem',
                alignItems: 'end'
              }}
            >
              <input
                required
                placeholder="Code règle (ex: DELIVERY_STARTED_NOTIFY)"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                required
                placeholder="Nom lisible"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                required
                placeholder="Événement (ex: order.confirmed)"
                value={triggerEvent}
                onChange={(e) => setTriggerEvent(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <select
                value={actionType}
                onChange={(e) =>
                  setActionType(
                    e.target.value as
                      | 'send_whatsapp_template'
                      | 'send_whatsapp_text'
                      | 'schedule_followup'
                      | 'escalate_human'
                      | 'internal_alert'
                  )
                }
                style={{ padding: '0.45rem' }}
              >
                <option value="send_whatsapp_template">Template WhatsApp approuvé</option>
                <option value="send_whatsapp_text">Texte WhatsApp (fenêtre 24h)</option>
                <option value="schedule_followup">Relance différée revalidée</option>
                <option value="escalate_human">Escalade opérateur humain</option>
                <option value="internal_alert">Alerte interne temps réel</option>
              </select>
              <input
                placeholder="Nom du template Meta (si applicable)"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <button
                type="submit"
                style={{
                  padding: '0.5rem 0.9rem',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  border: 'none',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Créer (en pause)
              </button>
            </form>
          </SurfaceCard>
        </PermissionGate>

        <SurfaceCard title="Journal des exécutions et motifs de saut / échec">
          <DataTable
            columns={[
              { key: 'rule', header: 'Règle', render: (r) => r.definition?.code ?? r.actionKey },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => <StatusBadge label={r.status} tone={executionTone(r.status)} />
              },
              { key: 'reason', header: 'Motif / Erreur', render: (r) => r.skipOrErrorReason ?? '—' },
              { key: 'attempts', header: 'Essais', render: (r) => String(r.attempts) },
              {
                key: 'sched',
                header: 'Planifié pour',
                render: (r) => new Date(r.scheduledFor).toLocaleString('fr-FR')
              },
              {
                key: 'run',
                header: 'Action',
                render: (r) =>
                  r.status === 'pending' || r.status === 'retryable' ? (
                    <button
                      type="button"
                      onClick={() => void handleRunExecution(r.id)}
                      style={{ padding: '0.25rem 0.55rem', cursor: 'pointer' }}
                    >
                      Revalider & Exécuter
                    </button>
                  ) : (
                    '—'
                  )
              }
            ]}
            rows={executions}
            rowKey={(r) => r.id}
            emptyTitle="Aucune exécution enregistrée."
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
