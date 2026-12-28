import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { WhatsAppService } from '../../whatsapp/whatsapp.service';
import { CampaignsService } from '../campaigns.service';

const MANAGER: AuthenticatedActor = {
  userId: 'usr-mgr',
  email: 'mgr@instance.invalid',
  fullName: 'Responsable Commercial',
  sessionId: 'sess-m',
  roleCodes: ['sales_manager'],
  permissions: ['automations:manage:all']
};

function createCampaignHarness(opts?: {
  status?: 'draft' | 'pending_approval' | 'approved';
  revision?: number;
  approvedRevision?: number | null;
  approvedById?: string | null;
  optOutContactIds?: string[];
}) {
  let campaign = {
    id: 'camp-1',
    code: 'REACT_01',
    name: 'Campagne Test',
    templateName: 'reactivation_offer',
    templateLanguage: 'fr',
    audienceFilter: { lifecycleStatus: 'prospect' },
    status: opts?.status ?? 'draft',
    revision: opts?.revision ?? 1,
    approvedRevision: opts?.approvedRevision ?? null,
    approvedById: opts?.approvedById ?? null,
    approvedAt: opts?.approvedById ? new Date() : null,
    recipients: [
      { id: 'rec-1', contactId: 'cnt-ok', status: 'pending' },
      { id: 'rec-2', contactId: 'cnt-optout', status: 'pending' }
    ]
  };

  const recipientUpdates: Array<Record<string, unknown>> = [];
  const optOuts = new Set(opts?.optOutContactIds ?? []);

  const prisma = {
    campaign: {
      findUnique: vi.fn(async () => campaign),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const nextRev =
          data.revision && typeof data.revision === 'object' && 'increment' in data.revision
            ? campaign.revision + 1
            : campaign.revision;
        campaign = { ...campaign, ...data, revision: nextRev } as typeof campaign;
        return campaign;
      })
    },
    campaignRecipient: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        recipientUpdates.push({ id: where.id, ...data });
        return data;
      })
    },
    communicationConsent: {
      findUnique: vi.fn(
        async ({
          where
        }: {
          where: { contactId_channel_purpose: { contactId: string } };
        }) =>
          optOuts.has(where.contactId_channel_purpose.contactId)
            ? { status: 'opt_out' }
            : { status: 'opt_in' }
      )
    },
    conversation: {
      findFirst: vi.fn(async ({ where }: { where: { contactId: string } }) => ({
        id: `conv-${where.contactId}`
      }))
    }
  } as unknown as PrismaService;

  const whatsapp = {
    sendOutboundMessage: vi.fn(async ({ conversationId }: { conversationId: string }) => ({
      message: { id: `m-${conversationId}`, currentStatus: 'sent', externalMessageId: `wamid-${conversationId}` },
      deduplicated: false
    }))
  } as unknown as WhatsAppService;

  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;

  const service = new CampaignsService(prisma, whatsapp, audit);
  return { service, whatsapp, recipientUpdates, getCampaign: () => campaign };
}

describe('CampaignsService — QA-EXT-01 (Approbation humaine & Recontrôle Opt-Out)', () => {
  it('bloque le lancement sans approbation humaine préalable (409)', async () => {
    const { service, whatsapp } = createCampaignHarness({ status: 'pending_approval' });

    await expect(service.launchCampaign('camp-1', MANAGER, 'corr-no-app')).rejects.toThrow(
      ConflictException
    );
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();
  });

  it('invalide automatiquement l’approbation si le template ou l’audience est modifié', async () => {
    const { service, getCampaign } = createCampaignHarness({
      status: 'approved',
      revision: 1,
      approvedRevision: 1,
      approvedById: MANAGER.userId
    });

    await service.updateCampaign(
      'camp-1',
      { templateName: 'new_template_v2' },
      MANAGER,
      'corr-edit'
    );

    expect(getCampaign().status).toBe('draft');
    expect(getCampaign().revision).toBe(2);
    expect(getCampaign().approvedById).toBeNull();
    expect(getCampaign().approvedRevision).toBeNull();

    await expect(service.launchCampaign('camp-1', MANAGER, 'corr-launch-after-edit')).rejects.toThrow(
      ConflictException
    );
  });

  it('recontrôle l’opt-out juste avant l’envoi et exclut individuellement le contact désinscrit', async () => {
    const { service, whatsapp, recipientUpdates } = createCampaignHarness({
      status: 'approved',
      revision: 1,
      approvedRevision: 1,
      approvedById: MANAGER.userId,
      optOutContactIds: ['cnt-optout']
    });

    const result = await service.launchCampaign('camp-1', MANAGER, 'corr-launch');

    expect(result.sentCount).toBe(1);
    expect(result.skippedOptOutCount).toBe(1);
    expect(whatsapp.sendOutboundMessage).toHaveBeenCalledTimes(1);
    const skipped = recipientUpdates.find((u) => u.id === 'rec-2');
    expect(skipped?.status).toBe('skipped_opt_out');
  });
});
