import { orderBy, sortBy } from 'lodash';
import { parseStoredDate } from './displayDate';
import { lineHasNetPrice } from './invoiceLineAmount';
import type {
  CommissionSalesBreakdownInvoice,
  CommissionSalesBreakdownLine,
  CommissionSalesDiscountSlice,
  CommissionSalesTypeBreakdown,
} from '../types';

/** calendar ms for newest-first invoice lists; unparseable dates sort last */
export const commissionInvoiceDateMs = (invoiceDate: string): number =>
  parseStoredDate(invoiceDate)?.getTime() ?? 0;

/** newest date first, then sale number, then id */
export const sortCommissionInvoicesNewestFirst = <
  T extends {
    invoiceDate: string;
    invoiceNumber: number;
    invoiceId: number;
  },
>(
  rows: readonly T[],
): T[] =>
  orderBy(
    rows,
    [
      (row) => commissionInvoiceDateMs(row.invoiceDate),
      'invoiceNumber',
      'invoiceId',
    ],
    ['desc', 'desc', 'desc'],
  );

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const sliceKey = (line: CommissionSalesBreakdownLine): string => {
  if (lineHasNetPrice(line.netPrice)) return 'net_rate';
  const pct = Number(line.discount) || 0;
  return `discount:${pct}`;
};

type InvoiceAgg = {
  invoiceId: number;
  invoiceNumber: number;
  invoiceDate: string;
  accountName: string;
  accountCode?: string | null;
  quantity: number;
  chargedAmount: number;
};

type SliceAgg = {
  kind: CommissionSalesDiscountSlice['kind'];
  discountPercent: number | null;
  totalCharged: number;
  totalQty: number;
  invoices: Map<number, InvoiceAgg>;
};

type TypeAgg = {
  itemTypeId: number | null;
  itemTypeName: string;
  totalCharged: number;
  totalQty: number;
  invoices: Map<number, InvoiceAgg>;
  slices: Map<string, SliceAgg>;
};

const addToInvoiceMap = (
  map: Map<number, InvoiceAgg>,
  line: CommissionSalesBreakdownLine,
) => {
  const existing = map.get(line.invoiceId);
  if (existing) {
    existing.quantity += line.quantity;
    existing.chargedAmount += line.chargedAmount;
    return;
  }
  map.set(line.invoiceId, {
    invoiceId: line.invoiceId,
    invoiceNumber: line.invoiceNumber,
    invoiceDate: line.invoiceDate,
    accountName: line.accountName,
    accountCode: line.accountCode ?? null,
    quantity: line.quantity,
    chargedAmount: line.chargedAmount,
  });
};

const finalizeInvoices = (
  map: Map<number, InvoiceAgg>,
): CommissionSalesBreakdownInvoice[] =>
  // newest date first — same as the By Invoice tab
  sortCommissionInvoicesNewestFirst(Array.from(map.values())).map((inv) => ({
    ...inv,
    chargedAmount: roundMoney(inv.chargedAmount),
  }));

/**
 * sales charged by item type, then by invoice discount % (or net-rate).
 * commission rates are not used here — this is the customer pricing mix.
 */
export const buildCommissionSalesBreakdown = (
  lines: CommissionSalesBreakdownLine[],
): CommissionSalesTypeBreakdown[] => {
  const byType = new Map<string, TypeAgg>();

  for (const line of lines) {
    const typeName = line.itemTypeName?.trim() || 'Unknown';
    const typeKey = `${line.itemTypeId ?? 'none'}:${typeName}`;
    let typeBucket = byType.get(typeKey);
    if (!typeBucket) {
      typeBucket = {
        itemTypeId: line.itemTypeId,
        itemTypeName: typeName,
        totalCharged: 0,
        totalQty: 0,
        invoices: new Map(),
        slices: new Map(),
      };
      byType.set(typeKey, typeBucket);
    }

    const key = sliceKey(line);
    const isNet = key === 'net_rate';
    let slice = typeBucket.slices.get(key);
    if (!slice) {
      slice = {
        kind: isNet ? 'net_rate' : 'discount',
        discountPercent: isNet ? null : Number(line.discount) || 0,
        totalCharged: 0,
        totalQty: 0,
        invoices: new Map(),
      };
      typeBucket.slices.set(key, slice);
    }

    typeBucket.totalCharged += line.chargedAmount;
    typeBucket.totalQty += line.quantity;
    slice.totalCharged += line.chargedAmount;
    slice.totalQty += line.quantity;
    addToInvoiceMap(typeBucket.invoices, line);
    addToInvoiceMap(slice.invoices, line);
  }

  const types = Array.from(byType.values()).map((typeBucket) => {
    const discountSlices = sortBy(
      Array.from(typeBucket.slices.values()).filter(
        (s) => s.kind === 'discount',
      ),
      (s) => s.discountPercent ?? 0,
    ).map((s) => {
      const invoices = finalizeInvoices(s.invoices);
      return {
        kind: s.kind,
        discountPercent: s.discountPercent,
        totalCharged: roundMoney(s.totalCharged),
        totalQty: s.totalQty,
        invoiceCount: invoices.length,
        invoices,
      };
    });
    const netSlice = typeBucket.slices.get('net_rate');
    const slices: CommissionSalesDiscountSlice[] = [...discountSlices];
    if (netSlice) {
      const invoices = finalizeInvoices(netSlice.invoices);
      slices.push({
        kind: netSlice.kind,
        discountPercent: netSlice.discountPercent,
        totalCharged: roundMoney(netSlice.totalCharged),
        totalQty: netSlice.totalQty,
        invoiceCount: invoices.length,
        invoices,
      });
    }

    const typeInvoices = finalizeInvoices(typeBucket.invoices);
    return {
      itemTypeId: typeBucket.itemTypeId,
      itemTypeName: typeBucket.itemTypeName,
      totalCharged: roundMoney(typeBucket.totalCharged),
      totalQty: typeBucket.totalQty,
      invoiceCount: typeInvoices.length,
      invoices: typeInvoices,
      slices,
    };
  });

  return sortBy(types, (t) => t.itemTypeName.toLowerCase());
};
