/**
 * BillsAgingPage: customer-first filter row. Covers: the "All parties" default
 * scope with its empty-selection guard, the customer selector rendering before
 * the head selector, disambiguated option labels (name + code + head) under
 * All parties, and plain labels once a specific head is chosen.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';

import { ALL_PARTIES_HEAD } from '../useBillsAging';

const HEAD = "Shahbaz's Parties";
const OTHER_HEAD = "Ilyas's Parties";

// captured props of the mocked selectors, refreshed on every render
let customerSelectProps: any;
let headSelectProps: any;

jest.mock('renderer/components/VirtualMultiSelect', () => ({
  __esModule: true,
  default: (props: any) => {
    customerSelectProps = props;
    return <div data-testid="customer-select">{props.placeholder}</div>;
  },
}));

jest.mock('renderer/shad/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => {
    if (value === ALL_PARTIES_HEAD || value === HEAD || value === OTHER_HEAD) {
      headSelectProps = { value, onValueChange };
    }
    return (
      <div data-testid="head-select" data-value={value}>
        {children}
      </div>
    );
  },
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children, value }: any) => (
    <div data-testid="head-option" data-value={value}>
      {children}
    </div>
  ),
  SelectValue: () => null,
}));

jest.mock('renderer/shad/ui/datePicker', () => ({
  DateRangePickerWithPresets: () => <div data-testid="date-picker" />,
}));

jest.mock('renderer/components/ReportLayout', () => ({
  ReportLayout: ({ header, children }: any) => (
    <div>
      {header}
      {children}
    </div>
  ),
}));

jest.mock('renderer/lib/reportExport', () => ({
  exportReportToExcel: jest.fn(),
}));

// component under test (after mocks)

import BillsAgingPage, { buildBillsAgingExportPayload } from '../index';

const DUP_ACCOUNT_A = {
  id: 2001,
  name: 'KITAB GHAR',
  code: 'RWP-KITAB',
  phone1: '051-5558320',
  headName: HEAD,
};
const DUP_ACCOUNT_B = {
  id: 2002,
  name: 'KITAB GHAR',
  code: 'LHR-KITAB',
  headName: OTHER_HEAD,
};

const setupElectron = (): void => {
  (window as any).electron = {
    store: {
      get: jest.fn(() => undefined),
      set: jest.fn(),
    },
    getCharts: jest.fn(async () => [
      { id: 10, name: HEAD, parentId: 2 },
      { id: 11, name: OTHER_HEAD, parentId: 2 },
    ]),
    getAccounts: jest.fn(async () => [DUP_ACCOUNT_A, DUP_ACCOUNT_B]),
    getLedgerBalancesForAccountIdsAsOfDate: jest.fn(async () => ({
      [DUP_ACCOUNT_A.id]: { balance: 45000, balanceType: 'Dr' },
    })),
    getLedgerRangeForAccountIds: jest.fn(async () => ({})),
    getJournalNarrationSummariesByIds: jest.fn(async () => ({})),
    getItemTypes: jest.fn(async () => [{ id: 1, name: 'T' }]),
  } as any;
};

describe('BillsAgingPage customer-first filters', () => {
  beforeEach(() => {
    customerSelectProps = undefined;
    headSelectProps = undefined;
    setupElectron();
  });

  it('defaults to All parties and renders the report directly', async () => {
    render(<BillsAgingPage />);

    expect(await screen.findByText('Bills Aging')).toBeInTheDocument();
    expect(screen.getAllByTestId('head-select')[0]).toHaveAttribute(
      'data-value',
      ALL_PARTIES_HEAD,
    );
  });

  it('switches to Combined mode and persists the report setting', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    await act(async () => {
      screen.getByRole('button', { name: 'Combined' }).click();
    });

    expect(
      await screen.findByRole('heading', { name: 'Combined Bills Aging' }),
    ).toBeInTheDocument();
    expect(window.electron.store.set).toHaveBeenCalledWith(
      'reports.billsAging.filters',
      { familyMode: true, language: 'en' },
    );
  });

  it('puts the payment promise under the bill date in the export', () => {
    const payload = buildBillsAgingExportPayload(
      {
        headName: HEAD,
        asOfDate: '2026-06-01',
        accounts: [
          {
            accountId: 1,
            accountName: 'Customer',
            accountCode: 'C1',
            bills: [
              {
                billNumber: '12',
                billPercentage: '-',
                billDate: '2026-01-01',
                paymentPromiseCount: 3,
                paymentPromiseUnit: 'month',
                billAmount: 100,
                receipts: [],
                finalBalance: 100,
                daysStatus: {
                  isFullyPaid: false,
                  days: 10,
                  months: 0,
                  remainingDays: 10,
                },
              },
            ],
            unallocatedReceipts: [],
            totalBillAmount: 100,
            totalReceived: 0,
            totalOutstanding: 100,
            totalUnallocated: 0,
          },
        ],
      },
      {
        hideZero: false,
        hideStatus: true,
        selectedHead: HEAD,
      },
    );

    expect(payload.rows[0].billDate).toContain('due: 3 months');
  });

  it('exports Combined titles and tier breakdowns', () => {
    const payload = buildBillsAgingExportPayload(
      {
        headName: 'All parties',
        asOfDate: '2026-06-01',
        accounts: [
          {
            accountId: 1,
            accountName: 'Customer',
            accountCode: 'CUSTOMER',
            bills: [
              {
                billNumber: '410',
                billPercentage: '-',
                billDate: '2026-01-01',
                tierBreakdown: '20% — 100\nT · 28% — 200',
                billAmount: 300,
                receipts: [],
                finalBalance: 300,
                daysStatus: {
                  isFullyPaid: false,
                  days: 151,
                  months: 5,
                  remainingDays: 0,
                },
              },
            ],
            unallocatedReceipts: [],
            totalBillAmount: 300,
            totalReceived: 0,
            totalOutstanding: 300,
            totalUnallocated: 0,
          },
        ],
      },
      {
        hideZero: false,
        hideStatus: false,
        selectedHead: ALL_PARTIES_HEAD,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        selectedDate: new Date('2026-06-01T00:00:00.000Z'),
        visibleColumns: new Set([
          'accountCode',
          'billNumber',
          'billDate',
          'tierBreakdown',
          'balance',
        ]),
        familyMode: true,
      },
    );

    expect(payload.title).toBe('Combined Bills Aging');
    expect(payload.rows[0].tierBreakdown).toBe('20% — 100\nT · 28% — 200');
    expect(payload.rows[0].accountName).toBe('Customer');
    expect(payload.columns.map((column) => column.key)).toContain(
      'tierBreakdown',
    );
    expect(payload.columns.map((column) => column.key)).not.toContain(
      'accountName',
    );
    expect(payload.columns.map((column) => column.key)).not.toContain('city');
    expect(
      payload.columns.find((column) => column.key === 'billDate')?.readingOrder,
    ).toBeUndefined();
  });

  it('renders the customer selector before the head selector', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    const customerSelect = screen.getByTestId('customer-select');
    const headSelect = screen.getAllByTestId('head-select')[0];
    const position = customerSelect.compareDocumentPosition(headSelect);

    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('offers an "All parties" head option above the agent heads', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    const optionValues = screen
      .getAllByTestId('head-option')
      .map((option) => option.getAttribute('data-value'));
    expect(optionValues).toContain(ALL_PARTIES_HEAD);
    expect(optionValues).toContain(HEAD);
    expect(optionValues).toContain(OTHER_HEAD);
  });

  it('disambiguates all-parties options with name + code + head and searches the head too', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    await waitFor(() => expect(customerSelectProps.options).toHaveLength(2));
    expect(customerSelectProps.placeholder).toBe('All customers');
    expect(customerSelectProps.searchFields).toEqual([
      'name',
      'code',
      'headName',
    ]);

    // the custom label renderer carries name + code + agent head
    const label = render(
      <div data-testid="option-label">
        {customerSelectProps.renderSelectItem(customerSelectProps.options[0])}
      </div>,
    );
    const labelText = label.getByTestId('option-label').textContent;
    expect(labelText).toContain('KITAB GHAR (RWP-KITAB)');
    expect(labelText).toContain(HEAD);
  });

  it('keeps plain labels and the computed-report options under a specific head', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    await act(async () => {
      headSelectProps.onValueChange(HEAD);
    });

    await waitFor(() =>
      expect(customerSelectProps.placeholder).toBe('All customers'),
    );
    expect(customerSelectProps.renderSelectItem).toBeUndefined();
    expect(customerSelectProps.searchFields).toBeUndefined();
    // options come from the computed report for that head only
    await waitFor(() =>
      expect(
        customerSelectProps.options.map((option: any) => option.id),
      ).toEqual([DUP_ACCOUNT_A.id]),
    );
  });

  it('always tags heads on screen but only prints them for multi-head selections', async () => {
    // both accounts carry an opening balance so both render report sections
    (window as any).electron.getLedgerBalancesForAccountIdsAsOfDate = jest.fn(
      async () => ({
        [DUP_ACCOUNT_A.id]: { balance: 45000, balanceType: 'Dr' },
        [DUP_ACCOUNT_B.id]: { balance: 12000, balanceType: 'Dr' },
      }),
    );
    const { container } = render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');
    await waitFor(() => {
      expect(screen.getAllByText(`— ${HEAD}`).length).toBeGreaterThan(0);
      expect(screen.getAllByText(`— ${OTHER_HEAD}`).length).toBeGreaterThan(0);
    });

    const printRegion = () =>
      Array.from(container.querySelectorAll('div.hidden.print\\:block')).find(
        (el) => el.querySelector('table'),
      ) as HTMLElement;

    // one head selected via customer filter: the screen keeps its head tag, print stays plain
    await act(async () => {
      customerSelectProps.onChange([String(DUP_ACCOUNT_A.id)]);
    });
    await waitFor(() => {
      expect(screen.getAllByText(`— ${HEAD}`).length).toBeGreaterThan(0);
      expect(screen.queryByText(`— ${OTHER_HEAD}`)).not.toBeInTheDocument();
    });
    expect(printRegion().textContent).not.toContain(`— ${HEAD}`);

    // a second head joins the selection: print now carries both heads
    await act(async () => {
      customerSelectProps.onChange([
        String(DUP_ACCOUNT_A.id),
        String(DUP_ACCOUNT_B.id),
      ]);
    });
    await waitFor(() =>
      expect(printRegion().textContent).toContain(`— ${HEAD}`),
    );
    expect(printRegion().textContent).toContain(`— ${OTHER_HEAD}`);
    expect(screen.getAllByText(`— ${OTHER_HEAD}`).length).toBeGreaterThan(0);
  });

  it('displays customer phone numbers in the account card', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    await waitFor(() => {
      expect(screen.getByText('051-5558320')).toBeInTheDocument();
    });
  });

  it('renders dynamic account type variants from item types', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    const options = screen
      .getAllByTestId('head-option')
      .map((opt) => opt.textContent);
    expect(options).toContain('All Types');
    expect(options).toContain('Base');
    expect(options).toContain('Type T');
  });

  it('renders overdue age and discount percent filter options', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    const options = screen
      .getAllByTestId('head-option')
      .map((opt) => opt.textContent);
    expect(options).toContain('All Overdue');
    expect(options).toContain('> 30 Days');
    expect(options).toContain('> 45 Days');
    expect(options).toContain('> 60 Days (2M)');
    expect(options).toContain('> 90 Days (3M)');
    expect(options).toContain('All Discounts');
    expect(options).toContain('≥ 15%');
    expect(options).toContain('≥ 20%');
    expect(options).toContain('≥ 25%');
    expect(options).toContain('≥ 30%');
    expect(options).toContain('Custom %');
  });

  it('renders sorting options including code, due amount, overdue days, discount, and name', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    const options = screen
      .getAllByTestId('head-option')
      .map((opt) => opt.textContent);
    expect(options).toContain('Code (Default)');
    expect(options).toContain('Due: Highest First');
    expect(options).toContain('Due: Lowest First');
    expect(options).toContain('Overdue: Oldest First');
    expect(options).toContain('Discount: Highest First');
    expect(options).toContain('Name (A–Z)');
    expect(options).toContain('City (A–Z)');
  });

  it('switches the report body to Urdu and keeps cheque overlay labels English', async () => {
    render(<BillsAgingPage />);
    await screen.findByText('Bills Aging');

    await act(async () => {
      screen.getByRole('button', { name: 'اردو' }).click();
    });

    expect(
      await screen.findByRole('heading', { name: 'Bills Aging' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Total outstanding')).toBeInTheDocument();
    expect(screen.queryByText('بلوں کی عمر')).not.toBeInTheDocument();
    expect(screen.queryByText('کل واجب الادا')).not.toBeInTheDocument();
    expect(window.electron.store.set).toHaveBeenCalledWith(
      'reports.billsAging.filters',
      { familyMode: false, language: 'ur' },
    );
  });

  it('exports Urdu titles and status text', () => {
    const payload = buildBillsAgingExportPayload(
      {
        headName: 'All parties',
        asOfDate: '2026-06-01',
        accounts: [
          {
            accountId: 1,
            accountName: 'Customer',
            accountNameUrdu: 'گاہک',
            city: 'Lahore',
            cityUrdu: 'لاہور',
            accountCode: 'CUSTOMER',
            bills: [
              {
                billNumber: 'Opening Balance',
                billPercentage: '-',
                billDate: '2026-01-01',
                billAmount: 300,
                receipts: [],
                finalBalance: 300,
                daysStatus: {
                  isFullyPaid: false,
                  days: 151,
                  months: 5,
                  remainingDays: 0,
                },
              },
              {
                billNumber: '12',
                billPercentage: '-',
                billDate: '2026-02-01',
                billAmount: 100,
                receipts: [],
                finalBalance: 100,
                daysStatus: {
                  isFullyPaid: false,
                  days: 120,
                  months: 4,
                  remainingDays: 0,
                },
              },
            ],
            unallocatedReceipts: [],
            totalBillAmount: 400,
            totalReceived: 0,
            totalOutstanding: 400,
            totalUnallocated: 0,
          },
        ],
      },
      {
        hideZero: false,
        hideStatus: false,
        selectedHead: ALL_PARTIES_HEAD,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        selectedDate: new Date('2026-06-01T00:00:00.000Z'),
        language: 'ur',
      },
    );

    expect(payload.title).toBe('Bills Aging');
    expect(
      payload.columns.find((column) => column.key === 'accountCode')?.header,
    ).toBe('اکاؤنٹ کوڈ');
    expect(payload.rows[0].billNumber).toBe('ابتدائی بقایا');
    expect(payload.rows[0].accountName).toBe('گاہک');
    expect(payload.rows[0].city).toBe('لاہور');
    expect(payload.rows[1].city).toBe('//');
    expect(
      payload.columns.find((column) => column.key === 'city')?.header,
    ).toBe('شہر');
    expect(payload.rows[0].billDate).toBe('1 جنوری 2026');
    expect(payload.rows[0].daysStatus).toBe('5 مہینے سے زائد');
    expect(payload.columns.map((column) => column.header)).toContain('بل نمبر');
    expect(payload.columns.map((column) => column.key)).toContain(
      'accountName',
    );
    expect(
      payload.columns.find((column) => column.key === 'accountName')?.header,
    ).toBe('اکاؤنٹ نام');
    expect(
      payload.columns.find((column) => column.key === 'billDate')?.readingOrder,
    ).toBe('rtl');
    expect(
      payload.columns.find((column) => column.key === 'daysStatus')
        ?.readingOrder,
    ).toBe('rtl');
  });
});
