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
import { CurrentActor, RequirePermissions } from './auth.decorators';
import {
  CreateRoleDto,
  CreateUserDto,
  UpdateRolePermissionsDto,
  UpdateUserDto
} from './auth.dto';
import { AuthService } from './auth.service';
import type { AuthenticatedActor, RequestWithActor } from './auth.types';

@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly authService: AuthService) {}

  @Get('users')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Lister les utilisateurs de l’instance et leurs rôles' })
  listUsers() {
    return this.authService.listUsers();
  }

  @Post('users')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Créer un compte utilisateur et affecter ses rôles' })
  createUser(
    @Body() dto: CreateUserDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.authService.createUser(dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch('users/:id')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Modifier un utilisateur, ses rôles ou le désactiver (révocation immédiate)' })
  updateUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.authService.updateUser(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('roles')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Lister les rôles configurés et le catalogue de permissions' })
  listRoles() {
    return this.authService.listRoles();
  }

  @Post('roles')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Créer un nouveau rôle configurable' })
  createRole(
    @Body() dto: CreateRoleDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.authService.createRole(dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch('roles/:id/permissions')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Mettre à jour dynamiquement les permissions d’un rôle' })
  updateRolePermissions(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.authService.updateRolePermissions(
      id,
      dto,
      actor,
      req.correlationId ?? 'unknown'
    );
  }

  @Get('audit')
  @RequirePermissions('audit:view:all', 'audit:view:finance')
  @ApiOperation({ summary: 'Consulter le journal d’audit filtré selon les permissions' })
  @ApiQuery({ name: 'entityType', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'limit', required: false })
  listAudit(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('entityType') entityType?: string,
    @Query('action') action?: string,
    @Query('limit') limit?: string
  ) {
    const financeOnly = !actor.permissions.includes('audit:view:all');
    return this.authService.listAuditEvents({
      entityType,
      action,
      limit: limit ? Number(limit) : undefined,
      financeOnly
    });
  }
}
