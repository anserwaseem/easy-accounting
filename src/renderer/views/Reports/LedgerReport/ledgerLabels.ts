export type LedgerReportLanguage = 'en' | 'ur';

export const ledgerReportLabels = (
  language: LedgerReportLanguage = 'en',
): {
  date: string;
  particulars: string;
  tierBreakdown: string;
  narration: string;
  debit: string;
  credit: string;
  balance: string;
  balanceType: string;
  includeCheques: string;
  chequesHeld: string;
  netAfterCheques: string;
  pendingCheques: string;
} => {
  if (language === 'ur') {
    return {
      date: 'تاریخ',
      particulars: 'تفصیل',
      tierBreakdown: 'تْقسیم',
      narration: 'تشریح',
      debit: 'نام',
      credit: 'جمع',
      balance: 'بقایا',
      balanceType: 'قسم',
      includeCheques: 'چیک شامل کریں',
      chequesHeld: 'Cheques held',
      netAfterCheques: 'Net after cheques',
      pendingCheques: 'Pending cheques',
    };
  }
  return {
    date: 'Date',
    particulars: 'Particulars',
    tierBreakdown: 'Tier breakdown',
    narration: 'Narration',
    debit: 'Debit',
    credit: 'Credit',
    balance: 'Balance',
    balanceType: 'Type',
    includeCheques: 'Include cheques',
    chequesHeld: 'Cheques held',
    netAfterCheques: 'Net after cheques',
    pendingCheques: 'Pending cheques',
  };
};

export type LedgerBalanceTypeLabel = 'Dr' | 'Cr' | string;

export const localizedBalanceType = (
  language: LedgerReportLanguage,
  value: LedgerBalanceTypeLabel,
): LedgerBalanceTypeLabel => {
  if (language !== 'ur') return value;
  if (value === 'Dr') return 'نام';
  if (value === 'Cr') return 'جمع';
  return value;
};
