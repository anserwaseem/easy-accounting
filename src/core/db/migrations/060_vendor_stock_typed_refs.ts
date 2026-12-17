import { rebuildVendorStockFromMovements } from '../rebuildDerivedState';
import { rebuildVendorStockPurchasesFromInvoices } from '../rebuildVendorStockPurchases';
import type { DatabaseDriver } from '../driver';
import {
  allColumnInfo,
  createCaptureTriggers,
  foreignKeys,
  jsonObjectExpr,
} from './034_create_sync_tables';

/**
 * `vendor_stock_movements.referenceId` was a polymorphic int (invoice OR
 * vendor_issue) with no SQLite FK, so sync copied the peer's local id and it
 * landed on whatever row already occupied that id (often an old Sale). Activity
 * then labelled buybacks as "Purchase #46" for the wrong document.
 *
 * Replace with typed `invoiceId` / `vendorIssueId` FKs so capture emits
 * `*_uuid` siblings and apply remaps like every other table. Drop all purchase
 * / purchase_return movements and rebuild them from current Purchase invoices
 * (post-opening only) with deterministic uuids so every device converges.
 */

const TABLE = 'vendor_stock_movements';

const MOVEMENT_CHECK = `
  (
    (
      movementType IN ('purchase', 'purchase_return')
      AND invoiceId IS NOT NULL
      AND vendorIssueId IS NULL
    )
    OR (
      movementType = 'issue'
      AND vendorIssueId IS NOT NULL
      AND invoiceId IS NULL
    )
    OR (
      movementType IN ('opening', 'adjustment')
      AND invoiceId IS NULL
      AND vendorIssueId IS NULL
    )
  )
`;

async function rebuildCaptureTriggers(driver: DatabaseDriver): Promise<void> {
  await driver.exec(
    `DROP TRIGGER IF EXISTS "trg_sync_capture_${TABLE}_insert"`,
  );
  await driver.exec(
    `DROP TRIGGER IF EXISTS "trg_sync_capture_${TABLE}_update"`,
  );
  await driver.exec(
    `DROP TRIGGER IF EXISTS "trg_sync_capture_${TABLE}_delete"`,
  );
  await createCaptureTriggers(driver, TABLE);
}

async function recreateTimestampTriggers(
  driver: DatabaseDriver,
): Promise<void> {
  await driver.exec(`
    DROP TRIGGER IF EXISTS after_insert_vendor_stock_movements_add_timestamp;
    DROP TRIGGER IF EXISTS after_update_vendor_stock_movements_add_timestamp;
  `);
  await driver.exec(`
    CREATE TRIGGER IF NOT EXISTS after_insert_vendor_stock_movements_add_timestamp
    AFTER INSERT ON vendor_stock_movements
    BEGIN
      UPDATE vendor_stock_movements SET
        createdAt = datetime(CURRENT_TIMESTAMP, 'localtime'),
        updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id;
    END;
  `);
  await driver.exec(`
    CREATE TRIGGER IF NOT EXISTS after_update_vendor_stock_movements_add_timestamp
    AFTER UPDATE ON vendor_stock_movements
    BEGIN
      UPDATE vendor_stock_movements SET
        updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id;
    END;
  `);
}

async function setApplying(driver: DatabaseDriver, on: boolean): Promise<void> {
  if (on) {
    await driver.run(
      `INSERT INTO sync_state (key, value) VALUES ('applying', '1')
       ON CONFLICT(key) DO UPDATE SET value = '1'`,
    );
    return;
  }
  await driver.run(`DELETE FROM sync_state WHERE key = 'applying'`);
}

async function reshapeTable(driver: DatabaseDriver): Promise<void> {
  await driver.exec(`
    CREATE TABLE vendor_stock_movements_060 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vendorAccountId INTEGER NOT NULL,
      inventoryId INTEGER NOT NULL,
      quantityDelta INTEGER NOT NULL,
      movementType TEXT NOT NULL CHECK (
        movementType IN (
          'opening',
          'issue',
          'purchase',
          'purchase_return',
          'adjustment'
        )
      ),
      invoiceId INTEGER,
      vendorIssueId INTEGER,
      date DATETIME NOT NULL,
      notes TEXT,
      createdAt DATETIME,
      updatedAt DATETIME,
      uuid TEXT,
      FOREIGN KEY (vendorAccountId) REFERENCES account(id),
      FOREIGN KEY (inventoryId) REFERENCES inventory(id),
      FOREIGN KEY (invoiceId) REFERENCES invoices(id),
      FOREIGN KEY (vendorIssueId) REFERENCES vendor_issues(id),
      CHECK (${MOVEMENT_CHECK})
    );
  `);

  // keep openings / adjustments / issues; drop purchase* (rebuilt below).
  // orphan issue refs become adjustments so CHECK stays satisfied.
  await driver.exec(`
    INSERT INTO vendor_stock_movements_060 (
      vendorAccountId, inventoryId, quantityDelta, movementType,
      invoiceId, vendorIssueId, date, notes, createdAt, updatedAt, uuid
    )
    SELECT
      m.vendorAccountId,
      m.inventoryId,
      m.quantityDelta,
      CASE
        WHEN m.movementType = 'issue'
          AND EXISTS (
            SELECT 1 FROM vendor_issues vi WHERE vi.id = m.referenceId
          )
          THEN 'issue'
        WHEN m.movementType = 'issue' THEN 'adjustment'
        ELSE m.movementType
      END,
      NULL,
      CASE
        WHEN m.movementType = 'issue'
          AND EXISTS (
            SELECT 1 FROM vendor_issues vi WHERE vi.id = m.referenceId
          )
          THEN m.referenceId
        ELSE NULL
      END,
      m.date,
      CASE
        WHEN m.movementType = 'issue'
          AND NOT EXISTS (
            SELECT 1 FROM vendor_issues vi WHERE vi.id = m.referenceId
          )
          THEN COALESCE(m.notes, 'Orphan send movement (060 heal)')
        ELSE m.notes
      END,
      m.createdAt,
      m.updatedAt,
      m.uuid
    FROM vendor_stock_movements m
    WHERE m.movementType NOT IN ('purchase', 'purchase_return');
  `);

  await driver.exec(`DROP TABLE vendor_stock_movements`);
  await driver.exec(
    `ALTER TABLE vendor_stock_movements_060 RENAME TO vendor_stock_movements`,
  );
  await driver.exec(`
    CREATE INDEX IF NOT EXISTS idx_vendor_stock_movements_inventoryId
      ON vendor_stock_movements (inventoryId)
  `);
  await driver.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_vendor_stock_movements_uuid"
      ON vendor_stock_movements ("uuid")
  `);
}

async function emitDeletes(
  driver: DatabaseDriver,
  uuids: string[],
): Promise<void> {
  for (const rowUuid of uuids) {
    await driver.run(
      `INSERT INTO sync_outbox (idempotencyKey, tableName, rowUuid, op, rowJson, createdAt)
       VALUES (@idempotencyKey, @tableName, @rowUuid, 'delete', @rowJson, datetime('now'))`,
      {
        idempotencyKey: `${rowUuid}:del-060`,
        tableName: TABLE,
        rowUuid,
        rowJson: JSON.stringify({ uuid: rowUuid }),
      },
    );
  }
}

async function emitPurchasePuts(driver: DatabaseDriver): Promise<void> {
  const columns = await allColumnInfo(driver, TABLE);
  const fks = await foreignKeys(driver, TABLE);
  const rowJson = jsonObjectExpr(columns, fks, (col) => `t."${col}"`);
  await driver.exec(`
    INSERT INTO sync_outbox (idempotencyKey, tableName, rowUuid, op, rowJson, createdAt)
    SELECT t."uuid" || ':put-060', '${TABLE}', t."uuid", 'put', ${rowJson}, datetime('now')
    FROM "${TABLE}" t
    WHERE t.movementType IN ('purchase', 'purchase_return')
      AND t.uuid IS NOT NULL
  `);
}

export const migration060 = {
  name: '060_vendor_stock_typed_refs',
  async up(driver: DatabaseDriver): Promise<void> {
    const exists = await driver.get<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = @name`,
      { name: TABLE },
    );
    if (!exists) return;

    const cols = await allColumnInfo(driver, TABLE);
    const colNames = new Set(cols.map((c) => c.name));
    if (colNames.has('invoiceId') && !colNames.has('referenceId')) {
      // already reshaped (re-run / partial); still ensure triggers + cache
      await rebuildCaptureTriggers(driver);
      await recreateTimestampTriggers(driver);
      await rebuildVendorStockFromMovements(driver);
      return;
    }

    const oldPurchaseUuids = (
      await driver.all<{ uuid: string | null }>(
        `SELECT uuid FROM vendor_stock_movements
         WHERE movementType IN ('purchase', 'purchase_return')
           AND uuid IS NOT NULL`,
      )
    )
      .map((r) => r.uuid)
      .filter((u): u is string => typeof u === 'string' && u.length > 0);

    await setApplying(driver, true);
    try {
      await reshapeTable(driver);
      await recreateTimestampTriggers(driver);
      await rebuildVendorStockPurchasesFromInvoices(driver);
      await rebuildCaptureTriggers(driver);
    } finally {
      await setApplying(driver, false);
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

    await emitDeletes(
      driver,
      oldPurchaseUuids.filter((uuid) => !newPurchaseUuids.has(uuid)),
    );
    await emitPurchasePuts(driver);
  },
};
