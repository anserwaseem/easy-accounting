import type { DatabaseDriver } from '../driver';
import { migration029 } from './029_add_uuid_to_business_tables';
import { migration030 } from './030_migrate_opening_balance_ledger_to_journal';
import { migration031 } from './031_index_journal_entry_and_ledger_lookup';
import { migration032 } from './032_create_ledger_and_inventory_quantity_views';
import { migration033 } from './033_create_settings_table';
import { migration034 } from './034_create_sync_tables';
import { migration035 } from './035_create_sync_apply_conflicts';
import { migration036 } from './036_replicate_blob_columns';
import { migration037 } from './037_redate_import_baselines';
import { migration038 } from './038_sync_settings';
import { migration039 } from './039_suppress_timestamp_triggers_during_apply';
import { migration040 } from './040_insert_timestamps_fill_only';
import { migration041 } from './041_seed_existing_business_data_outbox';
import { migration042 } from './042_backfill_inventory_baseline';
import { migration043 } from './043_fix_insert_timestamp_triggers';
import { migration044 } from './044_heal_causality_sync_cursor';
import { migration045 } from './045_invoice_net_rate_and_shipping';
import { migration046 } from './046_recapture_invoice_net_and_shipping';
import { migration047 } from './047_agent_commissions';
import { migration048 } from './048_heal_duplicate_invoice_lines';
import { migration049 } from './049_account_city';
import { migration050 } from './050_agent_tours';
import { migration051 } from './051_journal_reversal_link';
import { migration052 } from './052_sale_return_documents';
import { migration053 } from './053_heal_journal_timestamps';
import { migration054 } from './054_optimize_journal_entry_pairs';
import { migration055 } from './055_performance_indexes';
import { migration056 } from './056_additional_performance_indexes';
import { migration057 } from './057_commission_json_fk_uuids';
import { migration058 } from './058_cheques';
import { migration059 } from './059_tour_collection_commission';
import { migration060 } from './060_vendor_stock_typed_refs';
import { migration061 } from './061_rebuild_vendor_stock_purchases_after_family';
import { migration062 } from './062_dedupe_vendor_stock_purchases';
import { migration063 } from './063_reseed_cheque_outbox';
import { migration064 } from './064_cheque_discarded_status';
import { migration065 } from './065_repull_cheque_children_after_064';
import { migration066 } from './066_cheque_discarded_on';

/**
 * Schema after origin/main's frozen `001.js`–`028.js`.
 *
 * Linear clock, one bookkeeping table (`migrations.name`):
 *
 * 1. Electron on main: `MigrationRunner` applies `001.js`–`028.js`, then
 *    `bootstrapDatabase` applies this array.
 * 2. Web / empty DB: snapshot of `001`–`028`, then this array.
 *
 * Do not add `src/main/migrations/*.js`. Append here, next unused `name`
 * (`067_…`), list it in `CORE_MIGRATION_NAMES`. Both platforms pick it up
 * via `bootstrapDatabase`.
 *
 * A new column on a replicated table is not synced until that same
 * migration drops and rebuilds `trg_sync_capture_<table>_*` via
 * `createCaptureTriggers`, then re-emits the rows that hold the value.
 * See `046_recapture_invoice_net_and_shipping.ts`.
 *
 * Desktop `024.js`–`028.js` and CORE `029_…`–`040_…` do not share prefixes.
 * Compare the full `name` string anyway — that is the identity.
 */
export interface CoreMigration {
  name: string;
  up(driver: DatabaseDriver): Promise<void>;
}

export const CORE_MIGRATIONS: CoreMigration[] = [
  migration029,
  migration030,
  migration031,
  migration032,
  migration033,
  migration034,
  migration035,
  migration036,
  migration037,
  migration038,
  migration039,
  migration040,
  migration041,
  migration042,
  migration043,
  migration044,
  migration045,
  migration046,
  migration047,
  migration048,
  migration049,
  migration050,
  migration051,
  migration052,
  migration053,
  migration054,
  migration055,
  migration056,
  migration057,
  migration058,
  migration059,
  migration060,
  migration061,
  migration062,
  migration063,
  migration064,
  migration065,
  migration066,
];
