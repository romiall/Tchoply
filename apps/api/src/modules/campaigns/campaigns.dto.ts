import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator';

export class CreateCampaignDto {
  @ApiProperty({ example: 'REACTIVATION_Q4' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Matches(/^[A-Za-z0-9_.-]+$/)
  code!: string;

  @ApiProperty({ example: 'Relance clients inactifs' })
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  name!: string;

  @ApiProperty({ example: 'reactivation_offer' })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  templateName!: string;

  @ApiPropertyOptional({ default: 'fr' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  templateLanguage?: string;

  @ApiPropertyOptional({
    description: 'Critères de segmentation audience (lifecycleStatus, tag)'
  })
  @IsOptional()
  @IsObject()
  audienceFilter?: {
    lifecycleStatus?: 'prospect' | 'customer';
    tag?: string;
  };

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
}

export class UpdateCampaignDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  templateName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  templateLanguage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  audienceFilter?: {
    lifecycleStatus?: 'prospect' | 'customer';
    tag?: string;
  };
}

export class ApproveCampaignDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  approvalNotes?: string;
}
