import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException
} from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type {
  CreateRoleDto,
  CreateUserDto,
  LoginRequestDto,
  UpdateRolePermissionsDto,
  UpdateUserDto
} from './auth.dto';
import type { AuthenticatedActor } from './auth.types';
import { LoginRateLimiterService } from './login-rate-limiter.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly rateLimiter: LoginRateLimiterService,
    private readonly audit: AuditService
  ) {}

  async login(
    dto: LoginRequestDto,
    meta: { ipAddress?: string | null; correlationId: string }
  ): Promise<{
    actor: AuthenticatedActor;
    rawSessionToken: string;
    rawCsrfToken: string;
    expiresAt: Date;
  }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const rateKey = `${meta.ipAddress ?? 'unknown'}:${normalizedEmail}`;
    this.rateLimiter.assertWithinLimit(rateKey);

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true }
                }
              }
            }
          }
        }
      }
    });

    // Message strictement neutre : ne révèle jamais l'existence du compte ni son état (US-02.01).
    const invalidError = new UnauthorizedException({
      code: 'INVALID_CREDENTIALS',
      message: 'Identifiants invalides ou compte indisponible.'
    });

    if (!user || user.status !== 'active') {
      this.rateLimiter.recordFailure(rateKey);
      throw invalidError;
    }

    const validPassword = await this.passwords.verify(dto.password, user.passwordHash);
    if (!validPassword) {
      this.rateLimiter.recordFailure(rateKey);
      throw invalidError;
    }

    this.rateLimiter.reset(rateKey);

    const created = await this.sessions.createSession({
      userId: user.id,
      deviceContext: dto.deviceContext,
      ipAddress: meta.ipAddress
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    });

    const roleCodes: string[] = [];
    const permissions = new Set<string>();
    for (const ur of user.userRoles) {
      if (ur.role.status !== 'active') continue;
      roleCodes.push(ur.role.code);
      for (const rp of ur.role.rolePermissions) {
        permissions.add(rp.permission.code);
      }
    }

    await this.audit.record({
      actorType: 'user',
      actorId: user.id,
      action: 'auth.login',
      entityType: 'user_session',
      entityId: created.sessionId,
      afterState: { userId: user.id, roleCodes },
      correlationId: meta.correlationId
    });

    return {
      actor: {
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        sessionId: created.sessionId,
        roleCodes,
        permissions: Array.from(permissions).sort()
      },
      rawSessionToken: created.rawSessionToken,
      rawCsrfToken: created.rawCsrfToken,
      expiresAt: created.expiresAt
    };
  }

  async logout(actor: AuthenticatedActor, correlationId: string): Promise<void> {
    await this.sessions.revokeSession(actor.sessionId, 'user_logout');
    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'auth.logout',
      entityType: 'user_session',
      entityId: actor.sessionId,
      correlationId
    });
  }

  async revokeUserSessions(
    targetUserId: string,
    reason: string,
    actor: AuthenticatedActor,
    correlationId: string
  ): Promise<{ revokedCount: number }> {
    const revokedCount = await this.sessions.revokeAllUserSessions(targetUserId, reason);
    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'auth.sessions_revoked',
      entityType: 'user',
      entityId: targetUserId,
      afterState: { revokedCount },
      reason,
      correlationId
    });
    return { revokedCount };
  }

  async listUsers() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        userRoles: { include: { role: true } }
      }
    });

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      status: u.status,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
      roles: u.userRoles.map((ur) => ({ code: ur.role.code, label: ur.role.label }))
    }));
  }

  async createUser(dto: CreateUserDto, actor: AuthenticatedActor, correlationId: string) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException({
        code: 'USER_EMAIL_ALREADY_EXISTS',
        message: 'Un compte utilisateur existe déjà avec cette adresse e-mail.'
      });
    }

    const roles = await this.prisma.role.findMany({
      where: { code: { in: dto.roleCodes }, status: 'active' }
    });
    if (roles.length !== dto.roleCodes.length) {
      throw new BadRequestException({
        code: 'INVALID_ROLE_CODES',
        message: 'Un ou plusieurs codes de rôle sont introuvables ou archivés.'
      });
    }

    const passwordHash = await this.passwords.hash(dto.password);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() ?? null,
          passwordHash,
          status: 'active',
          userRoles: {
            create: roles.map((r) => ({ roleId: r.id }))
          }
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'admin.user_created',
          entityType: 'user',
          entityId: user.id,
          afterState: { email: user.email, fullName: user.fullName, roleCodes: dto.roleCodes },
          correlationId
        },
        tx
      );

      return user;
    });

    return {
      id: created.id,
      email: created.email,
      fullName: created.fullName,
      status: created.status,
      roleCodes: dto.roleCodes
    };
  }

  async updateUser(
    userId: string,
    dto: UpdateUserDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { userRoles: { include: { role: true } } }
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Utilisateur introuvable.'
      });
    }

    let roleIds: string[] | undefined;
    if (dto.roleCodes) {
      const roles = await this.prisma.role.findMany({
        where: { code: { in: dto.roleCodes }, status: 'active' }
      });
      if (roles.length !== dto.roleCodes.length) {
        throw new BadRequestException({
          code: 'INVALID_ROLE_CODES',
          message: 'Un ou plusieurs codes de rôle sont introuvables.'
        });
      }
      roleIds = roles.map((r) => r.id);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {})
        }
      });

      if (roleIds) {
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.userRole.createMany({
          data: roleIds.map((roleId) => ({ userId, roleId }))
        });
      }

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'admin.user_updated',
          entityType: 'user',
          entityId: userId,
          beforeState: {
            status: existing.status,
            roleCodes: existing.userRoles.map((ur) => ur.role.code)
          },
          afterState: {
            status: user.status,
            roleCodes: dto.roleCodes ?? existing.userRoles.map((ur) => ur.role.code)
          },
          reason: dto.reason ?? null,
          correlationId
        },
        tx
      );

      return user;
    });

    // Révocation immédiate des sessions si désactivation du compte (FR-AUTH-002 / ADR-0011).
    if (dto.status === 'disabled') {
      await this.sessions.revokeAllUserSessions(userId, dto.reason ?? 'account_disabled');
    }

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      status: updated.status
    };
  }

  async listRoles() {
    const [roles, permissions] = await Promise.all([
      this.prisma.role.findMany({
        orderBy: { code: 'asc' },
        include: {
          rolePermissions: { include: { permission: true } }
        }
      }),
      this.prisma.permission.findMany({ orderBy: { code: 'asc' } })
    ]);

    return {
      roles: roles.map((r) => ({
        id: r.id,
        code: r.code,
        label: r.label,
        description: r.description,
        isSystem: r.isSystem,
        status: r.status,
        permissions: r.rolePermissions.map((rp) => rp.permission.code).sort()
      })),
      availablePermissions: permissions
    };
  }

  async createRole(dto: CreateRoleDto, actor: AuthenticatedActor, correlationId: string) {
    const code = dto.code.trim().toLowerCase();
    const existing = await this.prisma.role.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'ROLE_CODE_ALREADY_EXISTS',
        message: 'Un rôle existe déjà avec ce code.'
      });
    }

    const perms = await this.prisma.permission.findMany({
      where: { code: { in: dto.permissionCodes } }
    });
    if (perms.length !== dto.permissionCodes.length) {
      throw new BadRequestException({
        code: 'INVALID_PERMISSION_CODES',
        message: 'Un ou plusieurs codes de permission sont invalides.'
      });
    }

    const role = await this.prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          code,
          label: dto.label.trim(),
          description: dto.description?.trim() ?? null,
          isSystem: false,
          rolePermissions: {
            create: perms.map((p) => ({ permissionId: p.id }))
          }
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'admin.role_created',
          entityType: 'role',
          entityId: created.id,
          afterState: { code: created.code, permissionCodes: dto.permissionCodes },
          correlationId
        },
        tx
      );
      return created;
    });

    return { id: role.id, code: role.code, label: role.label, permissions: dto.permissionCodes };
  }

  async updateRolePermissions(
    roleId: string,
    dto: UpdateRolePermissionsDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { rolePermissions: { include: { permission: true } } }
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'ROLE_NOT_FOUND',
        message: 'Rôle introuvable.'
      });
    }

    const perms = await this.prisma.permission.findMany({
      where: { code: { in: dto.permissionCodes } }
    });
    if (perms.length !== dto.permissionCodes.length) {
      throw new BadRequestException({
        code: 'INVALID_PERMISSION_CODES',
        message: 'Un ou plusieurs codes de permission sont invalides.'
      });
    }

    await this.prisma.$transaction(async (tx) => {
      if (dto.label !== undefined) {
        await tx.role.update({ where: { id: roleId }, data: { label: dto.label.trim() } });
      }
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (perms.length > 0) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId, permissionId: p.id }))
        });
      }

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'admin.role_permissions_updated',
          entityType: 'role',
          entityId: roleId,
          beforeState: {
            permissions: existing.rolePermissions.map((rp) => rp.permission.code).sort()
          },
          afterState: { permissions: [...dto.permissionCodes].sort() },
          reason: dto.reason ?? null,
          correlationId
        },
        tx
      );
    });

    return { id: roleId, code: existing.code, permissions: [...dto.permissionCodes].sort() };
  }

  async listAuditEvents(params: {
    entityType?: string;
    action?: string;
    limit?: number;
    financeOnly?: boolean;
  }) {
    const take = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.auditEvent.findMany({
      where: {
        ...(params.entityType ? { entityType: params.entityType } : {}),
        ...(params.action ? { action: { contains: params.action } } : {}),
        ...(params.financeOnly
          ? { entityType: { in: ['payment', 'cash_remittance', 'cash_discrepancy', 'expense', 'product_price'] } }
          : {})
      },
      orderBy: { createdAt: 'desc' },
      take
    });
  }
}
