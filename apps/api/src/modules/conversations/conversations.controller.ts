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
import type {
  ConversationControlMode,
  ConversationCycleStatus,
  ConversationPriority
} from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  AddConversationNoteDto,
  AssignConversationDto,
  SendConversationReplyDto,
  TakeoverReasonDto,
  UpdateConversationCycleDto,
  UpdateConversationPriorityDto
} from './conversations.dto';
import { ConversationsService } from './conversations.service';

@ApiTags('conversations')
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  @RequirePermissions('conversations:view:all', 'conversations:view:assigned_only')
  @ApiOperation({ summary: 'Lister les conversations dans la portée RBAC avec statut fenêtre 24h' })
  @ApiQuery({ name: 'cycleStatus', required: false })
  @ApiQuery({ name: 'controlMode', required: false })
  @ApiQuery({ name: 'priority', required: false })
  @ApiQuery({ name: 'unreadOnly', required: false })
  listConversations(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('cycleStatus') cycleStatus?: ConversationCycleStatus,
    @Query('controlMode') controlMode?: ConversationControlMode,
    @Query('priority') priority?: ConversationPriority,
    @Query('unreadOnly') unreadOnly?: string
  ) {
    return this.conversations.listConversations(
      {
        cycleStatus,
        controlMode,
        priority,
        unreadOnly: unreadOnly === 'true'
      },
      actor
    );
  }

  @Get(':id')
  @RequirePermissions('conversations:view:all', 'conversations:view:assigned_only')
  @ApiOperation({ summary: 'Consulter le fil complet, les notes internes séparées et l’historique' })
  getDetail(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.conversations.getConversationDetail(id, actor);
  }

  @Post(':id/messages')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Envoyer une réponse client (texte fenêtre 24h ou template Meta approuvé)' })
  sendReply(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SendConversationReplyDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.sendHumanReply(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/notes')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Ajouter une note interne (jamais transmise au client)' })
  addNote(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddConversationNoteDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.addInternalNote(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/takeover')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Reprise humaine immédiate : met l’IA en pause et invalide tout job IA en cours' })
  takeover(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TakeoverReasonDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.takeover(id, actor, dto.reason, req.correlationId ?? 'unknown');
  }

  @Post(':id/pause-ai')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Mettre l’assistant IA en pause sur cette conversation' })
  pauseAi(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TakeoverReasonDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.pauseAi(id, actor, dto.reason, req.correlationId ?? 'unknown');
  }

  @Post(':id/resume-ai')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Réactiver explicitement l’assistant IA sans rejouer d’anciens jobs' })
  resumeAi(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TakeoverReasonDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.resumeAi(id, actor, dto.reason, req.correlationId ?? 'unknown');
  }

  @Post(':id/assign')
  @RequirePermissions('conversations:assign:all')
  @ApiOperation({ summary: 'Affecter une conversation à un commercial avec historique' })
  assign(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignConversationDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.assignConversation(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch(':id/cycle')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Changer l’état du cycle conversationnel sans réactiver l’IA implicitement' })
  updateCycle(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateConversationCycleDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.conversations.updateCycleStatus(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch(':id/priority')
  @RequirePermissions('conversations:reply:assigned_only', 'conversations:assign:all')
  @ApiOperation({ summary: 'Mettre à jour la priorité de traitement d’une conversation' })
  updatePriority(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateConversationPriorityDto,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.conversations.updatePriority(id, dto.priority, actor);
  }
}
