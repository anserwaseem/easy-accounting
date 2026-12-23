import { useEffect, useMemo, useState } from 'react';
import type { Cheque, PendingChequeHeldByAccount } from '@/types';
import {
  emptyPendingChequeHeld,
  indexPendingChequeHeld,
  pendingHeldFromCheques,
  sumPendingChequeHeld,
} from '@/lib/pendingChequeHeld';

const storageKey = (reportId: string) =>
  `easy-accounting:includeCheques:${reportId}`;

export const loadIncludeCheques = (reportId: string): boolean => {
  try {
    return window.localStorage.getItem(storageKey(reportId)) === '1';
  } catch {
    return false;
  }
};

export const saveIncludeCheques = (
  reportId: string,
  enabled: boolean,
): void => {
  try {
    window.localStorage.setItem(storageKey(reportId), enabled ? '1' : '0');
  } catch {
    // ignore quota / private mode
  }
};

/**
 * loads pending cheques when enabled.
 * accountIds should be every account id that might appear (including family members).
 */
export const usePendingChequeHeldOverlay = (
  accountIds: number[],
  enabled: boolean,
): {
  cheques: Cheque[];
  heldByAccountId: Map<number, PendingChequeHeldByAccount>;
  loading: boolean;
  heldFor: (
    ids: number[],
    resultAccountId?: number,
  ) => PendingChequeHeldByAccount;
} => {
  const [cheques, setCheques] = useState<Cheque[]>([]);
  const [loading, setLoading] = useState(false);

  const accountIdsKey = useMemo(
    () =>
      accountIds
        .filter((id) => id > 0)
        .slice()
        .sort((a, b) => a - b)
        .join(','),
    [accountIds],
  );

  useEffect(() => {
    if (!enabled || !accountIdsKey) {
      setCheques([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const ids = accountIdsKey.split(',').map((s) => Number(s));
    window.electron
      .listPendingChequesForAccountIds(ids)
      .then((rows) => {
        if (!cancelled) setCheques(rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setCheques([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, accountIdsKey]);

  const heldByAccountId = useMemo(() => {
    if (!enabled || !accountIdsKey) {
      return new Map<number, PendingChequeHeldByAccount>();
    }
    const ids = accountIdsKey.split(',').map((s) => Number(s));
    return indexPendingChequeHeld(pendingHeldFromCheques(cheques, ids));
  }, [enabled, accountIdsKey, cheques]);

  const heldFor = useMemo(
    () =>
      (ids: number[], resultAccountId = 0) => {
        if (!enabled || ids.length === 0) {
          return emptyPendingChequeHeld(resultAccountId);
        }
        if (ids.length === 1) {
          return heldByAccountId.get(ids[0]) ?? emptyPendingChequeHeld(ids[0]);
        }
        return sumPendingChequeHeld(heldByAccountId, ids, resultAccountId);
      },
    [enabled, heldByAccountId],
  );

  return { cheques, heldByAccountId, loading, heldFor };
};
