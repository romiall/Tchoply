import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { MediaService } from '../../media/media.service';
import type { StockLedgerService } from '../../stocks/stock-ledger.service';
import { ImportsExportsService } from '../imports-exports.service';

const ADMIN: AuthenticatedActor = {
  userId: 'usr-admin',
  email: 'admin@instance.invalid',
  fullName: 'Administrateur',
  sessionId: 'sess-adm',
  roleCodes: ['admin'],
  permissions: ['imports:execute:all', 'reports:export:all']
};

const SALES_NO_EXPORT: AuthenticatedActor = {
  userId: 'usr-sales',
  email: 'sales@instance.invalid',
  fullName: 'Commercial',
  sessionId: 'sess-s',
  roleCodes: ['sales_rep'],
  permissions: ['crm:view:assigned_only']
};

function createImportsExportsHarness() {
  let stagedBatch: Record<string, unknown> | null = null;
  let stagedRows: Array<Record<string, unknown>> = [];
  const createdContacts: Array<Record<string, unknown>> = [];
  const exportJobs: Array<Record<string, unknown>> = [];

  const tx = {
    contactIdentity: { findFirst: vi.fn(async () => null) },
    contact: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const c = { id: `cnt-${createdContacts.length + 1}`, ...data };
        createdContacts.push(c);
        return c;
      })
    },
    productVariant: { findUnique: vi.fn(async () => ({ id: 'var-1', sku: 'SKU-1' })) },
    stockLocation: { findUnique: vi.fn(async () => ({ id: 'loc-main', code: 'MAIN' })) }
  };

  const prisma = {
    companyProfile: {
      findUnique: vi.fn(async () => ({
        displayName: 'Tchoply',
        phoneDialCode: '+000',
        currencyCode: 'USD',
        currencyExponent: 2
      }))
    },
    importBatch: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rowsInput = (data.rows as { create: Array<Record<string, unknown>> }).create;
        stagedRows = rowsInput.map((r, i) => ({ id: `row-${i + 1}`, ...r }));
        stagedBatch = { id: 'batch-1', ...data, rows: stagedRows };
        return stagedBatch;
      }),
      findUnique: vi.fn(async () => stagedBatch),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        stagedBatch = { ...stagedBatch, ...data, rows: stagedRows };
        return stagedBatch;
      })
    },
    importRow: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = stagedRows.findIndex((r) => r.id === where.id);
        if (idx >= 0) stagedRows[idx] = { ...stagedRows[idx], ...data };
        return stagedRows[idx];
      })
    },
    contact: { findMany: vi.fn(async () => [{ id: 'cnt-1', fullName: 'Client 1' }]) },
    product: { findMany: vi.fn(async () => []) },
    stockLocation: { findMany: vi.fn(async () => []) },
    stockBalance: { findMany: vi.fn(async () => []) },
    salesOrder: { findMany: vi.fn(async () => []) },
    deliveryMission: { findMany: vi.fn(async () => []) },
    payment: { findMany: vi.fn(async () => []) },
    cashRemittance: { findMany: vi.fn(async () => []) },
    cashDiscrepancy: { findMany: vi.fn(async () => []) },
    conversation: { findMany: vi.fn(async () => []) },
    automationDefinition: { findMany: vi.fn(async () => []) },
    exportJob: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const job = { id: 'exp-1', ...data };
        exportJobs.push(job);
        return job;
      }),
      findUnique: vi.fn(async () => exportJobs[0] ?? null)
    },
    $transaction: vi.fn(async <T>(cb: (client: typeof tx) => Promise<T>) => cb(tx))
  } as unknown as PrismaService;

  const stockLedger = {
    applyMovementTx: vi.fn(async () => ({ id: 'mov-init-1' }))
  } as unknown as StockLedgerService;

  const media = {
    uploadPrivateMedia: vi.fn(async () => ({ id: 'media-exp-1' })),
    getSignedUrlForAsset: vi.fn(async () => ({
      mediaId: 'media-exp-1',
      url: 'https://storage.invalid/signed/tchoply-portability.json',
      expiresInSeconds: 300
    }))
  } as unknown as MediaService;

  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;

  const service = new ImportsExportsService(prisma, stockLedger, media, audit);
  return { service, createdContacts, stockLedger, media };
}

describe('ImportsExportsService — US-13.02 (Staging/Exécution CSV) & US-13.03 (Portabilité)', () => {
  it('US-13.02 : staging détecte les lignes invalides sans écrire en base, puis exécute uniquement les lignes valides', async () => {
    const { service, createdContacts } = createImportsExportsHarness();

    const csv = [
      'fullName,phone',
      'Client Valide,+000600000011',
      'X,12', // invalide (nom et téléphone trop courts)
      'Doublon Interne,+000600000011' // doublon dans le fichier
    ].join('\n');

    const preview = await service.stageAndPreviewImport(
      { targetType: 'contacts', fileName: 'contacts.csv', csvContent: csv },
      ADMIN,
      'corr-stage'
    );

    expect(preview.status).toBe('previewed');
    expect(preview.validRows).toBe(1);
    expect(preview.invalidRows).toBe(2);
    expect(createdContacts).toHaveLength(0);

    const executed = await service.executeImportBatch('batch-1', ADMIN, 'corr-exec');
    expect(executed.status).toBe('completed_with_rejections');
    expect(executed.importedRows).toBe(1);
    expect(executed.rejectedRows).toBe(2);
    expect(createdContacts).toHaveLength(1);
  });

  it('US-13.02 : import initial_stock enregistre strictement des mouvements initial_entry dans le grand livre', async () => {
    const { service, stockLedger } = createImportsExportsHarness();

    await service.stageAndPreviewImport(
      {
        targetType: 'initial_stock',
        fileName: 'stocks.csv',
        csvContent: 'sku;quantity;locationCode\nSKU-1;15;MAIN'
      },
      ADMIN,
      'corr-stk-stage'
    );

    const executed = await service.executeImportBatch('batch-1', ADMIN, 'corr-stk-exec');
    expect(executed.status).toBe('completed');
    expect(executed.importedRows).toBe(1);
    expect(stockLedger.applyMovementTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ movementType: 'initial_entry', deltaPhysical: 15, deltaReserved: 0 })
    );
  });

  it('US-13.03 : génère une archive de portabilité privée et impose le double contrôle RBAC au téléchargement', async () => {
    const { service, media } = createImportsExportsHarness();

    const created = await service.createPortabilityExport({ format: 'json' }, ADMIN, 'corr-exp');
    expect(created.recordCounts.contacts).toBe(1);
    expect(media.uploadPrivateMedia).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'export_file' })
    );

    await expect(
      service.getPortabilityExportDownload('exp-1', SALES_NO_EXPORT, 'corr-deny')
    ).rejects.toThrow(ForbiddenException);

    const dl = await service.getPortabilityExportDownload('exp-1', ADMIN, 'corr-ok');
    expect(dl.url).toContain('tchoply-portability.json');
  });
});
