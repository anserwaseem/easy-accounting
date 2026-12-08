import type { DatabaseDriver } from '../driver';
import {
  allColumnInfo,
  foreignKeys,
  jsonObjectExpr,
} from './034_create_sync_tables';
import { remapCommissionJsonBlobs } from '../../utils/commissionJsonFks';

/**
 * Migration 057 — stamp itemTypeUuid / inventoryUuid into agent_commissions
 * JSON blobs and re-emit rows that are fully stamped.
 *
 * Sync remaps real FK columns via `<col>_uuid`, but `ratesJson` /
 * `overridesJson` stored bare local ids. A peer with different
 * autoincrements (same item_type uuid, id 5 vs writer's id 1) showed 0%
 * rates. New writes stamp uuids; apply remaps them. This migration heals
 * existing local rows that still resolve against local ids, then pushes
 * only those fully-stamped images so peers can remap. Rows whose ids are
 * already orphans (peer that applied a pre-uuid image) are left alone —
 * they heal when a stamped image arrives from a device that still has
 * matching local ids (typically the original writer).
 */
async function loadMaps(driver: DatabaseDriver) {
  const itemTypes = await driver.all<{ id: number; uuid: string }>(
    `SELECT id, uuid FROM item_types WHERE uuid IS NOT NULL`,
  );
  const inventory = await driver.all<{ id: number; uuid: string }>(
    `SELECT id, uuid FROM inventory WHERE uuid IS NOT NULL`,
  );

  const itemTypeIdToUuid = new Map<number, string>();
  const itemTypeUuidToId = new Map<string, number>();
  for (const row of itemTypes) {
    itemTypeIdToUuid.set(row.id, row.uuid);
    itemTypeUuidToId.set(row.uuid, row.id);
  }
  const inventoryIdToUuid = new Map<number, string>();
  const inventoryUuidToId = new Map<string, number>();
  for (const row of inventory) {
    inventoryIdToUuid.set(row.id, row.uuid);
    inventoryUuidToId.set(row.uuid, row.id);
  }
  return {
    itemTypeIdToUuid,
    itemTypeUuidToId,
    inventoryIdToUuid,
    inventoryUuidToId,
  };
}

export const migration057 = {
  name: '057_commission_json_fk_uuids',
  async up(driver: DatabaseDriver): Promise<void> {
    const tableExists = await driver.get<{ name: string }>(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name = 'agent_commissions'`,
    );
    if (!tableExists) return;

    const maps = await loadMaps(driver);
    const rows = await driver.all<{
      id: number;
      uuid: string | null;
      ratesJson: string;
      overridesJson: string;
    }>(`SELECT id, uuid, ratesJson, overridesJson FROM agent_commissions`);

    const pushableIds: number[] = [];

    await driver.run(
      `INSERT INTO sync_state (key, value) VALUES ('applying', '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`,
    );
    try {
      for (const row of rows) {
        const remapped = remapCommissionJsonBlobs(
          row.ratesJson,
          row.overridesJson,
          maps,
          { stampFromLocalIds: true },
        );
        if (!remapped.changed) continue;

        await driver.run(
          `UPDATE agent_commissions
           SET ratesJson = @ratesJson,
               overridesJson = @overridesJson,
               updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
           WHERE id = @id`,
          {
            id: row.id,
            ratesJson: remapped.ratesJson,
            overridesJson: remapped.overridesJson,
          },
        );

        // only push images peers can remap; orphan-only rows would clobber
        if (remapped.safeToPush && row.uuid) {
          pushableIds.push(row.id);
        }
      }
    } finally {
      await driver.run(`DELETE FROM sync_state WHERE key = 'applying'`);
    }

    if (pushableIds.length === 0) return;

    const columns = await allColumnInfo(driver, 'agent_commissions');
    const fks = await foreignKeys(driver, 'agent_commissions');
    const rowJson = jsonObjectExpr(columns, fks, (col) => `t."${col}"`);
    const idList = pushableIds.join(', ');
    await driver.exec(`
      INSERT INTO sync_outbox (idempotencyKey, tableName, rowUuid, op, rowJson, createdAt)
      SELECT t."uuid" || ':json-fk-057', 'agent_commissions', t."uuid", 'put',
             ${rowJson}, datetime('now')
      FROM agent_commissions t
      WHERE t.id IN (${idList})
        AND t.uuid IS NOT NULL
    `);
  },
};
