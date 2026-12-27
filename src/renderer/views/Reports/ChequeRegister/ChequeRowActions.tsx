/* eslint-disable react/prop-types -- props typed via ChequeRowActionsProps */
import { useState } from 'react';
import {
  Ban,
  Check,
  FileText,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import type { Cheque } from '@/types';
import { Button } from '@/renderer/shad/ui/button';
import { EditActionButton } from '@/renderer/components/EditActionButton';
import { RowMenu } from '@/renderer/components/RowMenu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/renderer/shad/ui/dropdown-menu';
import { toast } from '@/renderer/shad/ui/use-toast';

interface ChequeRowActionsProps {
  cheque: Cheque;
  clearedJournalId: number | null;
  /** table keeps edit visible; a card puts every action behind one menu */
  variant: 'buttons' | 'menu';
  onEdit: () => void;
  onClear: () => void;
  onBounce: () => void;
  onDiscard: () => void;
  onReopened: () => void;
  onViewJournal: (journalId: number) => void;
}

export const ChequeRowActions: React.FC<ChequeRowActionsProps> = ({
  cheque,
  clearedJournalId,
  variant,
  onEdit,
  onClear,
  onBounce,
  onDiscard,
  onReopened,
  onViewJournal,
}) => {
  const [reopening, setReopening] = useState(false);
  const open = cheque.status === 'pending' || cheque.status === 'bounced';
  const canReopen =
    cheque.status === 'cleared' ||
    cheque.status === 'bounced' ||
    cheque.status === 'discarded';

  const reopen = async () => {
    if (cheque.id == null) return;
    const ok = window.confirm(
      clearedJournalId != null
        ? `Reopen cheque #${cheque.chequeNumber} to pending? This will reverse the clearance journal.`
        : `Reopen cheque #${cheque.chequeNumber} to pending?`,
    );
    if (!ok) return;
    setReopening(true);
    try {
      await window.electron.reopenCheque(cheque.id);
      toast({ title: 'Cheque reopened', variant: 'success' });
      onReopened();
    } catch (err) {
      toast({
        title: 'Failed to reopen cheque',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      });
    } finally {
      setReopening(false);
    }
  };

  const items = (
    <>
      {variant === 'menu' ? (
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="mr-2 h-4 w-4" />
          Edit
        </DropdownMenuItem>
      ) : null}
      {open ? (
        <DropdownMenuItem onSelect={onClear}>
          <Check className="mr-2 h-4 w-4" />
          Clear
        </DropdownMenuItem>
      ) : null}
      {open ? (
        <DropdownMenuItem onSelect={onBounce}>
          <Undo2 className="mr-2 h-4 w-4" />
          Bounce
        </DropdownMenuItem>
      ) : null}
      {canReopen ? (
        <DropdownMenuItem disabled={reopening} onSelect={() => void reopen()}>
          <RotateCcw className="mr-2 h-4 w-4" />
          {reopening ? 'Reopening…' : 'Reopen'}
        </DropdownMenuItem>
      ) : null}
      {cheque.status === 'cleared' && clearedJournalId != null ? (
        <DropdownMenuItem onSelect={() => onViewJournal(clearedJournalId)}>
          <FileText className="mr-2 h-4 w-4" />
          View journal
        </DropdownMenuItem>
      ) : null}
      {open ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={onDiscard}
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <Ban className="mr-2 h-4 w-4" />
            Discard
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );

  if (variant === 'menu') {
    return <RowMenu label="Cheque actions">{items}</RowMenu>;
  }

  return (
    <div className="-ml-2 flex items-center gap-0.5 whitespace-nowrap">
      <EditActionButton
        aria-label="Edit cheque"
        title="Edit cheque"
        onClick={onEdit}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 md:h-8 md:w-8"
            title="More actions"
            aria-label="More actions"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
