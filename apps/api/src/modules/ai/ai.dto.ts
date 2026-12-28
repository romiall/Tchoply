import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export class UpsertAiConfigurationDto {
  @ApiProperty({ enum: ['text', 'voice', 'media', 'tools'] })
  @IsIn(['text', 'voice', 'media', 'tools'])
  category!: 'text' | 'voice' | 'media' | 'tools';

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({ example: 'openai' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  primaryProvider!: string;

  @ApiProperty({ example: 'gpt-4o-mini' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  primaryModel!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  fallbackProvider?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fallbackModel?: string | null;

  @ApiPropertyOptional({
    description: 'Référence de variable/secret côté serveur (jamais une clé API brute).'
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  @Matches(/^[A-Za-z0-9_.:/-]+$/, {
    message: 'secretRef doit être un identifiant de référence technique sans espaces.'
  })
  secretRef?: string | null;

  @ApiProperty({ description: 'Plafond mensuel en unités mineures (0 = non plafonné)', minimum: 0 })
  @IsInt()
  @Min(0)
  monthlyBudgetMinor!: number;

  @ApiPropertyOptional({ default: 80, minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  alertThresholdPct?: number;
}

export class CreateAiPromptProfileDto {
  @ApiProperty({ description: 'Consignes métier et périmètre commercial de l’assistant' })
  @IsString()
  @MinLength(10)
  @MaxLength(8000)
  businessInstructions!: string;

  @ApiPropertyOptional({ default: 'professionnel, clair et concis' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  tone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  faqContext?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  escalationRules?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Sous-ensemble d’outils autorisés (validé contre la liste blanche serveur).'
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedTools?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  activateImmediately?: boolean;
}

export class TriggerAiConversationProcessingDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sourceMessageId?: string;
}

export class RequestInternalAiSuggestionDto {
  @ApiProperty({ enum: ['summary', 'reply_draft', 'followup_draft'] })
  @IsIn(['summary', 'reply_draft', 'followup_draft'])
  kind!: 'summary' | 'reply_draft' | 'followup_draft';
}
