/**
 * Every `migrations.name` this build will ever record.
 *
 * Import rejects a file that contains any name not in this set — that file
 * came from a newer app. Identity is the full `name` string.
 *
 * `DESKTOP_MIGRATION_NAMES` = frozen `001.js`–`028.js`.
 * `CORE_MIGRATION_NAMES` = `029_…`–`067_…` (next unused `068_…`).
 * Keep both lists in lockstep with those sources —
 * `knownMigrations.test.ts` fails if they drift.
 *
 * Do not import CORE_MIGRATIONS from here — `034_create_sync_tables`
 * already imports this module via import.ts, and that cycle left
 * CORE_MIGRATIONS half-initialized at bootstrap.
 */
export const DESKTOP_MIGRATION_NAMES: readonly string[] = [
  '001_update_chart_type_constraint',
  '002_add_inventory_and_invoice_modules',
  '003_add_invoice_items_triggers',
  '004_add_discount_in_invoice_items_table',
  '005_add_extra_discount_in_invoice_table',
  '006_add_parentId_in_chart_table',
  '007_add_address_phone1_phone2_goodsName_in_account_table',
  '008_update_account_code_type',
  '009_add_biltyNumber_cartons_in_invoices_table',
  '010_add_account_id_to_invoice_items_table',
  '011_add_unique_constraint_to_account_name_and_code_in_chart',
  '012_add_isActive_to_account_table',
  '013_add_billNumber_and_discountPercentage_to_journal_table',
  '014_opening_stock_and_stock_adjustments',
  '015_add_item_types_and_discount_profiles',
  '016_add_journal_invoiceId_and_invoice_extraDiscountAccountId',
  '017_add_invoice_return_fields',
  '018_add_invoices_isQuotation',
  '019_add_inventory_listPosition',
  '020_add_attributes_families_and_price_lists',
  '021_add_attribute_isPublic',
  '022_add_inventory_excludeFromCatalog',
  '023_add_inventory_title',
  '024_normalize_invoice_date_format',
  '025_vendor_stock',
  '026_add_urdu_print_fields',
  '027_add_chart_nameUrdu',
  '028_add_isActive_to_inventory',
];

/** Must match CORE_MIGRATIONS[].name in array order. */
export const CORE_MIGRATION_NAMES: readonly string[] = [
  '029_add_uuid_to_business_tables',
  '030_migrate_opening_balance_ledger_to_journal',
  '031_index_journal_entry_and_ledger_lookup',
  '032_create_ledger_and_inventory_quantity_views',
  '033_create_settings_table',
  '034_create_sync_tables',
  '035_create_sync_apply_conflicts',
  '036_replicate_blob_columns',
  '037_redate_import_baselines',
  '038_sync_settings',
  '039_suppress_timestamp_triggers_during_apply',
  '040_insert_timestamps_fill_only',
  '041_seed_existing_business_data_outbox',
  '042_backfill_inventory_baseline',
  '043_fix_insert_timestamp_triggers',
  '044_heal_causality_sync_cursor',
  '045_invoice_net_rate_and_shipping',
  '046_recapture_invoice_net_and_shipping',
  '047_agent_commissions',
  '048_heal_duplicate_invoice_lines',
  '049_account_city',
  '050_agent_tours',
  '051_journal_reversal_link',
  '052_sale_return_documents',
  '053_heal_journal_timestamps',
  '054_optimize_journal_entry_pairs',
  '055_performance_indexes',
  '056_additional_performance_indexes',
  '057_commission_json_fk_uuids',
  '058_cheques',
  '059_tour_collection_commission',
  '060_vendor_stock_typed_refs',
  '061_rebuild_vendor_stock_purchases_after_family',
  '062_dedupe_vendor_stock_purchases',
  '063_reseed_cheque_outbox',
  '064_cheque_discarded_status',
  '066_cheque_discarded_on',
  '067_invoice_payment_promise',
];

export function knownMigrationNames(): Set<string> {
  return new Set([
    ...DESKTOP_MIGRATION_NAMES,
    ...CORE_MIGRATION_NAMES,
    // this branch recorded the sale-return migration as 051 before main
    // shipped 051_journal_reversal_link. those databases still import.
    '051_sale_return_documents',
    // this PR briefly numbered typed vendor-stock refs as 058 before main
    // shipped 058_cheques; local DBs that already applied it still import.
    '058_vendor_stock_typed_refs',
    // removed after the local database that recorded it was restored
    '065_repull_cheque_children_after_064',
  ]);
}

export function unknownMigrationNames(sourceNames: string[]): string[] {
  const known = knownMigrationNames();
  return sourceNames.filter((name) => !known.has(name));
}
