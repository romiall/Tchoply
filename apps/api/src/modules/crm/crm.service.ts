import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  CommunicationChannel,
  ConsentPurpose,
  ConsentStatus,
  ContactIdentityType,
  Prisma
} from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import type {
  AddContactNoteDto,
  AssignContactDto,
  ChangeOpportunityStageDto,
  CreateContactDto,
  CreateFollowUpDto,
  CreateOpportunityDto,
  MergeContactsDto,
  RecordConsentDto,
  UpdateContactDto
} from './crm.dto';
import { normalizeContactIdentity } from './phone-normalizer';

/**
 * Règle de résolution des consentements lors d'une fusion (Workflows §10.1, QA-WF-16) :
 * si l'une des fiches porte un opt-out actif sur un couple (canal, finalité),
 * l'opt-out prévaut systématiquement.
 */
export function resolveMergedConsentStatus(
  sourceStatus: ConsentStatus | undefined,
  targetStatus: ConsentStatus | undefined
): ConsentStatus {
  if (sourceStatus === 'opt_out' || targetStatus === 'opt_out') {
    return 'opt_out';
  }
  if (targetStatus === 'opt_in' || sourceStatus === 'opt_in') {
    return 'opt_in';
  }
  return 'unknown';
}

@Injectable()
export class CrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  private async getInstanceDialCode(): Promise<string> {
    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' },
      select: { phoneDialCode: true }
    });
    return profile?.phoneDialCode ?? '+000';
  }

  private assertContactAccess(
    contact: { assignedToId: string | null },
    actor: AuthenticatedActor
  ): void {
    if (actor.permissions.includes('crm:view:all')) {
      return;
    }
    if (contact.assignedToId !== actor.userId) {
      throw new ForbiddenException({
        code: 'CRM_SCOPE_FORBIDDEN',
        message: 'Vous ne pouvez accéder qu’aux contacts qui vous sont affectés.'
      });
    }
  }

  async listContacts(
    params: { search?: string; lifecycleStatus?: 'prospect' | 'customer' | 'archived'; page?: number; pageSize?: number },
    actor: AuthenticatedActor
  ) {
    const page = Math.max(params.page ?? 1, 1);
    const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 100);
    const dialCode = await this.getInstanceDialCode();
    const rawSearch = params.search?.trim();
    const normalizedPhoneSearch = rawSearch
      ? normalizeContactIdentity('phone', rawSearch, dialCode)
      : undefined;

    const hasGlobalScope = actor.permissions.includes('crm:view:all');
    const where: Prisma.ContactWhereInput = {
      mergedIntoContactId: null,
      ...(hasGlobalScope ? {} : { assignedToId: actor.userId }),
      ...(params.lifecycleStatus ? { lifecycleStatus: params.lifecycleStatus } : {}),
      ...(rawSearch
        ? {
            OR: [
              { fullName: { contains: rawSearch, mode: 'insensitive' } },
              {
                identities: {
                  some: {
                    OR: [
                      { rawValue: { contains: rawSearch, mode: 'insensitive' } },
                      ...(normalizedPhoneSearch
                        ? [{ normalizedValue: { contains: normalizedPhoneSearch } }]
                        : [])
                    ]
                  }
                }
              }
            ]
          }
        : {})
    };

    const [total, items] = await Promise.all([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { updatedAt: 'desc' },
        include: {
          identities: true,
          consents: true,
          tags: true,
          _count: { select: { opportunities: true, orders: true } }
        }
      })
    ]);

    return { page, pageSize, total, items };
  }

  async createContact(dto: CreateContactDto, actor: AuthenticatedActor, correlationId: string) {
    const dialCode = await this.getInstanceDialCode();
    const normalizedValue = normalizeContactIdentity(dto.identityType, dto.identityValue, dialCode);
    if (!normalizedValue) {
      throw new BadRequestException({
        code: 'CONTACT_IDENTITY_INVALID',
        message: 'L’identifiant de contact fourni est invalide.'
      });
    }

    const assignedToId = dto.assignedToId ?? actor.userId;

    return this.prisma.$transaction(async (tx) => {
      const contact = await tx.contact.create({
        data: {
          fullName: dto.fullName.trim(),
          contactType: dto.contactType ?? 'individual',
          lifecycleStatus: 'prospect',
          assignedToId,
          customFields: (dto.customFields ?? {}) as Prisma.InputJsonValue,
          identities: {
            create: {
              identityType: dto.identityType,
              rawValue: dto.identityValue.trim(),
              normalizedValue,
              isPrimary: true,
              isVerified: false
            }
          }
        },
        include: { identities: true, consents: true }
      });

      if (dto.acquisitionSourceCode) {
        const source = await tx.acquisitionSource.findUnique({
          where: { code: dto.acquisitionSourceCode }
        });
        if (source) {
          await tx.contactSourceEvent.create({
            data: {
              contactId: contact.id,
              acquisitionSourceId: source.id,
              originType: 'manual_create',
              recordedById: actor.userId
            }
          });
        }
      }

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'crm.contact_created',
          entityType: 'contact',
          entityId: contact.id,
          afterState: {
            fullName: contact.fullName,
            identityType: dto.identityType,
            normalizedValue
          },
          correlationId
        },
        tx
      );

      return contact;
    });
  }

  /**
   * Création/rattachement automatique depuis un canal entrant (FR-CRM-002) :
   * recherche l'identité normalisée avant de créer une nouvelle fiche afin
   * d'éviter les doublons systématiques.
   */
  async findOrCreateByIdentity(params: {
    identityType: ContactIdentityType;
    rawValue: string;
    displayName?: string;
    correlationId: string;
  }) {
    const dialCode = await this.getInstanceDialCode();
    const normalizedValue = normalizeContactIdentity(
      params.identityType,
      params.rawValue,
      dialCode
    );

    const existingIdentity = await this.prisma.contactIdentity.findFirst({
      where: {
        identityType: params.identityType,
        normalizedValue,
        contact: { mergedIntoContactId: null }
      },
      include: { contact: { include: { identities: true, consents: true } } }
    });

    if (existingIdentity) {
      return { contact: existingIdentity.contact, created: false };
    }

    const created = await this.prisma.contact.create({
      data: {
        fullName: params.displayName?.trim() || normalizedValue,
        contactType: 'individual',
        lifecycleStatus: 'prospect',
        identities: {
          create: {
            identityType: params.identityType,
            rawValue: params.rawValue.trim(),
            normalizedValue,
            isPrimary: true,
            isVerified: params.identityType === 'whatsapp'
          }
        }
      },
      include: { identities: true, consents: true }
    });

    await this.audit.record({
      actorType: 'system',
      action: 'crm.contact_auto_created',
      entityType: 'contact',
      entityId: created.id,
      afterState: { identityType: params.identityType, normalizedValue },
      correlationId: params.correlationId
    });

    return { contact: created, created: true };
  }

  async getContactTimeline(contactId: string, actor: AuthenticatedActor) {
    const contact = await this.prisma.contact.findUnique({
      where: { id: contactId },
      include: {
        identities: true,
        consents: true,
        consentEvents: { orderBy: { createdAt: 'desc' }, take: 30 },
        notes: { orderBy: { createdAt: 'desc' }, take: 30 },
        followUps: { orderBy: { dueAt: 'asc' }, take: 30 },
        opportunities: {
          include: { stageHistory: { orderBy: { createdAt: 'desc' }, take: 10 } },
          orderBy: { createdAt: 'desc' }
        },
        assignmentHistory: { orderBy: { createdAt: 'desc' }, take: 20 },
        orders: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalMinor: true,
            currencyCode: true,
            createdAt: true
          },
          orderBy: { createdAt: 'desc' },
          take: 25
        }
      }
    });

    if (!contact) {
      throw new NotFoundException({
        code: 'CONTACT_NOT_FOUND',
        message: 'Contact introuvable.'
      });
    }

    this.assertContactAccess(contact, actor);
    return contact;
  }

  async updateContact(
    contactId: string,
    dto: UpdateContactDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.contact.findUnique({ where: { id: contactId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
    }
    if (!actor.permissions.includes('crm:update:all') && existing.assignedToId !== actor.userId) {
      throw new ForbiddenException({
        code: 'CRM_SCOPE_FORBIDDEN',
        message: 'Modification réservée au commercial affecté ou à un responsable.'
      });
    }

    const updated = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.contactType !== undefined ? { contactType: dto.contactType } : {}),
        ...(dto.customFields !== undefined
          ? { customFields: dto.customFields as Prisma.InputJsonValue }
          : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'crm.contact_updated',
      entityType: 'contact',
      entityId: contactId,
      beforeState: { fullName: existing.fullName },
      afterState: { fullName: updated.fullName },
      correlationId
    });
    return updated;
  }

  async assignContact(
    contactId: string,
    dto: AssignContactDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.contact.findUnique({ where: { id: contactId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.contact.update({
        where: { id: contactId },
        data: { assignedToId: dto.assignedToId }
      });

      await tx.contactAssignmentHistory.create({
        data: {
          contactId,
          previousAssigneeId: existing.assignedToId,
          newAssigneeId: dto.assignedToId,
          actorId: actor.userId,
          reason: dto.reason?.trim() ?? null
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'crm.contact_assigned',
          entityType: 'contact',
          entityId: contactId,
          beforeState: { assignedToId: existing.assignedToId },
          afterState: { assignedToId: dto.assignedToId },
          reason: dto.reason ?? null,
          correlationId
        },
        tx
      );
      return updated;
    });
  }

  async addNote(
    contactId: string,
    dto: AddContactNoteDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.contact.findUnique({ where: { id: contactId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
    }
    this.assertContactAccess(existing, actor);

    const note = await this.prisma.contactNote.create({
      data: {
        contactId,
        authorId: actor.userId,
        content: dto.content.trim(),
        isInternal: true
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'crm.note_added',
      entityType: 'contact_note',
      entityId: note.id,
      afterState: { contactId, isInternal: true },
      correlationId
    });
    return note;
  }

  async createFollowUp(
    contactId: string,
    dto: CreateFollowUpDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.contact.findUnique({ where: { id: contactId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
    }
    this.assertContactAccess(existing, actor);

    const followUp = await this.prisma.followUp.create({
      data: {
        contactId,
        opportunityId: dto.opportunityId ?? null,
        assignedToId: actor.userId,
        dueAt: new Date(dto.dueAt),
        channel: dto.channel ?? 'whatsapp',
        notes: dto.notes?.trim() ?? null,
        status: 'pending'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'crm.followup_created',
      entityType: 'follow_up',
      entityId: followUp.id,
      afterState: { contactId, dueAt: followUp.dueAt.toISOString() },
      correlationId
    });
    return followUp;
  }

  async recordConsent(
    contactId: string,
    dto: RecordConsentDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const contact = await this.prisma.contact.findUnique({ where: { id: contactId } });
    if (!contact) {
      throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
    }

    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.communicationConsent.findUnique({
        where: {
          contactId_channel_purpose: {
            contactId,
            channel: dto.channel,
            purpose: dto.purpose
          }
        }
      });

      const updated = await tx.communicationConsent.upsert({
        where: {
          contactId_channel_purpose: {
            contactId,
            channel: dto.channel,
            purpose: dto.purpose
          }
        },
        create: {
          contactId,
          channel: dto.channel,
          purpose: dto.purpose,
          status: dto.status,
          source: dto.source.trim()
        },
        update: {
          status: dto.status,
          source: dto.source.trim()
        }
      });

      await tx.consentEvent.create({
        data: {
          contactId,
          channel: dto.channel,
          purpose: dto.purpose,
          previousStatus: previous?.status ?? null,
          newStatus: dto.status,
          source: dto.source.trim(),
          actorId: actor.userId,
          reason: dto.reason?.trim() ?? null
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'crm.consent_recorded',
          entityType: 'communication_consent',
          entityId: updated.id,
          beforeState: previous ? { status: previous.status } : null,
          afterState: { channel: dto.channel, purpose: dto.purpose, status: dto.status },
          reason: dto.reason ?? null,
          correlationId
        },
        tx
      );

      return updated;
    });
  }

  async detectDuplicates() {
    const identities = await this.prisma.contactIdentity.findMany({
      where: { contact: { mergedIntoContactId: null } },
      include: { contact: { select: { id: true, fullName: true, lifecycleStatus: true } } }
    });

    const grouped = new Map<string, typeof identities>();
    for (const ident of identities) {
      const key = `${ident.identityType}:${ident.normalizedValue}`;
      const list = grouped.get(key) ?? [];
      list.push(ident);
      grouped.set(key, list);
    }

    const duplicates = [];
    for (const [key, group] of grouped.entries()) {
      const distinctContactIds = new Set(group.map((g) => g.contactId));
      if (distinctContactIds.size > 1) {
        duplicates.push({
          key,
          normalizedValue: group[0]!.normalizedValue,
          contacts: Array.from(
            new Map(group.map((g) => [g.contact.id, g.contact])).values()
          )
        });
      }
    }
    return duplicates;
  }

  /**
   * Fusion contrôlée de deux fiches contact avec priorité absolue à l'opt-out
   * (FR-CRM-003, Workflows §10.1, QA-WF-16).
   */
  async mergeContacts(dto: MergeContactsDto, actor: AuthenticatedActor, correlationId: string) {
    if (dto.sourceContactId === dto.targetContactId) {
      throw new BadRequestException({
        code: 'CONTACT_MERGE_SAME_ID',
        message: 'Impossible de fusionner un contact avec lui-même.'
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const [source, target] = await Promise.all([
        tx.contact.findUnique({
          where: { id: dto.sourceContactId },
          include: { identities: true, consents: true }
        }),
        tx.contact.findUnique({
          where: { id: dto.targetContactId },
          include: { identities: true, consents: true }
        })
      ]);

      if (!source || !target) {
        throw new NotFoundException({
          code: 'CONTACT_NOT_FOUND',
          message: 'Contact source ou cible introuvable.'
        });
      }
      if (source.mergedIntoContactId !== null || target.mergedIntoContactId !== null) {
        throw new ConflictException({
          code: 'CONTACT_ALREADY_MERGED',
          message: 'Une des deux fiches a déjà été fusionnée.'
        });
      }

      // 1. Transférer les identités source en alias sans doublon exact
      const targetKeys = new Set(
        target.identities.map((i) => `${i.identityType}:${i.normalizedValue}`)
      );
      let mergedIdentitiesCount = 0;
      for (const ident of source.identities) {
        const key = `${ident.identityType}:${ident.normalizedValue}`;
        if (!targetKeys.has(key)) {
          await tx.contactIdentity.update({
            where: { id: ident.id },
            data: { contactId: target.id, isPrimary: false }
          });
          targetKeys.add(key);
          mergedIdentitiesCount += 1;
        }
      }

      // 2. Rattacher opportunités, commandes, notes, relances et sources sans perte d'historique
      await Promise.all([
        tx.opportunity.updateMany({ where: { contactId: source.id }, data: { contactId: target.id } }),
        tx.salesOrder.updateMany({ where: { contactId: source.id }, data: { contactId: target.id } }),
        tx.contactNote.updateMany({ where: { contactId: source.id }, data: { contactId: target.id } }),
        tx.followUp.updateMany({ where: { contactId: source.id }, data: { contactId: target.id } }),
        tx.contactSourceEvent.updateMany({ where: { contactId: source.id }, data: { contactId: target.id } })
      ]);

      // 3. Priorité stricte à l'opt-out (QA-WF-16)
      const targetConsentMap = new Map(
        target.consents.map((c) => [`${c.channel}:${c.purpose}`, c])
      );
      const sourceConsentMap = new Map(
        source.consents.map((c) => [`${c.channel}:${c.purpose}`, c])
      );
      const allKeys = new Set([...targetConsentMap.keys(), ...sourceConsentMap.keys()]);

      let optOutPreserved = false;
      for (const key of allKeys) {
        const [channel, purpose] = key.split(':') as [CommunicationChannel, ConsentPurpose];
        const src = sourceConsentMap.get(key);
        const tgt = targetConsentMap.get(key);
        const resolved = resolveMergedConsentStatus(src?.status, tgt?.status);

        if (resolved === 'opt_out') {
          optOutPreserved = true;
        }

        if (!tgt || tgt.status !== resolved) {
          await tx.communicationConsent.upsert({
            where: {
              contactId_channel_purpose: { contactId: target.id, channel, purpose }
            },
            create: {
              contactId: target.id,
              channel,
              purpose,
              status: resolved,
              source: 'contact_merge'
            },
            update: {
              status: resolved,
              source: 'contact_merge'
            }
          });

          await tx.consentEvent.create({
            data: {
              contactId: target.id,
              channel,
              purpose,
              previousStatus: tgt?.status ?? null,
              newStatus: resolved,
              source: 'contact_merge',
              actorId: actor.userId,
              reason: `Fusion depuis ${source.id} : ${dto.reason.trim()}`
            }
          });
        }
      }

      // 4. Conserver le statut client si l'une des fiches était déjà client
      if (source.lifecycleStatus === 'customer' && target.lifecycleStatus === 'prospect') {
        await tx.contact.update({
          where: { id: target.id },
          data: { lifecycleStatus: 'customer' }
        });
      }

      // 5. Archiver la fiche source et enregistrer contact_merge + audit
      await tx.contact.update({
        where: { id: source.id },
        data: { lifecycleStatus: 'archived', mergedIntoContactId: target.id }
      });

      const mergeRecord = await tx.contactMerge.create({
        data: {
          sourceContactId: source.id,
          targetContactId: target.id,
          actorId: actor.userId,
          reason: dto.reason.trim(),
          mergedIdentitiesCount,
          optOutPreserved
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'crm.contacts_merged',
          entityType: 'contact_merge',
          entityId: mergeRecord.id,
          afterState: {
            sourceContactId: source.id,
            targetContactId: target.id,
            mergedIdentitiesCount,
            optOutPreserved
          },
          reason: dto.reason.trim(),
          correlationId
        },
        tx
      );

      return mergeRecord;
    });
  }

  async listOpportunities(actor: AuthenticatedActor) {
    const hasGlobalScope = actor.permissions.includes('crm:view:all');
    const [stages, opportunities] = await Promise.all([
      this.prisma.pipelineStage.findMany({
        where: { status: 'active' },
        orderBy: { sortOrder: 'asc' }
      }),
      this.prisma.opportunity.findMany({
        where: hasGlobalScope ? undefined : { assignedToId: actor.userId },
        include: { contact: { select: { id: true, fullName: true } } },
        orderBy: { updatedAt: 'desc' }
      })
    ]);
    return { stages, opportunities };
  }

  async createOpportunity(
    dto: CreateOpportunityDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const contact = await this.prisma.contact.findUnique({ where: { id: dto.contactId } });
    if (!contact) {
      throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
    }
    this.assertContactAccess(contact, actor);

    const stageCode = dto.stageCode ?? 'new';
    const stage = await this.prisma.pipelineStage.findUnique({ where: { code: stageCode } });
    if (!stage || stage.status !== 'active') {
      throw new BadRequestException({
        code: 'PIPELINE_STAGE_INVALID',
        message: `Étape de pipeline invalide : ${stageCode}.`
      });
    }

    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' },
      select: { currencyCode: true }
    });

    return this.prisma.$transaction(async (tx) => {
      const opp = await tx.opportunity.create({
        data: {
          contactId: dto.contactId,
          title: dto.title.trim(),
          stageCode: stage.code,
          assignedToId: dto.assignedToId ?? actor.userId,
          estimatedValueMinor: dto.estimatedValueMinor ?? 0,
          currencyCode: profile?.currencyCode ?? 'XXX',
          status: stage.outcomeCategory
        }
      });

      await tx.opportunityStageHistory.create({
        data: {
          opportunityId: opp.id,
          fromStageCode: null,
          toStageCode: stage.code,
          actorId: actor.userId,
          reason: 'Création opportunité'
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'crm.opportunity_created',
          entityType: 'opportunity',
          entityId: opp.id,
          afterState: { contactId: opp.contactId, stageCode: opp.stageCode },
          correlationId
        },
        tx
      );
      return opp;
    });
  }

  async changeOpportunityStage(
    opportunityId: string,
    dto: ChangeOpportunityStageDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const [existing, stage] = await Promise.all([
      this.prisma.opportunity.findUnique({ where: { id: opportunityId } }),
      this.prisma.pipelineStage.findUnique({ where: { code: dto.stageCode } })
    ]);
    if (!existing) {
      throw new NotFoundException({ code: 'OPPORTUNITY_NOT_FOUND', message: 'Opportunité introuvable.' });
    }
    if (!stage || stage.status !== 'active') {
      throw new BadRequestException({
        code: 'PIPELINE_STAGE_INVALID',
        message: `Étape de pipeline invalide : ${dto.stageCode}.`
      });
    }
    if (!actor.permissions.includes('crm:update:all') && existing.assignedToId !== actor.userId) {
      throw new ForbiddenException({
        code: 'CRM_SCOPE_FORBIDDEN',
        message: 'Vous ne pouvez déplacer que vos opportunités affectées.'
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.opportunity.update({
        where: { id: opportunityId },
        data: { stageCode: stage.code, status: stage.outcomeCategory }
      });

      await tx.opportunityStageHistory.create({
        data: {
          opportunityId,
          fromStageCode: existing.stageCode,
          toStageCode: stage.code,
          actorId: actor.userId,
          reason: dto.reason?.trim() ?? null
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'crm.opportunity_stage_changed',
          entityType: 'opportunity',
          entityId: opportunityId,
          beforeState: { stageCode: existing.stageCode },
          afterState: { stageCode: stage.code },
          reason: dto.reason ?? null,
          correlationId
        },
        tx
      );
      return updated;
    });
  }
}
