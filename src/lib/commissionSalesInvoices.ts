import type {
  CommissionReportItemLine,
  CommissionSalesTypeBreakdown,
} from '../types';
import { sortCommissionInvoicesNewestFirst } from './commissionSalesBreakdown';
import { lineHasNetPrice } from './invoiceLineAmount';

/** whole invoice keeps types together; type splits by item type and discount */
export type CommissionSalesInvoiceGrouping = 'invoice' | 'type';

export interface CommissionSalesInvoiceListRow {
  invoiceId: number;
  invoiceNumber: number;
  invoiceDate: string;
  accountName: string;
  accountCode?: string | null;
  quantity: number;
  chargedAmount: number;
  /** set only when grouping is `type` */
  itemTypeName?: string;
  /** set only when grouping is `type` */
  discountLabel?: string;
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

export const commissionSliceDiscountLabel = (
  kind: 'discount' | 'net_rate',
  discountPercent: number | null,
): string => (kind === 'net_rate' ? 'Net rate' : `${discountPercent ?? 0}%`);

export const commissionLineDiscountLabel = (
  line: Pick<CommissionReportItemLine, 'discount' | 'netPrice'>,
): string =>
  lineHasNetPrice(line.netPrice)
    ? 'Net rate'
    : `${Number(line.discount) || 0}%`;

/** one By Invoice row: the whole sale, or one type/discount slice of it */
export interface CommissionInvoiceViewRow {
  rowKey: string;
  invoiceId: number;
  invoiceNumber: number;
  invoiceDate: string;
  accountName: string;
  accountCode?: string | null;
  totalQty: number;
  totalCharged: number;
  totalCommission: number;
  itemTypeName?: string;
  discountLabel?: string;
  lines: CommissionReportItemLine[];
}

const wholeInvoiceRows = (
  lines: readonly CommissionReportItemLine[],
): CommissionSalesInvoiceListRow[] => {
  const byInvoice = new Map<number, CommissionSalesInvoiceListRow>();
  lines.forEach((line) => {
    const existing = byInvoice.get(line.invoiceId);
    if (existing) {
      existing.quantity += line.quantity;
      existing.chargedAmount += line.chargedAmount;
      return;
    }
    byInvoice.set(line.invoiceId, {
      invoiceId: line.invoiceId,
      invoiceNumber: line.invoiceNumber,
      invoiceDate: line.invoiceDate,
      accountName: line.accountName,
      accountCode: line.accountCode ?? null,
      quantity: line.quantity,
      chargedAmount: line.chargedAmount,
    });
  });
  return sortCommissionInvoicesNewestFirst(
    Array.from(byInvoice.values()).map((row) => ({
      ...row,
      chargedAmount: roundMoney(row.chargedAmount),
    })),
  );
};

const typeInvoiceRows = (
  breakdown: readonly CommissionSalesTypeBreakdown[],
): CommissionSalesInvoiceListRow[] =>
  sortCommissionInvoicesNewestFirst(
    breakdown.flatMap((typeRow) =>
      typeRow.slices.flatMap((slice) => {
        const discountLabel = commissionSliceDiscountLabel(
          slice.kind,
          slice.discountPercent,
        );
        return slice.invoices.map((inv) => ({
          invoiceId: inv.invoiceId,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          accountName: inv.accountName,
          accountCode: inv.accountCode ?? null,
          quantity: inv.quantity,
          chargedAmount: inv.chargedAmount,
          itemTypeName: typeRow.itemTypeName,
          discountLabel,
        }));
      }),
    ),
  );

const invoiceViewKey = (
  line: CommissionReportItemLine,
  grouping: CommissionSalesInvoiceGrouping,
): string => {
  if (grouping === 'invoice') return String(line.invoiceId);
  const typeName = line.itemTypeName?.trim() || 'Unknown';
  return `${line.invoiceId}:${typeName}:${commissionLineDiscountLabel(line)}`;
};

/** By Invoice rows. whole invoice keeps types together; type splits the sale */
export const groupCommissionInvoicesForView = (
  lines: readonly CommissionReportItemLine[],
  grouping: CommissionSalesInvoiceGrouping,
): CommissionInvoiceViewRow[] => {
  const map = new Map<string, CommissionInvoiceViewRow>();
  lines.forEach((line) => {
    const rowKey = invoiceViewKey(line, grouping);
    const existing = map.get(rowKey);
    if (existing) {
      existing.totalQty += line.quantity;
      existing.totalCharged += line.chargedAmount;
      existing.totalCommission += line.commissionAmount;
      existing.lines.push(line);
      return;
    }
    const typeName = line.itemTypeName?.trim() || 'Unknown';
    map.set(rowKey, {
      rowKey,
      invoiceId: line.invoiceId,
      invoiceNumber: line.invoiceNumber,
      invoiceDate: line.invoiceDate,
      accountName: line.accountName,
      accountCode: line.accountCode ?? null,
      totalQty: line.quantity,
      totalCharged: line.chargedAmount,
      totalCommission: line.commissionAmount,
      ...(grouping === 'type'
        ? {
            itemTypeName: typeName,
            discountLabel: commissionLineDiscountLabel(line),
          }
        : {}),
      lines: [line],
    });
  });
  return sortCommissionInvoicesNewestFirst(Array.from(map.values())).map(
    (row) => ({
      ...row,
      totalCharged: roundMoney(row.totalCharged),
      totalCommission: roundMoney(row.totalCommission),
    }),
  );
};

/** invoice list for print and Excel. both groupings sort newest date first */
export const listCommissionSalesInvoices = (
  lines: readonly CommissionReportItemLine[],
  breakdown: readonly CommissionSalesTypeBreakdown[],
  grouping: CommissionSalesInvoiceGrouping,
): CommissionSalesInvoiceListRow[] =>
  grouping === 'invoice' ? wholeInvoiceRows(lines) : typeInvoiceRows(breakdown);
