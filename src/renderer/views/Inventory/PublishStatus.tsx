import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Camera, CameraOff, CircleHelp } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/renderer/shad/ui/tooltip';
import { imageStatusOf } from '@/main/utils/imageStatus';
import type { ImageStatus } from '@/main/utils/imageStatus';

export interface ItemPublishStatus {
  id: number;
  state: 'ready' | 'held back' | 'not ready';
  blockers: string[];
}

/**
 * Per-item publish state, keyed by inventory id.
 *
 * Exists because a count tells you seven items are not ready but not *which*
 * seven, leaving the user to guess. This fetches the same decision per item so
 * the answer is on the row.
 *
 * Loaded on demand rather than with the inventory: it reads the images manifest
 * over the network, and most visits to this page are not about publishing.
 */
export interface PublishStatusMap {
  byId: Record<number, ItemPublishStatus>;
  /** SKUs the images manifest lists; photography is keyed by item name */
  imageSkus: Set<string>;
  imagesManifestError?: string;
  /**
   * False until the first fetch returns. Without it "no status yet" and "this
   * item is not a catalog candidate" both render as a bare dash, and most rows
   * are the latter — 649 of 995 here — so the table looks broken rather than
   * informative.
   */
  loaded: boolean;
}

const EMPTY_SKUS = new Set<string>();

export const usePublishStatuses = (
  enabled: boolean,
): {
  statuses: PublishStatusMap;
  /** re-read after anything that could change publishability */
  refresh: () => void;
} => {
  const [statuses, setStatuses] = useState<PublishStatusMap>({
    byId: {},
    imageSkus: EMPTY_SKUS,
    loaded: false,
  });

  const load = useCallback(async () => {
    try {
      const report = await window.electron.getItemPublishStatuses();
      setStatuses({
        byId: Object.fromEntries(
          (report.statuses as ItemPublishStatus[]).map((row) => [row.id, row]),
        ),
        imageSkus: new Set(report.imageSkus ?? []),
        imagesManifestError: report.imagesManifestError,
        loaded: true,
      });
    } catch {
      setStatuses({
        byId: {},
        imageSkus: EMPTY_SKUS,
        imagesManifestError: 'Could not read publish status.',
        loaded: true,
      });
    }
  }, []);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  const refresh = useCallback(() => {
    if (enabled) load();
  }, [enabled, load]);

  return { statuses, refresh };
};

/**
 * Statuses reach the badge through context, not through the column definition.
 *
 * Column definitions are memoised; making them depend on the status map meant a
 * status refresh produced new column objects, TanStack remounted every cell,
 * and any dialog open inside a cell — the item editor — was destroyed
 * mid-interaction. Cells subscribe here instead, so refreshing statuses
 * re-renders the badges and nothing else.
 */
const StatusContext = createContext<PublishStatusMap>({
  byId: {},
  imageSkus: EMPTY_SKUS,
  loaded: false,
});

export const PublishStatusProvider = StatusContext.Provider;

const TONE: Record<ItemPublishStatus['state'], string> = {
  ready:
    'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-50',
  'held back':
    'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-50',
  'not ready': 'bg-muted text-muted-foreground',
};

const PHOTO_LABEL: Record<ImageStatus, string> = {
  photographed: 'Photographed',
  'not photographed': 'Not photographed',
  unknown: 'Photograph status unknown',
};

const PHOTO_TONE: Record<ImageStatus, string> = {
  photographed: 'text-emerald-700 dark:text-emerald-400',
  'not photographed': 'text-muted-foreground',
  unknown: 'text-amber-700 dark:text-amber-400',
};

interface PhotoStatusIconProps {
  sku: string;
}

/**
 * Compact photograph mark for the Publish column.
 *
 * The words are too long for that column, so the icon carries the state and
 * the hover text names it.
 */
const PhotoStatusIcon: React.FC<PhotoStatusIconProps> = ({
  sku,
}: PhotoStatusIconProps) => {
  const { imageSkus, imagesManifestError, loaded } = useContext(StatusContext);
  if (!loaded) return null;

  const status = imageStatusOf(sku, imageSkus, imagesManifestError);
  const label =
    status === 'unknown' && imagesManifestError
      ? `${PHOTO_LABEL.unknown}: ${imagesManifestError}`
      : PHOTO_LABEL[status];
  const Icon =
    status === 'photographed'
      ? Camera
      : status === 'not photographed'
      ? CameraOff
      : CircleHelp;

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={`inline-flex shrink-0 ${PHOTO_TONE[status]}`}
            aria-label={label}
          >
            <Icon size={14} aria-hidden />
          </span>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

interface PublishStatusBadgeProps {
  itemId: number;
  sku: string;
}

/**
 * One item's publish state, plus whether it has a photograph.
 *
 * "Ready" rather than "Published": this app knows what *would* be published,
 * not what a storefront has actually taken — that lives downstream, and
 * claiming otherwise would be a comfortable lie.
 *
 * The reason is written next to the state, not encoded in the colour, so it
 * survives being read without colour perception and needs no legend.
 * Photograph status sits beside it as an icon because Ready can still mean
 * unphotographed when publishing without pictures is allowed.
 */
export const PublishStatusBadge: React.FC<PublishStatusBadgeProps> = ({
  itemId,
  sku,
}: PublishStatusBadgeProps) => {
  const { byId, loaded } = useContext(StatusContext);
  const status = byId[itemId];

  // three different nothings, told apart: still fetching, never a candidate,
  // or a real state. Collapsing them into one dash is what made this column
  // look broken.
  if (!loaded) {
    return <span className="text-xs text-muted-foreground">checking…</span>;
  }

  return (
    <span className="flex items-center gap-1.5">
      <PhotoStatusIcon sku={sku} />
      {status ? (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span
            className={`w-fit rounded px-1.5 py-0.5 text-xs font-medium ${
              TONE[status.state]
            }`}
          >
            {status.state === 'ready' ? 'Ready' : status.state}
          </span>
          {status.blockers.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              {status.blockers.join(', ')}
            </span>
          ) : null}
        </span>
      ) : (
        <span
          className="text-xs text-muted-foreground"
          title="Not a catalog item — it has no attributes and no price list entry"
        >
          not in catalog
        </span>
      )}
    </span>
  );
};

export default PublishStatusBadge;
