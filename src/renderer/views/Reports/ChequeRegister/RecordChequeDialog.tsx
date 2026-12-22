/* eslint-disable react/prop-types -- props typed via RecordChequeDialogProps */
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  Account,
  Chart,
  Cheque,
  RecordChequeInput,
  UpdateChequeInput,
} from '@/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/renderer/shad/ui/dialog';
import { Button } from '@/renderer/shad/ui/button';
import { Input } from '@/renderer/shad/ui/input';
import { Label } from '@/renderer/shad/ui/label';
import { toast } from '@/renderer/shad/ui/use-toast';
import VirtualSelect from '@/renderer/components/VirtualSelect';
import { AppDateInput } from '@/renderer/components/AppDateInput';
import { SuggestionInput } from '@/renderer/components/SuggestionInput';
import { toLocalDateInputValue } from '@/renderer/lib/localDate';
import { renderAccountTriggerValue } from './accountSelectUi';
import { distinctChequeSuggestions } from './chequeFieldSuggestions';

interface AllocDraft {
  key: string;
  accountId: number | null;
  amount: string;
}

interface RecordChequeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  charts: Chart[];
  accounts: Account[];
  /** existing cheques, used only as bank/branch suggestions */
  cheques?: Cheque[];
  onSaved: () => void;
  /** when set, dialog edits this cheque instead of recording a new one */
  cheque?: Cheque | null;
}

const emptyAlloc = (): AllocDraft => ({
  key: `${Date.now()}-${Math.random()}`,
  accountId: null,
  amount: '',
});

const allocsFromCheque = (cheque: Cheque): AllocDraft[] => {
  const rows = cheque.allocations ?? [];
  if (rows.length === 0) return [emptyAlloc()];
  return rows.map((a) => ({
    key: `alloc-${a.id ?? a.accountId}`,
    accountId: a.accountId,
    amount: a.amount > 0 ? String(a.amount) : '',
  }));
};

export const RecordChequeDialog: React.FC<RecordChequeDialogProps> = ({
  open,
  onOpenChange,
  charts,
  accounts,
  cheques = [],
  onSaved,
  cheque = null,
}) => {
  const isEdit = cheque != null && cheque.id != null;
  const [chartId, setChartId] = useState<number | null>(null);
  const [chequeNumber, setChequeNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState(
    toLocalDateInputValue(new Date()),
  );
  const [expectedClearanceDate, setExpectedClearanceDate] = useState('');
  const [actualClearanceDate, setActualClearanceDate] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [notes, setNotes] = useState('');
  const [tourId, setTourId] = useState<number | null>(null);
  const [tours, setTours] = useState<Array<{ id: number; name: string }>>([]);
  const [allocs, setAllocs] = useState<AllocDraft[]>([emptyAlloc()]);
  const [submitting, setSubmitting] = useState(false);

  const agentCharts = useMemo(
    () => charts.filter((c) => c.parentId != null),
    [charts],
  );

  const accountsForAgent = useMemo(
    () =>
      chartId == null ? [] : accounts.filter((a) => a.chartId === chartId),
    [accounts, chartId],
  );

  const bankSuggestions = useMemo(
    () => distinctChequeSuggestions(cheques, 'bankName'),
    [cheques],
  );
  const branchSuggestions = useMemo(
    () => distinctChequeSuggestions(cheques, 'branchName', bankName),
    [bankName, cheques],
  );

  const showActualClearance =
    isEdit && cheque != null && cheque.status === 'cleared';
  const journalLinked = showActualClearance && cheque?.clearedJournalId != null;

  useEffect(() => {
    if (!open) return;
    if (cheque != null) {
      setChartId(cheque.chartId);
      setChequeNumber(cheque.chequeNumber);
      setAmount(String(cheque.amount));
      setReceivedDate(cheque.receivedDate);
      setExpectedClearanceDate(cheque.expectedClearanceDate ?? '');
      setActualClearanceDate(cheque.actualClearanceDate ?? '');
      setBankName(cheque.bankName ?? '');
      setBranchName(cheque.branchName ?? '');
      setNotes(cheque.notes ?? '');
      setTourId(cheque.tourId ?? null);
      setAllocs(allocsFromCheque(cheque));
      return;
    }
    setChartId(null);
    setChequeNumber('');
    setAmount('');
    setReceivedDate(toLocalDateInputValue(new Date()));
    setExpectedClearanceDate('');
    setActualClearanceDate('');
    setBankName('');
    setBranchName('');
    setNotes('');
    setTourId(null);
    setTours([]);
    setAllocs([emptyAlloc()]);
  }, [open, cheque]);

  useEffect(() => {
    if (!open || chartId == null) {
      setTours([]);
      if (!isEdit) setTourId(null);
      return;
    }
    let cancelled = false;
    window.electron
      .getAgentTours(chartId)
      .then((rows) => {
        if (cancelled) return;
        setTours(
          (rows ?? []).map((t) => ({
            id: t.id,
            name:
              t.name || `${t.startDate}${t.endDate ? ` → ${t.endDate}` : ''}`,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setTours([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, chartId, isEdit]);

  const chequeAmount = Number(amount) || 0;
  const allocatedSum = allocs.reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const remainder = chequeAmount - allocatedSum;

  const submit = async () => {
    if (!chartId) {
      toast({ title: 'Select an agent', variant: 'destructive' });
      return;
    }
    if (!chequeNumber.trim()) {
      toast({ title: 'Cheque number required', variant: 'destructive' });
      return;
    }
    if (chequeAmount <= 0) {
      toast({ title: 'Amount must be > 0', variant: 'destructive' });
      return;
    }
    if (!receivedDate) {
      toast({ title: 'Received date required', variant: 'destructive' });
      return;
    }
    if (!expectedClearanceDate) {
      toast({
        title: 'Expected clearance date required',
        variant: 'destructive',
      });
      return;
    }
    if (showActualClearance && !actualClearanceDate) {
      toast({
        title: 'Actual clearance date required',
        variant: 'destructive',
      });
      return;
    }
    if (allocatedSum - chequeAmount > 0.001) {
      toast({
        title: 'Allocation amounts exceed cheque amount',
        variant: 'destructive',
      });
      return;
    }
    if (journalLinked && Math.abs(allocatedSum - chequeAmount) >= 0.001) {
      toast({
        title: 'Allocation amounts must sum to cheque amount',
        description:
          'This cleared cheque has a journal that will be re-posted.',
        variant: 'destructive',
      });
      return;
    }

    const allocations = allocs
      .filter((a) => a.accountId != null)
      .map((a) => ({
        accountId: a.accountId!,
        amount: a.amount === '' ? 0 : Number(a.amount) || 0,
      }));

    setSubmitting(true);
    try {
      if (isEdit && cheque?.id != null) {
        const input: UpdateChequeInput = {
          chequeId: cheque.id,
          chartId,
          tourId: tourId ?? null,
          chequeNumber: chequeNumber.trim(),
          amount: chequeAmount,
          receivedDate,
          expectedClearanceDate,
          actualClearanceDate: showActualClearance
            ? actualClearanceDate
            : undefined,
          bankName: bankName.trim() || null,
          branchName: branchName.trim() || null,
          notes: notes.trim() || null,
          allocations,
        };
        await window.electron.updateCheque(input);
        toast({ title: 'Cheque updated', variant: 'success' });
      } else {
        const input: RecordChequeInput = {
          chartId,
          tourId: tourId ?? null,
          chequeNumber: chequeNumber.trim(),
          amount: chequeAmount,
          receivedDate,
          expectedClearanceDate,
          bankName: bankName.trim() || null,
          branchName: branchName.trim() || null,
          notes: notes.trim() || null,
          allocations,
        };
        await window.electron.recordCheque(input);
        toast({ title: 'Cheque recorded', variant: 'success' });
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: isEdit ? 'Failed to update cheque' : 'Failed to record cheque',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit cheque' : 'Record cheque'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? journalLinked
                ? 'Changing amount, accounts, or clearance date reverses and re-posts the clearance journal.'
                : 'Update cheque details. Status is unchanged.'
              : 'Paper in hand only — ledger unpaid until cleared with a journal.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-1.5">
            <Label>Agent</Label>
            <VirtualSelect
              options={agentCharts}
              value={chartId}
              onChange={(v) => {
                setChartId(Number(v));
                setAllocs([emptyAlloc()]);
                setTourId(null);
              }}
              placeholder="Select agent head"
              searchFields={['name']}
            />
          </div>

          {tours.length > 0 && (
            <div className="grid gap-1.5">
              <Label>Tour (optional)</Label>
              <VirtualSelect
                options={tours}
                value={tourId}
                onChange={(v) => setTourId(Number(v))}
                placeholder="No tour"
                searchFields={['name']}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Cheque #</Label>
              <Input
                value={chequeNumber}
                onChange={(e) => setChequeNumber(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Amount</Label>
              <Input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Received</Label>
              <AppDateInput value={receivedDate} onChange={setReceivedDate} />
            </div>
            <div className="grid gap-1.5">
              <Label>Expected clear</Label>
              <AppDateInput
                value={expectedClearanceDate}
                onChange={setExpectedClearanceDate}
              />
            </div>
          </div>

          {showActualClearance ? (
            <div className="grid gap-1.5">
              <Label>Actual clearance</Label>
              <AppDateInput
                value={actualClearanceDate}
                onChange={setActualClearanceDate}
              />
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Drawer bank (optional)</Label>
              <SuggestionInput
                value={bankName}
                onChange={setBankName}
                suggestions={bankSuggestions}
                placeholder="Customer’s bank name"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Branch (optional)</Label>
              <SuggestionInput
                value={branchName}
                onChange={setBranchName}
                suggestions={branchSuggestions}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Notes (optional)</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label>Customer accounts</Label>
                <p className="text-xs text-muted-foreground">
                  {journalLinked
                    ? 'Amounts must sum to the cheque when a journal is linked.'
                    : 'Amounts optional until clearance.'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!chartId}
                onClick={() => setAllocs((prev) => [...prev, emptyAlloc()])}
              >
                <Plus className="h-4 w-4 mr-1" />
                Add
              </Button>
            </div>
            {allocs.map((row, idx) => (
              <div key={row.key} className="flex gap-2 items-center">
                <div className="flex-1 min-w-0">
                  <VirtualSelect
                    options={accountsForAgent}
                    value={row.accountId}
                    onChange={(v) =>
                      setAllocs((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, accountId: Number(v) } : a,
                        ),
                      )
                    }
                    placeholder="Customer account"
                    searchFields={['name', 'code']}
                    searchPlaceholder="Search name or code…"
                    renderTriggerValue={renderAccountTriggerValue}
                    disabled={!chartId}
                  />
                </div>
                <Input
                  className="w-28 shrink-0"
                  type="number"
                  placeholder="Amount"
                  value={row.amount}
                  onChange={(e) =>
                    setAllocs((prev) =>
                      prev.map((a, i) =>
                        i === idx ? { ...a, amount: e.target.value } : a,
                      ),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  disabled={allocs.length <= 1}
                  onClick={() =>
                    setAllocs((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {chequeAmount > 0 && (
              <p className="text-xs text-muted-foreground">
                Allocated {allocatedSum.toLocaleString()} · remainder{' '}
                {remainder.toLocaleString()}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? 'Saving…' : isEdit ? 'Save' : 'Record'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
