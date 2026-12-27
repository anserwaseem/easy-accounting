import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { migration064 } from '../064_cheque_discarded_status';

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

describe('core migration 064 (cheque discarded status)', () => {
  let db: InstanceType<typeof Database>;
  let driver: BetterSqliteDriver;

  beforeEach(async () => {
    db = new Database(':memory:');
    driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
  });

  afterEach(() => db.close());

  it('accepts discarded and still captures cheque updates', async () => {
    db.prepare(
      `INSERT INTO users (username, password_hash, status) VALUES ('u','x',1)`,
    ).run();
    const chartId = db
      .prepare(
        `INSERT INTO chart (name, type, userId) VALUES ('Agent', 'Asset', 1)`,
      )
      .run().lastInsertRowid;
    const chequeId = db
      .prepare(
        `INSERT INTO cheques (chartId, chequeNumber, amount, receivedDate, status)
         VALUES (?, 'D1', 10, '2026-01-01', 'discarded')`,
      )
      .run(chartId).lastInsertRowid;
    expect(
      (
        db.prepare(`SELECT status FROM cheques WHERE id = ?`).get(chequeId) as {
          status: string;
        }
      ).status,
    ).toBe('discarded');
    expect(() =>
      db
        .prepare(
          `INSERT INTO cheques (chartId, chequeNumber, amount, receivedDate, status)
           VALUES (?, 'BAD', 10, '2026-01-01', 'void')`,
        )
        .run(chartId),
    ).toThrow();

    const before = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM sync_outbox WHERE tableName = 'cheques'`,
        )
        .get() as { c: number }
    ).c;
    db.prepare(`UPDATE cheques SET notes = 'returned' WHERE id = ?`).run(
      chequeId,
    );
    const after = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM sync_outbox WHERE tableName = 'cheques'`,
        )
        .get() as { c: number }
    ).c;
    expect(after).toBeGreaterThan(before);
  });

  it('is idempotent', async () => {
    await expect(migration064.up(driver)).resolves.toBeUndefined();
  });

  it('keeps allocations and bounces when foreign keys cascade the rebuild', async () => {
    db.pragma('foreign_keys = OFF');
    db.exec(`DROP TABLE cheques`);
    db.exec(`
      CREATE TABLE "cheques" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "chartId" INTEGER NOT NULL REFERENCES "chart"("id") ON DELETE CASCADE,
        "tourId" INTEGER REFERENCES "agent_tours"("id") ON DELETE SET NULL,
        "chequeNumber" TEXT NOT NULL,
        "bankName" TEXT,
        "branchName" TEXT,
        "amount" REAL NOT NULL DEFAULT 0,
        "receivedDate" TEXT NOT NULL,
        "expectedClearanceDate" TEXT,
        "status" TEXT NOT NULL DEFAULT 'pending'
          CHECK ("status" IN ('pending', 'cleared', 'bounced')),
        "clearedJournalId" INTEGER REFERENCES "journal"("id") ON DELETE SET NULL,
        "actualClearanceDate" TEXT,
        "notes" TEXT,
        "createdAt" DATETIME,
        "updatedAt" DATETIME,
        "uuid" TEXT
      )
    `);
    db.prepare(
      `INSERT INTO users (username, password_hash, status) VALUES ('u','x',1)`,
    ).run();
    const chartId = db
      .prepare(
        `INSERT INTO chart (name, type, userId) VALUES ('Agent', 'Asset', 1)`,
      )
      .run().lastInsertRowid;
    const accountId = db
      .prepare(
        `INSERT INTO account (chartId, name, code) VALUES (?, 'Shop', 'S')`,
      )
      .run(chartId).lastInsertRowid;
    const chequeId = db
      .prepare(
        `INSERT INTO cheques (chartId, chequeNumber, amount, receivedDate, status)
         VALUES (?, 'KEEP-1', 10, '2026-01-01', 'pending')`,
      )
      .run(chartId).lastInsertRowid;
    db.prepare(
      `INSERT INTO cheque_allocations (chequeId, accountId, amount, uuid)
       VALUES (?, ?, 10, 'alloc-keep')`,
    ).run(chequeId, accountId);
    db.prepare(
      `INSERT INTO cheque_bounces (chequeId, bouncedOn, notes, uuid)
       VALUES (?, '2026-01-04', 'nsf', 'bounce-keep')`,
    ).run(chequeId);

    db.pragma('foreign_keys = ON');
    await migration064.up(driver);

    expect(db.prepare(`SELECT uuid FROM cheque_allocations`).all()).toEqual([
      { uuid: 'alloc-keep' },
    ]);
    expect(db.prepare(`SELECT uuid FROM cheque_bounces`).all()).toEqual([
      { uuid: 'bounce-keep' },
    ]);
    expect(
      (
        db.prepare(`SELECT status FROM cheques WHERE id = ?`).get(chequeId) as {
          status: string;
        }
      ).status,
    ).toBe('pending');
  });
});
