import type { DatabaseDriver } from '../driver';
import { allColumnInfo, createCaptureTriggers } from './034_create_sync_tables';

/**
 * sale invoices can record what the customer or agent said they would pay in,
 * as a count plus a unit (3 months, 2 weeks). both columns stay null when
 * nobody promised a date. quotations, purchases, and sale returns do not use
 * them.
 *
 * `invoices` is replicated. capture triggers freeze their column list, so they
 * are dropped and rebuilt here. no existing row holds a promise yet, so there
 * is nothing to re-emit.
 */
export const migration067 = {
  name: '067_invoice_payment_promise',
  async up(driver: DatabaseDriver): Promise<void> {
    const table = await driver.get<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'invoices'`,
    );
    if (!table) return;

    const columns = await allColumnInfo(driver, 'invoices');
    if (!columns.some((column) => column.name === 'paymentPromiseCount')) {
      await driver.exec(
        `ALTER TABLE "invoices" ADD COLUMN "paymentPromiseCount" INTEGER`,
      );
    }
    if (!columns.some((column) => column.name === 'paymentPromiseUnit')) {
      await driver.exec(
        `ALTER TABLE "invoices" ADD COLUMN "paymentPromiseUnit" TEXT`,
      );
    }

    await driver.exec(
      `DROP TRIGGER IF EXISTS "trg_sync_capture_invoices_insert"`,
    );
    await driver.exec(
      `DROP TRIGGER IF EXISTS "trg_sync_capture_invoices_update"`,
    );
    await driver.exec(
      `DROP TRIGGER IF EXISTS "trg_sync_capture_invoices_delete"`,
    );
    await createCaptureTriggers(driver, 'invoices');
  },
};
