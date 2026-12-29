import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export class CreateAdCampaignSpendDto {
  @ApiProperty({ example: 'facebook_ads' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  sourceCode!: string;

  @ApiProperty({ example: 'CMP-2026-Q4-01' })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  externalCampaignId!: string;

  @ApiProperty({ example: 'Campagne Acquisition Catalogue Q4' })
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  campaignName!: string;

  @ApiProperty({ example: '2026-12-01T00:00:00Z' })
  @IsDateString()
  periodStart!: string;

  @ApiProperty({ example: '2026-12-31T23:59:59Z' })
  @IsDateString()
  periodEnd!: string;

  @ApiProperty({ example: 150000 })
  @IsInt()
  @Min(0)
  spendMinor!: number;

  @ApiPropertyOptional({ example: 'EUR' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;

  @ApiPropertyOptional({ example: 45000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  impressions?: number;

  @ApiPropertyOptional({ example: 1200 })
  @IsOptional()
  @IsInt()
  @Min(0)
  clicks?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}
