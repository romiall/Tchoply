import { createHash, randomUUID } from 'node:crypto';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MediaAsset, MediaCategory } from '@prisma/client';
import type { ApiConfig } from '@tchoply/config';
import { AuditService } from '../../common/audit/audit.service';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  MEDIA_STORAGE_ADAPTER_TOKEN,
  MediaStorageAdapter
} from './media-storage.adapter';
import { MediaValidationService, ValidatableUploadFile } from './media-validation.service';

export interface UploadMediaCommand {
  category: MediaCategory;
  file: ValidatableUploadFile;
  ownerEntityType?: string;
  ownerEntityId?: string;
  uploadedById?: string;
  correlationId: string;
}

export interface MediaAccessContext {
  actorId: string | null;
  hasPermission: (category: MediaCategory, ownerEntityType: string | null, ownerEntityId: string | null) => boolean;
}

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly validation: MediaValidationService,
    private readonly audit: AuditService,
    @Inject(MEDIA_STORAGE_ADAPTER_TOKEN) private readonly storage: MediaStorageAdapter,
    @Inject(API_CONFIG_TOKEN) private readonly config: Pick<ApiConfig, 'INSTANCE_ID' | 'S3_SIGNED_URL_TTL_SECONDS'>
  ) {}

  async uploadPrivateMedia(command: UploadMediaCommand): Promise<MediaAsset> {
    this.validation.validate(command.category, command.file);

    const sha256 = createHash('sha256').update(command.file.buffer).digest('hex');
    const id = randomUUID();
    const safeExt = /\.([a-z0-9]+)$/i.exec(command.file.originalFilename)?.[1]?.toLowerCase() ?? 'bin';
    const objectKey = `${this.config.INSTANCE_ID}/${command.category}/${id}.${safeExt}`;

    await this.storage.putPrivateObject({
      objectKey,
      body: command.file.buffer,
      contentType: command.file.mimeType,
      metadata: {
        category: command.category,
        sha256
      }
    });

    try {
      const asset = await this.prisma.mediaAsset.create({
        data: {
          id,
          objectKey,
          originalFilename: command.file.originalFilename.slice(0, 255),
          mimeType: command.file.mimeType.toLowerCase().split(';')[0]?.trim() ?? command.file.mimeType,
          sizeBytes: command.file.buffer.length,
          sha256,
          category: command.category,
          status: 'ready',
          ownerEntityType: command.ownerEntityType ?? null,
          ownerEntityId: command.ownerEntityId ?? null,
          uploadedById: command.uploadedById ?? null
        }
      });

      await this.audit.record({
        actorType: command.uploadedById ? 'user' : 'system',
        actorId: command.uploadedById ?? null,
        action: 'media.uploaded',
        entityType: 'media_asset',
        entityId: asset.id,
        afterState: {
          category: asset.category,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          sha256: asset.sha256
        },
        correlationId: command.correlationId
      });

      return asset;
    } catch (error) {
      await this.storage.deleteObject(objectKey).catch(() => undefined);
      throw error;
    }
  }

  async getSignedUrlForAsset(
    mediaId: string,
    access: MediaAccessContext
  ): Promise<{ mediaId: string; url: string; expiresInSeconds: number }> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!asset || asset.status !== 'ready') {
      throw new NotFoundException({
        code: 'MEDIA_NOT_FOUND',
        message: 'Média introuvable ou indisponible.'
      });
    }

    const allowed = access.hasPermission(asset.category, asset.ownerEntityType, asset.ownerEntityId);
    if (!allowed) {
      throw new ForbiddenException({
        code: 'MEDIA_ACCESS_FORBIDDEN',
        message: 'Vous ne disposez pas des droits nécessaires pour consulter ce média.'
      });
    }

    const expiresInSeconds = this.config.S3_SIGNED_URL_TTL_SECONDS;
    const url = await this.storage.getSignedReadUrl({
      objectKey: asset.objectKey,
      expiresInSeconds,
      downloadFilename: asset.originalFilename
    });

    return {
      mediaId: asset.id,
      url,
      expiresInSeconds
    };
  }

  /**
   * Purge les objets S3 privés arrivés à expiration tout en conservant la trace métier
   * et l'empreinte SHA-256 dans `media_asset` (Doc 08 §4.4 — appelé périodiquement par apps/worker).
   */
  async cleanupExpiredAssets(
    now: Date = new Date(),
    limit = 50
  ): Promise<{ scanned: number; expired: number; failed: number }> {
    const due = await this.prisma.mediaAsset.findMany({
      where: {
        status: 'ready',
        retentionUntil: { not: null, lte: now }
      },
      take: Math.min(Math.max(limit, 1), 200)
    });

    let expired = 0;
    let failed = 0;
    for (const asset of due) {
      try {
        await this.storage.deleteObject(asset.objectKey).catch(() => undefined);
        await this.prisma.mediaAsset.update({
          where: { id: asset.id },
          data: { status: 'expired' }
        });
        expired += 1;
      } catch {
        failed += 1;
      }
    }
    return { scanned: due.length, expired, failed };
  }
}
