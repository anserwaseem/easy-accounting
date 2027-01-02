import type {
  AttributeDefinition,
  BulkPriceListPositionPatch,
  InventoryItem,
} from 'types';
import {
  attributeInputValue,
  coerceAttributeValue,
  formatAttributeValue,
} from './inventoryQuery';

/**
 * Editable columns. Beyond the base price and list #, each active price list
 * contributes a column identified as `list:<priceListId>` so a business can
 * maintain several named prices per item without a code change. Visible
 * custom attributes use `attr:<key>` the same way.
 */
export type InventoryBulkEditCol =
  | 'price'
  | 'listPosition'
  | 'parentId'
  | 'description'
  | 'descriptionUrdu'
  | `list:${number}`
  | `attr:${string}`;

export interface InventoryBulkEditDraftFields {
  price?: string;
  listPosition?: string;
  parentId?: string;
  description?: string;
  descriptionUrdu?: string;
  /** keyed by price list id, as typed */
  listPrices?: Record<number, string>;
  /** keyed by attribute definition key, as typed */
  attributes?: Record<string, string>;
}

/** Builds the column id for a price list. */
export const priceListCol = (priceListId: number): InventoryBulkEditCol =>
  `list:${priceListId}`;

/** Extracts the price list id from a column id, or null for base columns. */
export const priceListIdOfCol = (col: InventoryBulkEditCol): number | null => {
  if (!col.startsWith('list:')) return null;
  const id = Number(col.slice('list:'.length));
  return Number.isFinite(id) ? id : null;
};

/** Builds the column id for a custom attribute. */
export const attributeCol = (key: string): InventoryBulkEditCol =>
  `attr:${key}`;

/** Extracts the attribute key from a column id, or null for other columns. */
export const attributeKeyOfCol = (col: InventoryBulkEditCol): string | null => {
  if (!col.startsWith('attr:')) return null;
  const key = col.slice('attr:'.length);
  return key === '' ? null : key;
};

const attributeDefByKey = (
  definitions: readonly AttributeDefinition[] | undefined,
  key: string,
): AttributeDefinition | undefined =>
  definitions?.find((def) => def.key === key);

/** stored value after coercing the typed draft, or null when cleared */
export const parseAttributeInput = (
  raw: string,
  valueType: AttributeDefinition['valueType'] = 'text',
): unknown | null => {
  const coerced = coerceAttributeValue(raw, valueType);
  return coerced === '' ? null : coerced;
};

const storedAttributeValue = (
  row: InventoryItem,
  key: string,
): unknown | null => {
  const value = row.attributes?.[key];
  if (value === null || value === undefined || value === '') return null;
  return value;
};

const attributesEqual = (a: unknown | null, b: unknown | null): boolean => {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
};

/** A list price as stored, or null when the item is not priced on that list. */
export const getRowListPrice = (
  row: InventoryItem,
  priceListId: number,
): number | null => {
  const value = row.listPrices?.[priceListId];
  return typeof value === 'number' ? value : null;
};

export const formatListPriceDisplay = (value: number | null): string =>
  value == null ? '' : String(value);

/** empty clears the price on that list; otherwise a number ≥ 0 */
export const parseListPriceInput = (
  raw: string,
): { ok: true; value: number | null } | { ok: false; error: string } => {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) {
    return { ok: false, error: 'Price must be a number ≥ 0' };
  }
  return { ok: true, value: n };
};

export const INVENTORY_BULK_EDIT_COLS: InventoryBulkEditCol[] = [
  'listPosition',
  'price',
];

/** builds Tab/arrow order from currently visible editable columns */
export const buildInventoryBulkEditCols = (options: {
  showListPosition: boolean;
  showDescription: boolean;
  showDescriptionUrdu: boolean;
  priceListIds: number[];
  attributeKeys?: string[];
}): InventoryBulkEditCol[] => {
  const cols: InventoryBulkEditCol[] = [];
  if (options.showListPosition) cols.push('listPosition');
  if (options.showDescription) cols.push('description');
  if (options.showDescriptionUrdu) cols.push('descriptionUrdu');
  cols.push('price');
  options.priceListIds.forEach((id) => cols.push(priceListCol(id)));
  (options.attributeKeys ?? []).forEach((key) => cols.push(attributeCol(key)));
  return cols;
};

export interface InventoryBulkFillTarget {
  col: InventoryBulkEditCol;
  label: string;
}

/** fillable columns currently on screen, including Family which Tab skips */
export const listInventoryBulkFillTargets = (options: {
  showListPosition: boolean;
  showFamily: boolean;
  showDescription: boolean;
  showDescriptionUrdu: boolean;
  priceLists: ReadonlyArray<{ id: number; name: string }>;
  attributes: ReadonlyArray<{
    key: string;
    label: string;
    unit?: string | null;
  }>;
}): InventoryBulkFillTarget[] => {
  const targets: InventoryBulkFillTarget[] = [];
  if (options.showListPosition) {
    targets.push({ col: 'listPosition', label: 'List #' });
  }
  if (options.showFamily) {
    targets.push({ col: 'parentId', label: 'Family' });
  }
  if (options.showDescription) {
    targets.push({ col: 'description', label: 'Description' });
  }
  if (options.showDescriptionUrdu) {
    targets.push({ col: 'descriptionUrdu', label: 'Description (Urdu)' });
  }
  targets.push({ col: 'price', label: 'Price' });
  options.priceLists.forEach((list) => {
    targets.push({ col: priceListCol(list.id), label: list.name });
  });
  options.attributes.forEach((def) => {
    targets.push({
      col: attributeCol(def.key),
      label: def.unit ? `${def.label} (${def.unit})` : def.label,
    });
  });
  return targets;
};

export const formatListPositionDisplay = (
  value: number | null | undefined,
): string => (value == null ? '' : String(value));

export const formatPriceDisplay = (value: number): string => String(value);

export const formatDescriptionDisplay = (
  value: string | null | undefined,
): string => value ?? '';

/** empty / whitespace → null; otherwise trimmed text */
export const parseDescriptionInput = (
  raw: string,
): { ok: true; value: string | null } => {
  const trimmed = raw.trim();
  return { ok: true, value: trimmed === '' ? null : trimmed };
};

export const getDraftDisplayValue = (
  row: InventoryItem,
  col: InventoryBulkEditCol,
  draft: InventoryBulkEditDraftFields | undefined,
): string => {
  if (col === 'price') {
    return draft?.price !== undefined
      ? draft.price
      : formatPriceDisplay(row.price);
  }
  if (col === 'parentId') {
    if (draft?.parentId !== undefined) return draft.parentId;
    return row.parentId == null ? '' : String(row.parentId);
  }
  if (col === 'description') {
    return draft?.description !== undefined
      ? draft.description
      : formatDescriptionDisplay(row.description);
  }
  if (col === 'descriptionUrdu') {
    return draft?.descriptionUrdu !== undefined
      ? draft.descriptionUrdu
      : formatDescriptionDisplay(row.descriptionUrdu);
  }
  const priceListId = priceListIdOfCol(col);
  if (priceListId !== null) {
    const typed = draft?.listPrices?.[priceListId];
    return typed !== undefined
      ? typed
      : formatListPriceDisplay(getRowListPrice(row, priceListId));
  }
  const attributeKey = attributeKeyOfCol(col);
  if (attributeKey !== null) {
    const typed = draft?.attributes?.[attributeKey];
    return typed !== undefined
      ? typed
      : attributeInputValue(row.attributes?.[attributeKey]);
  }
  return draft?.listPosition !== undefined
    ? draft.listPosition
    : formatListPositionDisplay(row.listPosition);
};

/** empty list # → null; otherwise non-negative whole number (matches inventorySchemas) */
export const parseListPositionInput = (
  raw: string,
): { ok: true; value: number | null } | { ok: false; error: string } => {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { ok: true, value: null };
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    return {
      ok: false,
      error: 'List # must be a non-negative whole number',
    };
  }
  return { ok: true, value: n };
};

export const parsePriceInput = (
  raw: string,
): { ok: true; value: number } | { ok: false; error: string } => {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { ok: false, error: 'Price is required' };
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) {
    return { ok: false, error: 'Price must be a number ≥ 0' };
  }
  return { ok: true, value: n };
};

export const isDraftRowDirty = (
  row: InventoryItem,
  draft: InventoryBulkEditDraftFields | undefined,
  attributeDefs?: readonly AttributeDefinition[],
): boolean => {
  if (!draft) return false;
  if (draft.price !== undefined) {
    const parsed = parsePriceInput(draft.price);
    if (!parsed.ok || parsed.value !== row.price) return true;
  }
  if (draft.listPosition !== undefined) {
    const parsed = parseListPositionInput(draft.listPosition);
    const original = row.listPosition ?? null;
    if (!parsed.ok || parsed.value !== original) return true;
  }
  if (draft.parentId !== undefined) {
    const parsed = parseFamilyParentInput(draft.parentId);
    const original = row.parentId ?? null;
    if (!parsed.ok || parsed.value !== original) return true;
  }
  if (draft.description !== undefined) {
    const parsed = parseDescriptionInput(draft.description);
    const original = parseDescriptionInput(
      formatDescriptionDisplay(row.description),
    ).value;
    if (parsed.value !== original) return true;
  }
  if (draft.descriptionUrdu !== undefined) {
    const parsed = parseDescriptionInput(draft.descriptionUrdu);
    const original = parseDescriptionInput(
      formatDescriptionDisplay(row.descriptionUrdu),
    ).value;
    if (parsed.value !== original) return true;
  }
  if (draft.listPrices) {
    for (const [key, raw] of Object.entries(draft.listPrices)) {
      const parsed = parseListPriceInput(raw);
      const original = getRowListPrice(row, Number(key));
      if (!parsed.ok || parsed.value !== original) return true;
    }
  }
  if (draft.attributes) {
    for (const [key, raw] of Object.entries(draft.attributes)) {
      const valueType =
        attributeDefByKey(attributeDefs, key)?.valueType ?? 'text';
      const next = parseAttributeInput(raw, valueType);
      if (!attributesEqual(next, storedAttributeValue(row, key))) return true;
    }
  }
  return false;
};

export const countDirtyDraftRows = (
  originalsById: Map<number, InventoryItem>,
  draftById: Map<number, InventoryBulkEditDraftFields>,
  attributeDefs?: readonly AttributeDefinition[],
): number => {
  let count = 0;
  draftById.forEach((draft, id) => {
    const row = originalsById.get(id);
    if (row && isDraftRowDirty(row, draft, attributeDefs)) {
      count += 1;
    }
  });
  return count;
};

/** empty means standalone/head; otherwise a positive inventory head id */
export function parseFamilyParentInput(
  raw: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  const id = Number(trimmed);
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, error: 'Family head is invalid' };
  }
  return { ok: true, value: id };
}

/**
 * builds save payload from draft overlay. returns error if any dirty cell is invalid.
 */
export const buildBulkPriceListPatches = (
  originalsById: Map<number, InventoryItem>,
  draftById: Map<number, InventoryBulkEditDraftFields>,
  attributeDefs?: readonly AttributeDefinition[],
):
  | { ok: true; patches: BulkPriceListPositionPatch[] }
  | { ok: false; error: string } => {
  const patches: BulkPriceListPositionPatch[] = [];

  const ids = Array.from(draftById.keys());
  for (const id of ids) {
    const draft = draftById.get(id);
    const row = originalsById.get(id);
    if (!draft || !row || !isDraftRowDirty(row, draft, attributeDefs)) continue;

    let { price } = row;
    if (draft.price !== undefined) {
      const parsed = parsePriceInput(draft.price);
      if (!parsed.ok) {
        return { ok: false, error: `${row.name}: ${parsed.error}` };
      }
      price = parsed.value;
    }

    let listPosition = row.listPosition ?? null;
    if (draft.listPosition !== undefined) {
      const parsed = parseListPositionInput(draft.listPosition);
      if (!parsed.ok) {
        return { ok: false, error: `${row.name}: ${parsed.error}` };
      }
      listPosition = parsed.value;
    }

    let parentId: number | null | undefined;
    if (draft.parentId !== undefined) {
      const parsed = parseFamilyParentInput(draft.parentId);
      if (!parsed.ok) {
        return { ok: false, error: `${row.name}: ${parsed.error}` };
      }
      if (parsed.value !== (row.parentId ?? null)) {
        parentId = parsed.value;
      }
    }

    let description: string | null | undefined;
    if (draft.description !== undefined) {
      const parsed = parseDescriptionInput(draft.description);
      const original = parseDescriptionInput(
        formatDescriptionDisplay(row.description),
      ).value;
      if (parsed.value !== original) {
        description = parsed.value;
      }
    }

    let descriptionUrdu: string | null | undefined;
    if (draft.descriptionUrdu !== undefined) {
      const parsed = parseDescriptionInput(draft.descriptionUrdu);
      const original = parseDescriptionInput(
        formatDescriptionDisplay(row.descriptionUrdu),
      ).value;
      if (parsed.value !== original) {
        descriptionUrdu = parsed.value;
      }
    }

    const listPrices: Array<{ priceListId: number; price: number | null }> = [];
    if (draft.listPrices) {
      for (const [key, raw] of Object.entries(draft.listPrices)) {
        const priceListId = Number(key);
        const parsed = parseListPriceInput(raw);
        if (!parsed.ok) {
          return { ok: false, error: `${row.name}: ${parsed.error}` };
        }
        if (parsed.value !== getRowListPrice(row, priceListId)) {
          listPrices.push({ priceListId, price: parsed.value });
        }
      }
    }

    const attributes: Record<string, unknown | null> = {};
    if (draft.attributes) {
      for (const [key, raw] of Object.entries(draft.attributes)) {
        const valueType =
          attributeDefByKey(attributeDefs, key)?.valueType ?? 'text';
        const next = parseAttributeInput(raw, valueType);
        if (!attributesEqual(next, storedAttributeValue(row, key))) {
          attributes[key] = next;
        }
      }
    }

    patches.push({
      id,
      price,
      listPosition,
      ...(parentId !== undefined ? { parentId } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(descriptionUrdu !== undefined ? { descriptionUrdu } : {}),
      ...(listPrices.length > 0 ? { listPrices } : {}),
      ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
    });
  }

  return { ok: true, patches };
};

export interface BulkEditChangeRow {
  id: number;
  name: string;
  /** set only when price changed */
  priceFrom?: number;
  priceTo?: number;
  /** set only when list # changed */
  listFrom?: number | null;
  listTo?: number | null;
  /** set only when family changed */
  familyFrom?: string;
  familyTo?: string;
  /** set only when English description changed */
  descriptionFrom?: string;
  descriptionTo?: string;
  /** set only when Urdu description changed */
  descriptionUrduFrom?: string;
  descriptionUrduTo?: string;
  /** one entry per changed price list */
  priceListChanges?: Array<{
    priceListId: number;
    from: number | null;
    to: number | null;
  }>;
  /** one entry per changed custom attribute */
  attributeChanges?: Array<{
    key: string;
    label: string;
    from: string;
    to: string;
  }>;
}

export interface BulkEditChangeSummary {
  rows: BulkEditChangeRow[];
  /** how many item rows were omitted after maxRows */
  truncatedCount: number;
  /** distinct inventory rows in the patch set */
  itemCount: number;
  /** true if any row has a price change (for table column) */
  hasPriceChanges: boolean;
  /** true if any row has a list # change */
  hasListChanges: boolean;
  /** true if any row changed family */
  hasFamilyChanges: boolean;
  /** true if any row changed English description */
  hasDescriptionChanges: boolean;
  /** true if any row changed Urdu description */
  hasDescriptionUrduChanges: boolean;
  /** true if any row changed a named price list */
  hasPriceListChanges: boolean;
  /** true if any row changed a custom attribute */
  hasAttributeChanges: boolean;
}

const formatListPosLabel = (value: number | null): string =>
  value == null ? '—' : String(value);

/**
 * one row per item with only changed fields filled. call only on Save click.
 * omit maxRows to show every item (dialog scrolls); pass maxRows to truncate.
 */
export const buildBulkEditChangeSummary = (
  originalsById: Map<number, InventoryItem>,
  patches: BulkPriceListPositionPatch[],
  maxRows?: number,
  attributeDefs?: readonly AttributeDefinition[],
): BulkEditChangeSummary => {
  const rows: BulkEditChangeRow[] = [];
  let hasPriceChanges = false;
  let hasListChanges = false;
  let hasFamilyChanges = false;
  let hasDescriptionChanges = false;
  let hasDescriptionUrduChanges = false;
  let hasPriceListChanges = false;
  let hasAttributeChanges = false;

  const attrLabel = (key: string): string =>
    attributeDefByKey(attributeDefs, key)?.label ?? key;
  const attrDisplay = (value: unknown): string => {
    const text = formatAttributeValue(value);
    return text === '' ? '—' : text;
  };

  const descLabel = (value: string | null | undefined): string =>
    value?.trim() ? value.trim() : '—';

  for (const patch of patches) {
    const original = originalsById.get(patch.id);
    if (!original) continue;

    const row: BulkEditChangeRow = {
      id: patch.id,
      name: original.name,
    };

    if (patch.price !== original.price) {
      row.priceFrom = original.price;
      row.priceTo = patch.price;
      hasPriceChanges = true;
    }

    const oldList = original.listPosition ?? null;
    if (patch.listPosition !== oldList) {
      row.listFrom = oldList;
      row.listTo = patch.listPosition;
      hasListChanges = true;
    }

    if (
      Object.prototype.hasOwnProperty.call(patch, 'parentId') &&
      patch.parentId !== (original.parentId ?? null)
    ) {
      const oldHead =
        original.parentId == null
          ? 'Stand alone'
          : originalsById.get(original.parentId)?.name ??
            `Item #${original.parentId}`;
      const newHead =
        patch.parentId == null
          ? 'Stand alone'
          : originalsById.get(patch.parentId)?.name ??
            `Item #${patch.parentId}`;
      row.familyFrom = oldHead;
      row.familyTo = newHead;
      hasFamilyChanges = true;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'description')) {
      row.descriptionFrom = descLabel(original.description);
      row.descriptionTo = descLabel(patch.description);
      hasDescriptionChanges = true;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'descriptionUrdu')) {
      row.descriptionUrduFrom = descLabel(original.descriptionUrdu);
      row.descriptionUrduTo = descLabel(patch.descriptionUrdu);
      hasDescriptionUrduChanges = true;
    }

    if (patch.listPrices?.length) {
      row.priceListChanges = patch.listPrices.map((entry) => ({
        priceListId: entry.priceListId,
        from: getRowListPrice(original, entry.priceListId),
        to: entry.price,
      }));
      hasPriceListChanges = true;
    }

    if (patch.attributes && Object.keys(patch.attributes).length > 0) {
      row.attributeChanges = Object.entries(patch.attributes).map(
        ([key, value]) => ({
          key,
          label: attrLabel(key),
          from: attrDisplay(original.attributes?.[key]),
          to: attrDisplay(value),
        }),
      );
      hasAttributeChanges = true;
    }

    if (
      row.priceTo !== undefined ||
      row.listTo !== undefined ||
      row.familyTo !== undefined ||
      row.descriptionTo !== undefined ||
      row.descriptionUrduTo !== undefined ||
      row.priceListChanges?.length ||
      row.attributeChanges?.length
    ) {
      rows.push(row);
    }
  }

  const limit = maxRows ?? rows.length;
  const truncatedCount = Math.max(0, rows.length - limit);
  return {
    rows: rows.slice(0, limit),
    truncatedCount,
    itemCount: patches.length,
    hasPriceChanges,
    hasListChanges,
    hasFamilyChanges,
    hasDescriptionChanges,
    hasDescriptionUrduChanges,
    hasPriceListChanges,
    hasAttributeChanges,
  };
};

export { formatListPosLabel };

export const focusInventoryBulkEditCell = (
  inventoryId: number,
  col: InventoryBulkEditCol,
): boolean => {
  const el = document.querySelector<HTMLInputElement>(
    `input[data-inventory-id="${inventoryId}"][data-col="${col}"]`,
  );
  if (!el) return false;
  el.focus({ preventScroll: true });
  // checkbox.select() is a no-op or throws depending on the engine
  if (el.type !== 'checkbox') el.select();
  return true;
};

export const scheduleFocusInventoryBulkEditCell = (
  inventoryId: number,
  col: InventoryBulkEditCol,
  attempts = 24,
): void => {
  let left = attempts;
  const tryFocus = () => {
    if (focusInventoryBulkEditCell(inventoryId, col)) return;
    left -= 1;
    if (left <= 0) return;
    requestAnimationFrame(tryFocus);
  };
  requestAnimationFrame(tryFocus);
};

export const resolveNextBulkEditTarget = (
  viewRows: InventoryItem[],
  currentId: number,
  currentCol: InventoryBulkEditCol,
  key: string,
  shiftKey: boolean,
  editableCols: InventoryBulkEditCol[] = INVENTORY_BULK_EDIT_COLS,
): {
  inventoryId: number;
  col: InventoryBulkEditCol;
  rowIndex: number;
} | null => {
  const rowIndex = viewRows.findIndex((r) => r.id === currentId);
  if (rowIndex < 0) return null;

  const colIndex = editableCols.indexOf(currentCol);
  if (colIndex < 0) return null;

  if (key === 'ArrowLeft') {
    const nextCol = editableCols[Math.max(0, colIndex - 1)];
    return { inventoryId: currentId, col: nextCol, rowIndex };
  }
  if (key === 'ArrowRight') {
    const nextCol =
      editableCols[Math.min(editableCols.length - 1, colIndex + 1)];
    return { inventoryId: currentId, col: nextCol, rowIndex };
  }
  if (key === 'ArrowUp' || (key === 'Enter' && shiftKey)) {
    const nextRow = rowIndex - 1;
    if (nextRow < 0) return null;
    return {
      inventoryId: viewRows[nextRow].id,
      col: currentCol,
      rowIndex: nextRow,
    };
  }
  if (key === 'ArrowDown' || key === 'Enter') {
    const nextRow = rowIndex + 1;
    if (nextRow >= viewRows.length) return null;
    return {
      inventoryId: viewRows[nextRow].id,
      col: currentCol,
      rowIndex: nextRow,
    };
  }
  if (key === 'Tab') {
    if (shiftKey) {
      if (colIndex > 0) {
        return {
          inventoryId: currentId,
          col: editableCols[colIndex - 1],
          rowIndex,
        };
      }
      const nextRow = rowIndex - 1;
      if (nextRow < 0) return null;
      return {
        inventoryId: viewRows[nextRow].id,
        col: editableCols[editableCols.length - 1],
        rowIndex: nextRow,
      };
    }
    if (colIndex < editableCols.length - 1) {
      return {
        inventoryId: currentId,
        col: editableCols[colIndex + 1],
        rowIndex,
      };
    }
    const nextRow = rowIndex + 1;
    if (nextRow >= viewRows.length) return null;
    return {
      inventoryId: viewRows[nextRow].id,
      col: editableCols[0],
      rowIndex: nextRow,
    };
  }
  return null;
};

/**
 * The price-list changes to send for one item, from what is typed in the edit
 * dialog against what is stored.
 *
 * Only differences are returned: sending an unchanged price would rewrite the
 * row and count as an update for no reason. An empty box is a null price, which
 * takes the item off that list; zero is a real price of zero, and the two must
 * not collapse into each other. Text that is not a number is dropped rather
 * than sent as NaN.
 */
export const changedListPrices = (
  priceLists: readonly { id: number }[],
  typed: Record<number, string>,
  row: InventoryItem,
): Array<{ priceListId: number; price: number | null }> =>
  priceLists
    .map((list) => {
      const raw = (typed[list.id] ?? '').trim();
      return {
        priceListId: list.id,
        price: raw === '' ? null : Number(raw),
        stored: getRowListPrice(row, list.id),
      };
    })
    .filter(
      ({ price, stored }) =>
        price !== stored && (price === null || Number.isFinite(price)),
    )
    .map(({ priceListId, price }) => ({ priceListId, price }));

/**
 * normalises a fill-visible value the same way Save will parse it, so the
 * remounted cells show the value that will actually be written.
 */
export const validateBulkFillValue = (
  col: InventoryBulkEditCol,
  raw: string,
  attributeValueType?: AttributeDefinition['valueType'],
): { ok: true; value: string } | { ok: false; error: string } => {
  if (col === 'price') {
    const parsed = parsePriceInput(raw);
    if (!parsed.ok) return parsed;
    return { ok: true, value: String(parsed.value) };
  }
  if (col === 'listPosition') {
    const parsed = parseListPositionInput(raw);
    if (!parsed.ok) return parsed;
    return {
      ok: true,
      value: parsed.value == null ? '' : String(parsed.value),
    };
  }
  if (col === 'parentId') {
    const parsed = parseFamilyParentInput(raw);
    if (!parsed.ok) return parsed;
    return {
      ok: true,
      value: parsed.value == null ? '' : String(parsed.value),
    };
  }
  if (col === 'description' || col === 'descriptionUrdu') {
    return { ok: true, value: raw };
  }
  if (priceListIdOfCol(col) !== null) {
    const parsed = parseListPriceInput(raw);
    if (!parsed.ok) return parsed;
    return {
      ok: true,
      value: parsed.value == null ? '' : String(parsed.value),
    };
  }
  if (attributeKeyOfCol(col) !== null) {
    if (attributeValueType === 'bool') {
      return { ok: true, value: raw === 'true' ? 'true' : '' };
    }
    if (attributeValueType === 'number' && raw.trim() !== '') {
      const n = Number(raw.trim());
      if (!Number.isFinite(n)) {
        return { ok: false, error: 'Must be a number' };
      }
      return { ok: true, value: String(n) };
    }
    return { ok: true, value: raw.trim() };
  }
  return { ok: false, error: 'This column cannot be filled' };
};
