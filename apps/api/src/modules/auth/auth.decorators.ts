import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthenticatedActor, RequestWithActor } from './auth.types';

export const IS_PUBLIC_KEY = 'tchoply:is_public';
export const SKIP_CSRF_KEY = 'tchoply:skip_csrf';
export const REQUIRED_PERMISSIONS_KEY = 'tchoply:required_permissions';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

/**
 * Exige que l'acteur authentifié détienne AU MOINS UNE des permissions listées
 * (contrôle RBAC strict côté serveur — NFR-SEC-001).
 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedActor | undefined => {
    const req = ctx.switchToHttp().getRequest<RequestWithActor>();
    return req.actor;
  }
);
