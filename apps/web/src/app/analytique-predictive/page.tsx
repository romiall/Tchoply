'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Flame, Plus, RefreshCw, TrendingUp } from 'lucide-react';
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
import { useSession } from '@/lib/session-provider';

interface AdRoiRow {
  sourceCode: string;
  spendMinor: number;
  impressions: number;
  clicks: number;
  ctrPct: number;
  leadsCount: number;
  convertedOrdersCount: number;
  verifiedRevenueMinor: number;
  roas: number | null;
  cacMinor: number | null;
  conversionRatePct: number;
}

interface StockForecastRow {
  variantId: string;
  sku: string;
  productName: string;
  locationName: string;
  availableQty: number;
  avgDailyVelocity: number;
  daysUntilStockout: number | null;
  riskLevel: 'critical' | 'warning' | 'healthy';
  recommendedReorderQty: number;
}

interface LeadScoreRow {
  contactId: string;
  fullName: string;
  lifecycleStatus: string;
  score: number;
  tier: 'hot' | 'warm' | 'cold';
  recommendedAction: string;
}

function riskBadge(level: StockForecastRow['riskLevel']): { label: string; tone: StatusTone } {
  if (level === 'critical') return { label: 'Critique ≤ 7 j', tone: 'danger' };
  if (level === 'warning') return { label: 'Vigilance ≤ 14 j', tone: 'warning' };
  return { label: 'Sain', tone: 'success' };
}

function tierBadge(tier: LeadScoreRow['tier']): { label: string; tone: StatusTone } {
  if (tier === 'hot') return { label: 'Chaud', tone: 'danger' };
  if (tier === 'warm') return { label: 'Tiède', tone: 'warning' };
  return { label: 'Froid', tone: 'neutral' };
}

export default function PredictiveAnalyticsPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [adRoi, setAdRoi] = useState<{ totals: AdRoiRow; bySource: AdRoiRow[] } | null>(null);
  const [stockForecast, setStockForecast] = useState<{
    criticalCount: number;
    warningCount: number;
    items: StockForecastRow[];
  } | null>(null);
  const [leadScores, setLeadScores] = useState<{
    hotCount: number;
    warmCount: number;
    items: LeadScoreRow[];
  } | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [sourceCode, setSourceCode] = useState('meta_ads');
  const [campaignId, setCampaignId] = useState('CMP-2026-01');
  const [campaignName, setCampaignName] = useState('Campagne Acquisition');
  const [spendMajor, setSpendMajor] = useState('1000');
  const [impressions, setImpressions] = useState('25000');
  const [clicks, setClicks] = useState('620');

  const factor = 10 ** Math.max(0, bootstrap.currencyExponent);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [roi, stocks, leads] = await Promise.all([
        apiRequest<{ totals: AdRoiRow; bySource: AdRoiRow[] }>('/api/v1/predictive/ad-roi?days=30'),
        apiRequest<{ criticalCount: number; warningCount: number; items: StockForecastRow[] }>(
          '/api/v1/predictive/stock-forecasts?windowDays=30&targetCoverageDays=30'
        ),
        apiRequest<{ hotCount: number; warmCount: number; items: LeadScoreRow[] }>(
          '/api/v1/predictive/lead-scores?limit=50'
        )
      ]);
      setAdRoi(roi);
      setStockForecast(stocks);
      setLeadScores(leads);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement analytique prédictive.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRecordSpend = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const now = new Date();
    const start = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    try {
      await apiRequest('/api/v1/predictive/ad-spends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCode: sourceCode.trim(),
          externalCampaignId: campaignId.trim(),
          campaignName: campaignName.trim(),
          periodStart: start.toISOString(),
          periodEnd: now.toISOString(),
          spendMinor: Math.round(Number(spendMajor) * factor),
          impressions: Number(impressions) || 0,
          clicks: Number(clicks) || 0
        })
      });
      setFeedback({ tone: 'success', text: 'Dépense publicitaire enregistrée et attribuée.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec enregistrement dépense.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M13_PREDICTIVE_ANALYTICS"
      requiredPermissions={['analytics:predictive:view', 'reporting:view:all']}
    >
      <PageHeader
        title="ROI Publicitaire & Intelligence Prédictive"
        subtitle="Attribution ROAS/CAC sur paiements vérifiés, prévisions de rupture stock et scoring prospects 0–100."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </Button>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert tone={feedback.tone} title="Analytique prédictive" onDismiss={() => setFeedback(null)}>
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="ROAS global (30 j)"
            value={adRoi?.totals.roas !== null && adRoi?.totals.roas !== undefined ? `${adRoi.totals.roas}x` : '—'}
            loading={loading}
            badge={<StatusBadge tone="success" label="30 j" />}
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <StatCard
            label="CA vérifié attribué"
            loading={loading}
            value={
              <MoneyValue
                amountMinor={adRoi?.totals.verifiedRevenueMinor ?? 0}
                currencySymbol={bootstrap.currencySymbol}
                exponent={bootstrap.currencyExponent}
              />
            }
          />
          <StatCard
            label="Stocks critiques (≤ 7 j)"
            value={stockForecast?.criticalCount ?? 0}
            loading={loading}
            badge={
              <StatusBadge
                tone={(stockForecast?.criticalCount ?? 0) > 0 ? 'danger' : 'success'}
                label={(stockForecast?.criticalCount ?? 0) > 0 ? 'Urgent' : 'Sain'}
              />
            }
            icon={<AlertTriangle className="h-4 w-4" />}
          />
          <StatCard
            label="Prospects chauds (≥ 70)"
            value={leadScores?.hotCount ?? 0}
            loading={loading}
            badge={<StatusBadge tone="info" label="Prioritaire" />}
            icon={<Flame className="h-4 w-4" />}
          />
        </div>

        <SurfaceCard title="Saisir une dépense publicitaire (30 derniers jours)" subtitle="Reliée aux sources d’acquisition CRM">
          <form onSubmit={(e) => void handleRecordSpend(e)} className="grid gap-3 md:grid-cols-3 lg:grid-cols-6 items-end">
            <div className="space-y-1">
              <Label htmlFor="ad-src">Code source</Label>
              <Input id="ad-src" value={sourceCode} onChange={(e) => setSourceCode(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ad-cid">ID Campagne</Label>
              <Input id="ad-cid" value={campaignId} onChange={(e) => setCampaignId(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ad-name">Nom</Label>
              <Input id="ad-name" value={campaignName} onChange={(e) => setCampaignName(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ad-spend">Dépense ({bootstrap.currencyCode})</Label>
              <Input id="ad-spend" type="number" min={0} step="0.01" value={spendMajor} onChange={(e) => setSpendMajor(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ad-imp">Impressions / Clics</Label>
              <div className="flex gap-1.5">
                <Input id="ad-imp" type="number" min={0} value={impressions} onChange={(e) => setImpressions(e.target.value)} />
                <Input aria-label="Clics" type="number" min={0} value={clicks} onChange={(e) => setClicks(e.target.value)} />
              </div>
            </div>
            <Button type="submit">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Enregistrer
            </Button>
          </form>
        </SurfaceCard>

        <SurfaceCard title="Attribution ROI par source publicitaire" noPadding>
          <DataTable
            loading={loading}
            rows={adRoi?.bySource ?? []}
            rowKey={(r) => r.sourceCode}
            emptyTitle="Aucune donnée d’attribution"
            emptyDescription="Saisissez une dépense publicitaire ou qualifiez des contacts avec une source d’acquisition."
            columns={[
              { key: 'src', header: 'Source', render: (r) => <span className="font-mono font-semibold">{r.sourceCode}</span> },
              {
                key: 'spend',
                header: 'Dépense',
                render: (r) => (
                  <MoneyValue amountMinor={r.spendMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
                )
              },
              { key: 'leads', header: 'Prospects / Cmdes', render: (r) => `${r.leadsCount} / ${r.convertedOrdersCount} (${r.conversionRatePct}%)` },
              {
                key: 'rev',
                header: 'CA vérifié',
                render: (r) => (
                  <MoneyValue amountMinor={r.verifiedRevenueMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
                )
              },
              { key: 'roas', header: 'ROAS', render: (r) => (r.roas !== null ? `${r.roas}x` : '—') },
              {
                key: 'cac',
                header: 'CAC',
                render: (r) =>
                  r.cacMinor !== null ? (
                    <MoneyValue amountMinor={r.cacMinor} currencySymbol={bootstrap.currencySymbol} exponent={bootstrap.currencyExponent} />
                  ) : (
                    '—'
                  )
              }
            ]}
          />
        </SurfaceCard>

        <div className="grid gap-4 lg:grid-cols-2">
          <SurfaceCard title="Prévisions de rupture stock (couverture cible 30 j)" noPadding>
            <DataTable
              loading={loading}
              rows={(stockForecast?.items ?? []).slice(0, 20)}
              rowKey={(r) => `${r.variantId}-${r.locationName}`}
              emptyTitle="Aucun stock analysé"
              emptyDescription="Les soldes et mouvements de sortie alimentent automatiquement la prévision."
              columns={[
                {
                  key: 'prod',
                  header: 'Article',
                  render: (r) => (
                    <div>
                      <div className="font-medium text-ink-primary">{r.productName}</div>
                      <div className="text-xs text-ink-secondary">{r.sku} · {r.locationName}</div>
                    </div>
                  )
                },
                { key: 'avail', header: 'Dispo / Vélocité', render: (r) => `${r.availableQty} (${r.avgDailyVelocity}/j)` },
                {
                  key: 'risk',
                  header: 'Risque',
                  render: (r) => {
                    const b = riskBadge(r.riskLevel);
                    return (
                      <div>
                        <StatusBadge tone={b.tone} label={b.label} />
                        <div className="text-[11px] text-ink-muted">
                          {r.daysUntilStockout !== null ? `${r.daysUntilStockout} j restants` : 'Rotation nulle'}
                        </div>
                      </div>
                    );
                  }
                },
                {
                  key: 'reord',
                  header: 'Réappro conseillée',
                  render: (r) => <span className="font-semibold tabular-nums">{r.recommendedReorderQty}</span>
                }
              ]}
            />
          </SurfaceCard>

          <SurfaceCard title="Scoring prospects prioritaire (0–100)" noPadding>
            <DataTable
              loading={loading}
              rows={(leadScores?.items ?? []).slice(0, 20)}
              rowKey={(r) => r.contactId}
              emptyTitle="Aucun prospect évalué"
              emptyDescription="Créez des contacts et opportunités CRM pour générer le scoring explicable."
              columns={[
                { key: 'name', header: 'Contact', render: (r) => <span className="font-medium">{r.fullName}</span> },
                {
                  key: 'score',
                  header: 'Score',
                  render: (r) => {
                    const b = tierBadge(r.tier);
                    return (
                      <div className="flex items-center gap-2">
                        <span className="font-bold tabular-nums">{r.score}/100</span>
                        <StatusBadge tone={b.tone} label={b.label} />
                      </div>
                    );
                  }
                },
                { key: 'action', header: 'Action recommandée', render: (r) => <span className="text-xs text-ink-secondary">{r.recommendedAction}</span> }
              ]}
            />
          </SurfaceCard>
        </div>
      </div>
    </BackofficeFrame>
  );
}
