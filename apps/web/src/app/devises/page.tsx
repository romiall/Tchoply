'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Coins, RefreshCw } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  StatusBadge,
  SurfaceCard
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface CurrencyRow {
  id: string;
  currencyCode: string;
  symbol: string;
  exponent: number;
  isBase: boolean;
}

interface RateRow {
  id: string;
  baseCurrencyCode: string;
  quoteCurrencyCode: string;
  rateDecimal: number;
  effectiveAt: string;
  source: string;
}

export default function MulticurrencyPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [currencies, setCurrencies] = useState<CurrencyRow[]>([]);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [code, setCode] = useState('USD');
  const [symbol, setSymbol] = useState('$');
  const [exponent, setExponent] = useState('2');
  const [basePair, setBasePair] = useState('EUR');
  const [quotePair, setQuotePair] = useState('USD');
  const [rateVal, setRateVal] = useState('1.10');

  const [convAmount, setConvAmount] = useState('10000');
  const [convResult, setConvResult] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [cur, rts] = await Promise.all([
        apiRequest<CurrencyRow[]>('/api/v1/currencies'),
        apiRequest<RateRow[]>('/api/v1/currencies/rates')
      ]);
      setCurrencies(cur);
      setRates(rts);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement multi-devises.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUpsertCurrency = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/currencies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currencyCode: code.trim().toUpperCase(),
          symbol: symbol.trim(),
          exponent: Number(exponent)
        })
      });
      setFeedback({ tone: 'success', text: `Devise ${code.toUpperCase()} enregistrée.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur enregistrement devise.'
      });
    }
  };

  const handleAddRate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/currencies/rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseCurrencyCode: basePair.trim().toUpperCase(),
          quoteCurrencyCode: quotePair.trim().toUpperCase(),
          rateDecimal: Number(rateVal),
          source: 'manual'
        })
      });
      setFeedback({ tone: 'success', text: 'Taux de change daté enregistré.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur enregistrement taux.'
      });
    }
  };

  const handleConvert = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{
        convertedAmountMinor: number;
        appliedRate: number;
        fromCurrency: string;
        toCurrency: string;
      }>(
        `/api/v1/currencies/convert?amountMinor=${encodeURIComponent(convAmount)}&from=${encodeURIComponent(basePair)}&to=${encodeURIComponent(quotePair)}`
      );
      setConvResult(
        `${convAmount} ${res.fromCurrency} → ${res.convertedAmountMinor} ${res.toCurrency} (taux appliqué : ${res.appliedRate})`
      );
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Conversion impossible.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M17_MULTICURRENCY"
      requiredPermissions={['admin:view:all', 'finances:view:all']}
    >
      <PageHeader
        title="Multi-devises & Taux de change"
        subtitle="Devises secondaires configurées, taux datés et simulateur de conversion serveur."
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
            title={feedback.tone === 'danger' ? 'Erreur' : 'Multi-devises'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <SurfaceCard title="Ajouter une devise" subtitle={`${currencies.length} devise(s) active(s)`}>
            <form onSubmit={(e) => void handleUpsertCurrency(e)} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cur-iso">Code ISO</Label>
                  <Input id="cur-iso" value={code} onChange={(e) => setCode(e.target.value)} maxLength={3} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cur-sym">Symbole</Label>
                  <Input id="cur-sym" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cur-exp">Décimales</Label>
                  <Input id="cur-exp" type="number" min={0} max={4} value={exponent} onChange={(e) => setExponent(e.target.value)} />
                </div>
              </div>
              <Button type="submit">
                <Coins className="h-4 w-4" aria-hidden="true" />
                Enregistrer la devise
              </Button>
            </form>
          </SurfaceCard>

          <SurfaceCard title="Taux de change & simulation" subtitle="Calcul serveur déterministe">
            <form onSubmit={(e) => void handleAddRate(e)} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="rate-base">Devise base</Label>
                  <Input id="rate-base" value={basePair} onChange={(e) => setBasePair(e.target.value)} maxLength={3} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rate-quote">Devise cible</Label>
                  <Input id="rate-quote" value={quotePair} onChange={(e) => setQuotePair(e.target.value)} maxLength={3} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rate-val">Taux</Label>
                  <Input id="rate-val" type="number" step="0.000001" value={rateVal} onChange={(e) => setRateVal(e.target.value)} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit">Enregistrer le taux</Button>
                <Input
                  aria-label="Montant à simuler"
                  value={convAmount}
                  onChange={(e) => setConvAmount(e.target.value)}
                  className="w-28"
                />
                <Button type="button" variant="outline" onClick={() => void handleConvert()}>
                  <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                  Simuler
                </Button>
              </div>
              {convResult ? (
                <InlineAlert tone="success" title="Résultat de conversion">
                  {convResult}
                </InlineAlert>
              ) : null}
            </form>
          </SurfaceCard>
        </div>

        <SurfaceCard title={`Historique des taux (${rates.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={rates}
            rowKey={(r) => r.id}
            emptyTitle="Aucun taux de change"
            emptyDescription="Enregistrez une paire de devises pour activer la conversion serveur."
            columns={[
              {
                key: 'pair',
                header: 'Paire',
                render: (r) => (
                  <span className="font-semibold text-ink-primary tabular-nums">
                    1 {r.baseCurrencyCode} = {r.rateDecimal} {r.quoteCurrencyCode}
                  </span>
                )
              },
              {
                key: 'date',
                header: 'Effectif le',
                render: (r) => <span className="text-xs text-ink-secondary">{formatDateTime(r.effectiveAt)}</span>
              },
              {
                key: 'src',
                header: 'Source',
                render: (r) => (
                  <StatusBadge
                    tone="neutral"
                    label={r.source === 'manual' ? 'Saisie manuelle' : r.source}
                  />
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
