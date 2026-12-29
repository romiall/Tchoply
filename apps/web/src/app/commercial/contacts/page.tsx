'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Eye,
  GitMerge,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users
} from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FilterBar,
  InlineAlert,
  Input,
  Label,
  PageHeader,
  PermissionGate,
  ReasonField,
  SearchableSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  SheetContent,
  StatCard,
  StatusBadge,
  SurfaceCard,
  type SearchableOption
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { formatDateTime, getContactLifecycleMeta } from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface ContactItem {
  id: string;
  fullName: string;
  lifecycleStatus: 'prospect' | 'customer' | 'archived';
  identities: Array<{ id: string; identityType: string; normalizedValue: string }>;
  consents: Array<{ channel: string; purpose: string; status: 'unknown' | 'opt_in' | 'opt_out' }>;
  _count: { opportunities: number; orders: number };
}

interface ContactTimeline {
  id: string;
  fullName: string;
  lifecycleStatus: string;
  identities: Array<{ id: string; identityType: string; normalizedValue: string }>;
  consents: Array<{ channel: string; purpose: string; status: string }>;
  notes?: Array<{ id: string; content: string; createdAt: string }>;
  orders?: Array<{ id: string; orderNumber: string | null; status: string; createdAt: string }>;
}

export default function ContactsPage() {
  const { actor, apiRequest } = useSession();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lifecycle, setLifecycle] = useState('all');
  const [contacts, setContacts] = useState<ContactItem[]>([]);

  // Modal nouveau contact
  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [identityValue, setIdentityValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal fusion contrôlée (avec sélecteurs recherchables)
  const [mergeOpen, setMergeOpen] = useState(false);
  const [sourceContactId, setSourceContactId] = useState('');
  const [targetContactId, setTargetContactId] = useState('');
  const [mergeReason, setMergeReason] = useState('');

  // Tiroir fiche contact
  const [selectedTimeline, setSelectedTimeline] = useState<ContactTimeline | null>(null);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null
  );

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (lifecycle && lifecycle !== 'all') params.set('lifecycleStatus', lifecycle);
      const data = await apiRequest<{ items: ContactItem[] }>(
        `/api/v1/contacts?${params.toString()}`
      );
      setContacts(data.items);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de charger les contacts.'
      });
    } finally {
      setLoading(false);
    }
  }, [apiRequest, search, lifecycle]);

  useEffect(() => {
    if (actor) void loadContacts();
  }, [actor, loadContacts]);

  const contactOptions: SearchableOption[] = useMemo(
    () =>
      contacts.map((c) => ({
        value: c.id,
        label: c.fullName,
        description: c.identities.map((i) => i.normalizedValue).join(' · ') || 'Sans numéro',
        badge: getContactLifecycleMeta(c.lifecycleStatus).label
      })),
    [contacts]
  );

  const metrics = useMemo(() => {
    const prospects = contacts.filter((c) => c.lifecycleStatus === 'prospect').length;
    const customers = contacts.filter((c) => c.lifecycleStatus === 'customer').length;
    const optedOut = contacts.filter((c) => c.consents.some((x) => x.status === 'opt_out')).length;
    return { total: contacts.length, prospects, customers, optedOut };
  }, [contacts]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          identityType: 'phone',
          identityValue
        })
      });
      setFullName('');
      setIdentityValue('');
      setCreateOpen(false);
      setFeedback({ tone: 'success', text: 'Contact créé avec numéro normalisé.' });
      await loadContacts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de création du contact.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMerge = async (e: FormEvent) => {
    e.preventDefault();
    if (!sourceContactId || !targetContactId || sourceContactId === targetContactId) {
      setFeedback({
        tone: 'danger',
        text: 'Sélectionnez deux fiches contact distinctes à fusionner.'
      });
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const merged = await apiRequest<{
        optOutPreserved: boolean;
        mergedIdentitiesCount: number;
      }>('/api/v1/contacts/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceContactId,
          targetContactId,
          reason: mergeReason
        })
      });
      setSourceContactId('');
      setTargetContactId('');
      setMergeReason('');
      setMergeOpen(false);
      setFeedback({
        tone: 'success',
        text: `Fusion effectuée (${merged.mergedIdentitiesCount} alias conservé(s)${merged.optOutPreserved ? ', opt-out prioritaire maintenu' : ''}).`
      });
      await loadContacts();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec de la fusion.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openTimeline = async (contact: ContactItem) => {
    try {
      const data = await apiRequest<ContactTimeline>(`/api/v1/contacts/${contact.id}/timeline`);
      setSelectedTimeline(data);
    } catch {
      setSelectedTimeline({
        id: contact.id,
        fullName: contact.fullName,
        lifecycleStatus: contact.lifecycleStatus,
        identities: contact.identities,
        consents: contact.consents
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M03"
      requiredPermissions={['crm:view:all', 'crm:view:assigned_only']}
    >
      <PageHeader
        title="Contacts"
        subtitle="Fiches prospects et clients, coordonnées normalisées, consentements et rapprochement des doublons."
        actions={
          <>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['crm:assign:all']}>
              <Button variant="outline" onClick={() => setMergeOpen(true)}>
                <GitMerge className="h-4 w-4" aria-hidden="true" />
                Fusionner des doublons
              </Button>
            </PermissionGate>
            <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['crm:create:all']}>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouveau contact
              </Button>
            </PermissionGate>
          </>
        }
      />

      <div className="space-y-5">
        {feedback ? (
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'success' ? 'Opération enregistrée' : 'Action impossible'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Contacts affichés" value={metrics.total} loading={loading} icon={<Users className="h-4 w-4" />} />
          <StatCard label="Prospects" value={metrics.prospects} loading={loading} icon={<UserPlus className="h-4 w-4" />} />
          <StatCard label="Clients" value={metrics.customers} loading={loading} icon={<Users className="h-4 w-4" />} />
          <StatCard label="Désinscrits (Opt-out)" value={metrics.optedOut} loading={loading} icon={<Phone className="h-4 w-4" />} />
        </div>

        <FilterBar>
          <div className="relative flex-1 min-w-[14rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              placeholder="Rechercher par nom ou numéro…"
              aria-label="Rechercher un contact"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadContacts();
              }}
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-48">
            <Select value={lifecycle} onValueChange={setLifecycle}>
              <SelectTrigger aria-label="Filtrer par cycle de vie">
                <SelectValue placeholder="Tous les cycles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les cycles</SelectItem>
                <SelectItem value="prospect">Prospects</SelectItem>
                <SelectItem value="customer">Clients</SelectItem>
                <SelectItem value="archived">Archivés</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadContacts()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Filtrer
          </Button>
        </FilterBar>

        <SurfaceCard noPadding>
          <DataTable
            loading={loading}
            rows={contacts}
            rowKey={(c) => c.id}
            emptyTitle="Aucun contact trouvé"
            emptyDescription="Créez une première fiche contact ou ajustez vos filtres."
            emptyAction={
              <PermissionGate actorPermissions={actor?.permissions ?? []} anyOf={['crm:create:all']}>
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Nouveau contact
                </Button>
              </PermissionGate>
            }
            columns={[
              {
                key: 'name',
                header: 'Contact',
                render: (c) => <span className="font-semibold text-ink-primary">{c.fullName}</span>
              },
              {
                key: 'identities',
                header: 'Coordonnées',
                render: (c) => (
                  <span className="text-ink-secondary tabular-nums">
                    {c.identities.map((i) => i.normalizedValue).join(' · ') || '—'}
                  </span>
                )
              },
              {
                key: 'lifecycle',
                header: 'Statut',
                render: (c) => {
                  const meta = getContactLifecycleMeta(c.lifecycleStatus);
                  return <StatusBadge tone={meta.tone} label={meta.label} />;
                }
              },
              {
                key: 'consent',
                header: 'Consentement',
                render: (c) => {
                  const hasOptOut = c.consents.some((x) => x.status === 'opt_out');
                  return hasOptOut ? (
                    <StatusBadge tone="danger" label="Opt-out actif" />
                  ) : (
                    <StatusBadge tone="neutral" label="Autorisé" />
                  );
                }
              },
              {
                key: 'orders',
                header: 'Commandes',
                align: 'right',
                numeric: true,
                render: (c) => <span className="font-medium">{c._count.orders}</span>
              },
              {
                key: 'actions',
                header: 'Fiche',
                align: 'right',
                render: (c) => (
                  <Button variant="ghost" size="sm" onClick={() => void openTimeline(c)}>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Consulter
                  </Button>
                )
              }
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Modal création de contact */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau contact</DialogTitle>
            <DialogDescription>
              Le numéro est normalisé automatiquement selon l’indicatif configuré sur votre instance.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="contact-name">Nom ou raison sociale *</Label>
              <Input
                id="contact-name"
                required
                placeholder="Ex. Aminata Diallo"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-phone">Numéro de téléphone *</Label>
              <Input
                id="contact-phone"
                required
                placeholder="Ex. 6 99 00 00 00"
                value={identityValue}
                onChange={(e) => setIdentityValue(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Créer le contact
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal fusion contrôlée de doublons (sélecteurs recherchables, zéro UUID) */}
      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Fusionner deux contacts doublons</DialogTitle>
            <DialogDescription>
              Les coordonnées, conversations et commandes de la fiche absorbée sont transférées sans perte. Tout opt-out présent sur l’une des fiches prévaut obligatoirement.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleMerge(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="merge-source">Fiche source (sera absorbée) *</Label>
              <SearchableSelect
                id="merge-source"
                options={contactOptions.filter((o) => o.value !== targetContactId)}
                value={sourceContactId}
                onChange={setSourceContactId}
                placeholder="Choisir la fiche en doublon…"
                searchPlaceholder="Rechercher par nom ou téléphone…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="merge-target">Fiche cible (sera conservée) *</Label>
              <SearchableSelect
                id="merge-target"
                options={contactOptions.filter((o) => o.value !== sourceContactId)}
                value={targetContactId}
                onChange={setTargetContactId}
                placeholder="Choisir la fiche principale…"
                searchPlaceholder="Rechercher par nom ou téléphone…"
              />
            </div>
            <ReasonField
              id="merge-reason"
              label="Motif de la fusion"
              value={mergeReason}
              onChange={setMergeReason}
              placeholder="Ex. Même client identifié par numéro WhatsApp et historique commande…"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMergeOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={submitting}>
                Confirmer la fusion
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Tiroir fiche contact */}
      <Dialog
        open={Boolean(selectedTimeline)}
        onOpenChange={(open) => {
          if (!open) setSelectedTimeline(null);
        }}
      >
        <SheetContent side="right" className="max-w-md p-0">
          {selectedTimeline ? (
            <div className="flex h-full flex-col">
              <div className="border-b border-line-subtle px-5 py-4 pr-12">
                <DialogTitle>{selectedTimeline.fullName}</DialogTitle>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <StatusBadge
                    tone={getContactLifecycleMeta(selectedTimeline.lifecycleStatus).tone}
                    label={getContactLifecycleMeta(selectedTimeline.lifecycleStatus).label}
                  />
                  {selectedTimeline.consents.some((c) => c.status === 'opt_out') ? (
                    <StatusBadge tone="danger" label="Opt-out actif" />
                  ) : null}
                </div>
              </div>
              <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Identités rattachées
                  </h3>
                  <ul className="mt-2 space-y-1.5">
                    {selectedTimeline.identities.map((idItem) => (
                      <li
                        key={idItem.id}
                        className="rounded-md border border-line-subtle bg-surface-subtle px-3 py-2 tabular-nums"
                      >
                        {idItem.normalizedValue}
                      </li>
                    ))}
                  </ul>
                </div>

                {selectedTimeline.orders && selectedTimeline.orders.length > 0 ? (
                  <>
                    <Separator />
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Commandes récentes
                      </h3>
                      <div className="mt-2 space-y-2">
                        {selectedTimeline.orders.slice(0, 5).map((ord) => (
                          <div
                            key={ord.id}
                            className="flex items-center justify-between rounded-md border border-line-subtle px-3 py-2 text-xs"
                          >
                            <span className="font-medium text-ink-primary">
                              {ord.orderNumber ?? 'Brouillon'}
                            </span>
                            <span className="text-ink-secondary">{formatDateTime(ord.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : null}

                {selectedTimeline.notes && selectedTimeline.notes.length > 0 ? (
                  <>
                    <Separator />
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Notes internes
                      </h3>
                      <div className="mt-2 space-y-2">
                        {selectedTimeline.notes.map((n) => (
                          <div
                            key={n.id}
                            className="rounded-md border border-line-subtle bg-surface-subtle p-3 text-xs"
                          >
                            <p className="text-ink-primary">{n.content}</p>
                            <p className="mt-1 text-[11px] text-ink-muted">
                              {formatDateTime(n.createdAt)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Dialog>
    </BackofficeFrame>
  );
}
