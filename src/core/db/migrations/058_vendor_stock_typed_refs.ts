import { familyHeadId } from '../../../lib/inventoryFamily';
import { deterministicVendorStockMovementUuid } from '../../utils/vendorStockMovementUuid';
import { rebuildVendorStockFromMovements } from '../rebuildDerivedState';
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
    CREATE TABLE vendor_stock_movements_058 (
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
    INSERT INTO vendor_stock_movements_058 (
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
          THEN COALESCE(m.notes, 'Orphan send movement (058 heal)')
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
    `ALTER TABLE vendor_stock_movements_058 RENAME TO vendor_stock_movements`,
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

async function openingDateByVendor(
  driver: DatabaseDriver,
): Promise<Map<number, string>> {
  const rows = await driver.all<{
    vendorAccountId: number;
    openingDate: string;
  }>(`
    SELECT vendorAccountId, MAX(date) AS openingDate
    FROM vendor_stock_movements
    WHERE movementType = 'opening'
    GROUP BY vendorAccountId
  `);
  return new Map(rows.map((r) => [r.vendorAccountId, r.openingDate]));
}

async function rebuildPurchaseMovements(driver: DatabaseDriver): Promise<void> {
  const openings = await openingDateByVendor(driver);

  const lines = await driver.all<{
    invoiceId: number;
    invoiceUuid: string;
    invoiceDate: string;
    returnedAt: string | null;
    isReturned: number;
    accountId: number;
    inventoryId: number;
    parentId: number | null;
    quantity: number;
    lineId: number;
  }>(`
    SELECT
      i.id AS invoiceId,
      i.uuid AS invoiceUuid,
      i.date AS invoiceDate,
      i.returnedAt AS returnedAt,
      COALESCE(i.isReturned, 0) AS isReturned,
      COALESCE(ii.accountId, i.accountId) AS accountId,
      ii.inventoryId AS inventoryId,
      inv.parentId AS parentId,
      ii.quantity AS quantity,
      ii.id AS lineId
    FROM invoices i
    JOIN invoice_items ii ON ii.invoiceId = i.id
    JOIN inventory inv ON inv.id = ii.inventoryId
    JOIN account a ON a.id = COALESCE(ii.accountId, i.accountId)
    WHERE i.invoiceType = 'Purchase'
      AND COALESCE(i.isQuotation, 0) = 0
      AND COALESCE(a.tracksVendorStock, 0) = 1
      AND i.uuid IS NOT NULL
      AND ii.quantity != 0
    ORDER BY i.id, ii.id
  `);

  const ordinalByKey = new Map<string, number>();

  for (const line of lines) {
    const openingDate = openings.get(line.accountId);
    if (openingDate != null) {
      const skip = await driver.get<{ skip?: number }>(
        `SELECT CASE
           WHEN datetime(@date) <= datetime(@openingDate) THEN 1
           ELSE 0
         END AS skip`,
        { date: line.invoiceDate, openingDate },
      );
      if (Number(skip?.skip) === 1) continue;
    }

    const headInventoryId = familyHeadId({
      id: line.inventoryId,
      parentId: line.parentId,
    });
    const quantityDelta = -Math.abs(line.quantity);
    const ordinalKey = `${line.invoiceUuid}:purchase:${headInventoryId}:${line.accountId}`;
    const lineOrdinal = ordinalByKey.get(ordinalKey) ?? 0;
    ordinalByKey.set(ordinalKey, lineOrdinal + 1);

    const uuid = deterministicVendorStockMovementUuid({
      invoiceUuid: line.invoiceUuid,
      vendorAccountId: line.accountId,
      headInventoryId,
      quantityDelta,
      date: line.invoiceDate,
      movementType: 'purchase',
      lineOrdinal,
    });

    await driver.run(
      `INSERT INTO vendor_stock_movements (
         vendorAccountId, inventoryId, quantityDelta, movementType,
         invoiceId, vendorIssueId, date, notes, uuid
       ) VALUES (
         @vendorAccountId, @inventoryId, @quantityDelta, 'purchase',
         @invoiceId, NULL, @date, NULL, @uuid
       )`,
      {
        vendorAccountId: line.accountId,
        inventoryId: headInventoryId,
        quantityDelta,
        invoiceId: line.invoiceId,
        date: line.invoiceDate,
        uuid,
      },
    );

    if (Number(line.isReturned) === 1) {
      const returnDate = line.returnedAt ?? line.invoiceDate;
      const returnDelta = Math.abs(line.quantity);
      const returnOrdinalKey = `${line.invoiceUuid}:purchase_return:${headInventoryId}:${line.accountId}`;
      const returnOrdinal = ordinalByKey.get(returnOrdinalKey) ?? 0;
      ordinalByKey.set(returnOrdinalKey, returnOrdinal + 1);
      const returnUuid = deterministicVendorStockMovementUuid({
        invoiceUuid: line.invoiceUuid,
        vendorAccountId: line.accountId,
        headInventoryId,
        quantityDelta: returnDelta,
        date: returnDate,
        movementType: 'purchase_return',
        lineOrdinal: returnOrdinal,
      });
      await driver.run(
        `INSERT INTO vendor_stock_movements (
           vendorAccountId, inventoryId, quantityDelta, movementType,
           invoiceId, vendorIssueId, date, notes, uuid
         ) VALUES (
           @vendorAccountId, @inventoryId, @quantityDelta, 'purchase_return',
           @invoiceId, NULL, @date, NULL, @uuid
         )`,
        {
          vendorAccountId: line.accountId,
          inventoryId: headInventoryId,
          quantityDelta: returnDelta,
          invoiceId: line.invoiceId,
          date: returnDate,
          uuid: returnUuid,
        },
      );
    }
  }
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
        idempotencyKey: `${rowUuid}:del-058`,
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
    SELECT t."uuid" || ':put-058', '${TABLE}', t."uuid", 'put', ${rowJson}, datetime('now')
    FROM "${TABLE}" t
    WHERE t.movementType IN ('purchase', 'purchase_return')
      AND t.uuid IS NOT NULL
  `);
}

export const migration058 = {
  name: '058_vendor_stock_typed_refs',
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
      await rebuildPurchaseMovements(driver);
      await rebuildVendorStockFromMovements(driver);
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
