import {
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import type {
  ApproveCampaignDto,
  CreateCampaignDto,
  UpdateCampaignDto
} from './campaigns.dto';

/**
 * Module V1 Extended M10_CAMPAIGNS — Campagnes ciblées validées humainement (US-14.01, QA-EXT-01).
 * Invariants :
 * 1. Aucun envoi sans approbation humaine explicite sur la révision courante.
 * 2. Toute modification de l'audience ou du template invalide automatiquement l'approbation.
 * 3. Recontrôle individuel du statut opt_out immédiatement avant chaque envoi destinataire.
 */
@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppService,
    private readonly audit: AuditService
  ) {}

  async listCampaigns() {
    return this.prisma.campaign.findMany({
      include: { _count: { select: { recipients: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
  }

  async getCampaign(id: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id },
      include: {
        recipients: {
          include: { contact: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'asc' },
          take: 500
        }
      }
    });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campagne introuvable.' });
    }
    return campaign;
  }

  async createCampaign(
    dto: CreateCampaignDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.campaign.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'CAMPAIGN_CODE_EXISTS',
        message: 'Une campagne existe déjà avec ce code.'
      });
    }

    const campaign = await this.prisma.campaign.create({
      data: {
        code,
        name: dto.name.trim(),
        templateName: dto.templateName.trim(),
        templateLanguage: dto.templateLanguage?.trim() ?? 'fr',
        audienceFilter: (dto.audienceFilter ?? {}) as Prisma.InputJsonValue,
        status: 'draft',
        revision: 1,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        createdById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'campaigns.created',
      entityType: 'campaign',
      entityId: campaign.id,
      afterState: { code: campaign.code, templateName: campaign.templateName, status: 'draft' },
      correlationId
    });

    return campaign;
  }

  /**
   * Modification d'une campagne : toute modification du template ou de l'audience
   * invalide obligatoirement une approbation précédente (QA-EXT-01).
   */
  async updateCampaign(
    id: string,
    dto: UpdateCampaignDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.campaign.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campagne introuvable.' });
    }
    if (existing.status === 'sending' || existing.status === 'completed') {
      throw new ConflictException({
        code: 'CAMPAIGN_NOT_EDITABLE',
        message: `Impossible de modifier une campagne au statut "${existing.status}".`
      });
    }

    const sensitiveChanged =
      (dto.templateName !== undefined && dto.templateName.trim() !== existing.templateName) ||
      (dto.templateLanguage !== undefined && dto.templateLanguage.trim() !== existing.templateLanguage) ||
      dto.audienceFilter !== undefined;

    const updated = await this.prisma.campaign.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.templateName !== undefined ? { templateName: dto.templateName.trim() } : {}),
        ...(dto.templateLanguage !== undefined ? { templateLanguage: dto.templateLanguage.trim() } : {}),
        ...(dto.audienceFilter !== undefined
          ? { audienceFilter: dto.audienceFilter as Prisma.InputJsonValue }
          : {}),
        ...(sensitiveChanged
          ? {
              status: 'draft',
              revision: { increment: 1 },
              approvedRevision: null,
              approvedById: null,
              approvedAt: null
            }
          : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: sensitiveChanged ? 'campaigns.updated_approval_invalidated' : 'campaigns.updated',
      entityType: 'campaign',
      entityId: id,
      beforeState: { status: existing.status, revision: existing.revision },
      afterState: { status: updated.status, revision: updated.revision, approvedById: updated.approvedById },
      correlationId
    });

    return updated;
  }

  /**
   * Prévisualise et prépare l'audience éligible (exclut déjà les opt-out connus au moment du staging).
   */
  async prepareAudience(id: string, actor: AuthenticatedActor, correlationId: string) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id } });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campagne introuvable.' });
    }
    if (campaign.status === 'sending' || campaign.status === 'completed') {
      throw new ConflictException({
        code: 'CAMPAIGN_ALREADY_RUNNING_OR_DONE',
        message: 'Audience non modifiable sur une campagne en cours ou terminée.'
      });
    }

    const filter = (campaign.audienceFilter ?? {}) as {
      lifecycleStatus?: 'prospect' | 'customer';
      tag?: string;
    };

    const contacts = await this.prisma.contact.findMany({
      where: {
        mergedIntoContactId: null,
        ...(filter.lifecycleStatus ? { lifecycleStatus: filter.lifecycleStatus } : {}),
        ...(filter.tag ? { tags: { some: { tag: filter.tag } } } : {})
      },
      include: {
        consents: { where: { channel: 'whatsapp', purpose: 'marketing' } }
      },
      take: 1000
    });

    let eligibleCount = 0;
    let excludedOptOutCount = 0;

    await this.prisma.$transaction(async (tx) => {
      await tx.campaignRecipient.deleteMany({ where: { campaignId: id } });

      for (const c of contacts) {
        const consent = c.consents[0]?.status ?? 'unknown';
        if (consent === 'opt_out') {
          excludedOptOutCount += 1;
          await tx.campaignRecipient.create({
            data: {
              campaignId: id,
              contactId: c.id,
              status: 'skipped_opt_out',
              consentSnapshot: 'opt_out',
              skipOrErrorReason: 'excluded_at_audience_staging'
            }
          });
        } else {
          eligibleCount += 1;
          await tx.campaignRecipient.create({
            data: {
              campaignId: id,
              contactId: c.id,
              status: 'pending',
              consentSnapshot: consent
            }
          });
        }
      }

      await tx.campaign.update({
        where: { id },
        data: { status: 'pending_approval' }
      });
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'campaigns.audience_prepared',
      entityType: 'campaign',
      entityId: id,
      afterState: { eligibleCount, excludedOptOutCount, status: 'pending_approval' },
      correlationId
    });

    return { campaignId: id, status: 'pending_approval', eligibleCount, excludedOptOutCount };
  }

  /**
   * Validation humaine explicite obligatoire avant envoi (distincte de la création/modification).
   */
  async approveCampaign(
    id: string,
    dto: ApproveCampaignDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id } });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campagne introuvable.' });
    }
    if (campaign.status !== 'pending_approval' && campaign.status !== 'audience_ready') {
      throw new ConflictException({
        code: 'CAMPAIGN_NOT_READY_FOR_APPROVAL',
        message: `Préparez d’abord l’audience avant d’approuver cette campagne (statut actuel : ${campaign.status}).`
      });
    }

    const approved = await this.prisma.campaign.update({
      where: { id },
      data: {
        status: 'approved',
        approvedRevision: campaign.revision,
        approvedById: actor.userId,
        approvedAt: new Date()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'campaigns.approved',
      entityType: 'campaign',
      entityId: id,
      afterState: { approvedRevision: approved.approvedRevision, approvedById: actor.userId },
      reason: dto.approvalNotes?.trim() ?? null,
      correlationId
    });

    return approved;
  }

  /**
   * Exécution cadencée d'une campagne approuvée avec recontrôle individuel opt-out pré-envoi (QA-EXT-01).
   */
  async launchCampaign(id: string, actor: AuthenticatedActor, correlationId: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id },
      include: { recipients: { where: { status: 'pending' } } }
    });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campagne introuvable.' });
    }

    if (
      campaign.status !== 'approved' ||
      !campaign.approvedById ||
      campaign.approvedRevision !== campaign.revision
    ) {
      throw new ConflictException({
        code: 'CAMPAIGN_APPROVAL_REQUIRED',
        message:
          'Impossible de lancer une campagne sans approbation humaine valide sur sa révision courante.'
      });
    }

    await this.prisma.campaign.update({
      where: { id },
      data: { status: 'sending', startedAt: new Date() }
    });

    let sentCount = 0;
    let skippedOptOutCount = 0;
    let failedCount = 0;

    for (const recipient of campaign.recipients) {
      // Recontrôle individuel en base juste avant l'envoi (opt-out survenu entre approbation et envoi !)
      const liveConsent = await this.prisma.communicationConsent.findUnique({
        where: {
          contactId_channel_purpose: {
            contactId: recipient.contactId,
            channel: 'whatsapp',
            purpose: 'marketing'
          }
        }
      });

      if (liveConsent?.status === 'opt_out') {
        skippedOptOutCount += 1;
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: {
            status: 'skipped_opt_out',
            consentSnapshot: 'opt_out',
            skipOrErrorReason: 'opted_out_between_approval_and_send'
          }
        });
        continue;
      }

      const conversation = await this.prisma.conversation.findFirst({
        where: { contactId: recipient.contactId },
        orderBy: { updatedAt: 'desc' }
      });

      if (!conversation) {
        failedCount += 1;
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: { status: 'skipped_error', skipOrErrorReason: 'no_whatsapp_conversation' }
        });
        continue;
      }

      try {
        const res = await this.whatsapp.sendOutboundMessage({
          conversationId: conversation.id,
          origin: 'automation',
          authorUserId: actor.userId,
          messageType: 'template',
          templateName: campaign.templateName,
          templateLanguage: campaign.templateLanguage,
          purpose: 'marketing',
          idempotencyKey: `campaign:${campaign.id}:rev${campaign.revision}:contact:${recipient.contactId}`,
          correlationId
        });

        if (res.message.currentStatus === 'failed') {
          failedCount += 1;
          await this.prisma.campaignRecipient.update({
            where: { id: recipient.id },
            data: {
              status: 'failed',
              skipOrErrorReason: res.message.errorMessage ?? 'WHATSAPP_SEND_FAILED'
            }
          });
        } else {
          sentCount += 1;
          await this.prisma.campaignRecipient.update({
            where: { id: recipient.id },
            data: {
              status: 'sent',
              externalMessageId: res.message.externalMessageId ?? null,
              sentAt: new Date()
            }
          });
        }
      } catch (err) {
        failedCount += 1;
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: {
            status: 'failed',
            skipOrErrorReason: err instanceof Error ? err.message.slice(0, 280) : 'CAMPAIGN_SEND_ERROR'
          }
        });
      }
    }

    const completed = await this.prisma.campaign.update({
      where: { id },
      data: { status: 'completed', completedAt: new Date() }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'campaigns.launched',
      entityType: 'campaign',
      entityId: id,
      afterState: { sentCount, skippedOptOutCount, failedCount },
      correlationId
    });

    return { campaign: completed, sentCount, skippedOptOutCount, failedCount };
  }

  /**
   * Exécute automatiquement les campagnes APPROUVÉES HUMAINEMENT dont la date programmée est échue
   * (appelé par apps/worker — conserve intégralement QA-EXT-01 : jamais de campagne non approuvée).
   */
  async processScheduledApprovedCampaigns(
    now: Date = new Date()
  ): Promise<{ scanned: number; launched: number; failed: number }> {
    const due = await this.prisma.campaign.findMany({
      where: {
        status: 'approved',
        scheduledAt: { not: null, lte: now }
      },
      orderBy: { scheduledAt: 'asc' },
      take: 10,
      select: { id: true, approvedById: true }
    });

    let launched = 0;
    let failed = 0;
    for (const item of due) {
      try {
        await this.launchCampaign(
          item.id,
          {
            userId: item.approvedById ?? '00000000-0000-4000-8000-000000000002',
            email: 'worker-scheduler@tchoply.internal',
            fullName: 'Planificateur Campagnes Tchoply',
            sessionId: 'worker-scheduler',
            roleCodes: ['system'],
            permissions: ['automations:manage:all']
          },
          `worker-campaign-${item.id}`
        );
        launched += 1;
      } catch {
        failed += 1;
      }
    }
    return { scanned: due.length, launched, failed };
  }
}
