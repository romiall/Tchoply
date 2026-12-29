'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { History, Play, Plus, RefreshCw, Zap } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  PermissionGate,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  SurfaceCard,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatAutomationActionLabel,
  formatDateTime,
  getAutomationExecutionMeta
} from '@/lib/formatters';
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

const TRIGGER_LABELS: Record<string, string> = {
  'order.confirmed': 'Commande confirmée',
  'order.delivered': 'Commande livrée',
  'order.cancelled': 'Commande annulée',
  'delivery.started': 'Départ en livraison',
  'conversation.waiting_followup': 'Conversation sans réponse'
};

export default function AutomatisationsPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [executions, setExecutions] = useState<AutomationExecutionItem[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [triggerEvent, setTriggerEvent] = useState('order.confirmed');
  const [actionType, setActionType] = useState<
    | 'send_whatsapp_template'
    | 'send_whatsapp_text'
    | 'schedule_followup'
    | 'escalate_human'
    | 'internal_alert'
  >('send_whatsapp_template');
  const [templateName, setTemplateName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [r, ex] = await Promise.all([
        apiRequest<AutomationRuleItem[]>('/api/v1/automations'),
        apiRequest<AutomationExecutionItem[]>('/api/v1/automations/executions?limit=50')
      ]);
      setRules(r);
      setExecutions(ex);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les automatisations.'
      });
    } finally {
      setLoading(false);
    }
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
        text: `Règle « ${rule.name} » ${nextStatus === 'active' ? 'activée' : 'mise en pause'}.`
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
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim(),
          triggerEvent,
          actionType,
          actionConfig: templateName.trim()
            ? { templateName: templateName.trim(), templateLanguage: 'fr' }
            : {},
          status: 'paused'
        })
      });
      setCode('');
      setName('');
      setTemplateName('');
      setCreateOpen(false);
      setFeedback({
        tone: 'success',
        text: 'Règle créée en pause. Activez-la une fois vérifiée.'
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création de la règle.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunExecution = async (executionId: string) => {
    setFeedback(null);
    try {
      const result = await apiRequest<AutomationExecutionItem>(
        `/api/v1/automations/executions/${executionId}/run`,
        { method: 'POST' }
      );
      const st = getAutomationExecutionMeta(result.status);
      setFeedback({
        tone: 'success',
        text: `Exécution traitée : ${st.label}${result.skipOrErrorReason ? ` (${result.skipOrErrorReason})` : ''}.`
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
        title="Automatisations"
        subtitle="Règles événementielles, relances revalidées avant envoi (opt-out, conversion, fenêtre 24h) et suivi d’exécution."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate
              actorPermissions={actor?.permissions ?? []}
              anyOf={['automations:manage:all']}
            >
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouvelle règle
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Opération enregistrée'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <Tabs defaultValue="rules">
          <TabsList>
            <TabsTrigger value="rules">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Règles ({rules.length})
            </TabsTrigger>
            <TabsTrigger value="executions">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Exécutions ({executions.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="rules">
            <SurfaceCard noPadding>
              <DataTable
                loading={loading}
                rows={rules}
                rowKey={(r) => r.id}
                emptyTitle="Aucune règle configurée"
                emptyDescription="Créez une première règle pour automatiser vos notifications et relances."
                columns={[
                  {
                    key: 'name',
                    header: 'Règle',
                    render: (r) => (
                      <div>
                        <span className="font-semibold text-ink-primary">{r.name}</span>
                        <span className="block font-mono text-xs text-ink-muted">{r.code}</span>
                      </div>
                    )
                  },
                  {
                    key: 'trigger',
                    header: 'Déclencheur',
                    render: (r) => TRIGGER_LABELS[r.triggerEvent] ?? r.triggerEvent
                  },
                  {
                    key: 'action',
                    header: 'Action',
                    render: (r) => formatAutomationActionLabel(r.actionType)
                  },
                  {
                    key: 'status',
                    header: 'Statut',
                    render: (r) => (
                      <StatusBadge
                        tone={r.status === 'active' ? 'success' : 'warning'}
                        label={r.status === 'active' ? 'Active' : 'En pause'}
                      />
                    )
                  },
                  {
                    key: 'toggle',
                    header: 'Activation',
                    align: 'right',
                    render: (r) => (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['automations:manage:all']}
                      >
                        <div className="inline-flex items-center justify-end gap-2">
                          <Switch
                            checked={r.status === 'active'}
                            onCheckedChange={() => void handleToggleRule(r)}
                            aria-label={
                              r.status === 'active'
                                ? `Mettre en pause ${r.name}`
                                : `Activer ${r.name}`
                            }
                          />
                        </div>
                      </PermissionGate>
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          <TabsContent value="executions">
            <SurfaceCard noPadding>
              <DataTable
                loading={loading}
                rows={executions}
                rowKey={(r) => r.id}
                emptyTitle="Aucune exécution enregistrée"
                columns={[
                  {
                    key: 'rule',
                    header: 'Règle',
                    render: (r) => (
                      <span className="font-medium text-ink-primary">
                        {r.definition?.name ?? r.definition?.code ?? r.actionKey}
                      </span>
                    )
                  },
                  {
                    key: 'status',
                    header: 'Résultat',
                    render: (r) => {
                      const meta = getAutomationExecutionMeta(r.status);
                      return <StatusBadge tone={meta.tone} label={meta.label} />;
                    }
                  },
                  {
                    key: 'reason',
                    header: 'Détail / Motif',
                    render: (r) => (
                      <span className="text-xs text-ink-secondary">
                        {r.skipOrErrorReason ?? '—'}
                      </span>
                    )
                  },
                  {
                    key: 'attempts',
                    header: 'Essais',
                    align: 'right',
                    numeric: true,
                    render: (r) => String(r.attempts)
                  },
                  {
                    key: 'sched',
                    header: 'Planifié pour',
                    render: (r) => (
                      <span className="text-xs text-ink-secondary">
                        {formatDateTime(r.scheduledFor)}
                      </span>
                    )
                  },
                  {
                    key: 'run',
                    header: 'Action',
                    align: 'right',
                    render: (r) =>
                      r.status === 'pending' || r.status === 'retryable' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleRunExecution(r.id)}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Exécuter
                        </Button>
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>
        </Tabs>
      </div>

      {/* Modal nouvelle règle */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle règle d’automatisation</DialogTitle>
            <DialogDescription>
              La règle est enregistrée en pause pour vous permettre de vérifier ses paramètres avant activation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateRule(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="auto-name">Intitulé de la règle *</Label>
              <Input
                id="auto-name"
                required
                placeholder="Ex. Notification client au départ livraison"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auto-code">Code interne unique *</Label>
              <Input
                id="auto-code"
                required
                placeholder="Ex. DELIVERY_STARTED_NOTIFY"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auto-trigger">Événement déclencheur *</Label>
              <Select value={triggerEvent} onValueChange={setTriggerEvent}>
                <SelectTrigger id="auto-trigger">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="order.confirmed">Commande confirmée</SelectItem>
                  <SelectItem value="order.delivered">Commande livrée</SelectItem>
                  <SelectItem value="order.cancelled">Commande annulée</SelectItem>
                  <SelectItem value="delivery.started">Départ en livraison</SelectItem>
                  <SelectItem value="conversation.waiting_followup">
                    Conversation sans réponse
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auto-action">Type d’action *</Label>
              <Select
                value={actionType}
                onValueChange={(v) =>
                  setActionType(
                    v as
                      | 'send_whatsapp_template'
                      | 'send_whatsapp_text'
                      | 'schedule_followup'
                      | 'escalate_human'
                      | 'internal_alert'
                  )
                }
              >
                <SelectTrigger id="auto-action">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="send_whatsapp_template">Modèle WhatsApp approuvé</SelectItem>
                  <SelectItem value="send_whatsapp_text">Message WhatsApp (fenêtre 24h)</SelectItem>
                  <SelectItem value="schedule_followup">Relance différée revalidée</SelectItem>
                  <SelectItem value="escalate_human">Transfert vers un opérateur</SelectItem>
                  <SelectItem value="internal_alert">Alerte interne temps réel</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(actionType === 'send_whatsapp_template' || actionType === 'schedule_followup') ? (
              <div className="space-y-1.5">
                <Label htmlFor="auto-tpl">Nom du modèle WhatsApp approuvé</Label>
                <Input
                  id="auto-tpl"
                  placeholder="Ex. order_confirmed"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                />
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer en pause
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
