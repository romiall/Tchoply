import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { LedgerAccountClass, NormalBalanceSide } from '@prisma/client';
import { Type } from 'class-transformer';
import {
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

export class CreateLedgerAccountDto {
  @ApiProperty({ example: '512' })
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  code!: string;

  @ApiProperty({ example: 'Banque et comptes de règlement' })
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  label!: string;

  @ApiProperty({ enum: ['asset', 'liability', 'equity', 'revenue', 'expense'] })
  @IsIn(['asset', 'liability', 'equity', 'revenue', 'expense'])
  accountClass!: LedgerAccountClass;

  @ApiProperty({ enum: ['debit', 'credit'] })
  @IsIn(['debit', 'credit'])
  normalSide!: NormalBalanceSide;
}

export class JournalLineInputDto {
  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ example: 'Encaissement commande CMD-2026-0001' })
  @IsString()
  @MinLength(2)
  @MaxLength(240)
  label!: string;

  @ApiProperty({ example: 25000 })
  @IsInt()
  @Min(0)
  debitMinor!: number;

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  creditMinor!: number;
}

export class CreateJournalEntryDto {
  @ApiProperty({ example: 'OD' })
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  journalCode!: string;

  @ApiProperty({ example: '2026-12-29T12:00:00Z' })
  @IsDateString()
  entryDate!: string;

  @ApiProperty({ example: 'PIECE-2026-001' })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  reference!: string;

  @ApiProperty({ example: 'Régularisation de caisse' })
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  description!: string;

  @ApiPropertyOptional({ example: 'EUR' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;

  @ApiProperty({ type: [JournalLineInputDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => JournalLineInputDto)
  lines!: JournalLineInputDto[];
}

export class ReverseJournalEntryDto {
  @ApiProperty({ example: 'Erreur d’imputation sur le compte de charges' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}
