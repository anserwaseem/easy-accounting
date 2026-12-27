import type { DatabaseDriver } from '../driver';
import {
  allColumnInfo,
  createCaptureTriggers,
  foreignKeys,
  jsonObjectExpr,
} from './034_create_sync_tables';

/**
 * Migration 066 — record the day a cheque was discarded.
 *
 * `064` added the status and stored no date, so the register could not show
 * when the cheque left the open list. `discardedOn` is that day. Rows already
 * discarded are backfilled from `updatedAt`, which discard was the last write
 * to set.
 *
 * `cheques` is replicated. The capture triggers freeze their column list, so
 * they are dropped and rebuilt here, then only rows that now hold a discard
 * date are re-emitted.
 */
export const migration066 = {
  name: '066_cheque_discarded_on',
  async up(driver: DatabaseDriver): Promise<void> {
    const table = await driver.get<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cheques'`,
    );
    if (!table) return;

    const columns = await allColumnInfo(driver, 'cheques');
    if (!columns.some((column) => column.name === 'discardedOn')) {
      await driver.exec(`ALTER TABLE "cheques" ADD COLUMN "discardedOn" TEXT`);
    }

    await driver.exec(`
      UPDATE "cheques"
      SET "discardedOn" = date("updatedAt")
      WHERE "status" = 'discarded'
        AND "discardedOn" IS NULL
        AND "updatedAt" IS NOT NULL
    `);

    await driver.exec(
      `DROP TRIGGER IF EXISTS "trg_sync_capture_cheques_insert"`,
    );
    await driver.exec(
      `DROP TRIGGER IF EXISTS "trg_sync_capture_cheques_update"`,
    );
    await driver.exec(
      `DROP TRIGGER IF EXISTS "trg_sync_capture_cheques_delete"`,
    );
    await createCaptureTriggers(driver, 'cheques');

    const nextColumns = await allColumnInfo(driver, 'cheques');
    const fks = await foreignKeys(driver, 'cheques');
    const rowJson = jsonObjectExpr(nextColumns, fks, (col) => `t."${col}"`);
    await driver.exec(`
      INSERT INTO sync_outbox (idempotencyKey, tableName, rowUuid, op, rowJson, createdAt)
      SELECT t."uuid" || ':discarded-066', 'cheques', t."uuid", 'put', ${rowJson}, datetime('now')
      FROM "cheques" t
      WHERE t."discardedOn" IS NOT NULL
        AND t."uuid" IS NOT NULL
    `);
  },
};
