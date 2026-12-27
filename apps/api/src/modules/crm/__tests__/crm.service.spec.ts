import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import { CrmService, resolveMergedConsentStatus } from '../crm.service';
import { normalizePhoneNumber } from '../phone-normalizer';

const MANAGER_ACTOR: AuthenticatedActor = {
  userId: 'usr-mgr-1',
  email: 'mgr@instance.invalid',
  fullName: 'Responsable Commercial',
  sessionId: 'sess-mgr',
  roleCodes: ['sales_manager'],
  permissions: ['crm:view:all', 'crm:create:all', 'crm:update:all', 'crm:assign:all']
};

const SALES_REP_A: AuthenticatedActor = {
  userId: 'usr-rep-a',
  email: 'rep-a@instance.invalid',
  fullName: 'Commercial A',
  sessionId: 'sess-a',
  roleCodes: ['sales_rep'],
  permissions: ['crm:view:assigned_only', 'crm:update:assigned_only']
};

describe('EP-05 — CrmService, normalisation & fusion opt-out (QA-WF-16)', () => {
  it('normalise un numéro avec ou sans indicatif en s’appuyant exclusivement sur l’indicatif configuré', () => {
    expect(normalizePhoneNumber('07 12 34 56 78', '+225')).toBe('+225712345678');
    expect(normalizePhoneNumber('+225 71 23 45 678', '+225')).toBe('+225712345678');
    expect(normalizePhoneNumber('00225 712345678', '+225')).toBe('+225712345678');
    expect(normalizePhoneNumber('77-123-45-67', '+221')).toBe('+221771234567');
  });

  it('applique la priorité stricte de l’opt-out dans toutes les combinaisons de fusion', () => {
    expect(resolveMergedConsentStatus('opt_out', 'opt_in')).toBe('opt_out');
    expect(resolveMergedConsentStatus('opt_in', 'opt_out')).toBe('opt_out');
    expect(resolveMergedConsentStatus('opt_out', undefined)).toBe('opt_out');
    expect(resolveMergedConsentStatus('opt_in', 'unknown')).toBe('opt_in');
    expect(resolveMergedConsentStatus(undefined, undefined)).toBe('unknown');
  });

  it('refuse par 403 IDOR l’accès d’un commercial restreint à un contact affecté à un autre commercial', async () => {
    const prisma = {
      contact: {
        findUnique: vi.fn(async () => ({
          id: 'cnt-other',
          fullName: 'Client Autre',
          assignedToId: 'usr-rep-b',
          identities: [],
          consents: [],
          consentEvents: [],
          notes: [],
          followUps: [],
          opportunities: [],
          assignmentHistory: [],
          orders: []
        }))
      }
    };
    const crm = new CrmService(
      prisma as unknown as PrismaService,
      { record: vi.fn() } as unknown as AuditService
    );

    await expect(crm.getContactTimeline('cnt-other', SALES_REP_A)).rejects.toThrow(
      ForbiddenException
    );
  });

  it('QA-WF-16 : fusionne deux fiches, transfère les identités/commandes et impose l’opt-out sur la fiche cible', async () => {
    const upsertedConsents: Array<Record<string, unknown>> = [];
    const createdConsentEvents: Array<Record<string, unknown>> = [];
    const updatedIdentities: Array<Record<string, unknown>> = [];
    let ordersMovedTo: string | null = null;

    const sourceContact = {
      id: 'cnt-source',
      fullName: 'Prospect Doublon',
      lifecycleStatus: 'customer' as const,
      mergedIntoContactId: null,
      identities: [
        { id: 'id-src-1', identityType: 'whatsapp', normalizedValue: '+221770000002' }
      ],
      consents: [
        { id: 'c-src-1', channel: 'whatsapp', purpose: 'marketing', status: 'opt_out' as const }
      ]
    };

    const targetContact = {
      id: 'cnt-target',
      fullName: 'Client Principal',
      lifecycleStatus: 'prospect' as const,
      mergedIntoContactId: null,
      identities: [
        { id: 'id-tgt-1', identityType: 'phone', normalizedValue: '+221770000001' }
      ],
      consents: [
        { id: 'c-tgt-1', channel: 'whatsapp', purpose: 'marketing', status: 'opt_in' as const }
      ]
    };

    const tx = {
      contact: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === 'cnt-source' ? sourceContact : where.id === 'cnt-target' ? targetContact : null
        ),
        update: vi.fn(async () => ({}))
      },
      contactIdentity: {
        update: vi.fn(async (args: Record<string, unknown>) => {
          updatedIdentities.push(args);
          return {};
        })
      },
      opportunity: { updateMany: vi.fn(async () => ({ count: 1 })) },
      salesOrder: {
        updateMany: vi.fn(async ({ data }: { data: { contactId: string } }) => {
          ordersMovedTo = data.contactId;
          return { count: 2 };
        })
      },
      contactNote: { updateMany: vi.fn(async () => ({ count: 1 })) },
      followUp: { updateMany: vi.fn(async () => ({ count: 1 })) },
      contactSourceEvent: { updateMany: vi.fn(async () => ({ count: 1 })) },
      communicationConsent: {
        upsert: vi.fn(async ({ update }: { update: Record<string, unknown> }) => {
          upsertedConsents.push(update);
          return {};
        })
      },
      consentEvent: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createdConsentEvents.push(data);
          return {};
        })
      },
      contactMerge: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'merge-1',
          ...data
        }))
      }
    };

    const prisma = {
      $transaction: vi.fn(async <T>(cb: (t: typeof tx) => Promise<T>) => cb(tx))
    };
    const audit = { record: vi.fn(async () => ({})) };
    const crm = new CrmService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService
    );

    const merge = await crm.mergeContacts(
      {
        sourceContactId: 'cnt-source',
        targetContactId: 'cnt-target',
        reason: 'Doublon confirmé sur numéro secondaire'
      },
      MANAGER_ACTOR,
      'corr-merge-1'
    );

    expect(merge.optOutPreserved).toBe(true);
    expect(merge.mergedIdentitiesCount).toBe(1);
    expect(updatedIdentities).toHaveLength(1);
    expect(ordersMovedTo).toBe('cnt-target');
    expect(upsertedConsents[0]?.status).toBe('opt_out');
    expect(createdConsentEvents[0]?.newStatus).toBe('opt_out');
    expect(createdConsentEvents[0]?.previousStatus).toBe('opt_in');
    expect(audit.record).toHaveBeenCalledTimes(1);
  });
});
