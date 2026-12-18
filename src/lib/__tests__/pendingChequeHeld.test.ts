import {
  effectivePendingAllocationAmount,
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

  it('imputes full cheque amount for a single unspecified tag', () => {
    expect(
      effectivePendingAllocationAmount(
        {
          amount: 1000,
          allocations: [{ accountId: 5, amount: 0 }],
        },
        [5],
      ),
    ).toBe(1000);
  });

  it('shares unspecified cheque amount across tags', () => {
    expect(
      effectivePendingAllocationAmount(
        {
          amount: 90,
          allocations: [
            { accountId: 1, amount: 0 },
            { accountId: 2, amount: 0 },
          ],
        },
        [1],
      ),
    ).toBe(45);
    expect(
      effectivePendingAllocationAmount(
        {
          amount: 90,
          allocations: [
            { accountId: 1, amount: 0 },
            { accountId: 2, amount: 0 },
          ],
        },
        [1, 2],
      ),
    ).toBe(90);
  });

  it('ignores zero tags when a positive split exists', () => {
    expect(
      effectivePendingAllocationAmount(
        {
          amount: 100,
          allocations: [
            { accountId: 1, amount: 70 },
            { accountId: 2, amount: 0 },
          ],
        },
        [1, 2],
      ),
    ).toBe(70);
  });
});
