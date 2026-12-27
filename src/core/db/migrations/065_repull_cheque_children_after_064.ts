import type { DatabaseDriver } from '../driver';
import { scheduleTableRepull } from '../../sync/tableRepull';

/**
 * Migration 065 — recover cheque allocations and bounces deleted by 064.
 *
 * The first 064 rebuild dropped `cheques` while foreign keys were on.
 * Child rows cascade-deleted, and the capture triggers were already gone,
 * so those deletes never reached the outbox. The server still has the
 * child rows. Re-pull only those two tables; the main sync cursor stays.
 *
 * A database that never synced has nothing to pull. A database that ran
 * the corrected 064 still has its children; replaying the same puts is
 * harmless.
 */
export const migration065 = {
  name: '065_repull_cheque_children_after_064',
  async up(driver: DatabaseDriver): Promise<void> {
    await scheduleTableRepull(driver, ['cheque_allocations', 'cheque_bounces']);
  },
};
