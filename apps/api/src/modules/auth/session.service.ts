import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from './auth.types';

export interface CreatedSessionResult {
  sessionId: string;
  rawSessionToken: string;
  rawCsrfToken: string;
  expiresAt: Date;
}

export interface ValidatedSessionContext {
  actor: AuthenticatedActor;
  csrfTokenHash: string;
  expiresAt: Date;
}

const DEFAULT_SESSION_TTL_HOURS = 12;

export function hashOpaqueToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function timingSafeHashEquals(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, 'hex');
  const bufB = Buffer.from(hashB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Gestion des sessions serveur persistées dans PostgreSQL (ADR-0011).
 * Garantit la révocation immédiate indépendamment de Redis et la séparation
 * entre expiration simple et révocation explicite pour la PWA.
 */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async createSession(params: {
    userId: string;
    deviceContext?: string | null;
    ipAddress?: string | null;
    ttlHours?: number;
  }): Promise<CreatedSessionResult> {
    const rawSessionToken = randomBytes(32).toString('base64url');
    const rawCsrfToken = randomBytes(24).toString('base64url');
    const tokenHash = hashOpaqueToken(rawSessionToken);
    const csrfTokenHash = hashOpaqueToken(rawCsrfToken);
    const expiresAt = new Date(
      Date.now() + (params.ttlHours ?? DEFAULT_SESSION_TTL_HOURS) * 3600 * 1000
    );

    const session = await this.prisma.userSession.create({
      data: {
        userId: params.userId,
        tokenHash,
        csrfTokenHash,
        deviceContext: params.deviceContext?.slice(0, 255) ?? null,
        ipAddress: params.ipAddress?.slice(0, 64) ?? null,
        expiresAt
      }
    });

    return {
      sessionId: session.id,
      rawSessionToken,
      rawCsrfToken,
      expiresAt
    };
  }

  async validateSessionToken(rawToken: string, now: Date = new Date()): Promise<ValidatedSessionContext | null> {
    if (!rawToken || rawToken.length < 16) {
      return null;
    }

    const tokenHash = hashOpaqueToken(rawToken);
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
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
        }
      }
    });

    if (!session) return null;
    if (session.revokedAt !== null) return null;
    if (session.expiresAt <= now) return null;
    if (session.user.status !== 'active') return null;

    const roleCodes: string[] = [];
    const permissionSet = new Set<string>();

    for (const ur of session.user.userRoles) {
      if (ur.role.status !== 'active') continue;
      roleCodes.push(ur.role.code);
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    return {
      actor: {
        userId: session.user.id,
        email: session.user.email,
        fullName: session.user.fullName,
        sessionId: session.id,
        roleCodes,
        permissions: Array.from(permissionSet).sort()
      },
      csrfTokenHash: session.csrfTokenHash,
      expiresAt: session.expiresAt
    };
  }

  async rotateCsrfToken(sessionId: string): Promise<string> {
    const rawCsrfToken = randomBytes(24).toString('base64url');
    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { csrfTokenHash: hashOpaqueToken(rawCsrfToken) }
    });
    return rawCsrfToken;
  }

  verifyCsrfToken(rawCsrfToken: string | undefined, expectedHash: string): boolean {
    if (!rawCsrfToken || rawCsrfToken.length < 16) {
      return false;
    }
    return timingSafeHashEquals(hashOpaqueToken(rawCsrfToken), expectedHash);
  }

  async revokeSession(sessionId: string, reason: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revocationReason: reason.slice(0, 255)
      }
    });
  }

  async revokeAllUserSessions(userId: string, reason: string): Promise<number> {
    const result = await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revocationReason: reason.slice(0, 255)
      }
    });
    return result.count;
  }
}
