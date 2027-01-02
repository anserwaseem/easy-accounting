import type { FC } from 'react';
import { Replace } from 'lucide-react';
import { Button } from '@/renderer/shad/ui/button';

interface InventoryBulkFillBarProps {
  onOpen: () => void;
}

/** one fixed-height control: the field list belongs in the dialog, not on the page */
export const InventoryBulkFillBar: FC<InventoryBulkFillBarProps> = ({
  onOpen,
}: InventoryBulkFillBarProps) => (
  <div className="mb-2 px-2">
    <Button
      type="button"
      variant="outline"
      className="h-11 w-full justify-start gap-2"
      onClick={onOpen}
    >
      <Replace className="h-4 w-4" aria-hidden />
      Set a field on visible items
    </Button>
  </div>
);
