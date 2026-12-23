import type { Cheque } from '@/types';
import {
  applyPendingChequesToAging,
  sortChequesByDueDate,
} from '../applyPendingChequesToAging';
import type { BillsAgingAccount } from '../types';

const baseAccount = (
  overrides: Partial<BillsAgingAccount> = {},
): BillsAgingAccount => ({
  accountId: 1,
  accountName: 'Shop',
  accountCode: 'SHOP',
  bills: [],
  unallocatedReceipts: [],
  totalBillAmount: 0,
  totalReceived: 0,
  totalOutstanding: 0,
  totalUnallocated: 0,
  ...overrides,
});

const bill = (
  billNumber: string,
  billAmount: number,
  finalBalance: number,
  receipts: BillsAgingAccount['bills'][0]['receipts'] = [],
) => ({
  billNumber,
  billPercentage: 0,
  billDate: '2026-01-01',
  billAmount,
  receipts,
  finalBalance,
  daysStatus: {
    isFullyPaid: finalBalance === 0,
    days: 10,
    months: 0,
    remainingDays: 10,
  },
});

const alloc = (accountId: number, amount: number, chequeId = 1) => ({
  chequeId,
  accountId,
  amount,
});

const cheque = (partial: {
  id?: number;
  chequeNumber: string;
  amount: number;
  expectedClearanceDate?: string | null;
  allocations: Array<{ accountId: number; amount: number }>;
}): Cheque => {
  const id = partial.id ?? 1;
  return {
    id,
    chartId: 1,
    chequeNumber: partial.chequeNumber,
    amount: partial.amount,
    receivedDate: '2026-01-01',
    expectedClearanceDate:
      partial.expectedClearanceDate === undefined
        ? '2026-02-01'
        : partial.expectedClearanceDate,
    status: 'pending',
    allocations: partial.allocations.map((row) =>
      alloc(row.accountId, row.amount, id),
    ),
  };
};

describe('sortChequesByDueDate', () => {
  it('puts null due dates last', () => {
    const sorted = sortChequesByDueDate([
      cheque({
        id: 2,
        chequeNumber: 'B',
        amount: 1,
        expectedClearanceDate: null,
        allocations: [{ accountId: 1, amount: 1 }],
      }),
      cheque({
        id: 1,
        chequeNumber: 'A',
        amount: 1,
        expectedClearanceDate: '2026-01-15',
        allocations: [{ accountId: 1, amount: 1 }],
      }),
      cheque({
        id: 3,
        chequeNumber: 'C',
        amount: 1,
        expectedClearanceDate: '',
        allocations: [{ accountId: 1, amount: 1 }],
      }),
    ]);
    expect(sorted.map((c) => c.chequeNumber)).toEqual(['A', 'B', 'C']);
  });
});

describe('applyPendingChequesToAging', () => {
  it('covers a single open bill with one unspecified tag (full amount)', () => {
    const account = baseAccount({
      bills: [
        bill('1', 1000, 400, [
          {
            receivedDate: '2026-01-10',
            receivedAmount: 600,
            balance: 400,
          },
        ]),
      ],
      totalOutstanding: 400,
      totalReceived: 600,
    });
    const { account: next, unallocatedCheques } = applyPendingChequesToAging(
      account,
      [
        cheque({
          chequeNumber: 'D-1',
          amount: 400,
          expectedClearanceDate: '2026-03-01',
          allocations: [{ accountId: 1, amount: 0 }],
        }),
      ],
      [1],
    );

    expect(unallocatedCheques).toEqual([]);
    expect(next.totalOutstanding).toBe(400);
    expect(next.totalReceived).toBe(600);
    expect(next.bills[0].daysStatus.isFullyPaid).toBe(false);
    expect(next.bills[0].finalBalance).toBe(0);
    expect(next.bills[0].receipts).toHaveLength(2);
    expect(next.bills[0].receipts[1]).toMatchObject({
      kind: 'cheque',
      chequeNumber: 'D-1',
      receivedDate: '2026-03-01',
      receivedAmount: 400,
      balance: 0,
    });
  });

  it('applies cheques FIFO across bills by due date', () => {
    const account = baseAccount({
      bills: [bill('1', 100, 100), bill('2', 100, 100)],
      totalOutstanding: 200,
    });
    const { account: next } = applyPendingChequesToAging(
      account,
      [
        cheque({
          id: 2,
          chequeNumber: 'LATE',
          amount: 80,
          expectedClearanceDate: '2026-02-10',
          allocations: [{ accountId: 1, amount: 80 }],
        }),
        cheque({
          id: 1,
          chequeNumber: 'EARLY',
          amount: 50,
          expectedClearanceDate: '2026-02-01',
          allocations: [{ accountId: 1, amount: 50 }],
        }),
      ],
      [1],
    );

    expect(next.bills[0].receipts.map((r) => r.chequeNumber)).toEqual([
      'EARLY',
      'LATE',
    ]);
    expect(next.bills[0].receipts.map((r) => r.receivedAmount)).toEqual([
      50, 50,
    ]);
    expect(next.bills[0].finalBalance).toBe(0);
    expect(next.bills[1].receipts).toEqual([
      expect.objectContaining({
        chequeNumber: 'LATE',
        receivedAmount: 30,
        balance: 70,
      }),
    ]);
    expect(next.bills[1].finalBalance).toBe(70);
  });

  it('shares combined multi-id unspecified cheque across family ids', () => {
    const account = baseAccount({
      accountId: 10,
      memberAccountIds: [10, 11],
      bills: [bill('1', 90, 90)],
      totalOutstanding: 90,
    });
    const { account: next } = applyPendingChequesToAging(
      account,
      [
        cheque({
          chequeNumber: 'SPLIT',
          amount: 90,
          allocations: [
            { accountId: 10, amount: 0 },
            { accountId: 11, amount: 0 },
          ],
        }),
      ],
      [10, 11],
    );
    // both tags in overlay → full 90 imputed
    expect(next.bills[0].finalBalance).toBe(0);
    expect(next.bills[0].receipts[0].receivedAmount).toBe(90);
  });

  it('records leftover cheque amount as unallocated', () => {
    const account = baseAccount({
      bills: [bill('1', 50, 50)],
      totalOutstanding: 50,
    });
    const { unallocatedCheques } = applyPendingChequesToAging(
      account,
      [
        cheque({
          chequeNumber: 'BIG',
          amount: 120,
          expectedClearanceDate: '2026-04-01',
          allocations: [{ accountId: 1, amount: 120 }],
        }),
      ],
      [1],
    );
    expect(unallocatedCheques).toEqual([
      { dueDate: '2026-04-01', amount: 70, chequeNumber: 'BIG' },
    ]);
  });
});
