import type { Account, Cheque } from '@/types';
import {
  allocationDisplayLines,
  filterCheques,
  formatAllocationSummary,
  formatChequeNotes,
  listChequeBounces,
  statusDateForCheque,
} from '../allocationSummary';
import {
  clearDueReminderStoreForTests,
  getUnreadDueChequeIds,
  markDueChequesRead,
} from '../dueReminderStore';

describe('allocationDisplayLines / formatAllocationSummary', () => {
  const accounts = new Map<number, Account>([
    [
      1,
      {
        id: 1,
        name: 'Ali-T',
        code: 101,
        chartId: 9,
        type: 'Asset',
      } as Account,
    ],
    [
      2,
      {
        id: 2,
        name: 'Ali',
        code: '100',
        chartId: 9,
        type: 'Asset',
      } as Account,
    ],
  ]);

  it('splits name and code for stacked cells', () => {
    expect(
      allocationDisplayLines(
        [
          { chequeId: 1, accountId: 1, amount: 40000 },
          { chequeId: 1, accountId: 2, amount: 0 },
        ],
        accounts,
      ),
    ).toEqual([
      { accountId: 1, name: 'Ali-T', code: '101', amount: 40000 },
      { accountId: 2, name: 'Ali', code: '100', amount: 0 },
    ]);
  });

  it('keeps flat export string Name (code)', () => {
    expect(
      formatAllocationSummary(
        [{ chequeId: 1, accountId: 1, amount: 40000 }],
        accounts,
      ),
    ).toBe('Ali-T (101) 40,000');
  });
});

describe('formatChequeNotes', () => {
  it('for bounced prefers latest bounce notes over record notes', () => {
    expect(
      formatChequeNotes({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'bounced',
        notes: 'from record',
        bounces: [
          {
            chequeId: 1,
            bouncedOn: '2026-01-02',
            notes: 'bounce reason',
          },
        ],
      }),
    ).toBe('bounce reason');
  });

  it('for pending prefers cheque notes', () => {
    expect(
      formatChequeNotes({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'pending',
        notes: 'from record',
        bounces: [],
      }),
    ).toBe('from record');
  });

  it('for cleared uses cheque notes only', () => {
    expect(
      formatChequeNotes({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'cleared',
        notes: null,
        bounces: [
          {
            chequeId: 1,
            bouncedOn: '2026-01-10',
            notes: 'earlier bounce',
          },
        ],
      }),
    ).toBe('');
  });
});

describe('listChequeBounces', () => {
  it('returns bounce rows in stored order', () => {
    const cheque: Cheque = {
      chartId: 1,
      chequeNumber: 'X',
      amount: 1,
      receivedDate: '2026-01-01',
      status: 'bounced',
      bounces: [
        {
          chequeId: 1,
          bouncedOn: '2026-01-12',
          notes: 'NSF',
        },
        {
          chequeId: 1,
          bouncedOn: '2026-01-20',
          notes: 'signature',
        },
      ],
    };
    expect(listChequeBounces(cheque).map((b) => b.bouncedOn)).toEqual([
      '2026-01-12',
      '2026-01-20',
    ]);
  });
});

describe('statusDateForCheque', () => {
  it('uses expected clear for pending, bounce date for bounced, actual for cleared, discard day for discarded', () => {
    expect(
      statusDateForCheque({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        expectedClearanceDate: '2026-02-01',
        status: 'pending',
      }),
    ).toBe('2026-02-01');

    expect(
      statusDateForCheque({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'bounced',
        bounces: [
          {
            chequeId: 1,
            bouncedOn: '2026-01-20',
          },
        ],
      }),
    ).toBe('2026-01-20');

    expect(
      statusDateForCheque({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'cleared',
        actualClearanceDate: '2026-01-15',
      }),
    ).toBe('2026-01-15');

    expect(
      statusDateForCheque({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        expectedClearanceDate: '2026-02-01',
        status: 'discarded',
        discardedOn: '2026-01-18',
      }),
    ).toBe('2026-01-18');
  });
});

describe('filterCheques', () => {
  const base: Cheque = {
    chartId: 1,
    chequeNumber: 'X',
    amount: 10,
    receivedDate: '2026-01-01',
    status: 'pending',
  };

  it('due includes overdue expected dates and excludes cleared', () => {
    const rows: Cheque[] = [
      {
        ...base,
        id: 1,
        expectedClearanceDate: '2026-01-10',
        status: 'pending',
      },
      {
        ...base,
        id: 2,
        expectedClearanceDate: '2026-02-01',
        status: 'pending',
      },
      {
        ...base,
        id: 3,
        expectedClearanceDate: '2026-01-01',
        status: 'cleared',
      },
    ];
    expect(filterCheques(rows, 'due', '2026-01-15').map((c) => c.id)).toEqual([
      1,
    ]);
  });

  it('open excludes cleared and discarded', () => {
    const rows: Cheque[] = [
      { ...base, id: 1, status: 'pending' },
      { ...base, id: 2, status: 'cleared' },
      { ...base, id: 3, status: 'bounced' },
      { ...base, id: 4, status: 'discarded' },
    ];
    expect(filterCheques(rows, 'open').map((c) => c.id)).toEqual([1, 3]);
  });

  it('due excludes discarded cheques', () => {
    const rows: Cheque[] = [
      {
        ...base,
        id: 1,
        expectedClearanceDate: '2026-01-10',
        status: 'pending',
      },
      {
        ...base,
        id: 2,
        expectedClearanceDate: '2026-01-10',
        status: 'discarded',
      },
    ];
    expect(filterCheques(rows, 'due', '2026-01-15').map((c) => c.id)).toEqual([
      1,
    ]);
  });

  it('filters by status', () => {
    const rows: Cheque[] = [
      { ...base, id: 1, status: 'pending' },
      { ...base, id: 2, status: 'cleared' },
      { ...base, id: 3, status: 'bounced' },
    ];
    expect(
      filterCheques(rows, 'all', '2026-01-15', { status: 'bounced' }).map(
        (c) => c.id,
      ),
    ).toEqual([3]);
  });

  it('filters by allocated account ids', () => {
    const rows: Cheque[] = [
      {
        ...base,
        id: 1,
        allocations: [{ chequeId: 1, accountId: 10, amount: 10 }],
      },
      {
        ...base,
        id: 2,
        allocations: [{ chequeId: 2, accountId: 20, amount: 10 }],
      },
      { ...base, id: 3, allocations: [] },
    ];
    expect(
      filterCheques(rows, 'all', '2026-01-15', { accountIds: [20] }).map(
        (c) => c.id,
      ),
    ).toEqual([2]);
  });
});

describe('dueReminderStore', () => {
  beforeEach(() => {
    clearDueReminderStoreForTests();
  });

  it('keeps unread until mark as read', () => {
    expect(getUnreadDueChequeIds([1, 2, 3])).toEqual([1, 2, 3]);
    markDueChequesRead([1, 2]);
    expect(getUnreadDueChequeIds([1, 2, 3])).toEqual([3]);
    expect(getUnreadDueChequeIds([1, 2, 4])).toEqual([4]);
  });
});
