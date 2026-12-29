'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, Download, Plus, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  InlineAlert,
  Input,
  Label,
  MoneyValue,
  PageHeader,
  StatCard,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface LedgerAccount {
  id: string;
  code: string;
  label: string;
  accountClass: string;
  normalSide: string;
}

interface JournalEntry {
  id: string;
  entryNumber: string;
  journalCode: string;
  entryDate: string;
  reference: string;
  description: string;
  currencyCode: string;
  status: 'draft' | 'posted' | 'reversed';
  lines: Array<{
    id: string;
    label: string;
    debitMinor: number;
    creditMinor: number;
    account: { code: string; label: string };
  }>;
}

interface TrialBalance {
  isBalanced: boolean;
  grandTotalDebitMinor: number;
  grandTotalCreditMinor: number;
  rows: Array<{
    accountId: string;
    code: string;
    label: string;
    totalDebitMinor: number;
    totalCreditMinor: number;
    debitBalanceMinor: number;
    creditBalanceMinor: number;
  }>;
}

function entryTone(status: JournalEntry['status']): { label: string; tone: StatusTone } {
  if (status === 'posted') return { label: 'Validée (immuable)', tone: 'success' };
  if (status === 'reversed') return { label: 'Contre-passée', tone: 'warning' };
  return { label: 'Brouillon', tone: 'neutral' };
}

export default function AccountingPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [balance, setBalance] = useState<TrialBalance | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [journalCode, setJournalCode] = useState('OD');
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [debitAccountId, setDebitAccountId] = useState('');
  const [creditAccountId, setCreditAccountId] = useState('');
  const [amountMajor, setAmountMajor] = useState('');

  const factor = 10 ** Math.max(0, bootstrap.currencyExponent);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [accs, ents, bal] = await Promise.all([
        apiRequest<LedgerAccount[]>('/api/v1/accounting/accounts'),
        apiRequest<JournalEntry[]>('/api/v1/accounting/entries'),
        apiRequest<TrialBalance>('/api/v1/accounting/trial-balance')
      ]);
      setAccounts(accs);
      setEntries(ents);
      setBalance(bal);
      if (accs.length >= 2) {
        setDebitAccountId((prev) => prev || accs[0]!.id);
        setCreditAccountId((prev) => prev || accs[1]!.id);
      }
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement comptabilité générale.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBootstrapAccounts = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ createdCount: number }>('/api/v1/accounting/accounts/bootstrap', {
        method: 'POST'
      });
      setFeedback({ tone: 'success', text: `Plan comptable initialisé (${res.createdCount} compte(s) ajouté(s)).` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur initialisation plan comptable.'
      });
    }
  };

  const handleSyncOperations = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ createdCount: number }>('/api/v1/accounting/entries/sync-operations', {
        method: 'POST'
      });
      setFeedback({
        tone: 'success',
        text: `Synchronisation comptable terminée : ${res.createdCount} nouvelle(s) écriture(s) équilibrée(s) générée(s).`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur synchronisation opérations.'
      });
    }
  };

  const handleCreateEntry = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const amountMinor = Math.round(Number(amountMajor) * factor);
    try {
      await apiRequest('/api/v1/accounting/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          journalCode: journalCode.trim(),
          entryDate: new Date().toISOString(),
          reference: reference.trim(),
          description: description.trim(),
          lines: [
            { accountId: debitAccountId, label: description.trim(), debitMinor: amountMinor, creditMinor: 0 },
            { accountId: creditAccountId, label: description.trim(), debitMinor: 0, creditMinor: amountMinor }
          ]
        })
      });
      setReference('');
      setDescription('');
      setAmountMajor('');
      setFeedback({ tone: 'success', text: 'Écriture en partie double enregistrée en brouillon.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur saisie écriture comptable.'
      });
    }
  };

  const handlePost = async (id: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/accounting/entries/${id}/post`, { method: 'POST' });
      setFeedback({ tone: 'success', text: 'Écriture validée et verrouillée (immuable).' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Validation impossible.'
      });
    }
  };

  const handleReverse = async (id: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/accounting/entries/${id}/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Contre-passation demandée depuis le back-office comptable.' })
      });
      setFeedback({ tone: 'info', text: 'Écriture miroir de contre-passation générée.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Contre-passation impossible.'
      });
    }
  };

  const handleExportFec = async () => {
    try {
      const tsv = await apiRequest<string>('/api/v1/accounting/export/fec');
      const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tchoply-fec-${new Date().toISOString().slice(0, 10)}.tsv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Export FEC impossible.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M18_ACCOUNTING"
      requiredPermissions={['accounting:view:all', 'accounting:manage:all']}
    >
      <PageHeader
        title="Comptabilité générale & Export ERP/FEC"
        subtitle="Plan comptable configurable, écritures en partie double immuables, balance générale et export FEC."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void handleBootstrapAccounts()}>
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Init. plan comptable
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleSyncOperations()}>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Synchroniser opérations
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleExportFec()}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export FEC
            </Button>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
          </div>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert tone={feedback.tone} title="Comptabilité" onDismiss={() => setFeedback(null)}>
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Total Débit (validé)"
            loading={loading}
            value={
              <MoneyValue
                amountMinor={balance?.grandTotalDebitMinor ?? 0}
                currencySymbol={bootstrap.currencySymbol}
                exponent={bootstrap.currencyExponent}
              />
            }
          />
          <StatCard
            label="Total Crédit (validé)"
            loading={loading}
            value={
              <MoneyValue
                amountMinor={balance?.grandTotalCreditMinor ?? 0}
                currencySymbol={bootstrap.currencySymbol}
                exponent={bootstrap.currencyExponent}
              />
            }
          />
          <StatCard
            label="Invariant Partie Double"
            loading={loading}
            value={balance?.isBalanced ? 'Équilibrée (0 écart)' : 'À vérifier'}
            badge={
              <StatusBadge
                tone={balance?.isBalanced ? 'success' : 'danger'}
                label={balance?.isBalanced ? 'Conforme' : 'Écart'}
              />
            }
          />
        </div>

        <SurfaceCard title="Saisir une écriture en partie double" subtitle="Vérification serveur stricte : Débit = Crédit > 0">
          <form onSubmit={(e) => void handleCreateEntry(e)} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6 items-end">
            <div className="space-y-1">
              <Label htmlFor="acc-j">Journal</Label>
              <Input id="acc-j" value={journalCode} onChange={(e) => setJournalCode(e.target.value)} maxLength={10} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-ref">Pièce réf.</Label>
              <Input id="acc-ref" placeholder="PIECE-001" value={reference} onChange={(e) => setReference(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-desc">Libellé</Label>
              <Input id="acc-desc" placeholder="Achat fournitures" value={description} onChange={(e) => setDescription(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-deb">Compte Débit</Label>
              <select
                id="acc-deb"
                value={debitAccountId}
                onChange={(e) => setDebitAccountId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-line-default bg-surface px-2 text-xs"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-cred">Compte Crédit</Label>
              <select
                id="acc-cred"
                value={creditAccountId}
                onChange={(e) => setCreditAccountId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-line-default bg-surface px-2 text-xs"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-amt">Montant ({bootstrap.currencyCode})</Label>
              <Input id="acc-amt" type="number" min={0.01} step="0.01" value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} required />
            </div>
            <div className="md:col-span-3 lg:col-span-6 flex justify-end">
              <Button type="submit" disabled={accounts.length < 2}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Enregistrer l’écriture
              </Button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard title={`Journal des écritures (${entries.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={entries}
            rowKey={(r) => r.id}
            emptyTitle="Aucune écriture comptable"
            emptyDescription="Initialisez le plan comptable puis synchronisez vos paiements, dépenses et achats."
            columns={[
              {
                key: 'num',
                header: 'Écriture',
                render: (r) => (
                  <div>
                    <div className="font-mono font-semibold text-ink-primary">{r.entryNumber} ({r.journalCode})</div>
                    <div className="text-xs text-ink-secondary">{r.reference} · {formatDateTime(r.entryDate)}</div>
                  </div>
                )
              },
              {
                key: 'desc',
                header: 'Lignes',
                render: (r) => (
                  <div className="space-y-0.5 text-xs">
                    <div className="font-medium text-ink-primary">{r.description}</div>
                    {r.lines.map((l) => (
                      <div key={l.id} className="text-ink-secondary font-mono">
                        {l.account.code} {l.account.label} — D:{l.debitMinor} / C:{l.creditMinor}
                      </div>
                    ))}
                  </div>
                )
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => {
                  const meta = entryTone(r.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex flex-wrap gap-1.5">
                    {r.status === 'draft' ? (
                      <Button size="sm" onClick={() => void handlePost(r.id)}>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Valider
                      </Button>
                    ) : null}
                    {r.status === 'posted' ? (
                      <Button size="sm" variant="outline" onClick={() => void handleReverse(r.id)}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Contre-passer
                      </Button>
                    ) : null}
                  </div>
                )
              }
            ]}
          />
        </SurfaceCard>

        <SurfaceCard title="Balance générale par compte" noPadding>
          <DataTable
            loading={loading}
            rows={balance?.rows ?? []}
            rowKey={(r) => r.accountId}
            emptyTitle="Aucun compte"
            emptyDescription="Cliquez sur « Init. plan comptable » pour charger le plan de comptes standard."
            columns={[
              { key: 'code', header: 'Compte', render: (r) => <span className="font-mono font-semibold">{r.code} — {r.label}</span> },
              {
                key: 'deb',
                header: 'Total Débit',
                render: (r) => <MoneyValue amountMinor={r.totalDebitMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
              },
              {
                key: 'cred',
                header: 'Total Crédit',
                render: (r) => <MoneyValue amountMinor={r.totalCreditMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
              },
              {
                key: 'bal',
                header: 'Solde',
                render: (r) =>
                  r.debitBalanceMinor > 0 ? (
                    <span className="text-xs font-medium text-ink-primary">
                      Débiteur <MoneyValue amountMinor={r.debitBalanceMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
                    </span>
                  ) : r.creditBalanceMinor > 0 ? (
                    <span className="text-xs font-medium text-ink-primary">
                      Créditeur <MoneyValue amountMinor={r.creditBalanceMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
                    </span>
                  ) : (
                    <span className="text-xs text-ink-muted">Soldé</span>
                  )
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
