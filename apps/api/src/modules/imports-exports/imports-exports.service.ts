import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { normalizeContactIdentity } from '../crm/phone-normalizer';
import { MediaService } from '../media/media.service';
import { StockLedgerService } from '../stocks/stock-ledger.service';
import { parseGenericCsv } from './csv-parser';
import {
  buildSimpleCsvBuffer,
  buildSimplePdfBuffer,
  buildSimpleXlsxBuffer
} from './document-generators';
import type {
  CreateAnalyticalExportDto,
  CreatePortabilityExportDto,
  StageImportBatchDto
} from './imports-exports.dto';

function readMappedField(
  raw: Record<string, string>,
  mapping: Record<string, string>,
  targetField: string
): string {
  const sourceCol = mapping[targetField] ?? targetField;
  return (raw[sourceCol] ?? '').trim();
}

/**
 * Module M14 — Imports génériques CSV en staging (prévisualisation, validation, exécution
 * atomique par ligne sans demi-entité) et Export de portabilité intégrale des données client
 * (US-13.02, US-13.03, Domain Model §8.5, NFR-DATA-001..004).
 */
@Injectable()
export class ImportsExportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLedger: StockLedgerService,
    private readonly media: MediaService,
    private readonly audit: AuditService
  ) {}

  async listImportBatches() {
    return this.prisma.importBatch.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50
    });
  }

  async getImportBatchReport(batchId: string) {
    const batch = await this.prisma.importBatch.findUnique({
      where: { id: batchId },
      include: { rows: { orderBy: { rowNumber: 'asc' }, take: 500 } }
    });
    if (!batch) {
      throw new NotFoundException({
        code: 'IMPORT_BATCH_NOT_FOUND',
        message: 'Lot d’import introuvable.'
      });
    }
    return batch;
  }

  /**
   * Étapes 1..3 : parsing, mapping configurable, validation staging et prévisualisation sans
   * aucune écriture métier préalable (US-13.02).
   */
  async stageAndPreviewImport(
    dto: StageImportBatchDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const parsed = parseGenericCsv(dto.csvContent);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      throw new BadRequestException({
        code: 'IMPORT_CSV_EMPTY',
        message: 'Le fichier CSV ne contient aucune ligne exploitable.'
      });
    }

    const mapping = dto.columnMapping ?? {};
    const fileHash = createHash('sha256').update(dto.csvContent).digest('hex');
    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' }
    });
    const dialCode = profile?.phoneDialCode ?? '+000';
    const currencyCode = profile?.currencyCode ?? 'XXX';
    const currencyExponent = profile?.currencyExponent ?? 0;

    const seenKeys = new Set<string>();
    const stagedRows: Array<{
      rowNumber: number;
      rawData: Prisma.InputJsonValue;
      normalizedData?: Prisma.InputJsonValue;
      status: 'valid' | 'invalid';
      errorMessage: string | null;
    }> = [];

    let validRows = 0;
    let invalidRows = 0;

    for (const row of parsed.rows) {
      const validation = await this.validateRowForStaging(
        dto.targetType,
        row.values,
        mapping,
        seenKeys,
        { dialCode, currencyCode, currencyExponent }
      );
      if (validation.valid) {
        validRows += 1;
        stagedRows.push({
          rowNumber: row.rowNumber,
          rawData: row.values as Prisma.InputJsonValue,
          normalizedData: validation.normalized as Prisma.InputJsonValue,
          status: 'valid',
          errorMessage: null
        });
      } else {
        invalidRows += 1;
        stagedRows.push({
          rowNumber: row.rowNumber,
          rawData: row.values as Prisma.InputJsonValue,
          status: 'invalid',
          errorMessage: validation.error
        });
      }
    }

    const batch = await this.prisma.importBatch.create({
      data: {
        targetType: dto.targetType,
        fileName: dto.fileName.trim(),
        fileHash,
        columnMapping: mapping as Prisma.InputJsonValue,
        status: 'previewed',
        totalRows: parsed.rows.length,
        validRows,
        invalidRows,
        createdById: actor.userId,
        rows: {
          create: stagedRows
        }
      },
      include: { rows: { orderBy: { rowNumber: 'asc' } } }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'imports.batch_staged',
      entityType: 'import_batch',
      entityId: batch.id,
      afterState: {
        targetType: batch.targetType,
        totalRows: batch.totalRows,
        validRows,
        invalidRows
      },
      correlationId
    });

    return batch;
  }

  /**
   * Étape 4..5 : exécution transactionnelle ligne par ligne des lignes valides uniquement.
   * Aucune demi-entité n'est jamais écrite ; les lignes invalides ou en erreur sont tracées
   * dans le rapport final (US-13.02, Domain Model §8.5).
   */
  async executeImportBatch(
    batchId: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const batch = await this.prisma.importBatch.findUnique({
      where: { id: batchId },
      include: { rows: { orderBy: { rowNumber: 'asc' } } }
    });
    if (!batch) {
      throw new NotFoundException({
        code: 'IMPORT_BATCH_NOT_FOUND',
        message: 'Lot d’import introuvable.'
      });
    }
    if (batch.status !== 'previewed' && batch.status !== 'validated') {
      throw new ConflictException({
        code: 'IMPORT_BATCH_NOT_EXECUTABLE',
        message: `Le lot d’import est au statut "${batch.status}" et ne peut être relancé.`
      });
    }

    await this.prisma.importBatch.update({
      where: { id: batchId },
      data: { status: 'processing' }
    });

    let importedRows = 0;
    let skippedRows = 0;
    let rejectedRows = batch.invalidRows;

    for (const row of batch.rows) {
      if (row.status !== 'valid' || !row.normalizedData) {
        continue;
      }

      const data = row.normalizedData as Record<string, unknown>;
      try {
        const outcome = await this.prisma.$transaction(async (tx) => {
          if (batch.targetType === 'contacts') {
            const normalizedPhone = String(data.normalizedPhone);
            const existing = await tx.contactIdentity.findFirst({
              where: {
                identityType: 'phone',
                normalizedValue: normalizedPhone,
                contact: { mergedIntoContactId: null }
              }
            });
            if (existing) {
              return { status: 'skipped' as const, entityId: existing.contactId, reason: 'Doublon téléphone existant' };
            }
            const contact = await tx.contact.create({
              data: {
                fullName: String(data.fullName),
                contactType: 'individual',
                lifecycleStatus: 'prospect',
                assignedToId: actor.userId,
                identities: {
                  create: {
                    identityType: 'phone',
                    rawValue: String(data.rawPhone),
                    normalizedValue: normalizedPhone,
                    isPrimary: true,
                    isVerified: false
                  }
                }
              }
            });
            return { status: 'imported' as const, entityId: contact.id, reason: null };
          }

          if (batch.targetType === 'catalog') {
            const sku = String(data.sku);
            const existingSku = await tx.productVariant.findUnique({ where: { sku } });
            if (existingSku) {
              return { status: 'skipped' as const, entityId: existingSku.id, reason: `SKU déjà existant (${sku})` };
            }
            const product = await tx.product.create({
              data: {
                reference: sku,
                name: String(data.name),
                description: data.description ? String(data.description) : null,
                status: 'active',
                variants: {
                  create: {
                    sku,
                    label: String(data.name),
                    isDefault: true,
                    unitCode: String(data.unitCode ?? 'unit'),
                    isIndivisible: Boolean(data.isIndivisible ?? true),
                    status: 'active',
                    prices: {
                      create: {
                        priceType: 'sale',
                        amountMinor: Number(data.salePriceMinor),
                        currencyCode: String(data.currencyCode),
                        currencyExponent: Number(data.currencyExponent ?? 0),
                        validFrom: new Date(),
                        createdById: actor.userId
                      }
                    }
                  }
                }
              },
              include: { variants: true }
            });
            return { status: 'imported' as const, entityId: product.id, reason: null };
          }

          // initial_stock : obligatoirement enregistré comme mouvement `initial_entry` dans le grand livre (ADR-0009)
          const sku = String(data.sku);
          const locationCode = String(data.locationCode || 'MAIN').toUpperCase();
          const quantity = Number(data.quantity);

          const [variant, location] = await Promise.all([
            tx.productVariant.findUnique({ where: { sku } }),
            tx.stockLocation.findUnique({ where: { code: locationCode } })
          ]);
          if (!variant) {
            throw new Error(`SKU introuvable en base : ${sku}`);
          }
          if (!location) {
            throw new Error(`Emplacement de stock introuvable : ${locationCode}`);
          }

          const movement = await this.stockLedger.applyMovementTx(tx, {
            variantId: variant.id,
            locationId: location.id,
            movementType: 'initial_entry',
            deltaPhysical: quantity,
            deltaReserved: 0,
            reason: `Stock initial importé (lot ${batch.fileName}, ligne ${row.rowNumber})`,
            sourceType: 'import_batch',
            sourceId: batch.id,
            idempotencyKey: `import:${batch.id}:row:${row.rowNumber}`,
            actorId: actor.userId,
            correlationId
          });
          return { status: 'imported' as const, entityId: movement.id, reason: null };
        });

        if (outcome.status === 'imported') {
          importedRows += 1;
          await this.prisma.importRow.update({
            where: { id: row.id },
            data: { status: 'imported', createdEntityId: outcome.entityId, errorMessage: null }
          });
        } else {
          skippedRows += 1;
          await this.prisma.importRow.update({
            where: { id: row.id },
            data: { status: 'skipped', createdEntityId: outcome.entityId, errorMessage: outcome.reason }
          });
        }
      } catch (err) {
        rejectedRows += 1;
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            status: 'rejected',
            errorMessage: err instanceof Error ? err.message.slice(0, 480) : 'Erreur d’intégration ligne'
          }
        });
      }
    }

    const finalStatus =
      rejectedRows > 0 ? 'completed_with_rejections' : 'completed';

    const updatedBatch = await this.prisma.importBatch.update({
      where: { id: batchId },
      data: {
        status: finalStatus,
        importedRows,
        skippedRows,
        rejectedRows
      },
      include: { rows: { orderBy: { rowNumber: 'asc' } } }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'imports.batch_executed',
      entityType: 'import_batch',
      entityId: batchId,
      afterState: {
        status: finalStatus,
        importedRows,
        skippedRows,
        rejectedRows
      },
      correlationId
    });

    return updatedBatch;
  }

  /**
   * Export structuré de portabilité intégrale des données métier de l'instance (US-13.03,
   * NFR-DATA-001..004) : aucun hash de mot de passe, aucun secret ni jeton n'est inclus.
   */
  async createPortabilityExport(
    dto: CreatePortabilityExportDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const [
      companyProfile,
      contacts,
      products,
      stockLocations,
      stockBalances,
      orders,
      missions,
      payments,
      remittances,
      discrepancies,
      conversations,
      automations
    ] = await Promise.all([
      this.prisma.companyProfile.findUnique({ where: { singletonKey: 'default' } }),
      this.prisma.contact.findMany({ include: { identities: true, consents: true, tags: true } }),
      this.prisma.product.findMany({ include: { variants: { include: { prices: true } } } }),
      this.prisma.stockLocation.findMany(),
      this.prisma.stockBalance.findMany(),
      this.prisma.salesOrder.findMany({ include: { lines: true, returns: true } }),
      this.prisma.deliveryMission.findMany({ include: { lines: true, proofs: true, incidents: true } }),
      this.prisma.payment.findMany(),
      this.prisma.cashRemittance.findMany({ include: { lines: true } }),
      this.prisma.cashDiscrepancy.findMany(),
      this.prisma.conversation.findMany({ include: { messages: true, notes: true } }),
      this.prisma.automationDefinition.findMany()
    ]);

    const bundle = {
      schemaVersion: 'tchoply-portability-v1',
      exportedAtUtc: new Date().toISOString(),
      exportedByUserId: actor.userId,
      companyProfile,
      data: {
        contacts,
        products,
        stockLocations,
        stockBalances,
        orders,
        missions,
        payments,
        remittances,
        discrepancies,
        conversations,
        automations
      }
    };

    const recordCounts = {
      contacts: contacts.length,
      products: products.length,
      orders: orders.length,
      missions: missions.length,
      payments: payments.length,
      remittances: remittances.length,
      conversations: conversations.length
    };

    const serialized = Buffer.from(JSON.stringify(bundle, null, 2), 'utf8');
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);

    const storedMedia = await this.media.uploadPrivateMedia({
      category: 'export_file',
      file: {
        buffer: serialized,
        originalFilename: `tchoply-portability-${Date.now()}.json`,
        mimeType: 'application/json'
      },
      ownerEntityType: 'export_job',
      uploadedById: actor.userId,
      correlationId
    });

    const job = await this.prisma.exportJob.create({
      data: {
        exportType: 'instance_portability',
        format: dto.format ?? 'json',
        filters: {},
        status: 'completed',
        mediaAssetId: storedMedia.id,
        recordCounts: recordCounts as Prisma.InputJsonValue,
        requestedById: actor.userId,
        expiresAt,
        completedAt: new Date()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'exports.portability_created',
      entityType: 'export_job',
      entityId: job.id,
      afterState: { format: job.format, recordCounts, mediaAssetId: storedMedia.id },
      correlationId
    });

    return { job, recordCounts };
  }

  /**
   * Export analytique multi-formats (XLSX / PDF / CSV) filtré strictement par RBAC
   * (V1 Extended M13_EXPORTS_ADV, US-15.02, QA-EXT-06).
   * Un commercial n'exporte jamais de colonnes de coûts/marges ni de commandes hors périmètre.
   */
  async createAnalyticalExport(
    dto: CreateAnalyticalExportDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const perms = new Set(actor.permissions);
    const now = new Date();
    const fromDate = dto.from ? new Date(dto.from) : new Date(now.getTime() - 30 * 86400 * 1000);
    const toDate = dto.to ? new Date(dto.to) : now;

    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let title = 'Export Tchoply';

    if (dto.dataset === 'orders') {
      if (!perms.has('orders:view:all') && !perms.has('orders:view:assigned_only')) {
        throw new ForbiddenException({
          code: 'EXPORT_DATASET_FORBIDDEN',
          message: 'Permission insuffisante pour exporter les commandes.'
        });
      }
      const globalScope = perms.has('orders:view:all');
      const canSeeCost = perms.has('catalog:view_cost:all');

      const orders = await this.prisma.salesOrder.findMany({
        where: {
          createdAt: { gte: fromDate, lte: toDate },
          ...(globalScope ? {} : { OR: [{ assignedToId: actor.userId }, { createdById: actor.userId }] })
        },
        include: { contact: { select: { fullName: true } }, lines: true },
        orderBy: { createdAt: 'desc' },
        take: 1000
      });

      title = 'Export Commandes';
      headers = canSeeCost
        ? ['Numero', 'Client', 'Statut', 'Total', 'Devise', 'CoutSnapshot', 'DateUTC']
        : ['Numero', 'Client', 'Statut', 'Total', 'Devise', 'DateUTC'];

      rows = orders.map((o) => {
        const base: Array<string | number> = [
          o.orderNumber ?? o.id.slice(0, 8),
          o.contact.fullName,
          o.status,
          o.totalMinor,
          o.currencyCode
        ];
        if (canSeeCost) {
          const allHaveCost = o.lines.every((l) => l.unitCostMinorSnapshot !== null);
          const totalCost = allHaveCost
            ? o.lines.reduce((s, l) => s + Math.round((l.unitCostMinorSnapshot ?? 0) * Number(l.quantity)), 0)
            : 'inconnu';
          base.push(totalCost);
        }
        base.push(o.createdAt.toISOString());
        return base;
      });
    } else if (dto.dataset === 'stocks') {
      if (!perms.has('stocks:view:all')) {
        throw new ForbiddenException({ code: 'EXPORT_DATASET_FORBIDDEN', message: 'Permission stocks requise.' });
      }
      const balances = await this.stockLedger.listBalances({});
      title = 'Export Stocks';
      headers = ['SKU', 'Produit', 'Emplacement', 'Physique', 'Reserve', 'Disponible'];
      rows = balances.map((b) => [
        b.sku,
        b.productName,
        b.locationCode,
        b.physicalQty,
        b.reservedQty,
        b.availableQty
      ]);
    } else if (dto.dataset === 'deliveries') {
      if (!perms.has('deliveries:view:all') && !perms.has('deliveries:manage:all')) {
        throw new ForbiddenException({ code: 'EXPORT_DATASET_FORBIDDEN', message: 'Permission livraisons requise.' });
      }
      const missions = await this.prisma.deliveryMission.findMany({
        where: { createdAt: { gte: fromDate, lte: toDate } },
        orderBy: { createdAt: 'desc' },
        take: 1000
      });
      title = 'Export Livraisons';
      headers = ['Mission', 'Statut', 'Version', 'Adresse', 'DateUTC'];
      rows = missions.map((m) => [
        m.missionNumber,
        m.status,
        m.version,
        m.deliveryAddress ?? '',
        m.createdAt.toISOString()
      ]);
    } else {
      if (!perms.has('finances:view:all') && !perms.has('finances:validate:all')) {
        throw new ForbiddenException({ code: 'EXPORT_DATASET_FORBIDDEN', message: 'Permission finances requise.' });
      }
      const payments = await this.prisma.payment.findMany({
        where: { createdAt: { gte: fromDate, lte: toDate } },
        orderBy: { createdAt: 'desc' },
        take: 1000
      });
      title = 'Export Finances';
      headers = ['ID', 'Methode', 'Montant', 'Devise', 'Statut', 'Reference', 'DateUTC'];
      rows = payments.map((p) => [
        p.id.slice(0, 8),
        p.paymentMethodCode,
        p.amountMinor,
        p.currencyCode,
        p.status,
        p.reference ?? '',
        p.createdAt.toISOString()
      ]);
    }

    const subtitle = `Periode: ${fromDate.toISOString().slice(0, 10)} au ${toDate.toISOString().slice(0, 10)} | Genere: ${now.toISOString()}`;
    let buffer: Buffer;
    let mimeType: string;
    let ext: string;

    if (dto.format === 'xlsx') {
      buffer = buildSimpleXlsxBuffer(dto.dataset, headers, rows);
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      ext = 'xlsx';
    } else if (dto.format === 'pdf') {
      buffer = buildSimplePdfBuffer(title, subtitle, headers, rows);
      mimeType = 'application/pdf';
      ext = 'pdf';
    } else {
      buffer = buildSimpleCsvBuffer(headers, rows);
      mimeType = 'text/csv';
      ext = 'csv';
    }

    const storedMedia = await this.media.uploadPrivateMedia({
      category: 'export_file',
      file: {
        buffer,
        originalFilename: `tchoply-${dto.dataset}-${Date.now()}.${ext}`,
        mimeType
      },
      ownerEntityType: 'export_job',
      uploadedById: actor.userId,
      correlationId
    });

    const job = await this.prisma.exportJob.create({
      data: {
        exportType: `analytical_${dto.dataset}`,
        format: dto.format,
        filters: { from: fromDate.toISOString(), to: toDate.toISOString() },
        status: 'completed',
        mediaAssetId: storedMedia.id,
        recordCounts: { rows: rows.length } as Prisma.InputJsonValue,
        requestedById: actor.userId,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
        completedAt: new Date()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'exports.analytical_created',
      entityType: 'export_job',
      entityId: job.id,
      afterState: { dataset: dto.dataset, format: dto.format, rowCount: rows.length, headers },
      correlationId
    });

    return { job, headers, rowCount: rows.length };
  }

  async listExportJobs() {
    return this.prisma.exportJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30
    });
  }

  /**
   * Double vérification RBAC au téléchargement de l'export (US-13.03, Domain Model §5.10).
   */
  async getPortabilityExportDownload(
    jobId: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (!actor.permissions.includes('reports:export:all')) {
      throw new ForbiddenException({
        code: 'EXPORT_DOWNLOAD_FORBIDDEN',
        message: 'La permission reports:export:all est requise pour télécharger cet export.'
      });
    }

    const job = await this.prisma.exportJob.findUnique({ where: { id: jobId } });
    if (!job || !job.mediaAssetId) {
      throw new NotFoundException({
        code: 'EXPORT_JOB_NOT_FOUND',
        message: 'Job d’export introuvable ou sans fichier généré.'
      });
    }
    if (job.expiresAt && job.expiresAt < new Date()) {
      throw new ConflictException({
        code: 'EXPORT_EXPIRED',
        message: 'Cet export a expiré. Générez une nouvelle archive.'
      });
    }

    const signed = await this.media.getSignedUrlForAsset(job.mediaAssetId, {
      actorId: actor.userId,
      hasPermission: (category) =>
        category === 'export_file' && actor.permissions.includes('reports:export:all')
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'exports.portability_downloaded',
      entityType: 'export_job',
      entityId: job.id,
      afterState: { mediaAssetId: job.mediaAssetId },
      correlationId
    });

    return { jobId: job.id, ...signed };
  }

  private async validateRowForStaging(
    targetType: 'contacts' | 'catalog' | 'initial_stock',
    raw: Record<string, string>,
    mapping: Record<string, string>,
    seenKeys: Set<string>,
    ctx: { dialCode: string; currencyCode: string; currencyExponent: number }
  ): Promise<{ valid: true; normalized: Record<string, unknown> } | { valid: false; error: string }> {
    if (targetType === 'contacts') {
      const fullName = readMappedField(raw, mapping, 'fullName');
      const rawPhone = readMappedField(raw, mapping, 'phone');
      if (fullName.length < 2) {
        return { valid: false, error: 'Nom complet obligatoire (min 2 caractères).' };
      }
      if (!rawPhone) {
        return { valid: false, error: 'Numéro de téléphone obligatoire.' };
      }
      const normalizedPhone = normalizeContactIdentity('phone', rawPhone, ctx.dialCode);
      if (!normalizedPhone || normalizedPhone.length < 6) {
        return { valid: false, error: `Numéro de téléphone invalide : "${rawPhone}".` };
      }
      const dedupKey = `contact:${normalizedPhone}`;
      if (seenKeys.has(dedupKey)) {
        return { valid: false, error: `Doublon dans le fichier pour le numéro ${normalizedPhone}.` };
      }
      seenKeys.add(dedupKey);
      return { valid: true, normalized: { fullName, rawPhone, normalizedPhone } };
    }

    if (targetType === 'catalog') {
      const sku = readMappedField(raw, mapping, 'sku').toUpperCase();
      const name = readMappedField(raw, mapping, 'name');
      const priceStr = readMappedField(raw, mapping, 'salePriceMinor');
      const unitCode = readMappedField(raw, mapping, 'unitCode') || 'unit';
      const description = readMappedField(raw, mapping, 'description');

      if (!sku || sku.length < 2) {
        return { valid: false, error: 'SKU obligatoire (min 2 caractères).' };
      }
      if (!name || name.length < 2) {
        return { valid: false, error: 'Nom produit obligatoire.' };
      }
      const salePriceMinor = Number(priceStr);
      if (!Number.isInteger(salePriceMinor) || salePriceMinor <= 0) {
        return { valid: false, error: `Prix de vente invalide (entier > 0 requis) : "${priceStr}".` };
      }
      const dedupKey = `sku:${sku}`;
      if (seenKeys.has(dedupKey)) {
        return { valid: false, error: `SKU en double dans le fichier : ${sku}.` };
      }
      seenKeys.add(dedupKey);
      return {
        valid: true,
        normalized: {
          sku,
          name,
          description,
          unitCode,
          isIndivisible: unitCode === 'unit',
          salePriceMinor,
          currencyCode: ctx.currencyCode,
          currencyExponent: ctx.currencyExponent
        }
      };
    }

    // initial_stock
    const sku = readMappedField(raw, mapping, 'sku').toUpperCase();
    const locationCode = (readMappedField(raw, mapping, 'locationCode') || 'MAIN').toUpperCase();
    const qtyStr = readMappedField(raw, mapping, 'quantity');
    const quantity = Number(qtyStr);

    if (!sku) {
      return { valid: false, error: 'SKU obligatoire pour l’import de stock initial.' };
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { valid: false, error: `Quantité initiale invalide (> 0 requis) : "${qtyStr}".` };
    }
    const dedupKey = `stock:${sku}:${locationCode}`;
    if (seenKeys.has(dedupKey)) {
      return { valid: false, error: `Doublon SKU/emplacement dans le fichier : ${sku} @ ${locationCode}.` };
    }
    seenKeys.add(dedupKey);
    return { valid: true, normalized: { sku, locationCode, quantity } };
  }
}
