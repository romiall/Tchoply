import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength
} from 'class-validator';

export class InstallExtensionDto {
  @ApiProperty({ example: 'erp-ledger-sync' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  slug!: string;

  @ApiProperty({ example: 'Connecteur ERP / Comptabilité Externe' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiProperty({ example: '1.0.0' })
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  version!: string;

  @ApiProperty({ example: 'erp' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  category!: string;

  @ApiProperty({ example: 'Synchronise en temps réel les écritures et paiements vérifiés vers un ERP tiers.' })
  @IsString()
  @MinLength(4)
  @MaxLength(400)
  description!: string;

  @ApiPropertyOptional({ example: 'https://erp.partner.example/hooks/tchoply' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  webhookUrl?: string | null;

  @ApiPropertyOptional({ example: 'EXT_ERP_WEBHOOK_SECRET' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  webhookSecretRef?: string | null;

  @ApiPropertyOptional({ type: [String], example: ['payment.verified', 'accounting.entry_posted'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subscribedEvents?: string[];

  @ApiPropertyOptional({ type: [String], example: ['orders:read', 'accounting:read'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  grantedScopes?: string[];
}

export class UpdateExtensionDto {
  @ApiPropertyOptional({ enum: ['active', 'archived'] })
  @IsOptional()
  @IsIn(['active', 'archived'])
  status?: 'active' | 'archived';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  webhookUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  webhookSecretRef?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subscribedEvents?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  grantedScopes?: string[];
}
