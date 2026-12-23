/** account ids whose pending cheques belong on this ledger view */
export const ledgerChequeOverlayAccountIds = (
  familyMode: boolean,
  selectedAccount: number | null,
  familyAccountIds: number[],
): number[] => {
  if (selectedAccount == null || selectedAccount <= 0) return [];
  if (!familyMode) return [selectedAccount];
  const family = familyAccountIds.filter((id) => id > 0);
  return family.length > 0 ? family : [selectedAccount];
};
