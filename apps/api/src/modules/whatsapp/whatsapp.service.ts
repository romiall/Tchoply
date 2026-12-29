import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException
} from '@nestjs/common';
import type {
  ConsentPurpose,
  MessageDeliveryStatus,
  MessageOrigin,
  MessageType,
  Prisma
} from '@prisma/client';
import type { ApiConfig } from '@tchoply/config';
import { AuditService } from '../../common/audit/audit.service';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { CrmService } from '../crm/crm.service';
import {
  WHATSAPP_ADAPTER_TOKEN,
  WhatsAppChannelAdapter
} from './whatsapp-adapter.interface';
import type {
  UpsertChannelIntegrationDto,
  UpsertMessageTemplateDto
} from './whatsapp.dto';
import {
  isOptOutMessage,
  isWithinMeta24hWindow,
  verifyMetaHmacSignature
} from './whatsapp-signature';

export interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{
          id: string;
          from: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
          audio?: { id?: string; mime_type?: string };
          image?: { id?: string; caption?: string; mime_type?: string };
          document?: { id?: string; filename?: string; mime_type?: string };
          referral?: { source_url?: string; source_type?: string; source_id?: string; headline?: string };
        }>;
        statuses?: Array<{
          id: string;
          status: string;
          timestamp?: string;
          errors?: Array<{ code?: number; title?: string }>;
        }>;
      };
    }>;
  }>;
}

export interface SendOutboundMessageCommand {
  conversationId: string;
  origin: MessageOrigin;
  authorUserId?: string | null;
  messageType: 'text' | 'template';
  bodyText?: string;
  templateName?: string;
  templateLanguage?: string;
  templateVariables?: string[];
  purpose: ConsentPurpose;
  expectedControlVersion?: number;
  idempotencyKey?: string;
  correlationId: string;
}

@Injectable()
export class WhatsAppService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crm: CrmService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeEventsService,
    @Inject(WHATSAPP_ADAPTER_TOKEN) private readonly adapter: WhatsAppChannelAdapter,
    @Inject(API_CONFIG_TOKEN) private readonly config: ApiConfig
  ) {}

  verifyWebhookChallenge(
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
      message: 'Échec de vérification du challenge Meta WhatsApp.'
    });
  }

  /**
   * Ingestion authentifiée et idempotente d'un webhook Meta WhatsApp (US-07.01, QA-WF-10).
   */
  async ingestMetaWebhook(params: {
    rawBody: Buffer | string | undefined;
    signatureHeader: string | undefined;
    payload: MetaWebhookPayload;
    correlationId: string;
  }): Promise<{ accepted: number; deduplicated: number; statusesUpdated: number }> {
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

    let accepted = 0;
    let deduplicated = 0;
    let statusesUpdated = 0;
    const payloadHash = createHash('sha256')
      .update(params.rawBody ?? JSON.stringify(params.payload))
      .digest('hex');

    for (const entry of params.payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (!phoneNumberId || !value) continue;

        const integration = await this.prisma.channelIntegration.findUnique({
          where: { phoneNumberId }
        });
        if (!integration || integration.status !== 'active') continue;

        const profileNameByWaId = new Map<string, string>();
        for (const c of value.contacts ?? []) {
          if (c.wa_id && c.profile?.name) {
            profileNameByWaId.set(c.wa_id, c.profile.name);
          }
        }

        // 1. Messages entrants
        for (const incoming of value.messages ?? []) {
          const existingInbox = await this.prisma.webhookInbox.findUnique({
            where: {
              integrationId_externalEventId: {
                integrationId: integration.id,
                externalEventId: incoming.id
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
              provider: 'meta_whatsapp',
              externalEventId: incoming.id,
              payloadHash,
              payload: incoming as unknown as Prisma.InputJsonValue,
              status: 'received'
            }
          });

          const { contact } = await this.crm.findOrCreateByIdentity({
            identityType: 'whatsapp',
            rawValue: incoming.from,
            displayName: profileNameByWaId.get(incoming.from),
            correlationId: params.correlationId
          });

          // Attribution publicitaire Meta Click-to-WhatsApp (FR-WHA-012)
          if (incoming.referral?.source_id || incoming.referral?.source_url) {
            const adSource = await this.prisma.acquisitionSource.findUnique({
              where: { code: 'social_inbound' }
            });
            if (adSource) {
              await this.prisma.contactSourceEvent.create({
                data: {
                  contactId: contact.id,
                  acquisitionSourceId: adSource.id,
                  originType: incoming.referral.source_type ?? 'meta_referral',
                  externalRef: incoming.referral.source_id ?? incoming.referral.source_url ?? null
                }
              });
            }
          }

          const now = incoming.timestamp
            ? new Date(Number(incoming.timestamp) * 1000)
            : new Date();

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
                unreadCount: { increment: 1 },
                ...(conversation.cycleStatus === 'waiting' ? { cycleStatus: 'open' } : {})
              }
            });
          }

          const msgType = this.mapMetaMessageType(incoming.type);
          const bodyText =
            incoming.text?.body ??
            incoming.image?.caption ??
            incoming.document?.filename ??
            null;

          const message = await this.prisma.message.create({
            data: {
              conversationId: conversation.id,
              direction: 'inbound',
              origin: 'customer',
              messageType: msgType,
              bodyText,
              externalMessageId: incoming.id,
              currentStatus: 'received',
              transcriptionStatus: msgType === 'audio' ? 'pending' : 'none',
              providerTimestamp: now
            }
          });

          // Opt-out immédiat sur mot-clé reconnu (FR-WHA-011 / QA-WF-11)
          const optedOut = isOptOutMessage(bodyText);
          if (optedOut) {
            for (const purpose of ['marketing', 'followup'] as const) {
              const prev = await this.prisma.communicationConsent.findUnique({
                where: {
                  contactId_channel_purpose: {
                    contactId: contact.id,
                    channel: 'whatsapp',
                    purpose
                  }
                }
              });
              await this.prisma.communicationConsent.upsert({
                where: {
                  contactId_channel_purpose: {
                    contactId: contact.id,
                    channel: 'whatsapp',
                    purpose
                  }
                },
                create: {
                  contactId: contact.id,
                  channel: 'whatsapp',
                  purpose,
                  status: 'opt_out',
                  source: 'whatsapp_inbound_keyword'
                },
                update: {
                  status: 'opt_out',
                  source: 'whatsapp_inbound_keyword'
                }
              });
              await this.prisma.consentEvent.create({
                data: {
                  contactId: contact.id,
                  channel: 'whatsapp',
                  purpose,
                  previousStatus: prev?.status ?? null,
                  newStatus: 'opt_out',
                  source: 'whatsapp_inbound_keyword',
                  reason: `Mot-clé opt-out reçu (${incoming.id})`
                }
              });
            }
          }

          // Paralléliser les 3 écritures post-message indépendantes pour maintenir une latence webhook < 500 ms (T6)
          await Promise.all([
            this.prisma.automationExecution.updateMany({
              where: { contactId: contact.id, status: 'pending' },
              data: { status: 'cancelled', skipOrErrorReason: 'customer_replied' }
            }),
            this.prisma.webhookInbox.update({
              where: {
                integrationId_externalEventId: {
                  integrationId: integration.id,
                  externalEventId: incoming.id
                }
              },
              data: { status: 'processed', processedAt: new Date() }
            }),
            this.outbox.enqueue({
              aggregateType: 'conversation',
              aggregateId: conversation.id,
              eventType: 'whatsapp.message_received',
              payload: {
                conversationId: conversation.id,
                messageId: message.id,
                contactId: contact.id,
                messageType: msgType,
                externalMediaId: incoming.audio?.id ?? incoming.image?.id ?? null,
                apiVersion: integration.apiVersion,
                optedOut,
                controlMode: conversation.controlMode,
                controlVersion: conversation.controlVersion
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
              messageType: msgType,
              optedOut
            }
          });

          accepted += 1;
        }

        // 2. Statuts de remise Meta (sent, delivered, read, failed)
        for (const st of value.statuses ?? []) {
          const msg = await this.prisma.message.findUnique({
            where: { externalMessageId: st.id }
          });
          if (!msg) continue;

          const mapped = this.mapMetaDeliveryStatus(st.status);
          const errorDetail = st.errors?.[0]
            ? `${st.errors[0].code ?? ''}: ${st.errors[0].title ?? ''}`.trim()
            : null;

          await this.prisma.messageStatusEvent.create({
            data: {
              messageId: msg.id,
              providerStatus: mapped,
              externalEventId: `${st.id}:${st.status}`,
              errorDetail,
              occurredAt: st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date()
            }
          });

          await this.prisma.message.update({
            where: { id: msg.id },
            data: {
              currentStatus: mapped,
              ...(errorDetail ? { errorMessage: errorDetail } : {})
            }
          });

          statusesUpdated += 1;
        }
      }
    }

    return { accepted, deduplicated, statusesUpdated };
  }

  /**
   * Envoi sortant contrôlé (US-07.03, QA-WF-12, QA-WF-14, FR-WHA-003..011).
   */
  async sendOutboundMessage(command: SendOutboundMessageCommand, now: Date = new Date()) {
    if (command.idempotencyKey) {
      const existing = await this.prisma.message.findUnique({
        where: { idempotencyKey: command.idempotencyKey }
      });
      if (existing) {
        return { message: existing, deduplicated: true };
      }
    }

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: command.conversationId },
      include: { integration: true }
    });
    if (!conversation) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation introuvable.'
      });
    }

    // Garde-fou reprise humaine immédiate (QA-WF-12)
    if (command.origin === 'ai') {
      if (
        conversation.controlMode !== 'ai_active' ||
        (command.expectedControlVersion !== undefined &&
          conversation.controlVersion !== command.expectedControlVersion)
      ) {
        throw new ConflictException({
          code: 'CONVERSATION_TAKEOVER_SUPERSEDED',
          message: 'La conversation est passée sous contrôle humain : envoi IA bloqué.'
        });
      }
    }

    const channel = conversation.integration.channel;
    const isSocialChannel = channel === 'facebook_messenger' || channel === 'instagram_dm';

    // Garde-fou opt-out (FR-WHA-011 / QA-WF-11)
    if (command.purpose === 'marketing' || command.purpose === 'followup') {
      const consent = await this.prisma.communicationConsent.findUnique({
        where: {
          contactId_channel_purpose: {
            contactId: conversation.contactId,
            channel,
            purpose: command.purpose
          }
        }
      });
      if (consent?.status === 'opt_out') {
        throw new UnprocessableEntityException({
          code: 'CONTACT_OPTED_OUT',
          message: 'Envoi bloqué : ce contact s’est désinscrit de ce type de communication.'
        });
      }
    }

    const within24h = isWithinMeta24hWindow(conversation.lastInboundAt, now);

    if (command.messageType === 'text') {
      if (!isSocialChannel && !within24h) {
        throw new UnprocessableEntityException({
          code: 'WHATSAPP_24H_WINDOW_CLOSED',
          message:
            'Fenêtre de service WhatsApp 24h fermée : utilisez un template Meta approuvé (aucune substitution en texte libre).'
        });
      }
      if (!command.bodyText || command.bodyText.trim().length === 0) {
        throw new BadRequestException({
          code: 'MESSAGE_BODY_REQUIRED',
          message: 'Le texte du message est obligatoire.'
        });
      }
    }

    let approvedTemplate: { name: string; languageCode: string; bodyPreview: string } | null = null;
    if (command.messageType === 'template') {
      if (isSocialChannel) {
        throw new UnprocessableEntityException({
          code: 'SOCIAL_TEMPLATE_UNSUPPORTED',
          message: 'Les templates WhatsApp ne s’appliquent pas aux canaux Messenger / Instagram DM.'
        });
      }
      const lang = command.templateLanguage ?? 'fr';
      const tpl = await this.prisma.messageTemplate.findUnique({
        where: {
          integrationId_name_languageCode: {
            integrationId: conversation.integrationId,
            name: command.templateName ?? '',
            languageCode: lang
          }
        }
      });
      if (!tpl || tpl.status !== 'approved') {
        throw new UnprocessableEntityException({
          code: 'WHATSAPP_TEMPLATE_NOT_APPROVED',
          message:
            'Le template WhatsApp requis est introuvable ou non approuvé par Meta. Envoi bloqué sans substitution silencieuse.'
        });
      }
      approvedTemplate = tpl;
    }

    const identity = isSocialChannel
      ? await this.prisma.contactIdentity.findFirst({
          where: { contactId: conversation.contactId, identityType: 'social' },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }]
        })
      : await this.prisma.contactIdentity.findFirst({
          where: {
            contactId: conversation.contactId,
            identityType: { in: ['whatsapp', 'phone'] }
          },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }]
        });
    if (!identity) {
      throw new UnprocessableEntityException({
        code: isSocialChannel ? 'CONTACT_SOCIAL_IDENTITY_MISSING' : 'CONTACT_WHATSAPP_IDENTITY_MISSING',
        message: isSocialChannel
          ? 'Aucun identifiant Messenger/Instagram n’est rattaché à ce contact.'
          : 'Aucun numéro WhatsApp/téléphone n’est rattaché à ce contact.'
      });
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'outbound',
        origin: command.origin,
        authorUserId: command.authorUserId ?? null,
        messageType: command.messageType,
        bodyText: command.bodyText?.trim() ?? approvedTemplate?.bodyPreview ?? null,
        templateName: approvedTemplate?.name ?? null,
        currentStatus: 'queued',
        idempotencyKey: command.idempotencyKey ?? null
      }
    });

    try {
      let sent: { externalMessageId: string };
      if (isSocialChannel) {
        if (!this.adapter.sendSocialTextMessage) {
          throw new Error('SOCIAL_SEND_ADAPTER_UNSUPPORTED');
        }
        const prefix = `${channel}:`;
        const recipientPsid = identity.normalizedValue.startsWith(prefix)
          ? identity.normalizedValue.slice(prefix.length)
          : identity.rawValue.startsWith(prefix)
            ? identity.rawValue.slice(prefix.length)
            : identity.rawValue;
        sent = await this.adapter.sendSocialTextMessage({
          channel,
          pageOrIgId: conversation.integration.phoneNumberId,
          apiVersion: conversation.integration.apiVersion,
          recipientPsid,
          bodyText: command.bodyText!.trim()
        });
      } else {
        sent =
          command.messageType === 'text'
            ? await this.adapter.sendTextMessage({
                phoneNumberId: conversation.integration.phoneNumberId,
                apiVersion: conversation.integration.apiVersion,
                toPhone: identity.normalizedValue,
                bodyText: command.bodyText!.trim()
              })
            : await this.adapter.sendTemplateMessage({
                phoneNumberId: conversation.integration.phoneNumberId,
                apiVersion: conversation.integration.apiVersion,
                toPhone: identity.normalizedValue,
                templateName: approvedTemplate!.name,
                languageCode: approvedTemplate!.languageCode,
                variables: command.templateVariables
              });
      }

      const updated = await this.prisma.message.update({
        where: { id: message.id },
        data: {
          externalMessageId: sent.externalMessageId,
          currentStatus: 'sent'
        }
      });

      await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: new Date() }
      });

      this.realtime.publish({
        type: 'conversation.message_sent',
        requiredPermissions: ['conversations:view:all', 'conversations:view:assigned_only'],
        globalViewPermission: 'conversations:view:all',
        assignedUserId: conversation.assignedToId,
        payload: {
          conversationId: conversation.id,
          messageId: updated.id,
          origin: command.origin,
          status: 'sent'
        }
      });

      return { message: updated, deduplicated: false };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'WHATSAPP_SEND_FAILED';
      const failed = await this.prisma.message.update({
        where: { id: message.id },
        data: {
          currentStatus: 'failed',
          errorCode: 'PROVIDER_ERROR',
          errorMessage: errMsg.slice(0, 500)
        }
      });

      await this.prisma.messageStatusEvent.create({
        data: {
          messageId: message.id,
          providerStatus: 'failed',
          errorDetail: errMsg.slice(0, 500)
        }
      });

      return { message: failed, deduplicated: false };
    }
  }

  async listIntegrations() {
    return this.prisma.channelIntegration.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async upsertIntegration(
    dto: UpsertChannelIntegrationDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const integration = await this.prisma.channelIntegration.upsert({
      where: { phoneNumberId: dto.phoneNumberId.trim() },
      create: {
        channel: 'whatsapp',
        accountExternalId: dto.accountExternalId.trim(),
        phoneNumberId: dto.phoneNumberId.trim(),
        displayPhone: dto.displayPhone.trim(),
        apiVersion: dto.apiVersion ?? 'v21.0',
        secretRef: dto.secretRef.trim(),
        status: 'active'
      },
      update: {
        accountExternalId: dto.accountExternalId.trim(),
        displayPhone: dto.displayPhone.trim(),
        apiVersion: dto.apiVersion ?? 'v21.0',
        secretRef: dto.secretRef.trim(),
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'whatsapp.integration_upserted',
      entityType: 'channel_integration',
      entityId: integration.id,
      afterState: { phoneNumberId: integration.phoneNumberId, apiVersion: integration.apiVersion },
      correlationId
    });
    return integration;
  }

  async listTemplates(integrationId?: string) {
    return this.prisma.messageTemplate.findMany({
      where: integrationId ? { integrationId } : undefined,
      orderBy: [{ name: 'asc' }, { languageCode: 'asc' }]
    });
  }

  async upsertTemplate(
    dto: UpsertMessageTemplateDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const languageCode = dto.languageCode ?? 'fr';
    const template = await this.prisma.messageTemplate.upsert({
      where: {
        integrationId_name_languageCode: {
          integrationId: dto.integrationId,
          name: dto.name.trim(),
          languageCode
        }
      },
      create: {
        integrationId: dto.integrationId,
        name: dto.name.trim(),
        languageCode,
        category: dto.category,
        status: dto.status,
        bodyPreview: dto.bodyPreview.trim(),
        variablesSchema: (dto.variablesSchema ?? []) as Prisma.InputJsonValue
      },
      update: {
        category: dto.category,
        status: dto.status,
        bodyPreview: dto.bodyPreview.trim(),
        variablesSchema: (dto.variablesSchema ?? []) as Prisma.InputJsonValue
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'whatsapp.template_upserted',
      entityType: 'message_template',
      entityId: template.id,
      afterState: { name: template.name, status: template.status, category: template.category },
      correlationId
    });
    return template;
  }

  /**
   * Synchronise les templates approuvés depuis Meta Cloud API pour une intégration d'instance.
   */
  async syncTemplatesFromMeta(
    integrationId: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const integration = await this.prisma.channelIntegration.findUnique({
      where: { id: integrationId }
    });
    if (!integration) {
      throw new NotFoundException({
        code: 'WHATSAPP_INTEGRATION_NOT_FOUND',
        message: 'Intégration WhatsApp introuvable.'
      });
    }
    if (!this.adapter.fetchTemplates) {
      throw new UnprocessableEntityException({
        code: 'WHATSAPP_TEMPLATE_SYNC_UNSUPPORTED',
        message: 'L’adaptateur WhatsApp actif ne supporte pas la synchronisation distante des templates.'
      });
    }

    const remoteTemplates = await this.adapter.fetchTemplates({
      accountExternalId: integration.accountExternalId,
      apiVersion: integration.apiVersion
    });

    const synced = [];
    for (const tpl of remoteTemplates) {
      const saved = await this.prisma.messageTemplate.upsert({
        where: {
          integrationId_name_languageCode: {
            integrationId: integration.id,
            name: tpl.name,
            languageCode: tpl.languageCode
          }
        },
        create: {
          integrationId: integration.id,
          name: tpl.name,
          languageCode: tpl.languageCode,
          category: tpl.category,
          status: tpl.status,
          bodyPreview: tpl.bodyPreview,
          variablesSchema: [] as Prisma.InputJsonValue
        },
        update: {
          category: tpl.category,
          status: tpl.status,
          bodyPreview: tpl.bodyPreview
        }
      });
      synced.push(saved);
    }

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'whatsapp.templates_synced',
      entityType: 'channel_integration',
      entityId: integration.id,
      afterState: { syncedCount: synced.length },
      correlationId
    });

    return { integrationId: integration.id, syncedCount: synced.length, templates: synced };
  }

  private mapMetaMessageType(type: string | undefined): MessageType {
    switch (type) {
      case 'audio':
        return 'audio';
      case 'image':
        return 'image';
      case 'document':
        return 'document';
      case 'interactive':
        return 'interactive';
      default:
        return 'text';
    }
  }

  private mapMetaDeliveryStatus(status: string): MessageDeliveryStatus {
    switch (status.toLowerCase()) {
      case 'sent':
        return 'sent';
      case 'delivered':
        return 'delivered';
      case 'read':
        return 'read';
      case 'failed':
        return 'failed';
      default:
        return 'sent';
    }
  }
}
