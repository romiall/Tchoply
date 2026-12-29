'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Kanban, List, Plus, RefreshCw } from 'lucide-react';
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
  EmptyState,
  InlineAlert,
  Input,
  Label,
  MoneyValue,
  PageHeader,
  PermissionGate,
  SearchableSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type SearchableOption
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { getOpportunityStatusMeta } from '@/lib/formatters';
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

interface ContactLookup {
  id: string;
  fullName: string;
  identities: Array<{ normalizedValue: string }>;
}

export default function PipelinePage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [stages, setStages] = useState<StageItem[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [contacts, setContacts] = useState<ContactLookup[]>([]);
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');

  // Création d'opportunité
  const [createOpen, setCreateOpen] = useState(false);
  const [oppContactId, setOppContactId] = useState('');
  const [oppTitle, setOppTitle] = useState('');
  const [oppValue, setOppValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const loadPipeline = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ stages: StageItem[]; opportunities: OpportunityItem[] }>(
        '/api/v1/opportunities'
      );
      setStages(data.stages);
      setOpportunities(data.opportunities);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger le pipeline.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    if (!actor) return;
    void loadPipeline();
    void apiRequest<{ items: ContactLookup[] }>('/api/v1/contacts?pageSize=100')
      .then((res) => setContacts(res.items))
      .catch(() => undefined);
  }, [actor, loadPipeline, apiRequest]);

  const contactOptions: SearchableOption[] = useMemo(
    () =>
      contacts.map((c) => ({
        value: c.id,
        label: c.fullName,
        description: c.identities[0]?.normalizedValue ?? ''
      })),
    [contacts]
  );

  const handleStageChange = async (oppId: string, nextStage: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/opportunities/${oppId}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stageCode: nextStage })
      });
      setFeedback({ tone: 'success', text: 'Étape mise à jour et historisée.' });
      await loadPipeline();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Transition refusée.'
      });
    }
  };

  const handleCreateOpportunity = async (e: FormEvent) => {
    e.preventDefault();
    if (!oppContactId || !oppTitle.trim()) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const factor = 10 ** Math.max(0, bootstrap.currencyExponent);
      const parsedVal = Number(oppValue || 0);
      await apiRequest('/api/v1/opportunities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: oppContactId,
          title: oppTitle.trim(),
          estimatedValueMinor: Math.round(parsedVal * factor)
        })
      });
      setCreateOpen(false);
      setOppContactId('');
      setOppTitle('');
      setOppValue('');
      setFeedback({ tone: 'success', text: 'Opportunité créée dans le pipeline.' });
      await loadPipeline();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Création impossible.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M03"
      requiredPermissions={['crm:view:all', 'crm:view:assigned_only']}
    >
      <PageHeader
        title="Pipeline commercial"
        subtitle="Suivi visuel des opportunités par étape et historique des transitions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadPipeline()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['crm:create:all']}>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouvelle opportunité
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'success' ? 'Pipeline mis à jour' : 'Action impossible'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as 'board' | 'table')}>
          <TabsList>
            <TabsTrigger value="board">
              <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
              Colonnes ({opportunities.length})
            </TabsTrigger>
            <TabsTrigger value="table">
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              Liste
            </TabsTrigger>
          </TabsList>

          <TabsContent value="board">
            {loading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
                <Skeleton className="h-56 w-full" />
                <Skeleton className="h-56 w-full" />
                <Skeleton className="h-56 w-full" />
                <Skeleton className="h-56 w-full" />
              </div>
            ) : opportunities.length === 0 ? (
              <SurfaceCard>
                <EmptyState
                  icon={<Kanban className="h-5 w-5" />}
                  title="Aucune opportunité dans votre périmètre"
                  description="Créez une opportunité rattachée à un prospect pour suivre son avancement."
                  action={
                    <PermissionGate
                      actorPermissions={actor?.permissions ?? []}
                      anyOf={['crm:create:all']}
                    >
                      <Button size="sm" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Nouvelle opportunité
                      </Button>
                    </PermissionGate>
                  }
                />
              </SurfaceCard>
            ) : (
              <div className="flex gap-4 overflow-x-auto pb-3">
                {stages.map((stage) => {
                  const stageOpps = opportunities.filter((o) => o.stageCode === stage.code);
                  const stageSum = stageOpps.reduce((acc, o) => acc + o.estimatedValueMinor, 0);
                  return (
                    <div
                      key={stage.code}
                      className="flex w-72 shrink-0 flex-col rounded-lg border border-line-subtle bg-surface-subtle"
                    >
                      <div className="flex items-center justify-between border-b border-line-subtle px-3.5 py-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-ink-primary">
                            {stage.label}
                          </h3>
                          <p className="text-xs text-ink-secondary tabular-nums">
                            <MoneyValue
                              amountMinor={stageSum}
                              exponent={bootstrap.currencyExponent}
                              currencySymbol={bootstrap.currencySymbol}
                            />
                          </p>
                        </div>
                        <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-ink-secondary border border-line-subtle tabular-nums">
                          {stageOpps.length}
                        </span>
                      </div>

                      <div className="flex-1 space-y-2.5 p-2.5">
                        {stageOpps.length === 0 ? (
                          <p className="py-6 text-center text-xs text-ink-muted">
                            Aucune opportunité
                          </p>
                        ) : (
                          stageOpps.map((opp) => {
                            const st = getOpportunityStatusMeta(opp.status);
                            return (
                              <div
                                key={opp.id}
                                className="rounded-md border border-line-subtle bg-surface p-3 shadow-card space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-ink-primary">
                                      {opp.title}
                                    </p>
                                    <p className="truncate text-xs text-ink-secondary">
                                      {opp.contact.fullName}
                                    </p>
                                  </div>
                                  <StatusBadge tone={st.tone} label={st.label} />
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-ink-muted">Valeur estimée</span>
                                  <MoneyValue
                                    amountMinor={opp.estimatedValueMinor}
                                    exponent={bootstrap.currencyExponent}
                                    currencySymbol={bootstrap.currencySymbol}
                                    className="font-semibold"
                                  />
                                </div>
                                <Select
                                  value={opp.stageCode}
                                  onValueChange={(next) => void handleStageChange(opp.id, next)}
                                >
                                  <SelectTrigger aria-label={`Étape pour ${opp.title}`} className="h-8 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {stages.map((s) => (
                                      <SelectItem key={s.code} value={s.code}>
                                        {s.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="table">
            <SurfaceCard noPadding>
              <DataTable
                loading={loading}
                rows={opportunities}
                rowKey={(o) => o.id}
                emptyTitle="Aucune opportunité dans votre périmètre"
                columns={[
                  {
                    key: 'title',
                    header: 'Opportunité',
                    render: (o) => <span className="font-semibold text-ink-primary">{o.title}</span>
                  },
                  { key: 'contact', header: 'Client', render: (o) => o.contact.fullName },
                  {
                    key: 'stage',
                    header: 'Étape',
                    render: (o) => (
                      <div className="w-44">
                        <Select
                          value={o.stageCode}
                          onValueChange={(val) => void handleStageChange(o.id, val)}
                        >
                          <SelectTrigger aria-label={`Étape pour ${o.title}`} className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {stages.map((s) => (
                              <SelectItem key={s.code} value={s.code}>
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )
                  },
                  {
                    key: 'status',
                    header: 'Statut',
                    render: (o) => {
                      const st = getOpportunityStatusMeta(o.status);
                      return <StatusBadge tone={st.tone} label={st.label} />;
                    }
                  },
                  {
                    key: 'val',
                    header: 'Valeur estimée',
                    align: 'right',
                    numeric: true,
                    render: (o) => (
                      <MoneyValue
                        amountMinor={o.estimatedValueMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                      />
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>
        </Tabs>
      </div>

      {/* Modal nouvelle opportunité */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle opportunité</DialogTitle>
            <DialogDescription>
              Rattachez cette affaire à un contact existant pour la suivre dans le pipeline.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateOpportunity(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="opp-contact">Contact *</Label>
              <SearchableSelect
                id="opp-contact"
                options={contactOptions}
                value={oppContactId}
                onChange={setOppContactId}
                placeholder="Sélectionner un contact…"
                searchPlaceholder="Rechercher par nom ou téléphone…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="opp-title">Intitulé de l’opportunité *</Label>
              <Input
                id="opp-title"
                required
                placeholder="Ex. Commande lot équipements solaires"
                value={oppTitle}
                onChange={(e) => setOppTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="opp-value">
                Valeur estimée ({bootstrap.currencySymbol})
              </Label>
              <Input
                id="opp-value"
                type="number"
                min={0}
                step="any"
                placeholder="0"
                value={oppValue}
                onChange={(e) => setOppValue(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer l’opportunité
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
