/**
 * Agent commission rates/overrides live in JSON blobs (`ratesJson`,
 * `overridesJson`). Sync remaps real FK columns via `<col>_uuid` siblings,
 * but ids inside JSON are opaque — a peer whose `item_types.id` / `inventory.id`
 * differ (same uuid, different local autoincrement) keeps the writer's ids
 * and the commission sheet shows 0%.
 *
 * Fix: persist `itemTypeUuid` / `inventoryUuid` beside the local ids on write,
 * and resolve those uuids back to local ids on read and on sync apply.
 */

export interface CommissionRateFkEntry {
  itemTypeId: number;
  itemTypeUuid?: string;
  percent: number;
  netRatePercent: number;
}

export interface CommissionOverrideFkEntry {
  inventoryId: number;
  inventoryUuid?: string;
  rupeesPerUnit: number;
}

export interface CommissionJsonFkMaps {
  itemTypeIdToUuid: ReadonlyMap<number, string>;
  itemTypeUuidToId: ReadonlyMap<string, number>;
  inventoryIdToUuid: ReadonlyMap<number, string>;
  inventoryUuidToId: ReadonlyMap<string, number>;
}

/** parse ratesJson; unknown / malformed → []. */
export function parseCommissionRatesJson(
  raw: string | null | undefined,
): CommissionRateFkEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((r: Record<string, unknown>) => {
      const itemTypeId = Number(r.itemTypeId);
      const entry: CommissionRateFkEntry = {
        itemTypeId: Number.isFinite(itemTypeId) ? itemTypeId : 0,
        percent: Number(r.percent ?? r.normalCommissionPct ?? 0),
        netRatePercent: Number(r.netRatePercent ?? r.netRateCommissionPct ?? 0),
      };
      if (typeof r.itemTypeUuid === 'string' && r.itemTypeUuid.length > 0) {
        entry.itemTypeUuid = r.itemTypeUuid;
      }
      return entry;
    });
  } catch {
    return [];
  }
}

/** parse overridesJson; unknown / malformed → []. */
export function parseCommissionOverridesJson(
  raw: string | null | undefined,
): CommissionOverrideFkEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((o: Record<string, unknown>) => {
      const inventoryId = Number(o.inventoryId);
      const entry: CommissionOverrideFkEntry = {
        inventoryId: Number.isFinite(inventoryId) ? inventoryId : 0,
        rupeesPerUnit: Number(o.rupeesPerUnit ?? 0),
      };
      if (typeof o.inventoryUuid === 'string' && o.inventoryUuid.length > 0) {
        entry.inventoryUuid = o.inventoryUuid;
      }
      return entry;
    });
  } catch {
    return [];
  }
}

export interface RemapCommissionJsonOptions {
  /**
   * when true (save / migration heal), stamp uuid from the local id even if
   * the entry had no uuid. when false (sync apply / read), only stamp after a
   * uuid→id resolve — never treat a bare foreign id as local (it may collide
   * with an unrelated row on the peer).
   */
  stampFromLocalIds?: boolean;
}

/**
 * rewrite rate entries so `itemTypeId` is this device's id when
 * `itemTypeUuid` is known, then optionally stamp uuid from the local id.
 * returns `{ rates, changed }`.
 */
export function remapCommissionRates(
  rates: CommissionRateFkEntry[],
  maps: Pick<CommissionJsonFkMaps, 'itemTypeIdToUuid' | 'itemTypeUuidToId'>,
  options: RemapCommissionJsonOptions = {},
): { rates: CommissionRateFkEntry[]; changed: boolean } {
  const stampFromLocalIds = options.stampFromLocalIds === true;
  let changed = false;
  const next = rates.map((rate) => {
    let { itemTypeId, itemTypeUuid } = rate;
    let resolvedFromUuid = false;

    if (itemTypeUuid) {
      const localId = maps.itemTypeUuidToId.get(itemTypeUuid);
      if (localId != null) {
        resolvedFromUuid = true;
        if (localId !== itemTypeId) {
          itemTypeId = localId;
          changed = true;
        }
      }
    }

    const uuidFromId = maps.itemTypeIdToUuid.get(itemTypeId);
    if (uuidFromId && (stampFromLocalIds || resolvedFromUuid)) {
      if (itemTypeUuid !== uuidFromId) {
        itemTypeUuid = uuidFromId;
        changed = true;
      }
    }

    const out: CommissionRateFkEntry = {
      itemTypeId,
      percent: rate.percent,
      netRatePercent: rate.netRatePercent,
    };
    if (itemTypeUuid) out.itemTypeUuid = itemTypeUuid;
    return out;
  });
  return { rates: next, changed };
}

/**
 * rewrite override entries so `inventoryId` is this device's id when
 * `inventoryUuid` is known, then optionally stamp uuid from the local id.
 */
export function remapCommissionOverrides(
  overrides: CommissionOverrideFkEntry[],
  maps: Pick<CommissionJsonFkMaps, 'inventoryIdToUuid' | 'inventoryUuidToId'>,
  options: RemapCommissionJsonOptions = {},
): { overrides: CommissionOverrideFkEntry[]; changed: boolean } {
  const stampFromLocalIds = options.stampFromLocalIds === true;
  let changed = false;
  const next = overrides.map((override) => {
    let { inventoryId, inventoryUuid } = override;
    let resolvedFromUuid = false;

    if (inventoryUuid) {
      const localId = maps.inventoryUuidToId.get(inventoryUuid);
      if (localId != null) {
        resolvedFromUuid = true;
        if (localId !== inventoryId) {
          inventoryId = localId;
          changed = true;
        }
      }
    }

    const uuidFromId = maps.inventoryIdToUuid.get(inventoryId);
    if (uuidFromId && (stampFromLocalIds || resolvedFromUuid)) {
      if (inventoryUuid !== uuidFromId) {
        inventoryUuid = uuidFromId;
        changed = true;
      }
    }

    const out: CommissionOverrideFkEntry = {
      inventoryId,
      rupeesPerUnit: override.rupeesPerUnit,
    };
    if (inventoryUuid) out.inventoryUuid = inventoryUuid;
    return out;
  });
  return { overrides: next, changed };
}

/** true when every entry that needs a parent has a uuid sibling stamped. */
export function commissionRatesFullyStamped(
  rates: CommissionRateFkEntry[],
): boolean {
  return rates.every(
    (r) => typeof r.itemTypeUuid === 'string' && r.itemTypeUuid.length > 0,
  );
}

export function commissionOverridesFullyStamped(
  overrides: CommissionOverrideFkEntry[],
): boolean {
  return overrides.every(
    (o) => typeof o.inventoryUuid === 'string' && o.inventoryUuid.length > 0,
  );
}

/**
 * remap ratesJson / overridesJson strings in place for sync apply or heal.
 * returns new strings + whether either changed.
 */
export function remapCommissionJsonBlobs(
  ratesJson: string | null | undefined,
  overridesJson: string | null | undefined,
  maps: CommissionJsonFkMaps,
  options: RemapCommissionJsonOptions = {},
): {
  ratesJson: string;
  overridesJson: string;
  changed: boolean;
  safeToPush: boolean;
} {
  const parsedRates = parseCommissionRatesJson(ratesJson);
  const parsedOverrides = parseCommissionOverridesJson(overridesJson);
  const ratesResult = remapCommissionRates(parsedRates, maps, options);
  const overridesResult = remapCommissionOverrides(
    parsedOverrides,
    maps,
    options,
  );
  const nextRatesJson = JSON.stringify(ratesResult.rates);
  const nextOverridesJson = JSON.stringify(overridesResult.overrides);
  const changed = ratesResult.changed || overridesResult.changed;
  const safeToPush =
    commissionRatesFullyStamped(ratesResult.rates) &&
    commissionOverridesFullyStamped(overridesResult.overrides);
  return {
    ratesJson: nextRatesJson,
    overridesJson: nextOverridesJson,
    changed,
    safeToPush,
  };
}
