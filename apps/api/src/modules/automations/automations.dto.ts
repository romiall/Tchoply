import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator';

export class CreateAutomationDefinitionDto {
  @ApiProperty({ example: 'ORDER_CONFIRMED_NOTIFY' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Matches(/^[A-Za-z0-9_.-]+$/)
  code!: string;

  @ApiProperty({ example: 'Notification client sur confirmation de commande' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name!: string;

  @ApiProperty({ example: 'order.confirmed' })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  triggerEvent!: string;

  @ApiProperty({
    enum: [
      'send_whatsapp_template',
      'send_whatsapp_text',
      'schedule_followup',
      'escalate_human',
      'internal_alert'
    ]
  })
  @IsIn([
    'send_whatsapp_template',
    'send_whatsapp_text',
    'schedule_followup',
    'escalate_human',
    'internal_alert'
  ])
  actionType!:
    | 'send_whatsapp_template'
    | 'send_whatsapp_text'
    | 'schedule_followup'
    | 'escalate_human'
    | 'internal_alert';

  @ApiPropertyOptional({ description: 'Conditions déclaratives bornées (clé -> valeur attendue)' })
  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Paramètres de l’action (templateName, bodyText, delayMinutes, quietHoursUtc)' })
  @IsOptional()
  @IsObject()
  actionConfig?: Record<string, unknown>;

  @ApiPropertyOptional({ enum: ['active', 'paused'], default: 'active' })
  @IsOptional()
  @IsIn(['active', 'paused'])
  status?: 'active' | 'paused';
}

export class UpdateAutomationStatusDto {
  @ApiProperty({ enum: ['active', 'paused'] })
  @IsIn(['active', 'paused'])
  status!: 'active' | 'paused';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ScheduleFollowUpAutomationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  definitionId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contactId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiProperty({ description: 'Date/heure UTC cible ISO-8601' })
  @IsDateString()
  scheduledFor!: string;

  @ApiPropertyOptional({ description: 'Clé métier d’idempotence pour cette relance' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  actionKey?: string;
}

export class ScheduleMultiStepSequenceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  definitionId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contactId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiProperty({
    description: 'Délais en minutes de chaque étape de la séquence (ex: [60, 1440, 4320])',
    type: [Number]
  })
  stepDelayMinutes!: number[];

  @ApiPropertyOptional({ description: 'Plafond maximal de relances par contact sur 7 jours', default: 3 })
  @IsOptional()
  maxPerContact7d?: number;
}
