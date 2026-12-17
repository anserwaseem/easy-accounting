/* eslint-disable react/prop-types -- props typed via BounceHistoryDialogProps */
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
import { formatDisplayDate } from '@/lib/displayDate';
import { listBouncePresentments } from './allocationSummary';

interface BounceHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: Cheque | null;
}

export const BounceHistoryDialog: React.FC<BounceHistoryDialogProps> = ({
  open,
  onOpenChange,
  cheque,
}) => {
  if (!cheque) return null;

  const bounces = listBouncePresentments(cheque);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Bounce history · #{cheque.chequeNumber}</DialogTitle>
          <DialogDescription>
            {bounces.length === 0
              ? 'No bounce recorded for this cheque.'
              : `${bounces.length} bounce${bounces.length === 1 ? '' : 's'}`}
          </DialogDescription>
        </DialogHeader>

        {bounces.length > 0 ? (
          <ol className="space-y-3 py-1">
            {bounces.map((p, idx) => (
              <li
                key={p.id ?? `${p.attemptNumber}-${p.presentmentDate}`}
                className="rounded-md border px-3 py-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">
                    Bounce {idx + 1}
                    {p.attemptNumber > 0 ? (
                      <span className="text-muted-foreground font-normal">
                        {' '}
                        · attempt {p.attemptNumber}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatDisplayDate(p.presentmentDate)}
                  </span>
                </div>
                {p.notes?.trim() ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {p.notes.trim()}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground italic">
                    No notes
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
