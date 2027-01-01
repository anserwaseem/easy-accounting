import type { ReportLanguage } from './localizedLabel';

export const PAYMENT_PROMISE_UNITS = ['day', 'week', 'month'] as const;

export type PaymentPromiseUnit = (typeof PAYMENT_PROMISE_UNITS)[number];

export interface PaymentPromise {
  count: number;
  unit: PaymentPromiseUnit;
}

export const isPaymentPromiseUnit = (
  value: unknown,
): value is PaymentPromiseUnit =>
  value === 'day' || value === 'week' || value === 'month';

/** empty count and empty unit mean no promise; a half-filled pair is invalid */
export const readPaymentPromise = (
  count: unknown,
  unit: unknown,
): PaymentPromise | null | 'incomplete' => {
  const numeric =
    typeof count === 'number'
      ? count
      : typeof count === 'string' && count.trim() !== ''
      ? Number(count)
      : NaN;
  const hasCount = Number.isFinite(numeric) && numeric > 0;
  const hasUnit = isPaymentPromiseUnit(unit);
  if (!hasCount && !hasUnit) return null;
  if (!hasCount || !hasUnit || !Number.isInteger(numeric)) return 'incomplete';
  return { count: numeric, unit };
};

const englishUnit = (count: number, unit: PaymentPromiseUnit): string => {
  if (unit === 'day') return count === 1 ? 'day' : 'days';
  if (unit === 'week') return count === 1 ? 'week' : 'weeks';
  return count === 1 ? 'month' : 'months';
};

const urduUnit = (count: number, unit: PaymentPromiseUnit): string => {
  if (unit === 'day') return 'دن';
  if (unit === 'week') return count === 1 ? 'ہفتہ' : 'ہفتے';
  return count === 1 ? 'مہینہ' : 'مہینے';
};

/** second line under a bill date: "due: 3 months" */
export const formatPaymentPromiseDue = (
  count: number | null | undefined,
  unit: PaymentPromiseUnit | string | null | undefined,
  language: ReportLanguage = 'en',
): string | null => {
  const promise = readPaymentPromise(count, unit);
  if (promise == null || promise === 'incomplete') return null;
  if (language === 'ur') {
    return `واجب الادا: ${promise.count} ${urduUnit(
      promise.count,
      promise.unit,
    )}`;
  }
  return `due: ${promise.count} ${englishUnit(promise.count, promise.unit)}`;
};
