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

interface AiConfigItem {
  id: string;
  category: 'text' | 'voice' | 'media' | 'tools';
  enabled: boolean;
  primaryProvider: string;
  primaryModel: string;
  fallbackProvider: string | null;
  fallbackModel: string | null;
  secretRef: string | null;
  monthlyBudgetMinor: number;
  alertThresholdPct: number;
  currentSpendMinor: number;
  spendPeriod: string;
  utilizationPct?: number;
  budgetReached?: boolean;
}

interface AiUsageSummary {
  period: string;
  configurations: AiConfigItem[];
  totals: {
    totalCalls: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalEstimatedCostMinor: number;
    byStatus: Record<string, number>;
  };
}

interface AiInteractionItem {
  id: string;
  category: string;
  provider: string;
  model: string;
  status: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  estimatedCostMinor: number;
  errorCode: string | null;
  createdAt: string;
  toolCalls: Array<{ id: string; toolName: string; status: string }>;
}

const CORE_TOOL_NAMES = [
  'search_products',
  'check_stock',
  'calculate_delivery_fee',
  'prepare_order_draft',
  'propose_contact_qualification',
  'suggest_follow_up',
  'escalate_to_human',
  'confirm_order_from_customer_approval'
];

function interactionTone(status: string): StatusTone {
  if (status === 'completed') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'fallback' || status === 'cancelled_by_takeover') return 'warning';
  return 'info';
}

export default function AdministrationIaPage() {
  const { actor, apiRequest } = useSession();
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [interactions, setInteractions] = useState<AiInteractionItem[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  // Formulaire capacité IA
  const [category, setCategory] = useState<'text' | 'voice' | 'media' | 'tools'>('text');
  const [enabled, setEnabled] = useState(true);
  const [primaryProvider, setPrimaryProvider] = useState('stub');
  const [primaryModel, setPrimaryModel] = useState('default');
  const [fallbackProvider, setFallbackProvider] = useState('');
  const [fallbackModel, setFallbackModel] = useState('');
  const [secretRef, setSecretRef] = useState('');
  const [monthlyBudgetMinor, setMonthlyBudgetMinor] = useState('10000');
  const [alertThresholdPct, setAlertThresholdPct] = useState('80');

  // Formulaire profil consignes versionné
  const [businessInstructions, setBusinessInstructions] = useState('');
  const [tone, setTone] = useState('professionnel, clair et concis');
  const [escalationRules, setEscalationRules] = useState('');
  const [selectedTools, setSelectedTools] = useState<string[]>(CORE_TOOL_NAMES.slice(0, 7));

  const loadData = useCallback(async () => {
    const [u, list] = await Promise.all([
      apiRequest<AiUsageSummary>('/api/v1/ai/usage'),
      apiRequest<AiInteractionItem[]>('/api/v1/ai/interactions?limit=30')
    ]);
    setUsage(u);
    setInteractions(list);
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/ai/configurations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          enabled,
          primaryProvider,
          primaryModel,
          fallbackProvider: fallbackProvider || null,
          fallbackModel: fallbackModel || null,
          secretRef: secretRef || null,
          monthlyBudgetMinor: Number(monthlyBudgetMinor),
          alertThresholdPct: Number(alertThresholdPct)
        })
      });
      setFeedback({ tone: 'success', text: `Configuration IA (${category}) enregistrée.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Échec d’enregistrement.'
      });
    }
  };

  const handleCreatePrompt = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/ai/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessInstructions,
          tone,
          escalationRules,
          allowedTools: selectedTools,
          activateImmediately: true
        })
      });
      setBusinessInstructions('');
      setFeedback({ tone: 'success', text: 'Nouvelle version du profil de consignes activée.' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du profil.'
      });
    }
  };

  const toggleTool = (tool: string) => {
    setSelectedTools((prev) =>
      prev.includes(tool) ? prev.filter((item) => item !== tool) : [...prev, tool]
    );
  };

  return (
    <BackofficeFrame
      requiredModule="M09"
      requiredPermissions={['ai:manage:all', 'ai:view_costs:all']}
    >
      <PageHeader
        title="Administration IA"
        subtitle="Capacités dissociées (texte, vocal, média, outils), plafonds mensuels, consignes versionnées et journal d’appels"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      {usage && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(15rem, 1fr))',
            gap: '0.85rem',
            marginBottom: '1rem'
          }}
        >
          {usage.configurations.map((cfg) => (
            <SurfaceCard
              key={cfg.id}
              title={`Capacité : ${cfg.category.toUpperCase()}`}
              subtitle={`${cfg.primaryProvider} / ${cfg.primaryModel}`}
            >
              <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.85rem' }}>
                <StatusBadge
                  label={cfg.enabled ? 'Activée' : 'Désactivée'}
                  tone={cfg.enabled ? 'success' : 'neutral'}
                />
                <div>
                  Dépense ({cfg.spendPeriod}) : <strong>{cfg.currentSpendMinor}</strong> /{' '}
                  {cfg.monthlyBudgetMinor > 0 ? cfg.monthlyBudgetMinor : '∞'}
                </div>
                {cfg.budgetReached && (
                  <StatusBadge label="Plafond atteint — bascule humaine" tone="danger" />
                )}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['ai:manage:all']}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(22rem, 1fr))',
            gap: '1rem',
            marginBottom: '1rem'
          }}
        >
          <SurfaceCard
            title="Configurer une capacité IA"
            subtitle="Aucune clé API brute n’est stockée en base : renseignez uniquement le nom de référence serveur."
          >
            <form onSubmit={(e) => void handleSaveConfig(e)} style={{ display: 'grid', gap: '0.6rem' }}>
              <label style={{ display: 'grid', gap: '0.2rem', fontSize: '0.85rem' }}>
                Capacité
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'text' | 'voice' | 'media' | 'tools')}
                  style={{ padding: '0.4rem' }}
                >
                  <option value="text">Texte (conversationnel)</option>
                  <option value="voice">Vocal (transcription STT)</option>
                  <option value="media">Média (analyse d’images)</option>
                  <option value="tools">Outils serveur</option>
                </select>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                Activer cette capacité sur l’instance
              </label>

              <input
                required
                placeholder="Fournisseur principal (ex: stub, openai, gemini)"
                value={primaryProvider}
                onChange={(e) => setPrimaryProvider(e.target.value)}
                style={{ padding: '0.4rem' }}
              />
              <input
                required
                placeholder="Modèle principal"
                value={primaryModel}
                onChange={(e) => setPrimaryModel(e.target.value)}
                style={{ padding: '0.4rem' }}
              />
              <input
                placeholder="Fournisseur de secours (optionnel)"
                value={fallbackProvider}
                onChange={(e) => setFallbackProvider(e.target.value)}
                style={{ padding: '0.4rem' }}
              />
              <input
                placeholder="Modèle de secours (optionnel)"
                value={fallbackModel}
                onChange={(e) => setFallbackModel(e.target.value)}
                style={{ padding: '0.4rem' }}
              />
              <input
                placeholder="Référence secret serveur (ex: AI_PROVIDER_API_KEY)"
                value={secretRef}
                onChange={(e) => setSecretRef(e.target.value)}
                style={{ padding: '0.4rem' }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <input
                  type="number"
                  min={0}
                  required
                  placeholder="Plafond mensuel"
                  value={monthlyBudgetMinor}
                  onChange={(e) => setMonthlyBudgetMinor(e.target.value)}
                  style={{ padding: '0.4rem' }}
                />
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  placeholder="Seuil alerte (%)"
                  value={alertThresholdPct}
                  onChange={(e) => setAlertThresholdPct(e.target.value)}
                  style={{ padding: '0.4rem' }}
                />
              </div>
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
                Enregistrer la capacité
              </button>
            </form>
          </SurfaceCard>

          <SurfaceCard
            title="Nouvelle version de consignes métier"
            subtitle="Chaque enregistrement crée une version immuable traçable."
          >
            <form onSubmit={(e) => void handleCreatePrompt(e)} style={{ display: 'grid', gap: '0.6rem' }}>
              <textarea
                rows={4}
                required
                placeholder="Consignes commerciales et garde-fous métier…"
                value={businessInstructions}
                onChange={(e) => setBusinessInstructions(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <input
                placeholder="Ton souhaité"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                style={{ padding: '0.4rem' }}
              />
              <textarea
                rows={2}
                placeholder="Règles d’escalade humaine…"
                value={escalationRules}
                onChange={(e) => setEscalationRules(e.target.value)}
                style={{ padding: '0.45rem' }}
              />
              <div style={{ display: 'grid', gap: '0.25rem', fontSize: '0.8rem' }}>
                <strong>Outils serveur autorisés :</strong>
                {CORE_TOOL_NAMES.map((tool) => (
                  <label key={tool} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedTools.includes(tool)}
                      onChange={() => toggleTool(tool)}
                    />
                    <code>{tool}</code>
                  </label>
                ))}
              </div>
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
                Publier cette version
              </button>
            </form>
          </SurfaceCard>
        </div>
      </PermissionGate>

      <SurfaceCard
        title="Journal récent des interactions IA"
        subtitle={
          usage
            ? `Total : ${usage.totals.totalCalls} appel(s) · ${usage.totals.totalInputTokens} tok. entrée · ${usage.totals.totalOutputTokens} tok. sortie`
            : undefined
        }
      >
        <DataTable
          columns={[
            { key: 'cat', header: 'Capacité', render: (r) => r.category },
            { key: 'prov', header: 'Fournisseur / Modèle', render: (r) => `${r.provider} / ${r.model}` },
            {
              key: 'status',
              header: 'Statut',
              render: (r) => <StatusBadge label={r.status} tone={interactionTone(r.status)} />
            },
            {
              key: 'tools',
              header: 'Outils appelés',
              render: (r) =>
                r.toolCalls.length > 0
                  ? r.toolCalls.map((t) => `${t.toolName}(${t.status})`).join(', ')
                  : 'Aucun'
            },
            {
              key: 'cost',
              header: 'Coût / Latence',
              render: (r) => `${r.estimatedCostMinor} · ${r.durationMs} ms`
            },
            { key: 'err', header: 'Code erreur', render: (r) => r.errorCode ?? '—' }
          ]}
          rows={interactions}
          rowKey={(r) => r.id}
          emptyTitle="Aucune interaction IA enregistrée pour l’instant."
        />
      </SurfaceCard>
    </BackofficeFrame>
  );
}
