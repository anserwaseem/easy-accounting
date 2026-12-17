/* eslint-disable react/prop-types -- props typed via PresentBounceDialogProps */
import { useEffect, useState } from 'react';
import type { Cheque } from '@/types';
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
import { AppDateInput } from '@/renderer/components/AppDateInput';
import { toLocalDateInputValue } from '@/renderer/lib/localDate';

export type PresentBounceMode = 'present' | 'bounce';

interface PresentBounceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: Cheque | null;
  mode: PresentBounceMode;
  onSaved: () => void;
}

export const PresentBounceDialog: React.FC<PresentBounceDialogProps> = ({
  open,
  onOpenChange,
  cheque,
  mode,
  onSaved,
}) => {
  const [date, setDate] = useState(toLocalDateInputValue(new Date()));
  const [bankReference, setBankReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(toLocalDateInputValue(new Date()));
    setBankReference('');
    setNotes('');
  }, [open, mode, cheque?.id]);

  const submit = async () => {
    if (!cheque?.id) return;
    if (!date) {
      toast({ title: 'Date required', variant: 'destructive' });
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'bounce') {
        await window.electron.markChequeBounced(
          cheque.id,
          date,
          notes.trim() || null,
        );
        toast({ title: 'Cheque marked bounced', variant: 'success' });
      } else {
        await window.electron.addChequePresentment({
          chequeId: cheque.id,
          presentmentDate: date,
          bankReference: bankReference.trim() || null,
          outcome: 'pending',
          notes: notes.trim() || null,
        });
        toast({ title: 'Presentment recorded', variant: 'success' });
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: mode === 'bounce' ? 'Bounce failed' : 'Presentment failed',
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === 'bounce' ? 'Mark bounced' : 'Present to bank'} #
            {cheque.chequeNumber}
          </DialogTitle>
          <DialogDescription>
            {mode === 'bounce'
              ? 'Bank returned the cheque. Notes appear on the register. Customer stays unpaid.'
              : 'You handed this cheque to the bank for clearing. Does not pay the customer yet — use Clear when the bank confirms.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label>
              {mode === 'bounce' ? 'Bounce date' : 'Presentment date'}
            </Label>
            <AppDateInput value={date} onChange={setDate} />
          </div>
          {mode === 'present' && (
            <div className="grid gap-1.5">
              <Label>Bank reference (optional)</Label>
              <Input
                value={bankReference}
                onChange={(e) => setBankReference(e.target.value)}
              />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label>
              {mode === 'bounce' ? 'Bounce notes' : 'Notes'} (optional)
            </Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'bounce'
                  ? 'e.g. insufficient funds, signature mismatch'
                  : 'Optional note'
              }
            />
            <p className="text-xs text-muted-foreground">
              Shown in the register Notes column.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={mode === 'bounce' ? 'destructive' : 'default'}
            onClick={submit}
            disabled={submitting}
          >
            {submitting
              ? 'Saving…'
              : mode === 'bounce'
              ? 'Bounce'
              : 'Present to bank'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
