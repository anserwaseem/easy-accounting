import type {
  Account,
  Cheque,
  ChequeAllocation,
  ChequePresentment,
} from '@/types';
import { formatDisplayDate } from '@/lib/displayDate';

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

/** every bank return for this cheque, oldest first */
export const listBouncePresentments = (cheque: Cheque): ChequePresentment[] =>
  (cheque.presentments ?? []).filter((p) => p.outcome === 'bounced');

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

/** ignore system presentment tags like "clearance" / "received" */
const isUserFacingNote = (note: string): boolean => {
  const n = note.trim().toLowerCase();
  if (!n) return false;
  return n !== 'clearance' && n !== 'received';
};

/** bounce notes win when bounced; else user notes only (not system tags) */
export const formatChequeNotes = (cheque: Cheque): string => {
  const own = asText(cheque.notes).trim();
  const presentments = cheque.presentments ?? [];
  let latestPresentmentNote = '';
  for (let i = presentments.length - 1; i >= 0; i -= 1) {
    const note = asText(presentments[i]?.notes).trim();
    if (isUserFacingNote(note)) {
      latestPresentmentNote = note;
      break;
    }
  }
  if (cheque.status === 'bounced') {
    return latestPresentmentNote || own;
  }
  return own;
};

/** date shown under the status pill */
export const statusDateForCheque = (cheque: Cheque): string => {
  if (cheque.status === 'cleared') {
    return cheque.actualClearanceDate ?? '';
  }
  if (cheque.status === 'bounced' || cheque.status === 'presented') {
    const presentments = cheque.presentments ?? [];
    for (let i = presentments.length - 1; i >= 0; i -= 1) {
      const d = presentments[i]?.presentmentDate;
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

export const filterCheques = (
  cheques: Cheque[],
  mode: ChequeFilterMode,
  asOf = toLocalDay(),
): Cheque[] => {
  if (mode === 'all') return cheques;
  if (mode === 'open') return cheques.filter((c) => c.status !== 'cleared');
  return cheques.filter(
    (c) =>
      c.status !== 'cleared' &&
      !!c.expectedClearanceDate &&
      c.expectedClearanceDate <= asOf,
  );
};
