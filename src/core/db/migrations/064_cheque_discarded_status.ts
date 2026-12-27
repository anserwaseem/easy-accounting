import type { DatabaseDriver } from '../driver';
import { createCaptureTriggers } from './034_create_sync_tables';

/**
 * Migration 064 — allow cheque status `discarded`.
 *
 * SQLite cannot widen a CHECK in place, so `cheques` is rebuilt. Existing
 * rows keep their status. Capture triggers are recreated after the copy so
 * the rebuild itself does not flood the outbox; no row value changes, so
 * nothing is re-emitted.
 *
 * better-sqlite3 opens with foreign_keys ON, and bootstrap leaves them on
 * until every migration has run. `cheque_allocations` and `cheque_bounces`
 * reference `cheques(id) ON DELETE CASCADE`, so `DROP TABLE cheques` deletes
 * those children. Copy them first and put back any row the drop removed.
 * PRAGMA foreign_keys cannot be changed inside a transaction, so the copy
 * is the guard that works on every driver.
 */

const SYNC_OR_IMPORT_GUARD = `(SELECT value FROM sync_state WHERE key IN ('applying', 'importing')) IS NULL`;

function timestampTriggersSql(): string {
  return `
    CREATE TRIGGER IF NOT EXISTS "after_insert_cheques_add_timestamp"
    AFTER INSERT ON "cheques"
    WHEN ${SYNC_OR_IMPORT_GUARD}
    BEGIN
      UPDATE "cheques" SET
        createdAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id AND (createdAt IS NULL OR createdAt = CURRENT_TIMESTAMP);
      UPDATE "cheques" SET
        updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id AND (updatedAt IS NULL OR updatedAt = CURRENT_TIMESTAMP);
    END;

    CREATE TRIGGER IF NOT EXISTS "after_update_cheques_add_timestamp"
    AFTER UPDATE ON "cheques"
    WHEN ${SYNC_OR_IMPORT_GUARD}
      AND NOT (OLD.uuid IS NULL AND NEW.uuid IS NOT NULL)
    BEGIN
      UPDATE "cheques" SET
        updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id;
    END;
  `;
}

export const migration064 = {
  name: '064_cheque_discarded_status',
  async up(driver: DatabaseDriver): Promise<void> {
    const table = await driver.get<{ sql: string }>(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cheques'`,
    );
    if (!table?.sql) return;
    if (table.sql.includes("'discarded'")) return;

    // keep children across the parent drop; cascade runs while foreign keys are on
    await driver.exec(`
      CREATE TEMP TABLE "cheque_allocations_064" AS
        SELECT * FROM "cheque_allocations";
      CREATE TEMP TABLE "cheque_bounces_064" AS
        SELECT * FROM "cheque_bounces";
    `);

    // child capture triggers read cheques.uuid; renaming the parent while
    // those triggers exist fails with "no such table: cheques"
    for (const child of ['cheques', 'cheque_allocations', 'cheque_bounces']) {
      for (const op of ['insert', 'update', 'delete']) {
        await driver.exec(
          `DROP TRIGGER IF EXISTS "trg_sync_capture_${child}_${op}"`,
        );
      }
    }

    await driver.exec(`
      CREATE TABLE "cheques_064" (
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
          CHECK ("status" IN ('pending', 'cleared', 'bounced', 'discarded')),
        "clearedJournalId" INTEGER REFERENCES "journal"("id") ON DELETE SET NULL,
        "actualClearanceDate" TEXT,
        "notes" TEXT,
        "createdAt" DATETIME,
        "updatedAt" DATETIME,
        "uuid" TEXT
      );

      INSERT INTO "cheques_064" (
        id, chartId, tourId, chequeNumber, bankName, branchName, amount,
        receivedDate, expectedClearanceDate, status, clearedJournalId,
        actualClearanceDate, notes, createdAt, updatedAt, uuid
      )
      SELECT
        id, chartId, tourId, chequeNumber, bankName, branchName, amount,
        receivedDate, expectedClearanceDate, status, clearedJournalId,
        actualClearanceDate, notes, createdAt, updatedAt, uuid
      FROM "cheques";

      DROP TABLE "cheques";
      ALTER TABLE "cheques_064" RENAME TO "cheques";

      CREATE INDEX IF NOT EXISTS "idx_cheques_chartId" ON "cheques"("chartId", "receivedDate");
      CREATE INDEX IF NOT EXISTS "idx_cheques_tourId" ON "cheques"("tourId");
      CREATE INDEX IF NOT EXISTS "idx_cheques_status" ON "cheques"("status");
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_cheques_uuid" ON "cheques"("uuid");
    `);

    // put back children the cascade removed; rows that survived stay as they are
    await driver.exec(`
      INSERT OR IGNORE INTO "cheque_allocations"
      SELECT * FROM "cheque_allocations_064";
      INSERT OR IGNORE INTO "cheque_bounces"
      SELECT * FROM "cheque_bounces_064";
      DROP TABLE "cheque_allocations_064";
      DROP TABLE "cheque_bounces_064";
    `);

    await driver.exec(
      `DROP TRIGGER IF EXISTS "after_insert_cheques_add_timestamp"`,
    );
    await driver.exec(
      `DROP TRIGGER IF EXISTS "after_update_cheques_add_timestamp"`,
    );
    await driver.exec(timestampTriggersSql());

    for (const tableName of [
      'cheques',
      'cheque_allocations',
      'cheque_bounces',
    ]) {
      await createCaptureTriggers(driver, tableName);
    }
  },
};
