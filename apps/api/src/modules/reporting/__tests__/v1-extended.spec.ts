import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../../common/realtime/realtime-events.service';
import { AiGatewayService } from '../../ai/ai-gateway.service';
import {
  StubMediaAnalysisAdapter,
  StubSpeechToTextAdapter,
  StubTextProviderAdapter
} from '../../ai/ai-provider.interfaces';
import type { AiToolsService } from '../../ai/ai-tools.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import { AutomationsService } from '../../automations/automations.service';
import type { ConversationsService } from '../../conversations/conversations.service';
import { DeliveriesService } from '../../deliveries/deliveries.service';
import { buildSimplePdfBuffer, buildSimpleXlsxBuffer } from '../../imports-exports/document-generators';
import { ImportsExportsService } from '../../imports-exports/imports-exports.service';
import type { MediaService } from '../../media/media.service';
import type { NumberingService } from '../../settings/numbering.service';
import type { SettingsService } from '../../settings/settings.service';
import type { StockLedgerService } from '../../stocks/stock-ledger.service';
import type { WhatsAppService } from '../../whatsapp/whatsapp.service';
import { ReportingService } from '../reporting.service';

const ACCOUNTANT: AuthenticatedActor = {
  userId: 'usr-acc',
  email: 'acc@instance.invalid',
  fullName: 'Comptable',
  sessionId: 'sess-a',
  roleCodes: ['accountant'],
  permissions: ['finances:view:all', 'catalog:view_cost:all', 'orders:view:all', 'reports:export:all']
};

const SALES_REP: AuthenticatedActor = {
  userId: 'usr-sales',
  email: 'sales@instance.invalid',
  fullName: 'Commercial',
  sessionId: 'sess-s',
  roleCodes: ['sales_rep'],
  permissions: ['orders:view:assigned_only', 'conversations:reply:assigned_only']
};

describe('J5 V1 Extended — QA-EXT-02, QA-EXT-03, QA-EXT-05, QA-EXT-06 & US-15.03', () => {
  it('QA-EXT-02 : séquence multi-étapes respecte le plafond de fréquence et annule les étapes 2..N sur conversion', async () => {
    const updateMany = vi.fn(async () => ({ count: 2 }));
    const prisma = {
      automationDefinition: { findUnique: vi.fn(async () => ({ id: 'def-1', version: 1, status: 'active' })) },
      automationExecution: {
        count: vi.fn(async () => 2),
        findUnique: vi.fn(async () => ({
          id: 'step-1',
          definitionId: 'def-1',
          contactId: 'cnt-1',
          conversationId: 'conv-1',
          status: 'pending',
          createdAt: new Date('2026-12-27T10:00:00Z'),
          definition: { status: 'active', actionConfig: {} }
        })),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'step-1', ...data })),
        updateMany
      },
      communicationConsent: { findMany: vi.fn(async () => []) },
      salesOrder: { findFirst: vi.fn(async () => ({ id: 'ord-converted' })) }
    } as unknown as PrismaService;

    const auto = new AutomationsService(
      prisma,
      {} as WhatsAppService,
      {} as ConversationsService,
      new RealtimeEventsService(),
      { record: vi.fn(async () => undefined) } as unknown as AuditService
    );

    // 2 déjà en file + 2 nouvelles étapes > plafond 3 -> bloqué 409
    await expect(
      auto.scheduleMultiStepSequence(
        { definitionId: 'def-1', contactId: 'cnt-1', stepDelayMinutes: [60, 1440], maxPerContact7d: 3 },
        ACCOUNTANT,
        'corr-cap'
      )
    ).rejects.toThrow(ConflictException);

    // Exécution étape 1 alors que contact a converti -> skipped + annulation immédiate des étapes 2..N
    const step1Res = await auto.executeScheduledFollowUp('step-1', 'corr-conv');
    expect(step1Res.status).toBe('skipped');
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'cancelled', skipOrErrorReason: 'contact_already_converted' })
      })
    );
  });

  it('QA-EXT-03 : suggestion interne IA ne transmet JAMAIS au client et média désactivé passe en fallback', async () => {
    const prisma = {
      conversation: {
        findUnique: vi.fn(async () => ({
          id: 'conv-1',
          controlVersion: 1,
          messages: [{ direction: 'inbound', bodyText: 'Livrez-vous demain ?' }]
        }))
      },
      aiConfiguration: {
        findUnique: vi.fn(async ({ where }: { where: { category: string } }) =>
          where.category === 'media'
            ? { category: 'media', enabled: false, primaryProvider: 'unconfigured', primaryModel: 'none' }
            : { category: 'text', enabled: true, primaryProvider: 'stub', primaryModel: 'default' }
        )
      },
      aiInteraction: { create: vi.fn(async () => ({ id: 'int-ext-1' })) }
    } as unknown as PrismaService;

    const whatsapp = { sendOutboundMessage: vi.fn() } as unknown as WhatsAppService;
    const gateway = new AiGatewayService(
      prisma,
      {} as AiToolsService,
      whatsapp,
      {} as ConversationsService,
      new RealtimeEventsService(),
      { record: vi.fn(async () => undefined) } as unknown as AuditService,
      new StubTextProviderAdapter(),
      new StubSpeechToTextAdapter(),
      new StubMediaAnalysisAdapter()
    );

    const suggestion = await gateway.generateInternalSuggestion({
      conversationId: 'conv-1',
      kind: 'reply_draft',
      actor: SALES_REP,
      correlationId: 'corr-sug'
    });
    expect(suggestion.isInternalSuggestion).toBe(true);
    expect(suggestion.sentToCustomer).toBe(false);
    expect(whatsapp.sendOutboundMessage).not.toHaveBeenCalled();

    const mediaFallback = await gateway.analyzeMediaMessage({
      conversationId: 'conv-1',
      messageId: 'msg-img-1',
      mediaBuffer: Buffer.from('img'),
      mimeType: 'image/png',
      instruction: 'Identifier le produit',
      correlationId: 'corr-img'
    });
    expect(mediaFallback.status).toBe('fallback');
    expect(mediaFallback.reason).toBe('MEDIA_CAPABILITY_DISABLED');
    expect(mediaFallback.summary).toBeNull();
  });

  it('QA-EXT-05 : marge affichée inconnue (jamais 0) si coût manquant et bloquée au commercial (403)', async () => {
    const prisma = {
      companyProfile: { findUnique: vi.fn(async () => ({ currencyCode: 'USD', currencyExponent: 2, currencySymbol: '$' })) },
      salesOrder: {
        findMany: vi.fn(async () => [
          {
            lines: [
              { skuSnapshot: 'SKU-KNOWN', productNameSnapshot: 'Avec coût', quantity: 2, lineTotalMinor: 10000, unitCostMinorSnapshot: 3000 },
              { skuSnapshot: 'SKU-NOCOST', productNameSnapshot: 'Sans coût', quantity: 1, lineTotalMinor: 4000, unitCostMinorSnapshot: null }
            ]
          }
        ])
      },
      expense: { findMany: vi.fn(async () => [{ amountMinor: 1000 }]) }
    } as unknown as PrismaService;

    const reporting = new ReportingService(prisma, {} as StockLedgerService);

    await expect(reporting.getMarginsReport({}, SALES_REP)).rejects.toThrow(ForbiddenException);

    const report = await reporting.getMarginsReport({}, ACCOUNTANT);
    expect(report.hasUnknownCosts).toBe(true);
    expect(report.unknownCostLinesCount).toBe(1);
    expect(report.knownGrossMarginMinor).toBe(4000); // 10000 - (2*3000)
    expect(report.netOperatingResultMinor).toBe(3000); // 4000 - 1000 dépense
    expect(report.netOperatingStatus).toBe('partial_unknown_costs');

    const unknownRow = report.byProduct.find((p) => p.sku === 'SKU-NOCOST');
    expect(unknownRow?.marginStatus).toBe('unknown');
    expect(unknownRow?.grossMarginMinor).toBeNull();
  });

  it('QA-EXT-06 : exports analytiques XLSX/PDF génèrent des binaires valides et respectent le cloisonnement RBAC', async () => {
    const xlsx = buildSimpleXlsxBuffer('orders', ['Numero', 'Total'], [['ORD-1', 5000]]);
    expect(xlsx[0]).toBe(0x50); // 'P'
    expect(xlsx[1]).toBe(0x4b); // 'K'

    const pdf = buildSimplePdfBuffer('Export Commandes', 'Periode', ['Numero', 'Total'], [['ORD-1', 5000]]);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const prisma = {
      salesOrder: {
        findMany: vi.fn(async () => [
          {
            id: 'ord-1',
            orderNumber: 'ORD-1',
            status: 'confirmed',
            totalMinor: 5000,
            currencyCode: 'USD',
            createdAt: new Date(),
            contact: { fullName: 'Client' },
            lines: [{ quantity: 1, unitCostMinorSnapshot: 2000 }]
          }
        ])
      },
      exportJob: { create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'exp-ana-1', ...data })) }
    } as unknown as PrismaService;

    const media = { uploadPrivateMedia: vi.fn(async () => ({ id: 'med-1' })) } as unknown as MediaService;
    const svc = new ImportsExportsService(
      prisma,
      {} as StockLedgerService,
      media,
      { record: vi.fn(async () => undefined) } as unknown as AuditService
    );

    // Commercial ne peut PAS exporter finances (403)
    await expect(
      svc.createAnalyticalExport({ dataset: 'finances', format: 'pdf' }, SALES_REP, 'corr-fin-deny')
    ).rejects.toThrow(ForbiddenException);

    // Commercial exportant ses commandes ne reçoit JAMAIS la colonne CoutSnapshot
    const salesExp = await svc.createAnalyticalExport(
      { dataset: 'orders', format: 'xlsx' },
      SALES_REP,
      'corr-sales-xlsx'
    );
    expect(salesExp.headers).not.toContain('CoutSnapshot');

    // Comptable avec catalog:view_cost:all obtient CoutSnapshot
    const accExp = await svc.createAnalyticalExport(
      { dataset: 'orders', format: 'pdf' },
      ACCOUNTANT,
      'corr-acc-pdf'
    );
    expect(accExp.headers).toContain('CoutSnapshot');
  });

  it('US-15.03 : notification de secours terrain émise uniquement si activée par instance', async () => {
    const outbox = { enqueue: vi.fn(async () => undefined) } as unknown as OutboxService;
    const tx = {
      deliveryMission: {
        findUnique: vi.fn(async () => ({
          id: 'mis-1',
          missionNumber: 'MIS-1',
          status: 'planned',
          courierUserId: null,
          version: 1
        })),
        update: vi.fn(async () => ({
          id: 'mis-1',
          missionNumber: 'MIS-1',
          status: 'assigned',
          courierUserId: 'usr-c1',
          version: 2
        }))
      },
      missionAssignmentHistory: { create: vi.fn(async () => ({})) },
      missionTransition: { create: vi.fn(async () => ({})) }
    };
    const prisma = {
      $transaction: vi.fn(async <T>(cb: (c: typeof tx) => Promise<T>) => cb(tx))
    } as unknown as PrismaService;

    const settingsEnabled = {
      getSettingValue: vi.fn(async () => ({ enabled: true, channel: 'internal_sse', templateName: null }))
    } as unknown as SettingsService;

    const svc = new DeliveriesService(
      prisma,
      {} as StockLedgerService,
      {} as NumberingService,
      settingsEnabled,
      { record: vi.fn(async () => undefined) } as unknown as AuditService,
      outbox,
      new RealtimeEventsService()
    );

    await svc.assignMission('mis-1', { courierUserId: 'usr-c1', urgent: true }, ACCOUNTANT, 'corr-urg');
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'delivery.urgent_fallback_alert' })
    );
  });
});
