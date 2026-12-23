import type {
  CommissionReportItemLine,
  CommissionSalesTypeBreakdown,
} from '../types';
import { sortCommissionInvoicesNewestFirst } from './commissionSalesBreakdown';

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
  );

/** invoice list for screen, print, and Excel. type mode stays grouped; both sort by date inside the group */
export const listCommissionSalesInvoices = (
  lines: readonly CommissionReportItemLine[],
  breakdown: readonly CommissionSalesTypeBreakdown[],
  grouping: CommissionSalesInvoiceGrouping,
): CommissionSalesInvoiceListRow[] =>
  grouping === 'invoice' ? wholeInvoiceRows(lines) : typeInvoiceRows(breakdown);
