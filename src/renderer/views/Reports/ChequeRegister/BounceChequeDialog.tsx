/* eslint-disable react/prop-types -- props typed via BounceChequeDialogProps */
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

interface BounceChequeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: Cheque | null;
  onSaved: () => void;
}

export const BounceChequeDialog: React.FC<BounceChequeDialogProps> = ({
  open,
  onOpenChange,
  cheque,
  onSaved,
}) => {
  const [date, setDate] = useState(toLocalDateInputValue(new Date()));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(toLocalDateInputValue(new Date()));
    setNotes('');
  }, [open, cheque?.id]);

  const submit = async () => {
    if (!cheque?.id) return;
    if (!date) {
      toast({ title: 'Date required', variant: 'destructive' });
      return;
    }

    setSubmitting(true);
    try {
      await window.electron.markChequeBounced(
        cheque.id,
        date,
        notes.trim() || null,
      );
      toast({ title: 'Cheque marked bounced', variant: 'success' });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: 'Bounce failed',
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
          <DialogTitle>Bounce cheque #{cheque.chequeNumber}</DialogTitle>
          <DialogDescription>
            Bank returned the cheque. Customer stays unpaid.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label>Bounce date</Label>
            <AppDateInput value={date} onChange={setDate} />
          </div>
          <div className="grid gap-1.5">
            <Label>Notes (optional)</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. insufficient funds"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={submitting}>
            {submitting ? 'Saving…' : 'Bounce'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
