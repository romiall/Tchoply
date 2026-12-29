'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Megaphone, Plus, RefreshCw, Send, Users } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  ConfirmDialog,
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
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { getCampaignStatusMeta } from '@/lib/formatters';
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

export default function CampagnesPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [lifecycleStatus, setLifecycleStatus] = useState('all');
  const [submitting, setSubmitting] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    campaign: CampaignRow;
    action: 'approve' | 'launch';
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiRequest<CampaignRow[]>('/api/v1/campaigns');
      setCampaigns(list);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les campagnes.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim(),
          templateName: templateName.trim(),
          templateLanguage: 'fr',
          audienceFilter:
            lifecycleStatus && lifecycleStatus !== 'all' ? { lifecycleStatus } : {}
        })
      });
      setCode('');
      setName('');
      setTemplateName('');
      setCreateOpen(false);
      setFeedback({
        tone: 'success',
        text: 'Brouillon de campagne enregistré. Préparez l’audience puis approuvez avant diffusion.'
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (id: string, action: 'prepare-audience' | 'approve' | 'launch') => {
    setConfirmAction(null);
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
            ? `Audience préparée : ${String(res.eligibleCount ?? 0)} éligible(s), ${String(res.excludedOptOutCount ?? 0)} exclu(s) par opt-out.`
            : action === 'approve'
              ? 'Campagne approuvée humainement sur sa révision actuelle.'
              : `Diffusion lancée : ${String(res.sentCount ?? 0)} envoyé(s), ${String(res.skippedOptOutCount ?? 0)} bloqué(s) par opt-out.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Action refusée.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M10_CAMPAIGNS"
      requiredPermissions={['automations:manage:all', 'admin:view:all']}
    >
      <PageHeader
        title="Campagnes ciblées"
        subtitle="Modèles WhatsApp approuvés, validation humaine obligatoire et contrôle individuel de l’opt-out avant chaque envoi."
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
                Nouvelle campagne
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Campagne mise à jour'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={campaigns}
            rowKey={(r) => r.id}
            emptyTitle="Aucune campagne créée"
            emptyDescription="Préparez un premier brouillon pour cibler vos clients ou prospects éligibles."
            emptyAction={
              <PermissionGate
                actorPermissions={actor?.permissions ?? []}
                anyOf={['automations:manage:all']}
              >
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Megaphone className="h-4 w-4" aria-hidden="true" />
                  Nouvelle campagne
                </Button>
              </PermissionGate>
            }
            columns={[
              {
                key: 'name',
                header: 'Campagne',
                render: (r) => (
                  <div>
                    <span className="font-semibold text-ink-primary">{r.name}</span>
                    <span className="block font-mono text-xs text-ink-muted">{r.code}</span>
                  </div>
                )
              },
              {
                key: 'tpl',
                header: 'Modèle WhatsApp',
                render: (r) => (
                  <span>
                    {r.templateName}{' '}
                    <span className="text-xs text-ink-secondary">({r.templateLanguage})</span>
                  </span>
                )
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => {
                  const meta = getCampaignStatusMeta(r.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'cnt',
                header: 'Destinataires',
                align: 'right',
                numeric: true,
                render: (r) => String(r._count?.recipients ?? 0)
              },
              {
                key: 'rev',
                header: 'Révision',
                render: (r) => (
                  <span className="text-xs text-ink-secondary">
                    v{r.revision}
                    {r.approvedRevision ? ` (approuvée v${r.approvedRevision})` : ''}
                  </span>
                )
              },
              {
                key: 'act',
                header: 'Prochaine étape',
                align: 'right',
                render: (r) => (
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['automations:manage:all']}
                  >
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {r.status === 'draft' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleAction(r.id, 'prepare-audience')}
                        >
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          Préparer l’audience
                        </Button>
                      ) : null}
                      {(r.status === 'pending_approval' || r.status === 'audience_ready') ? (
                        <Button
                          size="sm"
                          onClick={() => setConfirmAction({ campaign: r, action: 'approve' })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approuver
                        </Button>
                      ) : null}
                      {r.status === 'approved' ? (
                        <Button
                          size="sm"
                          onClick={() => setConfirmAction({ campaign: r, action: 'launch' })}
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          Lancer l’envoi
                        </Button>
                      ) : null}
                    </div>
                  </PermissionGate>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Modal création brouillon */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau brouillon de campagne</DialogTitle>
            <DialogDescription>
              L’enregistrement crée un brouillon sans aucun envoi. L’audience et l’approbation humaine restent obligatoires.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="camp-name">Nom de la campagne *</Label>
              <Input
                id="camp-name"
                required
                placeholder="Ex. Réactivation prospects T1"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-code">Code interne *</Label>
              <Input
                id="camp-code"
                required
                placeholder="Ex. REACTIVATION_01"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-tpl">Modèle WhatsApp approuvé *</Label>
              <Input
                id="camp-tpl"
                required
                placeholder="Ex. reactivation_offre"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-audience">Audience ciblée</Label>
              <Select value={lifecycleStatus} onValueChange={setLifecycleStatus}>
                <SelectTrigger id="camp-audience">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les contacts actifs</SelectItem>
                  <SelectItem value="prospect">Prospects uniquement</SelectItem>
                  <SelectItem value="customer">Clients uniquement</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Enregistrer le brouillon
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.action === 'approve'
            ? 'Approuver cette campagne ?'
            : 'Lancer la diffusion de la campagne ?'
        }
        description={
          confirmAction
            ? confirmAction.action === 'approve'
              ? `Vous approuvez la campagne « ${confirmAction.campaign.name} » (${confirmAction.campaign._count?.recipients ?? 0} destinataire(s)) sur sa révision v${confirmAction.campaign.revision}. Toute modification ultérieure annulera cette approbation.`
              : `La diffusion WhatsApp de « ${confirmAction.campaign.name} » va démarrer. Les contacts en opt-out seront automatiquement exclus au moment de l’envoi.`
            : ''
        }
        confirmLabel={confirmAction?.action === 'approve' ? 'Approuver' : 'Lancer la diffusion'}
        onConfirm={() => {
          if (confirmAction) {
            void handleAction(confirmAction.campaign.id, confirmAction.action);
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </BackofficeFrame>
  );
}
