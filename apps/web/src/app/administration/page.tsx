'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  DataTable,
  InlineAlert,
  PageHeader,
  PermissionGate,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface CompanyProfile {
  displayName: string;
  brandAccentColor: string;
  currencyCode: string;
  currencyExponent: number;
  currencySymbol: string;
  phoneDialCode: string;
  timezone: string;
}

interface ModuleRow {
  moduleCode: string;
  label: string;
  tier: string;
  enabled: boolean;
  isMandatory: boolean;
}

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  status: 'active' | 'disabled';
  roles: Array<{ code: string; label: string }>;
}

interface NumberingRuleRow {
  documentType: string;
  prefix: string;
  periodFormat: string;
  nextNumber: number;
  padLength: number;
}

export default function AdministrationPage() {
  const { actor, apiRequest, refreshSession } = useSession();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [numbering, setNumbering] = useState<NumberingRuleRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const loadAll = useCallback(async () => {
    try {
      const [p, m, u, n] = await Promise.all([
        apiRequest<CompanyProfile>('/api/v1/settings/profile'),
        apiRequest<ModuleRow[]>('/api/v1/settings/modules'),
        apiRequest<AdminUserRow[]>('/api/v1/admin/users'),
        apiRequest<NumberingRuleRow[]>('/api/v1/settings/numbering-rules')
      ]);
      setProfile(p);
      setModules(m);
      setUsers(u);
      setNumbering(n);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur de chargement administration.'
      });
    }
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadAll();
  }, [actor, loadAll]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setFeedback(null);
    try {
      await apiRequest('/api/v1/settings/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile)
      });
      setFeedback({ tone: 'success', text: 'Profil entreprise enregistré et audité.' });
      await refreshSession();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de mise à jour du profil.'
      });
    }
  };

  const handleToggleModule = async (mod: ModuleRow) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/settings/modules/${mod.moduleCode}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !mod.enabled, reason: 'Changement depuis back-office' })
      });
      await loadAll();
      await refreshSession();
      setFeedback({
        tone: 'success',
        text: `Module ${mod.moduleCode} ${!mod.enabled ? 'activé' : 'désactivé'} (données historiques préservées).`
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Action refusée.'
      });
    }
  };

  return (
    <BackofficeFrame requiredPermissions={['admin:view:all', 'admin:manage:all']}>
      <PageHeader
        title="Administration de l’instance"
        subtitle="Identité, règles régionales, modules activés, utilisateurs et numérotation"
      />

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {feedback && (
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Succès' : 'Erreur'}>
            {feedback.text}
          </InlineAlert>
        )}

        {profile && (
          <SurfaceCard
            title="Identité et règles régionales"
            subtitle="Paramètres propres à votre instance, sans modification du code"
          >
            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}
            >
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Nom affiché
                <input
                  value={profile.displayName}
                  onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                  style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border-strong)', borderRadius: '6px' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Accent de marque (#RRGGBB)
                <input
                  value={profile.brandAccentColor}
                  onChange={(e) => setProfile({ ...profile, brandAccentColor: e.target.value })}
                  style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border-strong)', borderRadius: '6px' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Devise (ISO 4217)
                <input
                  value={profile.currencyCode}
                  onChange={(e) => setProfile({ ...profile, currencyCode: e.target.value.toUpperCase() })}
                  style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border-strong)', borderRadius: '6px' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Symbole devise
                <input
                  value={profile.currencySymbol}
                  onChange={(e) => setProfile({ ...profile, currencySymbol: e.target.value })}
                  style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border-strong)', borderRadius: '6px' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Indicatif téléphonique
                <input
                  value={profile.phoneDialCode}
                  onChange={(e) => setProfile({ ...profile, phoneDialCode: e.target.value })}
                  style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border-strong)', borderRadius: '6px' }}
                />
              </label>
              <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                Fuseau horaire (IANA)
                <input
                  value={profile.timezone}
                  onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}
                  style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border-strong)', borderRadius: '6px' }}
                />
              </label>
              <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['admin:manage:all']}>
                <div style={{ display: 'flex', alignItems: 'end' }}>
                  <button
                    type="submit"
                    style={{
                      padding: '0.5rem 1rem',
                      border: 'none',
                      borderRadius: '6px',
                      backgroundColor: 'var(--tchoply-brand-accent)',
                      color: 'var(--tchoply-ink-inverse)',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Enregistrer le profil
                  </button>
                </div>
              </PermissionGate>
            </form>
          </SurfaceCard>
        )}

        <SurfaceCard title="Activation des modules" subtitle="Les modules obligatoires de sécurité (M01, M02, M15) restent protégés">
          <DataTable
            rows={modules}
            rowKey={(m) => m.moduleCode}
            columns={[
              { key: 'code', header: 'Code', render: (m) => <code>{m.moduleCode}</code> },
              { key: 'label', header: 'Module', render: (m) => m.label },
              { key: 'tier', header: 'Niveau', render: (m) => m.tier },
              {
                key: 'status',
                header: 'État',
                render: (m) => (
                  <StatusBadge
                    tone={m.enabled ? 'success' : 'neutral'}
                    label={m.enabled ? 'Activé' : 'Désactivé'}
                  />
                )
              },
              {
                key: 'action',
                header: 'Action',
                render: (m) => (
                  <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['admin:manage:all']}>
                    <button
                      type="button"
                      disabled={m.isMandatory}
                      onClick={() => void handleToggleModule(m)}
                      style={{
                        padding: '0.3rem 0.65rem',
                        borderRadius: '6px',
                        border: '1px solid var(--tchoply-border-strong)',
                        backgroundColor: 'var(--tchoply-surface-card)',
                        cursor: m.isMandatory ? 'not-allowed' : 'pointer',
                        opacity: m.isMandatory ? 0.5 : 1
                      }}
                    >
                      {m.isMandatory ? 'Obligatoire' : m.enabled ? 'Désactiver' : 'Activer'}
                    </button>
                  </PermissionGate>
                )
              }
            ]}
          />
        </SurfaceCard>

        <SurfaceCard title="Utilisateurs de l’instance">
          <DataTable
            rows={users}
            rowKey={(u) => u.id}
            columns={[
              { key: 'name', header: 'Nom', render: (u) => u.fullName },
              { key: 'email', header: 'E-mail', render: (u) => u.email },
              {
                key: 'roles',
                header: 'Rôles',
                render: (u) => u.roles.map((r) => r.label).join(', ')
              },
              {
                key: 'status',
                header: 'Statut',
                render: (u) => (
                  <StatusBadge
                    tone={u.status === 'active' ? 'success' : 'danger'}
                    label={u.status === 'active' ? 'Actif' : 'Désactivé'}
                  />
                )
              }
            ]}
          />
        </SurfaceCard>

        <SurfaceCard title="Séquences de numérotation atomiques">
          <DataTable
            rows={numbering}
            rowKey={(n) => n.documentType}
            columns={[
              { key: 'doc', header: 'Document', render: (n) => <code>{n.documentType}</code> },
              { key: 'prefix', header: 'Préfixe', render: (n) => n.prefix },
              { key: 'period', header: 'Période', render: (n) => n.periodFormat },
              { key: 'next', header: 'Prochain numéro', align: 'right', render: (n) => n.nextNumber }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
