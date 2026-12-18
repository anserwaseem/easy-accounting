import { type JournalNarrationSummary } from './types';

/** shared filter contract for all report types */
export interface ReportFilters {
  startDate: string;
  endDate: string;
  groupBy?: 'day' | 'week' | 'month';
  groupByPolicy?: boolean; // for reports that support grouping customers/accounts by discount profile
  compareStartDate?: string; // for period-over-period comparison
  compareEndDate?: string; // for period-over-period comparison
  accountIds?: number[];
  inventoryIds?: number[];
  itemTypeIds?: number[];
  lookbackDays?: number;
}

/** shared report response shape */
export interface ReportResponse {
  kpis: Record<string, number>;
  series: Array<{
    dataPoints: Array<{ date: string; value: number }>;
    granularity: 'day' | 'week' | 'month';
  }>;
  rows: Record<string, unknown>[];
  anomalies: Array<{
    type: string;
    message: string;
    count: number;
    rows: unknown[];
  }>;
  exportRows: unknown[];
}

/** ledger range report input/output (does not use shared response as row shape is specific) */
export interface LedgerRangeResponse {
  openingBalance: {
    balance: number;
    balanceType: import('./types').BalanceType;
    date: string;
  } | null;
  entries: Array<{
    id: number;
    date: string;
    accountId: number;
    particulars: string;
    debit: number;
    credit: number;
    balance: number;
    balanceType: import('./types').BalanceType;
    linkedAccountId?: number;
    linkedAccountName: string | null;
    linkedAccountCode?: number | string | null;
    journalSummary?: JournalNarrationSummary | null;
    tierBreakdown?: string;
  }>;
  closingBalance: {
    balance: number;
    balanceType: import('./types').BalanceType;
  } | null;
}

/** persisted filter state per report */
export interface SavedFilterState {
  accountId?: number;
  familyMode?: boolean;
  language?: 'en' | 'ur';
  dateRange?: { from: string; to: string }; // ISO strings
  groupBy?: 'day' | 'week' | 'month';
  groupByPolicy?: boolean;
  compareStartDate?: string; // for period-over-period comparison
  compareEndDate?: string; // for period-over-period comparison
  comparisonMode?: string; // 'previous' | 'previous_year'
  itemTypeIds?: number[];
  accountIds?: number[];
  inventoryIds?: number[];
  /** custom head (agent) chosen on the collection sheet */
  chartId?: number;
  presetValue?: string;
}

/** stock as-of report input */
export interface StockAsOfReportFilters {
  asOfDate: string;
  itemTypeIds?: number[];
}

/** one row of the stock as-of report */
export interface StockAsOfRow {
  itemId: number;
  itemTypeId: number | null;
  item: string;
  itemType: string | null;
  listPosition: number | null;
  quantityAsOf: number;
  currentQuantity: number;
  unitPrice: number;
}

/** stock as-of report payload */
export interface StockAsOfReportResponse {
  /** inclusive end instant used for invoice/adjustment comparison */
  asOfDateEnd: string;
  rows: StockAsOfRow[];
}

/** purchases-by-vendor report input */
export interface PurchasesByVendorFilters {
  vendorAccountId: number;
  startDate: string;
  endDate: string;
}

/** one contributing purchase invoice for an item row */
export interface PurchasesByVendorInvoiceLine {
  invoiceId: number;
  invoiceNumber: number;
  date: string;
  quantity: number;
}

/** aggregated inventory item bought from a vendor in the date range */
export interface PurchasesByVendorItem {
  inventoryId: number;
  itemName: string;
  quantity: number;
  invoiceCount: number;
  invoices: PurchasesByVendorInvoiceLine[];
}

/** purchases-by-vendor report payload (qty only — no price/amount) */
export interface PurchasesByVendorResponse {
  vendor: { id: number; name: string };
  kpis: { itemCount: number; totalQty: number };
  items: PurchasesByVendorItem[];
}

/** sales-by-customer report input */
export interface SalesByCustomerFilters {
  customerAccountIds: number[];
  startDate: string;
  endDate: string;
}

/** one contributing sale invoice for an item row */
export interface SalesByCustomerInvoiceLine {
  invoiceId: number;
  invoiceNumber: number;
  date: string;
  quantity: number;
  customerAccountId: number;
  customerName: string;
  customerCode: string | number | null;
}

/** aggregated inventory item sold to selected customer(s) in the date range */
export interface SalesByCustomerItem {
  inventoryId: number;
  itemName: string;
  quantity: number;
  invoiceCount: number;
  invoices: SalesByCustomerInvoiceLine[];
}

/** sales-by-customer report payload (qty only — no price/amount) */
export interface SalesByCustomerResponse {
  customers: Array<{ id: number; name: string }>;
  kpis: { itemCount: number; totalQty: number };
  items: SalesByCustomerItem[];
}

/** report keys for store persistence */
export const REPORT_FILTER_KEYS = {
  inventoryHealth: 'reports.inventoryHealth.filters',
  salesPerformance: 'reports.salesPerformance.filters',
  ledger: 'reports.ledger.filters',
  stockAsOf: 'reports.stockAsOf.filters',
  purchasesByVendor: 'reports.purchasesByVendor.filters',
  salesByCustomer: 'reports.salesByCustomer.filters',
  vendorStockActivity: 'reports.vendorStockActivity.filters',
  collectionSheet: 'reports.collectionSheet.filters',
  agentCommission: 'reports.agentCommission.filters',
  billsAging: 'reports.billsAging.filters',
} as const;
