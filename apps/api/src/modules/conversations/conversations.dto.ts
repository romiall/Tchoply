import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength
} from 'class-validator';

export class SendConversationReplyDto {
  @ApiProperty({ enum: ['text', 'template'] })
  @IsEnum({ text: 'text', template: 'template' })
  messageType!: 'text' | 'template';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  bodyText?: string;

  @ApiPropertyOptional({ maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  templateName?: string;

  @ApiPropertyOptional({ default: 'fr' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  templateLanguage?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  templateVariables?: string[];

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;
}

export class AddConversationNoteDto {
  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content!: string;
}

export class TakeoverReasonDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class AssignConversationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assignedToId!: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export enum ConversationCycleStatusDto {
  new = 'new',
  open = 'open',
  waiting = 'waiting',
  resolved = 'resolved',
  closed = 'closed'
}

export class UpdateConversationCycleDto {
  @ApiProperty({ enum: ConversationCycleStatusDto })
  @IsEnum(ConversationCycleStatusDto)
  cycleStatus!: ConversationCycleStatusDto;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export enum ConversationPriorityDto {
  low = 'low',
  normal = 'normal',
  high = 'high',
  urgent = 'urgent'
}

export class UpdateConversationPriorityDto {
  @ApiProperty({ enum: ConversationPriorityDto })
  @IsEnum(ConversationPriorityDto)
  priority!: ConversationPriorityDto;
}
