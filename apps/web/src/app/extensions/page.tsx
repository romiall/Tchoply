'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Play, Plug, Plus, Power, RefreshCw } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface CatalogItem {
  slug: string;
  name: string;
  version: string;
  category: string;
  description: string;
  recommendedEvents: string[];
  requiredScopes: string[];
  installed: boolean;
}

interface InstalledExtensionRow {
  id: string;
  slug: string;
  name: string;
  version: string;
  category: string;
  webhookUrl: string | null;
  webhookSecretRef: string | null;
  webhookSecretConfigured: boolean;
  subscribedEvents: string[];
  status: 'active' | 'archived';
  deliveries: Array<{
    id: string;
    eventType: string;
    httpStatus: number | null;
    status: 'delivered' | 'failed';
    deliveredAt: string;
  }>;
}

export default function ExtensionsPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [installed, setInstalled] = useState<InstalledExtensionRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [slug, setSlug] = useState('custom-erp-hook');
  const [name, setName] = useState('Connecteur Webhook Métier');
  const [category, setCategory] = useState('erp');
  const [description, setDescription] = useState('Diffusion temps réel signée HMAC-SHA256 vers notre système tiers.');
  const [webhookUrl, setWebhookUrl] = useState('https://erp.partner.example/hooks/tchoply');
  const [secretRef, setSecretRef] = useState('EXT_ERP_WEBHOOK_SECRET');
  const [eventsCsv, setEventsCsv] = useState('order.confirmed,payment.verified,accounting.entry_posted');

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [cat, inst] = await Promise.all([
        apiRequest<CatalogItem[]>('/api/v1/extensions/catalog'),
        apiRequest<InstalledExtensionRow[]>('/api/v1/extensions')
      ]);
      setCatalog(cat);
      setInstalled(inst);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement marketplace d’extensions.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleInstall = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const subscribedEvents = eventsCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await apiRequest('/api/v1/extensions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: slug.trim(),
          name: name.trim(),
          version: '2.0.0',
          category: category.trim(),
          description: description.trim(),
          webhookUrl: webhookUrl.trim() || null,
          webhookSecretRef: secretRef.trim() || null,
          subscribedEvents
        })
      });
      setFeedback({ tone: 'success', text: `Extension "${name}" installée sur cette instance.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur installation extension.'
      });
    }
  };

  const handleQuickPrefill = (item: CatalogItem) => {
    setSlug(item.slug);
    setName(item.name);
    setCategory(item.category);
    setDescription(item.description);
    setEventsCsv(item.recommendedEvents.join(','));
    setFeedback({ tone: 'info', text: `Modèle « ${item.name} » pré-rempli : indiquez votre URL HTTPS cible puis installez.` });
  };

  const handleToggleStatus = async (ext: InstalledExtensionRow) => {
    setFeedback(null);
    const nextStatus = ext.status === 'active' ? 'archived' : 'active';
    try {
      await apiRequest(`/api/v1/extensions/${ext.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      setFeedback({ tone: 'success', text: `Extension ${ext.name} : statut ${nextStatus}.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Mise à jour impossible.'
      });
    }
  };

  const handleTestWebhook = async (id: string) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ status: string; httpStatus: number | null; responseSnippet: string | null }>(
        `/api/v1/extensions/${id}/test-webhook`,
        { method: 'POST' }
      );
      setFeedback({
        tone: res.status === 'delivered' ? 'success' : 'info',
        text: `Test webhook : ${res.status} (HTTP ${res.httpStatus ?? 'N/A'})${res.responseSnippet ? ` — ${res.responseSnippet}` : ''}`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec du test webhook.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M19_EXTENSIONS"
      requiredPermissions={['extensions:manage:all']}
    >
      <PageHeader
        title="Marketplace d’extensions & Webhooks signés"
        subtitle="Connecteurs externes locaux, signature sortante HMAC-SHA256 et protection anti-SSRF stricte."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert tone={feedback.tone} title="Extensions" onDismiss={() => setFeedback(null)}>
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {catalog.map((item) => (
            <SurfaceCard key={item.slug} title={item.name} subtitle={`v${item.version} · ${item.category}`}>
              <p className="text-xs text-ink-secondary mb-3">{item.description}</p>
              <div className="flex items-center justify-between gap-2">
                <StatusBadge
                  tone={item.installed ? 'success' : 'neutral'}
                  label={item.installed ? 'Installée' : 'Disponible'}
                />
                {!item.installed ? (
                  <Button size="sm" variant="outline" onClick={() => handleQuickPrefill(item)}>
                    <Plug className="h-3.5 w-3.5" aria-hidden="true" />
                    Configurer
                  </Button>
                ) : null}
              </div>
            </SurfaceCard>
          ))}
        </div>

        <SurfaceCard title="Installer une extension / webhook sortant" subtitle="URL HTTPS publique obligatoire (blocage IP privées/locales)">
          <form onSubmit={(e) => void handleInstall(e)} className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 items-end">
            <div className="space-y-1">
              <Label htmlFor="ext-slug">Identifiant (slug)</Label>
              <Input id="ext-slug" value={slug} onChange={(e) => setSlug(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ext-name">Nom</Label>
              <Input id="ext-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ext-url">URL Webhook HTTPS</Label>
              <Input id="ext-url" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ext-sec">Ref. ENV Secret HMAC</Label>
              <Input id="ext-sec" value={secretRef} onChange={(e) => setSecretRef(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ext-ev">Événements abonnés (CSV ou *)</Label>
              <Input id="ext-ev" value={eventsCsv} onChange={(e) => setEventsCsv(e.target.value)} />
            </div>
            <Button type="submit">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Installer l’extension
            </Button>
          </form>
        </SurfaceCard>

        <SurfaceCard title={`Extensions installées (${installed.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={installed}
            rowKey={(r) => r.id}
            emptyTitle="Aucune extension installée"
            emptyDescription="Sélectionnez un connecteur du catalogue ou déclarez votre propre webhook signé ci-dessus."
            columns={[
              {
                key: 'name',
                header: 'Extension',
                render: (r) => (
                  <div>
                    <div className="font-semibold text-ink-primary">{r.name}</div>
                    <div className="text-xs text-ink-secondary font-mono">{r.slug} · v{r.version}</div>
                  </div>
                )
              },
              {
                key: 'hook',
                header: 'Webhook & Signature',
                render: (r) => (
                  <div className="text-xs">
                    <div className="font-mono text-ink-primary truncate max-w-xs">{r.webhookUrl ?? 'Aucun'}</div>
                    <div className="text-ink-muted">
                      Événements : {(r.subscribedEvents ?? []).join(', ') || 'aucun'}
                    </div>
                  </div>
                )
              },
              {
                key: 'last',
                header: 'Dernière livraison',
                render: (r) => {
                  const last = r.deliveries[0];
                  if (!last) return <span className="text-xs text-ink-muted">Jamais appelée</span>;
                  return (
                    <div className="text-xs">
                      <StatusBadge
                        tone={last.status === 'delivered' ? 'success' : 'danger'}
                        label={`${last.status} (${last.httpStatus ?? 'err'})`}
                      />
                      <div className="text-[11px] text-ink-muted mt-0.5">{formatDateTime(last.deliveredAt)}</div>
                    </div>
                  );
                }
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => (
                  <StatusBadge
                    tone={r.status === 'active' ? 'success' : 'neutral'}
                    label={r.status === 'active' ? 'Active' : 'Désactivée'}
                  />
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex flex-wrap gap-1.5">
                    {r.webhookUrl ? (
                      <Button size="sm" variant="outline" onClick={() => void handleTestWebhook(r.id)}>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Tester
                      </Button>
                    ) : null}
                    <Button size="sm" variant="outline" onClick={() => void handleToggleStatus(r)}>
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      {r.status === 'active' ? 'Désactiver' : 'Réactiver'}
                    </Button>
                  </div>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
