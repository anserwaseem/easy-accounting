import type { FC, MouseEvent } from 'react';
import { Button } from '@/renderer/shad/ui/button';
import type { InventoryBulkEditCol } from './inventoryBulkEdit';

interface InventoryBulkEditHeaderProps {
  label: string;
  col: InventoryBulkEditCol;
  disabled?: boolean;
  onFill: (col: InventoryBulkEditCol, label: string) => void;
}

/** column title plus Set, shown only while the grid is in bulk edit */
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
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className="truncate">{label}</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-5 min-w-0 px-1.5 text-[11px] font-medium"
        disabled={disabled}
        onClick={handleFill}
        aria-label={`Set ${label} on visible items`}
      >
        Set
      </Button>
    </span>
  );
};
