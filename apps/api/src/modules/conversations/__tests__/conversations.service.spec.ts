import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { WhatsAppService } from '../../whatsapp/whatsapp.service';
import { ConversationsService } from '../conversations.service';

const AGENT_A: AuthenticatedActor = {
  userId: 'usr-agent-a',
  email: 'agent-a@instance.invalid',
  fullName: 'Agent A',
  sessionId: 'sess-a',
  roleCodes: ['sales_rep'],
  permissions: ['conversations:view:assigned_only', 'conversations:reply:assigned_only']
};

const AGENT_B: AuthenticatedActor = {
  userId: 'usr-agent-b',
  email: 'agent-b@instance.invalid',
  fullName: 'Agent B',
  sessionId: 'sess-b',
  roleCodes: ['sales_rep'],
  permissions: ['conversations:view:assigned_only', 'conversations:reply:assigned_only']
};

const SUPERVISOR: AuthenticatedActor = {
  userId: 'usr-sup',
  email: 'sup@instance.invalid',
  fullName: 'Superviseur',
  sessionId: 'sess-sup',
  roleCodes: ['sales_manager'],
  permissions: ['conversations:view:all', 'conversations:assign:all', 'conversations:reply:assigned_only']
};

function createConversationsHarness() {
  let conversation = {
    id: 'conv-1',
    contactId: 'cnt-1',
    integrationId: 'int-1',
    cycleStatus: 'open' as 'new' | 'open' | 'waiting' | 'resolved' | 'closed',
    controlMode: 'ai_active' as 'ai_active' | 'human_active' | 'ai_paused',
    controlVersion: 1,
    priority: 'normal' as 'low' | 'normal' | 'high' | 'urgent',
    assignedToId: AGENT_A.userId,
    lastInboundAt: new Date(),
    lastMessageAt: new Date(),
    unreadCount: 1
  };

  const notes: Array<Record<string, unknown>> = [];
  const cancelledAiCalls: Array<Record<string, unknown>> = [];
  const events: Array<Record<string, unknown>> = [];

  const tx = {
    conversation: {
      findUnique: vi.fn(async () => conversation),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        conversation = { ...conversation, ...data } as typeof conversation;
        return conversation;
      })
    },
    aiInteraction: {
      updateMany: vi.fn(async (args: Record<string, unknown>) => {
        cancelledAiCalls.push(args);
        return { count: 1 };
      })
    },
    conversationEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        events.push(data);
        return data;
      })
    }
  };

  const prisma = {
    conversation: tx.conversation,
    conversationNote: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const note = { id: `note-${notes.length + 1}`, ...data };
        notes.push(note);
        return note;
      })
    },
    aiConfiguration: {
      findUnique: vi.fn(async () => ({ category: 'text', enabled: true }))
    },
    $transaction: vi.fn(async <T>(cb: (client: typeof tx) => Promise<T>) => cb(tx))
  } as unknown as PrismaService;

  const whatsapp = {
    sendOutboundMessage: vi.fn(async () => ({ message: { id: 'm-1' }, deduplicated: false }))
  } as unknown as WhatsAppService;

  const realtime = new RealtimeEventsService();
  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;

  const service = new ConversationsService(prisma, whatsapp, realtime, audit);
  return {
    service,
    whatsapp,
    realtime,
    notes,
    cancelledAiCalls,
    events,
    getConv: () => conversation
  };
}

describe('ConversationsService & RealtimeEventsService — Notes, Reprise Humaine & SSE RBAC', () => {
  it('US-08.01 : une note interne ne déclenche JAMAIS d’envoi WhatsApp client', async () => {
    const { service, whatsapp, notes } = createConversationsHarness();
    const note = await service.addInternalNote(
      'conv-1',
      { content: 'Client VIP à rappeler demain' },
      AGENT_A,
      'corr-note'
    );

    expect(note.id).toBe('note-1');
    expect(notes).toHaveLength(1);
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
  });

  it('QA-WF-12 : takeover incrémente controlVersion, passe en human_active et annule les interactions IA', async () => {
    const { service, cancelledAiCalls, events, getConv } = createConversationsHarness();

    const updated = await service.takeover('conv-1', AGENT_A, 'Intervention urgente', 'corr-tk');

    expect(updated.controlMode).toBe('human_active');
    expect(updated.controlVersion).toBe(2);
    expect(cancelledAiCalls).toHaveLength(1);
    expect(events[0]?.eventType).toBe('control_mode_human_active');
    expect(getConv().controlVersion).toBe(2);
  });

  it('US-08.01 : clôturer ou résoudre une conversation ne réactive JAMAIS l’IA automatiquement', async () => {
    const { service } = createConversationsHarness();
    await service.takeover('conv-1', AGENT_A, undefined, 'corr-tk2');

    const closed = await service.updateCycleStatus(
      'conv-1',
      { cycleStatus: 'closed', reason: 'Demande traitée' },
      AGENT_A,
      'corr-close'
    );

    expect(closed.cycleStatus).toBe('closed');
    expect(closed.controlMode).toBe('human_active');
  });

  it('ADR-0010 : le flux SSE et le rattrapage filtrent strictement par RBAC et périmètre affecté', () => {
    const realtime = new RealtimeEventsService();

    const e1 = realtime.publish({
      type: 'conversation.message_received',
      requiredPermissions: ['conversations:view:all', 'conversations:view:assigned_only'],
      globalViewPermission: 'conversations:view:all',
      assignedUserId: AGENT_A.userId,
      payload: { conversationId: 'conv-a' }
    });
    realtime.publish({
      type: 'conversation.message_received',
      requiredPermissions: ['conversations:view:all', 'conversations:view:assigned_only'],
      globalViewPermission: 'conversations:view:all',
      assignedUserId: AGENT_B.userId,
      payload: { conversationId: 'conv-b' }
    });

    const caughtA = realtime.getCatchUpEvents(AGENT_A);
    const caughtB = realtime.getCatchUpEvents(AGENT_B);
    const caughtSup = realtime.getCatchUpEvents(SUPERVISOR);
    const caughtSupAfterE1 = realtime.getCatchUpEvents(SUPERVISOR, e1.eventId);

    expect(caughtA.map((e) => e.payload.conversationId)).toEqual(['conv-a']);
    expect(caughtB.map((e) => e.payload.conversationId)).toEqual(['conv-b']);
    expect(caughtSup).toHaveLength(2);
    expect(caughtSupAfterE1.map((e) => e.payload.conversationId)).toEqual(['conv-b']);
  });
});
