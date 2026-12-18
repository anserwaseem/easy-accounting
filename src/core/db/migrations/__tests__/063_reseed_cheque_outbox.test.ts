import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { CORE_MIGRATIONS } from '../index';
import { migration063 } from '../063_reseed_cheque_outbox';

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

describe('core migration 063 (reseed cheque outbox)', () => {
  let db: InstanceType<typeof Database>;
  let driver: BetterSqliteDriver;

  beforeEach(async () => {
    db = new Database(':memory:');
    driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
  });

  afterEach(() => db.close());

  it('is registered in CORE_MIGRATIONS', () => {
    expect(
      CORE_MIGRATIONS.some((m) => m.name === '063_reseed_cheque_outbox'),
    ).toBe(true);
  });

  it('re-queues local cheque rows after outbox was drained', async () => {
    db.prepare(
      `INSERT INTO users (username, password_hash, status) VALUES ('u', 'x', 1)`,
    ).run();
    const chartId = Number(
      db
        .prepare(
          `INSERT INTO chart (name, type, userId) VALUES ('Agent', 'Asset', 1)`,
        )
        .run().lastInsertRowid,
    );
    const accountId = Number(
      db
        .prepare(
          `INSERT INTO account (chartId, name, code) VALUES (?, 'Shop', 'S1')`,
        )
        .run(chartId).lastInsertRowid,
    );
    const chequeId = Number(
      db
        .prepare(
          `INSERT INTO cheques (chartId, chequeNumber, amount, receivedDate)
           VALUES (?, 'C-RESEED', 50, '2026-01-01')`,
        )
        .run(chartId).lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO cheque_allocations (chequeId, accountId, amount) VALUES (?, ?, 50)`,
    ).run(chequeId, accountId);

    // simulate server rejection drain — outbox empty, rows still local
    db.prepare(`DELETE FROM sync_outbox`).run();
    expect(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM sync_outbox WHERE tableName LIKE 'cheque%'`,
          )
          .get() as { c: number }
      ).c,
    ).toBe(0);

    await migration063.up(driver);

    const byTable = db
      .prepare(
        `SELECT tableName, COUNT(*) AS c FROM sync_outbox
         WHERE tableName LIKE 'cheque%' GROUP BY tableName ORDER BY tableName`,
      )
      .all() as Array<{ tableName: string; c: number }>;
    expect(byTable).toEqual([
      { tableName: 'cheque_allocations', c: 1 },
      { tableName: 'cheques', c: 1 },
    ]);

    // idempotent — same reseed keys
    await migration063.up(driver);
    expect(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM sync_outbox WHERE tableName LIKE 'cheque%'`,
          )
          .get() as { c: number }
      ).c,
    ).toBe(2);
  });
});
