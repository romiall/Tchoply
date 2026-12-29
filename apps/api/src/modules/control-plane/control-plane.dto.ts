import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  InstanceTier,
  LicenseStatus,
  RolloutJobStatus
} from '@prisma/client';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator';

export class CreateManagedInstanceDto {
  @ApiProperty({ example: 'CLIENT-001' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Société Distribution Alpha' })
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  companyDisplayName!: string;

  @ApiProperty({ example: 'app.client-alpha.example' })
  @IsString()
  @MinLength(4)
  @MaxLength(255)
  @Matches(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, {
    message: 'Le domaine doit être un nom de domaine qualifié valide (sans protocole ni chemin).'
  })
  domain!: string;

  @ApiPropertyOptional({ enum: ['standard', 'ha'], default: 'standard' })
  @IsOptional()
  @IsIn(['standard', 'ha'])
  tier?: InstanceTier;

  @ApiProperty({ example: 'v2.0.0' })
  @IsString()
  @MaxLength(32)
  @Matches(/^v?\d+\.\d+\.\d+([-.][a-zA-Z0-9.]+)?$/, {
    message: 'Le tag de release doit suivre le format SemVer (ex. v2.0.0).'
  })
  currentReleaseTag!: string;

  @ApiPropertyOptional({ example: 'v2.0.0' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  targetReleaseTag?: string;

  @ApiPropertyOptional({ enum: ['trial', 'active', 'suspended', 'expired'], default: 'active' })
  @IsOptional()
  @IsIn(['trial', 'active', 'suspended', 'expired'])
  licenseStatus?: LicenseStatus;

  @ApiPropertyOptional({ example: '2027-12-31T23:59:59Z' })
  @IsOptional()
  @IsDateString()
  licenseExpiresAt?: string;

  @ApiPropertyOptional({ type: [String], example: ['M01_AUTH', 'M02_CATALOG', 'M16_PROCUREMENT'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledModulesSnapshot?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateManagedInstanceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  companyDisplayName?: string;

  @ApiPropertyOptional({ enum: ['standard', 'ha'] })
  @IsOptional()
  @IsIn(['standard', 'ha'])
  tier?: InstanceTier;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  targetReleaseTag?: string | null;

  @ApiPropertyOptional({ enum: ['trial', 'active', 'suspended', 'expired'] })
  @IsOptional()
  @IsIn(['trial', 'active', 'suspended', 'expired'])
  licenseStatus?: LicenseStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  licenseExpiresAt?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledModulesSnapshot?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreateRolloutJobDto {
  @ApiProperty({ example: 'v2.1.0' })
  @IsString()
  @MaxLength(32)
  @Matches(/^v?\d+\.\d+\.\d+([-.][a-zA-Z0-9.]+)?$/, {
    message: 'Le tag cible doit suivre le format SemVer (ex. v2.1.0).'
  })
  toTag!: string;

  @ApiPropertyOptional({ enum: ['planned', 'running'], default: 'planned' })
  @IsOptional()
  @IsIn(['planned', 'running'])
  initialStatus?: 'planned' | 'running';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  logSummary?: string;
}

export class UpdateRolloutJobDto {
  @ApiProperty({ enum: ['running', 'succeeded', 'rolled_back', 'failed'] })
  @IsIn(['running', 'succeeded', 'rolled_back', 'failed'])
  status!: Exclude<RolloutJobStatus, 'planned'>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  logSummary?: string;
}
