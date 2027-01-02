import {
  memo,
  useCallback,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import type { InventoryBulkEditCol } from './inventoryBulkEdit';

interface InventoryBulkBoolCellProps {
  inventoryId: number;
  col: InventoryBulkEditCol;
  /** only used on mount / editSessionKey remount — not updated while typing */
  defaultValue: string;
  editSessionKey: number;
  ariaLabel: string;
  onWrite: (
    inventoryId: number,
    col: InventoryBulkEditCol,
    raw: string,
  ) => void;
  onBlurCommit: (
    inventoryId: number,
    col: InventoryBulkEditCol,
    raw: string,
    relatedTarget: EventTarget | null,
  ) => void;
  onNavigate: (
    inventoryId: number,
    col: InventoryBulkEditCol,
    key: string,
    raw: string,
    shiftKey: boolean,
  ) => void;
}

const NAV_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Enter',
  'Tab',
]);

const checkedValue = (checked: boolean): string => (checked ? 'true' : '');

const InventoryBulkBoolCellComponent = ({
  inventoryId,
  col,
  defaultValue,
  editSessionKey,
  ariaLabel,
  onWrite,
  onBlurCommit,
  onNavigate,
}: InventoryBulkBoolCellProps) => {
  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      onWrite(inventoryId, col, checkedValue(e.target.checked));
    },
    [col, inventoryId, onWrite],
  );

  const handleBlur = useCallback(
    (e: FocusEvent<HTMLInputElement>) => {
      onBlurCommit(
        inventoryId,
        col,
        checkedValue(e.target.checked),
        e.relatedTarget,
      );
    },
    [col, inventoryId, onBlurCommit],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (!NAV_KEYS.has(e.key)) return;
      e.preventDefault();
      onNavigate(
        inventoryId,
        col,
        e.key,
        checkedValue(e.currentTarget.checked),
        e.shiftKey,
      );
    },
    [col, inventoryId, onNavigate],
  );

  // native checkbox so Tab/arrow focus still finds an input[data-col]
  // the label is the phone hit target; the box itself stays small
  return (
    <label
      key={editSessionKey}
      className="flex h-11 w-full items-center md:h-8"
    >
      <input
        type="checkbox"
        data-inventory-id={inventoryId}
        data-col={col}
        defaultChecked={defaultValue === 'true'}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        aria-label={ariaLabel}
        className="h-5 w-5 accent-primary"
      />
    </label>
  );
};

export const InventoryBulkBoolCell = memo(InventoryBulkBoolCellComponent);
