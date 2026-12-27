import { Injectable, NotFoundException } from '@nestjs/common';
import type { NumberingPeriodFormat, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

interface LockedNumberingRow {
  id: string;
  document_type: string;
  prefix: string;
  period_format: NumberingPeriodFormat;
  current_period: string | null;
  next_number: number;
  pad_length: number;
}

export function computePeriodSegment(format: NumberingPeriodFormat, now: Date): string | null {
  if (format === 'none') return null;
  const year = String(now.getUTCFullYear());
  if (format === 'YYYY') return year;
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}${month}`;
}

export function formatDocumentNumber(
  prefix: string,
  period: string | null,
  seq: number,
  padLength: number
): string {
  const padded = String(seq).padStart(padLength, '0');
  return period ? `${prefix}-${period}-${padded}` : `${prefix}-${padded}`;
}

/**
 * Générateur atomique de séquences documentaires (US-02.03, Domain Model §5.1 & §5.6).
 * Verrouille la ligne `numbering_rule` via SELECT ... FOR UPDATE dans la transaction
 * PostgreSQL : aucun calcul par MAX()+1, zéro doublon en concurrence.
 */
@Injectable()
export class NumberingService {
  constructor(private readonly prisma: PrismaService) {}

  async allocateNextNumber(
    documentType: string,
    tx?: Prisma.TransactionClient,
    now: Date = new Date()
  ): Promise<string> {
    if (tx) {
      return this.allocateWithinTx(tx, documentType, now);
    }
    return this.prisma.$transaction((innerTx) =>
      this.allocateWithinTx(innerTx, documentType, now)
    );
  }

  private async allocateWithinTx(
    tx: Prisma.TransactionClient,
    documentType: string,
    now: Date
  ): Promise<string> {
    const rows = await tx.$queryRaw<LockedNumberingRow[]>`
      SELECT id, document_type, prefix, period_format, current_period, next_number, pad_length
      FROM numbering_rule
      WHERE document_type = ${documentType}
      FOR UPDATE
    `;

    const rule = rows[0];
    if (!rule) {
      throw new NotFoundException({
        code: 'NUMBERING_RULE_NOT_FOUND',
        message: `Aucune règle de numérotation configurée pour ${documentType}.`
      });
    }

    const period = computePeriodSegment(rule.period_format, now);
    const shouldReset = period !== null && rule.current_period !== period;
    const allocatedSeq = shouldReset ? 1 : rule.next_number;

    await tx.numberingRule.update({
      where: { id: rule.id },
      data: {
        currentPeriod: period,
        nextNumber: allocatedSeq + 1
      }
    });

    return formatDocumentNumber(rule.prefix, period, allocatedSeq, rule.pad_length);
  }
}
