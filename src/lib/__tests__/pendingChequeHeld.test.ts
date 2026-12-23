import type { Cheque } from '../../types';
import {
  effectivePendingAllocationAmount,
  emptyPendingChequeHeld,
  indexPendingChequeHeld,
  pendingHeldFromCheques,
  sumPendingChequeHeld,
} from '../pendingChequeHeld';

const cheque = (
  partial: Pick<Cheque, 'id' | 'amount' | 'allocations'>,
): Cheque => ({
  id: partial.id,
  chartId: 1,
  chequeNumber: String(partial.id),
  amount: partial.amount,
  receivedDate: '2026-01-01',
  status: 'pending',
  allocations: partial.allocations,
});

describe('pendingChequeHeld helpers', () => {
  it('indexes and sums family member held amounts', () => {
    const map = indexPendingChequeHeld([
      {
        accountId: 1,
        heldAmount: 100,
        unspecifiedCount: 0,
      },
      {
        accountId: 2,
        heldAmount: 40,
        unspecifiedCount: 1,
      },
    ]);
    expect(sumPendingChequeHeld(map, [1, 2], 1)).toEqual({
      accountId: 1,
      heldAmount: 140,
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

  it('derives held and TBD from the pending cheque list', () => {
    const rows = pendingHeldFromCheques(
      [
        cheque({
          id: 1,
          amount: 100,
          allocations: [
            { chequeId: 1, accountId: 1, amount: 60 },
            { chequeId: 1, accountId: 2, amount: 0 },
          ],
        }),
        cheque({
          id: 2,
          amount: 80,
          allocations: [{ chequeId: 2, accountId: 1, amount: 0 }],
        }),
      ],
      [1, 2, 99],
    );
    const byId = new Map(rows.map((row) => [row.accountId, row]));
    expect(byId.get(1)).toEqual({
      accountId: 1,
      heldAmount: 140,
      unspecifiedCount: 0,
    });
    expect(byId.get(2)).toEqual({
      accountId: 2,
      heldAmount: 0,
      unspecifiedCount: 1,
    });
    expect(byId.has(99)).toBe(false);
  });
});
