'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Hash,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Users
} from 'lucide-react';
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
  Skeleton,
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
  formatDocumentTypeLabel,
  formatModuleTierLabel,
  sanitizeBrandName,
  sanitizeUserName
} from '@/lib/formatters';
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

interface RoleRow {
  id: string;
  code: string;
  label: string;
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
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [numbering, setNumbering] = useState<NumberingRuleRow[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  // Modal nouvel utilisateur
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState('sales_rep');
  const [creatingUser, setCreatingUser] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [p, m, u, n, r] = await Promise.all([
        apiRequest<CompanyProfile>('/api/v1/settings/profile'),
        apiRequest<ModuleRow[]>('/api/v1/settings/modules'),
        apiRequest<AdminUserRow[]>('/api/v1/admin/users'),
        apiRequest<NumberingRuleRow[]>('/api/v1/settings/numbering-rules'),
        apiRequest<RoleRow[]>('/api/v1/admin/roles').catch(() => [])
      ]);
      setProfile({ ...p, displayName: sanitizeBrandName(p.displayName) });
      setModules(m);
      setUsers(u);
      setNumbering(n);
      setRoles(r);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur de chargement des paramètres.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest]);

  useEffect(() => {
    if (actor) void loadAll();
  }, [actor, loadAll]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setFeedback(null);
    setSavingProfile(true);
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
    } finally {
      setSavingProfile(false);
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
        text: `Module « ${mod.label} » ${!mod.enabled ? 'activé' : 'désactivé'} (données historiques préservées).`
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Action refusée.'
      });
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreatingUser(true);
    try {
      await apiRequest('/api/v1/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: newUserName.trim(),
          email: newUserEmail.trim().toLowerCase(),
          password: newUserPassword,
          roleCodes: [newUserRole]
        })
      });
      setCreateUserOpen(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setFeedback({ tone: 'success', text: 'Compte utilisateur créé et activé.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de créer le compte.'
      });
    } finally {
      setCreatingUser(false);
    }
  };

  return (
    <BackofficeFrame requiredPermissions={['admin:view:all', 'admin:manage:all']}>
      <PageHeader
        title="Administration"
        subtitle="Identité de l’instance, règles régionales, modules actifs, collaborateurs et séquences de numérotation."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAll()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'success' ? 'Paramètres mis à jour' : 'Erreur'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <Tabs defaultValue="profile">
          <TabsList>
            <TabsTrigger value="profile">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              Identité & Règles
            </TabsTrigger>
            <TabsTrigger value="modules">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Modules ({modules.length})
            </TabsTrigger>
            <TabsTrigger value="users">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Utilisateurs ({users.length})
            </TabsTrigger>
            <TabsTrigger value="numbering">
              <Hash className="h-3.5 w-3.5" aria-hidden="true" />
              Numérotation
            </TabsTrigger>
          </TabsList>

          {/* 1. Profil entreprise */}
          <TabsContent value="profile">
            <SurfaceCard
              title="Identité et paramètres régionaux"
              subtitle="Personnalisez votre instance sans modifier le socle logiciel. Les couleurs sémantiques restent invariantes."
            >
              {loading || !profile ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : (
                <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-name">Nom affiché</Label>
                      <Input
                        id="adm-name"
                        required
                        value={profile.displayName}
                        onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-accent">Couleur d’accent (#RRGGBB)</Label>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-9 w-9 shrink-0 rounded-md border border-line-strong"
                          style={{ backgroundColor: profile.brandAccentColor }}
                          aria-hidden="true"
                        />
                        <Input
                          id="adm-accent"
                          value={profile.brandAccentColor}
                          onChange={(e) =>
                            setProfile({ ...profile, brandAccentColor: e.target.value })
                          }
                          className="font-mono"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-curr">Devise (ISO 4217)</Label>
                      <Input
                        id="adm-curr"
                        value={profile.currencyCode}
                        onChange={(e) =>
                          setProfile({ ...profile, currencyCode: e.target.value.toUpperCase() })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-sym">Symbole monétaire</Label>
                      <Input
                        id="adm-sym"
                        value={profile.currencySymbol}
                        onChange={(e) => setProfile({ ...profile, currencySymbol: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-dial">Indicatif téléphonique</Label>
                      <Input
                        id="adm-dial"
                        value={profile.phoneDialCode}
                        onChange={(e) => setProfile({ ...profile, phoneDialCode: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-tz">Fuseau horaire (IANA)</Label>
                      <Input
                        id="adm-tz"
                        value={profile.timezone}
                        onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}
                      />
                    </div>
                  </div>
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['admin:manage:all']}
                  >
                    <div className="flex justify-end">
                      <Button type="submit" loading={savingProfile}>
                        <Save className="h-4 w-4" aria-hidden="true" />
                        Enregistrer les paramètres
                      </Button>
                    </div>
                  </PermissionGate>
                </form>
              )}
            </SurfaceCard>
          </TabsContent>

          {/* 2. Modules */}
          <TabsContent value="modules">
            <SurfaceCard
              title="Modules disponibles"
              subtitle="La désactivation d’un module masque ses écrans sans supprimer les données historiques."
              noPadding
            >
              <DataTable
                loading={loading}
                rows={modules}
                rowKey={(m) => m.moduleCode}
                columns={[
                  {
                    key: 'label',
                    header: 'Module',
                    render: (m) => (
                      <div>
                        <span className="font-semibold text-ink-primary">{m.label}</span>
                        <span className="block font-mono text-xs text-ink-muted">
                          {m.moduleCode}
                        </span>
                      </div>
                    )
                  },
                  {
                    key: 'tier',
                    header: 'Périmètre',
                    render: (m) => (
                      <StatusBadge
                        tone={m.tier === 'v1_extended' ? 'info' : 'neutral'}
                        label={formatModuleTierLabel(m.tier)}
                      />
                    )
                  },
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
                    header: 'Activation',
                    align: 'right',
                    render: (m) => (
                      <PermissionGate
                        actorPermissions={actor?.permissions ?? []}
                        anyOf={['admin:manage:all']}
                      >
                        <div className="inline-flex items-center justify-end gap-2">
                          {m.isMandatory ? (
                            <span className="text-xs text-ink-muted">Obligatoire</span>
                          ) : null}
                          <Switch
                            checked={m.enabled}
                            disabled={m.isMandatory}
                            onCheckedChange={() => void handleToggleModule(m)}
                            aria-label={`${m.enabled ? 'Désactiver' : 'Activer'} ${m.label}`}
                          />
                        </div>
                      </PermissionGate>
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          {/* 3. Utilisateurs */}
          <TabsContent value="users">
            <SurfaceCard
              title="Collaborateurs de l’instance"
              subtitle="Les accès et menus s’adaptent automatiquement aux rôles attribués."
              action={
                <PermissionGate
                  actorPermissions={actor?.permissions ?? []}
                  anyOf={['admin:manage:all']}
                >
                  <Button size="sm" onClick={() => setCreateUserOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Nouvel utilisateur
                  </Button>
                </PermissionGate>
              }
              noPadding
            >
              <DataTable
                loading={loading}
                rows={users}
                rowKey={(u) => u.id}
                columns={[
                  {
                    key: 'name',
                    header: 'Nom',
                    render: (u) => (
                      <span className="font-semibold text-ink-primary">
                        {sanitizeUserName(
                          u.fullName,
                          u.roles.map((r) => r.code)
                        )}
                      </span>
                    )
                  },
                  {
                    key: 'email',
                    header: 'Adresse e-mail',
                    render: (u) => <span className="text-ink-secondary">{u.email}</span>
                  },
                  {
                    key: 'roles',
                    header: 'Rôles',
                    render: (u) => (
                      <div className="flex flex-wrap gap-1.5">
                        {u.roles.map((r) => (
                          <StatusBadge key={r.code} tone="info" label={r.label} />
                        ))}
                      </div>
                    )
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
          </TabsContent>

          {/* 4. Numérotation */}
          <TabsContent value="numbering">
            <SurfaceCard
              title="Séquences de numérotation"
              subtitle="Numérotation séquentielle générée côté serveur sans doublon."
              noPadding
            >
              <DataTable
                loading={loading}
                rows={numbering}
                rowKey={(n) => n.documentType}
                columns={[
                  {
                    key: 'doc',
                    header: 'Type de document',
                    render: (n) => (
                      <span className="font-semibold text-ink-primary">
                        {formatDocumentTypeLabel(n.documentType)}
                      </span>
                    )
                  },
                  {
                    key: 'prefix',
                    header: 'Préfixe',
                    render: (n) => (
                      <span className="rounded bg-surface-muted px-2 py-0.5 font-mono text-xs">
                        {n.prefix}
                      </span>
                    )
                  },
                  { key: 'period', header: 'Format période', render: (n) => n.periodFormat },
                  {
                    key: 'next',
                    header: 'Prochain numéro',
                    align: 'right',
                    numeric: true,
                    render: (n) => (
                      <span className="font-mono font-medium">
                        {String(n.nextNumber).padStart(n.padLength, '0')}
                      </span>
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>
        </Tabs>
      </div>

      {/* Modal création utilisateur */}
      <Dialog open={createUserOpen} onOpenChange={setCreateUserOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvel utilisateur</DialogTitle>
            <DialogDescription>
              Créez un compte nominatif et attribuez son rôle initial.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateUser(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="usr-name">Nom complet *</Label>
              <Input
                id="usr-name"
                required
                placeholder="Ex. Paul Mbarga"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-email">Adresse e-mail *</Label>
              <Input
                id="usr-email"
                type="email"
                required
                placeholder="paul@entreprise.com"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-pass">Mot de passe initial (min. 12 caractères) *</Label>
              <Input
                id="usr-pass"
                type="password"
                minLength={12}
                required
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-role">Rôle *</Label>
              <Select value={newUserRole} onValueChange={setNewUserRole}>
                <SelectTrigger id="usr-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.length > 0 ? (
                    roles.map((r) => (
                      <SelectItem key={r.code} value={r.code}>
                        {r.label}
                      </SelectItem>
                    ))
                  ) : (
                    <>
                      <SelectItem value="sales_rep">Commercial</SelectItem>
                      <SelectItem value="sales_manager">Responsable commercial</SelectItem>
                      <SelectItem value="stock_manager">Gestionnaire de stock</SelectItem>
                      <SelectItem value="logistics_manager">Responsable logistique</SelectItem>
                      <SelectItem value="courier">Livreur</SelectItem>
                      <SelectItem value="accountant">Comptable</SelectItem>
                      <SelectItem value="director">Dirigeant</SelectItem>
                      <SelectItem value="admin">Administrateur</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateUserOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={creatingUser}>
                Créer l’utilisateur
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
