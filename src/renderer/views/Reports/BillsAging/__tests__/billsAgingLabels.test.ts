import {
  agingStatusText,
  billsAgingLabels,
  displayAgingAccountName,
  displayAgingCity,
  localizedAgingBillNumber,
} from '../billsAgingLabels';

describe('billsAgingLabels', () => {
  it('falls back to the English account name when Urdu is missing', () => {
    expect(
      displayAgingAccountName(
        { accountName: 'Yumna', accountNameUrdu: '  ' },
        'ur',
      ),
    ).toBe('Yumna');
    expect(
      displayAgingAccountName(
        { accountName: 'Yumna', accountNameUrdu: 'یمنٰی' },
        'ur',
      ),
    ).toBe('یمنٰی');
  });

  it('localizes opening balance and status duration in Urdu', () => {
    expect(localizedAgingBillNumber('Opening Balance', 'ur')).toBe(
      'ابتدائی بقایا',
    );
    expect(
      agingStatusText({ isFullyPaid: true, months: 1, remainingDays: 1 }, 'ur'),
    ).toBe('1 مہینہ 1 دن میں ادا');
    expect(
      agingStatusText(
        { isFullyPaid: false, months: 0, remainingDays: 2 },
        'en',
      ),
    ).toBe('Overdue by 2 days');
  });

  it('keeps the report name, counts, and account totals in English in Urdu mode', () => {
    const labels = billsAgingLabels('ur');
    expect(labels.title).toBe('Bills Aging');
    expect(labels.combinedTitle).toBe('Combined Bills Aging');
    expect(labels.totalOutstanding).toBe('Total outstanding');
    expect(labels.families).toBe('families');
    expect(labels.accounts).toBe('accounts');
    expect(labels.totalBills).toBe('Total Bills');
    expect(labels.outstanding).toBe('Outstanding');
    // column headers still use the Urdu receipt label
    expect(labels.received).toBe('وصولی');
    expect(labels.accountCode).toBe('اکاؤنٹ کوڈ');
    expect(labels.city).toBe('شہر');
  });

  it('falls back to the English city when Urdu is missing', () => {
    expect(displayAgingCity({ city: 'Lahore', cityUrdu: '  ' }, 'ur')).toBe(
      'Lahore',
    );
    expect(displayAgingCity({ city: 'Lahore', cityUrdu: 'لاہور' }, 'ur')).toBe(
      'لاہور',
    );
    expect(displayAgingCity({ city: 'Lahore', cityUrdu: 'لاہور' }, 'en')).toBe(
      'Lahore',
    );
  });
});
