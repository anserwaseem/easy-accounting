import type {
  Account,
  Cheque,
  ChequeAllocation,
  ChequeBounce,
  ChequeStatus,
} from '@/types';
import { formatDisplayDate } from '@/lib/displayDate';

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

/** every bank return for this cheque, oldest first */
export const listChequeBounces = (cheque: Cheque): ChequeBounce[] =>
  cheque.bounces ?? [];

/** table/export label: Name (code) — matches Sales by Customer etc. */
export const formatAccountLabel = (
  account: Account | undefined,
  id: number,
): string => {
  if (!account) return `#${id}`;
  const code = asText(account.code).trim();
  const name = asText(account.name).trim() || `#${id}`;
  return code ? `${name} (${code})` : name;
};

export interface AllocationDisplayLine {
  accountId: number;
  name: string;
  code: string;
  amount: number;
}

/** one row per allocation for readable table cells */
export const allocationDisplayLines = (
  allocations: ChequeAllocation[] | undefined,
  accountsById: Map<number, Account>,
): AllocationDisplayLine[] => {
  if (!allocations?.length) return [];
  return allocations.map((a) => {
    const account = accountsById.get(a.accountId);
    const name =
      asText(account?.name).trim() ||
      (account ? `#${a.accountId}` : `#${a.accountId}`);
    return {
      accountId: a.accountId,
      name,
      code: asText(account?.code).trim(),
      amount: a.amount || 0,
    };
  });
};

export const formatAllocationSummary = (
  allocations: ChequeAllocation[] | undefined,
  accountsById: Map<number, Account>,
): string => {
  const lines = allocationDisplayLines(allocations, accountsById);
  if (!lines.length) return '';
  return lines
    .map((line) => {
      const label = line.code ? `${line.name} (${line.code})` : line.name;
      if (!line.amount) return label;
      return `${label} ${line.amount.toLocaleString()}`;
    })
    .join(' · ');
};

/** bounce notes win when bounced; else cheque notes */
export const formatChequeNotes = (cheque: Cheque): string => {
  const own = asText(cheque.notes).trim();
  if (cheque.status !== 'bounced') return own;

  const bounces = cheque.bounces ?? [];
  for (let i = bounces.length - 1; i >= 0; i -= 1) {
    const note = asText(bounces[i]?.notes).trim();
    if (note) return note;
  }
  return own;
};

/** date shown under the status pill */
export const statusDateForCheque = (cheque: Cheque): string => {
  if (cheque.status === 'discarded') {
    return cheque.discardedOn ?? '';
  }
  if (cheque.status === 'cleared') {
    return cheque.actualClearanceDate ?? '';
  }
  if (cheque.status === 'bounced') {
    const bounces = cheque.bounces ?? [];
    for (let i = bounces.length - 1; i >= 0; i -= 1) {
      const d = bounces[i]?.bouncedOn;
      if (d) return d;
    }
    return '';
  }
  return cheque.expectedClearanceDate ?? '';
};

export const formatStatusDate = (cheque: Cheque): string => {
  const raw = statusDateForCheque(cheque);
  return raw ? formatDisplayDate(raw) : '';
};

export const toLocalDay = (d = new Date()): string =>
  d.toLocaleDateString('en-CA');

export type ChequeFilterMode = 'due' | 'open' | 'all';

export type ChequeStatusFilter = 'all' | ChequeStatus;

export interface ChequeListFilters {
  status?: ChequeStatusFilter;
  /** empty / omitted = all accounts */
  accountIds?: number[];
}

export const filterCheques = (
  cheques: Cheque[],
  mode: ChequeFilterMode,
  asOf = toLocalDay(),
  filters?: ChequeListFilters,
): Cheque[] => {
  let out =
    mode === 'all'
      ? cheques
      : mode === 'open'
      ? cheques.filter(
          (c) => c.status !== 'cleared' && c.status !== 'discarded',
        )
      : cheques.filter(
          (c) =>
            (c.status === 'pending' || c.status === 'bounced') &&
            !!c.expectedClearanceDate &&
            c.expectedClearanceDate <= asOf,
        );

  const status = filters?.status ?? 'all';
  if (status !== 'all') {
    out = out.filter((c) => c.status === status);
  }

  const accountIds = filters?.accountIds ?? [];
  if (accountIds.length > 0) {
    const wanted = new Set(accountIds);
    out = out.filter((c) =>
      (c.allocations ?? []).some((a) => wanted.has(a.accountId)),
    );
  }

  return out;
};
