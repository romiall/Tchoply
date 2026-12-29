'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bot, History, RefreshCw, Save, Sliders, Sparkles } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  Checkbox,
  DataTable,
  InlineAlert,
  Input,
  Label,
  MoneyValue,
  PageHeader,
  PermissionGate,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  cn
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatAiCategoryLabel,
  getAiInteractionStatusMeta
} from '@/lib/formatters';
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

const CORE_TOOLS: Array<{ code: string; label: string }> = [
  { code: 'search_products', label: 'Recherche catalogue produits' },
  { code: 'check_stock', label: 'Consultation des stocks disponibles' },
  { code: 'calculate_delivery_fee', label: 'Calcul des frais de livraison' },
  { code: 'prepare_order_draft', label: 'Préparation de brouillon de commande' },
  { code: 'propose_contact_qualification', label: 'Proposition de qualification prospect' },
  { code: 'suggest_follow_up', label: 'Suggestion de relance' },
  { code: 'escalate_to_human', label: 'Transfert vers un opérateur humain' },
  { code: 'confirm_order_from_customer_approval', label: 'Confirmation sur approbation client explicite' }
];

export default function AdministrationIaPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [interactions, setInteractions] = useState<AiInteractionItem[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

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

  // Formulaire consignes versionnées
  const [businessInstructions, setBusinessInstructions] = useState('');
  const [tone, setTone] = useState('professionnel, clair et concis');
  const [escalationRules, setEscalationRules] = useState('');
  const [selectedTools, setSelectedTools] = useState<string[]>(
    CORE_TOOLS.slice(0, 7).map((t) => t.code)
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [u, list] = await Promise.all([
        apiRequest<AiUsageSummary>('/api/v1/ai/usage'),
        apiRequest<AiInteractionItem[]>('/api/v1/ai/interactions?limit=30')
      ]);
      setUsage(u);
      setInteractions(list);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les données IA.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingConfig(true);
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
      setFeedback({
        tone: 'success',
        text: `Configuration « ${formatAiCategoryLabel(category)} » enregistrée.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’enregistrement.'
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreatePrompt = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingPrompt(true);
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
      setFeedback({
        tone: 'success',
        text: 'Nouvelle version du profil de consignes publiée et activée.'
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de publication des consignes.'
      });
    } finally {
      setSavingPrompt(false);
    }
  };

  const toggleTool = (toolCode: string) => {
    setSelectedTools((prev) =>
      prev.includes(toolCode) ? prev.filter((item) => item !== toolCode) : [...prev, toolCode]
    );
  };

  return (
    <BackofficeFrame
      requiredModule="M09"
      requiredPermissions={['ai:manage:all', 'ai:view_costs:all']}
    >
      <PageHeader
        title="Gouvernance IA"
        subtitle="Activation par capacité, plafonds budgétaires mensuels, consignes métier versionnées et journal des interactions."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Configuration enregistrée'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        {/* Jauges par capacité */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : usage ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {usage.configurations.map((cfg) => {
              const pct =
                cfg.monthlyBudgetMinor > 0
                  ? Math.min(100, Math.round((cfg.currentSpendMinor / cfg.monthlyBudgetMinor) * 100))
                  : 0;
              return (
                <SurfaceCard
                  key={cfg.id}
                  title={formatAiCategoryLabel(cfg.category)}
                  subtitle={`${cfg.primaryProvider} · ${cfg.primaryModel}`}
                  action={
                    <StatusBadge
                      tone={cfg.enabled ? 'success' : 'neutral'}
                      label={cfg.enabled ? 'Active' : 'Inactive'}
                    />
                  }
                >
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between text-ink-secondary">
                      <span>Conso. ({cfg.spendPeriod})</span>
                      <span className="font-semibold text-ink-primary tabular-nums">
                        <MoneyValue
                          amountMinor={cfg.currentSpendMinor}
                          exponent={bootstrap.currencyExponent}
                          currencySymbol={bootstrap.currencySymbol}
                        />
                        {' / '}
                        {cfg.monthlyBudgetMinor > 0 ? (
                          <MoneyValue
                            amountMinor={cfg.monthlyBudgetMinor}
                            exponent={bootstrap.currencyExponent}
                            currencySymbol={bootstrap.currencySymbol}
                          />
                        ) : (
                          'Sans limite'
                        )}
                      </span>
                    </div>
                    {cfg.monthlyBudgetMinor > 0 ? (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            cfg.budgetReached || pct >= 100
                              ? 'bg-status-danger-fg'
                              : pct >= cfg.alertThresholdPct
                                ? 'bg-status-warning-fg'
                                : 'bg-brand'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    ) : null}
                    {cfg.budgetReached ? (
                      <StatusBadge tone="danger" label="Plafond atteint — repli humain" />
                    ) : null}
                  </div>
                </SurfaceCard>
              );
            })}
          </div>
        ) : null}

        <Tabs defaultValue="capabilities">
          <TabsList>
            <TabsTrigger value="capabilities">
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              Capacités & Plafonds
            </TabsTrigger>
            <TabsTrigger value="prompts">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Consignes métier
            </TabsTrigger>
            <TabsTrigger value="history">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Journal d’interactions ({interactions.length})
            </TabsTrigger>
          </TabsList>

          {/* 1. Capacités */}
          <TabsContent value="capabilities">
            <PermissionGate
              actorPermissions={actor?.permissions ?? []}
              anyOf={['ai:manage:all']}
              fallback={
                <InlineAlert tone="info" title="Consultation uniquement">
                  Vous pouvez consulter les consommations ci-dessus ; la modification des fournisseurs est réservée aux administrateurs IA.
                </InlineAlert>
              }
            >
              <SurfaceCard
                title="Configurer une capacité IA"
                subtitle="Aucune clé API brute n’est enregistrée en base : indiquez uniquement la référence de secret serveur."
              >
                <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-cat">Capacité</Label>
                      <Select
                        value={category}
                        onValueChange={(v) =>
                          setCategory(v as 'text' | 'voice' | 'media' | 'tools')
                        }
                      >
                        <SelectTrigger id="ai-cat">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="text">Texte conversationnel</SelectItem>
                          <SelectItem value="voice">Transcription vocale</SelectItem>
                          <SelectItem value="media">Analyse de médias</SelectItem>
                          <SelectItem value="tools">Outils métier serveur</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-end pb-1.5">
                      <div className="flex items-center gap-2.5">
                        <Switch
                          id="ai-enabled"
                          checked={enabled}
                          onCheckedChange={setEnabled}
                        />
                        <Label htmlFor="ai-enabled" className="cursor-pointer">
                          Activer cette capacité sur l’instance
                        </Label>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-prov">Fournisseur principal *</Label>
                      <Input
                        id="ai-prov"
                        required
                        placeholder="Ex. gemini, openai, stub"
                        value={primaryProvider}
                        onChange={(e) => setPrimaryProvider(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-model">Modèle principal *</Label>
                      <Input
                        id="ai-model"
                        required
                        value={primaryModel}
                        onChange={(e) => setPrimaryModel(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-fb-prov">Fournisseur de secours (optionnel)</Label>
                      <Input
                        id="ai-fb-prov"
                        value={fallbackProvider}
                        onChange={(e) => setFallbackProvider(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-fb-model">Modèle de secours (optionnel)</Label>
                      <Input
                        id="ai-fb-model"
                        value={fallbackModel}
                        onChange={(e) => setFallbackModel(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-secret">Référence de secret serveur</Label>
                      <Input
                        id="ai-secret"
                        placeholder="Ex. AI_PROVIDER_API_KEY"
                        value={secretRef}
                        onChange={(e) => setSecretRef(e.target.value)}
                        className="font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="ai-budget">Plafond mensuel</Label>
                        <Input
                          id="ai-budget"
                          type="number"
                          min={0}
                          required
                          value={monthlyBudgetMinor}
                          onChange={(e) => setMonthlyBudgetMinor(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="ai-alert">Seuil d’alerte (%)</Label>
                        <Input
                          id="ai-alert"
                          type="number"
                          min={1}
                          max={100}
                          required
                          value={alertThresholdPct}
                          onChange={(e) => setAlertThresholdPct(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" loading={savingConfig}>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      Enregistrer la capacité
                    </Button>
                  </div>
                </form>
              </SurfaceCard>
            </PermissionGate>
          </TabsContent>

          {/* 2. Consignes versionnées */}
          <TabsContent value="prompts">
            <PermissionGate
              actorPermissions={actor?.permissions ?? []}
              anyOf={['ai:manage:all']}
            >
              <SurfaceCard
                title="Publier une nouvelle version des consignes métier"
                subtitle="Chaque enregistrement crée une révision immuable auditée. Les outils serveur restent soumis aux règles backend."
              >
                <form onSubmit={(e) => void handleCreatePrompt(e)} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="ai-instr">Consignes commerciales et garde-fous *</Label>
                    <Textarea
                      id="ai-instr"
                      rows={4}
                      required
                      placeholder="Décrivez comment l’assistant doit présenter votre catalogue, qualifier les prospects et respecter vos règles…"
                      value={businessInstructions}
                      onChange={(e) => setBusinessInstructions(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-tone">Ton de communication</Label>
                      <Input
                        id="ai-tone"
                        value={tone}
                        onChange={(e) => setTone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-esc">Conditions d’escalade vers un humain</Label>
                      <Input
                        id="ai-esc"
                        placeholder="Ex. Réclamation, remise exceptionnelle, doute sur le stock…"
                        value={escalationRules}
                        onChange={(e) => setEscalationRules(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Outils métier serveur autorisés</Label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-lg border border-line-subtle bg-surface-subtle p-3.5">
                      {CORE_TOOLS.map((tool) => (
                        <label
                          key={tool.code}
                          className="flex items-start gap-2.5 text-sm cursor-pointer"
                        >
                          <Checkbox
                            checked={selectedTools.includes(tool.code)}
                            onCheckedChange={() => toggleTool(tool.code)}
                            className="mt-0.5"
                          />
                          <span>
                            <span className="block font-medium text-ink-primary">{tool.label}</span>
                            <span className="block font-mono text-[11px] text-ink-muted">
                              {tool.code}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" loading={savingPrompt}>
                      <Bot className="h-4 w-4" aria-hidden="true" />
                      Publier cette version
                    </Button>
                  </div>
                </form>
              </SurfaceCard>
            </PermissionGate>
          </TabsContent>

          {/* 3. Journal */}
          <TabsContent value="history">
            <SurfaceCard
              title="Interactions IA récentes"
              subtitle={
                usage
                  ? `${usage.totals.totalCalls} appel(s) · ${usage.totals.totalInputTokens.toLocaleString('fr-FR')} jetons entrée · ${usage.totals.totalOutputTokens.toLocaleString('fr-FR')} jetons sortie`
                  : undefined
              }
              noPadding
            >
              <DataTable
                loading={loading}
                rows={interactions}
                rowKey={(r) => r.id}
                emptyTitle="Aucune interaction IA enregistrée"
                columns={[
                  {
                    key: 'cat',
                    header: 'Capacité',
                    render: (r) => (
                      <span className="font-medium text-ink-primary">
                        {formatAiCategoryLabel(r.category)}
                      </span>
                    )
                  },
                  {
                    key: 'prov',
                    header: 'Fournisseur / Modèle',
                    render: (r) => (
                      <span className="text-ink-secondary">
                        {r.provider} · {r.model}
                      </span>
                    )
                  },
                  {
                    key: 'status',
                    header: 'Statut',
                    render: (r) => {
                      const meta = getAiInteractionStatusMeta(r.status);
                      return <StatusBadge tone={meta.tone} label={meta.label} />;
                    }
                  },
                  {
                    key: 'tools',
                    header: 'Outils appelés',
                    render: (r) =>
                      r.toolCalls.length > 0 ? (
                        <span className="text-xs text-ink-secondary">
                          {r.toolCalls.map((t) => t.toolName).join(', ')}
                        </span>
                      ) : (
                        <span className="text-xs text-ink-muted">Aucun</span>
                      )
                  },
                  {
                    key: 'cost',
                    header: 'Latence',
                    align: 'right',
                    numeric: true,
                    render: (r) => `${r.durationMs} ms`
                  },
                  {
                    key: 'err',
                    header: 'Erreur',
                    render: (r) => (
                      <span className="text-xs text-ink-secondary">{r.errorCode ?? '—'}</span>
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>
        </Tabs>
      </div>
    </BackofficeFrame>
  );
}
