import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  memo,
  type MutableRefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { isNil, toString } from 'lodash';
import {
  cn,
  createListPositionSortingFn,
  defaultSortingFunctions,
} from 'renderer/lib/utils';
import { DataTable, type ColumnDef } from 'renderer/shad/ui/dataTable';
import type {
  InventoryItem,
  ItemType,
  BulkPriceListPositionPatch,
  AttributeDefinition,
} from 'types';
import { Button } from '@/renderer/shad/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/renderer/shad/ui/select';
import { toast } from '@/renderer/shad/ui/use-toast';
import { ConfirmDialog } from '@/renderer/components/ConfirmDialog';
import { useCmdOrCtrlShortcut } from '@/renderer/hooks/useCmdOrCtrlShortcut';
import { useEscapeKey } from '@/renderer/hooks/useEscapeKey';
import type { PriceListSummary } from '@/renderer/hooks/usePublishSettings';
import { usePublishEnabled } from '@/renderer/hooks/usePublishEnabled';
import { SHOW_PUBLISH_COLUMN_KEY } from '@/renderer/hooks/usePublishColumnVisible';
import { useIsSmallScreenUp } from '@/renderer/hooks/useMediaQuery';
import { imageStatusOf } from '@/main/utils/imageStatus';
import { ItemDetailPanel } from './ItemDetailPanel';
import {
  byListPosition,
  buildInventoryFamilyIndex,
  createAttributeSortingFn,
  createPriceListSortingFn,
  emptyInventoryFilters,
  formatAttributeValue,
  inventoryFamilyLabel,
  isItemActive,
  matchesInventoryFilters,
  type InventoryFilters,
} from './inventoryQuery';
import { InventoryFilterMenu } from './InventoryFilterMenu';
import { ColumnVisibilityMenu } from './ColumnVisibilityMenu';
import {
  PublishStatusBadge,
  PublishStatusProvider,
  usePublishStatuses,
} from './PublishStatus';
import { EditInventoryItem } from './editInventoryItem';
import { StockHistoryDialog } from './StockHistoryDialog';
import { InventoryBulkEditCell } from './InventoryBulkEditCell';
import { InventoryBulkBoolCell } from './InventoryBulkBoolCell';
import { InventoryBulkFamilyCell } from './InventoryBulkFamilyCell';
import { InventoryBulkEditToolbar } from './InventoryBulkEditToolbar';
import { InventoryBulkEditSaveSummary } from './InventoryBulkEditSaveSummary';
import { InventoryBulkEditHeader } from './InventoryBulkEditHeader';
import { InventoryBulkFillBar } from './InventoryBulkFillBar';
import { InventoryBulkFillDialog } from './InventoryBulkFillDialog';
import {
  buildBulkEditChangeSummary,
  buildInventoryBulkEditCols,
  listInventoryBulkFillTargets,
  focusInventoryBulkEditCell,
  resolveNextBulkEditTarget,
  scheduleFocusInventoryBulkEditCell,
  getRowListPrice,
  priceListCol,
  attributeCol,
  parseFamilyParentInput,
  type BulkEditChangeSummary,
  type InventoryBulkEditCol,
} from './inventoryBulkEdit';
import { useInventoryBulkEditDraft } from './useInventoryBulkEditDraft';

/** persisted visible price-list columns (mirrors the Accounts page approach) */
const VISIBLE_PRICE_LIST_COLUMNS_KEY = 'inventoryVisiblePriceListColumns';
const VISIBLE_ATTRIBUTE_COLUMNS_KEY = 'inventoryVisibleAttributeColumns';
const VISIBLE_CORE_COLUMNS_KEY = 'inventoryVisibleCoreColumnsV2';
type CoreColumnId =
  | 'listPosition'
  | 'family'
  | 'description'
  | 'descriptionUrdu'
  | 'itemTypeName';
const CORE_COLUMN_OPTIONS: Array<{ id: CoreColumnId; label: string }> = [
  { id: 'listPosition', label: 'List #' },
  { id: 'family', label: 'Family' },
  { id: 'description', label: 'Description' },
  { id: 'descriptionUrdu', label: 'Description (Urdu)' },
  { id: 'itemTypeName', label: 'Type' },
];
/** Urdu description off by default — wide + optional print field */
const DEFAULT_CORE_COLUMN_IDS: CoreColumnId[] = CORE_COLUMN_OPTIONS.map(
  ({ id }) => id,
).filter((id) => id !== 'descriptionUrdu');

/** cards hide blank values and have no headers; bulk edit must show every editor */
const bulkEditCardFields = (
  editMode: boolean,
  label: string,
): Pick<
  ColumnDef<InventoryItem>,
  'cardLabel' | 'cardAlwaysShow' | 'cardFullWidth'
> =>
  editMode
    ? { cardLabel: label, cardAlwaysShow: true, cardFullWidth: true }
    : { cardLabel: label };

const listPositionSortingFn = createListPositionSortingFn<InventoryItem>(
  (r) => r.id,
);

interface InventoryVirtualGridProps {
  columns: ColumnDef<InventoryItem>[];
  data: InventoryItem[];
  editMode: boolean;
  virtualScrollToIndex: number | null;
  onViewModelChange: (rows: InventoryItem[]) => void;
  showListPosition: boolean;
  /** includes attribute paths so search covers custom attribute values */
  searchFields: string[];
  /**
   * omitted during bulk edit: detail rows are extra Virtuoso items, which would
   * shift virtualScrollToIndex away from the row the editor means to reveal
   */
  renderRowDetail?: (item: InventoryItem) => React.ReactNode;
  isRowExpanded?: (item: InventoryItem) => boolean;
}

/** memoized so dirtyCount/saving toolbar updates do not remount Virtuoso cells */
const InventoryVirtualGrid = memo(
  ({
    columns,
    data,
    editMode,
    virtualScrollToIndex,
    onViewModelChange,
    showListPosition,
    searchFields,
    renderRowDetail,
    isRowExpanded,
  }: InventoryVirtualGridProps) => (
    <DataTable
      columns={columns}
      data={data}
      sortingFns={{
        ...defaultSortingFunctions,
        listPosition: listPositionSortingFn,
      }}
      enableSorting={!editMode}
      virtual
      virtualHeightMode="fill"
      compact
      defaultSortField={showListPosition ? 'listPosition' : undefined}
      searchPersistenceKey="datatable:inventory:search"
      searchPlaceholder="Search inventory..."
      searchFields={searchFields}
      searchDisabled={editMode}
      autoFocusSearch={!editMode}
      virtualScrollToIndex={virtualScrollToIndex}
      onViewModelChange={onViewModelChange}
      renderRowDetail={renderRowDetail}
      isRowExpanded={isRowExpanded}
    />
  ),
);
InventoryVirtualGrid.displayName = 'InventoryVirtualGrid';

interface InventoryNameCellProps {
  item: InventoryItem;
}

const InventoryNameCell: React.FC<InventoryNameCellProps> = ({
  item,
}: InventoryNameCellProps) => {
  const isActive = isItemActive(item);
  return (
    <div className={cn('flex items-center gap-1.5', !isActive && 'opacity-60')}>
      <span>{item.name}</span>
      {!isActive && (
        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-800">
          Inactive
        </span>
      )}
    </div>
  );
};

interface InventoryTableProps {
  refetchInventory: () => void;
  options: {
    refresh?: boolean;
    hideInactive?: boolean;
    hideZeroQuantity?: boolean;
    hideZeroPrice?: boolean;
    hideNegativeQuantity?: boolean;
    hideNoType?: boolean;
  };
  /** DOM node in page header — toolbar portals here (no chrome state lift) */
  toolbarHost?: HTMLElement | null;
  /** notify parent so filters can lock during edit session */
  onBulkEditActiveChange?: (active: boolean) => void;
  /** notify parent which items survive the filters (scope for bulk price ops) */
  onFilteredIdsChange?: (ids: number[]) => void;
}

export const InventoryTable: React.FC<InventoryTableProps> = ({
  options,
  refetchInventory,
  toolbarHost = null,
  onBulkEditActiveChange,
  onFilteredIdsChange,
}: InventoryTableProps) => {
  const [inventory, setInventory] = useState<InventoryItem[]>();
  const [itemTypes, setItemTypes] = useState<ItemType[]>([]);
  const [priceLists, setPriceLists] = useState<PriceListSummary[]>([]);
  const [attributeDefs, setAttributeDefs] = useState<AttributeDefinition[]>([]);
  const [showPublishColumn, setShowPublishColumn] = useState<boolean>(() =>
    Boolean(window.electron.store.get(SHOW_PUBLISH_COLUMN_KEY)),
  );

  // attribute filters are view state, not a preference: they answer a question
  // being asked now, and a filter still applied next session reads as data loss
  const [inventoryFilters, setInventoryFilters] = useState<InventoryFilters>(
    emptyInventoryFilters,
  );

  // rows whose detail panel is open. Deliberately not persisted: an expanded
  // row is a "look at this one now" gesture, not a preference.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );

  const toggleExpanded = useCallback((id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  // publishing is optional; when it is not configured these controls describe
  // a feature this installation does not have
  const publishEnabled = usePublishEnabled() === true;
  const photoFilterActive = (inventoryFilters.photo ?? 'any') !== 'any';
  const { statuses: publishStatuses, refresh: refreshPublishStatuses } =
    usePublishStatuses(
      publishEnabled && (showPublishColumn || photoFilterActive),
    );

  // publish state is derived from price, attributes, image and the hold-back
  // flag, so anything that edits a row can invalidate it
  const refetchAll = useCallback(() => {
    refetchInventory();
    refreshPublishStatuses();
  }, [refetchInventory, refreshPublishStatuses]);
  const [visibleAttributeKeys, setVisibleAttributeKeys] = useState<string[]>(
    () => {
      const stored = window.electron.store.get(VISIBLE_ATTRIBUTE_COLUMNS_KEY);
      return Array.isArray(stored) ? (stored as string[]) : [];
    },
  );
  const [visibleCoreColumnIds, setVisibleCoreColumnIds] = useState<
    CoreColumnId[]
  >(() => {
    const stored = window.electron.store.get(VISIBLE_CORE_COLUMNS_KEY);
    if (!Array.isArray(stored)) return DEFAULT_CORE_COLUMN_IDS;
    return stored.filter((id): id is CoreColumnId =>
      CORE_COLUMN_OPTIONS.some((option) => option.id === id),
    );
  });
  // which price-list columns are shown; persisted like the Accounts page does
  const [visiblePriceListIds, setVisiblePriceListIds] = useState<number[]>(
    () => {
      const stored = window.electron.store.get(VISIBLE_PRICE_LIST_COLUMNS_KEY);
      return Array.isArray(stored) ? (stored as number[]) : [];
    },
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null);
  const [itemsWithHistory, setItemsWithHistory] = useState<number[]>([]);
  const [virtualScrollToIndex, setVirtualScrollToIndex] = useState<
    number | null
  >(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [showSaveConfirm, setShowSaveConfirm] = useState(false);
  const [saveSummary, setSaveSummary] = useState<BulkEditChangeSummary | null>(
    null,
  );
  const pendingSavePatchesRef = useRef<BulkPriceListPositionPatch[]>([]);

  const viewRowsRef = useRef<InventoryItem[]>([]);
  const inventoryRef = useRef<InventoryItem[] | undefined>(inventory);
  inventoryRef.current = inventory;
  const familyIndex = useMemo(
    () => buildInventoryFamilyIndex(inventory ?? []),
    [inventory],
  );
  const familyHeadCandidates = useMemo(
    () =>
      (inventory ?? [])
        .filter((item) => item.parentId == null)
        .map((item) => ({
          id: item.id,
          name: item.name,
          childCount: familyIndex.childCountByHeadId.get(item.id) ?? 0,
        })),
    [familyIndex.childCountByHeadId, inventory],
  );

  const isSmUp = useIsSmallScreenUp();
  const bulkEdit = useInventoryBulkEditDraft(attributeDefs);
  const {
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
    fillColumn,
  } = bulkEdit;
  const [fillTarget, setFillTarget] = useState<{
    col: InventoryBulkEditCol | null;
    label: string;
  } | null>(null);

  useEffect(() => {
    // lock filters for whole edit session (not only after first dirty flush)
    onBulkEditActiveChange?.(editMode);
  }, [editMode, onBulkEditActiveChange]);

  useEffect(() => {
    // close a leftover fill dialog if the session ends underneath it
    if (!editMode) setFillTarget(null);
  }, [editMode]);

  useEffect(() => {
    let cancelled = false;
    const fetchInventoryData = async () => {
      try {
        const [
          fetchedInventory,
          idsWithHistory,
          fetchedItemTypes,
          lists,
          defs,
        ] = await Promise.all([
          window.electron.getInventory(),
          window.electron.getInventoryIdsWithHistory(),
          window.electron.getItemTypes(),
          window.electron.getPriceLists().catch(() => [] as PriceListSummary[]),
          window.electron
            .getAttributeDefinitions()
            .catch(() => [] as AttributeDefinition[]),
        ]);

        if (cancelled) return;
        setInventory(fetchedInventory);
        setItemsWithHistory(idsWithHistory);
        setItemTypes(fetchedItemTypes);
        setPriceLists((lists ?? []).filter((l) => l.isActive));
        setAttributeDefs((defs ?? []).filter((d) => d.isActive));
      } catch (error) {
        console.error('Failed to load inventory data:', error);
      }
    };

    fetchInventoryData();
    return () => {
      cancelled = true;
    };
  }, [options?.refresh]);

  const updateItemType = async (
    row: InventoryItem,
    selectedTypeId: string | number,
  ) => {
    if (editMode) return;

    const nextItemTypeId =
      Number(selectedTypeId) > 0 ? Number(selectedTypeId) : undefined;

    const updated = await window.electron.updateInventoryItem({
      id: row.id,
      price: row.price,
      description: row.description,
      descriptionUrdu: row.descriptionUrdu ?? null,
      title: row.title ?? null,
      itemTypeId: nextItemTypeId,
      listPosition: row.listPosition ?? null,
    });

    if (!updated) {
      toast({
        description: 'Failed to update item type',
        variant: 'destructive',
      });
      return;
    }

    setInventory((prev) => {
      return prev?.map((item) => {
        if (item.id !== row.id) return item;
        return {
          ...item,
          itemTypeId: nextItemTypeId,
          itemTypeName:
            itemTypes.find((itemType) => itemType.id === nextItemTypeId)
              ?.name ?? null,
        };
      });
    });
  };

  // stable reference unless inventory/filters change — new array each render remounts Virtuoso cells
  const filteredInventory = useMemo(() => {
    const rows = inventory?.filter((i) => {
      if (options?.hideInactive && !isItemActive(i)) {
        return false;
      }
      if (options?.hideNegativeQuantity && i.quantity < 0) {
        return false;
      }
      if (options?.hideZeroQuantity && i.quantity === 0) {
        return false;
      }
      if (options?.hideZeroPrice && i.price === 0) {
        return false;
      }
      if (options?.hideNoType) {
        const hasItemType = !isNil(i.itemTypeId) && Number(i.itemTypeId) > 0;
        if (!hasItemType) return false;
      }
      if (
        !matchesInventoryFilters(
          i,
          inventoryFilters,
          (item) => publishStatuses.byId[item.id]?.state,
          familyIndex,
          publishStatuses.loaded
            ? (item) =>
                imageStatusOf(
                  item.name,
                  publishStatuses.imageSkus,
                  publishStatuses.imagesManifestError,
                )
            : undefined,
        )
      )
        return false;
      return true;
    });
    return byListPosition(rows || []);
  }, [
    inventory,
    options?.hideInactive,
    options?.hideNegativeQuantity,
    options?.hideZeroQuantity,
    options?.hideZeroPrice,
    options?.hideNoType,
    inventoryFilters,
    familyIndex,
    publishStatuses,
  ]);

  const isVisiblePriceListColsMountedRef = useRef(false);
  useEffect(() => {
    if (!isVisiblePriceListColsMountedRef.current) {
      isVisiblePriceListColsMountedRef.current = true;
      return;
    }
    window.electron.store.set(
      VISIBLE_PRICE_LIST_COLUMNS_KEY,
      visiblePriceListIds,
    );
  }, [visiblePriceListIds]);

  const isVisibleAttributeColsMountedRef = useRef(false);
  useEffect(() => {
    if (!isVisibleAttributeColsMountedRef.current) {
      isVisibleAttributeColsMountedRef.current = true;
      return;
    }
    window.electron.store.set(
      VISIBLE_ATTRIBUTE_COLUMNS_KEY,
      visibleAttributeKeys,
    );
  }, [visibleAttributeKeys]);

  const isShowPublishColMountedRef = useRef(false);
  useEffect(() => {
    if (!isShowPublishColMountedRef.current) {
      isShowPublishColMountedRef.current = true;
      return;
    }
    window.electron.store.set(SHOW_PUBLISH_COLUMN_KEY, showPublishColumn);
  }, [showPublishColumn]);

  const toggleAttributeColumn = useCallback((key: string) => {
    setVisibleAttributeKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }, []);

  const setCoreColumns = useCallback((ids: CoreColumnId[]) => {
    setVisibleCoreColumnIds(ids);
    window.electron.store.set(VISIBLE_CORE_COLUMNS_KEY, ids);
  }, []);

  const toggleCoreColumn = useCallback(
    (id: CoreColumnId) => {
      const next = visibleCoreColumnIds.includes(id)
        ? visibleCoreColumnIds.filter((columnId) => columnId !== id)
        : [...visibleCoreColumnIds, id];
      setCoreColumns(next);
    },
    [setCoreColumns, visibleCoreColumnIds],
  );

  const shownAttributeDefs = useMemo(
    () => attributeDefs.filter((d) => visibleAttributeKeys.includes(d.key)),
    [attributeDefs, visibleAttributeKeys],
  );

  // search covers every active attribute, whether or not its column is shown
  const searchFields = useMemo(
    () => [
      'name',
      'description',
      'descriptionUrdu',
      'itemTypeName',
      'listPosition',
      'price',
      'quantity',
      ...attributeDefs.map((def) => `attributes.${def.key}`),
    ],
    [attributeDefs],
  );

  const togglePriceListColumn = useCallback((priceListId: number) => {
    setVisiblePriceListIds((prev) =>
      prev.includes(priceListId)
        ? prev.filter((id) => id !== priceListId)
        : [...prev, priceListId],
    );
  }, []);

  // only show columns for lists that still exist and are active
  const priceListNamesById = useMemo(
    () =>
      priceLists.reduce<Record<number, string>>(
        (acc, l) => ({ ...acc, [l.id]: l.name }),
        {},
      ),
    [priceLists],
  );

  const shownPriceLists = useMemo(
    () => priceLists.filter((l) => visiblePriceListIds.includes(l.id)),
    [priceLists, visiblePriceListIds],
  );

  const bulkEditCols = useMemo(
    () =>
      buildInventoryBulkEditCols({
        showListPosition: visibleCoreColumnIds.includes('listPosition'),
        showDescription: visibleCoreColumnIds.includes('description'),
        showDescriptionUrdu: visibleCoreColumnIds.includes('descriptionUrdu'),
        priceListIds: shownPriceLists.map((list) => list.id),
        attributeKeys: shownAttributeDefs.map((def) => def.key),
      }),
    [shownAttributeDefs, shownPriceLists, visibleCoreColumnIds],
  );
  const fillTargets = useMemo(
    () =>
      listInventoryBulkFillTargets({
        showListPosition: visibleCoreColumnIds.includes('listPosition'),
        showFamily: visibleCoreColumnIds.includes('family'),
        showDescription: visibleCoreColumnIds.includes('description'),
        showDescriptionUrdu: visibleCoreColumnIds.includes('descriptionUrdu'),
        priceLists: shownPriceLists,
        attributes: shownAttributeDefs,
      }),
    [shownAttributeDefs, shownPriceLists, visibleCoreColumnIds],
  );
  const bulkEditColsRef = useRef(bulkEditCols);
  bulkEditColsRef.current = bulkEditCols;

  // report the filtered id set upward; derived from the memoized rows so this
  // fires only when filtering actually changes, not on every render
  useEffect(() => {
    onFilteredIdsChange?.(filteredInventory.map((item) => item.id));
  }, [filteredInventory, onFilteredIdsChange]);

  const writeDraftFieldRef = useRef(writeDraftField);
  writeDraftFieldRef.current = writeDraftField;

  const stableWriteDraft = useCallback(
    (inventoryId: number, col: InventoryBulkEditCol, raw: string) => {
      writeDraftFieldRef.current(inventoryId, col, raw);
    },
    [],
  );

  const flushDirtyCountRef = useRef(flushDirtyCount);
  flushDirtyCountRef.current = flushDirtyCount;

  /** true while arrow/tab navigation is moving focus — blur must not setState */
  const gridNavLockRef = useRef(false);

  const isBulkEditInput = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement &&
    target.matches('input[data-inventory-id][data-col]');

  const stableBlurCommit = useCallback(
    (
      inventoryId: number,
      col: InventoryBulkEditCol,
      raw: string,
      relatedTarget: EventTarget | null,
    ) => {
      writeDraftFieldRef.current(inventoryId, col, raw);
      // navigating to another cell: blur fires with null/body before focus lands —
      // setState here remounts Virtuoso and kills the next focus.
      if (gridNavLockRef.current) return;
      if (isBulkEditInput(relatedTarget)) return;
      flushDirtyCountRef.current();
    },
    [],
  );

  const navigateRef: MutableRefObject<
    (
      inventoryId: number,
      col: InventoryBulkEditCol,
      key: string,
      raw: string,
      shiftKey: boolean,
    ) => void
  > = useRef(() => undefined);

  const stableNavigate = useCallback(
    (
      inventoryId: number,
      col: InventoryBulkEditCol,
      key: string,
      raw: string,
      shiftKey: boolean,
    ) => {
      navigateRef.current(inventoryId, col, key, raw, shiftKey);
    },
    [],
  );

  navigateRef.current = (inventoryId, col, key, raw, shiftKey) => {
    writeDraftField(inventoryId, col, raw);
    // do NOT flushDirtyCount here — setState remounts rows and steals focus
    const target = resolveNextBulkEditTarget(
      viewRowsRef.current,
      inventoryId,
      col,
      key,
      shiftKey,
      bulkEditColsRef.current,
    );
    if (!target) return;

    gridNavLockRef.current = true;
    const clearNavLock = () => {
      window.setTimeout(() => {
        gridNavLockRef.current = false;
      }, 0);
    };

    const mounted = document.querySelector(
      `input[data-inventory-id="${target.inventoryId}"][data-col="${target.col}"]`,
    );

    if (mounted) {
      focusInventoryBulkEditCell(target.inventoryId, target.col);
      clearNavLock();
      return;
    }

    setVirtualScrollToIndex(target.rowIndex);
    scheduleFocusInventoryBulkEditCell(target.inventoryId, target.col, 32);
    // clear scroll token after focus attempts — not in the same tick as scroll
    window.setTimeout(() => {
      setVirtualScrollToIndex(null);
      clearNavLock();
    }, 120);
  };

  const handleViewModelChange = useCallback((rows: InventoryItem[]) => {
    viewRowsRef.current = rows;
  }, []);

  const handleEnterEdit = useCallback(() => {
    enterEditMode(inventoryRef.current ?? []);
  }, [enterEditMode]);

  const handleOpenFill = useCallback(
    (col: InventoryBulkEditCol, label: string) => {
      setFillTarget({ col, label });
    },
    [],
  );

  // phone cards have no headers, so the fill dialog starts on the field list
  const handleOpenFillPicker = useCallback(() => {
    setFillTarget({ col: null, label: '' });
  }, []);

  const handlePickFillField = useCallback(
    (col: InventoryBulkEditCol, label: string) => {
      setFillTarget({ col, label });
    },
    [],
  );

  const handleChangeFillField = useCallback(() => {
    setFillTarget({ col: null, label: '' });
  }, []);

  const fillVisibleRows = viewRowsRef.current;
  const fillSkippedHeadCount =
    fillTarget?.col === 'parentId'
      ? fillVisibleRows.filter(
          (item) => (familyIndex.childCountByHeadId.get(item.id) ?? 0) > 0,
        ).length
      : 0;
  const fillRowCount = Math.max(
    fillVisibleRows.length - fillSkippedHeadCount,
    0,
  );
  const fillFamilyOptions = useMemo(
    () => [
      { id: 0, name: 'Stand alone', childCount: 0 },
      ...familyHeadCandidates,
    ],
    [familyHeadCandidates],
  );
  const fillAttributeValueType = fillTarget
    ? attributeDefs.find((def) => `attr:${def.key}` === fillTarget.col)
        ?.valueType
    : undefined;

  const handleApplyFill = useCallback(
    (value: string) => {
      if (!fillTarget?.col) return;
      const ids = viewRowsRef.current
        .filter((item) => {
          if (fillTarget.col !== 'parentId') return true;
          return (familyIndex.childCountByHeadId.get(item.id) ?? 0) === 0;
        })
        .map((item) => item.id);
      fillColumn(ids, fillTarget.col, value);
    },
    [familyIndex.childCountByHeadId, fillColumn, fillTarget],
  );

  const bulkHeader = useCallback(
    (label: string, col: InventoryBulkEditCol) =>
      editMode
        ? () => (
            <InventoryBulkEditHeader
              label={label}
              col={col}
              disabled={viewRowsRef.current.length === 0}
              onFill={handleOpenFill}
            />
          )
        : label,
    [editMode, handleOpenFill],
  );

  const performDiscard = useCallback(() => {
    discardDraft();
    exitEditMode();
  }, [discardDraft, exitEditMode]);

  const handleDiscard = useCallback(() => {
    if (flushDirtyCount() > 0) {
      setShowDiscardConfirm(true);
      return;
    }
    performDiscard();
  }, [flushDirtyCount, performDiscard]);

  const performSave = useCallback(async () => {
    const patches = pendingSavePatchesRef.current;
    if (patches.length === 0) {
      exitEditMode();
      return;
    }

    setSaving(true);
    try {
      const result =
        await window.electron.bulkUpdateInventoryPricesAndListPositions(
          patches,
        );
      setInventory((prev) =>
        prev ? applyPatchesLocally(prev, patches) : prev,
      );
      // a price edit can add or remove the public price, which is one of the
      // conditions the publish badge reports
      refreshPublishStatuses();
      discardDraft();
      exitEditMode();
      toast({
        description: `Updated ${result.updated} item${
          result.updated === 1 ? '' : 's'
        }`,
        variant: 'success',
      });
      if (result.vendorStockUpdated) {
        toast({
          description: 'Stock at vendor updated for this family',
          variant: 'default',
        });
      }
    } catch (error) {
      toast({
        description: toString(error),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
      pendingSavePatchesRef.current = [];
      setSaveSummary(null);
    }
  }, [
    applyPatchesLocally,
    discardDraft,
    exitEditMode,
    refreshPublishStatuses,
    setSaving,
  ]);

  const handleSave = useCallback(() => {
    const { current } = inventoryRef;
    if (!current) return;

    flushDirtyCount();
    const built = buildPatches(current);
    if (!built.ok) {
      toast({
        description: built.error,
        variant: 'destructive',
      });
      return;
    }
    if (built.patches.length === 0) {
      exitEditMode();
      return;
    }

    // summary only on Save click — O(dirty), never during typing/nav
    const originalsById = new Map(current.map((row) => [row.id, row]));
    const summary = buildBulkEditChangeSummary(
      originalsById,
      built.patches,
      undefined,
      attributeDefs,
    );
    pendingSavePatchesRef.current = built.patches;
    setSaveSummary(summary);
    setShowSaveConfirm(true);
  }, [attributeDefs, buildPatches, exitEditMode, flushDirtyCount]);

  const handleShortcutSave = useCallback(() => {
    if (
      !editMode ||
      saving ||
      showSaveConfirm ||
      showDiscardConfirm ||
      fillTarget !== null
    ) {
      return;
    }
    handleSave();
  }, [
    editMode,
    fillTarget,
    handleSave,
    saving,
    showDiscardConfirm,
    showSaveConfirm,
  ]);

  const handleShortcutDiscard = useCallback(() => {
    if (
      !editMode ||
      saving ||
      showSaveConfirm ||
      showDiscardConfirm ||
      fillTarget !== null
    ) {
      return;
    }
    handleDiscard();
  }, [
    editMode,
    fillTarget,
    handleDiscard,
    saving,
    showDiscardConfirm,
    showSaveConfirm,
  ]);

  useCmdOrCtrlShortcut('s', handleShortcutSave);
  useEscapeKey(handleShortcutDiscard, editMode);

  const columns: ColumnDef<InventoryItem>[] = useMemo(() => {
    return [
      {
        id: 'expander',
        header: '',
        size: 28,
        enableSorting: false,
        // the chevron is a control, not a value: it joins the row's
        // buttons at the bottom of the card instead of taking a cell
        // in the grid
        cardActions: true,
        // the detail panel is closed during bulk edit, so the chevron
        // would sit on the card and do nothing
        cardHidden: editMode,

        cell: ({ row }) => {
          const isOpen = expandedIds.has(row.original.id);
          return (
            <button
              type="button"
              onClick={() => toggleExpanded(row.original.id)}
              aria-expanded={isOpen}
              aria-label={
                isOpen
                  ? `Hide details for ${row.original.name}`
                  : `Show details for ${row.original.name}`
              }
              className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronRight
                size={14}
                className={cn('transition-transform', isOpen && 'rotate-90')}
              />
            </button>
          );
        },
      },
      ...(visibleCoreColumnIds.includes('listPosition')
        ? [
            {
              accessorKey: 'listPosition',
              header: bulkHeader('List #', 'listPosition'),
              headerTooltip: 'Catalog list order (nulls sort last).',
              // the catalog number says which item this is, so it rides
              // the muted line under the name — except while editing,
              // when the input needs a labelled row of its own
              ...bulkEditCardFields(editMode, 'List #'),
              cardMeta: !editMode,
              size: 72,
              sortingFn: listPositionSortingFn,
              enableSorting: !editMode,

              cell: ({ row }) => {
                if (!editMode) {
                  return (
                    <span className="text-xs text-muted-foreground">
                      {row.original.listPosition != null
                        ? row.original.listPosition
                        : '—'}
                    </span>
                  );
                }
                return (
                  <InventoryBulkEditCell
                    inventoryId={row.original.id}
                    col="listPosition"
                    defaultValue={getCellDefaultValue(
                      row.original,
                      'listPosition',
                    )}
                    editSessionKey={editSessionKey}
                    onWrite={stableWriteDraft}
                    onBlurCommit={stableBlurCommit}
                    onNavigate={stableNavigate}
                  />
                );
              },
            } as ColumnDef<InventoryItem>,
          ]
        : []),
      {
        accessorKey: 'name',
        header: 'Name',
        size: 180,
        cardHeadline: true,
        enableSorting: !editMode,

        cell: ({ row }: { row: { original: InventoryItem } }) => (
          <InventoryNameCell item={row.original} />
        ),
      },
      ...(visibleCoreColumnIds.includes('family')
        ? [
            {
              id: 'family',
              header: bulkHeader('Family', 'parentId'),
              headerTooltip:
                'Heads show variant count; variants show their assigned head. Own head means no parent is assigned.',
              ...bulkEditCardFields(editMode, 'Family'),
              size: 130,
              enableSorting: !editMode,
              accessorFn: (item: InventoryItem) =>
                inventoryFamilyLabel(item, familyIndex),

              cell: ({ row }: { row: { original: InventoryItem } }) => {
                const label = inventoryFamilyLabel(row.original, familyIndex);
                const childCount =
                  familyIndex.childCountByHeadId.get(row.original.id) ?? 0;
                if (editMode) {
                  if (childCount > 0) {
                    return (
                      <span className="text-xs text-muted-foreground">
                        {label}
                      </span>
                    );
                  }
                  const draftParent = parseFamilyParentInput(
                    getCellDefaultValue(row.original, 'parentId'),
                  );
                  return (
                    <InventoryBulkFamilyCell
                      key={`${editSessionKey}:${row.original.id}`}
                      inventoryId={row.original.id}
                      parentId={
                        draftParent.ok
                          ? draftParent.value
                          : row.original.parentId ?? null
                      }
                      options={[
                        { id: 0, name: 'Stand alone', childCount: 0 },
                        ...familyHeadCandidates.filter(
                          (candidate) => candidate.id !== row.original.id,
                        ),
                      ]}
                      onWrite={stableWriteDraft}
                      onCommit={flushDirtyCount}
                    />
                  );
                }
                if (childCount > 0) {
                  return (
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      onClick={() => toggleExpanded(row.original.id)}
                      title="Show family variants"
                    >
                      {label}
                    </button>
                  );
                }
                return (
                  <span
                    className={cn(
                      'text-xs',
                      label === 'Own head' && 'text-muted-foreground',
                    )}
                  >
                    {label}
                  </span>
                );
              },
            },
          ]
        : []),
      ...(visibleCoreColumnIds.includes('description')
        ? [
            {
              accessorKey: 'description',
              header: bulkHeader('Description', 'description'),
              ...bulkEditCardFields(editMode, 'Description'),
              size: 240,
              enableSorting: !editMode,

              cell: ({ row }: { row: { original: InventoryItem } }) => {
                if (!editMode) {
                  const value = row.original.description?.trim();
                  return value ? (
                    <span className="text-sm">{value}</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  );
                }
                return (
                  <InventoryBulkEditCell
                    inventoryId={row.original.id}
                    col="description"
                    defaultValue={getCellDefaultValue(
                      row.original,
                      'description',
                    )}
                    editSessionKey={editSessionKey}
                    onWrite={stableWriteDraft}
                    onBlurCommit={stableBlurCommit}
                    onNavigate={stableNavigate}
                  />
                );
              },
            } as ColumnDef<InventoryItem>,
          ]
        : []),
      ...(visibleCoreColumnIds.includes('descriptionUrdu')
        ? [
            {
              accessorKey: 'descriptionUrdu',
              header: bulkHeader('Description (Urdu)', 'descriptionUrdu'),
              ...bulkEditCardFields(editMode, 'Description (Urdu)'),
              size: 200,
              enableSorting: !editMode,

              cell: ({ row }: { row: { original: InventoryItem } }) => {
                if (!editMode) {
                  const value = row.original.descriptionUrdu?.trim();
                  if (!value) {
                    return (
                      <span className="text-xs text-muted-foreground">—</span>
                    );
                  }
                  return (
                    <span
                      dir="rtl"
                      lang="ur"
                      className="text-sm leading-relaxed"
                    >
                      {value}
                    </span>
                  );
                }
                return (
                  <InventoryBulkEditCell
                    inventoryId={row.original.id}
                    col="descriptionUrdu"
                    defaultValue={getCellDefaultValue(
                      row.original,
                      'descriptionUrdu',
                    )}
                    editSessionKey={editSessionKey}
                    onWrite={stableWriteDraft}
                    onBlurCommit={stableBlurCommit}
                    onNavigate={stableNavigate}
                  />
                );
              },
            } as ColumnDef<InventoryItem>,
          ]
        : []),
      ...(visibleCoreColumnIds.includes('itemTypeName')
        ? [
            {
              accessorKey: 'itemTypeName',
              header: 'Type',
              size: 92,
              enableSorting: !editMode,

              cell: ({ row }) => {
                const typeId = row.original.itemTypeId ?? 0;
                const hasOrphanType =
                  typeId > 0 && !itemTypes.some((t) => t.id === typeId);

                if (editMode) {
                  return (
                    <span className="text-sm text-muted-foreground">
                      {row.original.itemTypeName ?? 'No type'}
                    </span>
                  );
                }

                return (
                  <Select
                    value={String(typeId)}
                    onValueChange={(v) => updateItemType(row.original, v)}
                  >
                    <SelectTrigger className="h-9 w-[180px] max-w-full">
                      <SelectValue placeholder="No type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">No type</SelectItem>
                      {hasOrphanType ? (
                        <SelectItem value={String(typeId)}>
                          {row.original.itemTypeName ?? `Type #${typeId}`}
                        </SelectItem>
                      ) : null}
                      {itemTypes.map((t) => (
                        <SelectItem key={t.id} value={String(t.id)}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              },
            } as ColumnDef<InventoryItem>,
          ]
        : []),
      {
        accessorKey: 'price',
        header: bulkHeader('Price', 'price'),
        ...bulkEditCardFields(editMode, 'Price'),
        size: 100,
        enableSorting: !editMode,

        cell: ({ row }) => {
          if (!editMode) {
            return <span className="tabular-nums">{row.original.price}</span>;
          }
          return (
            <InventoryBulkEditCell
              inventoryId={row.original.id}
              col="price"
              defaultValue={getCellDefaultValue(row.original, 'price')}
              editSessionKey={editSessionKey}
              onWrite={stableWriteDraft}
              onBlurCommit={stableBlurCommit}
              onNavigate={stableNavigate}
            />
          );
        },
      },
      ...shownPriceLists.map<ColumnDef<InventoryItem>>((list) => {
        const col = priceListCol(list.id);
        return {
          id: col,
          header: bulkHeader(list.name, col),
          headerTooltip: `Price on the "${list.name}" price list. Blank means this item is not priced on it.`,
          ...bulkEditCardFields(editMode, list.name),
          size: 96,
          enableSorting: !editMode,
          sortingFn: createPriceListSortingFn((item) =>
            getRowListPrice(item, list.id),
          ),
          accessorFn: (item) => getRowListPrice(item, list.id) ?? undefined,

          cell: ({ row }) => {
            const stored = getRowListPrice(row.original, list.id);
            if (!editMode) {
              return (
                <span className="tabular-nums">
                  {stored == null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    stored
                  )}
                </span>
              );
            }
            return (
              <InventoryBulkEditCell
                inventoryId={row.original.id}
                col={col}
                defaultValue={getCellDefaultValue(row.original, col)}
                editSessionKey={editSessionKey}
                onWrite={stableWriteDraft}
                onBlurCommit={stableBlurCommit}
                onNavigate={stableNavigate}
              />
            );
          },
        };
      }),
      ...shownAttributeDefs.map<ColumnDef<InventoryItem>>((def) => {
        const col = attributeCol(def.key);
        const header = def.unit ? `${def.label} (${def.unit})` : def.label;
        return {
          id: col,
          header: bulkHeader(header, col),
          ...bulkEditCardFields(editMode, header),
          size: def.valueType === 'bool' ? (editMode ? 96 : 72) : 110,
          enableSorting: !editMode,
          sortingFn: createAttributeSortingFn(def),
          accessorFn: (item) =>
            formatAttributeValue(item.attributes?.[def.key]),

          cell: ({ row }) => {
            if (editMode) {
              const defaultValue = getCellDefaultValue(row.original, col);
              if (def.valueType === 'bool') {
                return (
                  <InventoryBulkBoolCell
                    inventoryId={row.original.id}
                    col={col}
                    defaultValue={defaultValue}
                    editSessionKey={editSessionKey}
                    ariaLabel={header}
                    onWrite={stableWriteDraft}
                    onBlurCommit={stableBlurCommit}
                    onNavigate={stableNavigate}
                  />
                );
              }
              return (
                <InventoryBulkEditCell
                  inventoryId={row.original.id}
                  col={col}
                  defaultValue={defaultValue}
                  editSessionKey={editSessionKey}
                  attributeValueType={def.valueType}
                  ariaLabel={header}
                  onWrite={stableWriteDraft}
                  onBlurCommit={stableBlurCommit}
                  onNavigate={stableNavigate}
                />
              );
            }
            const text = formatAttributeValue(
              row.original.attributes?.[def.key],
            );
            return text ? (
              <span className="text-xs">{text}</span>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            );
          },
        };
      }),
      {
        accessorKey: 'quantity',
        header: 'Quantity',
        size: 100,
        enableSorting: !editMode,

        cell: ({ row }) => {
          const hasHistory = itemsWithHistory.includes(row.original.id);

          return (
            <div className="flex items-center gap-1">
              {hasHistory ? (
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => {
                    setHistoryItem(row.original);
                    setHistoryOpen(true);
                  }}
                  title="View stock history"
                  disabled={editMode}
                >
                  {row.original.quantity}
                </Button>
              ) : (
                <span>{row.original.quantity}</span>
              )}
              {hasHistory && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-amber-500"
                  aria-label="Has stock history"
                />
              )}
            </div>
          );
        },
      },
      ...(publishEnabled && showPublishColumn
        ? [
            {
              id: 'displayTitle',
              header: 'Display title',
              cardLabel: 'Display title',
              cardAlwaysShow: true,
              size: 220,
              enableSorting: false,

              cell: ({
                row,
                column,
              }: {
                row: { original: InventoryItem };

                column: { getSize: () => number };
              }) =>
                row.original.title ? (
                  <span
                    className="block whitespace-normal break-words"
                    style={{ maxWidth: column.getSize() }}
                  >
                    {row.original.title}
                  </span>
                ) : (
                  // an empty cell would read as missing data; this is the
                  // ordinary state, and says what happens instead
                  <span className="text-xs italic text-muted-foreground">
                    from item name
                  </span>
                ),
            },
            {
              id: 'publishState',
              header: 'Publish',
              cardLabel: 'Publish',
              cardAlwaysShow: true,
              size: 168,
              enableSorting: false,
              headerTooltip:
                'Camera icons show photograph status. Filter by photo or publish state using the Filters button.',

              cell: ({ row }: { row: { original: InventoryItem } }) => (
                <PublishStatusBadge
                  itemId={row.original.id}
                  sku={row.original.name}
                />
              ),
            },
          ]
        : []),
      {
        header: 'Actions',
        enableSorting: false,
        // the row's buttons get their own row at the bottom of the
        // card, without a redundant "Actions" label
        cardActions: true,
        // On a card there is room for one control, so the item's
        // actions sit behind a single ⋮ at the end of the name.
        // bulk edit drafts its own cells; the edit dialog would fight them
        cardHidden: editMode,
        cardMenu: editMode
          ? undefined
          : ({ row }) => (
              <EditInventoryItem
                variant="menu"
                row={row}
                refetchInventory={refetchAll}
                refreshPublishStatuses={refreshPublishStatuses}
                showPublishControls={publishEnabled && showPublishColumn}
                priceLists={priceLists}
                inventoryItems={inventory ?? []}
              />
            ),

        cell: ({ row }) => (
          // -ml-2 cancels the icon buttons' internal padding so the first
          // glyph lines up with the "Actions" header text rather than sitting
          // 8px inside it
          <div className="-ml-2 flex items-center gap-0.5 whitespace-nowrap">
            {editMode ? (
              <span className="ml-2 text-xs text-muted-foreground">—</span>
            ) : (
              <EditInventoryItem
                row={row}
                refetchInventory={refetchAll}
                refreshPublishStatuses={refreshPublishStatuses}
                showPublishControls={publishEnabled && showPublishColumn}
                priceLists={priceLists}
                inventoryItems={inventory ?? []}
              />
            )}
          </div>
        ),
        // two icon buttons + gaps: Edit, More Actions
        size: 100,
      },
    ];
    // updateItemType closes over itemTypes/editMode; columns rebuild when those
    // change. This list is maintained by hand (exhaustive-deps is off below),
    // so anything a column definition reads MUST be added here — a cell that
    // closes over state missing from this list silently renders the value from
    // whenever the memo last ran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    editMode,
    editSessionKey,
    getCellDefaultValue,
    itemTypes,
    itemsWithHistory,
    refetchInventory,
    refetchAll,
    refreshPublishStatuses,
    stableBlurCommit,
    stableNavigate,
    stableWriteDraft,
    shownPriceLists,
    // the edit dialog offers every active list, not only the shown columns
    priceLists,
    shownAttributeDefs,
    attributeDefs,
    visibleCoreColumnIds,
    publishEnabled,
    showPublishColumn,
    inventory,
    familyIndex,
    familyHeadCandidates,
    flushDirtyCount,
    publishStatuses,
    expandedIds,
    toggleExpanded,
    bulkHeader,
  ]);

  // the panel lists every active attribute and price list the item has a value
  // for, so it stays useful even while those columns are hidden from the grid
  const renderRowDetail = useCallback(
    (item: InventoryItem) => (
      <ItemDetailPanel
        item={item}
        attributeDefs={attributeDefs}
        inventoryItems={inventory ?? []}
        familyIndex={familyIndex}
      />
    ),
    [attributeDefs, familyIndex, inventory],
  );

  const isRowExpanded = useCallback(
    (item: InventoryItem) => expandedIds.has(item.id),
    [expandedIds],
  );

  // one picker for every optional column, rendered in the page header so the
  // grid keeps its vertical space regardless of how many lists/attributes exist
  const columnGroups = useMemo(
    () => [
      {
        title: 'Inventory',
        options: CORE_COLUMN_OPTIONS,
        selectedIds: visibleCoreColumnIds,
        onToggle: (id: string) => toggleCoreColumn(id as CoreColumnId),
        onSetAll: (ids: string[]) => setCoreColumns(ids as CoreColumnId[]),
      },
      {
        title: 'Price lists',
        options: priceLists.map((l) => ({ id: String(l.id), label: l.name })),
        selectedIds: visiblePriceListIds.map(String),
        onToggle: (id: string) => togglePriceListColumn(Number(id)),
        onSetAll: (ids: string[]) => setVisiblePriceListIds(ids.map(Number)),
      },
      ...(publishEnabled
        ? [
            {
              title: 'Publishing',
              // one switch, not two: the display title is publishing work, so
              // it appears and disappears with the publish state rather than
              // being a third thing to discover and manage
              options: [{ id: 'publishState', label: 'Publish status' }],
              selectedIds: showPublishColumn ? ['publishState'] : [],
              onToggle: () => setShowPublishColumn((prev) => !prev),
              onSetAll: (ids: string[]) => setShowPublishColumn(ids.length > 0),
            },
          ]
        : []),
      {
        title: 'Attributes',
        options: attributeDefs.map((d) => ({ id: d.key, label: d.label })),
        selectedIds: visibleAttributeKeys,
        onToggle: toggleAttributeColumn,
        onSetAll: setVisibleAttributeKeys,
      },
    ],
    [
      priceLists,
      visibleCoreColumnIds,
      toggleCoreColumn,
      setCoreColumns,
      visiblePriceListIds,
      togglePriceListColumn,
      attributeDefs,
      visibleAttributeKeys,
      toggleAttributeColumn,
      publishEnabled,
      showPublishColumn,
    ],
  );

  const toolbar = (
    <>
      {!editMode ? (
        <>
          <ColumnVisibilityMenu groups={columnGroups} disabled={editMode} />
          <InventoryFilterMenu
            attributeDefs={attributeDefs}
            items={inventory ?? []}
            itemTypes={itemTypes}
            filters={inventoryFilters}
            onChange={setInventoryFilters}
            publishEnabled={publishEnabled && showPublishColumn}
            photoFilterEnabled={publishEnabled}
            disabled={editMode}
          />
        </>
      ) : null}
      <InventoryBulkEditToolbar
        editMode={editMode}
        dirtyCount={dirtyCount}
        saving={saving}
        onEnterEdit={handleEnterEdit}
        onSave={handleSave}
        onDiscard={handleDiscard}
      />
    </>
  );

  return (
    <div className="pt-1">
      {toolbarHost ? createPortal(toolbar, toolbarHost) : null}
      {/* cards replace the table below 640px, so column Set buttons never render */}
      {editMode && !isSmUp ? (
        <InventoryBulkFillBar onOpen={handleOpenFillPicker} />
      ) : null}
      {/* statuses flow through context so a refresh re-renders only the badges;
          putting them in the column definitions remounted every cell, which
          destroyed any dialog a user had open inside one */}
      <PublishStatusProvider value={publishStatuses}>
        <InventoryVirtualGrid
          columns={columns}
          data={filteredInventory}
          editMode={editMode}
          virtualScrollToIndex={virtualScrollToIndex}
          onViewModelChange={handleViewModelChange}
          showListPosition={visibleCoreColumnIds.includes('listPosition')}
          searchFields={searchFields}
          renderRowDetail={editMode ? undefined : renderRowDetail}
          isRowExpanded={editMode ? undefined : isRowExpanded}
        />
      </PublishStatusProvider>
      <StockHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        item={historyItem}
      />
      <InventoryBulkFillDialog
        open={fillTarget !== null}
        col={fillTarget?.col ?? null}
        label={fillTarget?.label ?? ''}
        rowCount={fillRowCount}
        skippedHeadCount={fillSkippedHeadCount}
        attributeValueType={fillAttributeValueType}
        familyOptions={fillFamilyOptions}
        targets={fillTargets}
        onPick={handlePickFillField}
        onChangeField={
          !isSmUp && fillTarget?.col ? handleChangeFillField : undefined
        }
        onOpenChange={(open) => {
          if (!open) setFillTarget(null);
        }}
        onApply={handleApplyFill}
      />
      <ConfirmDialog
        open={showDiscardConfirm}
        onOpenChange={setShowDiscardConfirm}
        title="Discard unsaved edits?"
        description={
          dirtyCount === 1
            ? '1 item has unsaved changes. Discarding restores previous values.'
            : `${dirtyCount} items have unsaved changes. Discarding restores previous values.`
        }
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        confirmVariant="destructive"
        onConfirm={performDiscard}
      />
      <ConfirmDialog
        open={showSaveConfirm}
        onOpenChange={(open) => {
          setShowSaveConfirm(open);
          if (!open) {
            pendingSavePatchesRef.current = [];
            setSaveSummary(null);
          }
        }}
        title={
          saveSummary && saveSummary.itemCount === 1
            ? 'Save changes to 1 item?'
            : `Save changes to ${saveSummary?.itemCount ?? 0} items?`
        }
        description={
          saveSummary ? (
            <InventoryBulkEditSaveSummary
              summary={saveSummary}
              priceListNames={priceListNamesById}
            />
          ) : (
            'Save price and list # changes?'
          )
        }
        contentClassName="flex max-h-[80vh] w-[min(48rem,80vw)] max-w-[80vw] flex-col gap-4 overflow-hidden sm:max-w-[80vw]"
        confirmLabel="Save"
        cancelLabel="Keep editing"
        onConfirm={() => {
          performSave().catch(() => undefined);
        }}
      />
    </div>
  );
};
