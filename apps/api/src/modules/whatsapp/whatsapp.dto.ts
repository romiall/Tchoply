import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength
} from 'class-validator';

export class UpsertChannelIntegrationDto {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  accountExternalId!: string;

  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  phoneNumberId!: string;

  @ApiProperty({ maxLength: 40 })
  @IsString()
  @MinLength(4)
  @MaxLength(40)
  displayPhone!: string;

  @ApiPropertyOptional({ default: 'v21.0' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  apiVersion?: string;

  @ApiProperty({ description: 'Référence symbolique du secret runtime (jamais la valeur brute)', maxLength: 128 })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  secretRef!: string;
}

export enum TemplateCategoryDto {
  service = 'service',
  utility = 'utility',
  marketing = 'marketing',
  authentication = 'authentication'
}

export enum TemplateApprovalStatusDto {
  pending = 'pending',
  approved = 'approved',
  rejected = 'rejected',
  paused = 'paused'
}

export class UpsertMessageTemplateDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  integrationId!: string;

  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  name!: string;

  @ApiPropertyOptional({ default: 'fr' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  languageCode?: string;

  @ApiProperty({ enum: TemplateCategoryDto })
  @IsEnum(TemplateCategoryDto)
  category!: TemplateCategoryDto;

  @ApiProperty({ enum: TemplateApprovalStatusDto })
  @IsEnum(TemplateApprovalStatusDto)
  status!: TemplateApprovalStatusDto;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  bodyPreview!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  variablesSchema?: string[];
}
