import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthGuard } from '../auth.guard';
import { AuthService } from '../auth.service';
import { LoginRateLimiterService } from '../login-rate-limiter.service';
import { PasswordService } from '../password.service';
import { PermissionGuard } from '../permission.guard';
import { STANDARD_ROLE_PRESETS } from '../rbac-preset';
import { SessionService, hashOpaqueToken } from '../session.service';

interface MockSession {
  id: string;
  userId: string;
  tokenHash: string;
  csrfTokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revocationReason: string | null;
}

describe('EP-02 — Auth, Sessions PostgreSQL (ADR-0011), CSRF & RBAC', () => {
  it('authentifie un utilisateur actif, rejette un compte désactivé avec erreur neutre, et révoque immédiatement les sessions', async () => {
    const passwords = new PasswordService();
    const validHash = await passwords.hash('StrongPass!2026');
    const sessionsMap = new Map<string, MockSession>();

    const activeUser = {
      id: 'usr-active-1',
      email: 'sales@instance.invalid',
      fullName: 'Agent Commercial',
      passwordHash: validHash,
      status: 'active' as const,
      userRoles: [
        {
          role: {
            code: 'sales_rep',
            status: 'active',
            rolePermissions: [{ permission: { code: 'catalog:view:all' } }]
          }
        }
      ]
    };

    const disabledUser = {
      ...activeUser,
      id: 'usr-disabled-1',
      email: 'disabled@instance.invalid',
      status: 'disabled' as const
    };

    const prisma = {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { email: string } }) => {
          if (where.email === activeUser.email) return activeUser;
          if (where.email === disabledUser.email) return disabledUser;
          return null;
        }),
        update: vi.fn(async () => activeUser)
      },
      userSession: {
        create: vi.fn(async ({ data }: { data: Omit<MockSession, 'id' | 'revokedAt' | 'revocationReason'> }) => {
          const s: MockSession = {
            id: `sess-${sessionsMap.size + 1}`,
            revokedAt: null,
            revocationReason: null,
            ...data
          };
          sessionsMap.set(s.tokenHash, s);
          return s;
        }),
        findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
          const s = sessionsMap.get(where.tokenHash);
          if (!s) return null;
          return { ...s, user: activeUser };
        }),
        updateMany: vi.fn(async ({ where, data }: { where: { userId?: string; id?: string }; data: { revokedAt: Date; revocationReason: string } }) => {
          let count = 0;
          for (const s of sessionsMap.values()) {
            if ((where.userId && s.userId === where.userId) || (where.id && s.id === where.id)) {
              s.revokedAt = data.revokedAt;
              s.revocationReason = data.revocationReason;
              count += 1;
            }
          }
          return { count };
        })
      }
    };

    const sessionService = new SessionService(prisma as unknown as PrismaService);
    const audit = { record: vi.fn(async () => ({})) };
    const authService = new AuthService(
      prisma as unknown as PrismaService,
      passwords,
      sessionService,
      new LoginRateLimiterService(),
      audit as unknown as AuditService
    );

    // 1. Connexion utilisateur actif
    const loginResult = await authService.login(
      { email: activeUser.email, password: 'StrongPass!2026' },
      { ipAddress: '127.0.0.1', correlationId: 'corr-auth-1' }
    );
    expect(loginResult.actor.roleCodes).toEqual(['sales_rep']);
    expect(loginResult.actor.permissions).toEqual(['catalog:view:all']);

    // 2. Compte désactivé et mauvais mot de passe renvoient la même erreur neutre
    await expect(
      authService.login(
        { email: disabledUser.email, password: 'StrongPass!2026' },
        { ipAddress: '127.0.0.1', correlationId: 'corr-auth-2' }
      )
    ).rejects.toThrow(UnauthorizedException);

    // 3. Session valide avant révocation, rejetée immédiatement après révocation
    const validBefore = await sessionService.validateSessionToken(loginResult.rawSessionToken);
    expect(validBefore?.actor.userId).toBe(activeUser.id);

    await sessionService.revokeAllUserSessions(activeUser.id, 'security_revocation');
    const validAfter = await sessionService.validateSessionToken(loginResult.rawSessionToken);
    expect(validAfter).toBeNull();
  });

  it('AuthGuard rejette une mutation sans jeton CSRF valide et accepte avec jeton valide', async () => {
    const rawCsrf = 'csrf-token-valid-value-1234567890';
    const sessionService = {
      validateSessionToken: vi.fn(async () => ({
        actor: {
          userId: 'u1',
          email: 'a@b.invalid',
          fullName: 'Admin',
          sessionId: 's1',
          roleCodes: ['admin'],
          permissions: ['admin:manage:all']
        },
        csrfTokenHash: hashOpaqueToken(rawCsrf),
        expiresAt: new Date(Date.now() + 3600_000)
      })),
      verifyCsrfToken: (raw: string | undefined, expected: string) =>
        raw !== undefined && hashOpaqueToken(raw) === expected
    };
    const reflector = {
      getAllAndOverride: vi.fn(() => false)
    } as unknown as Reflector;

    const guard = new AuthGuard(reflector, sessionService as unknown as SessionService);

    const makeCtx = (csrf?: string) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            headers: { cookie: 'tchoply_session=valid_session_token_value_123456' },
            header: (name: string) => (name.toLowerCase() === 'x-csrf-token' ? csrf : undefined)
          })
        })
      }) as unknown as ExecutionContext;

    await expect(guard.canActivate(makeCtx(undefined))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(makeCtx('wrong-csrf-token-000000'))).rejects.toThrow(
      ForbiddenException
    );
    await expect(guard.canActivate(makeCtx(rawCsrf))).resolves.toBe(true);
  });

  it('PermissionGuard renvoie 403 sans permission et respecte la matrice PRD §4.3 (livreur, stock, commercial)', () => {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) =>
        key === 'tchoply:required_permissions' ? ['catalog:view_cost:all'] : false
      )
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);

    const salesRep = STANDARD_ROLE_PRESETS.find((r) => r.code === 'sales_rep')!;
    const courier = STANDARD_ROLE_PRESETS.find((r) => r.code === 'courier')!;
    const stockManager = STANDARD_ROLE_PRESETS.find((r) => r.code === 'stock_manager')!;
    const accountant = STANDARD_ROLE_PRESETS.find((r) => r.code === 'accountant')!;

    // Invariants PRD §4.3
    expect(courier.permissions.some((p) => p.startsWith('crm:') || p.startsWith('catalog:') || p.startsWith('stocks:') || p.startsWith('admin:'))).toBe(false);
    expect(stockManager.permissions).toContain('orders:prepare:assigned_only');
    expect(stockManager.permissions).not.toContain('orders:confirm:all');
    expect(stockManager.permissions).not.toContain('catalog:view_cost:all');
    expect(salesRep.permissions).not.toContain('catalog:view_cost:all');
    expect(accountant.permissions).toContain('catalog:view_cost:all');

    const ctxFor = (perms: string[]) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ actor: { permissions: perms } })
        })
      }) as unknown as ExecutionContext;

    expect(() => guard.canActivate(ctxFor(salesRep.permissions))).toThrow(ForbiddenException);
    expect(guard.canActivate(ctxFor(accountant.permissions))).toBe(true);
  });
});
