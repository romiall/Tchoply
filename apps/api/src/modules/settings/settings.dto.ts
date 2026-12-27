import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export class UpdateCompanyProfileDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  displayName?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @ApiPropertyOptional({ example: '#1d4ed8' })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'brandAccentColor doit être une couleur hexadécimale (#RRGGBB).' })
  brandAccentColor?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: 'XX' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string;

  @ApiPropertyOptional({ example: '+000' })
  @IsOptional()
  @IsString()
  @Matches(/^\+[0-9]{1,5}$/)
  phoneDialCode?: string;

  @ApiPropertyOptional({ example: 'USD' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currencyCode?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 4 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  currencyExponent?: number;

  @ApiPropertyOptional({ maxLength: 12 })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  currencySymbol?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ maxLength: 16 })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  locale?: string;
}

export class ToggleModuleDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class UpsertDeliveryZoneDto {
  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  code!: string;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  defaultFeeMinor!: number;

  @ApiProperty({ example: 'USD' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currencyCode!: string;
}

export enum PaymentMethodTypeDto {
  cash = 'cash',
  mobile_transfer = 'mobile_transfer',
  bank_transfer = 'bank_transfer',
  card = 'card',
  other = 'other'
}

export class UpsertPaymentMethodDto {
  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  code!: string;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label!: string;

  @ApiProperty({ enum: PaymentMethodTypeDto })
  @IsEnum(PaymentMethodTypeDto)
  methodType!: PaymentMethodTypeDto;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  requiresVerification?: boolean;
}

export enum NumberingPeriodFormatDto {
  none = 'none',
  YYYY = 'YYYY',
  YYYYMM = 'YYYYMM'
}

export class UpdateNumberingRuleDto {
  @ApiProperty({ maxLength: 24 })
  @IsString()
  @Matches(/^[A-Z0-9_-]{2,24}$/)
  prefix!: string;

  @ApiProperty({ enum: NumberingPeriodFormatDto })
  @IsEnum(NumberingPeriodFormatDto)
  periodFormat!: NumberingPeriodFormatDto;

  @ApiProperty({ minimum: 3, maximum: 10 })
  @IsInt()
  @Min(3)
  @Max(10)
  padLength!: number;
}

export class UpsertSettingValueDto {
  @ApiProperty({ description: 'Valeur JSON typée non secrète' })
  value!: unknown;
}
