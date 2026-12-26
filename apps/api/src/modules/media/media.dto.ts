import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum MediaCategoryDto {
  product = 'product',
  whatsapp = 'whatsapp',
  delivery_proof = 'delivery_proof',
  expense = 'expense',
  import_file = 'import_file',
  export_file = 'export_file'
}

export class UploadMediaMetadataDto {
  @ApiProperty({ enum: MediaCategoryDto })
  @IsEnum(MediaCategoryDto)
  category!: MediaCategoryDto;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  ownerEntityType?: string;

  @ApiPropertyOptional({ maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  ownerEntityId?: string;
}

export class MediaAssetResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  originalFilename!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty()
  sha256!: string;

  @ApiProperty({ enum: MediaCategoryDto })
  category!: MediaCategoryDto;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  createdAt!: string;
}

export class SignedMediaUrlResponseDto {
  @ApiProperty({ format: 'uuid' })
  mediaId!: string;

  @ApiProperty({ description: 'URL temporaire signée à courte durée de validité.' })
  url!: string;

  @ApiProperty({ description: 'Durée de validité en secondes (<= 300 s).' })
  expiresInSeconds!: number;
}
