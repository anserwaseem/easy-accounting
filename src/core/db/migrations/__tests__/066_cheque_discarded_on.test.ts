import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { migration066 } from '../066_cheque_discarded_on';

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

describe('core migration 066 (cheque discardedOn)', () => {
  let db: InstanceType<typeof Database>;
  let driver: BetterSqliteDriver;

  beforeEach(async () => {
    db = new Database(':memory:');
    driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
  });

  afterEach(() => db.close());

  it('backfills a discarded cheque and captures discardedOn', async () => {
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
        `INSERT INTO cheques (chartId, chequeNumber, amount, receivedDate, status, updatedAt, uuid)
         VALUES (?, 'D1', 10, '2026-01-01', 'discarded', '2026-01-18 09:00:00', 'cheque-d1')`,
      )
      .run(chartId).lastInsertRowid;
    // timestamp trigger would rewrite updatedAt and hide the discard day
    db.exec(`DROP TRIGGER IF EXISTS "after_update_cheques_add_timestamp"`);
    db.prepare(
      `UPDATE cheques SET discardedOn = NULL, updatedAt = '2026-01-18 09:00:00' WHERE id = ?`,
    ).run(chequeId);

    await migration066.up(driver);

    expect(
      (
        db
          .prepare(`SELECT discardedOn FROM cheques WHERE id = ?`)
          .get(chequeId) as { discardedOn: string }
      ).discardedOn,
    ).toBe('2026-01-18');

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
    const captured = db
      .prepare(
        `SELECT rowJson FROM sync_outbox WHERE tableName = 'cheques' ORDER BY id DESC LIMIT 1`,
      )
      .get() as { rowJson: string };
    expect(JSON.parse(captured.rowJson).discardedOn).toBe('2026-01-18');
    const after = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM sync_outbox WHERE tableName = 'cheques'`,
        )
        .get() as { c: number }
    ).c;
    expect(after).toBeGreaterThan(before);
  });
});
