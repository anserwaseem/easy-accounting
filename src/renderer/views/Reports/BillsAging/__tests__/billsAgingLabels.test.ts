import {
  agingStatusText,
  displayAgingAccountName,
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
});
