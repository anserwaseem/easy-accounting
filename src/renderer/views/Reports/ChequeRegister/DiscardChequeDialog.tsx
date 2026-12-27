/* eslint-disable react/prop-types -- props typed via DiscardChequeDialogProps */
import { useState } from 'react';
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
import { Label } from '@/renderer/shad/ui/label';
import { Textarea } from '@/renderer/shad/ui/textarea';
import { toast } from '@/renderer/shad/ui/use-toast';

interface DiscardChequeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: Cheque | null;
  onSaved: () => void;
}

export const DiscardChequeDialog: React.FC<DiscardChequeDialogProps> = ({
  open,
  onOpenChange,
  cheque,
  onSaved,
}) => {
  const [notes, setNotes] = useState(cheque?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!cheque?.id) return;
    setSubmitting(true);
    try {
      await window.electron.discardCheque(cheque.id, notes.trim() || null);
      toast({ title: 'Cheque discarded', variant: 'success' });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: 'Discard failed',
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
          <DialogTitle>Discard cheque #{cheque.chequeNumber}</DialogTitle>
          <DialogDescription>
            The cheque will not be deposited. The row stays in the register.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label>Notes (optional)</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. paid online, returned to party"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={submitting}>
            {submitting ? 'Saving…' : 'Discard'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
