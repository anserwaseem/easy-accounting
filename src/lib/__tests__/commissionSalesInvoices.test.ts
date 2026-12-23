import { buildCommissionSalesBreakdown } from '../commissionSalesBreakdown';
import {
  groupCommissionInvoicesForView,
  listCommissionSalesInvoices,
} from '../commissionSalesInvoices';
import type { CommissionReportItemLine } from '../../types';

const line = (
  partial: Partial<CommissionReportItemLine> &
    Pick<CommissionReportItemLine, 'invoiceId' | 'itemTypeName'>,
): CommissionReportItemLine => ({
  invoiceId: partial.invoiceId,
  invoiceNumber: partial.invoiceNumber ?? partial.invoiceId,
  invoiceDate: partial.invoiceDate ?? '2026-09-10',
  accountId: partial.accountId ?? 1,
  accountName: partial.accountName ?? 'Customer A',
  accountCode: partial.accountCode ?? '101',
  inventoryId: partial.inventoryId ?? 1,
  itemName: partial.itemName ?? 'SKU',
  itemTypeId: partial.itemTypeId ?? 1,
  itemTypeName: partial.itemTypeName,
  quantity: partial.quantity ?? 1,
  price: partial.price ?? 100,
  discount: partial.discount ?? 20,
  netPrice: partial.netPrice ?? null,
  chargedAmount: partial.chargedAmount ?? 80,
  rateType: partial.rateType ?? 'normal_pct',
  rateValue: partial.rateValue ?? 5,
  commissionAmount: partial.commissionAmount ?? 4,
});

describe('listCommissionSalesInvoices', () => {
  const lines = [
    line({
      invoiceId: 1,
      invoiceNumber: 11,
      invoiceDate: '2026-09-02',
      itemTypeId: 1,
      itemTypeName: 'F',
      quantity: 2,
      chargedAmount: 160,
    }),
    line({
      invoiceId: 1,
      invoiceNumber: 11,
      invoiceDate: '2026-09-02',
      itemTypeId: 2,
      itemTypeName: 'T',
      quantity: 1,
      discount: 28,
      chargedAmount: 70,
    }),
    line({
      invoiceId: 2,
      invoiceNumber: 12,
      invoiceDate: '2026-09-08',
      itemTypeId: 1,
      itemTypeName: 'F',
      quantity: 3,
      chargedAmount: 240,
    }),
  ];
  const breakdown = buildCommissionSalesBreakdown(
    lines.map((row) => ({
      invoiceId: row.invoiceId,
      invoiceNumber: row.invoiceNumber,
      invoiceDate: row.invoiceDate,
      accountName: row.accountName,
      accountCode: row.accountCode,
      itemTypeId: row.itemTypeId,
      itemTypeName: row.itemTypeName,
      quantity: row.quantity,
      discount: row.discount,
      netPrice: row.netPrice,
      chargedAmount: row.chargedAmount,
    })),
  );

  it('keeps types together and sorts whole invoices by date', () => {
    const rows = listCommissionSalesInvoices(lines, breakdown, 'invoice');
    expect(rows.map((row) => row.invoiceNumber)).toEqual([12, 11]);
    expect(rows[1]).toMatchObject({
      invoiceNumber: 11,
      quantity: 3,
      chargedAmount: 230,
    });
    expect(rows[1].itemTypeName).toBeUndefined();
  });

  it('splits by type and discount, newest date first', () => {
    const rows = listCommissionSalesInvoices(lines, breakdown, 'type');
    expect(
      rows.map((row) => [
        row.itemTypeName,
        row.discountLabel,
        row.invoiceNumber,
      ]),
    ).toEqual([
      ['F', '20%', 12],
      ['F', '20%', 11],
      ['T', '28%', 11],
    ]);
  });

  it('builds By Invoice rows for whole invoices and type slices', () => {
    const whole = groupCommissionInvoicesForView(lines, 'invoice');
    expect(whole.map((row) => row.invoiceNumber)).toEqual([12, 11]);
    expect(whole[1]).toMatchObject({
      totalQty: 3,
      totalCharged: 230,
      totalCommission: 8,
    });

    const typed = groupCommissionInvoicesForView(lines, 'type');
    expect(
      typed.map((row) => [row.invoiceNumber, row.itemTypeName, row.totalQty]),
    ).toEqual([
      [12, 'F', 3],
      [11, 'F', 2],
      [11, 'T', 1],
    ]);
  });
});
