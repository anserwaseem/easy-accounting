import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Download, Plus, Printer, RefreshCw } from 'lucide-react';
import type { Account, Chart, Cheque } from '@/types';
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
import { DataTable, type ColumnDef } from '@/renderer/shad/ui/dataTable';
import { Badge } from '@/renderer/shad/ui/badge';
import { toast } from '@/renderer/shad/ui/use-toast';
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
  listBouncePresentments,
  toLocalDay,
  type AllocationDisplayLine,
  type ChequeFilterMode,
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
  status: string;
  statusDate: string;
  receivedDate: string;
  bankName: string;
  notes: string;
  bounceCount: number;
  cheque: Cheque;
}

const STATUS_VARIANT: Record<
  string,
  'default' | 'secondary' | 'destructive' | 'outline' | 'amber'
> = {
  pending: 'amber',
  presented: 'secondary',
  bounced: 'destructive',
  cleared: 'outline',
};

const ChequeRegisterPage = () => {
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
  const [cheques, setCheques] = useState<Cheque[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [loading, setLoading] = useState(false);
  const [gridViewRows, setGridViewRows] = useState<ChequeRegisterRow[] | null>(
    null,
  );
  const [recordOpen, setRecordOpen] = useState(false);
  const [clearCheque, setClearCheque] = useState<Cheque | null>(null);
  const [bounceCheque, setBounceCheque] = useState<Cheque | null>(null);
  const [historyCheque, setHistoryCheque] = useState<Cheque | null>(null);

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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [chequeRows, accountRows, chartRows] = await Promise.all([
        window.electron.listCheques(),
        window.electron.getAccounts() as Promise<Account[]>,
        window.electron.getCharts() as Promise<Chart[]>,
      ]);
      setCheques(chequeRows ?? []);
      setAccounts(accountRows ?? []);
      setCharts(chartRows ?? []);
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

  const filtered = useMemo(
    () => filterCheques(cheques, filterMode, toLocalDay()),
    [cheques, filterMode],
  );

  const rows: ChequeRegisterRow[] = useMemo(
    () =>
      filtered.map((c) => ({
        id: c.id!,
        expectedClearanceDate: c.expectedClearanceDate ?? '',
        chequeNumber: c.chequeNumber,
        amount: c.amount,
        accountsSummary: formatAllocationSummary(c.allocations, accountsById),
        accountLines: allocationDisplayLines(c.allocations, accountsById),
        agentName: chartsById.get(c.chartId)?.name ?? `#${c.chartId}`,
        status: c.status,
        statusDate: formatStatusDate(c),
        receivedDate: c.receivedDate,
        bankName: c.bankName ?? '',
        notes: formatChequeNotes(c),
        bounceCount: listBouncePresentments(c).length,
        cheque: c,
      })),
    [filtered, accountsById, chartsById],
  );

  const exportPrintRows = gridViewRows ?? rows;

  const columns: ColumnDef<ChequeRegisterRow>[] = useMemo(
    () => [
      {
        accessorKey: 'chequeNumber',
        header: 'Cheque',
        cell: ({ row }) => (
          <div className="leading-tight">
            <div className="font-medium tabular-nums">
              #{row.original.chequeNumber}
            </div>
            <div className="text-xs text-muted-foreground">
              {row.original.agentName}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'amount',
        header: 'Amount',
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">
            {row.original.amount.toLocaleString()}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const { cheque, status, statusDate, bounceCount } = row.original;
          return (
            <div className="flex flex-col gap-0.5 items-start min-w-[7rem]">
              <Badge variant={STATUS_VARIANT[status] ?? 'secondary'}>
                {status}
              </Badge>
              {statusDate ? (
                <span className="text-xs text-muted-foreground">
                  {statusDate}
                </span>
              ) : null}
              {bounceCount > 0 ? (
                <button
                  type="button"
                  className="text-xs text-destructive underline-offset-2 hover:underline"
                  onClick={() => setHistoryCheque(cheque)}
                >
                  {bounceCount === 1
                    ? '1 bounce · history'
                    : `${bounceCount} bounces · history`}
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
        cell: ({ row }) => {
          const { accountLines } = row.original;
          if (!accountLines.length) {
            return <span className="text-muted-foreground">—</span>;
          }
          return (
            <div className="space-y-1.5 min-w-[12rem] max-w-[20rem]">
              {accountLines.map((line) => (
                <div key={line.accountId} className="leading-tight">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm">{line.name}</span>
                    {line.amount > 0 ? (
                      <span className="shrink-0 tabular-nums text-sm">
                        {line.amount.toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                  {line.code ? (
                    <div className="font-mono text-xs text-muted-foreground truncate">
                      {line.code}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          );
        },
      },
      {
        accessorKey: 'expectedClearanceDate',
        header: 'Due',
        cell: ({ row }) =>
          row.original.expectedClearanceDate
            ? formatDisplayDate(row.original.expectedClearanceDate)
            : '—',
      },
      {
        accessorKey: 'receivedDate',
        header: 'Received',
        cell: ({ row }) =>
          row.original.receivedDate
            ? formatDisplayDate(row.original.receivedDate)
            : '—',
      },
      {
        accessorKey: 'notes',
        header: 'Notes',
        cell: ({ row }) =>
          row.original.notes ? (
            <span
              className="block max-w-[10rem] truncate text-sm"
              title={row.original.notes}
            >
              {row.original.notes}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: 'actions',
        header: 'Actions',
        enableSorting: false,
        cell: ({ row }) => {
          const { cheque } = row.original;
          if (cheque.status === 'cleared') {
            return <span className="text-muted-foreground text-xs">—</span>;
          }
          return (
            <div className="flex gap-1 flex-wrap">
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
            </div>
          );
        },
      },
    ],
    [],
  );

  const handleExcel = async () => {
    const payload: ReportExportPayload<ChequeRegisterPrintRow> = {
      title: 'Cheque Register',
      subtitle: `Filter: ${filterMode} · ${format(new Date(), 'dd MMM yyyy')}`,
      sheetName: 'Cheques',
      columns: [
        { key: 'chequeNumber', header: 'Cheque #' },
        { key: 'amount', header: 'Amount', format: 'number' },
        { key: 'status', header: 'Status' },
        { key: 'statusDate', header: 'Status date' },
        { key: 'accountsSummary', header: 'Accounts' },
        { key: 'agentName', header: 'Agent' },
        {
          key: 'expectedClearanceDate',
          header: 'Due',
          format: 'date',
        },
        { key: 'receivedDate', header: 'Received', format: 'date' },
        { key: 'notes', header: 'Notes' },
        { key: 'bankName', header: 'Bank' },
      ],
      rows: exportPrintRows.map((r) => ({
        chequeNumber: r.chequeNumber,
        amount: r.amount,
        status: r.status,
        statusDate: r.statusDate,
        accountsSummary: r.accountsSummary,
        agentName: r.agentName,
        expectedClearanceDate: r.expectedClearanceDate,
        receivedDate: r.receivedDate,
        notes: r.notes,
        bankName: r.bankName,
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
      subtitle: `Filter: ${filterMode}`,
      rows: exportPrintRows.map((r) => ({
        expectedClearanceDate: r.expectedClearanceDate,
        chequeNumber: r.chequeNumber,
        amount: r.amount,
        accountsSummary: r.accountsSummary,
        agentName: r.agentName,
        status: r.status,
        statusDate: r.statusDate,
        receivedDate: r.receivedDate,
        notes: r.notes,
        bankName: r.bankName,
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
          badge={
            <span className="text-sm text-muted-foreground font-normal">
              Pending paper does not pay the customer until cleared with journal
            </span>
          }
          filters={
            <Select
              value={filterMode}
              onValueChange={(v) => setFilterMode(v as ChequeFilterMode)}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="due">Due today</SelectItem>
                <SelectItem value="open">All open</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          }
          actions={
            <div className="flex flex-wrap gap-2 items-center print:hidden">
              <Button
                variant="outline"
                size="sm"
                onClick={load}
                disabled={loading}
              >
                <RefreshCw className="h-4 w-4 mr-1" />
                Refresh
              </Button>
              <Button variant="outline" size="sm" onClick={handleExcel}>
                <Download className="h-4 w-4 mr-1" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={handlePrint}>
                <Printer className="h-4 w-4 mr-1" />
                Print
              </Button>
              <Button size="sm" onClick={() => setRecordOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />
                Record cheque
              </Button>
            </div>
          }
        />
      }
    >
      <div className="flex-1 min-h-0 p-4">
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
        open={recordOpen}
        onOpenChange={setRecordOpen}
        charts={charts}
        accounts={accounts}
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
