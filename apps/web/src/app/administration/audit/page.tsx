'use client';

import { useCallback, useEffect, useState } from 'react';
import { DataTable, FilterBar, PageHeader, StatusBadge, SurfaceCard } from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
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

export default function AuditPage() {
  const { actor, apiRequest } = useSession();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');

  const loadAudit = useCallback(async () => {
    const query = new URLSearchParams();
    if (entityType.trim()) query.set('entityType', entityType.trim());
    if (action.trim()) query.set('action', action.trim());
    const data = await apiRequest<AuditRow[]>(`/api/v1/admin/audit?${query.toString()}`);
    setRows(data);
  }, [apiRequest, entityType, action]);

  useEffect(() => {
    if (actor) void loadAudit();
  }, [actor, loadAudit]);

  return (
    <BackofficeFrame requiredPermissions={['audit:view:all', 'audit:view:finance']}>
      <PageHeader
        title="Journal d’audit"
        subtitle="Trace append-only des opérations sensibles (sans secrets)"
      />

      <FilterBar>
        <input
          placeholder="Filtrer par entité (ex. user, product_price)…"
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
        />
        <input
          placeholder="Filtrer par action…"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--tchoply-border-strong)' }}
        />
        <button
          type="button"
          onClick={() => void loadAudit()}
          style={{
            padding: '0.45rem 0.9rem',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: 'var(--tchoply-brand-accent)',
            color: 'var(--tchoply-ink-inverse)',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Actualiser
        </button>
      </FilterBar>

      <SurfaceCard>
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          emptyTitle="Aucun événement d’audit correspondant"
          columns={[
            { key: 'date', header: 'Date UTC', render: (r) => new Date(r.createdAt).toLocaleString() },
            { key: 'action', header: 'Action', render: (r) => <StatusBadge tone="info" label={r.action} /> },
            { key: 'entity', header: 'Objet', render: (r) => `${r.entityType} (${r.entityId.slice(0, 8)})` },
            { key: 'actor', header: 'Acteur', render: (r) => r.actorType },
            { key: 'reason', header: 'Motif', render: (r) => r.reason ?? '—' }
          ]}
        />
      </SurfaceCard>
    </BackofficeFrame>
  );
}
