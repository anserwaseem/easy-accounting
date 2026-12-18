import { useEffect, useMemo, useState } from 'react';
import type { PendingChequeHeldByAccount } from '@/types';
import {
  emptyPendingChequeHeld,
  indexPendingChequeHeld,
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
 * loads pending cheque held amounts when enabled.
 * accountIds should be every account id that might appear (including family members).
 */
export const usePendingChequeHeldOverlay = (
  accountIds: number[],
  enabled: boolean,
): {
  heldByAccountId: Map<number, PendingChequeHeldByAccount>;
  loading: boolean;
  heldFor: (
    ids: number[],
    resultAccountId?: number,
  ) => PendingChequeHeldByAccount;
} => {
  const [heldByAccountId, setHeldByAccountId] = useState<
    Map<number, PendingChequeHeldByAccount>
  >(() => new Map());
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
      setHeldByAccountId(new Map());
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const ids = accountIdsKey.split(',').map((s) => Number(s));
    window.electron
      .getPendingChequeHeldByAccountIds(ids)
      .then((rows) => {
        if (cancelled) return;
        setHeldByAccountId(indexPendingChequeHeld(rows ?? []));
      })
      .catch(() => {
        if (!cancelled) setHeldByAccountId(new Map());
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, accountIdsKey]);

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

  return { heldByAccountId, loading, heldFor };
};
