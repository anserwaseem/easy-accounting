import type { FC, MouseEvent } from 'react';
import { Replace } from 'lucide-react';
import { Button } from '@/renderer/shad/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/renderer/shad/ui/tooltip';
import type { InventoryBulkEditCol } from './inventoryBulkEdit';

interface InventoryBulkEditHeaderProps {
  label: string;
  col: InventoryBulkEditCol;
  disabled?: boolean;
  onFill: (col: InventoryBulkEditCol, label: string) => void;
}

/** column title plus a distinct Set control, shown only while the grid is in bulk edit */
export const InventoryBulkEditHeader: FC<InventoryBulkEditHeaderProps> = ({
  label,
  col,
  disabled = false,
  onFill,
}: InventoryBulkEditHeaderProps) => {
  const handleFill = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onFill(col, label);
  };

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="truncate font-medium text-foreground">{label}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-5 shrink-0 gap-0.5 border-border bg-background px-1.5 text-[10px] font-semibold uppercase tracking-wide text-foreground shadow-none hover:bg-accent md:h-5"
            disabled={disabled}
            onClick={handleFill}
            aria-label={`Set ${label} on visible items`}
          >
            <Replace className="h-3 w-3" aria-hidden />
            Set
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Set {label} on every visible item
        </TooltipContent>
      </Tooltip>
    </span>
  );
};
