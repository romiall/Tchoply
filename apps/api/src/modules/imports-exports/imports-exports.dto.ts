import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class StageImportBatchDto {
  @ApiProperty({ enum: ['contacts', 'catalog', 'initial_stock'] })
  @IsIn(['contacts', 'catalog', 'initial_stock'])
  targetType!: 'contacts' | 'catalog' | 'initial_stock';

  @ApiProperty({ example: 'contacts.csv' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({ description: 'Contenu CSV UTF-8 à analyser en staging' })
  @IsString()
  @MinLength(3)
  csvContent!: string;

  @ApiPropertyOptional({
    description:
      'Correspondance champ métier cible -> nom de colonne CSV source (ex: { "fullName": "Nom", "phone": "Telephone" })'
  })
  @IsOptional()
  @IsObject()
  columnMapping?: Record<string, string>;
}

export class CreatePortabilityExportDto {
  @ApiPropertyOptional({ enum: ['json'], default: 'json' })
  @IsOptional()
  @IsIn(['json'])
  format?: 'json';
}

export class CreateAnalyticalExportDto {
  @ApiProperty({ enum: ['orders', 'stocks', 'deliveries', 'finances'] })
  @IsIn(['orders', 'stocks', 'deliveries', 'finances'])
  dataset!: 'orders' | 'stocks' | 'deliveries' | 'finances';

  @ApiProperty({ enum: ['xlsx', 'pdf', 'csv'] })
  @IsIn(['xlsx', 'pdf', 'csv'])
  format!: 'xlsx' | 'pdf' | 'csv';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  to?: string;
}
