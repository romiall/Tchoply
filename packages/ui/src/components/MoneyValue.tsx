import { cn } from '../lib/utils';

export interface MoneyValueProps {
  amountMinor: number;
  exponent?: number;
  currencySymbol: string;
  tone?: 'default' | 'verified' | 'declared' | 'discrepancy';
  className?: string;
}

const MONEY_TONE_CLASSES: Record<NonNullable<MoneyValueProps['tone']>, string> = {
  default: 'text-ink-primary',
  verified: 'text-status-success-fg',
  declared: 'text-status-warning-fg',
  discrepancy: 'text-status-danger-fg'
};

export function formatMoneyValue(
  amountMinor: number,
  exponent: number,
  currencySymbol: string
): string {
  const safeExp = Math.max(0, exponent);
  const value = amountMinor / 10 ** safeExp;
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: safeExp,
    maximumFractionDigits: safeExp
  }).format(value);
  return `${formatted} ${currencySymbol}`;
}

export function MoneyValue({
  amountMinor,
  exponent = 0,
  currencySymbol,
  tone = 'default',
  className
}: MoneyValueProps) {
  return (
    <span className={cn('font-medium tabular-nums whitespace-nowrap', MONEY_TONE_CLASSES[tone], className)}>
      {formatMoneyValue(amountMinor, exponent, currencySymbol)}
    </span>
  );
}
