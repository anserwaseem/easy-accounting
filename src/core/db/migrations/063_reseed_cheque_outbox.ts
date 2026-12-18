import type { DatabaseDriver } from '../driver';
import { seedOutboxFromLocalData } from '../../sync/seedOutbox';

/**
 * Migration 063 — re-queue cheque register rows into sync_outbox.
 *
 * Cheques shipped in 058 with client capture triggers and a matching
 * allowlist in supabase/setup.sql. Projects that had not yet re-applied
 * setup.sql rejected every cheque push as "malformed outbox entry"; those
 * rows moved to sync_rejected and are never retried.
 *
 * After the server allowlist is fixed, this migration re-seeds only the
 * three cheque tables from local data (parents before children via
 * BUSINESS_TABLES order). Devices with no local cheques seed nothing.
 * Peers then receive the rows on the next ordinary pull — no cursor reset.
 */
const CHEQUE_TABLES = [
  'cheques',
  'cheque_allocations',
  'cheque_bounces',
] as const;

export const migration063 = {
  name: '063_reseed_cheque_outbox',
  async up(driver: DatabaseDriver): Promise<void> {
    await seedOutboxFromLocalData(driver, { tables: CHEQUE_TABLES });
  },
};
