import { combineFamilyAging } from '../combineFamilyAging';
import { buildBillsAgingRows } from '../BillsAgingPrintTable';
import type { BillsAgingAccount, BillItem } from '../types';

const bill = (
  overrides: Partial<BillItem> & Pick<BillItem, 'billNumber' | 'billAmount'>,
): BillItem => ({
  billPercentage: 20,
  billDate: '2026-01-01',
  receipts: [],
  finalBalance: overrides.billAmount,
  daysStatus: {
    isFullyPaid: false,
    days: 0,
    months: 0,
    remainingDays: 0,
  },
  ...overrides,
});

const account = (
  overrides: Partial<BillsAgingAccount> &
    Pick<
      BillsAgingAccount,
      'accountId' | 'accountName' | 'accountCode' | 'bills'
    >,
): BillsAgingAccount => ({
  unallocatedReceipts: [],
  totalBillAmount: overrides.bills.reduce(
    (total, item) => total + item.billAmount,
    0,
  ),
  totalReceived: 0,
  totalOutstanding: overrides.bills.reduce(
    (total, item) => total + item.finalBalance,
    0,
  ),
  totalUnallocated: 0,
  ...overrides,
});

describe('combineFamilyAging', () => {
  it('keeps opening-balance carry-forwards as separate bills', () => {
    const combined = combineFamilyAging(
      [
        account({
          accountId: 1,
          accountName: 'Customer',
          accountCode: 'CUSTOMER',
          bills: [bill({ billNumber: 'Opening Balance', billAmount: 100 })],
        }),
        account({
          accountId: 2,
          accountName: 'Customer - Type T',
          accountCode: 'CUSTOMER-T',
          bills: [bill({ billNumber: 'Opening Balance', billAmount: 200 })],
        }),
      ],
      ['T'],
      new Date('2026-06-01T00:00:00.000Z'),
    );

    expect(combined[0].bills).toHaveLength(2);
    expect(combined[0].bills.map((item) => item.billAmount)).toEqual([
      100, 200,
    ]);
  });

  it('keeps the base account Urdu name on the combined family', () => {
    const combined = combineFamilyAging(
      [
        account({
          accountId: 1,
          accountName: 'Customer',
          accountNameUrdu: 'گاہک',
          accountCode: 'CUSTOMER',
          bills: [bill({ billNumber: '1', billAmount: 100 })],
        }),
        account({
          accountId: 2,
          accountName: 'Customer - Type T',
          accountCode: 'CUSTOMER-T',
          bills: [bill({ billNumber: '2', billAmount: 50 })],
        }),
      ],
      ['T'],
      new Date('2026-06-01T00:00:00.000Z'),
      [
        {
          id: 1,
          name: 'Customer',
          nameUrdu: 'گاہک',
          city: 'Lahore',
          cityUrdu: 'لاہور',
          code: 'CUSTOMER',
        },
        { id: 2, name: 'Customer - Type T', code: 'CUSTOMER-T' },
      ],
    );

    expect(combined[0].accountNameUrdu).toBe('گاہک');
    expect(combined[0].city).toBe('Lahore');
    expect(combined[0].cityUrdu).toBe('لاہور');
  });

  it('does not count a typed account twice when base codes are duplicated', () => {
    const accounts = [
      account({
        accountId: 1,
        accountName: 'First Customer',
        accountCode: 'DUPLICATE',
        bills: [bill({ billNumber: '1', billAmount: 100 })],
      }),
      account({
        accountId: 2,
        accountName: 'Second Customer',
        accountCode: 'DUPLICATE',
        bills: [bill({ billNumber: '2', billAmount: 200 })],
      }),
      account({
        accountId: 3,
        accountName: 'Typed Customer',
        accountCode: 'DUPLICATE-T',
        bills: [bill({ billNumber: '3', billAmount: 300 })],
      }),
    ];

    const combined = combineFamilyAging(
      accounts,
      ['T'],
      new Date('2026-06-01T00:00:00.000Z'),
    );
    const singleTotal = accounts.reduce(
      (total, item) => total + item.totalOutstanding - item.totalUnallocated,
      0,
    );
    const combinedTotal = combined.reduce(
      (total, item) => total + item.totalOutstanding - item.totalUnallocated,
      0,
    );

    expect(combinedTotal).toBe(singleTotal);
    expect(
      combined
        .flatMap((item) => item.memberAccountIds ?? [])
        .filter((id) => id === 3),
    ).toHaveLength(1);
  });

  it('groups split invoices and applies family receipts FIFO across account tiers', () => {
    const accounts = [
      account({
        accountId: 10307,
        accountName: 'Yumna',
        accountCode: 'YUMNA',
        bills: [
          bill({
            billNumber: '410',
            invoiceId: 410,
            billAmount: 132598,
            receipts: [
              {
                receivedDate: '2026-03-01',
                receivedAmount: 132598,
                balance: 0,
              },
            ],
            finalBalance: 0,
            daysStatus: {
              isFullyPaid: true,
              days: 0,
              months: 0,
              remainingDays: 0,
            },
          }),
          bill({
            billNumber: '411',
            invoiceId: 411,
            billAmount: 334920,
          }),
        ],
        unallocatedReceipts: [
          { receivedDate: '2026-03-01', receivedAmount: 667402 },
        ],
        totalBillAmount: 467518,
        totalReceived: 132598,
        totalOutstanding: 334920,
        totalUnallocated: 667402,
      }),
      account({
        accountId: 10339,
        accountName: 'Yumna - Type T',
        accountCode: 'YUMNA-T',
        bills: [
          bill({
            billNumber: '411',
            invoiceId: 411,
            billAmount: 345600,
            billPercentage: 28,
            billDate: '2026-01-01T07:00:00.000Z',
          }),
        ],
      }),
      account({
        accountId: 13118,
        accountName: 'Yumna - Type TT',
        accountCode: 'YUMNA-TT',
        bills: [
          bill({
            billNumber: '412',
            billAmount: 200000,
            billDate: '2026-02-01',
          }),
        ],
      }),
    ];

    const combined = combineFamilyAging(
      accounts,
      ['T', 'TT'],
      new Date('2026-06-01T00:00:00.000Z'),
    );
    const singleNetTotal = accounts.reduce(
      (total, item) => total + item.totalOutstanding - item.totalUnallocated,
      0,
    );
    const combinedNetTotal = combined.reduce(
      (total, item) => total + item.totalOutstanding - item.totalUnallocated,
      0,
    );
    expect(combinedNetTotal).toBe(singleNetTotal);

    expect(combined).toHaveLength(1);
    const family = combined[0];
    expect(family.accountId).toBe(10307);
    expect(family.memberAccountIds).toEqual([10307, 10339, 13118]);
    expect(family.bills).toHaveLength(3);
    expect(family.bills[0]).toMatchObject({
      billNumber: '410',
      finalBalance: 0,
      daysStatus: { isFullyPaid: true },
    });
    expect(family.bills[1]).toMatchObject({
      billNumber: '411',
      billAmount: 680520,
      finalBalance: 13118,
      tierBreakdown: expect.stringContaining('T · 28% — 345,600'),
      tierDiscounts: [20, 28],
    });
    expect(family.bills[1].receipts).toEqual([
      {
        receivedDate: '2026-03-01',
        receivedAmount: 667402,
        balance: 13118,
      },
    ]);
    expect(family.bills[2]).toMatchObject({
      billNumber: '412',
      finalBalance: 200000,
    });
    expect(family.totalOutstanding).toBe(213118);
    expect(family.totalUnallocated).toBe(0);
    expect(family.bills[1].tierBreakdown).toContain('20% — 334,920');
    expect(
      buildBillsAgingRows({
        headName: 'Head',
        asOfDate: '2026-06-01',
        accounts: [family],
      }).find((row) => row.billNumber === '411')?.tierBreakdown,
    ).toBe(family.bills[1].tierBreakdown);
  });
});
