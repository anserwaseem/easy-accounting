import type { CommissionReportItemLine } from '../types';
import { sortCommissionInvoicesNewestFirst } from './commissionSalesBreakdown';
import { lineHasNetPrice } from './invoiceLineAmount';

/** whole invoice keeps types together; type splits by item type and discount */
export type CommissionSalesInvoiceGrouping = 'invoice' | 'type';

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

export const commissionSliceDiscountLabel = (
  kind: 'discount' | 'net_rate',
  discountPercent: number | null,
): string => (kind === 'net_rate' ? 'Net rate' : `${discountPercent ?? 0}%`);

const commissionLineDiscountLabel = (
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
  /** set only when grouping is `type` */
  itemTypeName?: string;
  /** set only when grouping is `type` */
  discountLabel?: string;
  lines: CommissionReportItemLine[];
}

const invoiceViewKey = (
  line: CommissionReportItemLine,
  grouping: CommissionSalesInvoiceGrouping,
): string => {
  if (grouping === 'invoice') return String(line.invoiceId);
  const typeName = line.itemTypeName?.trim() || 'Unknown';
  return `${line.invoiceId}:${
    line.itemTypeId ?? 'none'
  }:${typeName}:${commissionLineDiscountLabel(line)}`;
};

/** By Invoice rows for screen, print, and Excel */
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
            itemTypeName: line.itemTypeName?.trim() || 'Unknown',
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
