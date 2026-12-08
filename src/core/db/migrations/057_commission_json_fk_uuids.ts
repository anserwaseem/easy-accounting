import type { DatabaseDriver } from '../driver';
import {
  allColumnInfo,
  foreignKeys,
  jsonObjectExpr,
} from './034_create_sync_tables';
import {
  commissionOverridesFullyStamped,
  commissionRatesFullyStamped,
  parseCommissionOverridesJson,
  parseCommissionRatesJson,
  stampCommissionOverrides,
  stampCommissionRates,
} from '../../utils/commissionJsonFks';

/**
 * Stamp itemTypeUuid / inventoryUuid into agent_commissions JSON on devices
 * whose local ids still match, then re-emit those rows so peers can resolve
 * rates via uuid on read. Orphan peer rows (writer ids, no uuid) are left
 * alone until a stamped image arrives.
 */
export const migration057 = {
  name: '057_commission_json_fk_uuids',
  async up(driver: DatabaseDriver): Promise<void> {
    const tableExists = await driver.get<{ name: string }>(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name = 'agent_commissions'`,
    );
    if (!tableExists) return;

    const itemTypes = await driver.all<{ id: number; uuid: string }>(
      `SELECT id, uuid FROM item_types WHERE uuid IS NOT NULL`,
    );
    const inventory = await driver.all<{ id: number; uuid: string }>(
      `SELECT id, uuid FROM inventory WHERE uuid IS NOT NULL`,
    );
    const itemTypeIdToUuid = new Map(itemTypes.map((r) => [r.id, r.uuid]));
    const inventoryIdToUuid = new Map(inventory.map((r) => [r.id, r.uuid]));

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
        const rates = stampCommissionRates(
          parseCommissionRatesJson(row.ratesJson),
          itemTypeIdToUuid,
        );
        const overrides = stampCommissionOverrides(
          parseCommissionOverridesJson(row.overridesJson),
          inventoryIdToUuid,
        );
        const ratesJson = JSON.stringify(rates);
        const overridesJson = JSON.stringify(overrides);
        if (
          ratesJson === row.ratesJson &&
          overridesJson === row.overridesJson
        ) {
          continue;
        }

        await driver.run(
          `UPDATE agent_commissions
           SET ratesJson = @ratesJson,
               overridesJson = @overridesJson,
               updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
           WHERE id = @id`,
          { id: row.id, ratesJson, overridesJson },
        );

        if (
          row.uuid &&
          commissionRatesFullyStamped(rates) &&
          commissionOverridesFullyStamped(overrides)
        ) {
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
