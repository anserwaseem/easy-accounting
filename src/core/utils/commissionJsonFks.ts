/**
 * Commission rates/overrides store local ids inside JSON. Sync cannot remap
 * those the way real FK columns use `<col>_uuid`. Persist the parent uuid
 * beside the id on write; resolve uuid → local id on read.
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

/** attach uuid from this device's id (save / migration heal). */
export function stampCommissionRates(
  rates: CommissionRateFkEntry[],
  idToUuid: ReadonlyMap<number, string>,
): CommissionRateFkEntry[] {
  return rates.map((rate) => {
    const uuid = idToUuid.get(rate.itemTypeId);
    return uuid ? { ...rate, itemTypeUuid: uuid } : rate;
  });
}

export function stampCommissionOverrides(
  overrides: CommissionOverrideFkEntry[],
  idToUuid: ReadonlyMap<number, string>,
): CommissionOverrideFkEntry[] {
  return overrides.map((override) => {
    const uuid = idToUuid.get(override.inventoryId);
    return uuid ? { ...override, inventoryUuid: uuid } : override;
  });
}

/** set local id from uuid when present (read / after sync). */
export function resolveCommissionRates(
  rates: CommissionRateFkEntry[],
  uuidToId: ReadonlyMap<string, number>,
): CommissionRateFkEntry[] {
  return rates.map((rate) => {
    if (!rate.itemTypeUuid) return rate;
    const localId = uuidToId.get(rate.itemTypeUuid);
    return localId == null ? rate : { ...rate, itemTypeId: localId };
  });
}

export function resolveCommissionOverrides(
  overrides: CommissionOverrideFkEntry[],
  uuidToId: ReadonlyMap<string, number>,
): CommissionOverrideFkEntry[] {
  return overrides.map((override) => {
    if (!override.inventoryUuid) return override;
    const localId = uuidToId.get(override.inventoryUuid);
    return localId == null ? override : { ...override, inventoryId: localId };
  });
}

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
