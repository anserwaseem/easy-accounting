import type { Account, Cheque, ChequeAllocation } from '@/types';

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

export const formatAccountLabel = (
  account: Account | undefined,
  id: number,
): string => {
  if (!account) return `#${id}`;
  const code = asText(account.code).trim();
  const name = asText(account.name).trim() || `#${id}`;
  return code ? `${code} · ${name}` : name;
};

export const formatAllocationSummary = (
  allocations: ChequeAllocation[] | undefined,
  accountsById: Map<number, Account>,
): string => {
  if (!allocations?.length) return '';
  return allocations
    .map((a) => {
      const label = formatAccountLabel(
        accountsById.get(a.accountId),
        a.accountId,
      );
      if (!a.amount) return label;
      return `${label} ${a.amount.toLocaleString()}`;
    })
    .join(' · ');
};

/** bounce/presentment notes win when status is bounced/presented; else cheque notes */
export const formatChequeNotes = (cheque: Cheque): string => {
  const own = asText(cheque.notes).trim();
  const presentments = cheque.presentments ?? [];
  let latestPresentmentNote = '';
  for (let i = presentments.length - 1; i >= 0; i -= 1) {
    const note = asText(presentments[i]?.notes).trim();
    if (note) {
      latestPresentmentNote = note;
      break;
    }
  }
  if (cheque.status === 'bounced' || cheque.status === 'presented') {
    return latestPresentmentNote || own;
  }
  return own || latestPresentmentNote;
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
