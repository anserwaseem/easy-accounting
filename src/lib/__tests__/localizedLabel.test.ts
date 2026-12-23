import { localizedLabel } from '../localizedLabel';

describe('localizedLabel', () => {
  it('uses Urdu only in Urdu mode when the Urdu value is present', () => {
    expect(localizedLabel('ur', 'Yumna', 'یمنٰی')).toBe('یمنٰی');
    expect(localizedLabel('ur', 'Yumna', '  ')).toBe('Yumna');
    expect(localizedLabel('en', 'Yumna', 'یمنٰی')).toBe('Yumna');
  });

  it('trims the chosen label and treats missing values as blank', () => {
    expect(localizedLabel('ur', ' Lahore ', null)).toBe('Lahore');
    expect(localizedLabel('en', undefined, 'لاہور')).toBe('');
  });
});
