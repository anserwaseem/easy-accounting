import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Button } from 'renderer/shad/ui/button';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { cn, getFormattedCurrency } from 'renderer/lib/utils';
import { Card } from 'renderer/shad/ui/card';
import { IncludeChequesToggle } from '@/renderer/components/IncludeChequesToggle';
import { ReportLayout } from 'renderer/components/ReportLayout';
import { ReportFilter, ReportHeader } from 'renderer/components/ReportHeader';
import VirtualSelect from '@/renderer/components/VirtualSelect';
import {
  loadIncludeCheques,
  saveIncludeCheques,
  usePendingChequeHeldOverlay,
} from '@/renderer/hooks/usePendingChequeHeldOverlay';
import type { Cheque, LedgerView } from '@/types';
import { formatLocalizedDisplayDate } from '@/lib/displayDate';
import {
  exportReportToExcel,
  type LedgerParticularsExportMode,
  type ReportExportPayload,
} from 'renderer/lib/reportExport';
import { toast } from 'renderer/shad/ui/use-toast';
import {
  DateRangePickerWithPresets,
  type DateRange,
} from '@/renderer/shad/ui/datePicker';
import { extractJournalIdFromParticulars } from '@/shared/journalParticulars';
import { ReportColumnsMenu } from '@/renderer/components/ReportColumnsMenu';
import { useReportColumnVisibility } from '@/renderer/hooks/useReportColumnVisibility';
import { loadSavedFilters } from '@/renderer/lib/reportFilters';
import { REPORT_FILTER_KEYS } from 'types';
import { LedgerParticularsExportDialog, printStyles } from '../components';
import { formatLedgerParticularsForExport } from './formatLedgerParticulars';
import { ledgerPrintStyles } from './ledgerPrintStyles';
import { LedgerReportTable } from './LedgerReportTable';
import { useLedgerReport } from './useLedgerReport';
import { ledgerReportLabels, localizedBalanceType } from './ledgerLabels';
import { ledgerChequeOverlayAccountIds } from './ledgerChequeOverlay';
import {
  appendPendingChequesToLedger,
  ledgerTotalsAfterPendingCheques,
} from './appendPendingChequesToLedger';
import { printLedgerReportIframe } from './printLedgerReport';

type LedgerReportRow = {
  date: string | Date;
  particulars: string;
  tierBreakdown: string;
  narration: string;
  debit: number;
  credit: number;
  balance: number;
  balanceType: string;
};

const buildLedgerReportPayload = (
  ledgerEntries: LedgerReportRow[],
  accountName: string,
  dateRange?: DateRange,
  visibleColumns?: ReadonlySet<string>,
  includeTierBreakdown: boolean = false,
  language: 'en' | 'ur' = 'en',
): ReportExportPayload<LedgerReportRow> => {
  const fromStr = dateRange?.from
    ? formatLocalizedDisplayDate(dateRange.from, language)
    : '';
  const toStr = dateRange?.to
    ? formatLocalizedDisplayDate(dateRange.to, language)
    : '';
  const subtitle = `${accountName} — ${fromStr} to ${toStr}`;

  return {
    title: 'Ledger Report',
    subtitle,
    sheetName: 'Ledger Report',
    suggestedFileName: `Ledger_${accountName.replace(/\s+/g, '_')}_${format(
      dateRange?.from ?? new Date(),
      'yyyy-MM-dd',
    )}.xlsx`,
    columns: [
      {
        key: 'date',
        // pre-localized in export rows; string avoids re-running English formatDisplayDate
        header: ledgerReportLabels(language).date,
        format: 'string',
        width: 14,
      },
      {
        key: 'particulars',
        header: ledgerReportLabels(language).particulars,
        format: 'string',
        width: 36,
      },
      {
        key: 'tierBreakdown',
        header: ledgerReportLabels(language).tierBreakdown,
        format: 'string',
        width: 40,
      },
      {
        key: 'narration',
        header: ledgerReportLabels(language).narration,
        format: 'string',
        width: 44,
      },
      {
        key: 'debit',
        header: ledgerReportLabels(language).debit,
        format: 'currency',
        width: 14,
      },
      {
        key: 'credit',
        header: ledgerReportLabels(language).credit,
        format: 'currency',
        width: 14,
      },
      {
        key: 'balance',
        header: ledgerReportLabels(language).balance,
        format: 'currency',
        width: 14,
      },
      {
        key: 'balanceType',
        header: ledgerReportLabels(language).balanceType,
        format: 'string',
        width: 8,
      },
    ].filter((column) => {
      const hasTierBreakdown = ledgerEntries.some(
        (r: any) => !!r.tierBreakdown,
      );
      if (column.key === 'tierBreakdown') {
        if (!includeTierBreakdown || !hasTierBreakdown) return false;
      }
      return visibleColumns ? visibleColumns.has(String(column.key)) : true;
    }) as ReportExportPayload<LedgerReportRow>['columns'],
    rows: ledgerEntries,
  };
};

const buildNarrationForExport = (row: LedgerView): string => {
  const jid = extractJournalIdFromParticulars(row.particulars);
  const narrationBase =
    row.journalSummary?.narration ||
    (jid != null ? `View Journal #${jid}` : '');
  // keep it one-line so it shows well in excel without special cell wrapping
  return narrationBase;
};

const buildLedgerReportExportRows = (
  rows: LedgerView[],
  particularsMode: LedgerParticularsExportMode,
  language: 'en' | 'ur' = 'en',
): LedgerReportRow[] =>
  rows.map((row) => ({
    date: row.date ? formatLocalizedDisplayDate(row.date, language) : '',
    particulars: formatLedgerParticularsForExport(row, particularsMode),
    tierBreakdown: row.tierBreakdown ?? '',
    narration: buildNarrationForExport(row),
    debit: row.debit,
    credit: row.credit,
    balance: row.balance,
    balanceType: row.balanceType,
  }));

const LedgerReportPage = () => {
  const ledgerSaved = loadSavedFilters(REPORT_FILTER_KEYS.ledger);
  const [familyMode, setFamilyMode] = useState<boolean>(
    ledgerSaved.familyMode ?? false,
  );
  const [language, setLanguage] = useState<'en' | 'ur'>(
    ledgerSaved.language === 'ur' ? 'ur' : 'en',
  );

  const _reportLabels = ledgerReportLabels(language);
  const ledgerColumnSpecs = [
    { id: 'date', label: _reportLabels.date },
    { id: 'particulars', label: _reportLabels.particulars },
    ...(familyMode
      ? [{ id: 'tierBreakdown', label: _reportLabels.tierBreakdown }]
      : []),
    { id: 'narration', label: _reportLabels.narration },
    { id: 'debit', label: _reportLabels.debit },
    { id: 'credit', label: _reportLabels.credit },
    { id: 'balance', label: _reportLabels.balance },
    { id: 'balanceType', label: _reportLabels.balanceType },
  ];
  const ledgerColumnIds = ledgerColumnSpecs.map((column) => column.id);
  const columnVisibility = useReportColumnVisibility(
    'ledger-report',
    ledgerColumnIds,
  );
  const visibleLedgerColumns = columnVisibility.included;

  const {
    accounts,
    selectedAccount,
    setSelectedAccount,
    dateRange,
    handleDateChange,
    ledgerEntries,
    isLoading,
    selectedAccountName,
    printAccountName,
    refreshData,
    presetValue,
    rangeResponse,
    totals,
    familyAccountIds,
  } = useLedgerReport(
    visibleLedgerColumns,
    familyMode,
    setFamilyMode,
    language,
    setLanguage,
  );

  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [includeCheques, setIncludeCheques] = useState(() =>
    loadIncludeCheques('ledgerReport'),
  );
  const [pendingCheques, setPendingCheques] = useState<Cheque[]>([]);

  const overlayAccountIds = useMemo(
    () =>
      ledgerChequeOverlayAccountIds(
        familyMode,
        selectedAccount,
        familyAccountIds,
      ),
    [familyMode, familyAccountIds, selectedAccount],
  );

  const { heldFor } = usePendingChequeHeldOverlay(
    overlayAccountIds,
    includeCheques,
  );
  const chequeHeld = heldFor(overlayAccountIds, selectedAccount ?? 0);

  useEffect(() => {
    if (!includeCheques || overlayAccountIds.length === 0) {
      setPendingCheques([]);
      return;
    }
    let cancelled = false;
    window.electron
      .listPendingChequesForAccountIds(overlayAccountIds)
      .then((rows) => {
        if (!cancelled) setPendingCheques(rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setPendingCheques([]);
      });
    return () => {
      cancelled = true;
    };
  }, [includeCheques, overlayAccountIds]);

  const latestBalance = rangeResponse?.closingBalance
    ? `${getFormattedCurrency(rangeResponse.closingBalance.balance).trim()} ${
        rangeResponse.closingBalance.balanceType
      }`
    : '';
  const closingSigned =
    rangeResponse?.closingBalance != null
      ? rangeResponse.closingBalance.balanceType === 'Cr'
        ? -Math.abs(rangeResponse.closingBalance.balance)
        : Math.abs(rangeResponse.closingBalance.balance)
      : null;
  const netAfterCheques =
    closingSigned != null ? closingSigned - chequeHeld.heldAmount : null;

  const asOfDate = dateRange?.to
    ? format(dateRange.to, 'yyyy-MM-dd')
    : undefined;

  const dateSubtitle = useMemo(
    () =>
      dateRange?.from && dateRange?.to
        ? `${formatLocalizedDisplayDate(
            dateRange.from,
            language,
          )} – ${formatLocalizedDisplayDate(dateRange.to, language)}`
        : '',
    [dateRange, language],
  );

  // cash ledger rows, then pending cheque credits so a shared report is current
  const displayLedgerEntries = useMemo(() => {
    if (!includeCheques || selectedAccount == null) return ledgerEntries;
    return appendPendingChequesToLedger(
      ledgerEntries,
      pendingCheques,
      overlayAccountIds,
      {
        accountId: selectedAccount,
        asOfDate,
        language,
      },
    );
  }, [
    includeCheques,
    selectedAccount,
    ledgerEntries,
    pendingCheques,
    overlayAccountIds,
    asOfDate,
    language,
  ]);

  const chequeCreditTotal = useMemo(() => {
    if (!includeCheques) return 0;
    return displayLedgerEntries
      .filter((row) => row.id < 0)
      .reduce((sum, row) => sum + (row.credit || 0), 0);
  }, [includeCheques, displayLedgerEntries]);

  const displayTotals = useMemo(
    () =>
      includeCheques
        ? ledgerTotalsAfterPendingCheques(
            totals,
            rangeResponse?.openingBalance ?? null,
            netAfterCheques,
            chequeCreditTotal,
          )
        : totals,
    [includeCheques, totals, rangeResponse, netAfterCheques, chequeCreditTotal],
  );

  const handlePrintLedger = useCallback(() => {
    if (!displayLedgerEntries.length) return;
    printLedgerReportIframe({
      rows: displayLedgerEntries,
      accountName: printAccountName,
      dateSubtitle,
      totals: displayTotals,
      visibleColumns: visibleLedgerColumns,
      language,
    });
  }, [
    displayLedgerEntries,
    printAccountName,
    dateSubtitle,
    displayTotals,
    visibleLedgerColumns,
    language,
  ]);

  const runLedgerExcelExport = useCallback(
    (particularsMode: LedgerParticularsExportMode) => {
      if (!displayLedgerEntries.length) return;
      try {
        const exportRows = buildLedgerReportExportRows(
          displayLedgerEntries,
          particularsMode,
          language,
        );
        const payload = buildLedgerReportPayload(
          exportRows,
          printAccountName,
          dateRange ?? undefined,
          visibleLedgerColumns,
          familyMode,
          language,
        );
        payload.footerRow = {
          date: '',
          particulars: '',
          tierBreakdown: '',
          narration: '',
          credit: displayTotals.totalCredit,
          balance: displayTotals.totalDifference,
          balanceType: localizedBalanceType(
            language,
            displayTotals.totalType,
          ) as any,
        };
        exportReportToExcel(payload);
        toast({
          title: 'Success',
          description: 'Ledger report exported to Excel.',
          variant: 'success',
        });
      } catch (error) {
        console.error('Export error:', error);
        toast({
          title: 'Error',
          description: 'Failed to export ledger report to Excel.',
          variant: 'destructive',
        });
      }
    },
    [
      displayLedgerEntries,
      printAccountName,
      dateRange,
      displayTotals,
      visibleLedgerColumns,
      familyMode,
      language,
    ],
  );

  const canExport =
    !isLoading && selectedAccount != null && displayLedgerEntries.length > 0;

  return (
    <ReportLayout
      printStyles={`${printStyles}${ledgerPrintStyles}`}
      header={
        <>
          <ReportHeader
            title={familyMode ? 'Combined Ledger Report' : 'Ledger Report'}
            filters={
              <>
                <ReportFilter label="Mode:">
                  <Button
                    variant={familyMode ? 'default' : 'outline'}
                    size="sm"
                    className="h-9"
                    title="Combine base and tier accounts"
                    onClick={() => setFamilyMode((value) => !value)}
                  >
                    {familyMode ? 'Combined' : 'Single'}
                  </Button>
                </ReportFilter>
                <ReportFilter label="Language:">
                  <div className="flex rounded-md border">
                    <Button
                      type="button"
                      size="sm"
                      variant={language === 'en' ? 'default' : 'ghost'}
                      className={cn(
                        'rounded-r-none',
                        language === 'en' && 'pointer-events-none',
                      )}
                      onClick={() => setLanguage('en')}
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
                      onClick={() => setLanguage('ur')}
                    >
                      اردو
                    </Button>
                  </div>
                </ReportFilter>
                <ReportFilter label="Account:">
                  <div className="min-w-0 flex-1 sm:w-[200px] sm:flex-none">
                    <VirtualSelect
                      options={accounts || []}
                      value={selectedAccount?.toString()}
                      onChange={(value) => setSelectedAccount(Number(value))}
                      placeholder="Select account"
                      searchPlaceholder="Search accounts..."
                      autoFocusTrigger={selectedAccount == null}
                    />
                  </div>
                </ReportFilter>
                <ReportFilter label="Range:">
                  <DateRangePickerWithPresets
                    $onSelect={handleDateChange}
                    presets={[{ label: 'All', value: 'all' }]}
                    initialRange={dateRange ?? undefined}
                    initialSelectValue={presetValue}
                  />
                </ReportFilter>
              </>
            }
            actions={
              <>
                <ReportColumnsMenu
                  columns={ledgerColumnSpecs}
                  included={columnVisibility.included}
                  onToggle={columnVisibility.toggle}
                  onToggleAll={columnVisibility.toggleAll}
                />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={refreshData}
                  title="Refresh Data"
                  disabled={isLoading}
                >
                  <RefreshCw
                    className={cn('h-4 w-4', isLoading && 'animate-spin')}
                  />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setExportDialogOpen(true)}
                  title="Export to Excel"
                  disabled={!canExport}
                >
                  <Download className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handlePrintLedger}
                  title="Print Ledger Report"
                >
                  <Printer className="h-4 w-4" />
                </Button>
              </>
            }
          />
          {selectedAccount && !isLoading ? (
            <div className="print:hidden flex flex-wrap items-start justify-between gap-3">
              <IncludeChequesToggle
                id="ledger-include-cheques"
                checked={includeCheques}
                label={_reportLabels.includeCheques}
                onCheckedChange={(next) => {
                  setIncludeCheques(next);
                  saveIncludeCheques('ledgerReport', next);
                }}
              />
              {latestBalance ? (
                <div className="ml-auto text-right text-sm text-muted-foreground space-y-1">
                  <div>
                    Closing Balance:{' '}
                    <span className="font-semibold">{latestBalance}</span>
                  </div>
                  {includeCheques ? (
                    <div className="space-y-0.5">
                      <div>
                        {_reportLabels.chequesHeld}:{' '}
                        <span className="font-semibold tabular-nums">
                          {getFormattedCurrency(chequeHeld.heldAmount).trim()}
                        </span>
                        {chequeHeld.unspecifiedCount > 0
                          ? ` (${chequeHeld.unspecifiedCount} TBD)`
                          : ''}
                      </div>
                      {netAfterCheques != null ? (
                        <div>
                          {_reportLabels.netAfterCheques}:{' '}
                          <span className="font-semibold tabular-nums">
                            {getFormattedCurrency(
                              Math.abs(netAfterCheques),
                            ).trim()}{' '}
                            {localizedBalanceType(
                              language,
                              netAfterCheques < 0 ? 'Cr' : 'Dr',
                            )}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {familyMode && selectedAccount && !isLoading && (
            <div className="print:hidden text-xs text-muted-foreground">
              Included accounts:{' '}
              {(accounts ?? [])
                .filter((a: any) => familyAccountIds.includes(a.id))
                .map((a: any) => String(a.code ?? a.id))
                .join(', ')}
            </div>
          )}
        </>
      }
    >
      <LedgerParticularsExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        onConfirm={runLedgerExcelExport}
        title="Export ledger to Excel"
      />
      {selectedAccount && !isLoading && (
        <LedgerReportTable
          ledger={displayLedgerEntries}
          isLoading={isLoading}
          accountName={selectedAccountName}
          dateSubtitle={dateSubtitle}
          language={language}
          totals={displayTotals}
          visibleColumns={visibleLedgerColumns}
        />
      )}
      {!selectedAccount && !isLoading && (
        <Card className="p-6 flex items-center justify-center text-muted-foreground h-64">
          Please select an account to view its ledger
        </Card>
      )}
      {isLoading && (
        <Card className="p-6 flex items-center justify-center text-muted-foreground h-64">
          Loading...
        </Card>
      )}
    </ReportLayout>
  );
};

export default LedgerReportPage;
