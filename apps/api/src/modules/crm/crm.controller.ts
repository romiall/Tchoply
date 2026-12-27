import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  AddContactNoteDto,
  AssignContactDto,
  ChangeOpportunityStageDto,
  CreateContactDto,
  CreateFollowUpDto,
  CreateOpportunityDto,
  MergeContactsDto,
  RecordConsentDto,
  UpdateContactDto
} from './crm.dto';
import { CrmService } from './crm.service';

@ApiTags('crm')
@Controller()
export class CrmController {
  constructor(private readonly crm: CrmService) {}

  @Get('contacts')
  @RequirePermissions('crm:view:all', 'crm:view:assigned_only')
  @ApiOperation({ summary: 'Rechercher et lister les contacts dans la portée RBAC autorisée' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'lifecycleStatus', required: false, enum: ['prospect', 'customer', 'archived'] })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  listContacts(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('search') search?: string,
    @Query('lifecycleStatus') lifecycleStatus?: 'prospect' | 'customer' | 'archived',
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ) {
    return this.crm.listContacts(
      {
        search,
        lifecycleStatus,
        page: page ? Number(page) : undefined,
        pageSize: pageSize ? Number(pageSize) : undefined
      },
      actor
    );
  }

  @Post('contacts')
  @RequirePermissions('crm:create:all')
  @ApiOperation({ summary: 'Créer un contact avec normalisation de l’identité selon l’instance' })
  createContact(
    @Body() dto: CreateContactDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.createContact(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('contacts/duplicates')
  @RequirePermissions('crm:assign:all')
  @ApiOperation({ summary: 'Détecter les doublons probables partageant une identité normalisée' })
  detectDuplicates() {
    return this.crm.detectDuplicates();
  }

  @Post('contacts/merge')
  @RequirePermissions('crm:assign:all')
  @ApiOperation({ summary: 'Fusionner deux fiches contact avec priorité stricte à l’opt-out' })
  mergeContacts(
    @Body() dto: MergeContactsDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.mergeContacts(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('contacts/:id/timeline')
  @RequirePermissions('crm:view:all', 'crm:view:assigned_only')
  @ApiOperation({ summary: 'Consulter la fiche complète et la chronologie d’un contact' })
  getTimeline(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.crm.getContactTimeline(id, actor);
  }

  @Patch('contacts/:id')
  @RequirePermissions('crm:update:all', 'crm:update:assigned_only')
  @ApiOperation({ summary: 'Mettre à jour les informations d’un contact' })
  updateContact(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateContactDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.updateContact(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('contacts/:id/assign')
  @RequirePermissions('crm:assign:all')
  @ApiOperation({ summary: 'Affecter un contact à un commercial avec historisation' })
  assignContact(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignContactDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.assignContact(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('contacts/:id/notes')
  @RequirePermissions('crm:update:all', 'crm:update:assigned_only')
  @ApiOperation({ summary: 'Ajouter une note interne à une fiche contact' })
  addNote(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddContactNoteDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.addNote(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('contacts/:id/follow-ups')
  @RequirePermissions('crm:update:all', 'crm:update:assigned_only')
  @ApiOperation({ summary: 'Programmer une relance individuelle' })
  createFollowUp(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateFollowUpDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.createFollowUp(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('contacts/:id/consents')
  @RequirePermissions('crm:update:all', 'crm:update:assigned_only')
  @ApiOperation({ summary: 'Enregistrer un changement de consentement ou d’opt-out tracé' })
  recordConsent(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RecordConsentDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.recordConsent(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('opportunities')
  @RequirePermissions('crm:view:all', 'crm:view:assigned_only')
  @ApiOperation({ summary: 'Consulter le pipeline commercial et les opportunités autorisées' })
  listOpportunities(@CurrentActor() actor: AuthenticatedActor) {
    return this.crm.listOpportunities(actor);
  }

  @Post('opportunities')
  @RequirePermissions('crm:create:all')
  @ApiOperation({ summary: 'Créer une opportunité rattachée à un contact' })
  createOpportunity(
    @Body() dto: CreateOpportunityDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.createOpportunity(dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch('opportunities/:id/stage')
  @RequirePermissions('crm:update:all', 'crm:update:assigned_only')
  @ApiOperation({ summary: 'Faire évoluer l’étape pipeline d’une opportunité avec historique' })
  changeStage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangeOpportunityStageDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.crm.changeOpportunityStage(id, dto, actor, req.correlationId ?? 'unknown');
  }
}
