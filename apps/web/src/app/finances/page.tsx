'use client';

import { useCallback, useEffect, useState } from 'react';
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

function payTone(status: PaymentRow['status']): StatusTone {
  if (status === 'verified') return 'success';
  if (status === 'rejected') return 'danger';
  if (status === 'declared') return 'warning';
  return 'neutral';
}

function formatAmount(amountMinor: number, exponent: number, symbolOrCode: string): string {
  const factor = 10 ** Math.max(0, exponent);
  return `${(amountMinor / factor).toFixed(Math.max(0, exponent))} ${symbolOrCode}`;
}

export default function FinancesPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [remittances, setRemittances] = useState<RemittanceRow[]>([]);
  const [discrepancies, setDiscrepancies] = useState<DiscrepancyRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [expCategory, setExpCategory] = useState('logistique');
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [observedByRemit, setObservedByRemit] = useState<Record<string, string>>({});
  const [reasonByRemit, setReasonByRemit] = useState<Record<string, string>>({});
  const [resolveNoteByDisc, setResolveNoteByDisc] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const expensesEnabled = bootstrap.enabledModules.includes('M12_EXPENSES');

  const loadData = useCallback(async () => {
    const [p, r, d, ex] = await Promise.all([
      apiRequest<PaymentRow[]>('/api/v1/payments'),
      apiRequest<RemittanceRow[]>('/api/v1/cash/remittances'),
      apiRequest<DiscrepancyRow[]>('/api/v1/cash/discrepancies'),
      expensesEnabled ? apiRequest<ExpenseRow[]>('/api/v1/expenses').catch(() => []) : Promise.resolve([])
    ]);
    setPayments(p);
    setRemittances(r);
    setDiscrepancies(d);
    setExpenses(ex);
  }, [apiRequest, expensesEnabled]);

  useEffect(() => {
    if (actor) void loadData();
  }, [actor, loadData]);

  const handleReviewPayment = async (paymentId: string, decision: 'verify' | 'reject') => {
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
        text: decision === 'verify' ? 'Encaissement vérifié.' : 'Déclaration rejetée.'
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Action financière refusée.'
      });
    }
  };

  const handleValidateRemittance = async (remit: RemittanceRow) => {
    setFeedback(null);
    const observed = Number(observedByRemit[remit.id] ?? remit.expectedAmountMinor);
    const reason = reasonByRemit[remit.id]?.trim();
    try {
      await apiRequest(`/api/v1/cash/remittances/${remit.id}/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ observedAmountMinor: observed, ...(reason ? { reason } : {}) })
      });
      setFeedback({ tone: 'success', text: `Remise ${remit.remittanceNumber} contrôlée.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Échec de validation.'
      });
    }
  };

  const handleResolveDiscrepancy = async (discId: string) => {
    const notes = resolveNoteByDisc[discId]?.trim();
    if (!notes || notes.length < 3) {
      setFeedback({ tone: 'danger', text: 'Motif de clôture obligatoire (min 3 caractères).' });
      return;
    }
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/cash/discrepancies/${discId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutionNotes: notes })
      });
      setFeedback({ tone: 'success', text: 'Écart de caisse clôturé et audité.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de clôture de l’écart.'
      });
    }
  };

  const handleCreateExpense = async () => {
    if (!expLabel.trim() || Number(expAmount) <= 0) return;
    setFeedback(null);
    try {
      await apiRequest('/api/v1/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: expCategory,
          label: expLabel,
          amountMinor: Number(expAmount)
        })
      });
      setExpLabel('');
      setExpAmount('');
      setFeedback({ tone: 'success', text: 'Dépense créée en brouillon.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’enregistrement de la dépense.'
      });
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

  const declaredTotal = payments
    .filter((p) => p.status === 'declared')
    .reduce((sum, p) => sum + p.amountMinor, 0);
  const verifiedTotal = payments
    .filter((p) => p.status === 'verified')
    .reduce((sum, p) => sum + p.amountMinor, 0);

  return (
    <BackofficeFrame
      requiredModule="M12"
      requiredPermissions={['finances:view:all', 'finances:validate:all']}
    >
      <PageHeader
        title="Finances opérationnelles & Caisse"
        subtitle="Séparation stricte entre encaissements déclarés, paiements vérifiés, remises de caisse et écarts tracés"
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Succès'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(15rem, 1fr))',
          gap: '0.85rem',
          marginBottom: '1rem'
        }}
      >
        <SurfaceCard title="Encaissements déclarés (en attente)">
          <strong style={{ fontSize: '1.35rem' }}>
            {formatAmount(declaredTotal, bootstrap.currencyExponent, bootstrap.currencySymbol)}
          </strong>
          <div style={{ marginTop: '0.35rem' }}>
            <StatusBadge label="Non encore vérifiés" tone="warning" />
          </div>
        </SurfaceCard>
        <SurfaceCard title="Paiements vérifiés">
          <strong style={{ fontSize: '1.35rem' }}>
            {formatAmount(verifiedTotal, bootstrap.currencyExponent, bootstrap.currencySymbol)}
          </strong>
          <div style={{ marginTop: '0.35rem' }}>
            <StatusBadge label="Validés comptabilité" tone="success" />
          </div>
        </SurfaceCard>
        <SurfaceCard title="Écarts de caisse ouverts">
          <strong style={{ fontSize: '1.35rem' }}>
            {discrepancies.filter((d) => d.status === 'open').length}
          </strong>
          <div style={{ marginTop: '0.35rem' }}>
            <StatusBadge label="À régulariser" tone="danger" />
          </div>
        </SurfaceCard>
      </div>

      <div style={{ display: 'grid', gap: '1rem' }}>
        <SurfaceCard title="1. Encaissements (Déclarés vs Vérifiés)">
          <DataTable
            columns={[
              { key: 'ord', header: 'Commande', render: (r) => r.order?.orderNumber ?? r.orderId.slice(0, 8) },
              { key: 'method', header: 'Méthode', render: (r) => r.paymentMethodCode },
              {
                key: 'amt',
                header: 'Montant',
                render: (r) => formatAmount(r.amountMinor, bootstrap.currencyExponent, r.currencyCode)
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => <StatusBadge label={r.status} tone={payTone(r.status)} />
              },
              { key: 'ref', header: 'Référence', render: (r) => r.reference ?? '—' },
              {
                key: 'act',
                header: 'Contrôle',
                render: (r) =>
                  r.status === 'declared' ? (
                    <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['finances:validate:all']}>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button type="button" onClick={() => void handleReviewPayment(r.id, 'verify')}>
                          Vérifier
                        </button>
                        <button type="button" onClick={() => void handleReviewPayment(r.id, 'reject')}>
                          Rejeter
                        </button>
                      </div>
                    </PermissionGate>
                  ) : (
                    '—'
                  )
              }
            ]}
            rows={payments}
            rowKey={(r) => r.id}
            emptyTitle="Aucun encaissement enregistré."
          />
        </SurfaceCard>

        <SurfaceCard
          title="2. Remises de caisse (Attendu serveur vs Déclaré vs Constaté)"
          subtitle="Séparation des tâches active : un déclarant ne peut pas valider sa propre remise."
        >
          <DataTable
            columns={[
              { key: 'num', header: 'Remise', render: (r) => <strong>{r.remittanceNumber}</strong> },
              {
                key: 'exp',
                header: 'Attendu serveur',
                render: (r) => formatAmount(r.expectedAmountMinor, bootstrap.currencyExponent, r.currencyCode)
              },
              {
                key: 'dec',
                header: 'Déclaré livreur',
                render: (r) => formatAmount(r.declaredAmountMinor, bootstrap.currencyExponent, r.currencyCode)
              },
              {
                key: 'ver',
                header: 'Constaté',
                render: (r) =>
                  r.verifiedAmountMinor !== null
                    ? formatAmount(r.verifiedAmountMinor, bootstrap.currencyExponent, r.currencyCode)
                    : '—'
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => (
                  <StatusBadge
                    label={r.status}
                    tone={
                      r.status === 'validated'
                        ? 'success'
                        : r.status === 'validated_with_discrepancy'
                          ? 'danger'
                          : 'warning'
                    }
                  />
                )
              },
              {
                key: 'val',
                header: 'Validation comptable',
                render: (r) =>
                  r.status === 'submitted' || r.status === 'under_review' ? (
                    <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['finances:validate:all']}>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <input
                          type="number"
                          min={0}
                          placeholder={String(r.expectedAmountMinor)}
                          value={observedByRemit[r.id] ?? ''}
                          onChange={(e) =>
                            setObservedByRemit((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          style={{ width: '6.5rem', padding: '0.25rem' }}
                        />
                        <input
                          placeholder="Motif si écart"
                          value={reasonByRemit[r.id] ?? ''}
                          onChange={(e) =>
                            setReasonByRemit((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          style={{ width: '9rem', padding: '0.25rem' }}
                        />
                        <button type="button" onClick={() => void handleValidateRemittance(r)}>
                          Valider
                        </button>
                      </div>
                    </PermissionGate>
                  ) : (
                    '—'
                  )
              }
            ]}
            rows={remittances}
            rowKey={(r) => r.id}
            emptyTitle="Aucune remise de caisse enregistrée."
          />
        </SurfaceCard>

        <SurfaceCard
          title="3. Écarts de caisse tracés (cash_discrepancy)"
          subtitle="Un écart est suivi et clôturé indépendamment sans jamais modifier les paiements clients initiaux."
        >
          <DataTable
            columns={[
              { key: 'rem', header: 'Remise', render: (r) => r.remittance?.remittanceNumber ?? '—' },
              { key: 'exp', header: 'Attendu', render: (r) => String(r.expectedAmountMinor) },
              { key: 'obs', header: 'Constaté', render: (r) => String(r.observedAmountMinor) },
              {
                key: 'diff',
                header: 'Écart',
                render: (r) => <strong>{r.discrepancyAmountMinor}</strong>
              },
              { key: 'reason', header: 'Motif', render: (r) => r.reason },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => (
                  <StatusBadge
                    label={r.status === 'open' ? 'Ouvert' : 'Résolu'}
                    tone={r.status === 'open' ? 'danger' : 'success'}
                  />
                )
              },
              {
                key: 'close',
                header: 'Clôture',
                render: (r) =>
                  r.status === 'open' ? (
                    <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['finances:validate:all']}>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <input
                          placeholder="Note de résolution…"
                          value={resolveNoteByDisc[r.id] ?? ''}
                          onChange={(e) =>
                            setResolveNoteByDisc((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          style={{ padding: '0.25rem' }}
                        />
                        <button type="button" onClick={() => void handleResolveDiscrepancy(r.id)}>
                          Clôturer
                        </button>
                      </div>
                    </PermissionGate>
                  ) : (
                    r.resolutionNotes ?? 'Résolu'
                  )
              }
            ]}
            rows={discrepancies}
            rowKey={(r) => r.id}
            emptyTitle="Aucun écart de caisse."
          />
        </SurfaceCard>

        {expensesEnabled && (
          <SurfaceCard
            title="4. Dépenses opérationnelles (V1 Extended M12_EXPENSES)"
            subtitle="Activé sur cette instance — aucune suppression physique, annulation par compensation tracée."
          >
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['finances:validate:all']}>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <input
                  placeholder="Catégorie"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  style={{ padding: '0.4rem' }}
                />
                <input
                  placeholder="Libellé de dépense"
                  value={expLabel}
                  onChange={(e) => setExpLabel(e.target.value)}
                  style={{ padding: '0.4rem', flex: 1, minWidth: '12rem' }}
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Montant mineur"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  style={{ padding: '0.4rem', width: '9rem' }}
                />
                <button type="button" onClick={() => void handleCreateExpense()}>
                  Ajouter brouillon
                </button>
              </div>
            </PermissionGate>
            <DataTable
              columns={[
                { key: 'cat', header: 'Catégorie', render: (r) => r.category },
                { key: 'lbl', header: 'Libellé', render: (r) => r.label },
                {
                  key: 'amt',
                  header: 'Montant',
                  render: (r) => formatAmount(r.amountMinor, bootstrap.currencyExponent, r.currencyCode)
                },
                {
                  key: 'st',
                  header: 'Statut',
                  render: (r) => (
                    <StatusBadge
                      label={r.status}
                      tone={r.status === 'validated' ? 'success' : r.status === 'compensated' ? 'neutral' : 'warning'}
                    />
                  )
                },
                {
                  key: 'act',
                  header: 'Validation',
                  render: (r) =>
                    r.status === 'draft' ? (
                      <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['finances:validate:all']}>
                        <button type="button" onClick={() => void handleValidateExpense(r.id)}>
                          Valider
                        </button>
                      </PermissionGate>
                    ) : (
                      '—'
                    )
                }
              ]}
              rows={expenses}
              rowKey={(r) => r.id}
              emptyTitle="Aucune dépense enregistrée."
            />
          </SurfaceCard>
        )}
      </div>
    </BackofficeFrame>
  );
}
