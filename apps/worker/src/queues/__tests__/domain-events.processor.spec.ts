import type { Job } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { DomainEventsProcessor } from '../domain-events.processor';
import type { DomainEventJobData } from '../queue.constants';
import { WorkerSchedulerService } from '../worker-scheduler.service';

describe('Worker métier v1.2.0 — DomainEventsProcessor & WorkerSchedulerService', () => {
  it('télécharge une note vocale WhatsApp, transcrit (STT) et déclenche AiGateway + Automations', async () => {
    const aiGateway = {
      processVoiceMessage: vi.fn().mockResolvedValue({ status: 'completed' }),
      processInboundMessage: vi.fn().mockResolvedValue({ status: 'completed' })
    };
    const automations = {
      handleDomainEvent: vi.fn().mockResolvedValue({ matched: 1 })
    };
    const extensions = {
      dispatchEventToExtensions: vi.fn().mockResolvedValue({ dispatched: 1, succeeded: 1, failed: 0 })
    };
    const whatsappAdapter = {
      sendTextMessage: vi.fn(),
      sendTemplateMessage: vi.fn(),
      downloadMedia: vi.fn().mockResolvedValue({
        buffer: Buffer.from('ogg-audio-bytes'),
        mimeType: 'audio/ogg',
        sizeBytes: 15
      })
    };

    const processor = new DomainEventsProcessor(
      { NODE_ENV: 'test', WORKER_CONCURRENCY: 2 } as never,
      { enqueueDeadLetter: vi.fn() } as never,
      { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
      { outboxEvent: { findUnique: vi.fn().mockResolvedValue(null) } } as never,
      aiGateway as never,
      automations as never,
      whatsappAdapter,
      extensions as never
    );

    const fakeJob = {
      id: 'job-1',
      data: {
        outboxEventId: 'evt-1',
        aggregateType: 'conversation',
        aggregateId: 'conv-1',
        eventType: 'whatsapp.message_received',
        correlationId: 'corr-worker-1',
        payload: {
          conversationId: 'conv-1',
          messageId: 'msg-1',
          contactId: 'cnt-1',
          messageType: 'audio',
          externalMediaId: 'media-99',
          apiVersion: 'v21.0',
          optedOut: false
        }
      }
    } as unknown as Job<DomainEventJobData>;

    await processor.handleJob(fakeJob);

    expect(whatsappAdapter.downloadMedia).toHaveBeenCalledWith({
      mediaId: 'media-99',
      apiVersion: 'v21.0'
    });
    expect(aiGateway.processVoiceMessage).toHaveBeenCalledOnce();
    expect(aiGateway.processInboundMessage).toHaveBeenCalledWith({
      conversationId: 'conv-1',
      sourceMessageId: 'msg-1',
      correlationId: 'corr-worker-1'
    });
    expect(automations.handleDomainEvent).toHaveBeenCalledOnce();
    expect(extensions.dispatchEventToExtensions).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'whatsapp.message_received', outboxEventId: 'evt-1' })
    );
  });

  it('ne déclenche pas l’IA si le contact vient d’envoyer un opt-out et route order.confirmed vers Automations', async () => {
    const aiGateway = {
      processVoiceMessage: vi.fn(),
      processInboundMessage: vi.fn()
    };
    const automations = {
      handleDomainEvent: vi.fn().mockResolvedValue({ matched: 1 })
    };

    const processor = new DomainEventsProcessor(
      { NODE_ENV: 'test', WORKER_CONCURRENCY: 2 } as never,
      { enqueueDeadLetter: vi.fn() } as never,
      { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
      { outboxEvent: { findUnique: vi.fn().mockResolvedValue(null) } } as never,
      aiGateway as never,
      automations as never,
      { sendTextMessage: vi.fn(), sendTemplateMessage: vi.fn() }
    );

    await processor.handleJob({
      data: {
        outboxEventId: 'evt-optout',
        aggregateType: 'conversation',
        aggregateId: 'conv-2',
        eventType: 'whatsapp.message_received',
        correlationId: 'corr-optout',
        payload: { conversationId: 'conv-2', messageId: 'msg-2', optedOut: true }
      }
    } as unknown as Job<DomainEventJobData>);
    expect(aiGateway.processInboundMessage).not.toHaveBeenCalled();

    await processor.handleJob({
      data: {
        outboxEventId: 'evt-order',
        aggregateType: 'order',
        aggregateId: 'ord-1',
        eventType: 'order.confirmed',
        correlationId: 'corr-order',
        payload: { orderId: 'ord-1', contactId: 'cnt-1' }
      }
    } as unknown as Job<DomainEventJobData>);
    expect(automations.handleDomainEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'order.confirmed', contactId: 'cnt-1' })
    );
  });

  it('WorkerSchedulerService dépile les relances, campagnes approuvées et médias expirés', async () => {
    const automations = {
      processDueFollowUps: vi.fn().mockResolvedValue({ scanned: 2, processed: 2, failed: 0 })
    };
    const campaigns = {
      processScheduledApprovedCampaigns: vi.fn().mockResolvedValue({ scanned: 1, launched: 1, failed: 0 })
    };
    const media = {
      cleanupExpiredAssets: vi.fn().mockResolvedValue({ scanned: 3, expired: 3, failed: 0 })
    };

    const scheduler = new WorkerSchedulerService(
      { NODE_ENV: 'test', WORKER_SCHEDULER_INTERVAL_MS: 30000 } as never,
      automations as never,
      campaigns as never,
      media as never,
      { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never
    );

    const res = await scheduler.runTick(new Date('2026-12-29T10:00:00Z'));
    expect(res).toEqual({ followUpsProcessed: 2, campaignsLaunched: 1, mediaExpired: 3 });
  });
});
