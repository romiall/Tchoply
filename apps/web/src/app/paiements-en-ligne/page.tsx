'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Link2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  InlineAlert,
  Input,
  Label,
  MoneyValue,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface GatewayConfig {
  id: string;
  code: string;
  provider: 'generic_webhook' | 'stripe' | 'paystack' | 'flutterwave' | 'cinetpay' | 'stub';
  displayName: string;
  apiBaseUrl: string | null;
  secretRef: string;
  webhookSecretRef: string;
  supportedCurrencies: string[];
  isDefault: boolean;
  status: 'active' | 'archived';
  secretConfigured: boolean;
  webhookSecretConfigured: boolean;
}

interface PaymentLinkRow {
  id: string;
  token: string;
  orderId: string;
  checkoutUrl: string;
  amountMinor: number;
  currencyCode: string;
  status: 'pending' | 'paid' | 'expired' | 'failed' | 'cancelled';
  expiresAt: string;
  paidAt: string | null;
  gateway: { code: string; displayName: string; provider: string };
}

interface OrderOption {
  id: string;
  orderNumber: string | null;
  totalMinor: number;
  currencyCode: string;
  status: string;
}

function linkStatusMeta(status: PaymentLinkRow['status']): { label: string; tone: StatusTone } {
  switch (status) {
    case 'paid':
      return { label: 'Payé (vérifié)', tone: 'success' };
    case 'pending':
      return { label: 'En attente', tone: 'info' };
    case 'failed':
      return { label: 'Échoué', tone: 'danger' };
    case 'expired':
      return { label: 'Expiré', tone: 'warning' };
    default:
      return { label: 'Annulé', tone: 'neutral' };
  }
}

export default function PaymentGatewaysPage() {
  const { actor, bootstrap, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [configs, setConfigs] = useState<GatewayConfig[]>([]);
  const [links, setLinks] = useState<PaymentLinkRow[]>([]);
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const [gwCode, setGwCode] = useState('gateway_main');
  const [gwProvider, setGwProvider] = useState<GatewayConfig['provider']>('generic_webhook');
  const [gwName, setGwName] = useState('Passerelle Paiement Principale');
  const [gwSecretRef, setGwSecretRef] = useState('PAYMENT_API_KEY');
  const [gwWebhookRef, setGwWebhookRef] = useState('PAYMENT_WEBHOOK_SECRET');
  const [gwDefault, setGwDefault] = useState(true);

  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedGatewayCode, setSelectedGatewayCode] = useState('');
  const [expiresHours, setExpiresHours] = useState('24');

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [cfgs, lnks, ords] = await Promise.all([
        apiRequest<GatewayConfig[]>('/api/v1/payment-gateways/configs'),
        apiRequest<PaymentLinkRow[]>('/api/v1/payment-gateways/links'),
        apiRequest<{ items: OrderOption[] }>('/api/v1/orders?pageSize=50')
      ]);
      setConfigs(cfgs);
      setLinks(lnks);
      const eligible = ords.items.filter((o) => o.status !== 'cancelled');
      setOrders(eligible);
      if (eligible[0]) setSelectedOrderId((prev) => prev || eligible[0]!.id);
      if (cfgs[0]) setSelectedGatewayCode((prev) => prev || cfgs[0]!.code);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur chargement connecteurs paiement.'
      });
    } finally {
      setLoading(false);
    }
  }, [actor, apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveGateway = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/v1/payment-gateways/configs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: gwCode.trim(),
          provider: gwProvider,
          displayName: gwName.trim(),
          secretRef: gwSecretRef.trim(),
          webhookSecretRef: gwWebhookRef.trim(),
          isDefault: gwDefault
        })
      });
      setFeedback({ tone: 'success', text: `Passerelle ${gwCode} enregistrée (secrets par référence ENV).` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur enregistrement passerelle.'
      });
    }
  };

  const handleCreateLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId) return;
    setFeedback(null);
    try {
      const created = await apiRequest<PaymentLinkRow>('/api/v1/payment-gateways/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: selectedOrderId,
          gatewayCode: selectedGatewayCode || undefined,
          expiresInHours: Number(expiresHours) || 24
        })
      });
      setFeedback({
        tone: 'success',
        text: `Lien de règlement généré : ${created.checkoutUrl}`
      });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de créer le lien de règlement.'
      });
    }
  };

  const handleCancelLink = async (id: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/payment-gateways/links/${id}/cancel`, { method: 'POST' });
      setFeedback({ tone: 'info', text: 'Lien de paiement annulé.' });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Erreur annulation du lien.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M12_PAYMENT_GATEWAYS"
      requiredPermissions={['payments:gateways:manage', 'finances:view:all']}
    >
      <PageHeader
        title="Paiements en ligne & Webhooks signés"
        subtitle="Connecteurs de paiement configurables (HMAC-SHA256) et liens de règlement reliés aux commandes."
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
            title="Connecteurs de paiement"
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <SurfaceCard title="Configurer une passerelle" subtitle="Aucun secret brut stocké en base — variables ENV uniquement">
            <form onSubmit={(e) => void handleSaveGateway(e)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gw-code">Code</Label>
                  <Input id="gw-code" value={gwCode} onChange={(e) => setGwCode(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gw-prov">Fournisseur</Label>
                  <select
                    id="gw-prov"
                    value={gwProvider}
                    onChange={(e) => setGwProvider(e.target.value as GatewayConfig['provider'])}
                    className="flex h-9 w-full rounded-md border border-line-default bg-surface px-3 text-sm"
                  >
                    <option value="generic_webhook">Webhook HMAC générique</option>
                    <option value="stripe">Stripe</option>
                    <option value="paystack">Paystack</option>
                    <option value="flutterwave">Flutterwave</option>
                    <option value="cinetpay">CinetPay</option>
                    <option value="stub">Simulateur (test)</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="gw-name">Libellé affiché</Label>
                <Input id="gw-name" value={gwName} onChange={(e) => setGwName(e.target.value)} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gw-sec">Ref. ENV Clé API</Label>
                  <Input id="gw-sec" value={gwSecretRef} onChange={(e) => setGwSecretRef(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gw-wh">Ref. ENV Secret Webhook</Label>
                  <Input id="gw-wh" value={gwWebhookRef} onChange={(e) => setGwWebhookRef(e.target.value)} required />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={gwDefault}
                  onChange={(e) => setGwDefault(e.target.checked)}
                />
                Définir comme passerelle par défaut
              </label>
              <Button type="submit">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Enregistrer la passerelle
              </Button>
            </form>
          </SurfaceCard>

          <SurfaceCard title="Générer un lien de règlement" subtitle="Solde restant dû calculé côté serveur">
            <form onSubmit={(e) => void handleCreateLink(e)} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="pl-order">Commande</Label>
                <select
                  id="pl-order"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-line-default bg-surface px-3 text-sm"
                >
                  {orders.length === 0 ? <option value="">Aucune commande éligible</option> : null}
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber ?? o.id.slice(0, 8)} ({o.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="pl-gw">Passerelle</Label>
                  <select
                    id="pl-gw"
                    value={selectedGatewayCode}
                    onChange={(e) => setSelectedGatewayCode(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-line-default bg-surface px-3 text-sm"
                  >
                    {configs.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.displayName} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pl-exp">Validité (heures)</Label>
                  <Input
                    id="pl-exp"
                    type="number"
                    min={1}
                    max={168}
                    value={expiresHours}
                    onChange={(e) => setExpiresHours(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" disabled={!selectedOrderId || configs.length === 0}>
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Créer le lien de paiement
              </Button>
            </form>

            {configs.length > 0 ? (
              <div className="mt-4 space-y-1.5 border-t border-line-subtle pt-3">
                <p className="text-xs font-medium text-ink-secondary">Passerelles actives & endpoints webhook :</p>
                {configs.map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="font-mono text-ink-primary">/webhooks/payments/{c.code}</span>
                    <StatusBadge
                      tone={c.webhookSecretConfigured ? 'success' : 'warning'}
                      label={c.webhookSecretConfigured ? 'Secret ENV prêt' : `ENV ${c.webhookSecretRef} absent`}
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </SurfaceCard>
        </div>

        <SurfaceCard title={`Liens de paiement générés (${links.length})`} noPadding>
          <DataTable
            loading={loading}
            rows={links}
            rowKey={(r) => r.id}
            emptyTitle="Aucun lien de paiement"
            emptyDescription="Générez un lien pour une commande confirmée afin d’encaisser automatiquement par webhook signé."
            columns={[
              {
                key: 'token',
                header: 'Lien / Passerelle',
                render: (r) => (
                  <div>
                    <div className="font-mono text-xs text-ink-primary">{r.checkoutUrl}</div>
                    <div className="text-xs text-ink-secondary flex items-center gap-1">
                      <CreditCard className="h-3 w-3" aria-hidden="true" />
                      {r.gateway.displayName}
                    </div>
                  </div>
                )
              },
              {
                key: 'amount',
                header: 'Montant',
                render: (r) => (
                  <MoneyValue
                    amountMinor={r.amountMinor}
                    currencySymbol={r.currencyCode}
                    exponent={bootstrap.currencyExponent}
                  />
                )
              },
              {
                key: 'status',
                header: 'Statut',
                render: (r) => {
                  const meta = linkStatusMeta(r.status);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'dates',
                header: 'Expiration / Paiement',
                render: (r) => (
                  <span className="text-xs text-ink-secondary">
                    {r.paidAt ? `Payé le ${formatDateTime(r.paidAt)}` : `Expire le ${formatDateTime(r.expiresAt)}`}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Action',
                render: (r) =>
                  r.status === 'pending' ? (
                    <Button size="sm" variant="outline" onClick={() => void handleCancelLink(r.id)}>
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Annuler
                    </Button>
                  ) : null
              }
            ]}
          />
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
