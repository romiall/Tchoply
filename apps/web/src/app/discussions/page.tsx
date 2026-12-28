'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import {
  EmptyState,
  FilterBar,
  InlineAlert,
  PageHeader,
  PermissionGate,
  StatusBadge,
  SurfaceCard,
  type StatusTone
} from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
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

function controlModeLabel(mode: ConversationSummary['controlMode']): { label: string; tone: StatusTone } {
  if (mode === 'ai_active') return { label: 'IA active', tone: 'info' };
  if (mode === 'human_active') return { label: 'Humain actif', tone: 'success' };
  return { label: 'IA en pause', tone: 'warning' };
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
  const [cycleFilter, setCycleFilter] = useState('');
  const [controlFilter, setControlFilter] = useState('');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [templates, setTemplates] = useState<WhatsAppTemplateItem[]>([]);
  const [sseState, setSseState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const lastEventIdRef = useRef<string | undefined>(undefined);

  const [composerTab, setComposerTab] = useState<'reply' | 'note'>('reply');
  const [replyText, setReplyText] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [noteText, setNoteText] = useState('');
  const [internalSuggestion, setInternalSuggestion] = useState<{ kind: string; suggestedText: string } | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const loadConversations = useCallback(async () => {
    const params = new URLSearchParams();
    if (cycleFilter) params.set('cycleStatus', cycleFilter);
    if (controlFilter) params.set('controlMode', controlFilter);
    const items = await apiRequest<ConversationSummary[]>(`/api/v1/conversations?${params.toString()}`);
    setConversations(items);
  }, [apiRequest, cycleFilter, controlFilter]);

  const loadDetail = useCallback(
    async (convId: string) => {
      const data = await apiRequest<ConversationDetail>(`/api/v1/conversations/${convId}`);
      setDetail(data);
    },
    [apiRequest]
  );

  useEffect(() => {
    if (!actor) return;
    void loadConversations();
    void apiRequest<WhatsAppTemplateItem[]>('/api/v1/whatsapp/templates')
      .then((list) => setTemplates(list.filter((t) => t.status === 'approved')))
      .catch(() => setTemplates([]));
  }, [actor, loadConversations, apiRequest]);

  useEffect(() => {
    if (actor && selectedId) {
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
      if (evt.lastEventId) {
        lastEventIdRef.current = evt.lastEventId;
      }
      void loadConversations();
      if (selectedId) {
        void loadDetail(selectedId);
      }
    };

    es.addEventListener('conversation.message_received', handleRealtimeEvent);
    es.addEventListener('conversation.message_sent', handleRealtimeEvent);
    es.addEventListener('conversation.control_changed', handleRealtimeEvent);

    return () => {
      es.close();
    };
  }, [actor, apiBaseUrl, loadConversations, loadDetail, selectedId]);

  const handleCatchUp = async () => {
    const query = lastEventIdRef.current ? `?afterEventId=${encodeURIComponent(lastEventIdRef.current)}` : '';
    const res = await apiRequest<{ events: Array<{ eventId: string }> }>(`/api/v1/events/catch-up${query}`);
    if (res.events.length > 0) {
      lastEventIdRef.current = res.events[res.events.length - 1]?.eventId;
    }
    await loadConversations();
    if (selectedId) await loadDetail(selectedId);
    setFeedback({ tone: 'info', text: `Rattrapage effectué (${res.events.length} événement(s) récupéré(s)).` });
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
            ? 'Reprise humaine active : tout envoi IA en cours est annulé immédiatement.'
            : action === 'pause-ai'
              ? 'Assistant IA mis en pause sur cette conversation.'
              : 'Assistant IA réactivé explicitement.'
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec du changement de contrôle IA.'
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
        text: `Statut de cycle mis à jour (${cycleStatus}). Le mode de contrôle IA reste inchangé.`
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
      setFeedback({ tone: 'success', text: 'Message client transmis via WhatsApp Cloud API.' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? `${err.code} — ${err.message}` : 'Échec d’envoi du message.'
      });
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !noteText.trim()) return;
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/conversations/${detail.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: noteText })
      });
      setNoteText('');
      await loadDetail(detail.id);
      setFeedback({ tone: 'success', text: 'Note interne enregistrée (jamais transmise au client).' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof TchoplyApiError ? err.message : 'Échec d’enregistrement de la note.'
      });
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
        text: err instanceof TchoplyApiError ? err.message : 'Impossible de générer la suggestion interne.'
      });
    }
  };

  return (
    <BackofficeFrame
      requiredModule="M07"
      requiredPermissions={['conversations:view:all', 'conversations:view:assigned_only']}
    >
      <PageHeader
        title="Espace Discussions"
        subtitle="Centralisation WhatsApp temps réel, reprise humaine 1 clic, notes internes isolées et fenêtre Meta 24h"
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <StatusBadge
              label={
                sseState === 'connected'
                  ? 'Temps réel SSE connecté'
                  : sseState === 'reconnecting'
                    ? 'SSE reconnexion…'
                    : 'SSE connexion…'
              }
              tone={sseState === 'connected' ? 'success' : 'warning'}
            />
            <button
              type="button"
              onClick={() => void handleCatchUp()}
              style={{
                padding: '0.35rem 0.65rem',
                borderRadius: 'var(--tchoply-radius-sm)',
                border: '1px solid var(--tchoply-border)',
                background: 'var(--tchoply-surface)',
                cursor: 'pointer'
              }}
            >
              Rattraper événements
            </button>
          </div>
        }
      />

      {feedback && (
        <div style={{ marginBottom: '1rem' }}>
          <InlineAlert tone={feedback.tone} title={feedback.tone === 'danger' ? 'Erreur' : 'Information'}>
            {feedback.text}
          </InlineAlert>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(19rem, 1fr))',
          gap: '1rem',
          alignItems: 'start'
        }}
      >
        {/* Zone 1 : File des conversations */}
        <SurfaceCard title={`File d’attente (${conversations.length})`}>
          <FilterBar>
            <select
              aria-label="Statut de cycle"
              value={cycleFilter}
              onChange={(e) => setCycleFilter(e.target.value)}
              style={{ padding: '0.4rem', border: '1px solid var(--tchoply-border)' }}
            >
              <option value="">Tous cycles</option>
              <option value="new">Nouveau</option>
              <option value="open">Ouvert</option>
              <option value="waiting">En attente</option>
              <option value="resolved">Résolu</option>
              <option value="closed">Fermé</option>
            </select>
            <select
              aria-label="Mode de contrôle IA"
              value={controlFilter}
              onChange={(e) => setControlFilter(e.target.value)}
              style={{ padding: '0.4rem', border: '1px solid var(--tchoply-border)' }}
            >
              <option value="">Tous modes</option>
              <option value="ai_active">IA active</option>
              <option value="human_active">Humain actif</option>
              <option value="ai_paused">IA en pause</option>
            </select>
          </FilterBar>

          <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
            {conversations.length === 0 ? (
              <EmptyState
                title="Aucune conversation"
                description="Les messages WhatsApp entrants apparaîtront ici automatiquement."
              />
            ) : (
              conversations.map((conv) => {
                const mode = controlModeLabel(conv.controlMode);
                const selected = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    style={{
                      textAlign: 'left',
                      padding: '0.65rem',
                      borderRadius: 'var(--tchoply-radius-sm)',
                      border: selected
                        ? '2px solid var(--tchoply-brand-accent)'
                        : '1px solid var(--tchoply-border)',
                      background: 'var(--tchoply-surface)',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.85rem' }}>
                        Fil #{conv.id.slice(0, 8)}
                      </strong>
                      {conv.unreadCount > 0 && (
                        <StatusBadge label={`${conv.unreadCount} non lu(s)`} tone="danger" />
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
                      <StatusBadge label={mode.label} tone={mode.tone} />
                      <StatusBadge label={conv.cycleStatus} tone="neutral" />
                      <StatusBadge
                        label={conv.isWithin24hWindow ? '24h ouverte' : 'Hors 24h'}
                        tone={conv.isWithin24hWindow ? 'success' : 'warning'}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </SurfaceCard>

        {/* Zone 2 : Fil actif, AIControl et Compositeur séparé */}
        <SurfaceCard
          title={detail ? `Conversation #${detail.id.slice(0, 8)}` : 'Sélectionnez une conversation'}
          subtitle={
            detail
              ? `Version contrôle : v${detail.controlVersion} · Priorité : ${detail.priority}`
              : 'Cliquez sur une conversation dans la file pour afficher les échanges et notes internes.'
          }
        >
          {!detail ? (
            <EmptyState
              title="Aucun fil sélectionné"
              description="Choisissez une discussion pour prendre la main, consulter les notes internes ou répondre."
            />
          ) : (
            <div style={{ display: 'grid', gap: '0.9rem' }}>
              {/* Barre AIControl persistante (UX/UI §5.2) */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  padding: '0.65rem',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  border: '1px solid var(--tchoply-border)',
                  alignItems: 'center'
                }}
              >
                <StatusBadge
                  label={controlModeLabel(detail.controlMode).label}
                  tone={controlModeLabel(detail.controlMode).tone}
                />
                <PermissionGate
                  actorPermissions={actor?.permissions ?? []}
                  anyOf={['conversations:reply:assigned_only', 'conversations:assign:all']}
                >
                  <button
                    type="button"
                    onClick={() => void handleControlAction('takeover')}
                    style={{
                      padding: '0.35rem 0.65rem',
                      border: 'none',
                      borderRadius: 'var(--tchoply-radius-sm)',
                      background: 'var(--tchoply-brand-accent)',
                      color: 'var(--tchoply-ink-inverse)',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Prendre la main
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleControlAction('pause-ai')}
                    style={{ padding: '0.35rem 0.65rem', cursor: 'pointer' }}
                  >
                    Pause IA
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleControlAction('resume-ai')}
                    style={{ padding: '0.35rem 0.65rem', cursor: 'pointer' }}
                  >
                    Réactiver IA
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRequestSuggestion('reply_draft')}
                    style={{ padding: '0.35rem 0.65rem', cursor: 'pointer' }}
                  >
                    Suggestion IA (interne)
                  </button>
                </PermissionGate>
                <select
                  aria-label="Changer le statut de cycle"
                  value={detail.cycleStatus}
                  onChange={(e) =>
                    void handleCycleChange(e.target.value as ConversationSummary['cycleStatus'])
                  }
                  style={{ marginLeft: 'auto', padding: '0.35rem' }}
                >
                  <option value="new">Nouveau</option>
                  <option value="open">Ouvert</option>
                  <option value="waiting">En attente</option>
                  <option value="resolved">Résolu</option>
                  <option value="closed">Fermé</option>
                </select>
              </div>

              {/* Fil de messages */}
              <div
                style={{
                  display: 'grid',
                  gap: '0.55rem',
                  maxHeight: '22rem',
                  overflowY: 'auto',
                  padding: '0.5rem',
                  border: '1px solid var(--tchoply-border)',
                  borderRadius: 'var(--tchoply-radius-sm)'
                }}
              >
                {detail.messages.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--tchoply-ink-secondary)' }}>
                    Aucun message dans ce fil.
                  </p>
                ) : (
                  detail.messages.map((msg) => (
                    <div
                      key={msg.id}
                      style={{
                        justifySelf: msg.direction === 'outbound' ? 'end' : 'start',
                        maxWidth: '85%',
                        padding: '0.55rem 0.75rem',
                        borderRadius: 'var(--tchoply-radius-sm)',
                        border: '1px solid var(--tchoply-border)',
                        background:
                          msg.direction === 'outbound'
                            ? 'var(--tchoply-surface-muted, #f1f5f9)'
                            : 'var(--tchoply-surface)'
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', color: 'var(--tchoply-ink-secondary)' }}>
                        <strong>{originLabel(msg.origin)}</strong> · {msg.messageType} · {msg.currentStatus}
                      </div>
                      {msg.bodyText && <p style={{ margin: '0.25rem 0 0', fontSize: '0.9rem' }}>{msg.bodyText}</p>}
                      {msg.templateName && (
                        <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem' }}>
                          Template Meta : <code>{msg.templateName}</code>
                        </p>
                      )}
                      {msg.messageType === 'audio' && (
                        <div style={{ marginTop: '0.3rem', fontSize: '0.8rem' }}>
                          {msg.transcriptionStatus === 'completed' && msg.transcriptionText ? (
                            <span>Transcription : « {msg.transcriptionText} »</span>
                          ) : (
                            <StatusBadge
                              label={`Note vocale (${msg.transcriptionStatus} — écoute humaine requise)`}
                              tone="warning"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Suggestion interne IA (US-14.03 / QA-EXT-03 : jamais transmise sans clic humain) */}
              {internalSuggestion && (
                <div
                  style={{
                    padding: '0.65rem',
                    borderRadius: 'var(--tchoply-radius-sm)',
                    border: '1px solid #2563eb',
                    background: '#eff6ff',
                    display: 'grid',
                    gap: '0.4rem'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <StatusBadge label="Suggestion interne IA — non envoyée au client" tone="info" />
                    <button
                      type="button"
                      onClick={() => {
                        setComposerTab('reply');
                        setReplyText(internalSuggestion.suggestedText);
                      }}
                      style={{ padding: '0.25rem 0.55rem', cursor: 'pointer' }}
                    >
                      Copier dans Réponse client
                    </button>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem' }}>{internalSuggestion.suggestedText}</p>
                </div>
              )}

              {/* Notes internes isolées */}
              {detail.notes.length > 0 && (
                <div
                  style={{
                    padding: '0.6rem',
                    borderRadius: 'var(--tchoply-radius-sm)',
                    border: '1px dashed #d97706',
                    background: '#fffbeb'
                  }}
                >
                  <strong style={{ fontSize: '0.8rem' }}>Notes internes (non visibles par le client)</strong>
                  <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', fontSize: '0.85rem' }}>
                    {detail.notes.map((n) => (
                      <li key={n.id}>{n.content}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Séparation stricte Réponse Client vs Note Interne (UX/UI §5.2) */}
              <div>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setComposerTab('reply')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      fontWeight: composerTab === 'reply' ? 700 : 400,
                      borderBottom:
                        composerTab === 'reply' ? '2px solid var(--tchoply-brand-accent)' : 'none',
                      cursor: 'pointer'
                    }}
                  >
                    Réponse client ({detail.isWithin24hWindow ? 'Texte 24h' : 'Template Meta requis'})
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerTab('note')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      fontWeight: composerTab === 'note' ? 700 : 400,
                      borderBottom: composerTab === 'note' ? '2px solid #d97706' : 'none',
                      cursor: 'pointer'
                    }}
                  >
                    Note interne (privée)
                  </button>
                </div>

                {composerTab === 'reply' ? (
                  <form onSubmit={(e) => void handleSendReply(e)} style={{ display: 'grid', gap: '0.5rem' }}>
                    {detail.isWithin24hWindow ? (
                      <textarea
                        rows={3}
                        required
                        placeholder="Votre réponse envoyée au client via WhatsApp…"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        style={{ padding: '0.5rem', border: '1px solid var(--tchoply-border)' }}
                      />
                    ) : (
                      <div style={{ display: 'grid', gap: '0.4rem' }}>
                        <InlineAlert tone="warning" title="Fenêtre 24h fermée">
                          Hors fenêtre Meta 24h, seul un template approuvé peut être envoyé.
                        </InlineAlert>
                        <select
                          required
                          value={selectedTemplate}
                          onChange={(e) => setSelectedTemplate(e.target.value)}
                          style={{ padding: '0.45rem', border: '1px solid var(--tchoply-border)' }}
                        >
                          <option value="">Sélectionner un template Meta approuvé…</option>
                          {templates.map((t) => (
                            <option key={t.id} value={`${t.name}:${t.languageCode}`}>
                              {t.name} ({t.languageCode}) — {t.category}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <button
                      type="submit"
                      style={{
                        justifySelf: 'start',
                        padding: '0.45rem 0.9rem',
                        borderRadius: 'var(--tchoply-radius-sm)',
                        border: 'none',
                        background: 'var(--tchoply-brand-accent)',
                        color: 'var(--tchoply-ink-inverse)',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Envoyer au client
                    </button>
                  </form>
                ) : (
                  <form onSubmit={(e) => void handleAddNote(e)} style={{ display: 'grid', gap: '0.5rem' }}>
                    <textarea
                      rows={3}
                      required
                      placeholder="Note interne visible uniquement par l’équipe (jamais envoyée au client)…"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      style={{ padding: '0.5rem', border: '1px dashed #d97706', background: '#fffbeb' }}
                    />
                    <button
                      type="submit"
                      style={{
                        justifySelf: 'start',
                        padding: '0.45rem 0.9rem',
                        borderRadius: 'var(--tchoply-radius-sm)',
                        border: '1px solid #d97706',
                        background: '#fef3c7',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Enregistrer la note interne
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </SurfaceCard>

        {/* Zone 3 : Contexte & Action Commande */}
        <SurfaceCard title="Contexte & Actions rapides">
          {detail ? (
            <div style={{ display: 'grid', gap: '0.65rem', fontSize: '0.88rem' }}>
              <div>
                <strong>Contact :</strong> <code>{detail.contactId}</code>
              </div>
              <div>
                <strong>Fenêtre Meta 24h :</strong>{' '}
                <StatusBadge
                  label={detail.isWithin24hWindow ? 'Ouverte' : 'Fermée'}
                  tone={detail.isWithin24hWindow ? 'success' : 'warning'}
                />
              </div>
              <div>
                <strong>Dernier entrant :</strong>{' '}
                {detail.lastInboundAt ? new Date(detail.lastInboundAt).toLocaleString('fr-FR') : 'Aucun'}
              </div>
              <a
                href="/commandes"
                style={{
                  display: 'inline-block',
                  textAlign: 'center',
                  padding: '0.5rem 0.85rem',
                  borderRadius: 'var(--tchoply-radius-sm)',
                  background: 'var(--tchoply-brand-accent)',
                  color: 'var(--tchoply-ink-inverse)',
                  textDecoration: 'none',
                  fontWeight: 600
                }}
              >
                Préparer une commande
              </a>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--tchoply-ink-secondary)' }}>
              Le contexte du contact et les raccourcis commande s’afficheront dès qu’une discussion sera ouverte.
            </p>
          )}
        </SurfaceCard>
      </div>
    </BackofficeFrame>
  );
}
