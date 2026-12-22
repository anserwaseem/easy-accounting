import { ledgerChequeOverlayAccountIds } from '../ledgerChequeOverlay';

describe('ledgerChequeOverlayAccountIds', () => {
  it('uses only the selected account in single mode', () => {
    expect(ledgerChequeOverlayAccountIds(false, 2705, [2704, 2705])).toEqual([
      2705,
    ]);
  });

  it('uses every family member in combined mode', () => {
    expect(ledgerChequeOverlayAccountIds(true, 2704, [2704, 2705])).toEqual([
      2704, 2705,
    ]);
  });

  it('falls back to the selected account when combined family ids are empty', () => {
    expect(ledgerChequeOverlayAccountIds(true, 2704, [])).toEqual([2704]);
  });

  it('returns nothing when no account is selected', () => {
    expect(ledgerChequeOverlayAccountIds(true, null, [1, 2])).toEqual([]);
  });
});
