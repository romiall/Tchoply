import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export class UpsertCurrencyDto {
  @ApiProperty()
  @IsString()
  @Length(3, 3)
  currencyCode!: string;

  @ApiProperty()
  @IsString()
  @Length(1, 12)
  symbol!: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(4)
  exponent!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isBase?: boolean;
}

export class CreateCurrencyRateDto {
  @ApiProperty()
  @IsString()
  @Length(3, 3)
  baseCurrencyCode!: string;

  @ApiProperty()
  @IsString()
  @Length(3, 3)
  quoteCurrencyCode!: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.000001)
  rateDecimal!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;
}
