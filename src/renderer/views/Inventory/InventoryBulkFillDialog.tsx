import { useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import type { AttributeDefinition } from 'types';
import { Button } from '@/renderer/shad/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/renderer/shad/ui/dialog';
import { Input } from '@/renderer/shad/ui/input';
import { Label } from '@/renderer/shad/ui/label';
import VirtualSelect from '@/renderer/components/VirtualSelect';
import {
  filterAndRankFamilyHeadOptions,
  type FamilyHeadOptionRow,
} from './familyHeadOptions';
import {
  validateBulkFillValue,
  type InventoryBulkEditCol,
  type InventoryBulkFillTarget,
} from './inventoryBulkEdit';

interface InventoryBulkFillDialogProps {
  open: boolean;
  col: InventoryBulkEditCol | null;
  label: string;
  rowCount: number;
  skippedHeadCount: number;
  attributeValueType?: AttributeDefinition['valueType'];
  familyOptions: FamilyHeadOptionRow[];
  /** phone opens with no column chosen; desktop headers already know the field */
  targets?: readonly InventoryBulkFillTarget[];
  onPick?: (col: InventoryBulkEditCol, label: string) => void;
  onChangeField?: () => void;
  onOpenChange: (open: boolean) => void;
  onApply: (value: string) => void;
}

const itemWord = (count: number): string => (count === 1 ? 'item' : 'items');

/** asks for one value, then hands it back so the grid can draft it onto visible rows */
export const InventoryBulkFillDialog: FC<InventoryBulkFillDialogProps> = ({
  open,
  col,
  label,
  rowCount,
  skippedHeadCount,
  attributeValueType,
  familyOptions,
  targets,
  onPick,
  onChangeField,
  onOpenChange,
  onApply,
}: InventoryBulkFillDialogProps) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [fieldQuery, setFieldQuery] = useState('');
  // family and bool start with no choice so Apply cannot silently write Stand
  // alone / No onto every visible row
  const [hasChoice, setHasChoice] = useState(false);
  const pickingField = col === null;
  const isBool = attributeValueType === 'bool';
  const isFamily = col === 'parentId';
  const canClear = col !== 'price';
  const needsExplicitChoice = isFamily || isBool;
  const visibleTargets = useMemo(() => {
    const query = fieldQuery.trim().toLowerCase();
    if (!targets) return [];
    if (!query) return targets;
    return targets.filter((target) =>
      target.label.toLowerCase().includes(query),
    );
  }, [fieldQuery, targets]);

  // reset the field each time a column is opened so the previous fill cannot leak
  useEffect(() => {
    if (!open) return;
    setValue('');
    setError('');
    setHasChoice(false);
    setFieldQuery('');
  }, [open, col, isBool]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!col) return;
    if (needsExplicitChoice && !hasChoice) {
      setError(isFamily ? 'Choose a family' : 'Choose Yes or No');
      return;
    }
    const parsed = validateBulkFillValue(col, value, attributeValueType);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    onApply(parsed.value);
    onOpenChange(false);
  };

  const descriptionParts = [
    `${rowCount} visible ${itemWord(rowCount)}`,
    skippedHeadCount > 0
      ? `${skippedHeadCount} family ${
          skippedHeadCount === 1 ? 'head stays' : 'heads stay'
        } unchanged`
      : null,
  ].filter((part): part is string => part !== null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {pickingField ? 'Set a field' : `Set ${label}`}
            </DialogTitle>
            <DialogDescription>
              {descriptionParts.join('. ')}.
            </DialogDescription>
          </DialogHeader>
          {pickingField ? (
            <div className="grid gap-2">
              <Label htmlFor="bulk-fill-field-search">Field</Label>
              <Input
                id="bulk-fill-field-search"
                value={fieldQuery}
                onChange={(event) => setFieldQuery(event.target.value)}
                placeholder="Search fields"
                className="text-base md:text-sm"
                autoFocus
              />
              <div className="max-h-[50dvh] overflow-y-auto rounded-md border">
                {visibleTargets.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">
                    No matching field
                  </p>
                ) : (
                  visibleTargets.map((target) => (
                    <button
                      key={target.col}
                      type="button"
                      className="flex h-11 w-full items-center border-b px-3 text-left text-sm last:border-b-0 hover:bg-accent"
                      onClick={() => onPick?.(target.col, target.label)}
                    >
                      {target.label}
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : null}
          {!pickingField && onChangeField ? (
            <Button
              type="button"
              variant="link"
              className="h-11 justify-start px-0 md:h-auto"
              onClick={onChangeField}
            >
              Change field
            </Button>
          ) : null}
          {!pickingField && isFamily ? (
            <div className="grid gap-2">
              <p className="text-sm font-medium">New value</p>
              <VirtualSelect
                options={familyOptions}
                value={hasChoice ? (value === '' ? 0 : Number(value)) : null}
                onChange={(next) => {
                  const nextId = Number(next);
                  setValue(nextId > 0 ? String(nextId) : '');
                  setHasChoice(true);
                  setError('');
                }}
                placeholder="Choose family"
                searchPlaceholder="Belong to…"
                searchFields={['name']}
                filterRankOptions={(opts, search) =>
                  filterAndRankFamilyHeadOptions(opts, search, {
                    alwaysIncludeIds:
                      value !== '' && Number(value) > 0 ? [Number(value)] : [],
                  })
                }
              />
            </div>
          ) : null}
          {!pickingField && isBool ? (
            <div className="grid gap-2">
              <p className="text-sm font-medium">New value</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={
                    hasChoice && value === 'true' ? 'default' : 'outline'
                  }
                  onClick={() => {
                    setValue('true');
                    setHasChoice(true);
                    setError('');
                  }}
                >
                  Yes
                </Button>
                <Button
                  type="button"
                  variant={hasChoice && value === '' ? 'default' : 'outline'}
                  onClick={() => {
                    setValue('');
                    setHasChoice(true);
                    setError('');
                  }}
                >
                  No
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                No clears this field on every visible item.
              </p>
            </div>
          ) : null}
          {!pickingField && !isFamily && !isBool ? (
            <div className="grid gap-2">
              <Label htmlFor="bulk-fill-value">New value</Label>
              <Input
                id="bulk-fill-value"
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setError('');
                }}
                autoFocus
                className="text-base md:text-sm"
                inputMode={
                  col === 'price' ||
                  col === 'listPosition' ||
                  col?.startsWith('list:') ||
                  attributeValueType === 'number'
                    ? 'decimal'
                    : 'text'
                }
              />
              {canClear ? (
                <p className="text-xs text-muted-foreground">
                  Leave blank to clear this field on every visible item.
                </p>
              ) : null}
            </div>
          ) : null}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            {pickingField ? null : (
              <Button
                type="submit"
                disabled={rowCount === 0 || (needsExplicitChoice && !hasChoice)}
              >
                Apply to {rowCount}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
