import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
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
import { ErrorResponseDto } from '../../common/observability/error-response.dto';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  MediaAssetResponseDto,
  MediaCategoryDto,
  SignedMediaUrlResponseDto,
  UploadMediaMetadataDto
} from './media.dto';
import { MediaService } from './media.service';

/**
 * Contrôleur médias privés protégé par AuthGuard + PermissionGuard (US-01.03 / EP-02).
 */
@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('upload')
  @RequirePermissions('media:upload:all')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Téléverser un média privé validé (MIME, taille, octets magiques)' })
  @ApiResponse({ status: 201, type: MediaAssetResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() metadata: UploadMediaMetadataDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ): Promise<MediaAssetResponseDto> {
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
      uploadedById: actor.userId,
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
  @RequirePermissions('media:view:all')
  @ApiOperation({ summary: 'Obtenir une URL temporaire signée pour un média privé autorisé' })
  @ApiResponse({ status: 200, type: SignedMediaUrlResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async getSignedUrl(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor
  ): Promise<SignedMediaUrlResponseDto> {
    const permissions = new Set(actor.permissions);
    return this.mediaService.getSignedUrlForAsset(id, {
      actorId: actor.userId,
      hasPermission: (category) =>
        permissions.has('media:view:all') || permissions.has(`media:view:${category}`)
    });
  }
}
