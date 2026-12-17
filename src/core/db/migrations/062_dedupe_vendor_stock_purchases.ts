import type { DatabaseDriver } from '../driver';
import {
  allColumnInfo,
  foreignKeys,
  jsonObjectExpr,
} from './034_create_sync_tables';
import { rebuildVendorStockPurchasesFromInvoices } from '../rebuildVendorStockPurchases';

/**
 * after 060/061, peers that still held random-uuid purchase movements (live
 * applyPurchaseEffect, or sync_log puts from before the rebuild) could keep
 * those rows beside the new deterministic ones — same Purchase #N twice and
 * doubled Bought back.
 *
 * rebuild again (one row per invoice/vendor/head), delete every purchase uuid
 * that is not in the rebuilt set, and push puts so both Electron installs
 * converge.
 */
const TABLE = 'vendor_stock_movements';

export const migration062 = {
  name: '062_dedupe_vendor_stock_purchases',
  async up(driver: DatabaseDriver): Promise<void> {
    const exists = await driver.get<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = @name`,
      { name: TABLE },
    );
    if (!exists) return;

    const cols = await allColumnInfo(driver, TABLE);
    if (!cols.some((c) => c.name === 'invoiceId')) return;

    const oldPurchaseUuids = (
      await driver.all<{ uuid: string | null }>(
        `SELECT uuid FROM vendor_stock_movements
         WHERE movementType IN ('purchase', 'purchase_return')
           AND uuid IS NOT NULL`,
      )
    )
      .map((r) => r.uuid)
      .filter((u): u is string => typeof u === 'string' && u.length > 0);

    await driver.run(
      `INSERT INTO sync_state (key, value) VALUES ('applying', '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`,
    );
    try {
      await rebuildVendorStockPurchasesFromInvoices(driver);
      await driver.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS
          idx_vendor_stock_movements_purchase_natural
        ON vendor_stock_movements (
          invoiceId, inventoryId, vendorAccountId, movementType
        )
        WHERE movementType IN ('purchase', 'purchase_return')
          AND invoiceId IS NOT NULL
      `);
    } finally {
      await driver.run(`DELETE FROM sync_state WHERE key = 'applying'`);
    }

    const newPurchaseUuids = new Set(
      (
        await driver.all<{ uuid: string | null }>(
          `SELECT uuid FROM vendor_stock_movements
           WHERE movementType IN ('purchase', 'purchase_return')
             AND uuid IS NOT NULL`,
        )
      )
        .map((r) => r.uuid)
        .filter((u): u is string => typeof u === 'string' && u.length > 0),
    );

    for (const rowUuid of oldPurchaseUuids) {
      if (newPurchaseUuids.has(rowUuid)) continue;
      await driver.run(
        `INSERT INTO sync_outbox (idempotencyKey, tableName, rowUuid, op, rowJson, createdAt)
         VALUES (@idempotencyKey, @tableName, @rowUuid, 'delete', @rowJson, datetime('now'))`,
        {
          idempotencyKey: `${rowUuid}:del-062`,
          tableName: TABLE,
          rowUuid,
          rowJson: JSON.stringify({ uuid: rowUuid }),
        },
      );
    }

    const columns = await allColumnInfo(driver, TABLE);
    const fks = await foreignKeys(driver, TABLE);
    const rowJson = jsonObjectExpr(columns, fks, (col) => `t."${col}"`);
    await driver.exec(`
      INSERT INTO sync_outbox (idempotencyKey, tableName, rowUuid, op, rowJson, createdAt)
      SELECT t."uuid" || ':put-062', '${TABLE}', t."uuid", 'put', ${rowJson}, datetime('now')
      FROM "${TABLE}" t
      WHERE t.movementType IN ('purchase', 'purchase_return')
        AND t.uuid IS NOT NULL
    `);
  },
};
