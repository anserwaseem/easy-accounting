import { groupCommissionInvoicesForView } from '../commissionSalesInvoices';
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

describe('groupCommissionInvoicesForView', () => {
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
      itemTypeId: 1,
      itemTypeName: 'F',
      quantity: 1,
      discount: 28,
      chargedAmount: 70,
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

  it('keeps types together and sorts whole invoices by date', () => {
    const rows = groupCommissionInvoicesForView(lines, 'invoice');
    expect(rows.map((row) => row.invoiceNumber)).toEqual([12, 11]);
    expect(rows[1]).toMatchObject({
      invoiceNumber: 11,
      totalQty: 4,
      totalCharged: 300,
      totalCommission: 12,
    });
    expect(rows[1].itemTypeName).toBeUndefined();
  });

  it('splits by item type and discount, newest date first', () => {
    const rows = groupCommissionInvoicesForView(lines, 'type');
    expect(
      rows.map((row) => [
        row.invoiceNumber,
        row.itemTypeName,
        row.discountLabel,
        row.totalQty,
      ]),
    ).toEqual([
      [12, 'F', '20%', 3],
      [11, 'F', '20%', 2],
      [11, 'F', '28%', 1],
      [11, 'T', '28%', 1],
    ]);
  });
});
