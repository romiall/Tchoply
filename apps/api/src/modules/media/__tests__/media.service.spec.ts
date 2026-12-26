import { BadRequestException, ForbiddenException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { MediaService } from '../media.service';
import { MediaValidationService } from '../media-validation.service';
import { InMemoryMediaStorageAdapter } from '../s3-media-storage.adapter';

const VALID_PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d
]);

describe('MediaService & MediaValidationService (US-01.03)', () => {
  function setup() {
    const assets = new Map<string, Record<string, unknown>>();
    const prisma = {
      mediaAsset: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const rec = { ...data, createdAt: new Date(), updatedAt: new Date() };
          assets.set(String(data.id), rec);
          return rec;
        }),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => assets.get(where.id) ?? null)
      }
    };
    const audit = { record: vi.fn(async () => ({})) };
    const storage = new InMemoryMediaStorageAdapter();
    const validation = new MediaValidationService();
    const service = new MediaService(
      prisma as unknown as PrismaService,
      validation,
      audit as unknown as AuditService,
      storage,
      { INSTANCE_ID: 'tchoply-test-01', S3_SIGNED_URL_TTL_SECONDS: 120 }
    );
    return { service, storage, audit };
  }

  it('stocke un PNG valide en privé et délivre une URL temporaire signée après contrôle de permission', async () => {
    const { service, storage, audit } = setup();

    const asset = await service.uploadPrivateMedia({
      category: 'delivery_proof',
      file: {
        originalFilename: 'preuve.png',
        mimeType: 'image/png',
        buffer: VALID_PNG_HEADER
      },
      uploadedById: 'usr-livreur-1',
      correlationId: 'corr-media-1'
    });

    expect(asset.sha256).toHaveLength(64);
    expect(storage.hasObject(asset.objectKey)).toBe(true);
    expect(audit.record).toHaveBeenCalledTimes(1);

    const signed = await service.getSignedUrlForAsset(asset.id, {
      actorId: 'usr-logistique-1',
      hasPermission: () => true
    });
    expect(signed.expiresInSeconds).toBe(120);
    expect(signed.url).toContain('https://signed.local/');

    await expect(
      service.getSignedUrlForAsset(asset.id, {
        actorId: 'usr-intrus',
        hasPermission: () => false
      })
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejette une extension ou un type MIME non autorisé avant toute écriture S3', async () => {
    const { service } = setup();

    await expect(
      service.uploadPrivateMedia({
        category: 'product',
        file: {
          originalFilename: 'script.exe',
          mimeType: 'application/octet-stream',
          buffer: Buffer.from('MZfakeexecutable')
        },
        correlationId: 'corr-media-2'
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('rejette un fichier usurpant un MIME image/png avec de faux octets magiques', async () => {
    const { service } = setup();

    await expect(
      service.uploadPrivateMedia({
        category: 'product',
        file: {
          originalFilename: 'faux.png',
          mimeType: 'image/png',
          buffer: Buffer.from('<html>not a png</html>')
        },
        correlationId: 'corr-media-3'
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('rejette un fichier dépassant la taille maximale de sa catégorie', async () => {
    const { service } = setup();
    const oversized = Buffer.alloc(6 * 1024 * 1024);
    VALID_PNG_HEADER.copy(oversized, 0);

    await expect(
      service.uploadPrivateMedia({
        category: 'product', // max 5 Mo
        file: {
          originalFilename: 'trop-lourd.png',
          mimeType: 'image/png',
          buffer: oversized
        },
        correlationId: 'corr-media-4'
      })
    ).rejects.toThrow(PayloadTooLargeException);
  });
});
