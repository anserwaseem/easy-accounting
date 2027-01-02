export interface BillReceipt {
  receivedDate: string;
  receivedAmount: number;
  balance: number;
  /** cash ledger receipt vs pending-cheque overlay step */
  kind?: 'cash' | 'cheque';
  chequeNumber?: string;
}

export interface BillItem {
  billNumber: string;
  billPercentage: number | string;
  /** posted invoice, when this bill came from one */
  invoiceId?: number;
  billDate: string;
  /** spoken payment promise copied from the sale invoice */
  paymentPromiseCount?: number | null;
  paymentPromiseUnit?: 'day' | 'week' | 'month' | null;
  /** tier-level amounts when split invoices are collapsed in Combined mode */
  tierBreakdown?: string;
  /** source discounts used by the discount filter for collapsed invoices */
  tierDiscounts?: number[];
  billAmount: number;
  receipts: BillReceipt[];
  finalBalance: number;
  daysStatus: {
    isFullyPaid: boolean;
    /** total elapsed days, kept for reference/sorting */
    days: number;
    /** calendar-accurate whole months elapsed */
    months: number;
    /** calendar-accurate remaining days after `months` whole months */
    remainingDays: number;
  };
}

export interface UnallocatedReceipt {
  receivedDate: string;
  receivedAmount: number;
}

/** pending cheque amount left after FIFO onto open bills */
export interface UnallocatedCheque {
  dueDate: string;
  amount: number;
  chequeNumber: string;
}

export interface BillsAgingAccount {
  accountId: number;
  accountName: string;
  /** optional Urdu print name; empty falls back to accountName */
  accountNameUrdu?: string | null;
  city?: string | null;
  /** optional Urdu print city; empty falls back to city */
  cityUrdu?: string | null;
  accountCode?: number | string;
  phone1?: string;
  phone2?: string;
  /** agent head the account lives under; shown in the all-parties scope */
  headName?: string;
  /** optional Urdu head name; empty falls back to headName */
  headNameUrdu?: string | null;
  /** source accounts represented by a Combined family section */
  memberAccountIds?: number[];
  /** typed account labels shown under a Combined family heading */
  memberTierLabels?: string[];
  bills: BillItem[];
  unallocatedReceipts: UnallocatedReceipt[];
  /** set when Include cheques FIFO leaves leftover custody */
  unallocatedCheques?: UnallocatedCheque[];
  totalBillAmount: number;
  totalReceived: number;
  totalOutstanding: number;
  totalUnallocated: number;
}

export interface BillsAging {
  headName: string;
  asOfDate: string;
  accounts: BillsAgingAccount[];
}

/** flat row structure for the Excel-like/print table */
export interface BillsAgingRow {
  accountId?: number;
  accountCode?: number | string;
  accountName?: string;
  /** optional Urdu print name; empty falls back to accountName */
  accountNameUrdu?: string | null;
  city?: string | null;
  /** optional Urdu print city; empty falls back to city */
  cityUrdu?: string | null;
  /** localized city, or // when the previous row has the same city */
  cityDisplay?: string;
  phone1?: string;
  phone2?: string;
  /** agent head the account lives under; shown in the all-parties scope */
  headName?: string;
  headNameUrdu?: string | null;
  billNumber: string;
  billDate: string;
  paymentPromiseCount?: number | null;
  paymentPromiseUnit?: 'day' | 'week' | 'month' | null;
  billPercentage: number | string;
  tierBreakdown?: string;
  balance: number;
  sortKey?: string;
  daysStatus?: {
    isFullyPaid: boolean;
    days: number;
    months: number;
    remainingDays: number;
  };
}
