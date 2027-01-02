import { memo, useCallback, useState } from 'react';
import VirtualSelect from '@/renderer/components/VirtualSelect';
import type { InventoryBulkEditCol } from './inventoryBulkEdit';
import {
  filterAndRankFamilyHeadOptions,
  type FamilyHeadOptionRow,
} from './familyHeadOptions';

interface InventoryBulkFamilyCellProps {
  inventoryId: number;
  parentId: number | null;
  options: FamilyHeadOptionRow[];
  onWrite: (
    inventoryId: number,
    col: InventoryBulkEditCol,
    raw: string,
  ) => void;
  onCommit: () => void;
}

const InventoryBulkFamilyCellComponent: React.FC<
  InventoryBulkFamilyCellProps
> = ({
  inventoryId,
  parentId,
  options,
  onWrite,
  onCommit,
}: InventoryBulkFamilyCellProps) => {
  const [value, setValue] = useState(parentId ?? 0);

  const handleChange = useCallback(
    (nextValue: string | number) => {
      const nextId = Number(nextValue);
      setValue(nextId);
      onWrite(inventoryId, 'parentId', nextId > 0 ? String(nextId) : '');
      onCommit();
    },
    [inventoryId, onCommit, onWrite],
  );

  // idle: stand alone + heads with variants; typing unlocks orphan matches
  const filterRankOptions = useCallback(
    (opts: FamilyHeadOptionRow[], search: string) =>
      filterAndRankFamilyHeadOptions(opts, search, {
        alwaysIncludeIds: value > 0 ? [value] : [],
      }),
    [value],
  );

  const renderSelectItem = useCallback((item: FamilyHeadOptionRow) => {
    const variants = item.childCount ?? 0;
    return (
      <div className="min-w-0">
        <h2 className="break-words leading-snug">{item.name}</h2>
        {variants > 0 ? (
          <p className="text-xs text-muted-foreground">
            {variants} variant{variants === 1 ? '' : 's'}
          </p>
        ) : null}
      </div>
    );
  }, []);

  return (
    <VirtualSelect
      options={options}
      value={value}
      onChange={handleChange}
      placeholder="Stand alone"
      searchPlaceholder="Belong to…"
      triggerClassName="h-11 md:h-8"
      // family column is ~130px; panel needs room for SKU + variant count
      contentClassName="w-[min(18rem,calc(100vw-2rem))] min-w-[16rem]"
      searchFields={['name']}
      filterRankOptions={filterRankOptions}
      renderSelectItem={renderSelectItem}
    />
  );
};

export const InventoryBulkFamilyCell = memo(InventoryBulkFamilyCellComponent);
