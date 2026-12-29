import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import type { CreateCurrencyRateDto, UpsertCurrencyDto } from './multicurrency.dto';

/**
 * Conversion déterministe côté serveur en unités mineures entières (ADR-0012 / M17_MULTICURRENCY).
 */
export function convertMinorUnitsDeterministic(params: {
  amountMinor: number;
  fromExponent: number;
  toExponent: number;
  rateDecimal: number;
}): number {
  const majorSource = params.amountMinor / 10 ** params.fromExponent;
  const majorTarget = majorSource * params.rateDecimal;
  return Math.round(majorTarget * 10 ** params.toExponent);
}

@Injectable()
export class MulticurrencyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M17_MULTICURRENCY' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Multi-devises et taux de change (M17_MULTICURRENCY) n’est pas activé sur cette instance.'
      });
    }
  }

  async listCurrencies() {
    await this.assertModuleEnabled();
    return this.prisma.instanceCurrency.findMany({
      orderBy: [{ isBase: 'desc' }, { currencyCode: 'asc' }]
    });
  }

  async upsertCurrency(dto: UpsertCurrencyDto, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const code = dto.currencyCode.trim().toUpperCase();

    const saved = await this.prisma.$transaction(async (tx) => {
      if (dto.isBase) {
        await tx.instanceCurrency.updateMany({ where: { isBase: true }, data: { isBase: false } });
      }
      return tx.instanceCurrency.upsert({
        where: { currencyCode: code },
        create: {
          currencyCode: code,
          symbol: dto.symbol.trim(),
          exponent: dto.exponent,
          isBase: dto.isBase ?? false,
          status: 'active'
        },
        update: {
          symbol: dto.symbol.trim(),
          exponent: dto.exponent,
          ...(dto.isBase !== undefined ? { isBase: dto.isBase } : {}),
          status: 'active'
        }
      });
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'currencies.upserted',
      entityType: 'instance_currency',
      entityId: saved.id,
      afterState: { currencyCode: saved.currencyCode, exponent: saved.exponent, isBase: saved.isBase },
      correlationId
    });
    return saved;
  }

  async listRates() {
    await this.assertModuleEnabled();
    const rates = await this.prisma.currencyRate.findMany({
      where: { status: 'active' },
      orderBy: { effectiveAt: 'desc' },
      take: 100
    });
    return rates.map((r) => ({ ...r, rateDecimal: Number(r.rateDecimal) }));
  }

  async createRate(dto: CreateCurrencyRateDto, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const base = dto.baseCurrencyCode.trim().toUpperCase();
    const quote = dto.quoteCurrencyCode.trim().toUpperCase();
    if (base === quote) {
      throw new BadRequestException({
        code: 'CURRENCY_PAIR_IDENTICAL',
        message: 'La devise de base et la devise cible doivent être différentes.'
      });
    }

    const rate = await this.prisma.currencyRate.create({
      data: {
        baseCurrencyCode: base,
        quoteCurrencyCode: quote,
        rateDecimal: dto.rateDecimal,
        source: dto.source?.trim() ?? 'manual',
        createdById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'currencies.rate_recorded',
      entityType: 'currency_rate',
      entityId: rate.id,
      afterState: { base, quote, rateDecimal: dto.rateDecimal },
      correlationId
    });

    return { ...rate, rateDecimal: Number(rate.rateDecimal) };
  }

  async convertAmount(params: { amountMinor: number; from: string; to: string }) {
    await this.assertModuleEnabled();
    const fromCode = params.from.trim().toUpperCase();
    const toCode = params.to.trim().toUpperCase();
    if (!Number.isInteger(params.amountMinor) || params.amountMinor < 0) {
      throw new BadRequestException({
        code: 'AMOUNT_MINOR_INVALID',
        message: 'Le montant en unités mineures doit être un entier positif ou nul.'
      });
    }

    const [fromCur, toCur] = await Promise.all([
      this.prisma.instanceCurrency.findUnique({ where: { currencyCode: fromCode } }),
      this.prisma.instanceCurrency.findUnique({ where: { currencyCode: toCode } })
    ]);
    const fromExponent = fromCur?.exponent ?? 2;
    const toExponent = toCur?.exponent ?? 2;

    if (fromCode === toCode) {
      return {
        fromCurrency: fromCode,
        toCurrency: toCode,
        sourceAmountMinor: params.amountMinor,
        convertedAmountMinor: params.amountMinor,
        appliedRate: 1,
        rateEffectiveAt: new Date().toISOString()
      };
    }

    const direct = await this.prisma.currencyRate.findFirst({
      where: { baseCurrencyCode: fromCode, quoteCurrencyCode: toCode, status: 'active' },
      orderBy: { effectiveAt: 'desc' }
    });
    if (direct) {
      const rate = Number(direct.rateDecimal);
      return {
        fromCurrency: fromCode,
        toCurrency: toCode,
        sourceAmountMinor: params.amountMinor,
        convertedAmountMinor: convertMinorUnitsDeterministic({
          amountMinor: params.amountMinor,
          fromExponent,
          toExponent,
          rateDecimal: rate
        }),
        appliedRate: rate,
        rateEffectiveAt: direct.effectiveAt.toISOString()
      };
    }

    const inverse = await this.prisma.currencyRate.findFirst({
      where: { baseCurrencyCode: toCode, quoteCurrencyCode: fromCode, status: 'active' },
      orderBy: { effectiveAt: 'desc' }
    });
    if (inverse && Number(inverse.rateDecimal) > 0) {
      const rate = 1 / Number(inverse.rateDecimal);
      return {
        fromCurrency: fromCode,
        toCurrency: toCode,
        sourceAmountMinor: params.amountMinor,
        convertedAmountMinor: convertMinorUnitsDeterministic({
          amountMinor: params.amountMinor,
          fromExponent,
          toExponent,
          rateDecimal: rate
        }),
        appliedRate: Number(rate.toFixed(6)),
        rateEffectiveAt: inverse.effectiveAt.toISOString()
      };
    }

    throw new NotFoundException({
      code: 'CURRENCY_RATE_NOT_FOUND',
      message: `Aucun taux de change actif trouvé pour la paire ${fromCode}/${toCode}.`
    });
  }
}
