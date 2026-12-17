import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { CORE_MIGRATIONS } from '../index';
import { migration060 } from '../060_vendor_stock_typed_refs';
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

const seedVendorWorld = (db: Database.Database) => {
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
       (100, '226', 10, 0, NULL, 'inv-226-head'),
       (101, '226-A', 10, 0, NULL, 'inv-226-a'),
       (102, '226-AJ', 10, 0, 101, 'inv-226-aj')`,
  ).run();
};

describe('migration 060 — vendor stock typed refs', () => {
  it('is registered in CORE_MIGRATIONS', () => {
    expect(
      CORE_MIGRATIONS.some((m) => m.name === '060_vendor_stock_typed_refs'),
    ).toBe(true);
  });

  it('reshapes columns, drops sale-linked buybacks, rebuilds from purchases post-opening', async () => {
    const db = new Database(':memory:');
    const driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
    seedVendorWorld(db);

    const saleId = Number(
      db
        .prepare(
          `INSERT INTO invoices (
             date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
           ) VALUES ('2008-01-31', 10, 'Sale', 1, 46, 'sale-46-uuid')`,
        )
        .run().lastInsertRowid,
    );

    const purchaseId = Number(
      db
        .prepare(
          `INSERT INTO invoices (
             date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
           ) VALUES ('2026-09-02', 10, 'Purchase', 100, 2216, 'purchase-2216-uuid')`,
        )
        .run().lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO invoice_items (invoiceId, inventoryId, quantity, price, discount, accountId)
       VALUES (?, 102, 504, 10, 0, 10)`,
    ).run(purchaseId);

    const earlyPurchaseId = Number(
      db
        .prepare(
          `INSERT INTO invoices (
             date, accountId, invoiceType, totalAmount, invoiceNumber, uuid
           ) VALUES ('2026-01-30', 10, 'Purchase', 50, 2162, 'purchase-2162-uuid')`,
        )
        .run().lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO invoice_items (invoiceId, inventoryId, quantity, price, discount, accountId)
       VALUES (?, 101, 270, 10, 0, 10)`,
    ).run(earlyPurchaseId);

    // bootstrap already applied 060 — carve a pre-060 shaped table with junk refs
    db.exec(`
      DROP TABLE vendor_stock_movements;
      CREATE TABLE vendor_stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendorAccountId INTEGER NOT NULL,
        inventoryId INTEGER NOT NULL,
        quantityDelta INTEGER NOT NULL,
        movementType TEXT NOT NULL,
        referenceType TEXT,
        referenceId INTEGER,
        date DATETIME NOT NULL,
        notes TEXT,
        createdAt DATETIME,
        updatedAt DATETIME,
        uuid TEXT,
        FOREIGN KEY (vendorAccountId) REFERENCES account(id),
        FOREIGN KEY (inventoryId) REFERENCES inventory(id)
      );
    `);
    db.prepare(
      `INSERT INTO vendor_stock_movements (
         vendorAccountId, inventoryId, quantityDelta, movementType,
         referenceType, referenceId, date, uuid
       ) VALUES
         (10, 100, 1000, 'opening', NULL, NULL, '2026-07-31', 'open-1'),
         (10, 100, -504, 'purchase', 'invoice', ?, '2026-09-02', 'bogus-sale-ref'),
         (10, 100, -99, 'purchase', 'invoice', 999999, '2026-09-02', 'orphan-ref')`,
    ).run(saleId);

    await migration060.up(driver);

    const cols = (
      db.prepare(`PRAGMA table_info(vendor_stock_movements)`).all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(cols).toContain('invoiceId');
    expect(cols).toContain('vendorIssueId');
    expect(cols).not.toContain('referenceId');

    const purchases = db
      .prepare(
        `SELECT invoiceId, inventoryId, quantityDelta, uuid
         FROM vendor_stock_movements
         WHERE movementType = 'purchase'
         ORDER BY inventoryId, quantityDelta`,
      )
      .all() as Array<{
      invoiceId: number;
      inventoryId: number;
      quantityDelta: number;
      uuid: string;
    }>;

    // early purchase skipped (on/before opening); sale/orphan refs gone
    expect(purchases).toHaveLength(1);
    expect(purchases[0].invoiceId).toBe(purchaseId);
    expect(purchases[0].inventoryId).toBe(101); // 226-AJ → family head 226-A
    expect(purchases[0].quantityDelta).toBe(-504);
    expect(purchases[0].uuid).toBe(
      deterministicVendorStockMovementUuid({
        invoiceUuid: 'purchase-2216-uuid',
        vendorAccountId: 10,
        headInventoryId: 101,
        quantityDelta: -504,
        date: '2026-09-02',
        movementType: 'purchase',
        lineOrdinal: 0,
      }),
    );

    const stock = db
      .prepare(
        `SELECT inventoryId, quantity FROM vendor_stock ORDER BY inventoryId`,
      )
      .all() as Array<{ inventoryId: number; quantity: number }>;
    expect(stock).toEqual([
      { inventoryId: 100, quantity: 1000 },
      { inventoryId: 101, quantity: -504 },
    ]);

    const fks = db
      .prepare(`PRAGMA foreign_key_list(vendor_stock_movements)`)
      .all() as Array<{ from: string; table: string }>;
    expect(
      fks.some((fk) => fk.from === 'invoiceId' && fk.table === 'invoices'),
    ).toBe(true);
    expect(
      fks.some(
        (fk) => fk.from === 'vendorIssueId' && fk.table === 'vendor_issues',
      ),
    ).toBe(true);

    db.close();
  });

  it('is idempotent on an already-typed schema', async () => {
    const db = new Database(':memory:');
    const driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
    await expect(migration060.up(driver)).resolves.not.toThrow();
    db.close();
  });
});
