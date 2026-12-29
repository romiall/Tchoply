import { createHash } from 'node:crypto';
import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import type { CommunicationChannel, Prisma } from '@prisma/client';
import type { ApiConfig } from '@tchoply/config';
import { AuditService } from '../../common/audit/audit.service';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { CrmService } from '../crm/crm.service';
import { isOptOutMessage, verifyMetaHmacSignature } from './whatsapp-signature';

export interface MetaOmnichannelPayload {
  object?: 'page' | 'instagram' | string;
  entry?: Array<{
    id?: string;
    time?: number;
    messaging?: Array<{
      sender?: { id?: string };
      recipient?: { id?: string };
      timestamp?: number;
      message?: {
        mid?: string;
        text?: string;
        is_echo?: boolean;
      };
    }>;
  }>;
}

/**
 * Module Phase 2 M08_OMNICHANNEL — Ingestion authentifiée HMAC et idempotente
 * des messages Facebook Messenger (`page`) et Instagram DM (`instagram`) dans Discussions SSE (ADR-0012).
 */
@Injectable()
export class OmnichannelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crm: CrmService,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeEventsService,
    private readonly audit: AuditService,
    @Inject(API_CONFIG_TOKEN) private readonly config: ApiConfig
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M08_OMNICHANNEL' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Messenger et Instagram DM (M08_OMNICHANNEL) n’est pas activé sur cette instance.'
      });
    }
  }

  verifyChallenge(
    mode: string | undefined,
    verifyToken: string | undefined,
    challenge: string | undefined
  ): string {
    if (
      mode === 'subscribe' &&
      verifyToken &&
      this.config.META_VERIFY_TOKEN &&
      verifyToken === this.config.META_VERIFY_TOKEN &&
      challenge
    ) {
      return challenge;
    }
    throw new UnauthorizedException({
      code: 'WEBHOOK_CHALLENGE_INVALID',
      message: 'Échec de vérification du challenge omnicanal Meta.'
    });
  }

  async upsertSocialIntegration(
    dto: {
      channel: 'facebook_messenger' | 'instagram_dm';
      accountExternalId: string;
      pageOrIgId: string;
      displayHandle: string;
      secretRef: string;
    },
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const integration = await this.prisma.channelIntegration.upsert({
      where: { phoneNumberId: dto.pageOrIgId.trim() },
      create: {
        channel: dto.channel,
        accountExternalId: dto.accountExternalId.trim(),
        phoneNumberId: dto.pageOrIgId.trim(),
        displayPhone: dto.displayHandle.trim(),
        apiVersion: 'v21.0',
        secretRef: dto.secretRef.trim(),
        status: 'active'
      },
      update: {
        channel: dto.channel,
        accountExternalId: dto.accountExternalId.trim(),
        displayPhone: dto.displayHandle.trim(),
        secretRef: dto.secretRef.trim(),
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'omnichannel.integration_upserted',
      entityType: 'channel_integration',
      entityId: integration.id,
      afterState: { channel: integration.channel, pageOrIgId: integration.phoneNumberId },
      correlationId
    });
    return integration;
  }

  async ingestMetaOmnichannelWebhook(params: {
    rawBody: Buffer | string | undefined;
    signatureHeader: string | undefined;
    payload: MetaOmnichannelPayload;
    correlationId: string;
  }): Promise<{ accepted: number; deduplicated: number }> {
    await this.assertModuleEnabled();
    const valid = verifyMetaHmacSignature(
      params.rawBody,
      params.signatureHeader,
      this.config.META_APP_SECRET
    );
    if (!valid) {
      throw new UnauthorizedException({
        code: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'Signature cryptographique Meta absente ou invalide.'
      });
    }

    const channel: CommunicationChannel =
      params.payload.object === 'instagram' ? 'instagram_dm' : 'facebook_messenger';
    const providerTag = channel === 'instagram_dm' ? 'meta_instagram' : 'meta_messenger';
    const payloadHash = createHash('sha256')
      .update(params.rawBody ?? JSON.stringify(params.payload))
      .digest('hex');

    let accepted = 0;
    let deduplicated = 0;

    for (const entry of params.payload.entry ?? []) {
      const pageId = entry.id;
      if (!pageId) continue;

      const integration = await this.prisma.channelIntegration.findUnique({
        where: { phoneNumberId: pageId }
      });
      if (!integration || integration.status !== 'active') continue;

      for (const evt of entry.messaging ?? []) {
        if (!evt.message?.mid || evt.message.is_echo || !evt.sender?.id) continue;

        const existingInbox = await this.prisma.webhookInbox.findUnique({
          where: {
            integrationId_externalEventId: {
              integrationId: integration.id,
              externalEventId: evt.message.mid
            }
          }
        });
        if (existingInbox) {
          deduplicated += 1;
          continue;
        }

        await this.prisma.webhookInbox.create({
          data: {
            integrationId: integration.id,
            provider: providerTag,
            externalEventId: evt.message.mid,
            payloadHash,
            payload: evt as unknown as Prisma.InputJsonValue,
            status: 'received'
          }
        });

        const identityValue = `${channel}:${evt.sender.id}`;
        const { contact } = await this.crm.findOrCreateByIdentity({
          identityType: 'social',
          rawValue: identityValue,
          displayName: `${channel === 'instagram_dm' ? 'Instagram' : 'Messenger'} ${evt.sender.id.slice(-6)}`,
          correlationId: params.correlationId
        });

        const now = evt.timestamp ? new Date(evt.timestamp) : new Date();
        let conversation = await this.prisma.conversation.findFirst({
          where: {
            contactId: contact.id,
            integrationId: integration.id,
            cycleStatus: { not: 'closed' }
          },
          orderBy: { updatedAt: 'desc' }
        });

        if (!conversation) {
          conversation = await this.prisma.conversation.create({
            data: {
              contactId: contact.id,
              integrationId: integration.id,
              cycleStatus: 'new',
              controlMode: 'ai_active',
              controlVersion: 1,
              assignedToId: contact.assignedToId,
              lastInboundAt: now,
              lastMessageAt: now,
              unreadCount: 1
            }
          });
        } else {
          conversation = await this.prisma.conversation.update({
            where: { id: conversation.id },
            data: {
              lastInboundAt: now,
              lastMessageAt: now,
              unreadCount: { increment: 1 }
            }
          });
        }

        const bodyText = evt.message.text ?? null;
        const message = await this.prisma.message.create({
          data: {
            conversationId: conversation.id,
            direction: 'inbound',
            origin: 'customer',
            messageType: 'text',
            bodyText,
            externalMessageId: evt.message.mid,
            currentStatus: 'received',
            providerTimestamp: now
          }
        });

        const optedOut = isOptOutMessage(bodyText);
        if (optedOut) {
          for (const purpose of ['marketing', 'followup'] as const) {
            await this.prisma.communicationConsent.upsert({
              where: { contactId_channel_purpose: { contactId: contact.id, channel, purpose } },
              create: { contactId: contact.id, channel, purpose, status: 'opt_out', source: `${providerTag}_keyword` },
              update: { status: 'opt_out', source: `${providerTag}_keyword` }
            });
          }
        }

        await Promise.all([
          this.prisma.webhookInbox.update({
            where: {
              integrationId_externalEventId: {
                integrationId: integration.id,
                externalEventId: evt.message.mid
              }
            },
            data: { status: 'processed', processedAt: new Date() }
          }),
          this.outbox.enqueue({
            aggregateType: 'conversation',
            aggregateId: conversation.id,
            eventType: `${providerTag}.message_received`,
            payload: {
              conversationId: conversation.id,
              messageId: message.id,
              contactId: contact.id,
              channel,
              optedOut
            },
            correlationId: params.correlationId
          })
        ]);

        this.realtime.publish({
          type: 'conversation.message_received',
          requiredPermissions: ['conversations:view:all', 'conversations:view:assigned_only'],
          globalViewPermission: 'conversations:view:all',
          assignedUserId: conversation.assignedToId,
          payload: {
            conversationId: conversation.id,
            messageId: message.id,
            contactId: contact.id,
            channel,
            optedOut
          }
        });

        accepted += 1;
      }
    }

    return { accepted, deduplicated };
  }
}
