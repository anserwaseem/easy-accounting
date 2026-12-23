import { getFixedNumber } from 'renderer/lib/utils';
import { effectivePendingAllocationAmount } from '@/lib/pendingChequeHeld';
import type { Cheque } from '@/types';
import type { BillItem, BillsAgingAccount, UnallocatedCheque } from './types';

const dueSortKey = (cheque: Cheque): string =>
  cheque.expectedClearanceDate?.trim() || '\uffff';

/** oldest due first; null/empty due last; stable by id */
export const sortChequesByDueDate = (cheques: Cheque[]): Cheque[] =>
  cheques.slice().sort((a, b) => {
    const dueCmp = dueSortKey(a).localeCompare(dueSortKey(b));
    if (dueCmp !== 0) return dueCmp;
    return (a.id ?? 0) - (b.id ?? 0);
  });

/**
 * FIFO-apply pending cheques onto cash-open bill balances (by due date).
 * appends cheque receipt steps; leaves totalReceived / totalOutstanding /
 * daysStatus as cash truth. finalBalance becomes post-cheque remainder.
 */
export const applyPendingChequesToAging = (
  account: BillsAgingAccount,
  cheques: Cheque[],
  accountIds: number[],
): { account: BillsAgingAccount; unallocatedCheques: UnallocatedCheque[] } => {
  const ids = accountIds.filter((id) => id > 0);
  const bills: BillItem[] = account.bills.map((bill) => ({
    ...bill,
    receipts: bill.receipts.map((receipt) => ({ ...receipt })),
  }));

  if (ids.length === 0 || cheques.length === 0) {
    return {
      account: { ...account, bills, unallocatedCheques: [] },
      unallocatedCheques: [],
    };
  }

  const remaining = sortChequesByDueDate(cheques).map((cheque) => ({
    cheque,
    left: getFixedNumber(effectivePendingAllocationAmount(cheque, ids), 2),
  }));

  for (const bill of bills) {
    let balance = getFixedNumber(bill.finalBalance, 2);
    if (balance <= 0) continue;

    for (const entry of remaining) {
      if (balance <= 0) break;
      if (entry.left <= 0) continue;

      const applied = Math.min(balance, entry.left);
      balance = getFixedNumber(balance - applied, 2);
      entry.left = getFixedNumber(entry.left - applied, 2);
      bill.receipts.push({
        receivedDate: entry.cheque.expectedClearanceDate?.trim() || '',
        receivedAmount: applied,
        balance,
        kind: 'cheque',
        chequeNumber: entry.cheque.chequeNumber,
      });
    }

    bill.finalBalance = balance;
  }

  const unallocatedCheques: UnallocatedCheque[] = remaining
    .filter((entry) => entry.left > 0)
    .map((entry) => ({
      dueDate: entry.cheque.expectedClearanceDate?.trim() || '',
      amount: entry.left,
      chequeNumber: entry.cheque.chequeNumber,
    }));

  return {
    account: {
      ...account,
      bills,
      unallocatedCheques,
    },
    unallocatedCheques,
  };
};

/** apply overlay to each aging account using its member ids (or itself) */
export const applyPendingChequesToAccounts = (
  accounts: BillsAgingAccount[],
  cheques: Cheque[],
): BillsAgingAccount[] => {
  if (cheques.length === 0) {
    return accounts.map((account) => ({
      ...account,
      unallocatedCheques: [],
    }));
  }

  return accounts.map((account) => {
    const accountIds =
      account.memberAccountIds && account.memberAccountIds.length > 0
        ? account.memberAccountIds
        : [account.accountId];
    const wanted = new Set(accountIds);
    const forAccount = cheques.filter((cheque) =>
      (cheque.allocations ?? []).some((row) => wanted.has(row.accountId)),
    );
    return applyPendingChequesToAging(account, forAccount, accountIds).account;
  });
};
