import { sortBy, uniqBy } from 'lodash';

/** head option for pickers; childCount marks real parents */
export interface FamilyHeadOptionRow {
  id: number;
  name: string;
  childCount?: number;
}

const EMPTY_QUERY_LIMIT = 40;
const SEARCH_LIMIT = 80;

/**
 * cut noise: empty query → only heads that already have variants (plus
 * alwaysIncludeIds / id-0 sentinel). typing → prefix-first matches among all
 * heads, still ranking real parents above orphans.
 */
export const filterAndRankFamilyHeadOptions = <T extends FamilyHeadOptionRow>(
  options: readonly T[],
  query: string,
  opts?: {
    alwaysIncludeIds?: readonly number[];
    limit?: number;
  },
): T[] => {
  const q = query.trim().toLowerCase();
  const limit = opts?.limit ?? (q ? SEARCH_LIMIT : EMPTY_QUERY_LIMIT);
  const always = new Set(
    (opts?.alwaysIncludeIds ?? []).filter(
      (id) => Number.isFinite(id) && id > 0,
    ),
  );

  const isSentinel = (o: T) => o.id === 0;
  const hasVariants = (o: T) => (o.childCount ?? 0) > 0;
  const isPinned = (o: T) => always.has(o.id);

  let pool: T[];
  if (!q) {
    pool = options.filter(
      (o) => isSentinel(o) || hasVariants(o) || isPinned(o),
    );
  } else {
    pool = options.filter((o) => {
      if (isSentinel(o)) return o.name.toLowerCase().includes(q);
      return o.name.toLowerCase().includes(q);
    });
  }

  const ranked = sortBy(pool, [
    (o: T) => (isSentinel(o) ? 0 : 1),
    (o: T) => {
      if (!q || isSentinel(o)) return 0;
      return o.name.toLowerCase().startsWith(q) ? 0 : 1;
    },
    (o: T) => (hasVariants(o) || isPinned(o) ? 0 : 1),
    (o: T) => o.name.toLowerCase(),
  ]);

  return uniqBy(ranked, (o) => o.id).slice(0, limit);
};
