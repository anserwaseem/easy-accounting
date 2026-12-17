import type { Account, Cheque } from '@/types';
import {
  filterCheques,
  formatAllocationSummary,
  formatChequeNotes,
  listBouncePresentments,
  statusDateForCheque,
} from '../allocationSummary';
import {
  clearDueReminderStoreForTests,
  getUnreadDueChequeIds,
  markDueChequesRead,
} from '../dueReminderStore';

describe('formatAllocationSummary', () => {
  it('shows Name (code) when amount is zero', () => {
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
    ]);
    expect(
      formatAllocationSummary(
        [{ chequeId: 1, accountId: 1, amount: 0 }],
        accounts,
      ),
    ).toBe('Ali-T (101)');
  });

  it('appends amount when set', () => {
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
    ]);
    expect(
      formatAllocationSummary(
        [{ chequeId: 1, accountId: 1, amount: 40000 }],
        accounts,
      ),
    ).toBe('Ali-T (101) 40,000');
  });
});

describe('formatChequeNotes', () => {
  it('for bounced prefers latest presentment notes over record notes', () => {
    expect(
      formatChequeNotes({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'bounced',
        holder: 'business',
        notes: 'from record',
        presentments: [
          {
            chequeId: 1,
            attemptNumber: 1,
            presentmentDate: '2026-01-02',
            outcome: 'bounced',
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
        holder: 'business',
        notes: 'from record',
        presentments: [],
      }),
    ).toBe('from record');
  });
});

describe('listBouncePresentments', () => {
  it('returns only bounced presentments in order', () => {
    const cheque: Cheque = {
      chartId: 1,
      chequeNumber: 'X',
      amount: 1,
      receivedDate: '2026-01-01',
      status: 'bounced',
      holder: 'business',
      presentments: [
        {
          chequeId: 1,
          attemptNumber: 1,
          presentmentDate: '2026-01-10',
          outcome: 'pending',
        },
        {
          chequeId: 1,
          attemptNumber: 2,
          presentmentDate: '2026-01-12',
          outcome: 'bounced',
          notes: 'NSF',
        },
        {
          chequeId: 1,
          attemptNumber: 3,
          presentmentDate: '2026-01-20',
          outcome: 'bounced',
          notes: 'signature',
        },
      ],
    };
    expect(
      listBouncePresentments(cheque).map((p) => p.presentmentDate),
    ).toEqual(['2026-01-12', '2026-01-20']);
  });
});

describe('statusDateForCheque', () => {
  it('uses expected clear for pending, bounce date for bounced, actual for cleared', () => {
    expect(
      statusDateForCheque({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        expectedClearanceDate: '2026-02-01',
        status: 'pending',
        holder: 'business',
      }),
    ).toBe('2026-02-01');

    expect(
      statusDateForCheque({
        chartId: 1,
        chequeNumber: 'X',
        amount: 1,
        receivedDate: '2026-01-01',
        status: 'bounced',
        holder: 'business',
        presentments: [
          {
            chequeId: 1,
            attemptNumber: 1,
            presentmentDate: '2026-01-20',
            outcome: 'bounced',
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
        holder: 'business',
        actualClearanceDate: '2026-01-15',
      }),
    ).toBe('2026-01-15');
  });
});

describe('filterCheques', () => {
  const base: Cheque = {
    chartId: 1,
    chequeNumber: 'X',
    amount: 10,
    receivedDate: '2026-01-01',
    status: 'pending',
    holder: 'business',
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

  it('open excludes cleared only', () => {
    const rows: Cheque[] = [
      { ...base, id: 1, status: 'pending' },
      { ...base, id: 2, status: 'cleared' },
      { ...base, id: 3, status: 'bounced' },
    ];
    expect(filterCheques(rows, 'open').map((c) => c.id)).toEqual([1, 3]);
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
