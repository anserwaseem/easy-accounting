import { sortBy, uniq } from 'lodash';

type ChequeBankFields = {
  bankName?: string | null;
  branchName?: string | null;
};

const normalized = (value: string | null | undefined): string =>
  (value ?? '').trim().toLowerCase();

/**
 * distinct bank or branch values already stored on cheques.
 * branch suggestions narrow to the typed bank when that bank is already in use.
 */
export const distinctChequeSuggestions = (
  cheques: ChequeBankFields[],
  field: 'bankName' | 'branchName',
  bankName = '',
): string[] => {
  const bank = normalized(bankName);
  const bankIsKnown =
    field === 'branchName' &&
    bank !== '' &&
    cheques.some((cheque) => normalized(cheque.bankName) === bank);

  const values = cheques.flatMap((cheque) => {
    if (bankIsKnown && normalized(cheque.bankName) !== bank) return [];
    const value = (cheque[field] ?? '').trim();
    return value ? [value] : [];
  });

  return sortBy(uniq(values), (value) => value.toLowerCase());
};
