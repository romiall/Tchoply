import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  code!: string;

  @ApiProperty({ maxLength: 140 })
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateProductDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  reference!: string;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Attributs configurables JSONB (1 niveau — DEC-016)' })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, string | number | boolean | null>;

  @ApiPropertyOptional({ description: 'SKU de la variante par défaut (sinon = reference)' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  defaultSku?: string;

  @ApiPropertyOptional({ default: 'unit' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  unitCode?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isIndivisible?: boolean;

  @ApiPropertyOptional({ description: 'Seuil minimal d’alerte stock' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  lowStockThreshold?: number;
}

export class UpdateProductDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  attributes?: Record<string, string | number | boolean | null>;
}

export class CreateVariantDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  sku!: string;

  @ApiProperty({ maxLength: 160 })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  label!: string;

  @ApiPropertyOptional({ default: 'unit' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  unitCode?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isIndivisible?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  attributes?: Record<string, string | number | boolean | null>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  lowStockThreshold?: number;
}

export enum ProductPriceTypeDto {
  sale = 'sale',
  promo = 'promo',
  cost = 'cost'
}

export class CreateVariantPriceDto {
  @ApiProperty({ enum: ProductPriceTypeDto })
  @IsEnum(ProductPriceTypeDto)
  priceType!: ProductPriceTypeDto;

  @ApiProperty({ description: 'Montant entier en unités mineures (>= 0)' })
  @IsInt()
  @Min(0)
  amountMinor!: number;

  @ApiProperty({ example: 'USD' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currencyCode!: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 4, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  currencyExponent?: number;

  @ApiPropertyOptional({ description: 'Début de validité UTC ISO-8601 (défaut maintenant)' })
  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @ApiPropertyOptional({ description: 'Fin de validité UTC ISO-8601 (obligatoire ou optionnelle)' })
  @IsOptional()
  @IsDateString()
  validTo?: string;
}
