import Database from 'better-sqlite3';
import { BetterSqliteDriver } from '../../../../main/adapters/BetterSqliteDriver';
import { bootstrapDatabase } from '../../bootstrap';
import { migration057 } from '../057_commission_json_fk_uuids';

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

describe('migration 057 — commission JSON FK uuids', () => {
  it('stamps itemTypeUuid on local-matching rates and re-emits to outbox', async () => {
    const db = new Database(':memory:');
    const driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);

    const type = db
      .prepare(`INSERT INTO item_types (name, isActive) VALUES ('F', 1)`)
      .run();
    const itemTypeId = Number(type.lastInsertRowid);
    const itemTypeUuid = (
      db
        .prepare(`SELECT uuid FROM item_types WHERE id = ?`)
        .get(itemTypeId) as { uuid: string }
    ).uuid;

    const chart = db
      .prepare(
        `INSERT INTO chart (name, type, parentId) VALUES ('Agent', 'Asset', 2)`,
      )
      .run();
    const chartId = Number(chart.lastInsertRowid);

    db.prepare(
      `INSERT INTO agent_commissions (chartId, ratesJson, overridesJson)
       VALUES (?, ?, '[]')`,
    ).run(
      chartId,
      JSON.stringify([{ itemTypeId, percent: 5, netRatePercent: 5 }]),
    );

    // clear outbox noise from the inserts above
    db.exec(`DELETE FROM sync_outbox`);

    // re-run only 057 against an already-bootstrapped DB (name already recorded)
    db.prepare(`DELETE FROM migrations WHERE name = ?`).run(migration057.name);
    await migration057.up(driver);
    db.prepare(`INSERT INTO migrations (name) VALUES (?)`).run(
      migration057.name,
    );

    const row = db
      .prepare(`SELECT ratesJson FROM agent_commissions WHERE chartId = ?`)
      .get(chartId) as { ratesJson: string };
    const rates = JSON.parse(row.ratesJson) as Array<{
      itemTypeId: number;
      itemTypeUuid?: string;
      percent: number;
    }>;
    expect(rates).toEqual([
      {
        itemTypeId,
        itemTypeUuid,
        percent: 5,
        netRatePercent: 5,
      },
    ]);

    const outbox = db
      .prepare(
        `SELECT tableName, op, rowJson FROM sync_outbox
         WHERE tableName = 'agent_commissions'`,
      )
      .all() as Array<{ tableName: string; op: string; rowJson: string }>;
    expect(outbox).toHaveLength(1);
    expect(outbox[0].op).toBe('put');
    const image = JSON.parse(outbox[0].rowJson) as { ratesJson: string };
    expect(JSON.parse(image.ratesJson)[0].itemTypeUuid).toBe(itemTypeUuid);

    db.close();
  });

  it('does not push orphan writer ids that lack uuids', async () => {
    const db = new Database(':memory:');
    const driver = new BetterSqliteDriver(db);
    await bootstrapDatabase(driver);

    const chart = db
      .prepare(
        `INSERT INTO chart (name, type, parentId) VALUES ('Agent', 'Asset', 2)`,
      )
      .run();
    const chartId = Number(chart.lastInsertRowid);

    db.prepare(
      `INSERT INTO agent_commissions (chartId, ratesJson, overridesJson)
       VALUES (?, ?, '[]')`,
    ).run(
      chartId,
      JSON.stringify([{ itemTypeId: 999, percent: 4, netRatePercent: 4 }]),
    );
    db.exec(`DELETE FROM sync_outbox`);

    db.prepare(`DELETE FROM migrations WHERE name = ?`).run(migration057.name);
    await migration057.up(driver);

    const outboxCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM sync_outbox WHERE tableName = 'agent_commissions'`,
        )
        .get() as { c: number }
    ).c;
    expect(outboxCount).toBe(0);

    const ratesJson = (
      db
        .prepare(`SELECT ratesJson FROM agent_commissions WHERE chartId = ?`)
        .get(chartId) as { ratesJson: string }
    ).ratesJson;
    expect(JSON.parse(ratesJson)[0].itemTypeUuid).toBeUndefined();

    db.close();
  });
});
