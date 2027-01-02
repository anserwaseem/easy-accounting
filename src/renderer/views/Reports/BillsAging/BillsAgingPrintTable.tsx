import React, { type FC, useMemo } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  TableFooter,
} from 'renderer/shad/ui/table';
import { getFormattedCurrencyInt, getFixedNumber } from 'renderer/lib/utils';
import { formatJournalDiscountLabel } from '@/lib/journalDiscountLabel';
import { BillDateWithDue } from './BillDateWithDue';
import type { BillsAging, BillsAgingRow } from './types';
import {
  agingStatusText,
  billsAgingLabels,
  markRepeatedAgingCities,
  REPEATED_CITY,
  localizedAgingBillNumber,
  type BillsAgingLanguage,
} from './billsAgingLabels';
import { localizedLabel } from '@/lib/localizedLabel';
import './PrintStyles.css';

interface BillsAgingPrintTableProps {
  billsAging: BillsAging;
  hideZeroRows?: boolean;
  hideStatus?: boolean;
  /** all-parties scope: tag each account row with its agent head */
  showHeadNames?: boolean;
  /** visible column ids; defaults to every column when omitted */
  visibleColumns?: ReadonlySet<string>;
  language?: BillsAgingLanguage;
}

export const buildBillsAgingRows = (
  billsAging: BillsAging,
  hideZeroRows = false,
  language: BillsAgingLanguage = 'en',
): BillsAgingRow[] => {
  const { accounts } = billsAging;

  // create flat array of all rows (bills + unallocated receipts) for print
  const allRows: BillsAgingRow[] = [];

  accounts.forEach((account) => {
    const visibleBills = hideZeroRows
      ? account.bills.filter((b) => getFixedNumber(b.finalBalance, 0) !== 0)
      : account.bills;
    const accountFields = {
      accountId: account.accountId,
      accountCode: account.accountCode,
      accountName: account.accountName,
      accountNameUrdu: account.accountNameUrdu,
      city: account.city,
      cityUrdu: account.cityUrdu,
      headName: account.headName,
      headNameUrdu: account.headNameUrdu,
    };

    // add bill rows
    visibleBills.forEach((bill) => {
      allRows.push({
        ...accountFields,
        billNumber: localizedAgingBillNumber(bill.billNumber, language),
        billDate: bill.billDate,
        paymentPromiseCount: bill.paymentPromiseCount,
        paymentPromiseUnit: bill.paymentPromiseUnit,
        billPercentage: bill.billPercentage,
        tierBreakdown: bill.tierBreakdown,
        balance: bill.finalBalance,
        daysStatus: bill.daysStatus,
        sortKey: `${account.accountCode?.toString()?.trim() || ''}-${
          bill.billDate
        }-${bill.billNumber}`,
      });
    });

    // add unallocated receipts
    account.unallocatedReceipts.forEach((receipt) => {
      allRows.push({
        ...accountFields,
        billNumber: localizedAgingBillNumber('Unallocated Receipt', language),
        billDate: receipt.receivedDate,
        billPercentage: '-',
        balance: -receipt.receivedAmount,
        sortKey: `${
          account.accountCode?.toString()?.trim() || ''
        }-unallocated-${receipt.receivedDate}`,
      });
    });

    // leftover pending cheques after FIFO onto bills
    (account.unallocatedCheques ?? []).forEach((cheque) => {
      allRows.push({
        ...accountFields,
        billNumber: `Unallocated Chq#${cheque.chequeNumber}`,
        billDate: cheque.dueDate || '-',
        billPercentage: '-',
        balance: -cheque.amount,
        sortKey: `${
          account.accountCode?.toString()?.trim() || ''
        }-unallocated-chq-${cheque.chequeNumber}-${cheque.dueDate}`,
      });
    });
  });

  markRepeatedAgingCities(allRows, language);
  return allRows;
};

export const BillsAgingPrintTable: FC<BillsAgingPrintTableProps> = React.memo(
  ({
    billsAging,
    hideZeroRows = false,
    hideStatus = false,
    showHeadNames = false,
    visibleColumns: visibleColumnsOption,
    language = 'en',
  }: BillsAgingPrintTableProps) => {
    const labels = billsAgingLabels(language);
    const allRows = useMemo(
      () => buildBillsAgingRows(billsAging, hideZeroRows, language),
      [billsAging, hideZeroRows, language],
    );

    const visibleColumns =
      visibleColumnsOption ??
      new Set([
        'accountCode',
        'accountName',
        'city',
        'billNumber',
        'tierBreakdown',
        'billDate',
        'billPercentage',
        'balance',
        'daysStatus',
      ]);
    const vc = (id: string): boolean => visibleColumns.has(id);
    const showDaysStatus = !hideStatus && vc('daysStatus');
    const showTierBreakdown =
      vc('tierBreakdown') && allRows.some((row) => row.tierBreakdown);

    // calculate total balance (rounded)
    const totalBalance = useMemo(
      () =>
        getFixedNumber(
          allRows.reduce((sum, row) => sum + row.balance, 0),
          0,
        ),
      [allRows],
    );

    const labelSpan =
      (vc('accountCode') ? 1 : 0) +
      (vc('accountName') ? 1 : 0) +
      (vc('city') ? 1 : 0) +
      (vc('billNumber') ? 1 : 0) +
      (showTierBreakdown ? 1 : 0) +
      (vc('billDate') ? 1 : 0) +
      (vc('billPercentage') ? 1 : 0);

    return (
      <div
        className="overflow-x-auto"
        dir={language === 'ur' ? 'rtl' : 'ltr'}
        lang={language === 'ur' ? 'ur' : 'en'}
      >
        <Table
          className="border-collapse bills-aging-print-table print-tfoot-no-repeat"
          style={{ width: 'auto', maxWidth: '100%' }}
        >
          <TableHeader>
            <TableRow>
              {vc('accountCode') && <TableCell>{labels.accountCode}</TableCell>}
              {vc('accountName') && <TableCell>{labels.accountName}</TableCell>}
              {vc('city') && <TableCell>{labels.city}</TableCell>}
              {vc('billNumber') && <TableCell>{labels.billNumber}</TableCell>}
              {showTierBreakdown && (
                <TableCell>{labels.tierBreakdown}</TableCell>
              )}
              {vc('billDate') && <TableCell>{labels.billDate}</TableCell>}
              {vc('billPercentage') && <TableCell>%</TableCell>}
              {vc('balance') && (
                <TableCell
                  className="text-right"
                  style={{ padding: '0.5px 4px' }}
                >
                  {labels.balance}
                </TableCell>
              )}
              {showDaysStatus && <TableCell>{labels.daysStatus}</TableCell>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {allRows.map((row, index) => (
              <TableRow
                key={`row-${row.accountId ?? 'account'}-${index}-${
                  row.sortKey ?? ''
                }`}
              >
                {vc('accountCode') && (
                  <TableCell>
                    {row.accountCode}
                    {showHeadNames && row.headName
                      ? ` — ${localizedLabel(
                          language,
                          row.headName,
                          row.headNameUrdu,
                        )}`
                      : ''}
                  </TableCell>
                )}
                {vc('accountName') && (
                  <TableCell>
                    {localizedLabel(
                      language,
                      row.accountName,
                      row.accountNameUrdu,
                    )}
                  </TableCell>
                )}
                {vc('city') && (
                  <TableCell
                    className={
                      row.cityDisplay === REPEATED_CITY
                        ? 'aging-city-repeat'
                        : undefined
                    }
                  >
                    {row.cityDisplay ??
                      localizedLabel(language, row.city, row.cityUrdu)}
                  </TableCell>
                )}
                {vc('billNumber') && <TableCell>{row.billNumber}</TableCell>}
                {showTierBreakdown && (
                  <TableCell className="whitespace-pre-line">
                    {row.tierBreakdown ?? ''}
                  </TableCell>
                )}
                {vc('billDate') && (
                  <TableCell>
                    {row.billDate === '-' ? (
                      '-'
                    ) : (
                      <BillDateWithDue
                        billDate={row.billDate}
                        paymentPromiseCount={row.paymentPromiseCount}
                        paymentPromiseUnit={row.paymentPromiseUnit}
                        language={language}
                      />
                    )}
                  </TableCell>
                )}
                {vc('billPercentage') && (
                  <TableCell>
                    {formatJournalDiscountLabel(row.billPercentage)}
                  </TableCell>
                )}
                {vc('balance') && (
                  <TableCell
                    className="text-right"
                    style={{ padding: '0.5px 4px' }}
                  >
                    {getFormattedCurrencyInt(row.balance, {
                      withoutCurrency: true,
                    })}
                  </TableCell>
                )}
                {showDaysStatus && (
                  <TableCell>
                    {row.daysStatus ? (
                      <span>{agingStatusText(row.daysStatus, language)}</span>
                    ) : (
                      '-'
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              {labelSpan > 0 ? (
                <TableCell colSpan={labelSpan} className="text-right">
                  {labels.totalBalance}:
                </TableCell>
              ) : null}
              {vc('balance') && (
                <TableCell className="text-right">
                  {getFormattedCurrencyInt(totalBalance, {
                    withoutCurrency: true,
                  })}
                </TableCell>
              )}
              {showDaysStatus && <TableCell />}
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    );
  },
);

export default BillsAgingPrintTable;
