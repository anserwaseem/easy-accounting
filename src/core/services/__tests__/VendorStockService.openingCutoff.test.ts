import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../db/bootstrap';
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

describe('VendorStockService opening cutoff', () => {
  const setup = async () => {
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
      `INSERT INTO inventory (id, name, price, quantity)
       VALUES (100, 'Head', 10, 0), (101, 'Child', 10, 0)`,
    ).run();
    db.prepare(`UPDATE inventory SET parentId = 100 WHERE id = 101`).run();

    const service = new VendorStockService({ db: driver });
    const opened = await service.setOpeningStock(
      10,
      [{ name: 'Head', quantity: 500 }],
      '2026-07-31',
    );
    expect(opened.success).toBe(true);

    return { db, driver, service };
  };

  it('skips buybacks on or before the vendor opening date', async () => {
    const { db, driver, service } = await setup();

    const earlyId = Number(
      db
        .prepare(
          `INSERT INTO invoices (date, accountId, invoiceType, totalAmount, invoiceNumber)
           VALUES ('2026-01-30', 10, 'Purchase', 1, 1)`,
        )
        .run().lastInsertRowid,
    );
    const lateId = Number(
      db
        .prepare(
          `INSERT INTO invoices (date, accountId, invoiceType, totalAmount, invoiceNumber)
           VALUES ('2026-09-02', 10, 'Purchase', 1, 2)`,
        )
        .run().lastInsertRowid,
    );

    await driver.transaction(async () => {
      await service.applyPurchaseEffect({
        invoiceId: earlyId,
        date: '2026-01-30',
        direction: 'purchase',
        lines: [{ accountId: 10, inventoryId: 101, quantity: 40 }],
      });
      await service.applyPurchaseEffect({
        invoiceId: lateId,
        date: '2026-09-02',
        direction: 'purchase',
        lines: [{ accountId: 10, inventoryId: 101, quantity: 25 }],
      });
    });

    const rows = db
      .prepare(
        `SELECT invoiceId, quantityDelta, inventoryId
         FROM vendor_stock_movements
         WHERE movementType = 'purchase'
         ORDER BY invoiceId`,
      )
      .all() as Array<{
      invoiceId: number;
      quantityDelta: number;
      inventoryId: number;
    }>;

    expect(rows).toEqual([
      { invoiceId: lateId, quantityDelta: -25, inventoryId: 100 },
    ]);

    const activity = await service.getActivity({
      vendorAccountId: 10,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    const head = activity.items.find((i) => i.inventoryId === 100);
    expect(head?.purchased).toBe(25);
    expect(head?.movements.some((m) => m.invoiceId === lateId)).toBe(true);
    expect(head?.movements.some((m) => m.invoiceId === earlyId)).toBe(false);

    db.close();
  });
});
