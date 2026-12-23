import { buildCommissionSalesBreakdown } from '../commissionSalesBreakdown';
import type { CommissionSalesBreakdownLine } from '../../types';

const line = (
  partial: Partial<CommissionSalesBreakdownLine> &
    Pick<
      CommissionSalesBreakdownLine,
      'itemTypeName' | 'quantity' | 'chargedAmount'
    >,
): CommissionSalesBreakdownLine => ({
  invoiceId: partial.invoiceId ?? 1,
  invoiceNumber: partial.invoiceNumber ?? partial.invoiceId ?? 1,
  invoiceDate: partial.invoiceDate ?? '2026-09-10',
  accountName: partial.accountName ?? 'Customer A',
  accountCode: partial.accountCode ?? '101',
  itemTypeId: partial.itemTypeId ?? 1,
  itemTypeName: partial.itemTypeName,
  quantity: partial.quantity,
  discount: partial.discount ?? 0,
  netPrice: partial.netPrice ?? null,
  chargedAmount: partial.chargedAmount,
});

describe('buildCommissionSalesBreakdown', () => {
  it('groups by item type then discount percent, with net rate last', () => {
    const breakdown = buildCommissionSalesBreakdown([
      line({
        invoiceId: 10,
        itemTypeId: 2,
        itemTypeName: 'T',
        quantity: 1,
        discount: 28,
        chargedAmount: 25,
      }),
      line({
        invoiceId: 11,
        itemTypeId: 1,
        itemTypeName: 'F',
        quantity: 2,
        discount: 25,
        chargedAmount: 18.4,
      }),
      line({
        invoiceId: 12,
        itemTypeId: 1,
        itemTypeName: 'F',
        quantity: 1,
        discount: 20,
        chargedAmount: 11,
      }),
      line({
        invoiceId: 13,
        itemTypeId: 1,
        itemTypeName: 'F',
        quantity: 1,
        discount: 27,
        chargedAmount: 0.2,
      }),
      line({
        invoiceId: 14,
        itemTypeId: 2,
        itemTypeName: 'T',
        quantity: 3,
        discount: 0,
        netPrice: 50,
        chargedAmount: 150,
      }),
      line({
        invoiceId: 15,
        itemTypeId: 2,
        itemTypeName: 'T',
        quantity: 1,
        discount: 25,
        chargedAmount: 20,
      }),
    ]);

    expect(breakdown.map((row) => row.itemTypeName)).toEqual(['F', 'T']);

    expect(breakdown[0]).toMatchObject({
      itemTypeName: 'F',
      totalCharged: 29.6,
      totalQty: 4,
      invoiceCount: 3,
    });
    expect(breakdown[0].slices).toEqual([
      expect.objectContaining({
        kind: 'discount',
        discountPercent: 20,
        totalCharged: 11,
        totalQty: 1,
        invoiceCount: 1,
      }),
      expect.objectContaining({
        kind: 'discount',
        discountPercent: 25,
        totalCharged: 18.4,
        totalQty: 2,
        invoiceCount: 1,
      }),
      expect.objectContaining({
        kind: 'discount',
        discountPercent: 27,
        totalCharged: 0.2,
        totalQty: 1,
        invoiceCount: 1,
      }),
    ]);

    expect(breakdown[1]).toMatchObject({
      itemTypeName: 'T',
      totalCharged: 195,
      totalQty: 5,
      invoiceCount: 3,
    });
    expect(breakdown[1].slices).toEqual([
      expect.objectContaining({
        kind: 'discount',
        discountPercent: 25,
        totalCharged: 20,
        totalQty: 1,
        invoiceCount: 1,
      }),
      expect.objectContaining({
        kind: 'discount',
        discountPercent: 28,
        totalCharged: 25,
        totalQty: 1,
        invoiceCount: 1,
      }),
      expect.objectContaining({
        kind: 'net_rate',
        discountPercent: null,
        totalCharged: 150,
        totalQty: 3,
        invoiceCount: 1,
      }),
    ]);
  });

  it('merges multiple lines from the same invoice in a slice', () => {
    const breakdown = buildCommissionSalesBreakdown([
      line({
        invoiceId: 20,
        invoiceNumber: 20,
        itemTypeName: 'F',
        quantity: 2,
        discount: 20,
        chargedAmount: 160,
      }),
      line({
        invoiceId: 20,
        invoiceNumber: 20,
        itemTypeName: 'F',
        quantity: 1,
        discount: 20,
        chargedAmount: 80,
      }),
    ]);

    expect(breakdown[0].invoiceCount).toBe(1);
    expect(breakdown[0].slices[0]).toMatchObject({
      invoiceCount: 1,
      totalQty: 3,
      totalCharged: 240,
    });
    expect(breakdown[0].invoices[0]).toMatchObject({
      invoiceId: 20,
      quantity: 3,
      chargedAmount: 240,
    });
  });

  it('lists invoices newest-first by date, then invoice number', () => {
    const breakdown = buildCommissionSalesBreakdown([
      line({
        invoiceId: 1,
        invoiceNumber: 40,
        invoiceDate: '2026-09-01',
        itemTypeName: 'F',
        quantity: 1,
        discount: 20,
        chargedAmount: 80,
      }),
      line({
        invoiceId: 2,
        invoiceNumber: 10,
        invoiceDate: '2026-09-10',
        itemTypeName: 'F',
        quantity: 1,
        discount: 20,
        chargedAmount: 90,
      }),
      line({
        invoiceId: 3,
        invoiceNumber: 20,
        invoiceDate: '2026-09-10',
        itemTypeName: 'F',
        quantity: 1,
        discount: 20,
        chargedAmount: 70,
      }),
    ]);

    expect(breakdown[0].invoices.map((inv) => inv.invoiceNumber)).toEqual([
      20, 10, 40,
    ]);
  });

  it('does not treat discount 0 as net rate when netPrice is absent', () => {
    const breakdown = buildCommissionSalesBreakdown([
      line({
        itemTypeName: 'F',
        quantity: 2,
        discount: 0,
        chargedAmount: 200,
      }),
    ]);

    expect(breakdown[0].slices).toEqual([
      expect.objectContaining({
        kind: 'discount',
        discountPercent: 0,
        totalCharged: 200,
        totalQty: 2,
        invoiceCount: 1,
      }),
    ]);
  });

  it('returns empty array for no lines', () => {
    expect(buildCommissionSalesBreakdown([])).toEqual([]);
  });
});
