import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested
} from 'class-validator';

export class CreateMissionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courierUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @ApiPropertyOptional({ type: [String], example: ['photo'] })
  @IsOptional()
  @IsArray()
  @IsIn(['photo', 'recipient_code', 'signature', 'note'], { each: true })
  requiredProofTypes?: Array<'photo' | 'recipient_code' | 'signature' | 'note'>;
}

export class AssignMissionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courierUserId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional({
    description: 'Déclenche la notification de secours configurable si activée sur l’instance (US-15.03)'
  })
  @IsOptional()
  urgent?: boolean;
}

export class DeliveryProofInputDto {
  @ApiProperty({ enum: ['photo', 'recipient_code', 'signature', 'note'] })
  @IsIn(['photo', 'recipient_code', 'signature', 'note'])
  proofType!: 'photo' | 'recipient_code' | 'signature' | 'note';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  mediaAssetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  codeValue?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  capturedAt?: string;
}

export class DeliveryPaymentDeclarationInputDto {
  @ApiProperty({ example: 'cash' })
  @IsString()
  @MinLength(2)
  @MaxLength(48)
  paymentMethodCode!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class TransitionMissionDto {
  @ApiProperty({
    enum: ['planned', 'assigned', 'in_transit', 'arrived', 'delivered', 'failed', 'rescheduled', 'cancelled']
  })
  @IsIn(['planned', 'assigned', 'in_transit', 'arrived', 'delivered', 'failed', 'rescheduled', 'cancelled'])
  toStatus!:
    | 'planned'
    | 'assigned'
    | 'in_transit'
    | 'arrived'
    | 'delivered'
    | 'failed'
    | 'rescheduled'
    | 'cancelled';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  reasonCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({ type: [DeliveryProofInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DeliveryProofInputDto)
  proofs?: DeliveryProofInputDto[];

  @ApiPropertyOptional({ type: DeliveryPaymentDeclarationInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryPaymentDeclarationInputDto)
  declaredPayment?: DeliveryPaymentDeclarationInputDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  clientOperationUuid?: string;
}

export class SyncDeliveryOperationDto extends TransitionMissionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  missionId!: string;

  @ApiProperty({ description: 'UUID local généré hors-ligne par la PWA pour garantir l’idempotence' })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  declare clientOperationUuid: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}

export class SyncDeliveryBatchDto {
  @ApiProperty({ type: [SyncDeliveryOperationDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncDeliveryOperationDto)
  operations!: SyncDeliveryOperationDto[];
}

export class ResolveSyncConflictDto {
  @ApiProperty({ enum: ['discard_offline', 'acknowledge_manual'] })
  @IsIn(['discard_offline', 'acknowledge_manual'])
  action!: 'discard_offline' | 'acknowledge_manual';

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  resolutionNotes!: string;
}
