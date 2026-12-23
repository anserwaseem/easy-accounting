import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { sortBy, uniq } from 'lodash';
import { Download, Plus, Printer, RefreshCw } from 'lucide-react';
import type { Account, AgentTour, Chart, Cheque } from '@/types';
import { Button } from '@/renderer/shad/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/renderer/shad/ui/select';
import { ReportLayout } from '@/renderer/components/ReportLayout';
import { ReportHeader } from '@/renderer/components/ReportHeader';
import { ReportColumnsMenu } from '@/renderer/components/ReportColumnsMenu';
import VirtualMultiSelect from '@/renderer/components/VirtualMultiSelect';
import { DataTable, type ColumnDef } from '@/renderer/shad/ui/dataTable';
import { Badge } from '@/renderer/shad/ui/badge';
import { toast } from '@/renderer/shad/ui/use-toast';
import { useReportColumnVisibility } from '@/renderer/hooks/useReportColumnVisibility';
import {
  exportReportToExcel,
  type ReportExportPayload,
} from '@/renderer/lib/reportExport';
import { formatDisplayDate } from '@/lib/displayDate';
import {
  allocationDisplayLines,
  filterCheques,
  formatAllocationSummary,
  formatChequeNotes,
  formatStatusDate,
  listChequeBounces,
  toLocalDay,
  type AllocationDisplayLine,
  type ChequeFilterMode,
  type ChequeStatusFilter,
} from './allocationSummary';
import { RecordChequeDialog } from './RecordChequeDialog';
import { ClearChequeDialog } from './ClearChequeDialog';
import { BounceChequeDialog } from './BounceChequeDialog';
import { BounceHistoryDialog } from './BounceHistoryDialog';
import {
  printChequeRegisterIframe,
  type ChequeRegisterPrintRow,
} from './printChequeRegister';

interface ChequeRegisterRow {
  id: number;
  expectedClearanceDate: string;
  chequeNumber: string;
  amount: number;
  accountsSummary: string;
  accountLines: AllocationDisplayLine[];
  agentName: string;
  tourName: string;
  bankLabel: string;
  status: string;
  statusDate: string;
  receivedDate: string;
  bankName: string;
  branchName: string;
  notes: string;
  bounceCount: number;
  clearedJournalId: number | null;
  cheque: Cheque;
}

const formatBankLabel = (
  bankName?: string | null,
  branchName?: string | null,
): string => {
  const bank = (bankName ?? '').trim();
  const branch = (branchName ?? '').trim();
  if (bank && branch) return `${bank} · ${branch}`;
  return bank || branch;
};

const STATUS_VARIANT: Record<
  string,
  'default' | 'secondary' | 'destructive' | 'outline' | 'amber'
> = {
  pending: 'amber',
  bounced: 'destructive',
  cleared: 'outline',
};

const ChequeRegisterPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFilter =
    searchParams.get('filter') === 'due'
      ? 'due'
      : searchParams.get('filter') === 'all'
      ? 'all'
      : searchParams.get('filter') === 'open'
      ? 'open'
      : 'due';

  const [filterMode, setFilterMode] = useState<ChequeFilterMode>(initialFilter);
  const [statusFilter, setStatusFilter] = useState<ChequeStatusFilter>('all');
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[]>([]);
  const [cheques, setCheques] = useState<Cheque[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [tours, setTours] = useState<AgentTour[]>([]);
  const [loading, setLoading] = useState(false);
  const [gridViewRows, setGridViewRows] = useState<ChequeRegisterRow[] | null>(
    null,
  );
  const [recordOpen, setRecordOpen] = useState(false);
  const [editCheque, setEditCheque] = useState<Cheque | null>(null);
  const [clearCheque, setClearCheque] = useState<Cheque | null>(null);
  const [bounceCheque, setBounceCheque] = useState<Cheque | null>(null);
  const [historyCheque, setHistoryCheque] = useState<Cheque | null>(null);
  const [reopeningId, setReopeningId] = useState<number | null>(null);

  const chartsById = useMemo(() => {
    const map = new Map<number, Chart>();
    charts.forEach((c) => {
      if (c.id != null) map.set(c.id, c);
    });
    return map;
  }, [charts]);

  const accountsById = useMemo(() => {
    const map = new Map<number, Account>();
    accounts.forEach((a) => {
      if (a.id != null) map.set(a.id, a);
    });
    return map;
  }, [accounts]);

  const toursById = useMemo(() => {
    const map = new Map<number, AgentTour>();
    tours.forEach((t) => {
      if (t.id != null) map.set(t.id, t);
    });
    return map;
  }, [tours]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [chequeRows, accountRows, chartRows] = await Promise.all([
        window.electron.listCheques(),
        window.electron.getAccounts() as Promise<Account[]>,
        window.electron.getCharts() as Promise<Chart[]>,
      ]);
      const nextCheques = chequeRows ?? [];
      const chartIds = uniq(
        nextCheques.map((c) => c.chartId).filter((id) => id > 0),
      );
      const tourLists = await Promise.all(
        chartIds.map((chartId) => window.electron.getAgentTours(chartId)),
      );
      setCheques(nextCheques);
      setAccounts(accountRows ?? []);
      setCharts(chartRows ?? []);
      setTours(tourLists.flat());
    } catch (err) {
      toast({
        title: 'Failed to load cheques',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (filterMode === 'due') next.set('filter', 'due');
    else if (filterMode === 'open') next.set('filter', 'open');
    else next.set('filter', 'all');
    setSearchParams(next, { replace: true });
  }, [filterMode]); // eslint-disable-line react-hooks/exhaustive-deps -- only sync filter into URL

  const accountFilterOptions = useMemo(() => {
    const ids = uniq(
      cheques.flatMap((c) => (c.allocations ?? []).map((a) => a.accountId)),
    );
    const opts = ids
      .map((id) => accountsById.get(id))
      .filter((a): a is Account => a != null && a.id != null);
    return sortBy(opts, [
      (a) => (a.name ?? '').toString().toLowerCase(),
      (a) => a.id,
    ]);
  }, [cheques, accountsById]);

  const filtered = useMemo(
    () =>
      filterCheques(cheques, filterMode, toLocalDay(), {
        status: statusFilter,
        accountIds: selectedAccountIds,
      }),
    [cheques, filterMode, statusFilter, selectedAccountIds],
  );

  // drop stale search/sort snapshot when the filtered source set changes
  useEffect(() => {
    setGridViewRows(null);
  }, [filtered]);

  const rows: ChequeRegisterRow[] = useMemo(
    () =>
      filtered.map((c) => {
        const tourName =
          c.tourId != null ? toursById.get(c.tourId)?.name ?? '' : '';
        const bankLabel = formatBankLabel(c.bankName, c.branchName);
        return {
          id: c.id!,
          expectedClearanceDate: c.expectedClearanceDate ?? '',
          chequeNumber: c.chequeNumber,
          amount: c.amount,
          accountsSummary: formatAllocationSummary(c.allocations, accountsById),
          accountLines: allocationDisplayLines(c.allocations, accountsById),
          agentName: chartsById.get(c.chartId)?.name ?? `#${c.chartId}`,
          tourName,
          bankLabel,
          status: c.status,
          statusDate: formatStatusDate(c),
          receivedDate: c.receivedDate,
          bankName: c.bankName ?? '',
          branchName: c.branchName ?? '',
          notes: formatChequeNotes(c),
          bounceCount: listChequeBounces(c).length,
          clearedJournalId: c.clearedJournalId ?? null,
          cheque: c,
        };
      }),
    [filtered, accountsById, chartsById, toursById],
  );

  const exportPrintRows = gridViewRows ?? rows;

  const displayedTotal = useMemo(
    () => exportPrintRows.reduce((sum, row) => sum + (row.amount || 0), 0),
    [exportPrintRows],
  );

  const chequeRegisterColumnSpecs = useMemo(
    () => [
      { id: 'chequeNumber', label: 'Cheque' },
      { id: 'amount', label: 'Amount' },
      { id: 'expectedClearanceDate', label: 'Status' },
      { id: 'accounts', label: 'Accounts' },
      { id: 'receivedDate', label: 'Received' },
      { id: 'notes', label: 'Notes' },
    ],
    [],
  );
  const chequeRegisterColumnIds = useMemo(
    () => chequeRegisterColumnSpecs.map((column) => column.id),
    [chequeRegisterColumnSpecs],
  );
  const columnVisibility = useReportColumnVisibility(
    'cheque-register',
    chequeRegisterColumnIds,
  );

  const allColumns: ColumnDef<ChequeRegisterRow>[] = useMemo(
    () => [
      {
        accessorKey: 'chequeNumber',
        header: 'Cheque',
        size: 180,
        cell: ({ row }) => {
          const { chequeNumber, agentName, tourName, bankLabel } = row.original;
          const agentLabel = tourName
            ? `${agentName} (${tourName})`
            : agentName;
          return (
            <div className="min-w-0 overflow-hidden leading-tight">
              <div className="truncate font-medium tabular-nums">
                #{chequeNumber}
              </div>
              <div
                className="truncate text-xs text-muted-foreground"
                title={agentLabel}
              >
                {agentLabel}
              </div>
              {bankLabel ? (
                <div
                  className="truncate text-xs text-muted-foreground"
                  title={bankLabel}
                >
                  {bankLabel}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: 'amount',
        header: 'Amount',
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums font-medium whitespace-nowrap">
            {row.original.amount.toLocaleString()}
          </span>
        ),
      },
      {
        // keep accessor for default sort; date shown under Status instead of a Due column
        accessorKey: 'expectedClearanceDate',
        header: 'Status',
        size: 130,
        cell: ({ row }) => {
          const { cheque, status, statusDate, bounceCount } = row.original;
          const dateLabel =
            status === 'pending'
              ? statusDate
                ? `due ${statusDate}`
                : ''
              : status === 'cleared'
              ? statusDate
                ? `on ${statusDate}`
                : ''
              : statusDate;
          return (
            <div className="flex min-w-0 flex-col gap-0.5 items-start overflow-hidden">
              <Badge variant={STATUS_VARIANT[status] ?? 'secondary'}>
                {status}
              </Badge>
              {dateLabel ? (
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {dateLabel}
                </span>
              ) : null}
              {bounceCount > 0 ? (
                <button
                  type="button"
                  className="text-xs text-destructive underline-offset-2 hover:underline"
                  onClick={() => setHistoryCheque(cheque)}
                >
                  {bounceCount === 1
                    ? 'View bounce'
                    : `View ${bounceCount} bounces`}
                </button>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'accounts',
        accessorKey: 'accountsSummary',
        header: 'Accounts',
        size: 260,
        cell: ({ row }) => {
          const { accountLines } = row.original;
          if (!accountLines.length) {
            return <span className="text-muted-foreground">—</span>;
          }
          return (
            <div className="min-w-0 space-y-1 overflow-hidden">
              {accountLines.map((line) => (
                <div
                  key={line.accountId}
                  className="min-w-0 leading-snug"
                  title={
                    line.amount > 0
                      ? `${line.name} (${
                          line.code || '—'
                        }) · ${line.amount.toLocaleString()}`
                      : `${line.name}${line.code ? ` (${line.code})` : ''}`
                  }
                >
                  <div className="truncate text-sm">{line.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {line.code ? (
                      <span className="font-mono">{line.code}</span>
                    ) : null}
                    {line.amount > 0 ? (
                      <span className="tabular-nums">
                        {line.code ? ' · ' : ''}
                        {line.amount.toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          );
        },
      },
      {
        accessorKey: 'receivedDate',
        header: 'Received',
        size: 110,
        cell: ({ row }) =>
          row.original.receivedDate ? (
            <span className="whitespace-nowrap">
              {formatDisplayDate(row.original.receivedDate)}
            </span>
          ) : (
            '—'
          ),
      },
      {
        accessorKey: 'notes',
        header: 'Notes',
        size: 140,
        cell: ({ row }) =>
          row.original.notes ? (
            <span className="block truncate text-sm" title={row.original.notes}>
              {row.original.notes}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: 'actions',
        header: 'Actions',
        size: 280,
        enableSorting: false,
        cell: ({ row }) => {
          const { cheque, clearedJournalId } = row.original;
          const chequeId = cheque.id;
          const reopenBusy = chequeId != null && reopeningId === chequeId;

          const onReopen = async () => {
            if (chequeId == null) return;
            const hasJournal = clearedJournalId != null;
            const ok = window.confirm(
              hasJournal
                ? `Reopen cheque #${cheque.chequeNumber} to pending? This will reverse the clearance journal.`
                : `Reopen cheque #${cheque.chequeNumber} to pending?`,
            );
            if (!ok) return;
            setReopeningId(chequeId);
            try {
              await window.electron.reopenCheque(chequeId);
              toast({ title: 'Cheque reopened', variant: 'success' });
              await load();
            } catch (err) {
              toast({
                title: 'Failed to reopen cheque',
                description: err instanceof Error ? err.message : String(err),
                variant: 'destructive',
              });
            } finally {
              setReopeningId(null);
            }
          };

          return (
            <div className="flex gap-1 flex-wrap">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditCheque(cheque)}
              >
                Edit
              </Button>
              {cheque.status === 'cleared' || cheque.status === 'bounced' ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={reopenBusy}
                  onClick={onReopen}
                >
                  {reopenBusy ? 'Reopening…' : 'Reopen'}
                </Button>
              ) : null}
              {cheque.status === 'cleared' && clearedJournalId != null ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/journals/${clearedJournalId}`)}
                >
                  View journal
                </Button>
              ) : null}
              {cheque.status !== 'cleared' ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setBounceCheque(cheque)}
                  >
                    Bounce
                  </Button>
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => setClearCheque(cheque)}
                  >
                    Clear
                  </Button>
                </>
              ) : null}
            </div>
          );
        },
      },
    ],
    [navigate, load, reopeningId],
  );

  const columns = useMemo(
    () =>
      allColumns.filter((column) => {
        const id = String(
          (column as { accessorKey?: string; id?: string }).accessorKey ??
            (column as { id?: string }).id ??
            '',
        );
        // actions stay on screen even when other columns are hidden
        if (id === 'actions') return true;
        return columnVisibility.isIncluded(id);
      }),
    [allColumns, columnVisibility],
  );

  const exportAsOf = format(new Date(), 'dd MMM yyyy');

  const handleExcel = async () => {
    const exportColumnDefs: Array<{
      visibilityId: string;
      key: keyof ChequeRegisterPrintRow;
      header: string;
      format?: 'string' | 'number' | 'date';
    }> = [
      { visibilityId: 'chequeNumber', key: 'chequeNumber', header: 'Cheque #' },
      { visibilityId: 'chequeNumber', key: 'agentName', header: 'Agent' },
      { visibilityId: 'chequeNumber', key: 'tourName', header: 'Tour' },
      { visibilityId: 'chequeNumber', key: 'bankLabel', header: 'Bank' },
      {
        visibilityId: 'amount',
        key: 'amount',
        header: 'Amount',
        format: 'number',
      },
      {
        visibilityId: 'expectedClearanceDate',
        key: 'status',
        header: 'Status',
      },
      {
        visibilityId: 'expectedClearanceDate',
        key: 'statusDate',
        header: 'Status date',
      },
      {
        visibilityId: 'expectedClearanceDate',
        key: 'expectedClearanceDate',
        header: 'Due',
        format: 'date',
      },
      {
        visibilityId: 'expectedClearanceDate',
        key: 'journalPosted',
        header: 'Journal posted',
      },
      {
        visibilityId: 'accounts',
        key: 'accountsSummary',
        header: 'Accounts',
      },
      {
        visibilityId: 'receivedDate',
        key: 'receivedDate',
        header: 'Received',
        format: 'date',
      },
      { visibilityId: 'notes', key: 'notes', header: 'Notes' },
    ];
    const visibleExportCols = exportColumnDefs.filter((c) =>
      columnVisibility.isIncluded(c.visibilityId),
    );
    const payload: ReportExportPayload<ChequeRegisterPrintRow> = {
      title: 'Cheque Register',
      titleDate: exportAsOf,
      sheetName: 'Cheques',
      columns: visibleExportCols.map(({ key, header, format: fmt }) => ({
        key,
        header,
        format: fmt,
      })),
      footerRow: {
        chequeNumber: `Total (${exportPrintRows.length})`,
        amount: displayedTotal,
      },
      rows: exportPrintRows.map((r) => ({
        chequeNumber: r.chequeNumber,
        amount: r.amount,
        status: r.status,
        statusDate: r.statusDate,
        accountsSummary: r.accountsSummary,
        agentName: r.agentName,
        tourName: r.tourName,
        expectedClearanceDate: r.expectedClearanceDate,
        receivedDate: r.receivedDate,
        notes: r.notes,
        bankLabel: r.bankLabel,
        journalPosted: r.clearedJournalId != null ? 'yes' : '',
      })),
      suggestedFileName: `cheque-register_${filterMode}_${format(
        new Date(),
        'yyyyMMdd',
      )}`,
    };
    try {
      await exportReportToExcel(
        payload as unknown as ReportExportPayload<Record<string, unknown>>,
      );
      toast({ title: 'Excel exported', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Excel export failed',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    }
  };

  const handlePrint = () => {
    printChequeRegisterIframe({
      title: 'Cheque Register',
      dateLabel: exportAsOf,
      visibleColumnIds: columnVisibility.included,
      totalAmount: displayedTotal,
      rows: exportPrintRows.map((r) => ({
        expectedClearanceDate: r.expectedClearanceDate,
        chequeNumber: r.chequeNumber,
        amount: r.amount,
        accountsSummary: r.accountsSummary,
        agentName: r.agentName,
        tourName: r.tourName,
        status: r.status,
        statusDate: r.statusDate,
        receivedDate: r.receivedDate,
        notes: r.notes,
        bankLabel: r.bankLabel,
        journalPosted: r.clearedJournalId != null ? 'yes' : '',
      })),
    });
  };

  const emptyMessage =
    filterMode === 'due'
      ? 'No cheques due today.'
      : filterMode === 'open'
      ? 'No open cheques. Record one when an agent hands paper in.'
      : 'No cheques recorded yet.';

  return (
    <ReportLayout
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      header={
        <ReportHeader
          title="Cheque Register"
          filters={
            <div className="flex flex-wrap items-center gap-1.5 print:hidden">
              <Select
                value={filterMode}
                onValueChange={(v) => setFilterMode(v as ChequeFilterMode)}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="due">Due today</SelectItem>
                  <SelectItem value="open">All open</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as ChequeStatusFilter)}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="cleared">Cleared</SelectItem>
                  <SelectItem value="bounced">Bounced</SelectItem>
                </SelectContent>
              </Select>
              <VirtualMultiSelect
                options={accountFilterOptions}
                value={selectedAccountIds}
                onChange={(ids) =>
                  setSelectedAccountIds(ids.map((id) => Number(id)))
                }
                placeholder="All accounts"
                searchPlaceholder="Search accounts..."
                searchFields={['name', 'code']}
                disabled={!accountFilterOptions.length}
              />
              <span className="text-sm tabular-nums text-muted-foreground whitespace-nowrap px-1">
                {exportPrintRows.length.toLocaleString()} cheque
                {exportPrintRows.length === 1 ? '' : 's'} ·{' '}
                <span className="font-medium text-foreground">
                  {displayedTotal.toLocaleString()}
                </span>
              </span>
              <Button
                variant="outline"
                size="icon"
                onClick={load}
                disabled={loading}
                title="Refresh"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={handleExcel}
                title="Export to Excel"
              >
                <Download className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={handlePrint}
                title="Print"
              >
                <Printer className="h-4 w-4" />
              </Button>
              <ReportColumnsMenu
                columns={chequeRegisterColumnSpecs}
                included={columnVisibility.included}
                onToggle={columnVisibility.toggle}
                onToggleAll={columnVisibility.toggleAll}
              />
              <Button
                size="sm"
                onClick={() => {
                  setEditCheque(null);
                  setRecordOpen(true);
                }}
              >
                <Plus className="h-4 w-4 mr-1" />
                Record cheque
              </Button>
            </div>
          }
        />
      }
    >
      <div className="flex-1 min-h-0">
        {rows.length === 0 && !loading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            {emptyMessage}
            {filterMode === 'due' && (
              <>
                {' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => setFilterMode('open')}
                >
                  Show all open
                </button>
              </>
            )}
          </p>
        ) : (
          <DataTable
            columns={columns}
            data={rows}
            searchFields={[
              'chequeNumber',
              'accountsSummary',
              'agentName',
              'tourName',
              'bankLabel',
              'status',
              'notes',
            ]}
            defaultSortField="expectedClearanceDate"
            defaultSortDirection="asc"
            onViewModelChange={setGridViewRows}
            virtual
            virtualHeightMode="fill"
          />
        )}
      </div>

      <RecordChequeDialog
        open={recordOpen || editCheque != null}
        onOpenChange={(open) => {
          if (!open) {
            setRecordOpen(false);
            setEditCheque(null);
          }
        }}
        charts={charts}
        accounts={accounts}
        cheques={cheques}
        cheque={editCheque}
        onSaved={load}
      />
      <ClearChequeDialog
        open={clearCheque != null}
        onOpenChange={(open) => {
          if (!open) setClearCheque(null);
        }}
        cheque={clearCheque}
        accounts={accounts}
        onSaved={load}
      />
      <BounceChequeDialog
        open={bounceCheque != null}
        onOpenChange={(open) => {
          if (!open) setBounceCheque(null);
        }}
        cheque={bounceCheque}
        onSaved={load}
      />
      <BounceHistoryDialog
        open={historyCheque != null}
        onOpenChange={(open) => {
          if (!open) setHistoryCheque(null);
        }}
        cheque={historyCheque}
      />
    </ReportLayout>
  );
};

export default ChequeRegisterPage;
