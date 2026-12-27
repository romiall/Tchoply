import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength
} from 'class-validator';

export enum ContactTypeDto {
  individual = 'individual',
  business = 'business'
}

export enum ContactIdentityTypeDto {
  phone = 'phone',
  whatsapp = 'whatsapp',
  email = 'email',
  social = 'social'
}

export class CreateContactDto {
  @ApiProperty({ minLength: 2, maxLength: 180 })
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  fullName!: string;

  @ApiPropertyOptional({ enum: ContactTypeDto, default: ContactTypeDto.individual })
  @IsOptional()
  @IsEnum(ContactTypeDto)
  contactType?: ContactTypeDto;

  @ApiProperty({ enum: ContactIdentityTypeDto, default: ContactIdentityTypeDto.phone })
  @IsEnum(ContactIdentityTypeDto)
  identityType!: ContactIdentityTypeDto;

  @ApiProperty({ description: 'Numéro de téléphone, identifiant WhatsApp ou e-mail' })
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  identityValue!: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  acquisitionSourceCode?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  customFields?: Record<string, string | number | boolean | null>;
}

export class UpdateContactDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 180 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  fullName?: string;

  @ApiPropertyOptional({ enum: ContactTypeDto })
  @IsOptional()
  @IsEnum(ContactTypeDto)
  contactType?: ContactTypeDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  customFields?: Record<string, string | number | boolean | null>;
}

export class AssignContactDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assignedToId!: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class AddContactNoteDto {
  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content!: string;
}

export class CreateFollowUpDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  opportunityId?: string;

  @ApiProperty({ description: 'Échéance UTC ISO-8601' })
  @IsDateString()
  dueAt!: string;

  @ApiPropertyOptional({ default: 'whatsapp' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  channel?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export enum CommunicationChannelDto {
  whatsapp = 'whatsapp',
  sms = 'sms',
  email = 'email',
  other = 'other'
}

export enum ConsentPurposeDto {
  transactional = 'transactional',
  marketing = 'marketing',
  followup = 'followup'
}

export enum ConsentStatusDto {
  unknown = 'unknown',
  opt_in = 'opt_in',
  opt_out = 'opt_out'
}

export class RecordConsentDto {
  @ApiProperty({ enum: CommunicationChannelDto })
  @IsEnum(CommunicationChannelDto)
  channel!: CommunicationChannelDto;

  @ApiProperty({ enum: ConsentPurposeDto })
  @IsEnum(ConsentPurposeDto)
  purpose!: ConsentPurposeDto;

  @ApiProperty({ enum: ConsentStatusDto })
  @IsEnum(ConsentStatusDto)
  status!: ConsentStatusDto;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  source!: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class MergeContactsDto {
  @ApiProperty({ format: 'uuid', description: 'Contact doublon source à absorber' })
  @IsUUID()
  sourceContactId!: string;

  @ApiProperty({ format: 'uuid', description: 'Contact cible conservé' })
  @IsUUID()
  targetContactId!: string;

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CreateOpportunityDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  contactId!: string;

  @ApiProperty({ minLength: 2, maxLength: 200 })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ default: 'new' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  stageCode?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedValueMinor?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assignedToId?: string;
}

export class ChangeOpportunityStageDto {
  @ApiProperty({ maxLength: 64 })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  stageCode!: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
