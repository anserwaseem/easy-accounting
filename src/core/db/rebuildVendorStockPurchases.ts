import { familyHeadId } from '../../lib/inventoryFamily';
import { deterministicVendorStockMovementUuid } from '../utils/vendorStockMovementUuid';
import type { DatabaseDriver } from './driver';
import { rebuildVendorStockFromMovements } from './rebuildDerivedState';

/**
 * delete every purchase / purchase_return movement and recreate them from
 * current Purchase invoices under today's family heads (post-opening only).
 *
 * buybacks are stored on the family head at apply time. re-parenting a variant
 * does not move qty already sitting on the old head — call this after family
 * edits (and from heal migrations) so WIP follows current parentId.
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

  const ordinalByKey = new Map<string, number>();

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
    const quantityDelta = -Math.abs(line.quantity);
    const ordinalKey = `${line.invoiceUuid}:purchase:${headInventoryId}:${line.accountId}`;
    const lineOrdinal = ordinalByKey.get(ordinalKey) ?? 0;
    ordinalByKey.set(ordinalKey, lineOrdinal + 1);

    const uuid = deterministicVendorStockMovementUuid({
      invoiceUuid: line.invoiceUuid,
      vendorAccountId: line.accountId,
      headInventoryId,
      quantityDelta,
      date: line.invoiceDate,
      movementType: 'purchase',
      lineOrdinal,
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
        vendorAccountId: line.accountId,
        inventoryId: headInventoryId,
        quantityDelta,
        invoiceId: line.invoiceId,
        date: line.invoiceDate,
        uuid,
      },
    );

    if (Number(line.isReturned) === 1) {
      const returnDate = line.returnedAt ?? line.invoiceDate;
      const returnDelta = Math.abs(line.quantity);
      const returnOrdinalKey = `${line.invoiceUuid}:purchase_return:${headInventoryId}:${line.accountId}`;
      const returnOrdinal = ordinalByKey.get(returnOrdinalKey) ?? 0;
      ordinalByKey.set(returnOrdinalKey, returnOrdinal + 1);
      const returnUuid = deterministicVendorStockMovementUuid({
        invoiceUuid: line.invoiceUuid,
        vendorAccountId: line.accountId,
        headInventoryId,
        quantityDelta: returnDelta,
        date: returnDate,
        movementType: 'purchase_return',
        lineOrdinal: returnOrdinal,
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
          vendorAccountId: line.accountId,
          inventoryId: headInventoryId,
          quantityDelta: returnDelta,
          invoiceId: line.invoiceId,
          date: returnDate,
          uuid: returnUuid,
        },
      );
    }
  }

  await rebuildVendorStockFromMovements(driver);
}
