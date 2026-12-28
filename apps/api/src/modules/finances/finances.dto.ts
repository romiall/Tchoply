import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export class DeclarePaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  missionId?: string;

  @ApiProperty({ example: 'cash' })
  @IsString()
  @MinLength(2)
  @MaxLength(48)
  paymentMethodCode!: string;

  @ApiProperty({ description: 'Montant strictement positif en unités mineures', minimum: 1 })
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  clientOperationUuid?: string;
}

export class ReviewPaymentDto {
  @ApiProperty({ enum: ['verify', 'reject'] })
  @IsIn(['verify', 'reject'])
  decision!: 'verify' | 'reject';

  @ApiPropertyOptional({ description: 'Obligatoire en cas de rejet' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateRefundDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @ApiProperty({ example: 'cash' })
  @IsString()
  @MinLength(2)
  @MaxLength(48)
  paymentMethodCode!: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class SubmitRemittanceDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  paymentIds!: string[];

  @ApiProperty({ description: 'Montant physiquement déclaré par le livreur', minimum: 0 })
  @IsInt()
  @Min(0)
  declaredAmountMinor!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ValidateRemittanceDto {
  @ApiProperty({ description: 'Montant constaté par le validateur', minimum: 0 })
  @IsInt()
  @Min(0)
  observedAmountMinor!: number;

  @ApiPropertyOptional({ description: 'Motif obligatoire en cas d’écart entre attendu et constaté' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ResolveDiscrepancyDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  resolutionNotes!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  resolutionProofMediaId?: string;
}

export class CreateExpenseDto {
  @ApiProperty({ example: 'carburant_livraison' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  category!: string;

  @ApiProperty({ example: 'Carburant tournée hebdomadaire' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  label!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @ApiPropertyOptional({ description: 'Date ISO-8601 de la dépense' })
  @IsOptional()
  @IsString()
  expenseDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  proofMediaAssetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CompensateExpenseDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
