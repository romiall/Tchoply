'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Plus,
  Receipt,
  RefreshCw,
  Scale,
  Wallet
} from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  ConfirmDialog,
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
  MoneyValue,
  PageHeader,
  PermissionGate,
  ReasonField,
  StatCard,
  StatusBadge,
  SurfaceCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatCurrency,
  formatDateTime,
  formatPaymentMethodLabel,
  getExpenseStatusMeta,
  getPaymentStatusMeta,
  getRemittanceStatusMeta,
  sanitizeUserName
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface PaymentRow {
  id: string;
  orderId: string;
  paymentMethodCode: string;
  amountMinor: number;
  currencyCode: string;
  status: 'declared' | 'verified' | 'rejected' | 'compensated';
  reference: string | null;
  createdAt: string;
  order?: { orderNumber: string | null };
}

interface RemittanceRow {
  id: string;
  remittanceNumber: string;
  courierUserId: string;
  currencyCode: string;
  expectedAmountMinor: number;
  declaredAmountMinor: number;
  verifiedAmountMinor: number | null;
  status: string;
  createdAt: string;
}

interface DiscrepancyRow {
  id: string;
  expectedAmountMinor: number;
  observedAmountMinor: number;
  discrepancyAmountMinor: number;
  reason: string;
  status: 'open' | 'resolved';
  resolutionNotes: string | null;
  remittance?: { remittanceNumber: string; currencyCode: string };
}

interface ExpenseRow {
  id: string;
  category: string;
  label: string;
  amountMinor: number;
  currencyCode: string;
  status: 'draft' | 'validated' | 'compensated';
  expenseDate: string;
}

interface OrderLookup {
  id: string;
  orderNumber: string | null;
  contact: { fullName: string };
}

interface UserLookup {
  id: string;
  fullName: string;
  roles: Array<{ code: string }>;
}

export default function FinancesPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [remittances, setRemittances] = useState<RemittanceRow[]>([]);
  const [discrepancies, setDiscrepancies] = useState<DiscrepancyRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [ordersById, setOrdersById] = useState<Record<string, OrderLookup>>({});
  const [usersById, setUsersById] = useState<Record<string, string>>({});

  // Confirmation vérification / rejet paiement
  const [paymentReviewTarget, setPaymentReviewTarget] = useState<{
    payment: PaymentRow;
    decision: 'verify' | 'reject';
  } | null>(null);

  // Modal validation remise (comparaison côte à côte UX/UI §5.8)
  const [validateRemitTarget, setValidateRemitTarget] = useState<RemittanceRow | null>(null);
  const [observedInput, setObservedInput] = useState('');
  const [remitReason, setRemitReason] = useState('');

  // Modal clôture écart
  const [resolveDiscTarget, setResolveDiscTarget] = useState<DiscrepancyRow | null>(null);
  const [resolveDiscNote, setResolveDiscNote] = useState('');

  // Modal nouvelle dépense (si M12_EXPENSES actif)
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expCategory, setExpCategory] = useState('Logistique');
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const expensesEnabled = bootstrap.enabledModules.includes('M12_EXPENSES');
  const factor = 10 ** Math.max(0, bootstrap.currencyExponent);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const canListUsers =
        (actor?.permissions.includes('admin:view:all') ?? false) ||
        (actor?.permissions.includes('admin:manage:all') ?? false);

      const [p, r, d, ex, ordRes, usrRes] = await Promise.all([
        apiRequest<PaymentRow[]>('/api/v1/payments'),
        apiRequest<RemittanceRow[]>('/api/v1/cash/remittances'),
        apiRequest<DiscrepancyRow[]>('/api/v1/cash/discrepancies'),
        expensesEnabled
          ? apiRequest<ExpenseRow[]>('/api/v1/expenses').catch(() => [])
          : Promise.resolve([]),
        apiRequest<{ items: OrderLookup[] }>('/api/v1/orders').catch(() => ({ items: [] })),
        canListUsers
          ? apiRequest<UserLookup[]>('/api/v1/admin/users').catch(() => [])
          : Promise.resolve([])
      ]);

      setPayments(p);
      setRemittances(r);
      setDiscrepancies(d);
      setExpenses(ex);

      const oMap: Record<string, OrderLookup> = {};
      for (const ord of ordRes.items) oMap[ord.id] = ord;
      setOrdersById(oMap);

      const uMap: Record<string, string> = {};
      for (const u of usrRes) {
        uMap[u.id] = sanitizeUserName(
          u.fullName,
          u.roles.map((role) => role.code)
        );
      }
      setUsersById(uMap);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les finances.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest, expensesEnabled]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleReviewPayment = async (paymentId: string, decision: 'verify' | 'reject') => {
    setPaymentReviewTarget(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/payments/${paymentId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          ...(decision === 'reject' ? { reason: 'Montant ou justificatif non conforme' } : {})
        })
      });
      setFeedback({
        tone: 'success',
        text: decision === 'verify' ? 'Paiement vérifié et comptabilisé.' : 'Déclaration rejetée.'
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Action financière refusée.'
      });
    }
  };

  const handleValidateRemittance = async (e: FormEvent) => {
    e.preventDefault();
    if (!validateRemitTarget) return;
    setFeedback(null);
    setSubmitting(true);
    const observedMinor = Math.round(Number(observedInput) * factor);
    try {
      await apiRequest(`/api/v1/cash/remittances/${validateRemitTarget.id}/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          observedAmountMinor: observedMinor,
          ...(remitReason.trim() ? { reason: remitReason.trim() } : {})
        })
      });
      setValidateRemitTarget(null);
      setRemitReason('');
      setFeedback({
        tone: 'success',
        text: `Remise ${validateRemitTarget.remittanceNumber} contrôlée avec succès.`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de validation de la remise.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveDiscrepancy = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolveDiscTarget || resolveDiscNote.trim().length < 3) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/cash/discrepancies/${resolveDiscTarget.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutionNotes: resolveDiscNote.trim() })
      });
      setResolveDiscTarget(null);
      setResolveDiscNote('');
      setFeedback({ tone: 'success', text: 'Écart de caisse clôturé et journalisé.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de clôture de l’écart.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!expLabel.trim() || Number(expAmount) <= 0) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: expCategory.trim(),
          label: expLabel.trim(),
          amountMinor: Math.round(Number(expAmount) * factor)
        })
      });
      setExpLabel('');
      setExpAmount('');
      setExpenseModalOpen(false);
      setFeedback({ tone: 'success', text: 'Dépense créée en brouillon.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’enregistrement.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidateExpense = async (expenseId: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/expenses/${expenseId}/validate`, { method: 'POST' });
      setFeedback({ tone: 'success', text: 'Dépense validée.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de validation.'
      });
    }
  };

  const declaredTotal = useMemo(
    () => payments.filter((p) => p.status === 'declared').reduce((sum, p) => sum + p.amountMinor, 0),
    [payments]
  );
  const verifiedTotal = useMemo(
    () => payments.filter((p) => p.status === 'verified').reduce((sum, p) => sum + p.amountMinor, 0),
    [payments]
  );
  const openDiscrepanciesCount = useMemo(
    () => discrepancies.filter((d) => d.status === 'open').length,
    [discrepancies]
  );
  const pendingRemittancesCount = useMemo(
    () => remittances.filter((r) => r.status === 'submitted' || r.status === 'under_review').length,
    [remittances]
  );

  return (
    <BackofficeFrame
      requiredModule="M12"
      requiredPermissions={['finances:view:all', 'finances:validate:all']}
    >
      <PageHeader
        title="Finances & Caisse"
        subtitle="Séparation stricte entre encaissements déclarés, paiements vérifiés, remises de caisse et écarts tracés."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </Button>
            {expensesEnabled ? (
              <PermissionGate
                actorPermissions={actor?.permissions ?? []}
                anyOf={['finances:validate:all']}
              >
                <Button onClick={() => setExpenseModalOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Nouvelle dépense
                </Button>
              </PermissionGate>
            ) : null}
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Action refusée' : 'Opération enregistrée'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        {/* Synthèse financière séparant strictement déclaré vs vérifié (UX/UI §5.8) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Encaissements déclarés"
            loading={loading}
            icon={<Clock className="h-4 w-4" />}
            value={
              <MoneyValue
                amountMinor={declaredTotal}
                exponent={bootstrap.currencyExponent}
                currencySymbol={bootstrap.currencySymbol}
                tone="declared"
              />
            }
            helper="À vérifier avant comptabilisation"
            badge={<StatusBadge tone="warning" label="En attente" />}
          />
          <StatCard
            label="Paiements vérifiés"
            loading={loading}
            icon={<CheckCircle2 className="h-4 w-4" />}
            value={
              <MoneyValue
                amountMinor={verifiedTotal}
                exponent={bootstrap.currencyExponent}
                currencySymbol={bootstrap.currencySymbol}
                tone="verified"
              />
            }
            helper="Contrôlés et validés"
            badge={<StatusBadge tone="success" label="Vérifiés" />}
          />
          <StatCard
            label="Remises à contrôler"
            loading={loading}
            icon={<Banknote className="h-4 w-4" />}
            value={pendingRemittancesCount}
            helper="Lots soumis par les agents"
          />
          <StatCard
            label="Écarts de caisse ouverts"
            loading={loading}
            icon={<AlertTriangle className="h-4 w-4" />}
            value={openDiscrepanciesCount}
            helper="Suivi indépendant des ventes"
            badge={
              <StatusBadge
                tone={openDiscrepanciesCount > 0 ? 'danger' : 'success'}
                label={openDiscrepanciesCount > 0 ? 'À régulariser' : 'Aucun écart'}
              />
            }
          />
        </div>

        <Tabs defaultValue="payments">
          <TabsList>
            <TabsTrigger value="payments">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              Encaissements ({payments.length})
            </TabsTrigger>
            <TabsTrigger value="remittances">
              <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
              Remises ({remittances.length})
            </TabsTrigger>
            <TabsTrigger value="discrepancies">
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              Écarts ({discrepancies.length})
            </TabsTrigger>
            {expensesEnabled ? (
              <TabsTrigger value="expenses">
                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                Dépenses ({expenses.length})
              </TabsTrigger>
            ) : null}
          </TabsList>

          {/* 1. Encaissements */}
          <TabsContent value="payments">
            <SurfaceCard
              title="Encaissements clients"
              subtitle="Une déclaration d’encaissement ne réduit le solde dû qu’après vérification explicite."
              noPadding
            >
              <DataTable
                loading={loading}
                rows={payments}
                rowKey={(r) => r.id}
                emptyTitle="Aucun encaissement enregistré"
                columns={[
                  {
                    key: 'ord',
                    header: 'Commande & Client',
                    render: (r) => {
                      const ord = ordersById[r.orderId];
                      return (
                        <div>
                          <span className="font-semibold text-ink-primary">
                            {r.order?.orderNumber ?? ord?.orderNumber ?? 'Commande'}
                          </span>
                          {ord ? (
                            <span className="block text-xs text-ink-secondary">
                              {ord.contact.fullName}
                            </span>
                          ) : null}
                        </div>
                      );
                    }
                  },
                  {
                    key: 'method',
                    header: 'Mode',
                    render: (r) => formatPaymentMethodLabel(r.paymentMethodCode)
                  },
                  {
                    key: 'amt',
                    header: 'Montant',
                    align: 'right',
                    numeric: true,
                    render: (r) => (
                      <MoneyValue
                        amountMinor={r.amountMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                        tone={r.status === 'verified' ? 'verified' : r.status === 'declared' ? 'declared' : 'default'}
                        className="font-semibold"
                      />
                    )
                  },
                  {
                    key: 'status',
                    header: 'Statut',
                    render: (r) => {
                      const meta = getPaymentStatusMeta(r.status);
                      return <StatusBadge tone={meta.tone} label={meta.label} />;
                    }
                  },
                  { key: 'ref', header: 'Référence', render: (r) => r.reference ?? '—' },
                  {
                    key: 'date',
                    header: 'Date',
                    render: (r) => (
                      <span className="text-xs text-ink-secondary">{formatDateTime(r.createdAt)}</span>
                    )
                  },
                  {
                    key: 'act',
                    header: 'Contrôle',
                    align: 'right',
                    render: (r) =>
                      r.status === 'declared' ? (
                        <PermissionGate
                          actorPermissions={actor?.permissions ?? []}
                          anyOf={['finances:validate:all']}
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              onClick={() =>
                                setPaymentReviewTarget({ payment: r, decision: 'verify' })
                              }
                            >
                              Vérifier
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive-outline"
                              onClick={() =>
                                setPaymentReviewTarget({ payment: r, decision: 'reject' })
                              }
                            >
                              Rejeter
                            </Button>
                          </div>
                        </PermissionGate>
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          {/* 2. Remises de caisse */}
          <TabsContent value="remittances">
            <SurfaceCard
              title="Remises de caisse"
              subtitle="Séparation des responsabilités active : le validateur doit être distinct du déclarant."
              noPadding
            >
              <DataTable
                loading={loading}
                rows={remittances}
                rowKey={(r) => r.id}
                emptyTitle="Aucune remise de caisse enregistrée"
                columns={[
                  {
                    key: 'num',
                    header: 'Remise',
                    render: (r) => (
                      <div>
                        <span className="font-semibold text-ink-primary">{r.remittanceNumber}</span>
                        <span className="block text-xs text-ink-secondary">
                          {usersById[r.courierUserId] ?? 'Agent terrain'}
                        </span>
                      </div>
                    )
                  },
                  {
                    key: 'exp',
                    header: 'Attendu serveur',
                    align: 'right',
                    numeric: true,
                    render: (r) => (
                      <MoneyValue
                        amountMinor={r.expectedAmountMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                      />
                    )
                  },
                  {
                    key: 'dec',
                    header: 'Déclaré',
                    align: 'right',
                    numeric: true,
                    render: (r) => (
                      <MoneyValue
                        amountMinor={r.declaredAmountMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                        tone="declared"
                      />
                    )
                  },
                  {
                    key: 'ver',
                    header: 'Constaté',
                    align: 'right',
                    numeric: true,
                    render: (r) =>
                      r.verifiedAmountMinor !== null ? (
                        <MoneyValue
                          amountMinor={r.verifiedAmountMinor}
                          exponent={bootstrap.currencyExponent}
                          currencySymbol={bootstrap.currencySymbol}
                          tone="verified"
                        />
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )
                  },
                  {
                    key: 'status',
                    header: 'Statut',
                    render: (r) => {
                      const meta = getRemittanceStatusMeta(r.status);
                      return <StatusBadge tone={meta.tone} label={meta.label} />;
                    }
                  },
                  {
                    key: 'val',
                    header: 'Action',
                    align: 'right',
                    render: (r) =>
                      r.status === 'submitted' || r.status === 'under_review' ? (
                        <PermissionGate
                          actorPermissions={actor?.permissions ?? []}
                          anyOf={['finances:validate:all']}
                        >
                          <Button
                            size="sm"
                            onClick={() => {
                              setValidateRemitTarget(r);
                              setObservedInput(String(r.expectedAmountMinor / factor));
                              setRemitReason('');
                            }}
                          >
                            Contrôler
                          </Button>
                        </PermissionGate>
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          {/* 3. Écarts */}
          <TabsContent value="discrepancies">
            <SurfaceCard
              title="Écarts de caisse"
              subtitle="Suivis et régularisés séparément sans modifier les paiements clients initiaux."
              noPadding
            >
              <DataTable
                loading={loading}
                rows={discrepancies}
                rowKey={(r) => r.id}
                emptyTitle="Aucun écart de caisse enregistré"
                columns={[
                  {
                    key: 'rem',
                    header: 'Remise',
                    render: (r) => (
                      <span className="font-semibold text-ink-primary">
                        {r.remittance?.remittanceNumber ?? '—'}
                      </span>
                    )
                  },
                  {
                    key: 'exp',
                    header: 'Attendu',
                    align: 'right',
                    numeric: true,
                    render: (r) => (
                      <MoneyValue
                        amountMinor={r.expectedAmountMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                      />
                    )
                  },
                  {
                    key: 'obs',
                    header: 'Constaté',
                    align: 'right',
                    numeric: true,
                    render: (r) => (
                      <MoneyValue
                        amountMinor={r.observedAmountMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                      />
                    )
                  },
                  {
                    key: 'diff',
                    header: 'Écart',
                    align: 'right',
                    numeric: true,
                    render: (r) => (
                      <MoneyValue
                        amountMinor={r.discrepancyAmountMinor}
                        exponent={bootstrap.currencyExponent}
                        currencySymbol={bootstrap.currencySymbol}
                        tone="discrepancy"
                        className="font-semibold"
                      />
                    )
                  },
                  { key: 'reason', header: 'Motif', render: (r) => r.reason },
                  {
                    key: 'status',
                    header: 'Statut',
                    render: (r) => (
                      <StatusBadge
                        tone={r.status === 'open' ? 'danger' : 'success'}
                        label={r.status === 'open' ? 'Ouvert' : 'Clôturé'}
                      />
                    )
                  },
                  {
                    key: 'close',
                    header: 'Régularisation',
                    align: 'right',
                    render: (r) =>
                      r.status === 'open' ? (
                        <PermissionGate
                          actorPermissions={actor?.permissions ?? []}
                          anyOf={['finances:validate:all']}
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResolveDiscTarget(r);
                              setResolveDiscNote('');
                            }}
                          >
                            Clôturer
                          </Button>
                        </PermissionGate>
                      ) : (
                        <span className="text-xs text-ink-secondary">
                          {r.resolutionNotes ?? 'Clôturé'}
                        </span>
                      )
                  }
                ]}
              />
            </SurfaceCard>
          </TabsContent>

          {/* 4. Dépenses opérationnelles */}
          {expensesEnabled ? (
            <TabsContent value="expenses">
              <SurfaceCard
                title="Dépenses opérationnelles"
                subtitle="Toute annulation s’effectue par écriture compensatoire tracée."
                noPadding
              >
                <DataTable
                  loading={loading}
                  rows={expenses}
                  rowKey={(r) => r.id}
                  emptyTitle="Aucune dépense enregistrée"
                  columns={[
                    { key: 'cat', header: 'Catégorie', render: (r) => r.category },
                    {
                      key: 'lbl',
                      header: 'Libellé',
                      render: (r) => <span className="font-medium text-ink-primary">{r.label}</span>
                    },
                    {
                      key: 'amt',
                      header: 'Montant',
                      align: 'right',
                      numeric: true,
                      render: (r) => (
                        <MoneyValue
                          amountMinor={r.amountMinor}
                          exponent={bootstrap.currencyExponent}
                          currencySymbol={bootstrap.currencySymbol}
                        />
                      )
                    },
                    {
                      key: 'st',
                      header: 'Statut',
                      render: (r) => {
                        const meta = getExpenseStatusMeta(r.status);
                        return <StatusBadge tone={meta.tone} label={meta.label} />;
                      }
                    },
                    {
                      key: 'act',
                      header: 'Action',
                      align: 'right',
                      render: (r) =>
                        r.status === 'draft' ? (
                          <PermissionGate
                            actorPermissions={actor?.permissions ?? []}
                            anyOf={['finances:validate:all']}
                          >
                            <Button size="sm" onClick={() => void handleValidateExpense(r.id)}>
                              Valider
                            </Button>
                          </PermissionGate>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )
                    }
                  ]}
                />
              </SurfaceCard>
            </TabsContent>
          ) : null}
        </Tabs>
      </div>

      {/* Confirmation vérification / rejet paiement */}
      <ConfirmDialog
        open={Boolean(paymentReviewTarget)}
        title={
          paymentReviewTarget?.decision === 'verify'
            ? 'Vérifier cet encaissement ?'
            : 'Rejeter cette déclaration ?'
        }
        description={
          paymentReviewTarget
            ? `Montant : ${formatCurrency(paymentReviewTarget.payment.amountMinor, bootstrap.currencyExponent, bootstrap.currencySymbol)} (${formatPaymentMethodLabel(paymentReviewTarget.payment.paymentMethodCode)}). ${
                paymentReviewTarget.decision === 'verify'
                  ? 'Le paiement sera marqué vérifié et déduit du reste dû client.'
                  : 'La déclaration sera rejetée et journalisée.'
              }`
            : ''
        }
        confirmLabel={paymentReviewTarget?.decision === 'verify' ? 'Vérifier le paiement' : 'Rejeter'}
        destructive={paymentReviewTarget?.decision === 'reject'}
        onConfirm={() => {
          if (paymentReviewTarget) {
            void handleReviewPayment(paymentReviewTarget.payment.id, paymentReviewTarget.decision);
          }
        }}
        onCancel={() => setPaymentReviewTarget(null)}
      />

      {/* Modal contrôle de remise côte à côte (UX/UI §5.8) */}
      <Dialog
        open={Boolean(validateRemitTarget)}
        onOpenChange={(open) => {
          if (!open) setValidateRemitTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Contrôler la remise {validateRemitTarget?.remittanceNumber}</DialogTitle>
            <DialogDescription>
              Comparez le total attendu serveur et le montant déclaré avant de saisir les fonds réellement reçus.
            </DialogDescription>
          </DialogHeader>
          {validateRemitTarget ? (
            <form onSubmit={(e) => void handleValidateRemittance(e)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-line-subtle bg-surface-subtle p-3">
                  <p className="text-xs text-ink-secondary">Attendu serveur</p>
                  <p className="mt-1 text-base font-semibold">
                    <MoneyValue
                      amountMinor={validateRemitTarget.expectedAmountMinor}
                      exponent={bootstrap.currencyExponent}
                      currencySymbol={bootstrap.currencySymbol}
                    />
                  </p>
                </div>
                <div className="rounded-md border border-line-subtle bg-surface-subtle p-3">
                  <p className="text-xs text-ink-secondary">Déclaré livreur</p>
                  <p className="mt-1 text-base font-semibold">
                    <MoneyValue
                      amountMinor={validateRemitTarget.declaredAmountMinor}
                      exponent={bootstrap.currencyExponent}
                      currencySymbol={bootstrap.currencySymbol}
                      tone="declared"
                    />
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="remit-observed">
                  Montant constaté en caisse ({bootstrap.currencySymbol}) *
                </Label>
                <Input
                  id="remit-observed"
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={observedInput}
                  onChange={(e) => setObservedInput(e.target.value)}
                />
              </div>

              <ReasonField
                id="remit-reason"
                label="Motif (requis en cas d’écart)"
                required={Math.round(Number(observedInput || 0) * factor) !== validateRemitTarget.expectedAmountMinor}
                value={remitReason}
                onChange={setRemitReason}
                placeholder="Expliquez la différence constatée le cas échéant…"
              />

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setValidateRemitTarget(null)}
                >
                  Annuler
                </Button>
                <Button type="submit" loading={submitting}>
                  Valider la remise
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal clôture écart */}
      <Dialog
        open={Boolean(resolveDiscTarget)}
        onOpenChange={(open) => {
          if (!open) setResolveDiscTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clôturer un écart de caisse</DialogTitle>
            <DialogDescription>
              Saisissez la note justificative de régularisation. L’historique complet reste audité.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleResolveDiscrepancy(e)} className="space-y-4">
            <ReasonField
              id="disc-resolve-note"
              label="Note de régularisation"
              value={resolveDiscNote}
              onChange={setResolveDiscNote}
              placeholder="Ex. Complément espèces versé le lendemain, justificatif validé…"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResolveDiscTarget(null)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Clôturer l’écart
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal nouvelle dépense */}
      <Dialog open={expenseModalOpen} onOpenChange={setExpenseModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle dépense opérationnelle</DialogTitle>
            <DialogDescription>
              Enregistrée en brouillon avant validation comptable.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreateExpense(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="exp-cat">Catégorie *</Label>
              <Input
                id="exp-cat"
                required
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-lbl">Libellé *</Label>
              <Input
                id="exp-lbl"
                required
                placeholder="Ex. Carburant tournée livraison"
                value={expLabel}
                onChange={(e) => setExpLabel(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-amt">Montant ({bootstrap.currencySymbol}) *</Label>
              <Input
                id="exp-amt"
                type="number"
                min={0.01}
                step="any"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setExpenseModalOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Enregistrer le brouillon
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </BackofficeFrame>
  );
}
