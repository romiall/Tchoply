'use client';

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  FileUp,
  PackageOpen,
  Play,
  RefreshCw,
  Upload
} from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  ConfirmDialog,
  DataTable,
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
  SurfaceCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatDateTime,
  formatExportTypeLabel,
  formatImportTargetLabel,
  getImportExportStatusMeta
} from '@/lib/formatters';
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

const SAMPLE_BY_TARGET: Record<'contacts' | 'catalog' | 'initial_stock', string> = {
  contacts: 'fullName,phone\nAminata Diallo,+000600000010',
  catalog: 'sku,name,salePriceMinor\nPRD-100,Kit Solaire 200W,125000',
  initial_stock: 'sku,quantity,locationCode\nPRD-100,15,MAIN'
};

export default function ImportsExportsPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [batches, setBatches] = useState<ImportBatchRow[]>([]);
  const [exportsList, setExportsList] = useState<ExportJobRow[]>([]);
  const [previewBatch, setPreviewBatch] = useState<ImportBatchRow | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const [targetType, setTargetType] = useState<'contacts' | 'catalog' | 'initial_stock'>('contacts');
  const [fileName, setFileName] = useState('import-contacts.csv');
  const [csvContent, setCsvContent] = useState(SAMPLE_BY_TARGET.contacts);
  const [stagingBusy, setStagingBusy] = useState(false);
  const [execBusy, setExecBusy] = useState(false);
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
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
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleTargetChange = (next: 'contacts' | 'catalog' | 'initial_stock') => {
    setTargetType(next);
    setFileName(`import-${next}.csv`);
    setCsvContent(SAMPLE_BY_TARGET[next]);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvContent(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleStageImport = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setStagingBusy(true);
    try {
      const staged = await apiRequest<ImportBatchRow>('/api/v1/imports/stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, fileName, csvContent })
      });
      setPreviewBatch(staged);
      setFeedback({
        tone: 'success',
        text: `Prévisualisation prête : ${staged.validRows} ligne(s) valide(s), ${staged.invalidRows} invalide(s). Aucune donnée n’a encore été écrite.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de l’analyse CSV.'
      });
    } finally {
      setStagingBusy(false);
    }
  };

  const handleExecuteBatch = async (batchId: string) => {
    setFeedback(null);
    setExecBusy(true);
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
    } finally {
      setExecBusy(false);
    }
  };

  const handleCreateExport = async () => {
    setExportConfirmOpen(false);
    setFeedback(null);
    try {
      await apiRequest('/api/v1/exports/portability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'json' })
      });
      setFeedback({
        tone: 'success',
        text: 'Archive de portabilité générée et disponible au téléchargement sécurisé.'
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
        title="Imports & Exports"
        subtitle="Import guidé CSV avec contrôle préalable ligne par ligne et export complet de portabilité."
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
            title={feedback.tone === 'danger' ? 'Erreur' : 'Opération enregistrée'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <Tabs defaultValue="imports">
          <TabsList>
            <TabsTrigger value="imports">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import CSV ({batches.length})
            </TabsTrigger>
            <TabsTrigger value="exports">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exports & Portabilité ({exportsList.length})
            </TabsTrigger>
          </TabsList>

          {/* Onglet Imports */}
          <TabsContent value="imports" className="space-y-5">
            <PermissionGate
              actorPermissions={actor?.permissions ?? []}
              anyOf={['imports:execute:all']}
            >
              <SurfaceCard
                title="Assistant d’import CSV"
                subtitle="1. Sélectionnez la cible et chargez votre fichier · 2. Vérifiez la prévisualisation · 3. Lancez l’intégration."
              >
                <form onSubmit={(e) => void handleStageImport(e)} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="import-target">Type de données *</Label>
                      <Select
                        value={targetType}
                        onValueChange={(v) =>
                          handleTargetChange(v as 'contacts' | 'catalog' | 'initial_stock')
                        }
                      >
                        <SelectTrigger id="import-target">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="contacts">Contacts CRM</SelectItem>
                          <SelectItem value="catalog">Catalogue produits</SelectItem>
                          <SelectItem value="initial_stock">Stock initial</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="import-filename">Nom du fichier *</Label>
                      <Input
                        id="import-filename"
                        required
                        value={fileName}
                        onChange={(e) => setFileName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="import-file">Charger un fichier CSV</Label>
                      <label
                        htmlFor="import-file"
                        className="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-surface-subtle px-3 text-xs font-medium text-ink-secondary hover:border-brand hover:text-brand transition-colors"
                      >
                        <FileUp className="h-4 w-4" aria-hidden="true" />
                        Choisir un fichier .csv
                        <input
                          id="import-file"
                          type="file"
                          accept=".csv,text/csv"
                          onChange={handleFileUpload}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="import-csv">Contenu CSV</Label>
                    <Textarea
                      id="import-csv"
                      rows={5}
                      required
                      value={csvContent}
                      onChange={(e) => setCsvContent(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>

                  <Button type="submit" loading={stagingBusy}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Analyser et prévisualiser
                  </Button>
                </form>

                {previewBatch ? (
                  <div className="mt-6 space-y-3 border-t border-line-subtle pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-ink-primary">{previewBatch.fileName}</strong>
                        <StatusBadge
                          tone={getImportExportStatusMeta(previewBatch.status).tone}
                          label={getImportExportStatusMeta(previewBatch.status).label}
                        />
                        <span className="text-xs text-ink-secondary">
                          {previewBatch.validRows} valide(s) · {previewBatch.invalidRows} invalide(s)
                        </span>
                      </div>
                      {previewBatch.status === 'previewed' && previewBatch.validRows > 0 ? (
                        <Button
                          size="sm"
                          loading={execBusy}
                          onClick={() => void handleExecuteBatch(previewBatch.id)}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Intégrer les lignes valides
                        </Button>
                      ) : null}
                    </div>

                    {previewBatch.rows && previewBatch.rows.length > 0 ? (
                      <div className="rounded-lg border border-line-subtle overflow-hidden">
                        <DataTable
                          rows={previewBatch.rows}
                          rowKey={(r) => r.id}
                          emptyTitle="Aucune ligne analysée"
                          columns={[
                            {
                              key: 'num',
                              header: 'Ligne',
                              numeric: true,
                              render: (r) => `#${r.rowNumber}`
                            },
                            {
                              key: 'st',
                              header: 'État',
                              render: (r) => {
                                const meta = getImportExportStatusMeta(r.status);
                                return <StatusBadge tone={meta.tone} label={meta.label} />;
                              }
                            },
                            {
                              key: 'err',
                              header: 'Diagnostic',
                              render: (r) => r.errorMessage ?? 'Prête à l’intégration'
                            }
                          ]}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </SurfaceCard>
            </PermissionGate>

            <SurfaceCard title="Historique des imports" noPadding>
              <DataTable
                loading={loading}
                rows={batches}
                rowKey={(r) => r.id}
                emptyTitle="Aucun lot d’import"
                columns={[
                  {
                    key: 'file',
                    header: 'Fichier',
                    render: (r) => <span className="font-medium text-ink-primary">{r.fileName}</span>
                  },
                  {
                    key: 'type',
                    header: 'Données',
                    render: (r) => formatImportTargetLabel(r.targetType)
                  },
                  {
                    key: 'st',
                    header: 'Statut',
                    render: (r) => {
                      const meta = getImportExportStatusMeta(r.status);
                      return <StatusBadge tone={meta.tone} label={meta.label} />;
                    }
                  },
                  {
                    key: 'counts',
                    header: 'Intégrées / Ignorées / Rejetées',
                    align: 'right',
                    numeric: true,
                    render: (r) => `${r.importedRows} / ${r.skippedRows} / ${r.rejectedRows}`
                  },
                  {
                    key: 'date',
                    header: 'Date',
                    render: (r) => (
                      <span className="text-xs text-ink-secondary">{formatDateTime(r.createdAt)}</span>
                    )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          {/* Onglet Exports */}
          <TabsContent value="exports">
            <PermissionGate
              actorPermissions={actor?.permissions ?? []}
              anyOf={['reports:export:all']}
              fallback={
                <InlineAlert tone="warning" title="Accès limité">
                  Votre rôle ne dispose pas des droits d’export de données.
                </InlineAlert>
              }
            >
              <SurfaceCard
                title="Exports & Portabilité"
                subtitle="Générez une archive structurée de vos données métier (sans secrets ni mots de passe) accessible via lien temporaire signé."
                action={
                  <Button size="sm" onClick={() => setExportConfirmOpen(true)}>
                    <PackageOpen className="h-4 w-4" aria-hidden="true" />
                    Nouvelle archive de portabilité
                  </Button>
                }
                noPadding
              >
                <DataTable
                  loading={loading}
                  rows={exportsList}
                  rowKey={(r) => r.id}
                  emptyTitle="Aucun export généré"
                  emptyDescription="Lancez une archive de portabilité ou un export analytique depuis le tableau de bord."
                  columns={[
                    {
                      key: 'type',
                      header: 'Type d’export',
                      render: (r) => (
                        <span className="font-medium text-ink-primary">
                          {formatExportTypeLabel(r.exportType)}
                        </span>
                      )
                    },
                    {
                      key: 'fmt',
                      header: 'Format',
                      render: (r) => (
                        <span className="rounded bg-surface-muted px-2 py-0.5 font-mono text-xs font-medium">
                          {r.format.toUpperCase()}
                        </span>
                      )
                    },
                    {
                      key: 'st',
                      header: 'Statut',
                      render: (r) => {
                        const meta = getImportExportStatusMeta(r.status);
                        return <StatusBadge tone={meta.tone} label={meta.label} />;
                      }
                    },
                    {
                      key: 'dt',
                      header: 'Créé le',
                      render: (r) => (
                        <span className="text-xs text-ink-secondary">{formatDateTime(r.createdAt)}</span>
                      )
                    },
                    {
                      key: 'dl',
                      header: 'Téléchargement',
                      align: 'right',
                      render: (r) => (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDownloadExport(r.id)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Télécharger
                        </Button>
                      )
                    }
                  ]}
                />
              </SurfaceCard>
            </PermissionGate>
          </TabsContent>
        </Tabs>
      </div>

      <ConfirmDialog
        open={exportConfirmOpen}
        title="Générer une archive de portabilité ?"
        description="Une archive complète de vos données métier (contacts, catalogue, commandes, stocks, livraisons et finances, sans secrets) sera créée et enregistrée dans le journal d’audit."
        confirmLabel="Générer l’archive"
        onConfirm={() => void handleCreateExport()}
        onCancel={() => setExportConfirmOpen(false)}
      />
    </BackofficeFrame>
  );
}
