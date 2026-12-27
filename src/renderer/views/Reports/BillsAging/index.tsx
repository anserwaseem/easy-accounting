import React, { useMemo, useState, useCallback } from 'react';
import { format } from 'date-fns';
import { uniq } from 'lodash';
import { Button } from 'renderer/shad/ui/button';
import { Download, Printer, SlidersHorizontal, RefreshCw } from 'lucide-react';
import {
  cn,
  getFormattedCurrencyInt,
  getFixedNumber,
} from 'renderer/lib/utils';
import {
  loadIncludeCheques,
  saveIncludeCheques,
  usePendingChequeHeldOverlay,
} from '@/renderer/hooks/usePendingChequeHeldOverlay';
import type {
  BillsAgingAccount,
  BillItem,
  BillsAging,
  BillsAgingRow,
} from './types';
import { applyPendingChequesToAccounts } from './applyPendingChequesToAging';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'renderer/shad/ui/select';
import { Checkbox } from 'renderer/shad/ui/checkbox';
import { Label } from 'renderer/shad/ui/label';
import { Separator } from '@/renderer/shad/ui/separator';
import {
  formatJournalDiscountLabel,
  profilePercentFromJournalLabel,
} from '@/lib/journalDiscountLabel';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/renderer/shad/ui/sheet';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from 'renderer/shad/ui/popover';
import {
  DateRange,
  DateRangePickerWithPresets,
} from 'renderer/shad/ui/datePicker';
import { ReportLayout } from 'renderer/components/ReportLayout';
import {
  FamilyModePanel,
  FamilyModeTabs,
} from 'renderer/components/FamilyModeTabs';
import {
  exportReportToExcel,
  type ReportExportPayload,
} from 'renderer/lib/reportExport';
import { toast } from 'renderer/shad/ui/use-toast';
import VirtualMultiSelect from 'renderer/components/VirtualMultiSelect';
import {
  buildPartyTypingContext,
  getHeaderTypedSuffixFromCode,
  isTypedPartyAccount,
} from 'renderer/views/NewInvoice/lib/partyAccountTyping';
import {
  clusterAccountsByFamily,
  sortAccountFamiliesByLabel,
  sortAccountsKeepingFamiliesTogether,
} from '@/renderer/lib/accountFamilySort';
import { formatLocalizedDisplayDate } from '@/lib/displayDate';
import { ReportColumnsMenu } from '@/renderer/components/ReportColumnsMenu';
import { useReportColumnVisibility } from '@/renderer/hooks/useReportColumnVisibility';
import {
  useBillsAging,
  ALL_PARTIES_HEAD,
  type PartyOption,
} from './useBillsAging';
import { EmptyState, LoadingState, printStyles } from '../components';
import { BillsAgingTables } from './BillsAgingTables';
import {
  BillsAgingPrintTable,
  buildBillsAgingRows,
} from './BillsAgingPrintTable';
import { printBillsAgingIframe } from './printBillsAging';
import { withBillsSubset } from './accountTotals';
import { combineFamilyAging } from './combineFamilyAging';
import {
  agingStatusText,
  billsAgingLabels,
  type BillsAgingLanguage,
} from './billsAgingLabels';
import { localizedLabel } from '@/lib/localizedLabel';

type BillsAgingExportRow = {
  accountCode?: number | string;
  accountName?: string;
  city?: string;
  headName?: string;
  billNumber: string;
  tierBreakdown?: string;
  billDate: string;
  billPercentage: number | string;
  balance: number;
  daysStatus?: string;
};

interface BillsAgingExportOptions {
  hideZero: boolean;
  hideStatus: boolean;
  selectedHead: string;
  startDate?: Date;
  selectedDate?: Date;
  visibleColumns?: ReadonlySet<string>;
  familyMode?: boolean;
  language?: BillsAgingLanguage;
}

export const buildBillsAgingExportPayload = (
  billsAgingData: BillsAging,
  options: BillsAgingExportOptions,
): ReportExportPayload<BillsAgingExportRow> => {
  const {
    hideZero,
    hideStatus,
    selectedHead,
    visibleColumns,
    familyMode = false,
    language = 'en',
  } = options;
  let { startDate, selectedDate } = options;
  const labels = billsAgingLabels(language);
  if (
    startDate &&
    selectedDate &&
    startDate.getTime() > selectedDate.getTime()
  ) {
    [startDate, selectedDate] = [selectedDate, startDate];
  }
  if (!startDate) startDate = selectedDate ?? new Date();
  if (!selectedDate) selectedDate = startDate;

  const rowsBase: BillsAgingRow[] = buildBillsAgingRows(
    billsAgingData,
    hideZero,
    language,
  );

  // all-parties exports carry the agent head so the per-agent split stays
  // readable — but only when the selection actually spans more than one head;
  // a single-head selection needs no Head column
  const distinctHeads = new Set(
    rowsBase.map((row) => row.headName).filter(Boolean),
  );
  const showHeadNames =
    selectedHead === ALL_PARTIES_HEAD && distinctHeads.size > 1;

  const rows: BillsAgingExportRow[] = rowsBase.map((row) => {
    let daysStatusText = '';
    if (!hideStatus && row.daysStatus) {
      daysStatusText = agingStatusText(row.daysStatus, language);
    }

    return {
      accountCode: row.accountCode,
      accountName: localizedLabel(
        language,
        row.accountName,
        row.accountNameUrdu,
      ),
      city: row.cityDisplay ?? localizedLabel(language, row.city, row.cityUrdu),
      headName: showHeadNames
        ? localizedLabel(language, row.headName, row.headNameUrdu)
        : undefined,
      billNumber: row.billNumber,
      tierBreakdown: row.tierBreakdown,
      billDate:
        row.billDate === '-'
          ? '-'
          : formatLocalizedDisplayDate(row.billDate, language),
      billPercentage: formatJournalDiscountLabel(row.billPercentage),
      balance: row.balance,
      daysStatus: daysStatusText,
    };
  });

  const columns: ReportExportPayload<BillsAgingExportRow>['columns'] = [
    {
      key: 'accountCode',
      header: labels.accountCode,
      format: 'string',
      width: 18,
    },
    {
      key: 'accountName',
      header: labels.accountName,
      format: 'string',
      width: 28,
      ...(language === 'ur' ? { readingOrder: 'rtl' as const } : {}),
    },
    {
      key: 'city',
      header: labels.city,
      format: 'string',
      width: 16,
      ...(language === 'ur'
        ? { readingOrder: 'rtl' as const, horizontal: 'right' as const }
        : {}),
    },
    ...(showHeadNames
      ? ([
          {
            key: 'headName',
            header: labels.head,
            format: 'string',
            width: 20,
          },
        ] as ReportExportPayload<BillsAgingExportRow>['columns'])
      : []),
    {
      key: 'billNumber',
      header: labels.billNumber,
      format: 'string',
      width: 14,
    },
    ...(familyMode
      ? ([
          {
            key: 'tierBreakdown',
            header: labels.tierBreakdown,
            format: 'string',
            width: 28,
          },
        ] as ReportExportPayload<BillsAgingExportRow>['columns'])
      : []),
    {
      key: 'billDate',
      header: labels.billDate,
      format: 'string',
      width: 12,
      // ltr cells reorder "1 دسمبر 2026" to "1 2026 دسمبر"; rtl matches print
      ...(language === 'ur' ? { readingOrder: 'rtl' as const } : {}),
    },
    { key: 'billPercentage', header: '%', format: 'string', width: 8 },
    { key: 'balance', header: labels.balance, format: 'currency', width: 14 },
  ];

  if (!hideStatus) {
    columns.push({
      key: 'daysStatus',
      header: labels.daysStatus,
      format: 'string',
      width: 18,
      // same mixed Urdu/digit reorder as the date column
      ...(language === 'ur' ? { readingOrder: 'rtl' as const } : {}),
    });
  }

  const vc =
    visibleColumns ??
    new Set([
      'accountCode',
      'accountName',
      'city',
      'headName',
      'billNumber',
      'tierBreakdown',
      'billDate',
      'billPercentage',
      'balance',
      'daysStatus',
    ]);
  const visibleColumnsList = columns.filter((column) =>
    vc.has(String(column.key)),
  );

  const title = familyMode ? labels.combinedTitle : labels.title;
  const exportHead =
    selectedHead === ALL_PARTIES_HEAD ? labels.allParties : selectedHead;
  const subtitle =
    language === 'ur'
      ? `${title} ${labels.reportFor} ${exportHead} ${
          labels.onDate
        } ${formatLocalizedDisplayDate(selectedDate as Date, language)}`
      : `${
          familyMode ? 'Combined report' : 'Report'
        } for ${selectedHead} on ${formatLocalizedDisplayDate(
          selectedDate as Date,
          language,
        )}`;

  // sum of the Balance column so Excel gets an auto-sum total row
  const totalBalance = rows.reduce((sum, row) => sum + (row.balance ?? 0), 0);
  const labelColumn = visibleColumnsList.find(
    (column) => String(column.key) !== 'balance',
  );
  const footerRow: Partial<BillsAgingExportRow> = { balance: totalBalance };
  if (labelColumn) {
    (footerRow as Record<string, unknown>)[String(labelColumn.key)] =
      labels.total;
  }

  return {
    title,
    subtitle,
    sheetName: title,
    suggestedFileName: `${
      familyMode ? 'Combined_' : ''
    }Bills_Aging_${selectedHead.replace(/\s+/g, '_')}_${format(
      startDate as Date,
      'yyyy-MM-dd',
    )}_${format(selectedDate as Date, 'yyyy-MM-dd')}.xlsx`,
    columns:
      visibleColumnsList as ReportExportPayload<BillsAgingExportRow>['columns'],
    rows,
    footerRow,
  };
};

const BillsAgingPage = () => {
  const {
    selectedHead,
    isAllParties,
    startDate,
    selectedDate,
    charts,
    allAccounts,
    itemTypes,
    billsAging,
    isLoading,
    handleHeadChange,
    handleStartDateChange,
    handleDateChange,
    refreshData,
    infoMessage,
    selectedCustomerIds,
    expandedSelectedCustomerIds,
    handleCustomerFilterChange,
    familyMode,
    handleFamilyModeChange,
    language,
    handleLanguageChange,
    allPartiesOptions,
  } = useBillsAging();
  const labels = billsAgingLabels(language);

  const [hideAllFilters, setHideAllFilters] = useState(false);
  const [hideZeroRows, setHideZeroRows] = useState(false);
  const [hideStatus, setHideStatus] = useState(false);
  const [hideNonPositiveOutstanding, setHideNonPositiveOutstanding] =
    useState(false);
  const [includeCheques, setIncludeCheques] = useState(() =>
    loadIncludeCheques('billsAging'),
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The phone's filter sheet: the same controls as the inline toolbar,
  // in a sheet that can be dismissed with a swipe.
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // overdue follow-up filters
  const [accountTypeFilter, setAccountTypeFilter] = useState<string>('all');
  const [agePreset, setAgePreset] = useState<string>('all');
  const [customDays, setCustomDays] = useState<string>('');
  const [discountPreset, setDiscountPreset] = useState<string>('all');
  const [customDiscount, setCustomDiscount] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('code');

  // build typing context for account variant filtering
  const typingContext = useMemo(() => {
    return buildPartyTypingContext(
      billsAging.accounts.map((a) => ({
        code: a.accountCode,
        name: a.accountName,
      })),
      itemTypes.map((t) => t.name),
    );
  }, [billsAging.accounts, itemTypes]);

  const getAccountTypeInfo = useCallback(
    (acc: { accountCode?: string | number; accountName?: string }) => {
      return getHeaderTypedSuffixFromCode(
        { code: acc.accountCode },
        typingContext,
      );
    },
    [typingContext],
  );

  const minDaysThreshold = useMemo(() => {
    if (agePreset === 'all') return 0;
    if (agePreset === 'custom') {
      const num = Number(customDays);
      return Number.isFinite(num) && num > 0 ? num : 0;
    }
    return Number(agePreset) || 0;
  }, [agePreset, customDays]);

  const discountFilterFn = useCallback(
    (bill: BillItem) => {
      if (discountPreset === 'all') return true;

      const targetMin =
        discountPreset === 'custom'
          ? Number(customDiscount)
          : Number(discountPreset);
      if (!Number.isFinite(targetMin)) return true;
      const percentages =
        bill.tierDiscounts ??
        [profilePercentFromJournalLabel(bill.billPercentage)].filter(
          (percentage): percentage is number => percentage !== null,
        );
      return percentages.some((percentage) => percentage >= targetMin);
    },
    [discountPreset, customDiscount],
  );

  // all-parties searches the whole account pool (so a report need not be computed
  // first); a specific head keeps offering the accounts in its computed report
  const customerOptions = useMemo<PartyOption[]>(
    () =>
      isAllParties
        ? allPartiesOptions
        : billsAging.accounts.map((acc) => ({
            id: acc.accountId,
            name: acc.accountName,
            code: acc.accountCode,
          })),
    [isAllParties, allPartiesOptions, billsAging.accounts],
  );

  // same shop names recur across heads/cities, so all-parties labels carry
  // name + code + agent head to keep the options distinguishable
  const renderPartyOption = useCallback(
    (item: PartyOption) => (
      <div>
        <h2>
          {item.name}
          {item.code ? ` (${item.code})` : ''}
        </h2>
        {item.headName && (
          <p className="text-xs text-slate-400">{item.headName}</p>
        )}
      </div>
    ),
    [],
  );

  // Check how many filters are applied ('hide all' is just a shortcut for the toggles)
  const activeFilterCount =
    (hideZeroRows ? 1 : 0) +
    (hideStatus ? 1 : 0) +
    (hideNonPositiveOutstanding ? 1 : 0) +
    (includeCheques ? 1 : 0) +
    (selectedCustomerIds.length > 0 ? 1 : 0) +
    (!familyMode && accountTypeFilter !== 'all' ? 1 : 0) +
    (agePreset !== 'all' ? 1 : 0) +
    (discountPreset !== 'all' ? 1 : 0) +
    (sortBy !== 'code' ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0;

  const handlePrint = () => {
    printBillsAgingIframe();
  };

  const reportAccounts = useMemo(
    () =>
      familyMode
        ? combineFamilyAging(
            billsAging.accounts,
            itemTypes.map((itemType) => itemType.name),
            selectedDate,
            allAccounts,
          )
        : billsAging.accounts,
    [allAccounts, billsAging.accounts, familyMode, itemTypes, selectedDate],
  );

  const changeFamilyMode = (enabled: boolean) => {
    if (enabled) setAccountTypeFilter('all');
    handleFamilyModeChange(enabled);
  };

  const visibleAccounts = useMemo(() => {
    let filtered = reportAccounts;

    // filter by selected customers
    if (expandedSelectedCustomerIds.length > 0) {
      filtered = filtered.filter((acc) =>
        expandedSelectedCustomerIds.includes(acc.accountId),
      );
    }

    // filter by account variant / item type
    if (!familyMode && accountTypeFilter !== 'all') {
      if (accountTypeFilter === 'main') {
        filtered = filtered.filter(
          (acc) => !getAccountTypeInfo(acc).headerIsTyped,
        );
      } else {
        filtered = filtered.filter((acc) => {
          const info = getAccountTypeInfo(acc);
          return (
            info.headerIsTyped &&
            info.headerSuffix.toLowerCase() === accountTypeFilter.toLowerCase()
          );
        });
      }
    }

    // filter by non-positive outstanding
    if (hideNonPositiveOutstanding) {
      filtered = filtered.filter(
        (acc) =>
          getFixedNumber(acc.totalOutstanding - acc.totalUnallocated, 0) > 0,
      );
    }

    // filter bills within each account by overdue days and discount %
    const isOverdueFiltered = minDaysThreshold > 0;
    const isDiscountFiltered = discountPreset !== 'all';

    if (isOverdueFiltered || isDiscountFiltered) {
      // bill subset changes → recompute totalOutstanding (and bill/received
      // sums). leaving the old account totals made the header / card show
      // full-account debt while the table + Excel only summed the filtered
      // bills (e.g. Custom Days 210: UI 3.25M vs export 2.94M).
      filtered = filtered
        .map((acc) => {
          const matchingBills = acc.bills.filter((bill) => {
            if (isOverdueFiltered) {
              if (bill.daysStatus.isFullyPaid) return false;
              if (bill.daysStatus.days < minDaysThreshold) return false;
            }
            if (isDiscountFiltered) {
              if (!discountFilterFn(bill)) return false;
            }
            return true;
          });

          return withBillsSubset(acc, matchingBills);
        })
        .filter((acc) => acc.bills.length > 0);
    }

    // sort visible accounts — keep tiered families contiguous under every mode
    const itemTypeNames = itemTypes.map((t) => t.name);
    const withNameCode = filtered.map((acc) => ({
      ...acc,
      name: acc.accountName,
      code: acc.accountCode,
    }));

    if (sortBy === 'due_desc' || sortBy === 'due_asc') {
      return sortAccountsKeepingFamiliesTogether(
        withNameCode,
        itemTypeNames,
        (acc) => acc.totalOutstanding - (acc.totalUnallocated || 0),
        {
          familyMetric: sortBy === 'due_desc' ? 'max' : 'min',
          direction: sortBy === 'due_desc' ? 'desc' : 'asc',
        },
      );
    }

    if (sortBy === 'overdue_desc') {
      return sortAccountsKeepingFamiliesTogether(
        withNameCode,
        itemTypeNames,
        (acc) => {
          const unpaid = acc.bills.filter(
            (bill) => !bill.daysStatus.isFullyPaid,
          );
          if (unpaid.length === 0) return 0;
          return Math.max(...unpaid.map((bill) => bill.daysStatus.days));
        },
        { familyMetric: 'max', direction: 'desc' },
      );
    }

    if (sortBy === 'discount_desc') {
      return sortAccountsKeepingFamiliesTogether(
        withNameCode,
        itemTypeNames,
        (acc) => {
          if (acc.bills.length === 0) return 0;
          return Math.max(
            ...acc.bills.map(
              (bill) =>
                profilePercentFromJournalLabel(bill.billPercentage) ?? 0,
            ),
          );
        },
        { familyMetric: 'max', direction: 'desc' },
      );
    }

    if (sortBy === 'name_asc') {
      return sortAccountFamiliesByLabel(
        withNameCode,
        itemTypeNames,
        (members) => {
          const base = members.find(
            (member) => !isTypedPartyAccount(member, typingContext),
          );
          const member = base ?? members[0];
          return member
            ? localizedLabel(
                language,
                member.accountName,
                member.accountNameUrdu,
              )
            : '';
        },
        'asc',
      );
    }

    if (sortBy === 'city_asc') {
      return sortAccountFamiliesByLabel(
        withNameCode,
        itemTypeNames,
        (members) => {
          const base = members.find(
            (member) => !isTypedPartyAccount(member, typingContext),
          );
          const member = base ?? members[0];
          const city = member
            ? localizedLabel(language, member.city, member.cityUrdu)
            : '';
          // empty cities sort after named ones
          return city || '\uffff';
        },
        'asc',
        // urdu city names need urdu collation; english keeps the default locale
        language === 'ur' ? 'ur' : undefined,
      );
    }

    // default / code: base then tiers by account code
    return clusterAccountsByFamily(withNameCode, itemTypeNames);
  }, [
    reportAccounts,
    expandedSelectedCustomerIds,
    familyMode,
    accountTypeFilter,
    getAccountTypeInfo,
    hideNonPositiveOutstanding,
    minDaysThreshold,
    discountPreset,
    discountFilterFn,
    sortBy,
    itemTypes,
    typingContext,
    language,
  ]);

  const billsAgingColumnSpecs = useMemo(
    () => [
      { id: 'accountCode', label: 'Account Code' },
      { id: 'accountName', label: 'Account Name' },
      { id: 'city', label: 'City' },
      { id: 'headName', label: 'Head' },
      { id: 'billNumber', label: 'Bill #' },
      { id: 'tierBreakdown', label: 'Tier Breakdown' },
      { id: 'billDate', label: 'Bill Date' },
      { id: 'billPercentage', label: '%' },
      { id: 'balance', label: 'Balance' },
      { id: 'daysStatus', label: 'Days Status' },
    ],
    [],
  );
  const billsAgingColumnIds = useMemo(
    () => billsAgingColumnSpecs.map((column) => column.id),
    [billsAgingColumnSpecs],
  );
  const columnVisibility = useReportColumnVisibility(
    'bills-aging',
    billsAgingColumnIds,
  );
  const visibleBillsAgingColumns = columnVisibility.included;

  // head tags (screen + print) only earn their place when the selection spans
  // more than one head; a single-head selection reads simpler without them
  const selectionSpansHeads = useMemo(
    () =>
      isAllParties &&
      new Set(visibleAccounts.map((acc) => acc.headName || 'Other')).size > 1,
    [isAllParties, visibleAccounts],
  );

  const overlayAccountIds = useMemo(
    () =>
      uniq(
        visibleAccounts.flatMap((acc) =>
          acc.memberAccountIds?.length ? acc.memberAccountIds : [acc.accountId],
        ),
      ),
    [visibleAccounts],
  );
  const { heldFor, cheques: pendingCheques } = usePendingChequeHeldOverlay(
    overlayAccountIds,
    includeCheques,
  );

  // cash aging + optional due-date FIFO cheque steps under Received
  const displayAccounts = useMemo(
    () =>
      includeCheques
        ? applyPendingChequesToAccounts(visibleAccounts, pendingCheques)
        : visibleAccounts,
    [includeCheques, visibleAccounts, pendingCheques],
  );

  const canExport = !isLoading && visibleAccounts.length > 0;

  const handleExportExcel = useCallback(() => {
    try {
      const payload = buildBillsAgingExportPayload(
        {
          ...billsAging,
          accounts: displayAccounts,
        },
        {
          hideZero: hideZeroRows,
          hideStatus,
          selectedHead,
          startDate,
          selectedDate,
          visibleColumns: visibleBillsAgingColumns,
          familyMode,
          language,
        },
      );
      exportReportToExcel(payload);
      toast({
        title: 'Success',
        description: 'Bills aging exported to Excel.',
        variant: 'success',
      });
    } catch (error) {
      console.error('Export error:', error);
      toast({
        title: 'Error',
        description: 'Failed to export bills aging to Excel.',
        variant: 'destructive',
      });
    }
  }, [
    billsAging,
    displayAccounts,
    hideZeroRows,
    hideStatus,
    selectedHead,
    startDate,
    selectedDate,
    visibleBillsAgingColumns,
    familyMode,
    language,
  ]);

  const heldForAccount = useCallback(
    (account: BillsAgingAccount) =>
      heldFor(
        account.memberAccountIds?.length
          ? account.memberAccountIds
          : [account.accountId],
        account.accountId,
      ),
    [heldFor],
  );

  const tableProps = useMemo(
    () => ({
      billsAging: {
        ...billsAging,
        accounts: displayAccounts,
      },
      hideZeroRows,
      hideStatus,
      // on screen the head is always useful context under All parties;
      // print/export apply the spans-more-than-one-head rule instead
      showHeadNames: isAllParties,
      includeCheques,
      heldForAccount,
      language,
    }),
    [
      billsAging,
      displayAccounts,
      hideZeroRows,
      hideStatus,
      isAllParties,
      includeCheques,
      heldForAccount,
      language,
    ],
  );

  // all-parties scope: outstanding per agent head, shown when the current
  // selection spans more than one head so the per-agent split stays visible
  const headSubtotals = useMemo(() => {
    if (!isAllParties) return [];
    const totals = new Map<string, number>();
    visibleAccounts.forEach((acc) => {
      const head = acc.headName || 'Other';
      totals.set(
        head,
        (totals.get(head) ?? 0) + (acc.totalOutstanding - acc.totalUnallocated),
      );
    });
    return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [isAllParties, visibleAccounts]);

  // Calculate total for header display
  const totalOutstanding = visibleAccounts.reduce(
    (sum, acc) => sum + (acc.totalOutstanding - acc.totalUnallocated),
    0,
  );
  const totalChequesHeld = includeCheques
    ? visibleAccounts.reduce(
        (sum, acc) => sum + heldForAccount(acc).heldAmount,
        0,
      )
    : 0;
  const totalColor =
    getFixedNumber(
      visibleAccounts.reduce(
        (sum, acc) =>
          sum + (acc.totalOutstanding - (acc.totalUnallocated || 0)),
        0,
      ),
      0,
    ) <= 0
      ? 'text-green-600'
      : 'text-red-600';

  return (
    <ReportLayout
      className="family-mode-folder"
      printStyles={printStyles}
      headerClassName="overflow-visible border-b-0"
      bodyClassName={
        visibleAccounts.length > 10
          ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
          : undefined
      }
      header={
        <div className="flex flex-col">
          <div className="flex flex-col gap-2.5 pb-2">
            {/* Header row: title, the key figure, the action buttons and
                the Filters button all on one row on a wide screen, so the
                report gets more room below. On a phone they still wrap. */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="title-new truncate">
                  {familyMode ? labels.combinedTitle : labels.title}
                </h1>
                <div className="flex rounded-md border">
                  <Button
                    type="button"
                    size="sm"
                    variant={language === 'en' ? 'default' : 'ghost'}
                    className={cn(
                      'rounded-r-none',
                      language === 'en' && 'pointer-events-none',
                    )}
                    onClick={() => handleLanguageChange('en')}
                  >
                    Eng
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={language === 'ur' ? 'default' : 'ghost'}
                    className={cn(
                      'rounded-l-none',
                      language === 'ur' && 'pointer-events-none',
                    )}
                    onClick={() => handleLanguageChange('ur')}
                  >
                    اردو
                  </Button>
                </div>
                {!isLoading && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground border">
                    {visibleAccounts.length}{' '}
                    {familyMode
                      ? visibleAccounts.length === 1
                        ? labels.family
                        : labels.families
                      : visibleAccounts.length === 1
                      ? labels.account
                      : labels.accounts}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {!isLoading && visibleAccounts.length > 0 && (
                  // The label sat beside the figure and took the room the
                  // figure needed, so the total was cut off. It is now
                  // its own line above it.
                  <div className="flex min-w-0 flex-wrap items-stretch gap-2">
                    <div className="flex min-w-0 flex-col rounded-lg border bg-card/80 px-2.5 py-1.5">
                      <span className="text-[10px] font-semibold leading-tight tracking-normal text-muted-foreground">
                        {labels.totalOutstanding}
                      </span>
                      <span
                        className={`mt-0.5 text-[15px] font-semibold leading-tight tabular-nums ${totalColor}`}
                      >
                        {getFormattedCurrencyInt(totalOutstanding, {
                          withoutCurrency: true,
                        })}
                      </span>
                    </div>
                    {includeCheques ? (
                      <>
                        <div className="flex min-w-0 flex-col rounded-lg border bg-card/80 px-2.5 py-1.5">
                          <span className="text-[10px] font-semibold leading-tight tracking-normal text-muted-foreground">
                            Cheques held
                          </span>
                          <span className="mt-0.5 text-[15px] font-semibold leading-tight tabular-nums">
                            {getFormattedCurrencyInt(totalChequesHeld, {
                              withoutCurrency: true,
                            })}
                          </span>
                        </div>
                        <div className="flex min-w-0 flex-col rounded-lg border bg-card/80 px-2.5 py-1.5">
                          <span className="text-[10px] font-semibold leading-tight tracking-normal text-muted-foreground">
                            Net after cheques
                          </span>
                          <span className="mt-0.5 text-[15px] font-semibold leading-tight tabular-nums">
                            {getFormattedCurrencyInt(
                              totalOutstanding - totalChequesHeld,
                              { withoutCurrency: true },
                            )}
                          </span>
                        </div>
                      </>
                    ) : null}
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={refreshData}
                    title="Refresh Data"
                    disabled={isLoading}
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                    />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleExportExcel}
                    title="Export Bills Aging"
                    disabled={canExport === false}
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handlePrint}
                    title="Print Bills Aging"
                  >
                    <Printer className="h-4 w-4" />
                  </Button>
                  <ReportColumnsMenu
                    columns={billsAgingColumnSpecs}
                    included={columnVisibility.included}
                    onToggle={columnVisibility.toggle}
                    onToggleAll={columnVisibility.toggleAll}
                  />
                </div>

                {/* The Filters button travels with the title: both are about
                  what the report shows. On a phone it opens the sheet
                  below; on a wide screen it opens the popover. */}
                <div className="sm:hidden">
                  <Sheet
                    open={mobileFiltersOpen}
                    onOpenChange={setMobileFiltersOpen}
                  >
                    <SheetTrigger asChild>
                      <Button variant="outline" className="gap-2">
                        <SlidersHorizontal className="h-4 w-4" />
                        Filters
                        {activeFilterCount > 0 ? (
                          <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                            {activeFilterCount}
                          </span>
                        ) : null}
                      </Button>
                    </SheetTrigger>
                  </Sheet>
                </div>
                {/* On a phone the sheet below carries every control, so
                    this button is hidden there — two "Filters" buttons
                    on one screen is a trap. */}
                <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant={hasActiveFilters ? 'secondary' : 'outline'}
                      className="hidden gap-2 sm:inline-flex"
                      aria-expanded={filtersOpen}
                      title="Filters"
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      Filters
                      {activeFilterCount > 0 && (
                        <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                          {activeFilterCount}
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-60">
                    <div className="flex flex-col gap-3 py-1">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Checkbox
                          id="toggle-hide-all"
                          checked={hideAllFilters}
                          onCheckedChange={(v) => {
                            const next = Boolean(v);
                            setHideAllFilters(next);
                            setHideStatus(next);
                            setHideZeroRows(next);
                            setHideNonPositiveOutstanding(next);
                          }}
                        />
                        <Label
                          htmlFor="toggle-hide-all"
                          className="font-medium cursor-pointer"
                        >
                          Hide all
                        </Label>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Checkbox
                          id="toggle-include-cheques"
                          checked={includeCheques}
                          onCheckedChange={(v) => {
                            const next = Boolean(v);
                            setIncludeCheques(next);
                            saveIncludeCheques('billsAging', next);
                          }}
                        />
                        <Label
                          htmlFor="toggle-include-cheques"
                          className="cursor-pointer"
                        >
                          Include cheques
                        </Label>
                      </div>
                      <Separator />
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Checkbox
                          id="toggle-hide-status"
                          checked={hideStatus}
                          onCheckedChange={(v) => {
                            const next = Boolean(v);
                            const nextHideAllFilters =
                              next &&
                              hideZeroRows &&
                              hideNonPositiveOutstanding;
                            setHideStatus(next);
                            setHideAllFilters(nextHideAllFilters);
                          }}
                        />
                        <Label
                          htmlFor="toggle-hide-status"
                          className="cursor-pointer"
                        >
                          Hide status
                        </Label>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Checkbox
                          id="toggle-hide-zero"
                          checked={hideZeroRows}
                          onCheckedChange={(v) => {
                            const next = Boolean(v);
                            const nextHideAllFilters =
                              hideStatus && next && hideNonPositiveOutstanding;
                            setHideZeroRows(next);
                            setHideAllFilters(nextHideAllFilters);
                          }}
                        />
                        <Label
                          htmlFor="toggle-hide-zero"
                          className="cursor-pointer"
                        >
                          Hide settled bills
                        </Label>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Checkbox
                          id="toggle-hide-negative"
                          checked={hideNonPositiveOutstanding}
                          onCheckedChange={(v) => {
                            const next = Boolean(v);
                            const nextHideAllFilters =
                              hideStatus && hideZeroRows && next;
                            setHideNonPositiveOutstanding(next);
                            setHideAllFilters(nextHideAllFilters);
                          }}
                        />
                        <Label
                          htmlFor="toggle-hide-negative"
                          className="cursor-pointer"
                        >
                          Hide settled accounts
                        </Label>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Row 3: the filter controls, inline on a wide screen. On a
              phone they live in the Filters sheet instead — a row of
              seven controls each took a full row and pushed the report's
              own content below the fold. */}
            <div className="hidden pt-1 sm:flex sm:flex-wrap sm:items-center sm:gap-1">
              <VirtualMultiSelect
                options={customerOptions}
                value={selectedCustomerIds}
                onChange={(ids) =>
                  handleCustomerFilterChange(ids.map((id) => Number(id)))
                }
                placeholder="All customers"
                searchPlaceholder="Search customers..."
                searchFields={
                  isAllParties ? ['name', 'code', 'headName'] : undefined
                }
                renderSelectItem={isAllParties ? renderPartyOption : undefined}
                disabled={!customerOptions.length}
              />
              <Select value={selectedHead} onValueChange={handleHeadChange}>
                <SelectTrigger className="w-full sm:w-[170px]">
                  <SelectValue placeholder="Select head" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_PARTIES_HEAD}>
                    {ALL_PARTIES_HEAD}
                  </SelectItem>
                  {charts.map((chart) => (
                    <SelectItem key={chart.id} value={chart.name}>
                      {chart.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={familyMode ? 'all' : accountTypeFilter}
                onValueChange={setAccountTypeFilter}
              >
                <SelectTrigger
                  className="w-full sm:w-[155px]"
                  disabled={familyMode}
                >
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="main">Base</SelectItem>
                  {itemTypes.map((type) => (
                    <SelectItem key={type.id} value={type.name}>
                      Type {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1">
                <Select value={agePreset} onValueChange={setAgePreset}>
                  <SelectTrigger className="w-full sm:w-[135px]">
                    <SelectValue placeholder="Overdue Age" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Overdue</SelectItem>
                    <SelectItem value="30">&gt; 30 Days</SelectItem>
                    <SelectItem value="45">&gt; 45 Days</SelectItem>
                    <SelectItem value="60">&gt; 60 Days (2M)</SelectItem>
                    <SelectItem value="90">&gt; 90 Days (3M)</SelectItem>
                    <SelectItem value="180">&gt; 180 Days (6M)</SelectItem>
                    <SelectItem value="365">&gt; 1 Year</SelectItem>
                    <SelectItem value="custom">Custom Days</SelectItem>
                  </SelectContent>
                </Select>
                {agePreset === 'custom' && (
                  <input
                    type="number"
                    min="1"
                    placeholder="Days"
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)}
                    className="w-16 h-9 px-2 text-xs border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                )}
              </div>
              <div className="flex items-center gap-1">
                <Select
                  value={discountPreset}
                  onValueChange={setDiscountPreset}
                >
                  <SelectTrigger className="w-full sm:w-[130px]">
                    <SelectValue placeholder="Discount %" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Discounts</SelectItem>
                    <SelectItem value="15">≥ 15%</SelectItem>
                    <SelectItem value="20">≥ 20%</SelectItem>
                    <SelectItem value="22">≥ 22%</SelectItem>
                    <SelectItem value="25">≥ 25%</SelectItem>
                    <SelectItem value="28">≥ 28%</SelectItem>
                    <SelectItem value="30">≥ 30%</SelectItem>
                    <SelectItem value="custom">Custom %</SelectItem>
                  </SelectContent>
                </Select>
                {discountPreset === 'custom' && (
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="Min %"
                    value={customDiscount}
                    onChange={(e) => setCustomDiscount(e.target.value)}
                    className="w-16 h-9 px-2 text-xs border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                )}
              </div>
              <Select value={sortBy} onValueChange={setSortBy}>
                <SelectTrigger className="w-full sm:w-[155px]">
                  <SelectValue placeholder="Sort By" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="code">Code (Default)</SelectItem>
                  <SelectItem value="due_desc">Due: Highest First</SelectItem>
                  <SelectItem value="due_asc">Due: Lowest First</SelectItem>
                  <SelectItem value="overdue_desc">
                    Overdue: Oldest First
                  </SelectItem>
                  <SelectItem value="discount_desc">
                    Discount: Highest First
                  </SelectItem>
                  <SelectItem value="name_asc">Name (A–Z)</SelectItem>
                  <SelectItem value="city_asc">City (A–Z)</SelectItem>
                </SelectContent>
              </Select>
              <DateRangePickerWithPresets
                initialRange={{ from: startDate, to: selectedDate }}
                $onSelect={(range?: DateRange) => {
                  if (range?.from) handleStartDateChange(range.from);
                  if (range?.to) handleDateChange(range.to);
                }}
              />
            </div>

            {/* The same controls, in a sheet, for a phone. The trigger
              lives in the title's row (see the Sheet below). */}
            <div className="sm:hidden print:hidden">
              <Sheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
              >
                <SheetContent
                  side="bottom"
                  className="max-h-[85dvh] overflow-y-auto"
                >
                  <SheetHeader>
                    <SheetTitle>Filters</SheetTitle>
                  </SheetHeader>
                  <div className="flex flex-col gap-3 pb-6">
                    <div className="rounded-lg border p-3">
                      <p className="mb-2 text-sm font-medium">Show</p>
                      <div className="flex flex-col gap-2">
                        {/* The same four switches as the desktop popover,
                          with the same labels — an earlier version of
                          this sheet had three of them under different
                          names, so "Hide settled accounts" was simply
                          missing. */}
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Checkbox
                            id="toggle-hide-all-mobile"
                            checked={hideAllFilters}
                            onCheckedChange={(v) => {
                              const next = Boolean(v);
                              setHideAllFilters(next);
                              setHideStatus(next);
                              setHideZeroRows(next);
                              setHideNonPositiveOutstanding(next);
                            }}
                          />
                          <Label
                            htmlFor="toggle-hide-all-mobile"
                            className="cursor-pointer"
                          >
                            Hide all
                          </Label>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Checkbox
                            id="toggle-include-cheques-mobile"
                            checked={includeCheques}
                            onCheckedChange={(v) => {
                              const next = Boolean(v);
                              setIncludeCheques(next);
                              saveIncludeCheques('billsAging', next);
                            }}
                          />
                          <Label
                            htmlFor="toggle-include-cheques-mobile"
                            className="cursor-pointer"
                          >
                            Include cheques
                          </Label>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Checkbox
                            id="toggle-hide-status-mobile"
                            checked={hideStatus}
                            onCheckedChange={(v) => {
                              const next = Boolean(v);
                              const nextHideAllFilters =
                                next &&
                                hideZeroRows &&
                                hideNonPositiveOutstanding;
                              setHideStatus(next);
                              setHideAllFilters(nextHideAllFilters);
                            }}
                          />
                          <Label
                            htmlFor="toggle-hide-status-mobile"
                            className="cursor-pointer"
                          >
                            Hide status
                          </Label>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Checkbox
                            id="toggle-hide-zero-mobile"
                            checked={hideZeroRows}
                            onCheckedChange={(v) => {
                              const next = Boolean(v);
                              const nextHideAllFilters =
                                hideStatus &&
                                next &&
                                hideNonPositiveOutstanding;
                              setHideZeroRows(next);
                              setHideAllFilters(nextHideAllFilters);
                            }}
                          />
                          <Label
                            htmlFor="toggle-hide-zero-mobile"
                            className="cursor-pointer"
                          >
                            Hide settled bills
                          </Label>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Checkbox
                            id="toggle-hide-negative-mobile"
                            checked={hideNonPositiveOutstanding}
                            onCheckedChange={(v) => {
                              const next = Boolean(v);
                              const nextHideAllFilters =
                                hideStatus && hideZeroRows && next;
                              setHideNonPositiveOutstanding(next);
                              setHideAllFilters(nextHideAllFilters);
                            }}
                          />
                          <Label
                            htmlFor="toggle-hide-negative-mobile"
                            className="cursor-pointer"
                          >
                            Hide settled accounts
                          </Label>
                        </div>
                      </div>
                    </div>
                    <VirtualMultiSelect
                      options={customerOptions}
                      value={selectedCustomerIds}
                      onChange={(ids) =>
                        handleCustomerFilterChange(ids.map((id) => Number(id)))
                      }
                      placeholder="All customers"
                      searchPlaceholder="Search customers..."
                      searchFields={
                        isAllParties ? ['name', 'code', 'headName'] : undefined
                      }
                      renderSelectItem={
                        isAllParties ? renderPartyOption : undefined
                      }
                      disabled={!customerOptions.length}
                    />
                    <Select
                      value={selectedHead}
                      onValueChange={handleHeadChange}
                    >
                      <SelectTrigger className="w-full sm:w-[170px]">
                        <SelectValue placeholder="Select head" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL_PARTIES_HEAD}>
                          {ALL_PARTIES_HEAD}
                        </SelectItem>
                        {charts.map((chart) => (
                          <SelectItem key={chart.id} value={chart.name}>
                            {chart.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={familyMode ? 'all' : accountTypeFilter}
                      onValueChange={setAccountTypeFilter}
                    >
                      <SelectTrigger
                        className="w-full sm:w-[155px]"
                        disabled={familyMode}
                      >
                        <SelectValue placeholder="All Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="main">Base</SelectItem>
                        {itemTypes.map((type) => (
                          <SelectItem key={type.id} value={type.name}>
                            Type {type.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-1">
                      <Select value={agePreset} onValueChange={setAgePreset}>
                        <SelectTrigger className="w-full sm:w-[135px]">
                          <SelectValue placeholder="Overdue Age" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Overdue</SelectItem>
                          <SelectItem value="30">&gt; 30 Days</SelectItem>
                          <SelectItem value="45">&gt; 45 Days</SelectItem>
                          <SelectItem value="60">&gt; 60 Days (2M)</SelectItem>
                          <SelectItem value="90">&gt; 90 Days (3M)</SelectItem>
                          <SelectItem value="180">
                            &gt; 180 Days (6M)
                          </SelectItem>
                          <SelectItem value="365">&gt; 1 Year</SelectItem>
                          <SelectItem value="custom">Custom Days</SelectItem>
                        </SelectContent>
                      </Select>
                      {agePreset === 'custom' && (
                        <input
                          type="number"
                          min="1"
                          placeholder="Days"
                          value={customDays}
                          onChange={(e) => setCustomDays(e.target.value)}
                          className="w-16 h-9 px-2 text-xs border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Select
                        value={discountPreset}
                        onValueChange={setDiscountPreset}
                      >
                        <SelectTrigger className="w-full sm:w-[130px]">
                          <SelectValue placeholder="Discount %" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Discounts</SelectItem>
                          <SelectItem value="15">≥ 15%</SelectItem>
                          <SelectItem value="20">≥ 20%</SelectItem>
                          <SelectItem value="22">≥ 22%</SelectItem>
                          <SelectItem value="25">≥ 25%</SelectItem>
                          <SelectItem value="28">≥ 28%</SelectItem>
                          <SelectItem value="30">≥ 30%</SelectItem>
                          <SelectItem value="custom">Custom %</SelectItem>
                        </SelectContent>
                      </Select>
                      {discountPreset === 'custom' && (
                        <input
                          type="number"
                          min="0"
                          max="100"
                          placeholder="Min %"
                          value={customDiscount}
                          onChange={(e) => setCustomDiscount(e.target.value)}
                          className="w-16 h-9 px-2 text-xs border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                        />
                      )}
                    </div>
                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger className="w-full sm:w-[155px]">
                        <SelectValue placeholder="Sort By" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="code">Code (Default)</SelectItem>
                        <SelectItem value="due_desc">
                          Due: Highest First
                        </SelectItem>
                        <SelectItem value="due_asc">
                          Due: Lowest First
                        </SelectItem>
                        <SelectItem value="overdue_desc">
                          Overdue: Oldest First
                        </SelectItem>
                        <SelectItem value="discount_desc">
                          Discount: Highest First
                        </SelectItem>
                        <SelectItem value="name_asc">Name (A–Z)</SelectItem>
                        <SelectItem value="city_asc">City (A–Z)</SelectItem>
                      </SelectContent>
                    </Select>
                    <DateRangePickerWithPresets
                      initialRange={{ from: startDate, to: selectedDate }}
                      $onSelect={(range?: DateRange) => {
                        if (range?.from) handleStartDateChange(range.from);
                        if (range?.to) handleDateChange(range.to);
                      }}
                    />
                  </div>
                </SheetContent>
              </Sheet>
            </div>

            {/* Row 3: Agent Subtotals Chips (under All Parties) */}
            {!isLoading && isAllParties && headSubtotals.length > 1 && (
              <div className="print:hidden flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-muted-foreground text-xs font-semibold tracking-normal mr-1">
                  {labels.byHead}:
                </span>
                {headSubtotals.map(([head, amount]) => (
                  <div
                    key={head}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted/60 border border-border/60 text-xs"
                  >
                    <span className="text-muted-foreground font-medium">
                      {localizedLabel(
                        language,
                        head,
                        charts.find((chart) => chart.name === head)?.nameUrdu,
                      )}
                      :
                    </span>
                    <span className="font-semibold font-mono text-foreground">
                      {getFormattedCurrencyInt(amount, {
                        withoutCurrency: true,
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <FamilyModeTabs
            familyMode={familyMode}
            onFamilyModeChange={changeFamilyMode}
            label="Bills aging mode"
          />
        </div>
      }
    >
      {/* Title that shows when printing */}
      <div
        className="hidden print:block mb-4 print-header"
        data-bills-aging-language={language}
        dir={language === 'ur' ? 'rtl' : 'ltr'}
        lang={language === 'ur' ? 'ur' : 'en'}
      >
        <h1 className="text-start font-semibold text-2xl mb-1">
          {familyMode ? labels.combinedTitle : labels.title} {labels.reportFor}{' '}
          {selectedHead === ALL_PARTIES_HEAD
            ? labels.allParties
            : localizedLabel(
                language,
                selectedHead,
                charts.find((chart) => chart.name === selectedHead)?.nameUrdu,
              )}{' '}
          {labels.onDate} {formatLocalizedDisplayDate(selectedDate, language)}
        </h1>
      </div>

      {}
      {isLoading ? (
        <FamilyModePanel className="p-3">
          <LoadingState variant="skeleton" />
        </FamilyModePanel>
      ) : visibleAccounts.length === 0 ? (
        <FamilyModePanel className="p-3">
          <EmptyState
            message={
              infoMessage
                ? language === 'ur'
                  ? `${labels.noEntriesFor} ${
                      isAllParties
                        ? labels.allParties
                        : localizedLabel(
                            language,
                            selectedHead,
                            charts.find((chart) => chart.name === selectedHead)
                              ?.nameUrdu,
                          )
                    } ${labels.duringPeriod} ${formatLocalizedDisplayDate(
                      startDate,
                      language,
                    )} ${labels.to} ${formatLocalizedDisplayDate(
                      selectedDate,
                      language,
                    )}`
                  : infoMessage
                : isAllParties
                ? labels.noAccountsForCustomers
                : labels.noAccountsForHead
            }
          />
        </FamilyModePanel>
      ) : (
        <React.Fragment
          key={`bills-aging-${selectedCustomerIds.join('-')}-${
            visibleAccounts.length
          }`}
        >
          {/* Screen Display - Original Complex Layout */}
          <FamilyModePanel className="flex min-h-0 flex-1 flex-col overflow-hidden p-3 print:hidden">
            <div
              className="flex min-h-0 flex-1 flex-col"
              dir={language === 'ur' ? 'rtl' : 'ltr'}
            >
              <BillsAgingTables {...tableProps} />
            </div>
          </FamilyModePanel>

          {/* Print Display - Flat Excel-like Table */}
          <div
            className="hidden print:block"
            aria-hidden="true"
            dir={language === 'ur' ? 'rtl' : 'ltr'}
          >
            <BillsAgingPrintTable
              {...{
                ...tableProps,
                hideStatus,
                showHeadNames: selectionSpansHeads,
                visibleColumns: visibleBillsAgingColumns,
                language,
              }}
            />
          </div>
        </React.Fragment>
      )}
    </ReportLayout>
  );
};

export default BillsAgingPage;
