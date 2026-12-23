import { distinctChequeSuggestions } from '../chequeFieldSuggestions';

const cheques = [
  { bankName: 'MEEZAN', branchName: 'Saddar' },
  { bankName: 'MEEZAN', branchName: 'Saddar' },
  { bankName: 'SONERI', branchName: 'Blue Area' },
  { bankName: 'UBL', branchName: null },
  { bankName: '  ', branchName: '  ' },
];

describe('distinctChequeSuggestions', () => {
  it('lists each bank once, ignoring blanks', () => {
    expect(distinctChequeSuggestions(cheques, 'bankName')).toEqual([
      'MEEZAN',
      'SONERI',
      'UBL',
    ]);
  });

  it('limits branch suggestions to the selected bank when that bank is known', () => {
    expect(distinctChequeSuggestions(cheques, 'branchName', 'meezan')).toEqual([
      'Saddar',
    ]);
  });

  it('keeps every branch when the bank is new or empty', () => {
    expect(distinctChequeSuggestions(cheques, 'branchName')).toEqual([
      'Blue Area',
      'Saddar',
    ]);
    expect(distinctChequeSuggestions(cheques, 'branchName', 'HBL')).toEqual([
      'Blue Area',
      'Saddar',
    ]);
  });
});
