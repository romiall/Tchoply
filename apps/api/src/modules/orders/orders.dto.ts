import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested
} from 'class-validator';

export class OrderLineInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  variantId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Emplacement de stock (sinon emplacement par défaut)' })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiProperty({ minimum: 0.001 })
  @IsNumber()
  @Min(0.001)
  quantity!: number;

  @ApiPropertyOptional({ minimum: 0, description: 'Remise ligne en unités mineures (contrôlée serveur)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  discountMinor?: number;
}

export class CreateOrderDraftDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contactId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  deliveryZoneId?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  deliveryAddress?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryNotes?: string;

  @ApiProperty({ type: [OrderLineInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderLineInputDto)
  lines!: OrderLineInputDto[];
}

export class UpdateOrderDraftDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  deliveryZoneId?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  deliveryAddress?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryNotes?: string;

  @ApiProperty({ type: [OrderLineInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderLineInputDto)
  lines!: OrderLineInputDto[];
}

export class ConfirmOrderDto {
  @ApiProperty({ minimum: 1, description: 'Révision exacte du récapitulatif présentée au client' })
  @IsInt()
  @Min(1)
  expectedSummaryRevision!: number;

  @ApiProperty({ minLength: 8, maxLength: 160, description: 'Clé d’idempotence anti-double-confirmation' })
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  idempotencyKey!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requestBackorderOverride?: boolean;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  overrideReason?: string;
}

export class ModifyConfirmedOrderDto {
  @ApiProperty({ type: [OrderLineInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderLineInputDto)
  lines!: OrderLineInputDto[];

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class OrderReasonDto {
  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class OrderReturnLineInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderLineId!: string;

  @ApiProperty({ minimum: 0.001 })
  @IsNumber()
  @Min(0.001)
  quantityReturned!: number;
}

export class CreateOrderReturnDto {
  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiProperty({ type: [OrderReturnLineInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderReturnLineInputDto)
  lines!: OrderReturnLineInputDto[];
}

export enum ReturnItemConditionDto {
  resellable = 'resellable',
  damaged = 'damaged',
  defective = 'defective'
}

export class ProcessReturnLineDecisionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  returnLineId!: string;

  @ApiProperty({ enum: ReturnItemConditionDto })
  @IsEnum(ReturnItemConditionDto)
  itemCondition!: ReturnItemConditionDto;

  @ApiProperty()
  @IsBoolean()
  restockApproved!: boolean;
}

export class ProcessOrderReturnDto {
  @ApiProperty({ enum: ['restocked', 'rejected'] })
  @IsEnum({ restocked: 'restocked', rejected: 'rejected' })
  decision!: 'restocked' | 'rejected';

  @ApiPropertyOptional({ type: [ProcessReturnLineDecisionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProcessReturnLineDecisionDto)
  lineDecisions?: ProcessReturnLineDecisionDto[];

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
