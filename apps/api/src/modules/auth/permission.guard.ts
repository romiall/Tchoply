import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, REQUIRED_PERMISSIONS_KEY } from './auth.decorators';
import type { RequestWithActor } from './auth.types';

/**
 * Guard RBAC serveur (FR-AUTH-003, NFR-SEC-001).
 * Vérifie que l'acteur détient au moins une des permissions requises par la route.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) return true;

    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()]
    );
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithActor>();
    const actor = request.actor;
    if (!actor) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Accès refusé.'
      });
    }

    const actorPermissions = new Set(actor.permissions);
    const hasMatch = required.some((perm) => actorPermissions.has(perm));

    if (!hasMatch) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSIONS',
        message: 'Vous ne disposez pas des permissions requises pour cette opération.'
      });
    }

    return true;
  }
}
