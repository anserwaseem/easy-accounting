import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../db/bootstrap';
import { InventoryService } from '../InventoryService';
import { VendorStockService } from '../VendorStockService';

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

describe('InventoryService family change rebuilds vendor buybacks', () => {
  it('moves purchase WIP from the old head to the new head when re-parenting', async () => {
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
         (100, '103', 10, 0, NULL, 'inv-103'),
         (101, '103-ART', 10, 0, NULL, 'inv-103-art'),
         (102, '103-AZG', 10, 0, 100, 'inv-103-azg')`,
    ).run();

    const vendorStock = new VendorStockService({ db: driver });
    const inventory = new InventoryService({
      db: driver,
      session: { getUsername: () => 'u' },
      vendorStockService: vendorStock,
    });

    await vendorStock.setOpeningStock(
      10,
      [{ name: '103-ART', quantity: 100 }],
      '2026-07-31',
    );

    const purchaseId = Number(
      db
        .prepare(
          `INSERT INTO invoices (
             date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
           ) VALUES ('2026-09-02', 10, 'Purchase', 1, 1, 'purchase-uuid')`,
        )
        .run().lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO invoice_items (invoiceId, inventoryId, quantity, price, discount, accountId)
       VALUES (?, 102, 50, 10, 0, 10)`,
    ).run(purchaseId);

    await driver.transaction(async () => {
      await vendorStock.applyPurchaseEffect({
        invoiceId: purchaseId,
        date: '2026-09-02',
        direction: 'purchase',
        lines: [{ accountId: 10, inventoryId: 102, quantity: 50 }],
      });
    });

    // stuck on old head while variant still parented under bare 103
    expect(
      (
        db
          .prepare(
            `SELECT quantity FROM vendor_stock WHERE vendorAccountId = 10 AND inventoryId = 100`,
          )
          .get() as { quantity: number }
      ).quantity,
    ).toBe(-50);

    const linked = await inventory.setInventoryParentId(102, 101);
    expect(linked.success).toBe(true);
    expect(linked.vendorStockUpdated).toBe(true);

    const bare = db
      .prepare(
        `SELECT quantity FROM vendor_stock WHERE vendorAccountId = 10 AND inventoryId = 100`,
      )
      .get() as { quantity: number } | undefined;
    expect(bare == null || bare.quantity === 0).toBe(true);

    expect(
      (
        db
          .prepare(
            `SELECT quantity FROM vendor_stock WHERE vendorAccountId = 10 AND inventoryId = 101`,
          )
          .get() as { quantity: number }
      ).quantity,
    ).toBe(50); // opening 100 − buyback 50

    const keyed = db
      .prepare(
        `SELECT inventoryId, quantityDelta FROM vendor_stock_movements
         WHERE movementType = 'purchase' AND invoiceId = ?`,
      )
      .get(purchaseId) as { inventoryId: number; quantityDelta: number };
    expect(keyed.inventoryId).toBe(101);
    expect(keyed.quantityDelta).toBe(-50);

    db.close();
  });
});
