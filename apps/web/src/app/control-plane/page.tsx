'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, CheckCircle2, Plus, RefreshCw, Rocket, RotateCcw, Server } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  StatCard,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface RolloutJob {
  id: string;
  fromTag: string;
  toTag: string;
  status: 'planned' | 'running' | 'succeeded' | 'rolled_back' | 'failed';
  startedAt: string;
  completedAt: string | null;
  logSummary: string | null;
}

interface ManagedInstance {
  id: string;
  code: string;
  companyDisplayName: string;
  domain: string;
  tier: 'standard' | 'ha';
  currentReleaseTag: string;
  targetReleaseTag: string | null;
  healthStatus: 'healthy' | 'degraded' | 'unreachable' | 'provisioning';
  licenseStatus: 'trial' | 'active' | 'suspended' | 'expired';
  licenseExpiresAt: string | null;
  lastHeartbeatAt: string | null;
  lastLatencyMs: number | null;
  rollouts: RolloutJob[];
}

interface FleetOverview {
  summary: {
    totalInstances: number;
    byHealth: Record<ManagedInstance['healthStatus'], number>;
    byLicense: Record<ManagedInstance['licenseStatus'], number>;
    expiringSoonCount: number;
    pendingRolloutCount: number;
  };
  instances: ManagedInstance[];
}

function healthTone(status: ManagedInstance['healthStatus']): { label: string; tone: StatusTone } {
  switch (status) {
    case 'healthy':
      return { label: 'Saine', tone: 'success' };
    case 'degraded':
      return { label: 'Dégradée', tone: 'warning' };
    case 'unreachable':
      return { label: 'Injoignable', tone: 'danger' };
    default:
      return { label: 'Provisionnement', tone: 'info' };
  }
}

function licenseTone(status: ManagedInstance['licenseStatus']): { label: string; tone: StatusTone } {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'success' };
    case 'trial':
      return { label: 'Essai', tone: 'info' };
    case 'suspended':
      return { label: 'Suspendue', tone: 'warning' };
    default:
      return { label: 'Expirée', tone: 'danger' };
  }
}

export default function ControlPlanePage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<FleetOverview | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [code, setCode] = useState('');
  const [companyDisplayName, setCompanyDisplayName] = useState('');
  const [domain, setDomain] = useState('');
  const [tier, setTier] = useState<'standard' | 'ha'>('standard');
  const [currentReleaseTag, setCurrentReleaseTag] = useState('v2.0.0');
  const [licenseStatus, setLicenseStatus] = useState<ManagedInstance['licenseStatus']>('active');
  const [rolloutTargetTag, setRolloutTargetTag] = useState('v2.0.0');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const res = await apiRequest<FleetOverview>('/api/v1/control-plane/overview');
      setOverview(res);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement Control Plane.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/control-plane/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim(),
          companyDisplayName: companyDisplayName.trim(),
          domain: domain.trim(),
          tier,
          currentReleaseTag: currentReleaseTag.trim(),
          licenseStatus
        })
      });
      setCode('');
      setCompanyDisplayName('');
      setDomain('');
      setFeedback({ tone: 'success', text: 'Instance cliente dédiée enregistrée dans la flotte.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’enregistrement.'
      });
    }
  };

  const handleProbe = async (instanceId: string) => {
    setBusyId(instanceId);
    setFeedback(null);
    try {
      const res = await apiRequest<{ probe: { healthStatus: string; latencyMs: number; probeError: string | null } }>(
        `/api/v1/control-plane/instances/${instanceId}/probe`,
        { method: 'POST' }
      );
      setFeedback({
        tone: res.probe.healthStatus === 'healthy' ? 'success' : 'info',
        text: `Sonde terminée : statut=${res.probe.healthStatus} (${res.probe.latencyMs} ms)${res.probe.probeError ? ` — ${res.probe.probeError}` : ''}.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur sonde /health/ready.'
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRollout = async (instanceId: string) => {
    setBusyId(instanceId);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/control-plane/instances/${instanceId}/rollouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toTag: rolloutTargetTag.trim(),
          initialStatus: 'running',
          logSummary: 'Mise à jour déclenchée depuis le Control Plane éditeur.'
        })
      });
      setFeedback({ tone: 'success', text: `Déploiement vers ${rolloutTargetTag} ouvert.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de lancer le déploiement.'
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateRollout = async (jobId: string, status: 'succeeded' | 'rolled_back') => {
    setBusyId(jobId);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/control-plane/rollouts/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          logSummary: status === 'succeeded' ? 'Validation post-déploiement OK.' : 'Rollback appliqué.'
        })
      });
      setFeedback({
        tone: 'success',
        text: status === 'succeeded' ? 'Release promue avec succès.' : 'Déploiement annulé (rollback).'
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur mise à jour rollout.'
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M20_CONTROL_PLANE"
      requiredPermissions={['control_plane:manage:all']}
    >
      <PageHeader
        title="Control Plane — Flotte d’instances dédiées"
        subtitle="Supervision des déploiements clients isolés, licences, sondes /health/ready et mises à jour SemVer."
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
            title="Control Plane"
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Instances suivies"
            value={overview?.summary.totalInstances ?? 0}
            loading={loading}
            icon={<Server className="h-4 w-4" />}
          />
          <StatCard
            label="Instances saines"
            value={overview?.summary.byHealth.healthy ?? 0}
            loading={loading}
            badge={<StatusBadge tone="success" label="OK" />}
            icon={<Activity className="h-4 w-4" />}
          />
          <StatCard
            label="Mises à jour en attente"
            value={overview?.summary.pendingRolloutCount ?? 0}
            loading={loading}
            badge={<StatusBadge tone="info" label="Rollout" />}
            icon={<Rocket className="h-4 w-4" />}
          />
          <StatCard
            label="Licences expirant ≤ 30 j"
            value={overview?.summary.expiringSoonCount ?? 0}
            loading={loading}
            badge={
              <StatusBadge
                tone={(overview?.summary.expiringSoonCount ?? 0) > 0 ? 'warning' : 'neutral'}
                label={(overview?.summary.expiringSoonCount ?? 0) > 0 ? 'À renouveler' : 'RAS'}
              />
            }
          />
        </div>

        <SurfaceCard title="Enregistrer une nouvelle instance dédiée" subtitle="Métadonnées flotte uniquement — aucune donnée métier mutualisée">
          <form onSubmit={(e) => void handleRegister(e)} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6 items-end">
            <div className="space-y-1">
              <Label htmlFor="cp-code">Code</Label>
              <Input id="cp-code" placeholder="CLI-001" value={code} onChange={(e) => setCode(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-name">Entreprise</Label>
              <Input id="cp-name" placeholder="Distribution Alpha" value={companyDisplayName} onChange={(e) => setCompanyDisplayName(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-domain">Domaine HTTPS</Label>
              <Input id="cp-domain" placeholder="app.client-alpha.example" value={domain} onChange={(e) => setDomain(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-tier">Profil</Label>
              <select
                id="cp-tier"
                value={tier}
                onChange={(e) => setTier(e.target.value as 'standard' | 'ha')}
                className="flex h-9 w-full rounded-md border border-line-default bg-surface px-3 text-sm"
              >
                <option value="standard">Standard</option>
                <option value="ha">Haute Dispo (HA)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-rel">Release actuelle</Label>
              <Input id="cp-rel" value={currentReleaseTag} onChange={(e) => setCurrentReleaseTag(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-lic">Licence</Label>
              <select
                id="cp-lic"
                value={licenseStatus}
                onChange={(e) => setLicenseStatus(e.target.value as ManagedInstance['licenseStatus'])}
                className="flex h-9 w-full rounded-md border border-line-default bg-surface px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="trial">Essai</option>
                <option value="suspended">Suspendue</option>
              </select>
            </div>
            <div className="md:col-span-3 lg:col-span-6 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <Label htmlFor="cp-target-rollout" className="text-xs text-ink-secondary">
                  Tag cible rollout :
                </Label>
                <Input
                  id="cp-target-rollout"
                  value={rolloutTargetTag}
                  onChange={(e) => setRolloutTargetTag(e.target.value)}
                  className="w-32 h-8 text-xs"
                />
              </div>
              <Button type="submit">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Enregistrer l’instance
              </Button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard title={`Registre de flotte (${overview?.instances.length ?? 0})`} noPadding>
          <DataTable
            loading={loading}
            rows={overview?.instances ?? []}
            rowKey={(r) => r.id}
            emptyTitle="Aucune instance enregistrée"
            emptyDescription="Ajoutez une instance dédiée ci-dessus pour suivre sa santé et ses déploiements."
            columns={[
              {
                key: 'instance',
                header: 'Instance',
                render: (r) => (
                  <div>
                    <div className="font-semibold text-ink-primary">{r.companyDisplayName}</div>
                    <div className="text-xs text-ink-secondary font-mono">{r.code} · {r.domain}</div>
                  </div>
                )
              },
              {
                key: 'release',
                header: 'Version / Profil',
                render: (r) => (
                  <div className="text-xs">
                    <span className="font-mono font-semibold text-ink-primary">{r.currentReleaseTag}</span>
                    {r.targetReleaseTag ? (
                      <span className="ml-1 text-brand-primary">→ {r.targetReleaseTag}</span>
                    ) : null}
                    <div className="text-ink-muted uppercase">{r.tier}</div>
                  </div>
                )
              },
              {
                key: 'health',
                header: 'Santé',
                render: (r) => {
                  const h = healthTone(r.healthStatus);
                  return (
                    <div className="space-y-1">
                      <StatusBadge tone={h.tone} label={h.label} />
                      <div className="text-[11px] text-ink-muted">
                        {r.lastLatencyMs ? `${r.lastLatencyMs} ms` : 'Non sondée'}
                        {r.lastHeartbeatAt ? ` · ${formatDateTime(r.lastHeartbeatAt)}` : ''}
                      </div>
                    </div>
                  );
                }
              },
              {
                key: 'license',
                header: 'Licence',
                render: (r) => {
                  const l = licenseTone(r.licenseStatus);
                  return <StatusBadge tone={l.tone} label={l.label} />;
                }
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => {
                  const activeJob = r.rollouts.find((j) => j.status === 'planned' || j.status === 'running');
                  return (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === r.id}
                        onClick={() => void handleProbe(r.id)}
                      >
                        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                        Sonder
                      </Button>
                      {activeJob ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busyId === activeJob.id}
                            onClick={() => void handleUpdateRollout(activeJob.id, 'succeeded')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Valider {activeJob.toTag}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === activeJob.id}
                            onClick={() => void handleUpdateRollout(activeJob.id, 'rolled_back')}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Rollback
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === r.id}
                          onClick={() => void handleCreateRollout(r.id)}
                        >
                          <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                          Déployer {rolloutTargetTag}
                        </Button>
                      )}
                    </div>
                  );
                }
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
