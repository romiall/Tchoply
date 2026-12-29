'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Share2 } from 'lucide-react';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface IntegrationRow {
  id: string;
  channel: string;
  accountExternalId: string;
  phoneNumberId: string;
  displayPhone: string;
  apiVersion: string;
  status: string;
}

function formatChannelLabel(channel: string): string {
  switch (channel) {
    case 'whatsapp':
      return 'WhatsApp Cloud API';
    case 'facebook_messenger':
      return 'Facebook Messenger';
    case 'instagram_dm':
      return 'Instagram Direct';
    default:
      return channel;
  }
}

export default function OmnichannelPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [channel, setChannel] = useState<'facebook_messenger' | 'instagram_dm'>('facebook_messenger');
  const [accountExternalId, setAccountExternalId] = useState('');
  const [pageOrIgId, setPageOrIgId] = useState('');
  const [displayHandle, setDisplayHandle] = useState('');
  const [secretRef, setSecretRef] = useState('META_ACCESS_TOKEN');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const list = await apiRequest<IntegrationRow[]>('/api/v1/whatsapp/integrations');
      setIntegrations(list);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur de chargement des canaux.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSocial = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/omnichannel/integrations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          accountExternalId: accountExternalId.trim(),
          pageOrIgId: pageOrIgId.trim(),
          displayHandle: displayHandle.trim(),
          secretRef: secretRef.trim()
        })
      });
      setCreateOpen(false);
      setFeedback({ tone: 'success', text: `Canal ${formatChannelLabel(channel)} connecté.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de configuration du canal.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncTemplates = async (integrationId: string) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ syncedCount: number }>(
        `/api/v1/whatsapp/integrations/${integrationId}/sync-templates`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
      );
      setFeedback({ tone: 'success', text: `${res.syncedCount} modèle(s) synchronisé(s) depuis Meta.` });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de synchronisation Meta.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M08_OMNICHANNEL"
      requiredPermissions={['admin:view:all', 'admin:manage:all']}
    >
      <PageHeader
        title="Canaux de messagerie"
        subtitle="Connecteurs WhatsApp, Facebook Messenger et Instagram Direct centralisés dans Discussions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Connecter un canal
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Canaux'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <SurfaceCard title={`Canaux connectés (${integrations.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={integrations}
            rowKey={(item) => item.id}
            emptyTitle="Aucun canal configuré"
            emptyDescription="Connectez WhatsApp, Messenger ou Instagram Direct pour centraliser vos messages."
            columns={[
              {
                key: 'display',
                header: 'Compte / Numéro',
                render: (item) => (
                  <span className="font-semibold text-ink-primary">{item.displayPhone}</span>
                )
              },
              {
                key: 'channel',
                header: 'Canal',
                render: (item) => formatChannelLabel(item.channel)
              },
              {
                key: 'status',
                header: 'État',
                render: (item) => (
                  <StatusBadge
                    tone={item.status === 'active' || item.status === 'connected' ? 'success' : 'neutral'}
                    label={item.status === 'active' || item.status === 'connected' ? 'Connecté' : item.status}
                  />
                )
              },
              {
                key: 'act',
                header: 'Synchronisation',
                align: 'right',
                render: (item) =>
                  item.channel === 'whatsapp' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleSyncTemplates(item.id)}
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Synchroniser les modèles
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-muted">—</span>
                  )
              }
            ]}
          />
        </SurfaceCard>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connecter un canal social</DialogTitle>
            <DialogDescription>
              Renseignez les identifiants Meta et la référence du secret serveur (aucun jeton en clair n’est stocké en base).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveSocial(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ch-type">Plateforme *</Label>
              <Select
                value={channel}
                onValueChange={(v) => setChannel(v as 'facebook_messenger' | 'instagram_dm')}
              >
                <SelectTrigger id="ch-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="facebook_messenger">Facebook Messenger</SelectItem>
                  <SelectItem value="instagram_dm">Instagram Direct</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ch-acc">Identifiant compte Meta Business *</Label>
              <Input id="ch-acc" required value={accountExternalId} onChange={(e) => setAccountExternalId(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ch-page">Identifiant Page Facebook / Compte Instagram *</Label>
              <Input id="ch-page" required value={pageOrIgId} onChange={(e) => setPageOrIgId(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ch-handle">Nom affiché / @compte *</Label>
              <Input id="ch-handle" required value={displayHandle} onChange={(e) => setDisplayHandle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ch-secret">Référence de secret serveur *</Label>
              <Input id="ch-secret" required value={secretRef} onChange={(e) => setSecretRef(e.target.value)} className="font-mono" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Annuler</Button>
              <Button type="submit" loading={submitting}>Enregistrer le canal</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
