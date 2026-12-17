/* eslint-disable react/prop-types -- props typed via ClearChequeDialogProps */
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Account, Cheque, ClearChequeInput } from '@/types';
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
import { Checkbox } from '@/renderer/shad/ui/checkbox';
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

interface ClearChequeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: Cheque | null;
  accounts: Account[];
  onSaved: () => void;
}

const emptyAlloc = (): AllocDraft => ({
  key: `${Date.now()}-${Math.random()}`,
  accountId: null,
  amount: '',
});

export const ClearChequeDialog: React.FC<ClearChequeDialogProps> = ({
  open,
  onOpenChange,
  cheque,
  accounts,
  onSaved,
}) => {
  const [actualClearanceDate, setActualClearanceDate] = useState(
    toLocalDateInputValue(new Date()),
  );
  const [postJournal, setPostJournal] = useState(false);
  const [bankAccountId, setBankAccountId] = useState<number | null>(null);
  const [allocs, setAllocs] = useState<AllocDraft[]>([emptyAlloc()]);
  const [submitting, setSubmitting] = useState(false);

  const accountsForAgent = useMemo(
    () =>
      cheque == null
        ? []
        : accounts.filter((a) => a.chartId === cheque.chartId),
    [accounts, cheque],
  );

  useEffect(() => {
    if (!open || !cheque) return;
    setActualClearanceDate(toLocalDateInputValue(new Date()));
    setPostJournal(false);
    setBankAccountId(null);
    if (cheque.allocations?.length) {
      setAllocs(
        cheque.allocations.map((a) => ({
          key: `${a.accountId}-${a.id ?? Math.random()}`,
          accountId: a.accountId,
          amount: a.amount ? String(a.amount) : '',
        })),
      );
    } else {
      setAllocs([emptyAlloc()]);
    }
  }, [open, cheque]);

  const allocatedSum = allocs.reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const chequeAmount = cheque?.amount ?? 0;

  const submit = async () => {
    if (!cheque?.id) return;
    if (!actualClearanceDate) {
      toast({ title: 'Cleared-on date required', variant: 'destructive' });
      return;
    }

    const allocations = allocs
      .filter((a) => a.accountId != null)
      .map((a) => ({
        accountId: a.accountId!,
        amount: a.amount === '' ? 0 : Number(a.amount) || 0,
      }));

    if (postJournal) {
      if (!bankAccountId) {
        toast({
          title: 'Debit account required',
          description: 'Pick the bank/cash account to debit.',
          variant: 'destructive',
        });
        return;
      }
      if (
        allocations.length === 0 ||
        allocations.some((a) => a.amount <= 0) ||
        Math.abs(allocatedSum - chequeAmount) >= 0.001
      ) {
        toast({
          title: 'Journal needs full allocation amounts',
          description: 'Amounts must sum exactly to the cheque total.',
          variant: 'destructive',
        });
        return;
      }
    } else if (allocatedSum - chequeAmount > 0.001) {
      toast({
        title: 'Allocation amounts exceed cheque amount',
        variant: 'destructive',
      });
      return;
    }

    const input: ClearChequeInput = {
      chequeId: cheque.id,
      actualClearanceDate,
      postJournal,
      bankAccountId: postJournal ? bankAccountId : null,
      allocations,
    };

    setSubmitting(true);
    try {
      await window.electron.clearCheque(input);
      toast({
        title: postJournal ? 'Cheque cleared with journal' : 'Cheque cleared',
        variant: 'success',
      });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: 'Failed to clear cheque',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!cheque) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0 max-h-[90vh] flex flex-col">
        <DialogHeader className="px-6 pt-6 pb-3 border-b shrink-0">
          <DialogTitle>Clear cheque #{cheque.chequeNumber}</DialogTitle>
          <DialogDescription>
            Amount {chequeAmount.toLocaleString()}. Ledger stays unchanged
            unless you post a receipt journal.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-4 space-y-4 overflow-y-auto min-h-0 flex-1">
          <div className="grid gap-1.5">
            <Label>Cleared on</Label>
            <AppDateInput
              value={actualClearanceDate}
              onChange={setActualClearanceDate}
            />
            <p className="text-xs text-muted-foreground">
              Bank-confirmed date (shown on the register as Cleared on).
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-md border p-3">
            <Checkbox
              id="post-journal"
              checked={postJournal}
              onCheckedChange={(v) => setPostJournal(v === true)}
              className="mt-0.5"
            />
            <div className="grid gap-0.5">
              <Label htmlFor="post-journal">Post receipt journal</Label>
              <p className="text-xs text-muted-foreground">
                Debit a cash/bank account, credit the customer allocations.
              </p>
            </div>
          </div>

          {postJournal && (
            <div className="grid gap-1.5">
              <Label>Debit account (cash / bank / etc.)</Label>
              <VirtualSelect
                options={accounts}
                value={bankAccountId}
                onChange={(v) => setBankAccountId(Number(v))}
                placeholder="Search any account…"
                searchFields={['name', 'code', 'headName']}
                searchPlaceholder="Search name, code, or head…"
                renderSelectItem={renderAccountSelectItem}
                renderTriggerValue={renderAccountTriggerValue}
                container={selectPortalContainer()}
              />
            </div>
          )}

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label>Customer allocations</Label>
                <p className="text-xs text-muted-foreground">
                  Amounts optional unless posting a journal.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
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
            <p className="text-xs text-muted-foreground">
              Allocated {allocatedSum.toLocaleString()} · remainder{' '}
              {(chequeAmount - allocatedSum).toLocaleString()}
            </p>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? 'Saving…' : 'Clear'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
