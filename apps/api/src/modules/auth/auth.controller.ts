import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { ApiConfig } from '@tchoply/config';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { ErrorResponseDto } from '../../common/observability/error-response.dto';
import {
  CurrentActor,
  Public,
  RequirePermissions,
  SkipCsrf
} from './auth.decorators';
import {
  ActorProfileDto,
  CsrfTokenResponseDto,
  LoginRequestDto,
  LoginResponseDto,
  RevokeUserSessionsDto
} from './auth.dto';
import { AuthService } from './auth.service';
import {
  AuthenticatedActor,
  RequestWithActor,
  SESSION_COOKIE_NAME
} from './auth.types';
import { SessionService } from './session.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessions: SessionService,
    @Inject(API_CONFIG_TOKEN) private readonly config: ApiConfig
  ) {}

  @Post('login')
  @Public()
  @SkipCsrf()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ouvrir une session PostgreSQL authentifiée (cookie HttpOnly)' })
  @ApiResponse({ status: 200, type: LoginResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  @ApiResponse({ status: 429, type: ErrorResponseDto })
  async login(
    @Body() dto: LoginRequestDto,
    @Req() req: RequestWithActor,
    @Res({ passthrough: true }) res: Response
  ): Promise<LoginResponseDto> {
    const result = await this.authService.login(dto, {
      ipAddress: req.ip ?? null,
      correlationId: req.correlationId ?? 'unknown'
    });

    res.cookie(SESSION_COOKIE_NAME, result.rawSessionToken, {
      httpOnly: true,
      secure: this.config.NODE_ENV === 'production',
      sameSite: 'lax',
      expires: result.expiresAt,
      path: '/'
    });

    return {
      actor: result.actor,
      csrfToken: result.rawCsrfToken,
      expiresAt: result.expiresAt.toISOString()
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Révoquer la session courante et effacer le cookie' })
  async logout(
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor,
    @Res({ passthrough: true }) res: Response
  ): Promise<void> {
    await this.authService.logout(actor, req.correlationId ?? 'unknown');
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  }

  @Get('me')
  @ApiOperation({ summary: 'Consulter l’utilisateur courant, ses rôles et ses permissions' })
  @ApiResponse({ status: 200, type: ActorProfileDto })
  getMe(@CurrentActor() actor: AuthenticatedActor): ActorProfileDto {
    return actor;
  }

  @Get('csrf')
  @ApiOperation({ summary: 'Obtenir un jeton CSRF frais rattaché à la session courante' })
  @ApiResponse({ status: 200, type: CsrfTokenResponseDto })
  async getCsrfToken(@CurrentActor() actor: AuthenticatedActor): Promise<CsrfTokenResponseDto> {
    const csrfToken = await this.sessions.rotateCsrfToken(actor.sessionId);
    return { csrfToken };
  }

  @Post('sessions/revoke')
  @RequirePermissions('admin:manage:all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Révoquer immédiatement toutes les sessions actives d’un utilisateur' })
  async revokeSessions(
    @Body() dto: RevokeUserSessionsDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.authService.revokeUserSessions(
      dto.userId,
      dto.reason,
      actor,
      req.correlationId ?? 'unknown'
    );
  }
}
