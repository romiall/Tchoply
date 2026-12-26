import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger';
import type { RequestWithCorrelation } from '../../common/observability/correlation-id.middleware';
import { ErrorResponseDto } from '../../common/observability/error-response.dto';
import {
  MediaAssetResponseDto,
  MediaCategoryDto,
  SignedMediaUrlResponseDto,
  UploadMediaMetadataDto
} from './media.dto';
import { MediaService } from './media.service';

interface RequestWithActor extends RequestWithCorrelation {
  actor?: {
    userId: string;
    permissions: string[];
  };
}

/**
 * Contrôleur médias privés (US-01.03, Doc 08 §4.4).
 * Fail-closed par défaut : en attendant le module d'authentification/RBAC (EP-02),
 * toute requête non authentifiée est refusée afin qu'aucun média privé ne soit exposé publiquement.
 */
@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Téléverser un média privé validé (MIME, taille, octets magiques)' })
  @ApiResponse({ status: 201, type: MediaAssetResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() metadata: UploadMediaMetadataDto,
    @Req() req: RequestWithActor
  ): Promise<MediaAssetResponseDto> {
    if (!req.actor) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Une session authentifiée est requise pour téléverser un média.'
      });
    }
    if (!file) {
      throw new BadRequestException({
        code: 'MEDIA_FILE_REQUIRED',
        message: 'Aucun fichier n’a été transmis.'
      });
    }

    const asset = await this.mediaService.uploadPrivateMedia({
      category: metadata.category,
      file: {
        originalFilename: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer
      },
      ownerEntityType: metadata.ownerEntityType,
      ownerEntityId: metadata.ownerEntityId,
      uploadedById: req.actor.userId,
      correlationId: req.correlationId ?? 'unknown'
    });

    return {
      id: asset.id,
      originalFilename: asset.originalFilename,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      category: asset.category as MediaCategoryDto,
      status: asset.status,
      createdAt: asset.createdAt.toISOString()
    };
  }

  @Get(':id/signed-url')
  @ApiOperation({ summary: 'Obtenir une URL temporaire signée pour un média privé autorisé' })
  @ApiResponse({ status: 200, type: SignedMediaUrlResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async getSignedUrl(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithActor
  ): Promise<SignedMediaUrlResponseDto> {
    if (!req.actor) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Une session authentifiée est requise pour consulter un média privé.'
      });
    }

    const permissions = new Set(req.actor.permissions);
    return this.mediaService.getSignedUrlForAsset(id, {
      actorId: req.actor.userId,
      hasPermission: (category) =>
        permissions.has('media:view:all') || permissions.has(`media:view:${category}`)
    });
  }
}
