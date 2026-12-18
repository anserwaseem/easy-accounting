import type { PendingChequeHeldByAccount } from '../types';

export const emptyPendingChequeHeld = (
  accountId = 0,
): PendingChequeHeldByAccount => ({
  accountId,
  heldAmount: 0,
  chequeCount: 0,
  unspecifiedCount: 0,
});

/** index held rows by accountId */
export const indexPendingChequeHeld = (
  rows: PendingChequeHeldByAccount[],
): Map<number, PendingChequeHeldByAccount> => {
  const map = new Map<number, PendingChequeHeldByAccount>();
  rows.forEach((row) => {
    map.set(row.accountId, row);
  });
  return map;
};

/**
 * sum pending held across account ids (combined family / multi-select).
 * chequeCount / unspecifiedCount are summed per-account — the same cheque
 * tagged on two family members contributes to both counts.
 */
export const sumPendingChequeHeld = (
  heldByAccountId: Map<number, PendingChequeHeldByAccount>,
  accountIds: number[],
  resultAccountId = 0,
): PendingChequeHeldByAccount => {
  let heldAmount = 0;
  let chequeCount = 0;
  let unspecifiedCount = 0;
  accountIds.forEach((id) => {
    const row = heldByAccountId.get(id);
    if (!row) return;
    heldAmount += row.heldAmount || 0;
    chequeCount += row.chequeCount || 0;
    unspecifiedCount += row.unspecifiedCount || 0;
  });
  return {
    accountId: resultAccountId,
    heldAmount,
    chequeCount,
    unspecifiedCount,
  };
};
