import type { DatabaseDriver } from '../driver';
import { createCaptureTriggers } from './034_create_sync_tables';

/**
 * Migration 058 — cheque register (record / bounce / clear).
 *
 * New tables:
 *  - cheques: one row per received cheque. Stays pending until cleared or
 *    marked bounced; customer ledgers are not touched until clearance posts.
 *  - cheque_allocations: soft account tags for what a clearance would credit.
 *  - cheque_bounces: one row per bank return (date + notes). History only —
 *    clearing later does not delete these rows.
 *
 * Commission custody / agent handback is deferred to a later migration.
 */
const CHEQUE_TABLES = [
  'cheques',
  'cheque_allocations',
  'cheque_bounces',
] as const;

const SYNC_OR_IMPORT_GUARD = `(SELECT value FROM sync_state WHERE key IN ('applying', 'importing')) IS NULL`;

function timestampTriggersSql(table: string): string {
  return `
    CREATE TRIGGER IF NOT EXISTS "after_insert_${table}_add_timestamp"
    AFTER INSERT ON "${table}"
    WHEN ${SYNC_OR_IMPORT_GUARD}
    BEGIN
      UPDATE "${table}" SET
        createdAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id AND (createdAt IS NULL OR createdAt = CURRENT_TIMESTAMP);
      UPDATE "${table}" SET
        updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id AND (updatedAt IS NULL OR updatedAt = CURRENT_TIMESTAMP);
    END;

    CREATE TRIGGER IF NOT EXISTS "after_update_${table}_add_timestamp"
    AFTER UPDATE ON "${table}"
    WHEN ${SYNC_OR_IMPORT_GUARD}
      AND NOT (OLD.uuid IS NULL AND NEW.uuid IS NOT NULL)
    BEGIN
      UPDATE "${table}" SET
        updatedAt = datetime(CURRENT_TIMESTAMP, 'localtime')
      WHERE id = NEW.id;
    END;
  `;
}

export const migration058 = {
  name: '058_cheques',
  async up(driver: DatabaseDriver): Promise<void> {
    await driver.exec(`
      CREATE TABLE IF NOT EXISTS "cheques" (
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
      );

      CREATE TABLE IF NOT EXISTS "cheque_allocations" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "chequeId" INTEGER NOT NULL REFERENCES "cheques"("id") ON DELETE CASCADE,
        "accountId" INTEGER NOT NULL REFERENCES "account"("id") ON DELETE RESTRICT,
        "amount" REAL NOT NULL DEFAULT 0,
        "createdAt" DATETIME,
        "updatedAt" DATETIME,
        "uuid" TEXT,
        UNIQUE ("chequeId", "accountId")
      );

      CREATE TABLE IF NOT EXISTS "cheque_bounces" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "chequeId" INTEGER NOT NULL REFERENCES "cheques"("id") ON DELETE CASCADE,
        "bouncedOn" TEXT NOT NULL,
        "notes" TEXT,
        "createdAt" DATETIME,
        "updatedAt" DATETIME,
        "uuid" TEXT
      );
    `);

    await driver.exec(
      `CREATE INDEX IF NOT EXISTS "idx_cheques_chartId" ON "cheques"("chartId", "receivedDate")`,
    );
    await driver.exec(
      `CREATE INDEX IF NOT EXISTS "idx_cheques_tourId" ON "cheques"("tourId")`,
    );
    await driver.exec(
      `CREATE INDEX IF NOT EXISTS "idx_cheques_status" ON "cheques"("status")`,
    );
    await driver.exec(
      `CREATE INDEX IF NOT EXISTS "idx_cheque_allocations_chequeId" ON "cheque_allocations"("chequeId")`,
    );
    await driver.exec(
      `CREATE INDEX IF NOT EXISTS "idx_cheque_bounces_chequeId" ON "cheque_bounces"("chequeId")`,
    );
    await driver.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_cheques_uuid" ON "cheques"("uuid")`,
    );
    await driver.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_cheque_allocations_uuid" ON "cheque_allocations"("uuid")`,
    );
    await driver.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_cheque_bounces_uuid" ON "cheque_bounces"("uuid")`,
    );

    for (const table of CHEQUE_TABLES) {
      await driver.exec(
        `DROP TRIGGER IF EXISTS "after_insert_${table}_add_timestamp"`,
      );
      await driver.exec(
        `DROP TRIGGER IF EXISTS "after_update_${table}_add_timestamp"`,
      );
      await driver.exec(timestampTriggersSql(table));

      for (const op of ['insert', 'update', 'delete']) {
        await driver.exec(
          `DROP TRIGGER IF EXISTS "trg_sync_capture_${table}_${op}"`,
        );
      }
      await createCaptureTriggers(driver, table);
    }
  },
};
