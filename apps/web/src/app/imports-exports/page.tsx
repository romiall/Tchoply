'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  DataTable,
  InlineAlert,
  PageHeader,
  PermissionGate,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

interface ImportBatchRow {
  id: string;
  targetType: 'contacts' | 'catalog' | 'initial_stock';
  fileName: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  importedRows: number;
  skippedRows: number;
  rejectedRows: number;
  createdAt: string;
  rows?: Array<{
    id: string;
    rowNumber: number;
    status: string;
    errorMessage: string | null;
  }>;
}

interface ExportJobRow {
  id: string;
  exportType: string;
  format: string;
  status: string;
  recordCounts: Record<string, number> | null;
  createdAt: string;
}

function batchTone(status: string): StatusTone {
  if (status === 'completed') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'completed_with_rejections' || status === 'previewed') return 'warning';
  return 'info';
}

export default function ImportsExportsPage() {
  const { actor, apiRequest } = useSession();
  const [batches, setBatches] = useState<ImportBatchRow[]>([]);
  const [exportsList, setExportsList] = useState<ExportJobRow[]>([]);
  const [previewBatch, setPreviewBatch] = useState<ImportBatchRow | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [targetType, setTargetType] = useState<'contacts' | 'catalog' | 'initial_stock'>('contacts');
  const [fileName, setFileName] = useState('import.csv');
  const [csvContent, setCsvContent] = useState('fullName,phone\nClient Exemple,+000600000010');

  const loadData = useCallback(async () => {
    const perms = new Set(actor?.permissions ?? []);
    const [b, e] = await Promise.all([
      perms.has('imports:execute:all') || perms.has('admin:view:all')
        ? apiRequest<ImportBatchRow[]>('/api/v1/imports').catch(() => [])
        : Promise.resolve([]),
      perms.has('reports:export:all') || perms.has('admin:view:all')
        ? apiRequest<ExportJobRow[]>('/api/v1/exports').catch(() => [])
        : Promise.resolve([])
    ]);
    setBatches(b);
    setExportsList(e);
  }, [actor, apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleStageImport = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const staged = await apiRequest<ImportBatchRow>('/api/v1/imports/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, fileName, csvContent })
      });
      setPreviewBatch(staged);
      setFeedback({
        tone: 'success',
        text: `Prévisualisation prête : ${staged.validRows} ligne(s) valide(s), ${staged.invalidRows} invalide(s). Aucune donnée encore écrite.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec du staging CSV.'
      });
    }
  };

  const handleExecuteBatch = async (batchId: string) => {
    setFeedback(null);
    try {
      const done = await apiRequest<ImportBatchRow>(`/api/v1/imports/${batchId}/execute`, {
        method: 'POST'
      });
      setPreviewBatch(done);
      setFeedback({
        tone: 'success',
        text: `Import exécuté : ${done.importedRows} intégrée(s), ${done.skippedRows} ignorée(s), ${done.rejectedRows} rejetée(s).`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’exécution de l’import.'
      });
    }
  };

  const handleCreateExport = async () => {
    setFeedback(null);
    try {
      await apiRequest('/api/v1/exports/portability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'json' })
      });
      setFeedback({
        tone: 'success',
        text: 'Archive de portabilité générée et stockée en espace privé S3.'
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de génération de l’export.'
      });
    }
  };

  const handleDownloadExport = async (jobId: string) => {
    setFeedback(null);
    try {
      const signed = await apiRequest<{ url: string }>(`/api/v1/exports/${jobId}/download`);
      if (typeof window !== 'undefined') {
        window.open(signed.url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Téléchargement refusé.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M14"
      requiredPermissions={['imports:execute:all', 'reports:export:all']}
    >
      <PageHeader
        title="Imports génériques & Portabilité"
        subtitle="Import CSV guidé par staging (sans dépendance à un outil externe) et export structuré intégral de votre instance"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['imports:execute:all']}>
          <SurfaceCard
            title="Assistant d’import générique CSV (Staging → Prévisualisation → Intégration)"
            subtitle="Colonnes attendues : contacts (fullName, phone) · catalog (sku, name, salePriceMinor) · initial_stock (sku, quantity, locationCode)"
          >
            <form onSubmit={(e) => void handleStageImport(e)} style={{ display: 'grid', gap: '0.6rem' }}>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <select
                  value={targetType}
                  onChange={(e) =>
                    setTargetType(e.target.value as 'contacts' | 'catalog' | 'initial_stock')
                  }
                  style={{ padding: '0.45rem' }}
                >
                  <option value="contacts">Contacts CRM</option>
                  <option value="catalog">Catalogue produits & tarifs</option>
                  <option value="initial_stock">Stock initial (mouvements initial_entry)</option>
                </select>
                <input
                  required
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  style={{ padding: '0.45rem' }}
                />
              </div>
              <textarea
                rows={5}
                required
                value={csvContent}
                onChange={(e) => setCsvContent(e.target.value)}
                style={{ padding: '0.5rem', fontFamily: 'monospace', fontSize: '0.85rem' }}
              />
              <button
                type="submit"
                style={{
                  justifySelf: 'start',
                  padding: '0.5rem 0.9rem',
                  border: 'none',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Analyser & Prévisualiser (sans écriture)
              </button>
            </form>

            {previewBatch && (
              <div style={{ marginTop: '1rem', display: 'grid', gap: '0.6rem' }}>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>Lot {previewBatch.fileName}</strong>
                  <StatusBadge label={previewBatch.status} tone={batchTone(previewBatch.status)} />
                  <span>
                    Valides : {previewBatch.validRows} · Invalides : {previewBatch.invalidRows}
                  </span>
                  {previewBatch.status === 'previewed' && previewBatch.validRows > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleExecuteBatch(previewBatch.id)}
                      style={{ padding: '0.4rem 0.8rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Exécuter l’intégration des lignes valides
                    </button>
                  )}
                </div>
                {previewBatch.rows && previewBatch.rows.length > 0 && (
                  <DataTable
                    columns={[
                      { key: 'num', header: 'Ligne', render: (r) => String(r.rowNumber) },
                      {
                        key: 'st',
                        header: 'État',
                        render: (r) => <StatusBadge label={r.status} tone={batchTone(r.status)} />
                      },
                      { key: 'err', header: 'Diagnostic', render: (r) => r.errorMessage ?? 'OK' }
                    ]}
                    rows={previewBatch.rows}
                    rowKey={(r) => r.id}
                    emptyTitle="Aucune ligne."
                  />
                )}
              </div>
            )}
          </SurfaceCard>
        </PermissionGate>

        <SurfaceCard title="Historique des lots d’import">
          <DataTable
            columns={[
              { key: 'file', header: 'Fichier', render: (r) => r.fileName },
              { key: 'type', header: 'Cible', render: (r) => r.targetType },
              {
                key: 'st',
                header: 'Statut',
                render: (r) => <StatusBadge label={r.status} tone={batchTone(r.status)} />
              },
              {
                key: 'counts',
                header: 'Intégrées / Ignorées / Rejetées',
                render: (r) => `${r.importedRows} / ${r.skippedRows} / ${r.rejectedRows}`
              }
            ]}
            rows={batches}
            rowKey={(r) => r.id}
            emptyTitle="Aucun lot d’import."
          />
        </SurfaceCard>

        <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['reports:export:all']}>
          <SurfaceCard
            title="Export structuré de portabilité client"
            subtitle="Archive JSON ouverte contenant vos données métier (zéro secret ou mot de passe), soumise à double contrôle RBAC."
          >
            <div style={{ marginBottom: '0.75rem' }}>
              <button
                type="button"
                onClick={() => void handleCreateExport()}
                style={{
                  padding: '0.5rem 0.9rem',
                  border: 'none',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Générer une archive de portabilité
              </button>
            </div>
            <DataTable
              columns={[
                { key: 'type', header: 'Type', render: (r) => r.exportType },
                { key: 'fmt', header: 'Format', render: (r) => r.format.toUpperCase() },
                {
                  key: 'st',
                  header: 'Statut',
                  render: (r) => <StatusBadge label={r.status} tone={batchTone(r.status)} />
                },
                {
                  key: 'dt',
                  header: 'Créé le',
                  render: (r) => new Date(r.createdAt).toLocaleString('fr-FR')
                },
                {
                  key: 'dl',
                  header: 'Téléchargement',
                  render: (r) => (
                    <button type="button" onClick={() => void handleDownloadExport(r.id)}>
                      Lien temporaire signé
                    </button>
                  )
                }
              ]}
              rows={exportsList}
              rowKey={(r) => r.id}
              emptyTitle="Aucun export généré."
            />
          </SurfaceCard>
        </PermissionGate>
      </div>
    </BackofficeFrame>
  );
}
