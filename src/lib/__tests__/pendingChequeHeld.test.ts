import {
  emptyPendingChequeHeld,
  indexPendingChequeHeld,
  sumPendingChequeHeld,
} from '../pendingChequeHeld';

describe('pendingChequeHeld helpers', () => {
  it('indexes and sums family member held amounts', () => {
    const map = indexPendingChequeHeld([
      {
        accountId: 1,
        heldAmount: 100,
        chequeCount: 1,
        unspecifiedCount: 0,
      },
      {
        accountId: 2,
        heldAmount: 40,
        chequeCount: 1,
        unspecifiedCount: 1,
      },
    ]);
    expect(sumPendingChequeHeld(map, [1, 2], 1)).toEqual({
      accountId: 1,
      heldAmount: 140,
      chequeCount: 2,
      unspecifiedCount: 1,
    });
    expect(sumPendingChequeHeld(map, [1], 1).heldAmount).toBe(100);
    expect(sumPendingChequeHeld(map, [99], 99)).toEqual(
      emptyPendingChequeHeld(99),
    );
  });
});
