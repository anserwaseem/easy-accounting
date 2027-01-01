import { formatPaymentPromiseDue, readPaymentPromise } from '../paymentPromise';

describe('paymentPromise', () => {
  it('treats a blank pair as no promise and a half pair as incomplete', () => {
    expect(readPaymentPromise(undefined, undefined)).toBeNull();
    expect(readPaymentPromise('', '')).toBeNull();
    expect(readPaymentPromise(3, '')).toBe('incomplete');
    expect(readPaymentPromise('', 'month')).toBe('incomplete');
    expect(readPaymentPromise(3, 'month')).toEqual({ count: 3, unit: 'month' });
  });

  it('formats the due line in English and Urdu', () => {
    expect(formatPaymentPromiseDue(3, 'month')).toBe('due: 3 months');
    expect(formatPaymentPromiseDue(1, 'week')).toBe('due: 1 week');
    expect(formatPaymentPromiseDue(2, 'day', 'ur')).toBe('واجب الادا: 2 دن');
    expect(formatPaymentPromiseDue(null, null)).toBeNull();
  });
});
