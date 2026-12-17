import { familyHeadId } from '../../lib/inventoryFamily';
import { deterministicVendorStockMovementUuid } from '../utils/vendorStockMovementUuid';
import type { DatabaseDriver } from './driver';
import { rebuildVendorStockFromMovements } from './rebuildDerivedState';

type PurchaseAgg = {
  invoiceId: number;
  invoiceUuid: string;
  invoiceDate: string;
  vendorAccountId: number;
  headInventoryId: number;
  quantityAbs: number;
  returnDate: string | null;
  isReturned: boolean;
};

/**
 * delete every purchase / purchase_return movement and recreate them from
 * current Purchase invoices under today's family heads (post-opening only).
 *
 * buybacks are stored on the family head at apply time. re-parenting a variant
 * does not move qty already sitting on the old head — call this after family
 * edits (and from heal migrations) so WIP follows current parentId.
 *
 * one movement per (invoice, vendor, head): invoice lines that share a family
 * head are summed so sync cannot leave two identical Purchase #N rows.
 *
 * uses deterministic movement uuids so every device converges on the same
 * row identities.
 */
export async function rebuildVendorStockPurchasesFromInvoices(
  driver: DatabaseDriver,
): Promise<void> {
  const table = await driver.get<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'vendor_stock_movements'`,
  );
  if (!table) return;

  const cols = await driver.all<{ name: string }>(
    `PRAGMA table_info(vendor_stock_movements)`,
  );
  if (!cols.some((c) => c.name === 'invoiceId')) return;

  await driver.run(
    `DELETE FROM vendor_stock_movements
     WHERE movementType IN ('purchase', 'purchase_return')`,
  );

  const openings = await driver.all<{
    vendorAccountId: number;
    openingDate: string;
  }>(`
    SELECT vendorAccountId, MAX(date) AS openingDate
    FROM vendor_stock_movements
    WHERE movementType = 'opening'
    GROUP BY vendorAccountId
  `);
  const openingByVendor = new Map(
    openings.map((r) => [r.vendorAccountId, r.openingDate]),
  );

  const lines = await driver.all<{
    invoiceId: number;
    invoiceUuid: string;
    invoiceDate: string;
    returnedAt: string | null;
    isReturned: number;
    accountId: number;
    inventoryId: number;
    parentId: number | null;
    quantity: number;
  }>(`
    SELECT
      i.id AS invoiceId,
      i.uuid AS invoiceUuid,
      i.date AS invoiceDate,
      i.returnedAt AS returnedAt,
      COALESCE(i.isReturned, 0) AS isReturned,
      COALESCE(ii.accountId, i.accountId) AS accountId,
      ii.inventoryId AS inventoryId,
      inv.parentId AS parentId,
      ii.quantity AS quantity
    FROM invoices i
    JOIN invoice_items ii ON ii.invoiceId = i.id
    JOIN inventory inv ON inv.id = ii.inventoryId
    JOIN account a ON a.id = COALESCE(ii.accountId, i.accountId)
    WHERE i.invoiceType = 'Purchase'
      AND COALESCE(i.isQuotation, 0) = 0
      AND COALESCE(a.tracksVendorStock, 0) = 1
      AND i.uuid IS NOT NULL
      AND ii.quantity != 0
    ORDER BY i.id, ii.id
  `);

  const aggregates = new Map<string, PurchaseAgg>();

  for (const line of lines) {
    const openingDate = openingByVendor.get(line.accountId);
    if (openingDate != null) {
      const skip = await driver.get<{ skip?: number }>(
        `SELECT CASE
           WHEN datetime(@date) <= datetime(@openingDate) THEN 1
           ELSE 0
         END AS skip`,
        { date: line.invoiceDate, openingDate },
      );
      if (Number(skip?.skip) === 1) continue;
    }

    const headInventoryId = familyHeadId({
      id: line.inventoryId,
      parentId: line.parentId,
    });
    const key = `${line.invoiceUuid}|${line.accountId}|${headInventoryId}`;
    const existing = aggregates.get(key);
    const quantityAbs = Math.abs(line.quantity);
    if (existing) {
      existing.quantityAbs += quantityAbs;
      if (Number(line.isReturned) === 1) {
        existing.isReturned = true;
        existing.returnDate = line.returnedAt ?? line.invoiceDate;
      }
    } else {
      aggregates.set(key, {
        invoiceId: line.invoiceId,
        invoiceUuid: line.invoiceUuid,
        invoiceDate: line.invoiceDate,
        vendorAccountId: line.accountId,
        headInventoryId,
        quantityAbs,
        isReturned: Number(line.isReturned) === 1,
        returnDate:
          Number(line.isReturned) === 1
            ? line.returnedAt ?? line.invoiceDate
            : null,
      });
    }
  }

  for (const agg of aggregates.values()) {
    const quantityDelta = -agg.quantityAbs;
    const uuid = deterministicVendorStockMovementUuid({
      invoiceUuid: agg.invoiceUuid,
      vendorAccountId: agg.vendorAccountId,
      headInventoryId: agg.headInventoryId,
      quantityDelta,
      date: agg.invoiceDate,
      movementType: 'purchase',
      lineOrdinal: 0,
    });

    await driver.run(
      `INSERT INTO vendor_stock_movements (
         vendorAccountId, inventoryId, quantityDelta, movementType,
         invoiceId, vendorIssueId, date, notes, uuid
       ) VALUES (
         @vendorAccountId, @inventoryId, @quantityDelta, 'purchase',
         @invoiceId, NULL, @date, NULL, @uuid
       )`,
      {
        vendorAccountId: agg.vendorAccountId,
        inventoryId: agg.headInventoryId,
        quantityDelta,
        invoiceId: agg.invoiceId,
        date: agg.invoiceDate,
        uuid,
      },
    );

    if (agg.isReturned) {
      const returnDate = agg.returnDate ?? agg.invoiceDate;
      const returnDelta = agg.quantityAbs;
      const returnUuid = deterministicVendorStockMovementUuid({
        invoiceUuid: agg.invoiceUuid,
        vendorAccountId: agg.vendorAccountId,
        headInventoryId: agg.headInventoryId,
        quantityDelta: returnDelta,
        date: returnDate,
        movementType: 'purchase_return',
        lineOrdinal: 0,
      });
      await driver.run(
        `INSERT INTO vendor_stock_movements (
           vendorAccountId, inventoryId, quantityDelta, movementType,
           invoiceId, vendorIssueId, date, notes, uuid
         ) VALUES (
           @vendorAccountId, @inventoryId, @quantityDelta, 'purchase_return',
           @invoiceId, NULL, @date, NULL, @uuid
         )`,
        {
          vendorAccountId: agg.vendorAccountId,
          inventoryId: agg.headInventoryId,
          quantityDelta: returnDelta,
          invoiceId: agg.invoiceId,
          date: returnDate,
          uuid: returnUuid,
        },
      );
    }
  }

  await rebuildVendorStockFromMovements(driver);
}
