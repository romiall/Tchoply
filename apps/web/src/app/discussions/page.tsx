'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bot,
  Clock,
  Info,
  Lock,
  MessageSquare,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  StickyNote,
  UserCheck,
  Wifi,
  WifiOff
} from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  Button,
  Dialog,
  DialogTitle,
  EmptyState,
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
  Separator,
  SheetContent,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  cn
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import {
  formatDateTime,
  formatMessageStatusLabel,
  formatMessageTypeLabel,
  formatPriorityLabel,
  getContactLifecycleMeta,
  getConversationControlMeta,
  getConversationCycleMeta
} from '@/lib/formatters';
import { useSession } from '@/lib/session-provider';

interface ConversationSummary {
  id: string;
  contactId: string;
  cycleStatus: 'new' | 'open' | 'waiting' | 'resolved' | 'closed';
  controlMode: 'ai_active' | 'human_active' | 'ai_paused';
  controlVersion: number;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assignedToId: string | null;
  lastInboundAt: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  isWithin24hWindow: boolean;
}

interface ConversationMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  origin: 'customer' | 'human' | 'ai' | 'automation' | 'system';
  messageType: 'text' | 'audio' | 'image' | 'document' | 'template' | 'interactive';
  bodyText: string | null;
  templateName: string | null;
  currentStatus: string;
  transcriptionText: string | null;
  transcriptionStatus: 'none' | 'pending' | 'completed' | 'fallback' | 'failed';
  createdAt: string;
}

interface ConversationNote {
  id: string;
  authorId: string;
  content: string;
  createdAt: string;
}

interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
  notes: ConversationNote[];
}

interface WhatsAppTemplateItem {
  id: string;
  name: string;
  languageCode: string;
  category: string;
  status: 'pending' | 'approved' | 'rejected' | 'paused';
  bodyPreview: string;
}

interface ContactBasic {
  id: string;
  fullName: string;
  lifecycleStatus: string;
  identities: Array<{ normalizedValue: string }>;
  consents: Array<{ status: string }>;
  _count?: { orders: number; opportunities: number };
}

function originLabel(origin: ConversationMessage['origin']): string {
  switch (origin) {
    case 'customer':
      return 'Client';
    case 'human':
      return 'Opérateur';
    case 'ai':
      return 'Assistant IA';
    case 'automation':
      return 'Automatisation';
    default:
      return 'Système';
  }
}

export default function DiscussionsPage() {
  const { actor, apiBaseUrl, apiRequest } = useSession();
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [cycleFilter, setCycleFilter] = useState('all');
  const [controlFilter, setControlFilter] = useState('all');

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [contactsById, setContactsById] = useState<Record<string, ContactBasic>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [templates, setTemplates] = useState<WhatsAppTemplateItem[]>([]);
  const [sseState, setSseState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const lastEventIdRef = useRef<string | undefined>(undefined);

  const [composerTab, setComposerTab] = useState<'reply' | 'note'>('reply');
  const [replyText, setReplyText] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [noteText, setNoteText] = useState('');
  const [sending, setSending] = useState(false);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);
  const [internalSuggestion, setInternalSuggestion] = useState<{
    kind: string;
    suggestedText: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger' | 'info';
    text: string;
  } | null>(null);

  const loadConversations = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams();
      if (cycleFilter && cycleFilter !== 'all') params.set('cycleStatus', cycleFilter);
      if (controlFilter && controlFilter !== 'all') params.set('controlMode', controlFilter);
      const items = await apiRequest<ConversationSummary[]>(
        `/api/v1/conversations?${params.toString()}`
      );
      setConversations(items);
    } finally {
      setLoadingList(false);
    }
  }, [apiRequest, cycleFilter, controlFilter]);

  const loadDetail = useCallback(
    async (convId: string) => {
      setLoadingDetail(true);
      try {
        const data = await apiRequest<ConversationDetail>(`/api/v1/conversations/${convId}`);
        setDetail(data);
      } finally {
        setLoadingDetail(false);
      }
    },
    [apiRequest]
  );

  useEffect(() => {
    if (!actor) return;
    void loadConversations();
    void apiRequest<WhatsAppTemplateItem[]>('/api/v1/whatsapp/templates')
      .then((list) => setTemplates(list.filter((t) => t.status === 'approved')))
      .catch(() => setTemplates([]));
    void apiRequest<{ items: ContactBasic[] }>('/api/v1/contacts?pageSize=100')
      .then((res) => {
        const map: Record<string, ContactBasic> = {};
        for (const c of res.items) map[c.id] = c;
        setContactsById(map);
      })
      .catch(() => undefined);
  }, [actor, loadConversations, apiRequest]);

  useEffect(() => {
    if (actor && selectedId) {
      setInternalSuggestion(null);
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [actor, selectedId, loadDetail]);

  // Flux temps réel SSE filtré RBAC avec rattrapage REST (ADR-0010, US-08.03)
  useEffect(() => {
    if (!actor || typeof EventSource === 'undefined') return;
    setSseState('connecting');
    const es = new EventSource(`${apiBaseUrl}/api/v1/events/stream`, { withCredentials: true });

    es.onopen = () => setSseState('connected');
    es.onerror = () => setSseState('reconnecting');

    const handleRealtimeEvent = (evt: MessageEvent) => {
      if (evt.lastEventId) lastEventIdRef.current = evt.lastEventId;
      void loadConversations();
      if (selectedId) void loadDetail(selectedId);
    };

    es.addEventListener('conversation.message_received', handleRealtimeEvent);
    es.addEventListener('conversation.message_sent', handleRealtimeEvent);
    es.addEventListener('conversation.control_changed', handleRealtimeEvent);

    return () => {
      es.close();
    };
  }, [actor, apiBaseUrl, loadConversations, loadDetail, selectedId]);

  const getContactLabel = useCallback(
    (contactId: string): string => {
      const contact = contactsById[contactId];
      return contact ? contact.fullName : 'Client WhatsApp';
    },
    [contactsById]
  );

  const getContactPhone = useCallback(
    (contactId: string): string => {
      const contact = contactsById[contactId];
      return contact?.identities[0]?.normalizedValue ?? '';
    },
    [contactsById]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const name = getContactLabel(conv.contactId).toLowerCase();
      const phone = getContactPhone(conv.contactId).toLowerCase();
      return name.includes(q) || phone.includes(q);
    });
  }, [conversations, searchQuery, getContactLabel, getContactPhone]);

  const handleCatchUp = async () => {
    const query = lastEventIdRef.current
      ? `?afterEventId=${encodeURIComponent(lastEventIdRef.current)}`
      : '';
    const res = await apiRequest<{ events: Array<{ eventId: string }> }>(
      `/api/v1/events/catch-up${query}`
    );
    if (res.events.length > 0) {
      lastEventIdRef.current = res.events[res.events.length - 1]?.eventId;
    }
    await loadConversations();
    if (selectedId) await loadDetail(selectedId);
    setFeedback({
      tone: 'info',
      text: `Synchronisation effectuée (${res.events.length} événement(s) rattrapé(s)).`
    });
  };

  const handleControlAction = async (action: 'takeover' | 'pause-ai' | 'resume-ai') => {
    if (!detail) return;
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/conversations/${detail.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      await loadConversations();
      await loadDetail(detail.id);
      setFeedback({
        tone: 'success',
        text:
          action === 'takeover'
            ? 'Prise en charge humaine activée : les réponses IA en cours sont immédiatement annulées.'
            : action === 'pause-ai'
              ? 'Assistant IA mis en pause sur cette conversation.'
              : 'Assistant IA réactivé explicitement.'
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec du changement de mode.'
      });
    }
  };

  const handleCycleChange = async (cycleStatus: ConversationSummary['cycleStatus']) => {
    if (!detail) return;
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/conversations/${detail.id}/cycle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cycleStatus })
      });
      await loadConversations();
      await loadDetail(detail.id);
      setFeedback({
        tone: 'success',
        text: `Statut mis à jour : ${getConversationCycleMeta(cycleStatus).label}. Le mode IA reste inchangé.`
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Mise à jour du statut refusée.'
      });
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setFeedback(null);
    setSending(true);
    try {
      const useTemplate = !detail.isWithin24hWindow;
      const tpl = templates.find((t) => `${t.name}:${t.languageCode}` === selectedTemplate);
      await apiRequest(`/api/v1/conversations/${detail.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          useTemplate
            ? {
                messageType: 'template',
                templateName: tpl?.name ?? selectedTemplate,
                templateLanguage: tpl?.languageCode ?? 'fr'
              }
            : {
                messageType: 'text',
                bodyText: replyText
              }
        )
      });
      setReplyText('');
      await loadDetail(detail.id);
      setFeedback({ tone: 'success', text: 'Message transmis au client via WhatsApp.' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’envoi du message.'
      });
    } finally {
      setSending(false);
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !noteText.trim()) return;
    setFeedback(null);
    setSending(true);
    try {
      await apiRequest(`/api/v1/conversations/${detail.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: noteText })
      });
      setNoteText('');
      await loadDetail(detail.id);
      setFeedback({
        tone: 'success',
        text: 'Note interne enregistrée (visible uniquement par votre équipe).'
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’enregistrement de la note.'
      });
    } finally {
      setSending(false);
    }
  };

  const handleRequestSuggestion = async (kind: 'summary' | 'reply_draft') => {
    if (!detail) return;
    setFeedback(null);
    try {
      const res = await apiRequest<{ kind: string; suggestedText: string }>(
        `/api/v1/ai/conversations/${detail.id}/suggest`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind })
        }
      );
      setInternalSuggestion(res);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de générer une suggestion.'
      });
    }
  };

  const activeContact = detail ? contactsById[detail.contactId] ?? null : null;

  const renderContextBody = () => {
    if (!detail) {
      return (
        <p className="text-sm text-ink-secondary">
          Ouvrez une conversation pour afficher la fiche contact et préparer une commande.
        </p>
      );
    }
    const lifecycle = activeContact
      ? getContactLifecycleMeta(activeContact.lifecycleStatus)
      : null;
    const hasOptOut = activeContact?.consents.some((c) => c.status === 'opt_out') ?? false;

    return (
      <div className="space-y-4 text-sm">
        <div>
          <p className="font-semibold text-ink-primary">{getContactLabel(detail.contactId)}</p>
          {getContactPhone(detail.contactId) ? (
            <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
              {getContactPhone(detail.contactId)}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {lifecycle ? <StatusBadge tone={lifecycle.tone} label={lifecycle.label} /> : null}
            {hasOptOut ? <StatusBadge tone="danger" label="Désinscrit (Opt-out)" /> : null}
          </div>
        </div>

        <Separator />

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-ink-secondary">Fenêtre WhatsApp 24h</span>
            <StatusBadge
              tone={detail.isWithin24hWindow ? 'success' : 'warning'}
              label={detail.isWithin24hWindow ? 'Ouverte' : 'Fermée'}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-secondary">Priorité</span>
            <span className="font-medium text-ink-primary">
              {formatPriorityLabel(detail.priority)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-secondary">Dernier message client</span>
            <span className="font-medium text-ink-primary">
              {formatDateTime(detail.lastInboundAt)}
            </span>
          </div>
          {activeContact?._count ? (
            <div className="flex items-center justify-between">
              <span className="text-ink-secondary">Commandes liées</span>
              <span className="font-semibold text-ink-primary tabular-nums">
                {activeContact._count.orders}
              </span>
            </div>
          ) : null}
        </div>

        <Separator />

        <div className="space-y-2">
          <Button asChild className="w-full">
            <a href="/commandes">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              Préparer une commande
            </a>
          </Button>
          <Button asChild variant="outline" size="sm" className="w-full">
            <a href="/commercial/contacts">Voir la fiche CRM</a>
          </Button>
        </div>
      </div>
    );
  };

  return (
    <BackofficeFrame
      requiredModule="M07"
      requiredPermissions={['conversations:view:all', 'conversations:view:assigned_only']}
    >
      <PageHeader
        title="Discussions"
        subtitle="Centralisation WhatsApp temps réel, reprise humaine prioritaire et notes internes isolées."
        actions={
          <>
            <StatusBadge
              tone={sseState === 'connected' ? 'success' : 'warning'}
              icon={
                sseState === 'connected' ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )
              }
              label={
                sseState === 'connected'
                  ? 'Temps réel actif'
                  : sseState === 'reconnecting'
                    ? 'Reconnexion…'
                    : 'Connexion…'
              }
            />
            <Button variant="outline" size="sm" onClick={() => void handleCatchUp()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Synchroniser
            </Button>
          </>
        }
      />

      {feedback ? (
        <div className="mb-4">
          <InlineAlert
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Erreur' : 'Information'}
            onDismiss={() => setFeedback(null)}
          >
            {feedback.text}
          </InlineAlert>
        </div>
      ) : null}

      {/* Layout 3 colonnes desktop / vues successives mobile (UX/UI §5.2) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)_280px] items-start">
        {/* Colonne 1 : File des conversations */}
        <div className={cn(selectedId ? 'hidden lg:block' : 'block')}>
          <SurfaceCard
            title={`Boîte de réception (${filteredConversations.length})`}
            noPadding
          >
            <div className="space-y-2.5 border-b border-line-subtle p-3.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un client…"
                  aria-label="Rechercher une conversation"
                  className="pl-8"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select value={cycleFilter} onValueChange={setCycleFilter}>
                  <SelectTrigger aria-label="Filtrer par cycle" className="h-8 text-xs">
                    <SelectValue placeholder="Cycle" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous cycles</SelectItem>
                    <SelectItem value="new">Nouvelle</SelectItem>
                    <SelectItem value="open">Ouverte</SelectItem>
                    <SelectItem value="waiting">En attente</SelectItem>
                    <SelectItem value="resolved">Résolue</SelectItem>
                    <SelectItem value="closed">Fermée</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={controlFilter} onValueChange={setControlFilter}>
                  <SelectTrigger aria-label="Filtrer par mode" className="h-8 text-xs">
                    <SelectValue placeholder="Mode" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous modes</SelectItem>
                    <SelectItem value="ai_active">IA active</SelectItem>
                    <SelectItem value="human_active">Humain</SelectItem>
                    <SelectItem value="ai_paused">IA en pause</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="max-h-[34rem] divide-y divide-line-subtle overflow-y-auto">
              {loadingList ? (
                <div className="space-y-3 p-4">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<MessageSquare className="h-5 w-5" />}
                    title="Aucune conversation"
                    description="Les échanges WhatsApp entrants apparaîtront ici automatiquement."
                  />
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const mode = getConversationControlMeta(conv.controlMode);
                  const cycle = getConversationCycleMeta(conv.cycleStatus);
                  const selected = conv.id === selectedId;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedId(conv.id)}
                      className={cn(
                        'w-full px-3.5 py-3 text-left transition-colors cursor-pointer',
                        selected
                          ? 'bg-brand-soft/70 border-l-[3px] border-l-brand'
                          : 'hover:bg-surface-subtle'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink-primary">
                            {getContactLabel(conv.contactId)}
                          </p>
                          {getContactPhone(conv.contactId) ? (
                            <p className="truncate text-xs text-ink-secondary tabular-nums">
                              {getContactPhone(conv.contactId)}
                            </p>
                          ) : null}
                        </div>
                        {conv.unreadCount > 0 ? (
                          <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-ink-inverse tabular-nums">
                            {conv.unreadCount}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <StatusBadge tone={mode.tone} label={mode.label} />
                        <StatusBadge tone={cycle.tone} label={cycle.label} />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </SurfaceCard>
        </div>

        {/* Colonne 2 : Fil actif, AIControl et Compositeur */}
        <div className={cn(!selectedId ? 'hidden lg:block' : 'block')}>
          <SurfaceCard noPadding>
            {!selectedId ? (
              <div className="p-8">
                <EmptyState
                  icon={<MessageSquare className="h-5 w-5" />}
                  title="Sélectionnez une conversation"
                  description="Choisissez un échange dans la file pour consulter l’historique, reprendre la main ou répondre au client."
                />
              </div>
            ) : loadingDetail && !detail ? (
              <div className="space-y-4 p-5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-56 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : detail ? (
              <div className="flex flex-col">
                {/* En-tête du fil */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="lg:hidden"
                      onClick={() => setSelectedId(null)}
                      aria-label="Retour à la liste des conversations"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-ink-primary">
                        {getContactLabel(detail.contactId)}
                      </h2>
                      <p className="text-xs text-ink-secondary">
                        Priorité {formatPriorityLabel(detail.priority)} ·{' '}
                        {detail.isWithin24hWindow
                          ? 'Fenêtre WhatsApp 24h ouverte'
                          : 'Fenêtre 24h fermée (modèle requis)'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={detail.cycleStatus}
                      onValueChange={(v) =>
                        void handleCycleChange(v as ConversationSummary['cycleStatus'])
                      }
                    >
                      <SelectTrigger aria-label="Statut de la conversation" className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">Nouvelle</SelectItem>
                        <SelectItem value="open">Ouverte</SelectItem>
                        <SelectItem value="waiting">En attente</SelectItem>
                        <SelectItem value="resolved">Résolue</SelectItem>
                        <SelectItem value="closed">Fermée</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      className="xl:hidden"
                      onClick={() => setContextDrawerOpen(true)}
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      Contexte
                    </Button>
                  </div>
                </div>

                {/* Barre AIControl persistante (UX/UI §5.2) */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface-subtle px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={getConversationControlMeta(detail.controlMode).tone}
                      label={getConversationControlMeta(detail.controlMode).label}
                      icon={
                        detail.controlMode === 'ai_active' ? (
                          <Bot className="h-3.5 w-3.5" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5" />
                        )
                      }
                    />
                  </div>
                  <PermissionGate
                    actorPermissions={actor?.permissions ?? []}
                    anyOf={['conversations:reply:assigned_only', 'conversations:assign:all']}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {detail.controlMode !== 'human_active' ? (
                        <Button size="sm" onClick={() => void handleControlAction('takeover')}>
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Prendre la main
                        </Button>
                      ) : null}
                      {detail.controlMode === 'ai_active' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleControlAction('pause-ai')}
                        >
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          Mettre l’IA en pause
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleControlAction('resume-ai')}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Réactiver l’IA
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleRequestSuggestion('reply_draft')}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Suggérer
                      </Button>
                    </div>
                  </PermissionGate>
                </div>

                {/* Fil chronologique des messages */}
                <div className="max-h-[24rem] space-y-3 overflow-y-auto bg-canvas/50 p-4">
                  {detail.messages.length === 0 ? (
                    <p className="py-8 text-center text-sm text-ink-secondary">
                      Aucun message dans cette conversation.
                    </p>
                  ) : (
                    detail.messages.map((msg) => {
                      const isOutbound = msg.direction === 'outbound';
                      return (
                        <div
                          key={msg.id}
                          className={cn('flex flex-col', isOutbound ? 'items-end' : 'items-start')}
                        >
                          <div
                            className={cn(
                              'max-w-[85%] rounded-xl border px-3.5 py-2.5 text-sm shadow-card',
                              isOutbound
                                ? 'border-brand-border bg-brand-soft text-ink-primary'
                                : 'border-line-subtle bg-surface text-ink-primary'
                            )}
                          >
                            <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary">
                              <span className="font-semibold text-ink-primary">
                                {originLabel(msg.origin)}
                              </span>
                              <span>·</span>
                              <span>{formatMessageTypeLabel(msg.messageType)}</span>
                              <span>·</span>
                              <span>{formatMessageStatusLabel(msg.currentStatus)}</span>
                            </div>

                            {msg.bodyText ? (
                              <p className="whitespace-pre-wrap leading-relaxed">{msg.bodyText}</p>
                            ) : null}

                            {msg.templateName ? (
                              <p className="mt-1 text-xs text-ink-secondary">
                                Modèle WhatsApp :{' '}
                                <span className="font-medium text-ink-primary">
                                  {msg.templateName}
                                </span>
                              </p>
                            ) : null}

                            {msg.messageType === 'audio' ? (
                              <div className="mt-2 rounded-md border border-line-subtle bg-surface px-2.5 py-2 text-xs">
                                {msg.transcriptionStatus === 'completed' && msg.transcriptionText ? (
                                  <p className="text-ink-primary">
                                    <span className="font-semibold">Transcription :</span> «{' '}
                                    {msg.transcriptionText} »
                                  </p>
                                ) : (
                                  <div className="flex items-center gap-1.5 text-status-warning-fg">
                                    <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>
                                      Note vocale reçue — écoute humaine recommandée
                                    </span>
                                  </div>
                                )}
                              </div>
                            ) : null}

                            <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-ink-muted">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>{formatDateTime(msg.createdAt)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Suggestion interne IA (jamais envoyée sans action humaine) */}
                {internalSuggestion ? (
                  <div className="mx-4 mt-3 rounded-lg border border-status-info-border bg-status-info-bg p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge
                        tone="info"
                        icon={<Sparkles className="h-3.5 w-3.5" />}
                        label="Suggestion IA — non transmise au client"
                      />
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setComposerTab('reply');
                            setReplyText(internalSuggestion.suggestedText);
                          }}
                        >
                          Reprendre dans la réponse
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setInternalSuggestion(null)}
                        >
                          Ignorer
                        </Button>
                      </div>
                    </div>
                    <p className="mt-2 text-sm text-ink-primary">
                      {internalSuggestion.suggestedText}
                    </p>
                  </div>
                ) : null}

                {/* Notes internes isolées */}
                {detail.notes.length > 0 ? (
                  <div className="mx-4 mt-3 rounded-lg border border-dashed border-status-warning-border bg-status-warning-bg px-3.5 py-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-status-warning-fg">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Notes internes d’équipe (jamais visibles par le client)</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 pl-4 text-xs text-ink-primary list-disc">
                      {detail.notes.map((n) => (
                        <li key={n.id}>{n.content}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Compositeur séparé Réponse Client vs Note Interne (UX/UI §5.2 & §10) */}
                <div className="border-t border-line-subtle p-4 mt-3">
                  <Tabs
                    value={composerTab}
                    onValueChange={(v) => setComposerTab(v as 'reply' | 'note')}
                  >
                    <TabsList>
                      <TabsTrigger value="reply">
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Réponse client
                      </TabsTrigger>
                      <TabsTrigger value="note">
                        <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                        Note interne (privée)
                      </TabsTrigger>
                    </TabsList>

                    <TabsContent value="reply" className="mt-3">
                      <form onSubmit={(e) => void handleSendReply(e)} className="space-y-3">
                        {detail.isWithin24hWindow ? (
                          <div className="space-y-1.5">
                            <Label htmlFor="reply-message" className="sr-only">
                              Message au client
                            </Label>
                            <Textarea
                              id="reply-message"
                              rows={3}
                              required
                              placeholder={`Répondre à ${getContactLabel(detail.contactId)} via WhatsApp…`}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                            />
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <InlineAlert tone="warning" title="Fenêtre WhatsApp 24h fermée">
                              Sélectionnez un modèle WhatsApp approuvé pour recontacter le client.
                            </InlineAlert>
                            <Select value={selectedTemplate} onValueChange={setSelectedTemplate}>
                              <SelectTrigger aria-label="Sélectionner un modèle WhatsApp">
                                <SelectValue placeholder="Choisir un modèle approuvé…" />
                              </SelectTrigger>
                              <SelectContent>
                                {templates.map((t) => (
                                  <SelectItem key={t.id} value={`${t.name}:${t.languageCode}`}>
                                    {t.name} ({t.languageCode}) — {t.category}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            loading={sending}
                            disabled={!detail.isWithin24hWindow && !selectedTemplate}
                          >
                            <Send className="h-4 w-4" aria-hidden="true" />
                            Envoyer au client
                          </Button>
                        </div>
                      </form>
                    </TabsContent>

                    <TabsContent value="note" className="mt-3">
                      <form onSubmit={(e) => void handleAddNote(e)} className="space-y-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="internal-note" className="text-status-warning-fg">
                            Note privée d’équipe (aucun envoi externe)
                          </Label>
                          <Textarea
                            id="internal-note"
                            rows={3}
                            required
                            placeholder="Ajoutez une consigne interne ou un contexte commercial pour l’équipe…"
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            className="border-dashed border-status-warning-border bg-status-warning-bg/60"
                          />
                        </div>
                        <div className="flex justify-end">
                          <Button type="submit" variant="secondary" loading={sending}>
                            <StickyNote className="h-4 w-4" aria-hidden="true" />
                            Enregistrer la note
                          </Button>
                        </div>
                      </form>
                    </TabsContent>
                  </Tabs>
                </div>
              </div>
            ) : null}
          </SurfaceCard>
        </div>

        {/* Colonne 3 : Panneau de contexte contact (desktop xl+) */}
        <div className="hidden xl:block">
          <SurfaceCard title="Contexte contact">{renderContextBody()}</SurfaceCard>
        </div>
      </div>

      {/* Tiroir contexte contact pour tablette / mobile */}
      <Dialog open={contextDrawerOpen} onOpenChange={setContextDrawerOpen}>
        <SheetContent side="right" className="p-5">
          <DialogTitle className="mb-4">Contexte contact</DialogTitle>
          {renderContextBody()}
        </SheetContent>
      </Dialog>
    </BackofficeFrame>
  );
}
