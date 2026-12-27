import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, SKIP_CSRF_KEY } from './auth.decorators';
import { CSRF_HEADER_NAME, RequestWithActor, SESSION_COOKIE_NAME } from './auth.types';
import { SessionService } from './session.service';

const MUTATIVE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function extractCookieValue(cookieHeader: string | undefined, cookieName: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === cookieName) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

/**
 * Guard d'authentification par session PostgreSQL + contrôle CSRF sur mutations (ADR-0011).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithActor>();
    const rawToken = extractCookieValue(request.headers.cookie, SESSION_COOKIE_NAME);

    if (!rawToken) {
      throw new UnauthorizedException({
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Une session authentifiée est requise.'
      });
    }

    const validated = await this.sessions.validateSessionToken(rawToken);
    if (!validated) {
      throw new UnauthorizedException({
        code: 'SESSION_INVALID_OR_REVOKED',
        message: 'Votre session a expiré ou a été révoquée. Veuillez vous reconnecter.'
      });
    }

    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass()
    ]);

    if (!skipCsrf && MUTATIVE_METHODS.has(request.method.toUpperCase())) {
      const csrfHeader = request.header(CSRF_HEADER_NAME);
      if (!this.sessions.verifyCsrfToken(csrfHeader, validated.csrfTokenHash)) {
        throw new ForbiddenException({
          code: 'CSRF_TOKEN_INVALID',
          message: 'Jeton CSRF manquant ou invalide.'
        });
      }
    }

    request.actor = validated.actor;
    return true;
  }
}
