import { effectivePendingAllocationAmount } from '@/lib/pendingChequeHeld';
import { formatLocalizedDisplayDate } from '@/lib/displayDate';
import type { Cheque, LedgerView } from '@/types';
import { BalanceType } from 'types';
import { sortChequesByDueDate } from '../BillsAging/applyPendingChequesToAging';
import { localizedBalanceType } from './ledgerLabels';

const toSignedDrPositive = (balance: number, balanceType: string): number =>
  balanceType === 'Cr' || balanceType === 'جمع'
    ? -Math.abs(balance)
    : Math.abs(balance);

const fromSigned = (
  signed: number,
  language: 'en' | 'ur',
): { balance: number; balanceType: BalanceType } => ({
  balance: Math.abs(signed),
  balanceType: localizedBalanceType(
    language,
    signed < 0 ? BalanceType.Cr : BalanceType.Dr,
  ) as BalanceType,
});

const chequeNarration = (cheque: Cheque, language: 'en' | 'ur'): string => {
  const due = cheque.expectedClearanceDate?.trim();
  const bank = cheque.bankName?.trim();
  const dueLabel = due
    ? language === 'ur'
      ? `واجب الادا ${formatLocalizedDisplayDate(due, 'ur')}`
      : `due ${formatLocalizedDisplayDate(due, 'en')}`
    : '';
  return [dueLabel, bank].filter(Boolean).join(' · ');
};

/**
 * append pending cheques after cash ledger rows so a shared report shows
 * each cheque as a credit and the running balance after custody.
 * cash rows are left unchanged. cheques received after asOfDate are skipped.
 */
export const appendPendingChequesToLedger = (
  rows: LedgerView[],
  cheques: Cheque[],
  overlayAccountIds: number[],
  opts: {
    accountId: number;
    asOfDate?: string;
    language?: 'en' | 'ur';
  },
): LedgerView[] => {
  const language = opts.language ?? 'en';
  const asOf = opts.asOfDate?.trim() || '';
  const eligible = cheques.filter((cheque) => {
    if (asOf && cheque.receivedDate && cheque.receivedDate > asOf) return false;
    return effectivePendingAllocationAmount(cheque, overlayAccountIds) > 0;
  });
  if (eligible.length === 0) return rows;

  const last = rows[rows.length - 1];
  let signed = last
    ? toSignedDrPositive(last.balance, String(last.balanceType))
    : 0;

  const chequeRows: LedgerView[] = sortChequesByDueDate(eligible).map(
    (cheque, index) => {
      const credit = effectivePendingAllocationAmount(
        cheque,
        overlayAccountIds,
      );
      signed -= credit;
      const { balance, balanceType } = fromSigned(signed, language);
      const number = cheque.chequeNumber?.trim() || String(cheque.id ?? index);
      return {
        id: -((cheque.id ?? index + 1) || index + 1),
        date: cheque.receivedDate,
        accountId: opts.accountId,
        particulars: `Pending cheque #${number}`,
        debit: 0,
        credit,
        balance,
        balanceType,
        chequeDueDate: cheque.expectedClearanceDate ?? null,
        journalSummary: {
          narration: chequeNarration(cheque, language),
        },
      };
    },
  );

  return [...rows, ...chequeRows];
};

/** footer totals after appending cheque credits onto the cash period totals */
export const ledgerTotalsAfterPendingCheques = (
  totals: {
    totalDebit: number;
    totalCredit: number;
    totalDifference: number;
    totalType: string;
  },
  opening: { balance: number; balanceType: string } | null,
  closingAfterChequesSigned: number | null,
  chequeCredit: number,
): {
  totalDebit: number;
  totalCredit: number;
  totalDifference: number;
  totalType: string;
} => {
  if (chequeCredit <= 0 || closingAfterChequesSigned == null) return totals;
  // match useLedgerReport totals: Cr is positive, Dr is negative
  const toSignedCrPositive = (balance: number, balanceType: string): number =>
    balanceType === 'Cr' || balanceType === 'جمع'
      ? Math.abs(balance)
      : -Math.abs(balance);
  const openingSigned = opening
    ? toSignedCrPositive(opening.balance, opening.balanceType)
    : 0;
  const closingSigned =
    closingAfterChequesSigned < 0
      ? Math.abs(closingAfterChequesSigned)
      : -Math.abs(closingAfterChequesSigned);
  const diffSigned = closingSigned - openingSigned;
  let totalType = '';
  if (diffSigned > 0) totalType = BalanceType.Cr;
  if (diffSigned < 0) totalType = BalanceType.Dr;
  return {
    totalDebit: totals.totalDebit,
    totalCredit: totals.totalCredit + chequeCredit,
    totalDifference: Math.abs(diffSigned),
    totalType,
  };
};
