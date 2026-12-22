import { BalanceType } from 'types';
import type { Cheque, LedgerView } from '@/types';
import {
  appendPendingChequesToLedger,
  ledgerTotalsAfterPendingCheques,
} from '../appendPendingChequesToLedger';

const cashRow = (overrides: Partial<LedgerView> = {}): LedgerView => ({
  id: 1,
  date: '2026-12-01',
  accountId: 2705,
  particulars: 'Sale',
  debit: 1000,
  credit: 0,
  balance: 1000,
  balanceType: BalanceType.Dr,
  ...overrides,
});

const cheque = (partial: {
  id: number;
  chequeNumber: string;
  amount: number;
  receivedDate?: string;
  expectedClearanceDate?: string | null;
  accountId?: number;
}): Cheque => ({
  id: partial.id,
  chartId: 1,
  chequeNumber: partial.chequeNumber,
  amount: partial.amount,
  receivedDate: partial.receivedDate ?? '2026-12-17',
  expectedClearanceDate:
    partial.expectedClearanceDate === undefined
      ? '2026-12-24'
      : partial.expectedClearanceDate,
  status: 'pending',
  allocations: [
    {
      chequeId: partial.id,
      accountId: partial.accountId ?? 2705,
      amount: 0,
    },
  ],
});

describe('appendPendingChequesToLedger', () => {
  it('appends due-date ordered cheque credits and running balances', () => {
    const next = appendPendingChequesToLedger(
      [cashRow({ balance: 3500, debit: 3500 })],
      [
        cheque({
          id: 2,
          chequeNumber: 'LATE',
          amount: 500,
          expectedClearanceDate: '2026-02-10',
        }),
        cheque({
          id: 1,
          chequeNumber: 'EARLY',
          amount: 1000,
          expectedClearanceDate: '2026-01-15',
        }),
      ],
      [2705],
      { accountId: 2705, asOfDate: '2026-12-22' },
    );

    expect(next).toHaveLength(3);
    expect(next[1]).toMatchObject({
      particulars: 'Pending cheque #EARLY',
      credit: 1000,
      balance: 2500,
      balanceType: BalanceType.Dr,
      date: '2026-12-17',
      journalSummary: { narration: 'due 15 Jan, 2026' },
      chequeDueDate: '2026-01-15',
    });
    expect(next[2]).toMatchObject({
      particulars: 'Pending cheque #LATE',
      credit: 500,
      balance: 2000,
      balanceType: BalanceType.Dr,
    });
  });

  it('includes family -T cheques when overlay ids cover the family', () => {
    const next = appendPendingChequesToLedger(
      [cashRow({ accountId: 2704, balance: 2000 })],
      [
        cheque({
          id: 1,
          chequeNumber: 'Y1',
          amount: 800,
          accountId: 2705,
        }),
      ],
      [2704, 2705],
      { accountId: 2704 },
    );
    expect(next).toHaveLength(2);
    expect(next[1].credit).toBe(800);
    expect(next[1].balance).toBe(1200);
  });

  it('skips cheques received after the report as-of date', () => {
    const next = appendPendingChequesToLedger(
      [cashRow()],
      [
        cheque({
          id: 1,
          chequeNumber: 'FUTURE',
          amount: 100,
          receivedDate: '2026-12-30',
        }),
      ],
      [2705],
      { accountId: 2705, asOfDate: '2026-12-22' },
    );
    expect(next).toHaveLength(1);
  });

  it('keeps the cheque label in English and formats the Urdu due date like the date column', () => {
    const next = appendPendingChequesToLedger(
      [cashRow()],
      [
        cheque({
          id: 1,
          chequeNumber: 'D-82620776',
          amount: 100,
          expectedClearanceDate: '2026-12-18',
        }),
      ],
      [2705],
      { accountId: 2705, language: 'ur' },
    );
    expect(next[1]).toMatchObject({
      particulars: 'Pending cheque #D-82620776',
      chequeDueDate: '2026-12-18',
      journalSummary: { narration: 'واجب الادا 18 دسمبر 2026' },
    });
  });
});

describe('ledgerTotalsAfterPendingCheques', () => {
  it('adds cheque credits and restates the period difference from net closing', () => {
    const next = ledgerTotalsAfterPendingCheques(
      {
        totalDebit: 3500,
        totalCredit: 0,
        totalDifference: 3500,
        totalType: 'Dr',
      },
      { balance: 0, balanceType: 'Dr' },
      2000,
      1500,
    );
    expect(next.totalCredit).toBe(1500);
    expect(next.totalDifference).toBe(2000);
    expect(next.totalType).toBe('Dr');
  });
});
