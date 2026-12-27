import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import type {
  ToggleModuleDto,
  UpdateCompanyProfileDto,
  UpdateNumberingRuleDto,
  UpsertDeliveryZoneDto,
  UpsertPaymentMethodDto
} from './settings.dto';

const IMMUTABLE_MANDATORY_MODULES = new Set(['M01', 'M02', 'M15']);
const FORBIDDEN_SETTING_KEY_PATTERN = /(secret|token|password|api[_-]?key|disable_rbac|disable_audit|bypass_idempotency)/i;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async getPublicBootstrap() {
    const [profile, modules] = await Promise.all([
      this.prisma.companyProfile.findUnique({ where: { singletonKey: 'default' } }),
      this.prisma.moduleActivation.findMany({ orderBy: { moduleCode: 'asc' } })
    ]);
    return {
      displayName: profile?.displayName ?? 'Tchoply',
      brandAccentColor: profile?.brandAccentColor ?? '#1d4ed8',
      currencyCode: profile?.currencyCode ?? 'XXX',
      currencyExponent: profile?.currencyExponent ?? 0,
      currencySymbol: profile?.currencySymbol ?? '¤',
      timezone: profile?.timezone ?? 'UTC',
      locale: profile?.locale ?? 'fr',
      enabledModules: modules.filter((m) => m.enabled).map((m) => m.moduleCode)
    };
  }

  async getCompanyProfile() {
    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' }
    });
    if (!profile) {
      throw new NotFoundException({
        code: 'COMPANY_PROFILE_NOT_INITIALIZED',
        message: 'Le profil entreprise n’est pas encore initialisé.'
      });
    }
    return profile;
  }

  async updateCompanyProfile(
    dto: UpdateCompanyProfileDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const before = await this.getCompanyProfile();
    const after = await this.prisma.companyProfile.update({
      where: { singletonKey: 'default' },
      data: {
        ...(dto.displayName !== undefined ? { displayName: dto.displayName.trim() } : {}),
        ...(dto.legalName !== undefined ? { legalName: dto.legalName.trim() } : {}),
        ...(dto.brandAccentColor !== undefined ? { brandAccentColor: dto.brandAccentColor } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.countryCode !== undefined ? { countryCode: dto.countryCode } : {}),
        ...(dto.phoneDialCode !== undefined ? { phoneDialCode: dto.phoneDialCode } : {}),
        ...(dto.currencyCode !== undefined ? { currencyCode: dto.currencyCode } : {}),
        ...(dto.currencyExponent !== undefined ? { currencyExponent: dto.currencyExponent } : {}),
        ...(dto.currencySymbol !== undefined ? { currencySymbol: dto.currencySymbol } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'settings.company_profile_updated',
      entityType: 'company_profile',
      entityId: after.id,
      beforeState: { displayName: before.displayName, currencyCode: before.currencyCode, brandAccentColor: before.brandAccentColor },
      afterState: { displayName: after.displayName, currencyCode: after.currencyCode, brandAccentColor: after.brandAccentColor },
      correlationId
    });

    return after;
  }

  async listModules() {
    return this.prisma.moduleActivation.findMany({ orderBy: { moduleCode: 'asc' } });
  }

  async toggleModule(
    moduleCode: string,
    dto: ToggleModuleDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.moduleActivation.findUnique({ where: { moduleCode } });
    if (!existing) {
      throw new NotFoundException({
        code: 'MODULE_NOT_FOUND',
        message: `Module inconnu : ${moduleCode}.`
      });
    }

    // Garde-fou PRD §8.8 & US-02.03 : impossible de désactiver sécurité/accès/audit.
    if (!dto.enabled && (existing.isMandatory || IMMUTABLE_MANDATORY_MODULES.has(moduleCode))) {
      throw new BadRequestException({
        code: 'MANDATORY_MODULE_CANNOT_BE_DISABLED',
        message: `Le module ${moduleCode} porte des invariants de sécurité ou d'intégrité et ne peut pas être désactivé.`
      });
    }

    const updated = await this.prisma.moduleActivation.update({
      where: { moduleCode },
      data: {
        enabled: dto.enabled,
        origin: 'admin_toggle',
        updatedById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'settings.module_toggled',
      entityType: 'module_activation',
      entityId: updated.id,
      beforeState: { moduleCode, enabled: existing.enabled },
      afterState: { moduleCode, enabled: updated.enabled },
      reason: dto.reason ?? null,
      correlationId
    });

    return updated;
  }

  async listDeliveryZones() {
    return this.prisma.deliveryZone.findMany({ orderBy: { name: 'asc' } });
  }

  async upsertDeliveryZone(
    dto: UpsertDeliveryZoneDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const code = dto.code.trim().toUpperCase();
    const zone = await this.prisma.deliveryZone.upsert({
      where: { code },
      create: {
        code,
        name: dto.name.trim(),
        defaultFeeMinor: dto.defaultFeeMinor,
        currencyCode: dto.currencyCode,
        status: 'active'
      },
      update: {
        name: dto.name.trim(),
        defaultFeeMinor: dto.defaultFeeMinor,
        currencyCode: dto.currencyCode,
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'settings.delivery_zone_upserted',
      entityType: 'delivery_zone',
      entityId: zone.id,
      afterState: { code: zone.code, name: zone.name, defaultFeeMinor: zone.defaultFeeMinor },
      correlationId
    });
    return zone;
  }

  async listPaymentMethods() {
    return this.prisma.paymentMethod.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async upsertPaymentMethod(
    dto: UpsertPaymentMethodDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const code = dto.code.trim().toLowerCase();
    const method = await this.prisma.paymentMethod.upsert({
      where: { code },
      create: {
        code,
        label: dto.label.trim(),
        methodType: dto.methodType,
        requiresVerification: dto.requiresVerification ?? true,
        status: 'active'
      },
      update: {
        label: dto.label.trim(),
        methodType: dto.methodType,
        requiresVerification: dto.requiresVerification ?? true,
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'settings.payment_method_upserted',
      entityType: 'payment_method',
      entityId: method.id,
      afterState: { code: method.code, methodType: method.methodType },
      correlationId
    });
    return method;
  }

  async listNumberingRules() {
    return this.prisma.numberingRule.findMany({ orderBy: { documentType: 'asc' } });
  }

  async updateNumberingRule(
    documentType: string,
    dto: UpdateNumberingRuleDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.numberingRule.findUnique({ where: { documentType } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NUMBERING_RULE_NOT_FOUND',
        message: `Règle de numérotation introuvable pour ${documentType}.`
      });
    }

    const updated = await this.prisma.numberingRule.update({
      where: { documentType },
      data: {
        prefix: dto.prefix,
        periodFormat: dto.periodFormat,
        padLength: dto.padLength
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'settings.numbering_rule_updated',
      entityType: 'numbering_rule',
      entityId: updated.id,
      beforeState: { prefix: existing.prefix, periodFormat: existing.periodFormat, padLength: existing.padLength },
      afterState: { prefix: updated.prefix, periodFormat: updated.periodFormat, padLength: updated.padLength },
      correlationId
    });
    return updated;
  }

  async getSettingValue<T>(key: string, fallback: T): Promise<T> {
    const setting = await this.prisma.instanceSetting.findUnique({ where: { key } });
    if (!setting) return fallback;
    return setting.value as T;
  }

  async upsertSettingValue(
    key: string,
    value: unknown,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (FORBIDDEN_SETTING_KEY_PATTERN.test(key)) {
      throw new BadRequestException({
        code: 'FORBIDDEN_SETTING_KEY',
        message: 'Les secrets et paramètres d’intégrité sécurité ne peuvent pas être stockés dans instance_setting.'
      });
    }

    const existing = await this.prisma.instanceSetting.findUnique({ where: { key } });
    const updated = await this.prisma.instanceSetting.upsert({
      where: { key },
      create: {
        key,
        value: value as Prisma.InputJsonValue,
        version: 1,
        updatedById: actor.userId
      },
      update: {
        value: value as Prisma.InputJsonValue,
        version: { increment: 1 },
        updatedById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'settings.value_updated',
      entityType: 'instance_setting',
      entityId: updated.id,
      beforeState: existing ? { key, version: existing.version } : null,
      afterState: { key, version: updated.version },
      correlationId
    });
    return updated;
  }
}
