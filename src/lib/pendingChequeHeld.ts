import type { Cheque, PendingChequeHeldByAccount } from '../types';

export const emptyPendingChequeHeld = (
  accountId = 0,
): PendingChequeHeldByAccount => ({
  accountId,
  heldAmount: 0,
  unspecifiedCount: 0,
});

/**
 * effective held for overlayAccountIds on one cheque:
 * explicit amount>0 wins; if the cheque has no positive splits, share the
 * full cheque amount equally across all tags (1 tag → full).
 */
export const effectivePendingAllocationAmount = (
  cheque: {
    amount: number;
    allocations?: Array<{ accountId: number; amount: number }> | null;
  },
  overlayAccountIds: number[],
): number => {
  const allocs = cheque.allocations ?? [];
  if (allocs.length === 0 || overlayAccountIds.length === 0) return 0;

  const wanted = new Set(overlayAccountIds);
  const positiveSum = allocs.reduce(
    (sum, row) => sum + (row.amount > 0 ? row.amount : 0),
    0,
  );
  const relevant = allocs.filter((row) => wanted.has(row.accountId));
  if (relevant.length === 0) return 0;

  if (positiveSum > 0) {
    return relevant.reduce(
      (sum, row) => sum + (row.amount > 0 ? row.amount : 0),
      0,
    );
  }

  const share = Number(cheque.amount) / allocs.length;
  return share * relevant.length;
};

/** held and TBD counts for each requested account, from the pending cheque list */
export const pendingHeldFromCheques = (
  cheques: Cheque[],
  accountIds: number[],
): PendingChequeHeldByAccount[] => {
  const wanted = new Set(accountIds.filter((id) => id > 0));
  const held = new Map<number, PendingChequeHeldByAccount>();
  const unspecified = new Map<number, Set<number>>();

  const rowFor = (accountId: number): PendingChequeHeldByAccount => {
    const existing = held.get(accountId);
    if (existing) return existing;
    const created = emptyPendingChequeHeld(accountId);
    held.set(accountId, created);
    return created;
  };

  cheques.forEach((cheque) => {
    const allocs = cheque.allocations ?? [];
    const positiveSum = allocs.reduce(
      (sum, row) => sum + (row.amount > 0 ? row.amount : 0),
      0,
    );
    allocs.forEach((alloc) => {
      if (!wanted.has(alloc.accountId)) return;
      const row = rowFor(alloc.accountId);
      row.heldAmount += effectivePendingAllocationAmount(cheque, [
        alloc.accountId,
      ]);
      // zero tag beside a positive split stays TBD; a fully unspecified
      // cheque is imputed above, not counted here
      if (positiveSum > 0 && alloc.amount <= 0 && cheque.id != null) {
        const ids = unspecified.get(alloc.accountId) ?? new Set<number>();
        ids.add(cheque.id);
        unspecified.set(alloc.accountId, ids);
      }
    });
  });

  return [...held.values()].map((row) => ({
    ...row,
    unspecifiedCount: unspecified.get(row.accountId)?.size ?? 0,
  }));
};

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
 * unspecifiedCount is summed per account — the same cheque tagged on two
 * family members contributes to both counts.
 */
export const sumPendingChequeHeld = (
  heldByAccountId: Map<number, PendingChequeHeldByAccount>,
  accountIds: number[],
  resultAccountId = 0,
): PendingChequeHeldByAccount => {
  let heldAmount = 0;
  let unspecifiedCount = 0;
  accountIds.forEach((id) => {
    const row = heldByAccountId.get(id);
    if (!row) return;
    heldAmount += row.heldAmount || 0;
    unspecifiedCount += row.unspecifiedCount || 0;
  });
  return {
    accountId: resultAccountId,
    heldAmount,
    unspecifiedCount,
  };
};
