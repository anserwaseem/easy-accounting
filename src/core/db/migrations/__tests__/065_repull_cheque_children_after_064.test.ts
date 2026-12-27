import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { migration065 } from '../065_repull_cheque_children_after_064';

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

describe('core migration 065 (repull cheque children)', () => {
  let db: InstanceType<typeof Database>;
  let driver: BetterSqliteDriver;

  beforeEach(async () => {
    db = new Database(':memory:');
    driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);
  });

  afterEach(() => db.close());

  it('queues a cheque child re-pull without moving the main cursor', async () => {
    db.prepare(
      `INSERT INTO sync_state (key, value) VALUES ('cursor', '42')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run();

    await migration065.up(driver);

    const tables = db
      .prepare(`SELECT value FROM sync_state WHERE key = 'repull_tables'`)
      .get() as { value: string };
    expect(JSON.parse(tables.value)).toEqual([
      'cheque_allocations',
      'cheque_bounces',
    ]);
    const cursor = db
      .prepare(`SELECT value FROM sync_state WHERE key = 'cursor'`)
      .get() as { value: string };
    expect(cursor.value).toBe('42');
  });
});
