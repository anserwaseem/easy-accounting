import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { migration067 } from '../067_invoice_payment_promise';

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

describe('core migration 067 (invoice payment promise)', () => {
  let db: InstanceType<typeof Database>;
  let driver: BetterSqliteDriver;

  beforeEach(async () => {
    db = new Database(':memory:');
    driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
  });

  afterEach(() => db.close());

  it('adds the promise columns and captures them on invoice writes', async () => {
    const columns = db.prepare(`PRAGMA table_info(invoices)`).all() as Array<{
      name: string;
    }>;
    expect(columns.map((column) => column.name)).toEqual(
      expect.arrayContaining(['paymentPromiseCount', 'paymentPromiseUnit']),
    );

    db.prepare(
      `INSERT INTO users (username, password_hash, status) VALUES ('u','x',1)`,
    ).run();
    const chartId = db
      .prepare(
        `INSERT INTO chart (name, type, userId) VALUES ('Customers', 'Asset', 1)`,
      )
      .run().lastInsertRowid;
    const accountId = db
      .prepare(
        `INSERT INTO account (chartId, name, date) VALUES (?, 'Shop', '2026-01-01')`,
      )
      .run(chartId).lastInsertRowid;

    // drop the columns' trigger image, then rebuild as an upgrade would
    db.exec(`DROP TRIGGER IF EXISTS "trg_sync_capture_invoices_insert"`);
    db.exec(`DROP TRIGGER IF EXISTS "trg_sync_capture_invoices_update"`);
    db.exec(`DROP TRIGGER IF EXISTS "trg_sync_capture_invoices_delete"`);
    await migration067.up(driver);

    db.prepare(
      `INSERT INTO invoices (invoiceNumber, accountId, invoiceType, date, totalAmount, paymentPromiseCount, paymentPromiseUnit, uuid)
       VALUES (1, ?, 'Sale', '2026-01-01', 100, 3, 'month', 'inv-promise-1')`,
    ).run(accountId);

    const captured = db
      .prepare(
        `SELECT rowJson FROM sync_outbox WHERE tableName = 'invoices' ORDER BY id DESC LIMIT 1`,
      )
      .get() as { rowJson: string };
    const image = JSON.parse(captured.rowJson) as {
      paymentPromiseCount: number;
      paymentPromiseUnit: string;
    };
    expect(image.paymentPromiseCount).toBe(3);
    expect(image.paymentPromiseUnit).toBe('month');
  });
});
