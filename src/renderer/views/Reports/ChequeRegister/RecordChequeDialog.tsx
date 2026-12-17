/* eslint-disable react/prop-types -- props typed via RecordChequeDialogProps */
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Account, Chart, RecordChequeInput } from '@/types';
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
import { toLocalDateInputValue } from '@/renderer/lib/localDate';
import {
  renderAccountSelectItem,
  renderAccountTriggerValue,
  selectPortalContainer,
} from './accountSelectUi';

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
  onSaved: () => void;
}

const emptyAlloc = (): AllocDraft => ({
  key: `${Date.now()}-${Math.random()}`,
  accountId: null,
  amount: '',
});

export const RecordChequeDialog: React.FC<RecordChequeDialogProps> = ({
  open,
  onOpenChange,
  charts,
  accounts,
  onSaved,
}) => {
  const [chartId, setChartId] = useState<number | null>(null);
  const [chequeNumber, setChequeNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState(
    toLocalDateInputValue(new Date()),
  );
  const [expectedClearanceDate, setExpectedClearanceDate] = useState('');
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

  useEffect(() => {
    if (!open) return;
    setChartId(null);
    setChequeNumber('');
    setAmount('');
    setReceivedDate(toLocalDateInputValue(new Date()));
    setExpectedClearanceDate('');
    setBankName('');
    setBranchName('');
    setNotes('');
    setTourId(null);
    setTours([]);
    setAllocs([emptyAlloc()]);
  }, [open]);

  useEffect(() => {
    if (!open || chartId == null) {
      setTours([]);
      setTourId(null);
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
  }, [open, chartId]);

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
    if (allocatedSum - chequeAmount > 0.001) {
      toast({
        title: 'Allocation amounts exceed cheque amount',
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

    setSubmitting(true);
    try {
      await window.electron.recordCheque(input);
      toast({ title: 'Cheque recorded', variant: 'success' });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: 'Failed to record cheque',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0 max-h-[90vh] flex flex-col">
        <DialogHeader className="px-6 pt-6 pb-3 border-b shrink-0">
          <DialogTitle>Record cheque</DialogTitle>
          <DialogDescription>
            Paper in hand only — customer ledger stays unpaid until you clear
            with a journal.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-4 space-y-4 overflow-y-auto min-h-0 flex-1">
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
              container={selectPortalContainer()}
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
                container={selectPortalContainer()}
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

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Drawer bank (optional)</Label>
              <Input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Customer’s bank name"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Branch (optional)</Label>
              <Input
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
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
                  Code + name. Amounts optional until clearance.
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
                    renderSelectItem={renderAccountSelectItem}
                    renderTriggerValue={renderAccountTriggerValue}
                    disabled={!chartId}
                    container={selectPortalContainer()}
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

        <DialogFooter className="px-6 py-4 border-t shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? 'Saving…' : 'Record'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
