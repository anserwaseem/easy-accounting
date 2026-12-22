export type BillsAgingLanguage = 'en' | 'ur';

export interface BillsAgingLabels {
  title: string;
  combinedTitle: string;
  totalOutstanding: string;
  account: string;
  accountCode: string;
  accountName: string;
  city: string;
  accounts: string;
  family: string;
  families: string;
  billNumber: string;
  billPercent: string;
  billDate: string;
  billAmount: string;
  received: string;
  balance: string;
  daysStatus: string;
  status: string;
  clearedIn: string;
  overdueBy: string;
  openingBalance: string;
  unallocatedReceipt: string;
  unallocatedReceipts: string;
  totalBills: string;
  outstanding: string;
  tiers: string;
  bill: string;
  showBillLines: string;
  hideBillLines: string;
  loadingLines: string;
  item: string;
  qty: string;
  price: string;
  disc: string;
  amount: string;
  subtotal: string;
  extraDiscount: string;
  shipping: string;
  head: string;
  tierBreakdown: string;
  total: string;
  totalBalance: string;
  byHead: string;
  reportFor: string;
  onDate: string;
  noAccountsForCustomers: string;
  noAccountsForHead: string;
  selectCustomers: string;
  noEntriesFor: string;
  duringPeriod: string;
  to: string;
  allParties: string;
}

export const billsAgingLabels = (
  language: BillsAgingLanguage = 'en',
): BillsAgingLabels => {
  if (language === 'ur') {
    return {
      // these stay English in Urdu mode: report name, outstanding total,
      // and the family/account count beside the title
      title: 'Bills Aging',
      combinedTitle: 'Combined Bills Aging',
      totalOutstanding: 'Total outstanding',
      account: 'account',
      accountCode: 'اکاؤنٹ کوڈ',
      accountName: 'اکاؤنٹ نام',
      city: 'شہر',
      accounts: 'accounts',
      family: 'family',
      families: 'families',
      billNumber: 'بل نمبر',
      billPercent: 'بل رعایت',
      billDate: 'بل تاریخ',
      billAmount: 'بل رقم',
      received: 'وصولی',
      balance: 'بقایا',
      daysStatus: 'مدت',
      status: 'حالت',
      clearedIn: 'میں ادا',
      overdueBy: 'سے زائد',
      openingBalance: 'ابتدائی بقایا',
      unallocatedReceipt: 'غیر مختص وصولی',
      unallocatedReceipts: 'غیر مختص وصولیاں',
      // account totals line stays English, matching Cheques held
      totalBills: 'Total Bills',
      outstanding: 'Outstanding',
      tiers: 'درجے',
      bill: 'بل',
      showBillLines: 'بل کی لائنیں دکھائیں',
      hideBillLines: 'بل کی لائنیں چھپائیں',
      loadingLines: 'لائنیں لوڈ ہو رہی ہیں…',
      item: 'آئٹم',
      qty: 'تعداد',
      price: 'قیمت',
      disc: 'رعایت',
      amount: 'رقم',
      subtotal: 'ذیلی کل',
      extraDiscount: 'اضافی رعایت',
      shipping: 'ترسیل',
      head: 'ہیڈ',
      tierBreakdown: 'درجہ وار تقسیم',
      total: 'کل',
      totalBalance: 'کل بقایا',
      byHead: 'By Head',
      reportFor: 'برائے',
      onDate: 'بتاریخ',
      noAccountsForCustomers: 'منتخب گاہکوں کے لیے کوئی اکاؤنٹ نہیں ملا۔',
      noAccountsForHead: 'اس ہیڈ کے لیے کوئی اکاؤنٹ نہیں ملا۔',
      selectCustomers: 'مشترکہ عمر دیکھنے کے لیے گاہک تلاش کر کے منتخب کریں۔',
      noEntriesFor: 'کوئی اندراج نہیں ملا برائے',
      duringPeriod: 'مدت',
      to: 'تا',
      allParties: 'تمام پارٹیاں',
    };
  }
  return {
    title: 'Bills Aging',
    combinedTitle: 'Combined Bills Aging',
    totalOutstanding: 'Total outstanding',
    account: 'account',
    accountCode: 'Account Code',
    accountName: 'Account Name',
    city: 'City',
    accounts: 'accounts',
    family: 'family',
    families: 'families',
    billNumber: 'Bill #',
    billPercent: 'Bill %',
    billDate: 'Bill Date',
    billAmount: 'Bill Amount',
    received: 'Received',
    balance: 'Balance',
    daysStatus: 'Days Status',
    status: 'Status',
    clearedIn: 'Cleared in',
    overdueBy: 'Overdue by',
    openingBalance: 'Opening Balance',
    unallocatedReceipt: 'Unallocated Receipt',
    unallocatedReceipts: 'Unallocated Receipts',
    totalBills: 'Total Bills',
    outstanding: 'Outstanding',
    tiers: 'Tiers',
    bill: 'Bill',
    showBillLines: 'Show bill lines',
    hideBillLines: 'Hide bill lines',
    loadingLines: 'Loading lines…',
    item: 'Item',
    qty: 'Qty',
    price: 'Price',
    disc: 'Disc',
    amount: 'Amount',
    subtotal: 'Subtotal',
    extraDiscount: 'Extra discount',
    shipping: 'Shipping',
    head: 'Head',
    tierBreakdown: 'Tier Breakdown',
    total: 'Total',
    totalBalance: 'Total Balance',
    byHead: 'By Head',
    reportFor: 'for',
    onDate: 'on',
    noAccountsForCustomers: 'No accounts found for the selected customers.',
    noAccountsForHead: 'No accounts found for this head.',
    selectCustomers: 'Search and select customers to see their combined aging.',
    noEntriesFor: 'No entries found for',
    duringPeriod: 'during period',
    to: 'to',
    allParties: 'All parties',
  };
};

/** calendar duration in the report language; English keeps the shared formatter wording */
export const formatLocalizedDaysDuration = (
  months: number,
  remainingDays: number,
  language: BillsAgingLanguage = 'en',
): string => {
  const safeMonths = Math.max(0, Math.trunc(months));
  const safeDays = Math.max(0, Math.trunc(remainingDays));
  if (language !== 'ur') {
    if (safeMonths === 0) return `${safeDays} day${safeDays === 1 ? '' : 's'}`;
    const monthsPart = `${safeMonths} month${safeMonths === 1 ? '' : 's'}`;
    if (safeDays === 0) return monthsPart;
    return `${monthsPart} ${safeDays} day${safeDays === 1 ? '' : 's'}`;
  }
  if (safeMonths === 0) return `${safeDays} دن`;
  const monthsPart = `${safeMonths} ${safeMonths === 1 ? 'مہینہ' : 'مہینے'}`;
  if (safeDays === 0) return monthsPart;
  return `${monthsPart} ${safeDays} دن`;
};

export const agingStatusText = (
  status: {
    isFullyPaid: boolean;
    months: number;
    remainingDays: number;
  },
  language: BillsAgingLanguage = 'en',
  multiline = false,
): string => {
  const labels = billsAgingLabels(language);
  const duration = formatLocalizedDaysDuration(
    status.months,
    status.remainingDays,
    language,
  );
  const prefix = status.isFullyPaid ? labels.clearedIn : labels.overdueBy;
  // urdu puts the duration first: "2 مہینے میں ادا"
  if (language === 'ur') {
    return multiline ? `${duration}\n${prefix}` : `${duration} ${prefix}`;
  }
  return multiline ? `${prefix}\n${duration}` : `${prefix} ${duration}`;
};

export const localizedAgingBillNumber = (
  billNumber: string,
  language: BillsAgingLanguage = 'en',
): string => {
  if (language !== 'ur') return billNumber;
  const labels = billsAgingLabels(language);
  if (billNumber === 'Opening Balance') return labels.openingBalance;
  if (billNumber === 'Unallocated Receipt') return labels.unallocatedReceipt;
  return billNumber;
};

const trimmed = (value: string | null | undefined): string =>
  (value ?? '').trim();

export const displayAgingAccountName = (
  account: { accountName: string; accountNameUrdu?: string | null },
  language: BillsAgingLanguage = 'en',
): string => {
  if (language === 'ur') {
    const urdu = trimmed(account.accountNameUrdu);
    if (urdu) return urdu;
  }
  return account.accountName;
};

export const displayAgingCity = (
  account: { city?: string | null; cityUrdu?: string | null },
  language: BillsAgingLanguage = 'en',
): string => {
  if (language === 'ur') {
    const urdu = trimmed(account.cityUrdu);
    if (urdu) return urdu;
  }
  return trimmed(account.city);
};

/** repeated city on the next print/export row, matching the collection sheet */
export const REPEATED_CITY = '//';

export const markRepeatedAgingCities = (
  rows: Array<{
    city?: string | null;
    cityUrdu?: string | null;
    cityDisplay?: string;
  }>,
  language: BillsAgingLanguage = 'en',
): void => {
  let previous = '';
  rows.forEach((row) => {
    const city = displayAgingCity(
      { city: row.city, cityUrdu: row.cityUrdu },
      language,
    );
    row.cityDisplay =
      city.length > 0 && city === previous ? REPEATED_CITY : city;
    previous = city;
  });
};

export const displayAgingHeadName = (
  headName: string | undefined,
  headNameUrdu: string | null | undefined,
  language: BillsAgingLanguage = 'en',
): string => {
  if (language === 'ur') {
    const urdu = trimmed(headNameUrdu);
    if (urdu) return urdu;
  }
  return headName ?? '';
};
