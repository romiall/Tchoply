'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import {
  Button,
  DataTable,
  FilterBar,
  Input,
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
import {
  formatActorTypeLabel,
  formatDateTime,
  formatEntityTypeLabel,
  sanitizeUserName
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface AuditRow {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  correlationId: string;
  createdAt: string;
}

interface UserLookup {
  id: string;
  fullName: string;
  roles: Array<{ code: string }>;
}

const ENTITY_FILTER_OPTIONS = [
  { value: 'all', label: 'Tous les objets' },
  { value: 'sales_order', label: 'Commandes' },
  { value: 'contact', label: 'Contacts' },
  { value: 'product', label: 'Produits' },
  { value: 'stock_movement', label: 'Stocks' },
  { value: 'delivery_mission', label: 'Livraisons' },
  { value: 'payment', label: 'Encaissements' },
  { value: 'cash_remittance', label: 'Remises de caisse' },
  { value: 'user', label: 'Utilisateurs' },
  { value: 'company_profile', label: 'Profil entreprise' },
  { value: 'module_activation', label: 'Modules' }
];

export default function AuditPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [usersById, setUsersById] = useState<Record<string, string>>({});
  const [entityType, setEntityType] = useState('all');
  const [action, setAction] = useState('');

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (entityType && entityType !== 'all') query.set('entityType', entityType);
      if (action.trim()) query.set('action', action.trim());
      const canListUsers =
        (actor?.permissions.includes('admin:view:all') ?? false) ||
        (actor?.permissions.includes('admin:manage:all') ?? false);

      const [data, users] = await Promise.all([
        apiRequest<AuditRow[]>(`/api/v1/admin/audit?${query.toString()}`),
        canListUsers
          ? apiRequest<UserLookup[]>('/api/v1/admin/users').catch(() => [])
          : Promise.resolve([])
      ]);
      setRows(data);

      const map: Record<string, string> = {};
      for (const u of users) {
        map[u.id] = sanitizeUserName(
          u.fullName,
          u.roles.map((r) => r.code)
        );
      }
      setUsersById(map);
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest, entityType, action]);

  useEffect(() => {
    if (actor) void loadAudit();
  }, [actor, loadAudit]);

  return (
    <BackofficeFrame requiredPermissions={['audit:view:all', 'audit:view:finance']}>
      <PageHeader
        title="Journal d’audit"
        subtitle="Historique horodaté et inaltérable des opérations sensibles, sans exposition de secrets."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAudit()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      <div className="space-y-5">
        <FilterBar>
          <div className="w-full sm:w-52">
            <Select value={entityType} onValueChange={setEntityType}>
              <SelectTrigger aria-label="Filtrer par type d’objet">
                <SelectValue placeholder="Tous les objets" />
              </SelectTrigger>
              <SelectContent>
                {ENTITY_FILTER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="relative flex-1 min-w-[14rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              placeholder="Filtrer par code d’action…"
              aria-label="Filtrer par action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadAudit();
              }}
              className="pl-9"
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadAudit()}>
            Filtrer
          </Button>
        </FilterBar>

        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={rows}
            rowKey={(r) => r.id}
            emptyTitle="Aucun événement d’audit correspondant"
            emptyDescription="Ajustez les filtres ou actualisez pour consulter les actions récentes."
            columns={[
              {
                key: 'date',
                header: 'Date',
                render: (r) => (
                  <span className="text-xs text-ink-secondary whitespace-nowrap">
                    {formatDateTime(r.createdAt)}
                  </span>
                )
              },
              {
                key: 'action',
                header: 'Opération',
                render: (r) => <StatusBadge tone="info" label={r.action} />
              },
              {
                key: 'entity',
                header: 'Objet concerné',
                render: (r) => (
                  <span className="font-medium text-ink-primary">
                    {formatEntityTypeLabel(r.entityType)}
                  </span>
                )
              },
              {
                key: 'actor',
                header: 'Acteur',
                render: (r) => (
                  <span className="text-ink-primary">
                    {r.actorId && usersById[r.actorId]
                      ? usersById[r.actorId]
                      : formatActorTypeLabel(r.actorType)}
                  </span>
                )
              },
              {
                key: 'reason',
                header: 'Motif',
                render: (r) => (
                  <span className="text-xs text-ink-secondary">{r.reason ?? '—'}</span>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
