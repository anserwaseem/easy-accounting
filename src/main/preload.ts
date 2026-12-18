// Disable no-unused-vars, broken for spread args
/* eslint no-unused-vars: off */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import type {
  Account,
  AccountCodeConflict,
  UserCredentials,
  BalanceSheet,
  InsertAccount,
  UpdateAccount,
  AccountUrduFieldPatch,
  InventoryUrduFieldPatch,
  InventoryAttributeFieldPatch,
  Journal,
  JournalNarrationSummary,
  LedgerView,
  InventoryItem,
  Invoice,
  UpdateInventoryItem,
  InsertInventoryItem,
  InsertChart,
  AgentTour,
  AgentTourInput,
  SuggestedAgentTour,
  AccountCollectionRole,
  CollectionSource,
  UpdateJournalFields,
  SetOpeningStockItem,
  StockAdjustment,
  InventoryOpeningStock,
  ApplyStockAdjustmentPayload,
  ApiResponse,
  BackupInfo,
  ReturnSaleInvoicePayload,
  CancelSaleReturnPayload,
  ItemType,
  DiscountProfile,
  ProfileTypeDiscount,
  BalanceType,
  LedgerRangeResponse,
  ReportFilters,
  ReportResponse,
  PurchasesByVendorFilters,
  PurchasesByVendorResponse,
  SalesByCustomerFilters,
  SalesByCustomerResponse,
  StockAsOfReportFilters,
  StockAsOfReportResponse,
  ApplyListPositionsResult,
  BulkPriceListPositionPatch,
  BulkPriceListPositionResult,
  AttributeDefinition,
  UpsertAttributeDefinition,
  CreateVendorIssuePayload,
  UpdateVendorIssuePayload,
  VendorStockOpeningRow,
  VendorStockRow,
  VendorIssueListItem,
  VendorIssueView,
  VendorStockActivityFilters,
  VendorStockActivityResponse,
  InvoiceType,
  AgentCommissionConfig,
  AgentCommissionReport,
  PostCommissionSettlementPayload,
  TourCollectionBase,
  TourCollectionCommissionReport,
  TourCollectionCommissionSettlement,
  Cheque,
  ChequeStatus,
  RecordChequeInput,
  ClearChequeInput,
  UpdateChequeInput,
  PendingChequeHeldByAccount,
} from '../types';
import type { AdvancedCapability } from '../core/advancedCapabilities';
import type { PublishConfig, PublishConfigInput } from './utils/publishConfig';
import type { BackupConfig, BackupConfigInput } from './utils/backupConfig';
import type {
  CatalogPreview,
  PriceListSummary,
  PublishResult,
} from './services/Publish.service';
import type { BackupLastInfo } from './services/Backup.service';
import type { SeedOptions, SeedPlan } from './utils/priceSeeding';

export type Channels =
  | 'backup-operation-status'
  | 'backup-operation-progress'
  | 'publish-progress'
  | 'cheque-open-due-register';

console.log('Preload process started');

const electronHandler = {
  ipcRenderer: {
    sendMessage(channel: Channels, ...args: unknown[]) {
      ipcRenderer.send(channel, ...args);
    },
    on(channel: Channels, func: (...args: unknown[]) => void) {
      const subscription = (_event: IpcRendererEvent, ...args: unknown[]) =>
        func(...args);
      ipcRenderer.on(channel, subscription);

      return () => {
        ipcRenderer.removeListener(channel, subscription);
      };
    },
    once(channel: Channels, func: (...args: unknown[]) => void) {
      ipcRenderer.once(channel, (_event, ...args) => func(...args));
    },
  },

  store: {
    get(key: string) {
      return ipcRenderer.sendSync('electron-store-get', key);
    },
    set(key: string, val: unknown) {
      ipcRenderer.send('electron-store-set', key, val);
    },
    delete(key: string) {
      ipcRenderer.send('electron-store-delete', key);
    },
    // Other method you want to add like has(), reset(), etc.
  },

  /**
   * Login a user
   * @param user The user to login
   * @returns Boolean indicating if the user was logged in
   * @example const token = login({ username: 'user', password: 'pass' });
   */
  login: (user: UserCredentials) => ipcRenderer.invoke('auth:login', user),
  /**
   * Register a user
   * @param user The user to register
   * @returns Boolean indicating if the user was registered
   * @example const token = register({ username: 'user', password: 'pass' });
   */
  register: (user: UserCredentials) =>
    ipcRenderer.invoke('auth:register', user),
  /**
   * Logout a user
   * @example logout();
   */
  logout: () => ipcRenderer.invoke('auth:logout'),
  /**
   * Save a balance sheet
   * @param balanceSheet The balance sheet to save
   * @returns Boolean indicating if the balance sheet was saved
   * @example const balanceSheet = saveBalanceSheet({ ... });
   */
  saveBalanceSheet: (balanceSheet: BalanceSheet) =>
    ipcRenderer.invoke('balanceSheet:save', balanceSheet),

  saveInventory: (inventory: InventoryItem[]) =>
    ipcRenderer.invoke('inventory:save', inventory),

  getInventory: () => ipcRenderer.invoke('inventory:get'),

  doesInventoryExist: () => ipcRenderer.invoke('inventory:exist'),

  insertInventoryItem: (item: InsertInventoryItem) =>
    ipcRenderer.invoke('inventory:insert', item),

  updateInventoryItem: (item: UpdateInventoryItem) =>
    ipcRenderer.invoke('inventory:update', item),

  toggleInventoryActive: (id: number, isActive: boolean) =>
    ipcRenderer.invoke(
      'inventory:toggleActive',
      id,
      isActive,
    ) as Promise<boolean>,

  hasInventoryInvoiceItems: (id: number) =>
    ipcRenderer.invoke('inventory:hasInvoiceItems', id) as Promise<boolean>,

  canDeleteInventoryItem: (id: number) =>
    ipcRenderer.invoke('inventory:canDelete', id) as Promise<{
      canDelete: boolean;
      reason?: string;
    }>,

  deleteInventoryItem: (id: number) =>
    ipcRenderer.invoke('inventory:delete', id) as Promise<{
      success: boolean;
      error?: string;
    }>,

  setInventoryParentId: (inventoryId: number, parentId: number | null) =>
    ipcRenderer.invoke(
      'inventory:setParentId',
      inventoryId,
      parentId,
    ) as Promise<ApiResponse & { vendorStockUpdated?: boolean }>,

  bulkUpdateInventoryPricesAndListPositions: (
    patches: BulkPriceListPositionPatch[],
  ) =>
    ipcRenderer.invoke(
      'inventory:bulkUpdatePricesAndListPositions',
      patches,
    ) as Promise<BulkPriceListPositionResult>,

  applyInventoryListPositions: (
    rows: Array<{ name: string; listPosition: number }>,
  ) =>
    ipcRenderer.invoke(
      'inventory:applyListPositions',
      rows,
    ) as Promise<ApplyListPositionsResult>,

  getOpeningStock: () =>
    ipcRenderer.invoke('inventory:getOpeningStock') as Promise<
      InventoryOpeningStock[]
    >,

  setOpeningStock: (
    items: SetOpeningStockItem[],
    asOfDate?: string,
    resetOthersToZero?: boolean,
  ) =>
    ipcRenderer.invoke(
      'inventory:setOpeningStock',
      items,
      asOfDate,
      resetOthersToZero,
    ) as Promise<ApiResponse>,

  applyStockAdjustment: (payload: ApplyStockAdjustmentPayload) =>
    ipcRenderer.invoke(
      'inventory:applyStockAdjustment',
      payload,
    ) as Promise<ApiResponse>,

  getStockAdjustments: (inventoryId?: number) =>
    ipcRenderer.invoke('inventory:getStockAdjustments', inventoryId) as Promise<
      StockAdjustment[]
    >,

  getInventoryIdsWithHistory: () =>
    ipcRenderer.invoke('inventory:getInventoryIdsWithHistory') as Promise<
      number[]
    >,

  /** Custom attribute definitions, in display order. */
  getAttributeDefinitions: () =>
    ipcRenderer.invoke('attributeDefinition:getAll') as Promise<
      AttributeDefinition[]
    >,

  upsertAttributeDefinition: (input: UpsertAttributeDefinition) =>
    ipcRenderer.invoke('attributeDefinition:upsert', input) as Promise<boolean>,

  /**
   * Deletes an attribute definition. Without `force` an in-use attribute is
   * left alone and its usage reported, so the caller can confirm; with `force`
   * the values are stripped from every item too.
   */
  deleteAttributeDefinition: (id: number, force?: boolean) =>
    ipcRenderer.invoke('attributeDefinition:delete', id, force) as Promise<{
      deleted: boolean;
      usageCount: number;
      valuesRemoved: number;
    }>,

  /** Rewrites attribute display order from the given id sequence. */
  reorderAttributeDefinitions: (ids: number[]) =>
    ipcRenderer.invoke('attributeDefinition:reorder', ids) as Promise<boolean>,

  setItemExcludedFromCatalog: (id: number, excluded: boolean) =>
    ipcRenderer.invoke(
      'inventory:setExcludedFromCatalog',
      id,
      excluded,
    ) as Promise<boolean>,
  setAttributeDefinitionPublic: (id: number, isPublic: boolean) =>
    ipcRenderer.invoke(
      'attributeDefinition:setPublic',
      id,
      isPublic,
    ) as Promise<boolean>,
  setAttributeDefinitionActive: (id: number, isActive: boolean) =>
    ipcRenderer.invoke(
      'attributeDefinition:setActive',
      id,
      isActive,
    ) as Promise<boolean>,

  /** Replaces an item's custom attributes. */
  updateInventoryAttributes: (
    id: number,
    attributes: Record<string, unknown>,
  ) =>
    ipcRenderer.invoke(
      'inventory:updateAttributes',
      id,
      attributes,
    ) as Promise<boolean>,

  getItemTypes: () =>
    ipcRenderer.invoke('itemType:getAll') as Promise<ItemType[]>,

  insertItemType: (name: string) =>
    ipcRenderer.invoke('itemType:insert', name) as Promise<boolean>,

  updateItemTypeName: (id: number, name: string) =>
    ipcRenderer.invoke('itemType:updateName', id, name) as Promise<boolean>,

  toggleItemTypeActive: (id: number, isActive: boolean) =>
    ipcRenderer.invoke(
      'itemType:toggleActive',
      id,
      isActive,
    ) as Promise<boolean>,

  deleteItemType: (id: number) =>
    ipcRenderer.invoke('itemType:delete', id) as Promise<boolean>,

  getPrimaryItemType: () =>
    ipcRenderer.invoke('itemType:getPrimary') as Promise<number | undefined>,

  setPrimaryItemType: (itemTypeId: number) =>
    ipcRenderer.invoke('itemType:setPrimary', itemTypeId) as Promise<boolean>,

  clearPrimaryItemType: () =>
    ipcRenderer.invoke('itemType:clearPrimary') as Promise<boolean>,

  getDiscountProfiles: () =>
    ipcRenderer.invoke('discountProfile:getAll') as Promise<DiscountProfile[]>,

  insertDiscountProfile: (name: string) =>
    ipcRenderer.invoke('discountProfile:insert', name) as Promise<boolean>,

  updateDiscountProfileName: (id: number, name: string) =>
    ipcRenderer.invoke(
      'discountProfile:updateName',
      id,
      name,
    ) as Promise<boolean>,

  toggleDiscountProfileActive: (id: number, isActive: boolean) =>
    ipcRenderer.invoke(
      'discountProfile:toggleActive',
      id,
      isActive,
    ) as Promise<boolean>,

  deleteDiscountProfile: (id: number) =>
    ipcRenderer.invoke('discountProfile:delete', id) as Promise<boolean>,

  deleteDiscountProfileFromAccount: (accountId: number, profileId: number) =>
    ipcRenderer.invoke(
      'discountProfile:deleteFromAccount',
      accountId,
      profileId,
    ) as Promise<boolean>,

  getDiscountProfileTypeDiscounts: (profileId: number) =>
    ipcRenderer.invoke(
      'discountProfile:getTypeDiscounts',
      profileId,
    ) as Promise<ProfileTypeDiscount[]>,

  saveDiscountProfileTypeDiscounts: (
    profileId: number,
    discounts: Array<{ itemTypeId: number; discountPercent: number }>,
  ) =>
    ipcRenderer.invoke(
      'discountProfile:saveTypeDiscounts',
      profileId,
      discounts,
    ) as Promise<boolean>,

  getNextInvoiceNumber: (invoiceType: InvoiceType) =>
    ipcRenderer.invoke('invoice:getId', invoiceType),

  getNextSaleReturnNumber: () =>
    ipcRenderer.invoke('invoice:getNextSaleReturnNumber') as Promise<number>,

  getSaleReturns: () => ipcRenderer.invoke('invoice:getSaleReturns'),

  getSaleReturnSource: (invoiceId: number) =>
    ipcRenderer.invoke('invoice:getSaleReturnSource', invoiceId),

  insertInvoice: (invoiceType: InvoiceType, invoice: Invoice) =>
    ipcRenderer.invoke('invoice:insert', invoiceType, invoice) as Promise<{
      invoiceId: number;
      nextInvoiceNumber: number;
      vendorStockMessages?: string[];
    }>,

  insertQuotation: (invoiceType: InvoiceType, invoice: Invoice) =>
    ipcRenderer.invoke(
      'invoice:insertQuotation',
      invoiceType,
      invoice,
    ) as Promise<{
      invoiceId: number;
    }>,

  getQuotations: (invoiceType: InvoiceType) =>
    ipcRenderer.invoke('invoice:getQuotations', invoiceType),

  updateQuotation: (invoiceId: number, invoice: Invoice) =>
    ipcRenderer.invoke(
      'invoice:updateQuotation',
      invoiceId,
      invoice,
    ) as Promise<void>,

  convertQuotation: (invoiceId: number) =>
    ipcRenderer.invoke('invoice:convertQuotation', invoiceId) as Promise<{
      invoiceNumber: number;
      vendorStockMessages?: string[];
    }>,

  updateInvoice: (
    invoiceType: InvoiceType,
    invoiceId: number,
    invoice: Invoice,
  ) =>
    ipcRenderer.invoke(
      'invoice:update',
      invoiceType,
      invoiceId,
      invoice,
    ) as Promise<{ success: boolean; vendorStockMessages?: string[] }>,

  getInvoices: (invoiceType: InvoiceType) =>
    ipcRenderer.invoke('invoice:getAll', invoiceType),

  getInvoice: (invoiceId: number) =>
    ipcRenderer.invoke('invoice:get', invoiceId),

  returnSaleInvoice: (invoiceId: number, payload?: ReturnSaleInvoicePayload) =>
    ipcRenderer.invoke('invoice:returnSale', invoiceId, payload),

  cancelSaleReturn: (invoiceId: number, payload?: CancelSaleReturnPayload) =>
    ipcRenderer.invoke('invoice:cancelSaleReturn', invoiceId, payload),

  returnPurchaseInvoice: (
    invoiceId: number,
    payload?: ReturnSaleInvoicePayload,
  ) => ipcRenderer.invoke('invoice:returnPurchase', invoiceId, payload),

  getInvoiceEditDateBounds: (
    invoiceId: number,
    accountId: number,
    invoiceNumber: number,
    invoiceType: InvoiceType,
  ) =>
    ipcRenderer.invoke(
      'invoice:getEditDateBounds',
      invoiceId,
      accountId,
      invoiceNumber,
      invoiceType,
    ) as Promise<{ prevDate: string | null; nextDate: string | null }>,

  updateInvoiceBiltyAndCartons: (
    invoiceId: number,
    biltyNumber?: string,
    cartons?: number,
  ) =>
    ipcRenderer.invoke(
      'invoice:updateBiltyAndCartons',
      invoiceId,
      biltyNumber,
      cartons,
    ),

  exportInvoices: (startDate?: string, endDate?: string) =>
    ipcRenderer.invoke('invoice:exportExcel', startDate, endDate),

  doesInvoiceExists: (invoiceId: number, invoiceType: InvoiceType) =>
    ipcRenderer.invoke('invoice:exist', invoiceId, invoiceType),

  getAdjacentInvoiceId: (
    invoiceId: number,
    invoiceType: InvoiceType,
    direction: 'next' | 'previous',
    scope?: 'posted' | 'quotation',
  ) =>
    ipcRenderer.invoke(
      'invoice:getAdjacentId',
      invoiceId,
      invoiceType,
      direction,
      scope,
    ),

  getLastInvoiceNumber: (invoiceType: InvoiceType) =>
    ipcRenderer.invoke('invoice:getLastNumber', invoiceType),

  getInvoiceIdsFromMinId: (
    invoiceType: InvoiceType,
    fromInvoiceId: number,
    scope?: 'posted' | 'quotation',
  ) =>
    ipcRenderer.invoke(
      'invoice:getIdsFromMinId',
      invoiceType,
      fromInvoiceId,
      scope,
    ) as Promise<number[]>,

  getInvoicePdfOutputBaseName: (invoiceId: number, invoiceType: InvoiceType) =>
    ipcRenderer.invoke(
      'invoice:getPdfOutputBaseName',
      invoiceId,
      invoiceType,
    ) as Promise<string | null>,

  getAutoDiscount: (accountId: number, inventoryId: number) =>
    ipcRenderer.invoke(
      'invoice:getAutoDiscount',
      accountId,
      inventoryId,
    ) as Promise<number>,

  reportGetLedgerRange: (params: {
    accountId: number;
    startDate: string;
    endDate: string;
  }) =>
    ipcRenderer.invoke(
      'report:getLedgerRange',
      params,
    ) as Promise<LedgerRangeResponse>,

  reportGetInventoryHealth: (filters: ReportFilters) =>
    ipcRenderer.invoke(
      'report:getInventoryHealth',
      filters,
    ) as Promise<ReportResponse>,

  reportGetStockAsOf: (filters: StockAsOfReportFilters) =>
    ipcRenderer.invoke(
      'report:getStockAsOf',
      filters,
    ) as Promise<StockAsOfReportResponse>,

  reportGetSalesPerformance: (filters: ReportFilters) =>
    ipcRenderer.invoke(
      'report:getSalesPerformance',
      filters,
    ) as Promise<ReportResponse>,

  reportGetPurchasesByVendor: (filters: PurchasesByVendorFilters) =>
    ipcRenderer.invoke(
      'report:getPurchasesByVendor',
      filters,
    ) as Promise<PurchasesByVendorResponse>,

  reportGetSalesByCustomer: (filters: SalesByCustomerFilters) =>
    ipcRenderer.invoke(
      'report:getSalesByCustomer',
      filters,
    ) as Promise<SalesByCustomerResponse>,

  printToPdf: (outputBaseName: string | number) =>
    ipcRenderer.invoke('print:toPDF', outputBaseName),

  printWithDialog: () =>
    ipcRenderer.invoke('print:withDialog') as Promise<{
      success: boolean;
      cancelled?: boolean;
      error?: unknown;
    }>,

  getOutputDir: () => ipcRenderer.invoke('print:outputDir'),

  /**
   * Get all accounts
   * @returns All accounts
   * @example const accounts = getAccounts();
   */
  getAccounts: () => ipcRenderer.invoke('account:getAll'),
  getAccountsByHeadName: (headName: string) =>
    ipcRenderer.invoke('account:getByHeadName', headName) as Promise<Account[]>,
  getAccountsByIds: (ids: number[]) =>
    ipcRenderer.invoke('account:getByIds', ids) as Promise<Account[]>,
  getAccountByName: (name: string) =>
    ipcRenderer.invoke('account:getByName', name),
  getAccountByNameAndCode: (name: string, code?: string) =>
    ipcRenderer.invoke('account:getByNameAndCode', name, code),
  getAccountByNameAndChart: (chartId: number, name: string) =>
    ipcRenderer.invoke('account:getByNameAndChart', chartId, name),
  checkAccountCode: (code: string | number, excludeAccountId?: number) =>
    ipcRenderer.invoke('account:checkCode', code, excludeAccountId) as Promise<
      AccountCodeConflict[]
    >,
  /**
   * Get all charts
   * @returns All charts
   * @example const charts = getCharts();
   */
  getCharts: () => ipcRenderer.invoke('chart:getAll'),
  /**
   * Insert a custom head
   * @param chart The chart to insert
   * @returns Boolean indicating if the chart was inserted
   * @example const isInserted = insertCustomHead({ ... });
   */
  insertCustomHead: (chart: InsertChart) =>
    ipcRenderer.invoke('chart:insertCustomHead', chart),
  updateCustomHeadName: (chartId: number, name: string) =>
    ipcRenderer.invoke('chart:updateCustomHeadName', chartId, name),
  updateCustomHeadUrdu: (chartId: number, nameUrdu: string | null) =>
    ipcRenderer.invoke('chart:updateCustomHeadUrdu', chartId, nameUrdu),
  /** tours of one custom head, newest first */
  getAgentTours: (chartId: number) =>
    ipcRenderer.invoke('agentTour:getAll', chartId) as Promise<AgentTour[]>,
  insertAgentTour: (tour: AgentTourInput) =>
    ipcRenderer.invoke('agentTour:insert', tour) as Promise<number>,
  /** all or nothing; returns how many were saved */
  insertAgentTours: (tours: AgentTourInput[]) =>
    ipcRenderer.invoke('agentTour:insertMany', tours) as Promise<number>,
  updateAgentTour: (id: number, tour: AgentTourInput) =>
    ipcRenderer.invoke('agentTour:update', id, tour) as Promise<boolean>,
  deleteAgentTour: (id: number) =>
    ipcRenderer.invoke('agentTour:delete', id) as Promise<boolean>,
  /** proposals from past bulk receipt journals; nothing is saved */
  suggestAgentTours: (chartId: number) =>
    ipcRenderer.invoke('agentTour:suggest', chartId) as Promise<
      SuggestedAgentTour[]
    >,

  getCheque: (id: number) =>
    ipcRenderer.invoke('cheque:get', id) as Promise<Cheque>,
  listCheques: (filters?: {
    chartId?: number;
    tourId?: number;
    status?: ChequeStatus;
  }) => ipcRenderer.invoke('cheque:list', filters) as Promise<Cheque[]>,
  listDueCheques: (asOf?: string) =>
    ipcRenderer.invoke('cheque:listDue', asOf) as Promise<Cheque[]>,
  showChequeDueNotification: (count: number) =>
    ipcRenderer.invoke('cheque:showDueNotification', count) as Promise<void>,
  recordCheque: (input: RecordChequeInput) =>
    ipcRenderer.invoke('cheque:record', input) as Promise<number>,
  updateCheque: (input: UpdateChequeInput) =>
    ipcRenderer.invoke('cheque:update', input) as Promise<Cheque>,
  reopenCheque: (chequeId: number) =>
    ipcRenderer.invoke('cheque:reopen', chequeId) as Promise<Cheque>,
  clearCheque: (input: ClearChequeInput) =>
    ipcRenderer.invoke('cheque:clear', input) as Promise<Cheque>,
  markChequeBounced: (
    chequeId: number,
    bouncedOn: string,
    notes?: string | null,
  ) =>
    ipcRenderer.invoke(
      'cheque:bounce',
      chequeId,
      bouncedOn,
      notes,
    ) as Promise<number>,
  listUnresolvedCheques: (filters?: { chartId?: number; tourId?: number }) =>
    ipcRenderer.invoke('cheque:unresolved', filters) as Promise<Cheque[]>,
  getPendingChequeHeldByAccountIds: (accountIds: number[]) =>
    ipcRenderer.invoke('cheque:pendingHeldByAccountIds', accountIds) as Promise<
      PendingChequeHeldByAccount[]
    >,
  listPendingChequesForAccountIds: (accountIds: number[]) =>
    ipcRenderer.invoke(
      'cheque:listPendingForAccountIds',
      accountIds,
    ) as Promise<Cheque[]>,
  /**
   * Insert an account
   * @param account The account to insert
   * @returns Boolean indicating if the account was inserted
   * @example const account = insertAccount({ ... });
   */
  insertAccount: (account: InsertAccount) =>
    ipcRenderer.invoke('account:insertAccount', account),
  /**
   * Update an account
   * @param account The account to update
   * @returns Boolean indicating if the account was updated
   * @example const account = updateAccount({ ... });
   */
  updateAccount: (account: UpdateAccount) =>
    ipcRenderer.invoke('account:updateAccount', account),

  bulkUpdateAccountUrduFields: (patches: AccountUrduFieldPatch[]) =>
    ipcRenderer.invoke('account:bulkUpdateUrduFields', patches) as Promise<{
      updated: number;
      notFound: number;
      ambiguous: number;
    }>,

  bulkUpdateInventoryUrduFields: (patches: InventoryUrduFieldPatch[]) =>
    ipcRenderer.invoke('inventory:bulkUpdateUrduFields', patches) as Promise<{
      updated: number;
      notFound: number;
      ambiguous: number;
    }>,

  bulkUpdateInventoryAttributeFields: (
    patches: InventoryAttributeFieldPatch[],
  ) =>
    ipcRenderer.invoke(
      'inventory:bulkUpdateAttributeFields',
      patches,
    ) as Promise<{
      updated: number;
      notFound: number;
      ambiguous: number;
    }>,

  updateAccountDiscountProfile: (
    accountId: number,
    discountProfileId: number | null,
  ) =>
    ipcRenderer.invoke(
      'account:updateDiscountProfile',
      accountId,
      discountProfileId,
    ) as Promise<boolean>,
  /**
   * Check if an account has any journal entries
   * @param accountId The account ID to check
   * @returns Boolean indicating if the account has journal entries
   * @example const hasJournals = hasJournalEntries(1);
   */
  hasJournalEntries: (accountId: number) =>
    ipcRenderer.invoke('account:hasJournalEntries', accountId),
  /**
   * Delete an account if it has no journal entries
   * @param accountId The account ID to delete
   * @returns Boolean indicating if the account was deleted
   * @example const isDeleted = deleteAccount(1);
   */
  deleteAccount: (accountId: number) =>
    ipcRenderer.invoke('account:deleteAccount', accountId),
  /**
   * Toggle the active status of an account
   * @param accountId The account ID to toggle
   * @param isActive The new active status
   * @returns Boolean indicating if the account status was updated
   * @example const isUpdated = toggleAccountActive(1, false);
   */
  toggleAccountActive: (accountId: number, isActive: boolean) =>
    ipcRenderer.invoke('account:toggleActive', accountId, isActive),
  /** null puts the account back on the default receipt rule */
  setAccountCollectionRole: (
    accountId: number,
    role: AccountCollectionRole | null,
  ) =>
    ipcRenderer.invoke(
      'account:setCollectionRole',
      accountId,
      role,
    ) as Promise<boolean>,
  /**
   * Get a ledger
   * @param accountId The account id to get
   * @returns The ledger if found, undefined otherwise
   * @example const ledger = getLedger(1);
   */
  getLedger: (accountId: number) =>
    ipcRenderer.invoke('ledger:get', accountId) as Promise<LedgerView[]>,
  /**
   * Latest running balance for an account (same as last row on ledger screen), or null if no entries.
   */
  getLedgerBalance: (accountId: number) =>
    ipcRenderer.invoke('ledger:getBalance', accountId) as Promise<{
      balance: number;
      balanceType: BalanceType;
    } | null>,
  getLedgerBalancesForAccountIds: (accountIds: number[]) =>
    ipcRenderer.invoke(
      'ledger:getBalancesForAccountIds',
      accountIds,
    ) as Promise<Record<number, { balance: number; balanceType: BalanceType }>>,
  /** balances as of inclusive calendar day (yyyy-MM-dd), single round-trip */
  getLedgerBalancesForAccountIdsAsOfDate: (
    accountIds: number[],
    asOfDate: string,
  ) =>
    ipcRenderer.invoke(
      'ledger:getBalancesForAccountIdsAsOfDate',
      accountIds,
      asOfDate,
    ) as Promise<Record<number, { balance: number; balanceType: BalanceType }>>,
  getLatestLedgerDatesForAccountIds: (accountIds: number[]) =>
    ipcRenderer.invoke(
      'ledger:getLatestLedgerDatesForAccountIds',
      accountIds,
    ) as Promise<Record<number, string>>,
  /** sale invoice number + date per account for an inclusive local-date range */
  getSaleBillsForAccountIdsInRange: (
    accountIds: number[],
    startDate: string | null,
    endDate: string,
  ) =>
    ipcRenderer.invoke(
      'invoice:getSaleBillsForAccountIdsInRange',
      accountIds,
      startDate,
      endDate,
    ) as Promise<
      Record<
        number,
        Array<{
          invoiceNumber: number;
          date: string;
          amount: number;
          discountPercentage?: number | string;
        }>
      >
    >,
  /** money received per account (receipt-account credits) in an inclusive local-date range */
  getReceiptSumsForAccountIdsInRange: (
    accountIds: number[],
    startDate: string,
    endDate: string,
  ) =>
    ipcRenderer.invoke(
      'ledger:getReceiptSumsForAccountIdsInRange',
      accountIds,
      startDate,
      endDate,
    ) as Promise<Record<number, number>>,
  /** receipts per account per tour (accountId -> tourId -> amount); a range clips each tour */
  getTourCollectionsForAccountIds: (
    accountIds: number[],
    tourIds: number[],
    startDate?: string | null,
    endDate?: string | null,
  ) =>
    ipcRenderer.invoke(
      'ledger:getTourCollectionsForAccountIds',
      accountIds,
      tourIds,
      startDate ?? null,
      endDate ?? null,
    ) as Promise<Record<number, Record<number, number>>>,
  /** running balance per account at each tour's end (accountId -> tourId -> balance); a range clips each tour */
  getTourBalancesForAccountIds: (
    accountIds: number[],
    tourIds: number[],
    endDate?: string | null,
  ) =>
    ipcRenderer.invoke(
      'ledger:getTourBalancesForAccountIds',
      accountIds,
      tourIds,
      endDate ?? null,
    ) as Promise<
      Record<
        number,
        Record<number, { balance: number; balanceType: BalanceType }>
      >
    >,
  /** receipts in the range on days no tour of the head covers */
  getUntouredCollectionsForAccountIds: (
    accountIds: number[],
    chartId: number,
    startDate: string,
    endDate: string,
  ) =>
    ipcRenderer.invoke(
      'ledger:getUntouredCollectionsForAccountIds',
      accountIds,
      chartId,
      startDate,
      endDate,
    ) as Promise<Record<number, number>>,
  /** accounts that credited the head's shops in the range, biggest first */
  getCollectionSources: (chartId: number, startDate: string, endDate: string) =>
    ipcRenderer.invoke(
      'ledger:getCollectionSources',
      chartId,
      startDate,
      endDate,
    ) as Promise<CollectionSource[]>,
  /** inclusive calendar range per account; rows enriched like getLedger */
  getLedgerRangeForAccountIds: (
    accountIds: number[],
    startDate: string,
    endDate: string,
  ) =>
    ipcRenderer.invoke(
      'ledger:getLedgerRangeForAccountIds',
      accountIds,
      startDate,
      endDate,
    ) as Promise<Record<number, LedgerView[]>>,
  /** all rows through end date (yyyy-MM-dd), ascending; no journal enrichment */
  getLedgersUpToDateForAccountIds: (accountIds: number[], endDate: string) =>
    ipcRenderer.invoke(
      'ledger:getLedgersUpToDateForAccountIds',
      accountIds,
      endDate,
    ) as Promise<Record<number, LedgerView[]>>,
  /**
   * Get the next journal id
   * @returns The next journal id
   * @example const journalId = getNextJournalId();
   */
  getNextJournalId: () => ipcRenderer.invoke('journal:getNextId'),
  /**
   * Insert a journal
   * @param journal The journal to insert
   * @returns Boolean indicating if the journal was inserted
   * @example const isInserted = insertJournal({ ... });
   * @throws Error if any error occurs while inserting the journal
   */
  insertJournal: (journal: Journal) =>
    ipcRenderer.invoke('journal:insert', journal),
  /**
   * Get all journals
   * @returns All journals
   * @example const journals = getJournals();
   */
  getJournals: () => ipcRenderer.invoke('journal:getAll'),
  /**
   * Get a journal
   * @param journalId The journal id to get
   * @returns The journal if found, undefined otherwise
   * @example const journal = getJournal(1);
   */
  getJournal: (journalId: number) =>
    ipcRenderer.invoke('journal:get', journalId),
  getJournalNarrationSummariesByIds: (journalIds: number[]) =>
    ipcRenderer.invoke(
      'journal:getNarrationSummariesByIds',
      journalIds,
    ) as Promise<Record<number, JournalNarrationSummary>>,
  getJournalsByInvoiceId: (invoiceId: number) =>
    ipcRenderer.invoke('journal:getByInvoiceId', invoiceId),
  /**
   * Update a journal narration
   * @param journalId The journal id to update
   * @param narration The new narration
   * @returns Promise that resolves when the update is complete
   * @example await updateJournalNarration(1, 'New narration');
   * @throws Error if the journal is posted or not found
   */
  updateJournalNarration: (journalId: number, narration: string) =>
    ipcRenderer.invoke('journal:updateNarration', journalId, narration),
  /**
   * Update journal info (narration, bill number, discount percentage)
   */
  updateJournalInfo: (journalId: number, fields: UpdateJournalFields) =>
    ipcRenderer.invoke('journal:updateInfo', journalId, fields),
  /**
   * Reverse an existing manual journal
   */
  reverseJournal: (
    journalId: number,
    options?: { date?: string; narration?: string },
  ) =>
    ipcRenderer.invoke(
      'journal:reverse',
      journalId,
      options,
    ) as Promise<Journal>,
  /**
   * Delete an unlinked manual journal
   */
  deleteManualJournal: (journalId: number) =>
    ipcRenderer.invoke('journal:deleteManual', journalId) as Promise<void>,

  /** Publish configuration (secrets are write-only; never returned here). */
  getPublishConfig: () =>
    ipcRenderer.invoke('publish:getConfig') as Promise<PublishConfig>,

  savePublishConfig: (input: PublishConfigInput) =>
    ipcRenderer.invoke('publish:saveConfig', input) as Promise<PublishConfig>,

  /** Active price list names — drives the public price list picker. */
  getPriceListNames: () =>
    ipcRenderer.invoke('publish:getPriceListNames') as Promise<string[]>,

  /** Dry-run summary of what a publish would produce. */
  getItemPublishStatuses: () =>
    ipcRenderer.invoke('publish:itemStatuses') as Promise<{
      statuses: { id: number; state: string; blockers: string[] }[];
      imagesManifestError?: string;
    }>,
  previewCatalog: () =>
    ipcRenderer.invoke('publish:preview') as Promise<CatalogPreview>,

  /** Generate, upload and notify. Resolves with the run outcome. */
  runPublish: (force?: boolean) =>
    ipcRenderer.invoke('publish:run', force) as Promise<PublishResult>,

  /** All price lists with item counts, for management. */
  getPriceLists: () =>
    ipcRenderer.invoke('priceList:getAll') as Promise<PriceListSummary[]>,

  createPriceList: (name: string) =>
    ipcRenderer.invoke('priceList:create', name) as Promise<boolean>,

  renamePriceList: (id: number, name: string) =>
    ipcRenderer.invoke('priceList:rename', id, name) as Promise<boolean>,

  setPriceListActive: (id: number, isActive: boolean) =>
    ipcRenderer.invoke('priceList:setActive', id, isActive) as Promise<boolean>,

  /** Preview a bulk seed/revision of a price list without writing. */
  previewPriceListSeed: (
    priceListId: number,
    options: SeedOptions,
    inventoryIds?: number[],
  ) =>
    ipcRenderer.invoke(
      'priceList:previewSeed',
      priceListId,
      options,
      inventoryIds,
    ) as Promise<SeedPlan>,

  /** Apply a bulk seed/revision of a price list. */
  applyPriceListSeed: (
    priceListId: number,
    options: SeedOptions,
    inventoryIds?: number[],
  ) =>
    ipcRenderer.invoke(
      'priceList:applySeed',
      priceListId,
      options,
      inventoryIds,
    ) as Promise<{ applied: number; plan: SeedPlan }>,

  /** Outcome of the most recent publish, if any. */
  getLastPublishResult: () =>
    ipcRenderer.invoke(
      'publish:getLastResult',
    ) as Promise<PublishResult | null>,

  /** Running app version (`app.getVersion()` — packaged binary, not webpack bake). */
  getAppVersion: () => ipcRenderer.invoke('app:getVersion') as Promise<string>,

  /** Metadata about the most recent backup (read-only; no paths or secrets). */
  getLastBackupInfo: () =>
    ipcRenderer.invoke('backup:lastInfo') as Promise<BackupLastInfo>,

  /** Cloud-backup supabase config (the anon key is write-only; never returned). */
  getBackupConfig: () =>
    ipcRenderer.invoke('backup:getConfig') as Promise<BackupConfig>,

  saveBackupConfig: (input: BackupConfigInput) =>
    ipcRenderer.invoke('backup:saveConfig', input) as Promise<BackupConfig>,

  /** Create a backup now — same operation as the Backup menu. */
  createBackup: () =>
    ipcRenderer.invoke('backup:create') as Promise<ApiResponse>,

  listBackups: () =>
    ipcRenderer.invoke('backup:listBackups') as Promise<BackupInfo[]>,

  restoreBackup: (dateString: string) =>
    ipcRenderer.invoke(
      'backup:restoreFromDate',
      dateString,
    ) as Promise<ApiResponse>,

  getVendorStockOnHand: (vendorAccountId?: number) =>
    ipcRenderer.invoke('vendorStock:getOnHand', vendorAccountId) as Promise<
      VendorStockRow[]
    >,

  getTrackedVendorAccounts: () =>
    ipcRenderer.invoke('vendorStock:getTrackedVendors') as Promise<
      Array<{ id: number; name: string; code?: number | string | null }>
    >,

  setVendorOpeningStock: (
    vendorAccountId: number,
    items: Array<{ name: string; quantity: number }>,
    asOfDate: string,
    resetOthersToZero?: boolean,
  ) =>
    ipcRenderer.invoke(
      'vendorStock:setOpeningStock',
      vendorAccountId,
      items,
      asOfDate,
      resetOthersToZero,
    ) as Promise<ApiResponse>,

  importVendorOpeningStock: (
    rows: VendorStockOpeningRow[],
    asOfDate: string,
    resetOthersToZero?: boolean,
  ) =>
    ipcRenderer.invoke(
      'vendorStock:importOpeningStock',
      rows,
      asOfDate,
      resetOthersToZero,
    ) as Promise<ApiResponse>,

  getNextVendorIssueNumber: () =>
    ipcRenderer.invoke('vendorStock:getNextIssueNumber') as Promise<number>,

  createVendorIssue: (payload: CreateVendorIssuePayload) =>
    ipcRenderer.invoke('vendorStock:createIssue', payload) as Promise<
      ApiResponse & { issueId?: number; issueNumber?: number }
    >,

  updateVendorIssue: (issueId: number, payload: UpdateVendorIssuePayload) =>
    ipcRenderer.invoke('vendorStock:updateIssue', issueId, payload) as Promise<
      ApiResponse & { issueId?: number; issueNumber?: number }
    >,

  deleteVendorIssue: (issueId: number) =>
    ipcRenderer.invoke(
      'vendorStock:deleteIssue',
      issueId,
    ) as Promise<ApiResponse>,

  getVendorIssues: () =>
    ipcRenderer.invoke('vendorStock:getIssues') as Promise<
      VendorIssueListItem[]
    >,

  getVendorIssue: (issueId: number) =>
    ipcRenderer.invoke(
      'vendorStock:getIssue',
      issueId,
    ) as Promise<VendorIssueView | null>,

  getVendorStockActivity: (filters: VendorStockActivityFilters) =>
    ipcRenderer.invoke(
      'vendorStock:getActivity',
      filters,
    ) as Promise<VendorStockActivityResponse>,

  getSetting: <T = unknown>(key: string) =>
    ipcRenderer.invoke('settings:get', key) as Promise<T | undefined>,
  setSetting: (key: string, value: unknown) =>
    ipcRenderer.invoke('settings:set', key, value) as Promise<void>,
  deleteSetting: (key: string) =>
    ipcRenderer.invoke('settings:delete', key) as Promise<void>,
  getAllSettings: () =>
    ipcRenderer.invoke('settings:getAll') as Promise<Record<string, unknown>>,

  /**
   * The advanced capabilities enabled on this device — see
   * src/core/advancedCapabilities.ts for what these are and why they are
   * device-local rather than per-user.
   *
   * Backed by electron-store, not the `settings` table: this is a
   * per-device UI preference, so it must not replicate across devices nor
   * ship in backups/exports.
   */
  getAdvancedCapabilities: () =>
    ipcRenderer.invoke('advanced:getCapabilities') as Promise<
      AdvancedCapability[]
    >,
  setAdvancedCapabilities: (capabilities: AdvancedCapability[]) =>
    ipcRenderer.invoke(
      'advanced:setCapabilities',
      capabilities,
    ) as Promise<void>,

  commissionGetConfig: (chartId: number) =>
    ipcRenderer.invoke(
      'commission:getConfig',
      chartId,
    ) as Promise<AgentCommissionConfig | null>,
  commissionSaveConfig: (config: AgentCommissionConfig) =>
    ipcRenderer.invoke('commission:saveConfig', config) as Promise<boolean>,
  commissionGetReport: (chartId: number, startDate: string, endDate: string) =>
    ipcRenderer.invoke(
      'commission:getReport',
      chartId,
      startDate,
      endDate,
    ) as Promise<AgentCommissionReport>,
  commissionPostSettlement: (payload: PostCommissionSettlementPayload) =>
    ipcRenderer.invoke('commission:postSettlement', payload) as Promise<{
      settlementId: number;
      journalId: number;
    }>,
  commissionUnpostSettlement: (settlementId: number) =>
    ipcRenderer.invoke(
      'commission:unpostSettlement',
      settlementId,
    ) as Promise<boolean>,

  commissionGetTourCollectionBase: (
    chartId: number,
    startDate: string,
    endDate: string,
  ) =>
    ipcRenderer.invoke(
      'commission:getTourCollectionBase',
      chartId,
      startDate,
      endDate,
    ) as Promise<TourCollectionBase>,
  commissionGetTourCollectionReport: (
    chartId: number,
    startDate: string,
    endDate: string,
  ) =>
    ipcRenderer.invoke(
      'commission:getTourCollectionReport',
      chartId,
      startDate,
      endDate,
    ) as Promise<TourCollectionCommissionReport>,

  commissionPostTourCollectionSettlement: (params: {
    chartId: number;
    startDate: string;
    endDate: string;
    postingDate: string;
    payableAccountId: number;
    expenseAccountId: number;
    adjustments?: { id: string; description: string; amount: number }[];
    ratePercent?: number;
  }) =>
    ipcRenderer.invoke(
      'commission:postTourCollectionSettlement',
      params,
    ) as Promise<TourCollectionCommissionSettlement>,
  commissionUnpostTourCollectionSettlement: (settlementId: number) =>
    ipcRenderer.invoke(
      'commission:unpostTourCollectionSettlement',
      settlementId,
    ) as Promise<boolean>,

  supportsSync: true as const,
  supportsBackup: true as const,
  // the host can write a PDF file to the local filesystem (Electron's print
  // pipeline). A browser cannot: it can only open the system print screen,
  // which is where "Save as PDF" lives. The printable invoice screen reads
  // this to decide whether the file buttons are real or a lie.
  supportsPrintToFile: true as const,

  syncGetStatus: () => ipcRenderer.invoke('sync:getStatus'),

  syncConnect: (config: {
    url: string;
    anonKey: string;
    mock?: boolean;
    force?: boolean;
  }) => ipcRenderer.invoke('sync:connect', config),

  syncDisconnect: () => ipcRenderer.invoke('sync:disconnect'),

  syncNow: () => ipcRenderer.invoke('sync:syncNow'),

  syncJoin: (config: { url: string; anonKey: string; mock?: boolean }) =>
    ipcRenderer.invoke('sync:join', config),

  syncRebuild: () => ipcRenderer.invoke('sync:rebuild'),

  syncGetJoinInvite: () => ipcRenderer.invoke('sync:getJoinInvite'),

  renderJoinQr: (text: string) => ipcRenderer.invoke('sync:renderJoinQr', text),

  setCpuThrottle: (rate: number) =>
    ipcRenderer.invoke('dev:setCpuThrottle', rate) as Promise<boolean>,
};

ipcRenderer.on('sync:applied', () => {
  window.dispatchEvent(new CustomEvent('easyaccounting:sync-applied'));
});

ipcRenderer.on(
  'sync:pull-progress',
  (_event, payload: { pulled: number; applied: number; total: number }) => {
    window.dispatchEvent(
      new CustomEvent('easyaccounting:sync-pull-progress', { detail: payload }),
    );
  },
);

contextBridge.exposeInMainWorld('electron', electronHandler);

export type ElectronHandler = typeof electronHandler;
