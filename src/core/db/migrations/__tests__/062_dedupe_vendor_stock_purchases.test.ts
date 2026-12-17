import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { CORE_MIGRATIONS } from '../index';
import { rebuildVendorStockPurchasesFromInvoices } from '../../rebuildVendorStockPurchases';
import { deterministicVendorStockMovementUuid } from '../../../utils/vendorStockMovementUuid';

jest.mock('electron-log', () => ({
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  verbose: jest.fn(),
  debug: jest.fn(),
  silly: jest.fn(),
  transports: {
    file: { level: 'debug', getFile: jest.fn() },
    console: { level: 'debug' },
  },
}));

describe('migration 062 — dedupe vendor stock purchases', () => {
  it('is registered in CORE_MIGRATIONS', () => {
    expect(
      CORE_MIGRATIONS.some(
        (m) => m.name === '062_dedupe_vendor_stock_purchases',
      ),
    ).toBe(true);
  });

  it('collapses duplicate buybacks for the same invoice + head into one movement', async () => {
    const db = new Database(':memory:');
    const driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);

    db.prepare(
      `INSERT INTO users (id, username, password_hash, status) VALUES (1, 'u', 'x', 1)`,
    ).run();
    db.prepare(
      `INSERT INTO chart (id, date, name, userId, type) VALUES (1, '2026-01-01', 'Asset', 1, 'Asset')`,
    ).run();
    db.prepare(
      `INSERT INTO account (id, chartId, date, name, code, tracksVendorStock)
       VALUES (10, 1, '2026-01-01', 'Vendor', 'V-1', 1)`,
    ).run();
    db.prepare(
      `INSERT INTO inventory (id, name, price, quantity, parentId, uuid)
       VALUES
         (786, '786', 10, 0, NULL, 'inv-786'),
         (787, '786-A', 10, 0, 786, 'inv-786-a'),
         (788, '786-B', 10, 0, 786, 'inv-786-b')`,
    ).run();

    const purchaseId = Number(
      db
        .prepare(
          `INSERT INTO invoices (
             date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
           ) VALUES ('2026-12-01', 10, 'Purchase', 1, 2238, 'purchase-2238-uuid')`,
        )
        .run().lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO invoice_items (invoiceId, inventoryId, quantity, price, discount, accountId)
       VALUES (?, 787, 31300, 10, 0, 10), (?, 788, 31300, 10, 0, 10)`,
    ).run(purchaseId, purchaseId);

    // stray random-uuid duplicate (sync leftover) beside what rebuild will create
    db.prepare(
      `INSERT INTO vendor_stock_movements (
         vendorAccountId, inventoryId, quantityDelta, movementType,
         invoiceId, date, uuid
       ) VALUES (10, 786, -31300, 'purchase', ?, '2026-12-01', 'stray-random-uuid')`,
    ).run(purchaseId);

    await driver.transaction(async () => {
      await rebuildVendorStockPurchasesFromInvoices(driver);
    });

    const purchases = db
      .prepare(
        `SELECT inventoryId, quantityDelta, uuid FROM vendor_stock_movements
         WHERE movementType = 'purchase' AND invoiceId = ?
         ORDER BY id`,
      )
      .all(purchaseId) as Array<{
      inventoryId: number;
      quantityDelta: number;
      uuid: string;
    }>;

    expect(purchases).toHaveLength(1);
    expect(purchases[0].inventoryId).toBe(786);
    expect(purchases[0].quantityDelta).toBe(-62600);
    expect(purchases[0].uuid).toBe(
      deterministicVendorStockMovementUuid({
        invoiceUuid: 'purchase-2238-uuid',
        vendorAccountId: 10,
        headInventoryId: 786,
        quantityDelta: -62600,
        date: '2026-12-01',
        movementType: 'purchase',
        lineOrdinal: 0,
      }),
    );
    expect(
      db
        .prepare(
          `SELECT 1 FROM vendor_stock_movements WHERE uuid = 'stray-random-uuid'`,
        )
        .get(),
    ).toBeUndefined();

    db.close();
  });
});
