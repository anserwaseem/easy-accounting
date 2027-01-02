/** Generic */
type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

export type DbUser = {
  id?: number;
  username: string;
  password_hash: string;
  status: number;
};

export type UserCredentials = {
  username: string;
  password: string;
};

export type BaseEntity = {
  id: number;
  date: string;
  createdAt?: Date;
  updatedAt?: Date;
};

export enum AccountType {
  Asset = 'Asset',
  Liability = 'Liability',
  Equity = 'Equity',
  Revenue = 'Revenue',
  Expense = 'Expense',
}

export enum BalanceType {
  Dr = 'Dr',
  Cr = 'Cr',
}

export enum InvoiceType {
  Purchase = 'Purchase',
  Sale = 'Sale',
}

export interface TrialBalanceItem {
  id: number;
  name: string;
  code?: number | string;
  debit: number;
  credit: number;
  type: AccountType;
}

export interface TrialBalance {
  date: Date;
  accounts: TrialBalanceItem[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
}

export interface ReportAccount {
  name: string;
  amount: number;
  [key: string]: unknown; // other optional properties are allowed e.g. "type", "reference", "description" etc.
}

export interface BalanceSheet {
  date: Date;
  assets: {
    current: Record<string, ReportAccount[]>; // example object: { "Cash and Bank": [ { name: "Cash", amount: 1000 }, { name: "Bank", amount: 2000 } ] }
    totalCurrent: number;
    fixed: Record<string, ReportAccount[]>; // example object: { "Property, Plant and Equipment": [ { name: "Land", amount: 1000 }, { name: "Building", amount: 2000 } ] }
    totalFixed: number;
    total: number;
  };
  liabilities: {
    current: Record<string, ReportAccount[]>; // example object: { "Accounts Payable": [ { name: "John", amount: 1000 } ] }
    totalCurrent: number;
    fixed: Record<string, ReportAccount[]>; // example object: { "": [ { name: "Long Term Debt", amount: 1000 } ] }
    totalFixed: number;
    total: number;
  };
  equity: {
    current: Record<string, ReportAccount[]>; // example object: { "": [ { name: "Retained Earnings", amount: 1000 } ] }
    total: number;
    totalCurrent?: number; // not used
    fixed?: Record<string, ReportAccount[]>; // not used
    totalFixed?: number; // not used
  };
}

export const Sections = ['assets', 'liabilities', 'equity'] as const;
export type Section = (typeof Sections)[number] | null; // used in parser: need for reading user written sections text, e.g., "Current Assets", "Fixed Liabilities", "Non Current Liabilities" etc. // FUTURE: need to support both singular and plural forms of these sections

export const SectionTypes = ['current', 'fixed'] as const;
export type SectionType = (typeof SectionTypes)[number] | null;

export const SingularSections = ['asset', 'liability', 'equity'] as const;
export type SingularSection = (typeof SingularSections)[number]; // used in chart & statement services

/** whether credits paired with this account count as a collection on agent tours */
export type AccountCollectionRole = 'receipt' | 'exclude';

/** Account */
export interface Account extends BaseEntity {
  name: string;
  chartId: number;
  headName?: string;
  type: AccountType;
  code?: number | string;
  address?: string;
  phone1?: string;
  phone2?: string;
  goodsName?: string;
  /** optional Urdu print name; empty falls back to name */
  nameUrdu?: string;
  /** optional Urdu print address; empty falls back to address */
  addressUrdu?: string;
  city?: string | null;
  /** optional Urdu print city; empty falls back to city */
  cityUrdu?: string | null;
  /** optional Urdu print goods / bilty carrier name; empty falls back to goodsName */
  goodsNameUrdu?: string;
  isActive: boolean;
  /** when true, purchase invoices reduce this account's vendor stock; issues increase it */
  tracksVendorStock?: boolean;
  /** null/undefined follows the default receipt rule (top-level Asset head) */
  collectionRole?: AccountCollectionRole | null;
  discountProfileId?: number | null;
  discountProfileName?: string | null;
  discountProfileIsActive?: boolean | null;
}

export type InsertAccount = Omit<
  Account,
  keyof BaseEntity | 'chartId' | 'type'
>;
export type UpdateAccount = Prettify<
  Omit<Account, keyof BaseEntity | 'chartId' | 'type'> & Pick<BaseEntity, 'id'>
>;

export interface AccountCodeConflict {
  id: number;
  name: string;
  code: string | number;
  headName: string;
  isActive: boolean;
}

/** one row from Urdu fields spreadsheet import */
export type AccountUrduFieldPatch = {
  id?: number;
  code?: string | number | null;
  name?: string;
  nameUrdu?: string | null;
  address?: string | null;
  addressUrdu?: string | null;
  city?: string | null;
  cityUrdu?: string | null;
  goodsNameUrdu?: string | null;
};

export type AccountUrduBulkUpdateResult = {
  updated: number;
  notFound: number;
  ambiguous: number;
};

/** one row from inventory Urdu description spreadsheet import */
export type InventoryUrduFieldPatch = {
  id?: number;
  name?: string;
  descriptionUrdu?: string | null;
};

export type InventoryUrduBulkUpdateResult = {
  updated: number;
  notFound: number;
  ambiguous: number;
};

/**
 * one row from inventory attributes spreadsheet import.
 * only keys present on the patch are written (undefined = leave unchanged);
 * attribute values of null clear that key.
 */
export type InventoryAttributeFieldPatch = {
  id?: number;
  name?: string;
  description?: string | null;
  descriptionUrdu?: string | null;
  attributes?: Record<string, unknown | null>;
};

export type InventoryAttributeBulkUpdateResult = {
  updated: number;
  notFound: number;
  ambiguous: number;
};

/** Chart */
export interface Chart extends BaseEntity {
  name: string;
  type: AccountType;
  parentId?: number;
  /** optional Urdu print name for custom heads (agent); empty falls back to name */
  nameUrdu?: string | null;
}
export type InsertChart = Pick<Chart, 'name' | 'type' | 'parentId'> & {
  nameUrdu?: string | null;
};

/** one trip of an agent (custom head). dates are yyyy-MM-dd, inclusive */
export interface AgentTour {
  id: number;
  chartId: number;
  name: string;
  startDate: string;
  /** null while the tour is still running */
  endDate: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type AgentTourInput = Pick<
  AgentTour,
  'chartId' | 'name' | 'startDate' | 'endDate' | 'notes'
>;

/** an account that credited an agent's shops in a period, with the amount it moved */
export interface CollectionSource {
  accountId: number;
  name: string;
  code?: string | number | null;
  collectionRole: AccountCollectionRole | null;
  chartId: number;
  headName: string;
  /** chart.type: Asset, Liability, Equity, Revenue or Expense */
  headType: string;
  headParentId: number | null;
  /** prorated share of the shop credits it paired with */
  amount: number;
  shops: number;
  /** journals */
  entries: number;
  maxShopsPerEntry: number;
}

/** a tour proposed from past bulk receipt journals, not saved yet */
export type SuggestedAgentTour = Omit<AgentTourInput, 'notes'> & {
  /** journal whose date ends this window */
  journalId: number;
  /** customer lines that journal credits */
  creditLines: number;
};

/** Ledger */
export interface Ledger extends BaseEntity {
  particulars: string;
  /**
   * Id of account to which this ledger belongs to
   */
  accountId: number;
  debit: number;
  credit: number;
  balance: number;
  balanceType: BalanceType;
  /**
   * Id of account from which empty Cr/Dr amount is coming.
   */
  linkedAccountId?: number;
}

/** Journal Entry */
export interface JournalEntry extends Omit<BaseEntity, 'date'> {
  journalId: number;
  debitAmount: number;
  creditAmount: number;
  /**
   * Id of account to which this entry belongs to
   */
  accountId: number;
}

/** a journal named from this device, for a link on the journal screen */
export interface JournalReference {
  id: number;
  uuid: string;
  narration?: string;
}

/** Journal */
export interface Journal extends Omit<BaseEntity, 'date'> {
  date: string;
  narration?: string;
  isPosted: boolean;
  /** stable across devices. the integer id is local to this database */
  uuid?: string;
  billNumber?: number;
  /** profile percent, `N` (all typed), or `N·20` (typed lines beside one profile percent) */
  discountPercentage?: number | string;
  /** set when journal is created from an invoice; null/undefined for manual journals */
  invoiceId?: number | null;
  /** uuid of the journal this row reverses. null on a normal journal */
  reversesJournalUuid?: string | null;
  /** the original journal, when it exists on this device */
  reverses?: JournalReference | null;
  /** reversals of this journal that exist on this device */
  reversedBy?: JournalReference[];
  /** list marker: another journal reverses this one. not a stored column */
  hasReversal?: boolean;
  journalEntries: JournalEntry[];
}

export type UpdateJournalFields = Pick<
  Journal,
  'narration' | 'billNumber' | 'discountPercentage'
>;

/** header fields batch-loaded for ledger narration column (avoids per-row getJournal IPC) */
export type JournalNarrationSummary = {
  narration: string;
  billNumber?: number;
  discountPercentage?: number | string;
  /** invoice this journal was posted from, when the bill has one */
  invoiceId?: number | null;
  /** sale invoice payment promise, when the bill recorded one */
  paymentPromiseCount?: number | null;
  paymentPromiseUnit?: 'day' | 'week' | 'month' | null;
};

export type HasMiniView = {
  isMini?: boolean;
};

/** A business-defined custom attribute (migration 020). */
export interface AttributeDefinition {
  id: number;
  key: string;
  label: string;
  unit?: string | null;
  valueType: 'text' | 'number' | 'bool';
  sortOrder: number;
  /** SQLite stores booleans as 0/1 */
  isActive: 0 | 1;
  /**
   * Whether this attribute is included in the published public catalog.
   * Opt-in: attributes routinely hold internal bookkeeping, so a new one is
   * private until marked public.
   */
  isPublic: 0 | 1;
  /** how many items currently carry a value for this attribute */
  usageCount?: number;
}

export interface UpsertAttributeDefinition {
  id?: number;
  key: string;
  label: string;
  unit?: string | null;
  valueType: 'text' | 'number' | 'bool';
  sortOrder?: number;
  /** defaults to false — publishing is opt-in */
  isPublic?: boolean;
}

/** Inventory */
export interface InventoryItem extends Omit<BaseEntity, 'date'> {
  /**
   * identity: the photo folder, the SKU, the ad-feed id, what a customer quotes
   */
  name: string;
  price: number;
  quantity: number;
  description?: string;
  /** optional Urdu print description; empty falls back to description */
  descriptionUrdu?: string | null;
  itemTypeId?: number | null;
  itemTypeName?: string | null;
  listPosition?: number | null;
  /** variant grouping: the head item of this item's family, if any (migration 020) */
  parentId?: number | null;
  /** custom attributes keyed by attribute_definitions.key (migration 020) */
  attributes?: Record<string, unknown>;
  /** price per named price list, keyed by price_lists.id (migration 020) */
  listPrices?: Record<number, number>;
  /** explicit "hold this back from the catalog" override (migration 022) */
  excludeFromCatalog?: 0 | 1;
  /**
   * customer-facing name, distinct from the identifying `name` (migration 023).
   * Null/absent is normal unless this installation requires a display title
   * to publish; a consumer may then compose a title of its own.
   */
  title?: string | null;
  /** active flag for inventory lifecycle (desktop 028_add_isActive_to_inventory) */
  isActive?: boolean | 0 | 1;
}
export interface UpdateInventoryItem {
  id: number;
  price: number;
  name?: string;
  quantity?: number;
  description?: string;
  /** optional Urdu print description; blank clears it */
  descriptionUrdu?: string | null;
  /** customer-facing name; blank clears it (migration 023) */
  title?: string | null;
  itemTypeId?: number | null;
  listPosition?: number | null;
  isActive?: boolean | 0 | 1;
}
export interface InsertInventoryItem {
  name: string;
  price: number;
  description?: string;
  isActive?: boolean | 0 | 1;
  /** optional Urdu print description; blank stores NULL */
  descriptionUrdu?: string | null;
  /** customer-facing name; blank stores NULL (migration 023) */
  title?: string | null;
  itemTypeId?: number | null;
  listPosition?: number | null;
}

/** summary after applying list # rows matched by trimmed item name */
export interface ApplyListPositionsResult {
  updated: number;
  notFoundNames: string[];
  ambiguousNames: string[];
}

/** one row patch for bulk inventory grid save */
export interface BulkPriceListPositionPatch {
  id: number;
  price: number;
  listPosition: number | null;
  /** omitted means unchanged; null makes this item its own head */
  parentId?: number | null;
  /**
   * Prices on named price lists that changed for this item (migration 020).
   * A null price removes the item from that list.
   */
  listPrices?: Array<{ priceListId: number; price: number | null }>;
  /** omitted means unchanged; null/empty clears English description */
  description?: string | null;
  /** omitted means unchanged; null/empty clears Urdu description */
  descriptionUrdu?: string | null;
  /**
   * Changed custom attributes for this item. Only dirty keys are sent;
   * omitted keys stay as stored. A null value clears that key.
   */
  attributes?: Record<string, unknown | null>;
}

export interface BulkPriceListPositionResult {
  updated: number;
  /** true when any family change touched at-vendor stock */
  vendorStockUpdated?: boolean;
}

export interface ItemType extends Omit<BaseEntity, 'date'> {
  name: string;
  isActive: boolean;
  isPrimary?: boolean;
  inventoryCount?: number;
}

export interface DiscountProfile extends Omit<BaseEntity, 'date'> {
  name: string;
  isActive: boolean;
  accountCount?: number;
}

export interface ProfileTypeDiscount extends Omit<BaseEntity, 'date'> {
  profileId: number;
  itemTypeId: number;
  discountPercent: number;
  itemTypeName?: string;
}

/** opening stock (one row per item; old_quantity = inventory.quantity before this run) */
export interface InventoryOpeningStock {
  id?: number;
  inventoryId: number;
  quantity: number;
  asOfDate?: string;
  old_quantity?: number;
  createdAt?: string;
  updatedAt?: string;
}

/** item for set opening stock: name (matched or created in service) and quantity */
export interface SetOpeningStockItem {
  name: string;
  quantity: number;
}

export interface ApplyStockAdjustmentPayload {
  inventoryId: number;
  quantityDelta: number;
  reason?: string;
  date?: string;
}

export type StockAdjustment = Prettify<
  BaseEntity & ApplyStockAdjustmentPayload
>;

/** Vendor stock (shadow qty at a tracked vendor; does not touch warehouse inventory.quantity) */
export type VendorStockMovementType =
  | 'opening'
  | 'issue'
  | 'purchase'
  | 'purchase_return'
  | 'adjustment';

export interface VendorStockRow {
  vendorAccountId: number;
  vendorAccountName: string;
  vendorAccountCode?: number | string | null;
  inventoryId: number;
  inventoryName: string;
  quantity: number;
}

export interface VendorStockOpeningRow {
  vendorCode?: string | number | null;
  vendorName?: string | null;
  name: string;
  quantity: number;
}

export interface VendorIssueItemInput {
  inventoryId: number;
  quantity: number;
}

export interface CreateVendorIssuePayload {
  vendorAccountId: number;
  date: string;
  notes?: string;
  items: VendorIssueItemInput[];
}

export type UpdateVendorIssuePayload = CreateVendorIssuePayload;

export interface VendorIssueListItem {
  id: number;
  issueNumber: number;
  vendorAccountId: number;
  vendorAccountName: string;
  date: string;
  notes?: string | null;
  totalQuantity: number;
  lineCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface VendorIssueView extends VendorIssueListItem {
  items: Array<{
    id: number;
    inventoryId: number;
    inventoryName: string;
    quantity: number;
  }>;
}

export interface VendorStockPurchaseLine {
  accountId: number;
  inventoryId: number;
  quantity: number;
}

export interface VendorStockActivityFilters {
  vendorAccountId: number;
  startDate: string;
  endDate: string;
}

export interface VendorStockActivityMovement {
  id: number;
  date: string;
  movementType: VendorStockMovementType;
  quantityDelta: number;
  notes?: string | null;
  /** typed FK — purchase / purchase_return (sync-remapped) */
  invoiceId?: number | null;
  /** typed FK — issue (sync-remapped) */
  vendorIssueId?: number | null;
  issueNumber?: number | null;
  invoiceNumber?: number | null;
}

export interface VendorStockActivityItem {
  inventoryId: number;
  inventoryName: string;
  opening: number;
  issued: number;
  purchased: number;
  purchaseReturned: number;
  adjusted: number;
  closing: number;
  movements: VendorStockActivityMovement[];
}

export interface VendorStockActivityResponse {
  vendorAccountId: number;
  vendorAccountName: string;
  startDate: string;
  endDate: string;
  items: VendorStockActivityItem[];
}

/** Invoice */
export interface InvoiceItem extends Omit<BaseEntity, 'date'> {
  inventoryId: number;
  quantity: number; // will be provided by UI
  discount: number; // will be provided by UI
  /** null unless this line charges a typed unit. `price` stays the catalog price */
  netPrice?: number;
  /** set on a sale return line copied from one sale line */
  sourceInvoiceItemId?: number;
  invoiceId?: number; // will be assigned at service layer
  price?: number; // will be fetched at service layer
  discountedPrice?: number; // will be calculated at service layer
}

export type Invoice = Prettify<
  BaseEntity & {
    invoiceItems: Prettify<InvoiceItem>[];
    extraDiscount?: number; // will be provided by UI
    /** when extraDiscount > 0, the invoice account whose receivable is reduced by that amount */
    extraDiscountAccountId?: number;
    /** flat shipping added once to the bill */
    shippingCharges?: number;
    /** when shippingCharges > 0 and the bill is split, the account that bears it */
    shippingAccountId?: number;
    biltyNumber?: string; // will be provided by UI
    cartons?: number; // will be provided by UI
    /** sale order only: how many days/weeks/months they said they would pay in */
    paymentPromiseCount?: number | null;
    paymentPromiseUnit?: 'day' | 'week' | 'month' | null;
    totalAmount?: number; // will be calculated at service layer
    invoiceNumber?: number; // only given from UI for the first time => user input
    invoiceType?: InvoiceType;
    /** goods coming back. stock increases and the sale journal is reversed */
    isSaleReturn?: boolean;
    /** sale this return was copied from. empty for an agent carton */
    sourceInvoiceId?: number | null;
    /** display-only number of the source sale, filled when a return is read */
    sourceInvoiceNumber?: number | null;
    returnReason?: string | null;
    accountMapping: {
      singleAccountId?: number;
      /** same customer often has multiple accounts; multiple accounts = one invoice per customer, one journal per account */
      multipleAccountIds?: number[];
    };
  }
>;

/** DTO */
export type LedgerView = Prettify<
  Ledger & {
    linkedAccountName?: string;
    linkedAccountCode?: number | string | null;
    journalSummary?: JournalNarrationSummary | null;
    /** consolidated customer-family tier breakdown for a grouped sale invoice */
    tierBreakdown?: string;
    /** pending-cheque due date so Urdu narration can match the date column */
    chequeDueDate?: string | null;
  }
>;
export type JournalView = Prettify<Journal & { amount: number }>;
export type InvoicesView = Prettify<
  Omit<Invoice, 'invoiceItems'> & {
    accountName: string;
    accountCode?: number | string | null;
    /** journals linked by invoiceId; 0 means edit is unsafe (matches updateInvoice guard) */
    linkedJournalCount: number;
    /** sale quotation row; not a posted invoice until converted */
    isQuotation?: boolean;
    /** whole-invoice return voided posting; when true, invoice should not be edited */
    isReturned?: boolean;
    returnedAt?: string | null;
    returnReason?: string | null;
    isSaleReturn?: boolean;
    sourceInvoiceId?: number | null;
    sourceInvoiceNumber?: number | null;
  }
>;
export type InvoiceItemView = {
  price: number;
  quantity: number;
  discount: number;
  /** null unless this line charges a typed unit. `price` stays the catalog price */
  netPrice?: number | null;
  itemTypeName?: string | null;
  inventoryItemName: string;
  inventoryId?: number;
  inventoryItemDescription?: string;
  /** live-joined inventory.descriptionUrdu; empty falls back on print */
  inventoryItemDescriptionUrdu?: string | null;
  discountedPrice?: number;
  accountName?: string;
  /** persisted line account when invoice uses per-row accounts */
  accountId?: number;
  /** database id of the source sale line, when this return line was copied */
  sourceInvoiceItemId?: number;
  /** line party Urdu name when invoice uses per-row accounts */
  accountNameUrdu?: string;
};
export type InvoiceView = Prettify<
  Omit<Invoice, 'invoiceItems'> & {
    accountName?: string;
    accountNameUrdu?: string | null;
    accountCode?: number | string | null;
    /** header party account id for edit hydration */
    invoiceHeaderAccountId?: number;
    /** persisted for edit round-trip when extra discount applies */
    extraDiscountAccountId?: number | null;
    shippingCharges?: number;
    shippingAccountId?: number | null;
    accountAddress?: string | null;
    accountAddressUrdu?: string | null;
    accountCity?: string | null;
    accountCityUrdu?: string | null;
    accountGoodsName?: string | null;
    accountGoodsNameUrdu?: string | null;
    /** custom chart head of header party (agent); null for built-in heads */
    accountHeadName?: string | null;
    /** urdu custom-head name; empty falls back to accountHeadName */
    accountHeadNameUrdu?: string | null;
    invoiceItems: Array<InvoiceItemView>;
    /** sale quotation until converted to a numbered invoice */
    isQuotation?: boolean;
    isReturned?: boolean;
    returnedAt?: string | null;
    returnReason?: string | null;
    isSaleReturn?: boolean;
    sourceInvoiceId?: number | null;
    sourceInvoiceNumber?: number | null;
    /** a partial sale return already points at this invoice */
    hasSaleReturns?: boolean;
    /** sale returns opened from this invoice. numbers are the display numbers */
    saleReturns?: Array<{
      id: number;
      invoiceNumber: number;
      date: string;
      totalAmount: number;
      returnReason: string | null;
      /** set when this return was cancelled. it no longer affects stock or the sale */
      isReturned?: boolean;
    }>;
  }
>;

/** optional note stored when voiding a sale or purchase invoice via return */
export type ReturnSaleInvoicePayload = {
  returnReason?: string | null;
};

/** cancel keeps the return document and posts the opposite journal */
export type CancelSaleReturnPayload = {
  returnReason?: string | null;
  /** local-noon iso. defaults to today on the server when omitted */
  date?: string | null;
};

/** one sale line and how much of it has already come back */
export interface SaleReturnSourceLine {
  id: number;
  inventoryId: number;
  inventoryItemName: string;
  quantity: number;
  returnedQty: number;
  price: number;
  discount: number;
  netPrice: number | null;
  accountId: number;
}

/** sale a Return items screen copies from */
export interface SaleReturnSource {
  invoiceId: number;
  invoiceNumber: number;
  accountId: number;
  accountName: string;
  lines: SaleReturnSourceLine[];
}
export type InvoicesExport = Prettify<
  Pick<Invoice, 'invoiceNumber' | 'date' | 'totalAmount'> & {
    totalQuantity: number;
  }
>;

export type ApiResponse = {
  success: boolean;
  error?: string;
};

export type BackupCreateResult = Prettify<
  ApiResponse & {
    path?: string;
  }
>;

export type BackupType = 'local' | 'cloud' | 'local + cloud';

export type BackupInfo = {
  filename: string;
  timestamp: Date;
  size: number;
  type: BackupType;
};

export type BackupMetadata = {
  filename: string;
  timestamp: Date;
  size: number;
  local: boolean;
  cloud: boolean;
};

// backup operation event types
export type BackupOperationStatus = 'in-progress' | 'error' | 'success';
export type BackupOperationType = 'backup' | 'restore';

export type BackupOperationStatusEvent = {
  status: BackupOperationStatus;
  type: BackupOperationType;
  message: string;
};

export type BackupOperationProgressStatus =
  | 'started'
  | 'processing'
  | 'uploading'
  | 'completed'
  | 'failed';
export type BackupOperationTransferType = 'upload' | 'download';

export type BackupOperationProgressEvent = {
  status: BackupOperationProgressStatus;
  type: BackupOperationTransferType;
  message: string;
};

// ==========================================
// Agent Commission Types
// ==========================================

export interface AgentCommissionTypeRate {
  itemTypeId: number;
  /** stable across devices; required in stored ratesJson for sync remap */
  itemTypeUuid?: string;
  percent: number;
  netRatePercent: number;
  normalCommissionPct?: number;
  netRateCommissionPct?: number;
}

export interface AgentCommissionSkuOverride {
  inventoryId: number;
  /** stable across devices; required in stored overridesJson for sync remap */
  inventoryUuid?: string;
  rupeesPerUnit: number;
}

export interface AgentCommissionConfig {
  id?: number;
  chartId: number;
  payableAccountId?: number | null;
  expenseAccountId?: number | null;
  rates: AgentCommissionTypeRate[];
  overrides: AgentCommissionSkuOverride[];
  tourCollectionRate?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CommissionAdjustment {
  id: string;
  description: string;
  amount: number;
}

export interface CommissionReportItemLine {
  invoiceId: number;
  invoiceNumber: number;
  invoiceDate: string;
  accountId: number;
  accountName: string;
  accountCode?: string | null;
  inventoryId: number;
  itemName: string;
  itemDescription?: string | null;
  itemTypeId: number | null;
  itemTypeName: string;
  quantity: number;
  price: number;
  discount: number;
  netPrice: number | null;
  chargedAmount: number;
  rateType: 'normal_pct' | 'net_pct' | 'sku_override' | 'missing';
  rateValue: number;
  commissionAmount: number;
}

export interface CommissionReportBucket {
  key: string;
  title: string;
  ruleType: 'normal_pct' | 'net_pct' | 'sku_override' | 'missing';
  rateValue: number;
  totalQty: number;
  totalCharged: number;
  totalCommission: number;
  lines: CommissionReportItemLine[];
}

/** minimal line fields for sales mix (item type × invoice discount / net rate) */
export interface CommissionSalesBreakdownLine {
  invoiceId: number;
  invoiceNumber: number;
  invoiceDate: string;
  accountName: string;
  accountCode?: string | null;
  itemTypeId: number | null;
  itemTypeName: string;
  quantity: number;
  discount: number;
  netPrice: number | null;
  chargedAmount: number;
}

/** one sale invoice contributing to a sales-breakdown row */
export interface CommissionSalesBreakdownInvoice {
  invoiceId: number;
  invoiceNumber: number;
  invoiceDate: string;
  accountName: string;
  accountCode?: string | null;
  quantity: number;
  chargedAmount: number;
}

export interface CommissionSalesDiscountSlice {
  /** discount = invoice % off; net_rate = charged via netPrice */
  kind: 'discount' | 'net_rate';
  /** set when kind is discount; null for net_rate */
  discountPercent: number | null;
  totalCharged: number;
  totalQty: number;
  invoiceCount: number;
  invoices: CommissionSalesBreakdownInvoice[];
}

export interface CommissionSalesTypeBreakdown {
  itemTypeId: number | null;
  itemTypeName: string;
  totalCharged: number;
  totalQty: number;
  invoiceCount: number;
  invoices: CommissionSalesBreakdownInvoice[];
  slices: CommissionSalesDiscountSlice[];
}

export interface AgentCommissionSettlement {
  id: number;
  chartId: number;
  startDate: string;
  endDate: string;
  journalId?: number | null;
  grossCommission: number;
  adjustmentsJson: string;
  adjustments?: CommissionAdjustment[];
  netCommission: number;
  snapshotJson: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentCommissionReport {
  agentId: number;
  agentName: string;
  agentNameUrdu?: string | null;
  payableAccountId?: number | null;
  expenseAccountId?: number | null;
  startDate: string;
  endDate: string;
  totalQty: number;
  totalCharged: number;
  grossCommission: number;
  missingRateItemTypes: string[];
  buckets: CommissionReportBucket[];
  /** customer pricing mix: item type → invoice discount % / net rate */
  salesBreakdown: CommissionSalesTypeBreakdown[];
  settlement?: AgentCommissionSettlement | null;
}

export interface PostCommissionSettlementPayload {
  chartId: number;
  startDate: string;
  endDate: string;
  postingDate: string;
  payableAccountId: number;
  expenseAccountId: number;
  adjustments: CommissionAdjustment[];
}

// ==========================================
// Cheque lifecycle (migration 058)
// ==========================================

export type ChequeStatus = 'pending' | 'cleared' | 'bounced' | 'discarded';

export interface ChequeAllocation {
  id?: number;
  chequeId: number;
  accountId: number;
  /** 0 means amount TBD — set before posting a clearance journal */
  amount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChequeBounce {
  id?: number;
  chequeId: number;
  bouncedOn: string;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Cheque {
  id?: number;
  chartId: number;
  tourId?: number | null;
  chequeNumber: string;
  bankName?: string | null;
  branchName?: string | null;
  amount: number;
  receivedDate: string;
  expectedClearanceDate?: string | null;
  status: ChequeStatus;
  clearedJournalId?: number | null;
  actualClearanceDate?: string | null;
  discardedOn?: string | null;
  notes?: string | null;
  allocations?: ChequeAllocation[];
  bounces?: ChequeBounce[];
  createdAt?: string;
  updatedAt?: string;
}

export interface RecordChequeInput {
  chartId: number;
  tourId?: number | null;
  chequeNumber: string;
  bankName?: string | null;
  branchName?: string | null;
  amount: number;
  receivedDate: string;
  expectedClearanceDate?: string | null;
  /** optional account tags; per-row amount may be 0/omitted until clearance */
  allocations?: Array<{ accountId: number; amount?: number | null }>;
  notes?: string | null;
}

export interface ClearChequeInput {
  chequeId: number;
  actualClearanceDate: string;
  /** when true, posts Dr bank / Cr allocations — requires bankAccountId + full amounts */
  postJournal?: boolean;
  bankAccountId?: number | null;
  /** replace stored allocations before clear (optional amounts unless postJournal) */
  allocations?: Array<{ accountId: number; amount?: number | null }>;
}

export interface UpdateChequeInput {
  chequeId: number;
  chartId: number;
  tourId?: number | null;
  chequeNumber: string;
  bankName?: string | null;
  branchName?: string | null;
  amount: number;
  receivedDate: string;
  expectedClearanceDate?: string | null;
  /** required when the cheque is already cleared */
  actualClearanceDate?: string | null;
  allocations?: Array<{ accountId: number; amount?: number | null }>;
  notes?: string | null;
}

/** pending allocation overlay for account reports (status=pending only) */
export interface PendingChequeHeldByAccount {
  accountId: number;
  /**
   * sum of effective held: explicit amount>0, or (when the cheque has no
   * positive splits) an equal share of the full cheque amount per tag
   */
  heldAmount: number;
  /**
   * distinct pending cheques still TBD here (zero tag beside a positive
   * split on the same cheque — fully-unspecified cheques are imputed, not TBD)
   */
  unspecifiedCount: number;
}

// ==========================================
// Tour collection commission base (migration 057 cheques + journals)
// ==========================================
export interface TourCollectionBase {
  chartId: number;
  startDate: string;
  endDate: string;
  cashBankTotal: number;
  chequesTotal: number;
  clearedChequesTotal: number;
  pendingChequesTotal: number;
  totalBase: number;
  clearedBase: number;
  pendingBase: number;
  chequeCount: number;
}

// ==========================================
// Tour collection commission settlement (migration 058)
// ==========================================
export interface TourCollectionCommissionSettlement {
  id?: number;
  chartId: number;
  startDate: string;
  endDate: string;
  journalId?: number | null;
  grossCommission: number;
  tourCollectionRatePercent: number;
  totalBase: number;
  clearedBase: number;
  pendingBase: number;
  adjustmentsJson?: string;
  adjustments?: CommissionAdjustment[];
  netCommission: number;
  snapshotJson?: string;
  createdAt?: string;
  updatedAt?: string;
}

// ==========================================
// Tour collection commission report (migration 058)
// ==========================================
export interface TourCollectionCommissionReport extends TourCollectionBase {
  ratePercent: number;
  grossCommission: number;
  adjustments?: CommissionAdjustment[];
  netCommission: number;
  settlement?: TourCollectionCommissionSettlement | null;
}
