import { useCallback, useRef, useState } from 'react';
import type {
  AttributeDefinition,
  BulkPriceListPositionPatch,
  InventoryItem,
} from 'types';
import {
  attributeKeyOfCol,
  buildBulkPriceListPatches,
  countDirtyDraftRows,
  getDraftDisplayValue,
  priceListIdOfCol,
  type InventoryBulkEditCol,
  type InventoryBulkEditDraftFields,
} from './inventoryBulkEdit';

interface UseInventoryBulkEditDraftResult {
  editMode: boolean;
  editSessionKey: number;
  dirtyCount: number;
  saving: boolean;
  setSaving: (value: boolean) => void;
  enterEditMode: (inventory: InventoryItem[]) => void;
  exitEditMode: () => void;
  discardDraft: () => void;
  /** write draft only — no React state (keeps focus while typing) */
  writeDraftField: (
    inventoryId: number,
    col: InventoryBulkEditCol,
    raw: string,
  ) => void;
  /** push dirtyCount into React state (call on blur / navigate / before save) */
  flushDirtyCount: () => number;
  getCellDefaultValue: (
    row: InventoryItem,
    col: InventoryBulkEditCol,
  ) => string;
  buildPatches: (
    inventory: InventoryItem[],
  ) =>
    | { ok: true; patches: BulkPriceListPositionPatch[] }
    | { ok: false; error: string };
  applyPatchesLocally: (
    inventory: InventoryItem[],
    patches: BulkPriceListPositionPatch[],
  ) => InventoryItem[];
  /** sync check without setState — Save enable before blur flush */
  getDirtyCountSnapshot: () => number;
  /** write one value onto every listed row, then remount cells from the draft */
  fillColumn: (
    inventoryIds: readonly number[],
    col: InventoryBulkEditCol,
    raw: string,
  ) => void;
}

export const useInventoryBulkEditDraft = (
  attributeDefs: readonly AttributeDefinition[] = [],
): UseInventoryBulkEditDraftResult => {
  const [editMode, setEditMode] = useState(false);
  const [editSessionKey, setEditSessionKey] = useState(0);
  const [dirtyCount, setDirtyCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const draftRef = useRef<Map<number, InventoryBulkEditDraftFields>>(new Map());
  const originalsRef = useRef<Map<number, InventoryItem>>(new Map());
  const dirtyCountRef = useRef(0);
  const attributeDefsRef = useRef(attributeDefs);
  attributeDefsRef.current = attributeDefs;

  const syncOriginals = useCallback((inventory: InventoryItem[]) => {
    const next = new Map<number, InventoryItem>();
    inventory.forEach((row) => {
      next.set(row.id, row);
    });
    originalsRef.current = next;
  }, []);

  const getDirtyCountSnapshot = useCallback(
    () =>
      countDirtyDraftRows(
        originalsRef.current,
        draftRef.current,
        attributeDefsRef.current,
      ),
    [],
  );

  const flushDirtyCount = useCallback(() => {
    const next = countDirtyDraftRows(
      originalsRef.current,
      draftRef.current,
      attributeDefsRef.current,
    );
    dirtyCountRef.current = next;
    setDirtyCount((prev) => (prev === next ? prev : next));
    return next;
  }, []);

  const enterEditMode = useCallback(
    (inventoryRows: InventoryItem[]) => {
      syncOriginals(inventoryRows);
      draftRef.current = new Map();
      dirtyCountRef.current = 0;
      setDirtyCount(0);
      setEditSessionKey((k) => k + 1);
      setEditMode(true);
    },
    [syncOriginals],
  );

  const exitEditMode = useCallback(() => {
    draftRef.current = new Map();
    dirtyCountRef.current = 0;
    setDirtyCount(0);
    setEditMode(false);
    setEditSessionKey((k) => k + 1);
  }, []);

  const discardDraft = useCallback(() => {
    draftRef.current = new Map();
    dirtyCountRef.current = 0;
    setDirtyCount(0);
    setEditSessionKey((k) => k + 1);
  }, []);

  const writeDraftField = useCallback(
    (inventoryId: number, col: InventoryBulkEditCol, raw: string) => {
      const prev = draftRef.current.get(inventoryId) ?? {};
      const priceListId = priceListIdOfCol(col);
      const attributeKey = attributeKeyOfCol(col);
      // nested maps so the patch builder can tell list prices and attributes
      // apart from the base price / list #
      if (priceListId !== null) {
        draftRef.current.set(inventoryId, {
          ...prev,
          listPrices: { ...(prev.listPrices ?? {}), [priceListId]: raw },
        });
      } else if (attributeKey !== null) {
        draftRef.current.set(inventoryId, {
          ...prev,
          attributes: { ...(prev.attributes ?? {}), [attributeKey]: raw },
        });
      } else {
        draftRef.current.set(inventoryId, { ...prev, [col]: raw });
      }
      // intentionally no setState — keystroke must not re-render virtualized rows
      dirtyCountRef.current = countDirtyDraftRows(
        originalsRef.current,
        draftRef.current,
        attributeDefsRef.current,
      );
    },
    [],
  );

  const fillColumn = useCallback(
    (
      inventoryIds: readonly number[],
      col: InventoryBulkEditCol,
      raw: string,
    ) => {
      inventoryIds.forEach((inventoryId) => {
        writeDraftField(inventoryId, col, raw);
      });
      flushDirtyCount();
      // cells keep the value they mounted with; bump so they reread the draft
      setEditSessionKey((k) => k + 1);
    },
    [flushDirtyCount, writeDraftField],
  );

  const getCellDefaultValue = useCallback(
    (row: InventoryItem, col: InventoryBulkEditCol) => {
      if (!originalsRef.current.has(row.id)) {
        originalsRef.current.set(row.id, row);
      }
      return getDraftDisplayValue(row, col, draftRef.current.get(row.id));
    },
    [],
  );

  const buildPatches = useCallback(
    (inventory: InventoryItem[]) => {
      syncOriginals(inventory);
      return buildBulkPriceListPatches(
        originalsRef.current,
        draftRef.current,
        attributeDefsRef.current,
      );
    },
    [syncOriginals],
  );

  const applyPatchesLocally = useCallback(
    (inventory: InventoryItem[], patches: BulkPriceListPositionPatch[]) => {
      if (patches.length === 0) return inventory;
      const byId = new Map(patches.map((p) => [p.id, p]));
      return inventory.map((row) => {
        const patch = byId.get(row.id);
        if (!patch) return row;
        // list prices must be merged too, else the grid shows stale values
        // until the next refetch
        let nextListPrices = row.listPrices;
        if (patch.listPrices?.length) {
          nextListPrices = { ...(row.listPrices ?? {}) };
          for (const entry of patch.listPrices) {
            if (entry.price == null) {
              delete nextListPrices[entry.priceListId];
            } else {
              nextListPrices[entry.priceListId] = entry.price;
            }
          }
        }
        let nextAttributes = row.attributes;
        if (patch.attributes) {
          nextAttributes = { ...(row.attributes ?? {}) };
          for (const [key, value] of Object.entries(patch.attributes)) {
            if (value === null || value === '') {
              delete nextAttributes[key];
            } else {
              nextAttributes[key] = value;
            }
          }
          if (Object.keys(nextAttributes).length === 0) {
            nextAttributes = undefined;
          }
        }
        return {
          ...row,
          price: patch.price,
          listPosition: patch.listPosition,
          parentId: Object.prototype.hasOwnProperty.call(patch, 'parentId')
            ? patch.parentId
            : row.parentId,
          description: Object.prototype.hasOwnProperty.call(
            patch,
            'description',
          )
            ? patch.description ?? undefined
            : row.description,
          descriptionUrdu: Object.prototype.hasOwnProperty.call(
            patch,
            'descriptionUrdu',
          )
            ? patch.descriptionUrdu ?? undefined
            : row.descriptionUrdu,
          listPrices: nextListPrices,
          attributes: nextAttributes,
        };
      });
    },
    [],
  );

  return {
    editMode,
    editSessionKey,
    dirtyCount,
    saving,
    setSaving,
    enterEditMode,
    exitEditMode,
    discardDraft,
    writeDraftField,
    flushDirtyCount,
    getCellDefaultValue,
    buildPatches,
    applyPatchesLocally,
    getDirtyCountSnapshot,
    fillColumn,
  };
};
