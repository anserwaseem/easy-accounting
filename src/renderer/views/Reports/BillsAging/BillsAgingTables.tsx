import React, { type FC, useMemo, useCallback, useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type {
  InvoiceItemView,
  InvoiceView,
  PendingChequeHeldByAccount,
} from '@/types';
import { formatJournalDiscountLabel } from '@/lib/journalDiscountLabel';
import {
  chargedUnitPrice,
  lineHasNetPrice,
  netRateOffer,
} from '@/lib/invoiceLineAmount';
import { Virtuoso } from 'react-virtuoso';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from 'renderer/shad/ui/table';
import { getFormattedCurrencyInt, getFixedNumber } from 'renderer/lib/utils';
import {
  formatLocalizedDisplayDayMonth,
  getLocalizedDisplayDateParts,
} from '@/lib/displayDate';
import { DateCell } from '@/renderer/components/common/DateCell';
import { BillDateWithDue } from './BillDateWithDue';
import { formatPaymentPromiseDue } from '@/lib/paymentPromise';
import { useIsMobile } from '@/renderer/hooks/useIsMobile';
import type { BillReceipt, BillsAging, BillsAgingAccount } from './types';
import {
  agingStatusText,
  billsAgingLabels,
  localizedAgingBillNumber,
  type BillsAgingLanguage,
} from './billsAgingLabels';
import { localizedLabel } from '@/lib/localizedLabel';

interface BillsAgingTablesProps {
  billsAging: BillsAging;
  hideZeroRows?: boolean;
  hideStatus?: boolean;
  /** all-parties scope: tag each account section with its agent head */
  showHeadNames?: boolean;
  /** pending cheque custody overlay (does not change outstanding) */
  includeCheques?: boolean;
  heldForAccount?: (account: BillsAgingAccount) => PendingChequeHeldByAccount;
  language?: BillsAgingLanguage;
}

const receiptDateLabel = (
  receipt: BillReceipt,
  language: BillsAgingLanguage,
): string => {
  if (!receipt.receivedDate) return receipt.kind === 'cheque' ? 'No due' : '';
  if (language === 'ur') {
    return formatLocalizedDisplayDayMonth(receipt.receivedDate, 'ur');
  }
  try {
    return format(new Date(receipt.receivedDate), 'MMM dd');
  } catch {
    return receipt.receivedDate;
  }
};

/** compact receipt date; urdu isolates the day so rtl does not flip it */
const ReceiptDateText: FC<{
  receipt: BillReceipt;
  language: BillsAgingLanguage;
}> = ({ receipt, language }) => {
  if (language !== 'ur' || !receipt.receivedDate) {
    return <>{receiptDateLabel(receipt, language)}</>;
  }
  const parts = getLocalizedDisplayDateParts(receipt.receivedDate, 'ur');
  if (!parts) return <>{receiptDateLabel(receipt, language)}</>;
  return (
    <>
      <span dir="ltr">{parts.day}</span> {parts.month}
    </>
  );
};

/** cash receipt or pending-cheque FIFO step under Received */
const ReceiptAmountCell: FC<{
  receipt: BillReceipt;
  language: BillsAgingLanguage;
}> = ({ receipt, language }) => (
  <>
    <div className="whitespace-nowrap text-xs text-muted-foreground">
      <ReceiptDateText receipt={receipt} language={language} />
      {receipt.kind === 'cheque' ? (
        <span className="ml-1">Chq#{receipt.chequeNumber?.trim() || '—'}</span>
      ) : null}
    </div>
    <div>
      {getFormattedCurrencyInt(receipt.receivedAmount, {
        withoutCurrency: true,
      })}
    </div>
  </>
);

const chargeHitsAccount = (
  invoice: InvoiceView,
  accountIds: number[],
  chargeAccountId?: number | null,
): boolean => {
  if (chargeAccountId != null && chargeAccountId > 0) {
    return accountIds.includes(chargeAccountId);
  }
  return !invoice.invoiceItems.some(
    (item) =>
      item.accountId != null &&
      item.accountId > 0 &&
      !accountIds.includes(item.accountId),
  );
};

const toNumberSafe = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const BillLineRow: FC<{ item: InvoiceItemView }> = ({ item }) => {
  const offer = netRateOffer(item);
  return (
    <tr>
      <td className="py-1 pr-3">{item.inventoryItemName}</td>
      <td className="py-1 pr-3 text-right tabular-nums">{item.quantity}</td>
      <td className="py-1 pr-3 text-right tabular-nums">
        <div>{chargedUnitPrice(item).toFixed(2)}</div>
        {offer ? (
          <div className="text-xs text-muted-foreground">
            {offer.fullPrice.toFixed(2)} · {offer.discount}%
          </div>
        ) : null}
      </td>
      <td className="py-1 pr-3 text-right tabular-nums">
        {lineHasNetPrice(item.netPrice) ? '' : `${item.discount}%`}
      </td>
      <td className="py-1 text-right tabular-nums">
        {toNumberSafe(item.discountedPrice).toFixed(2)}
      </td>
    </tr>
  );
};

const BillLinePanel: FC<{
  invoice: InvoiceView | null;
  accountId: number;
  memberAccountIds?: number[];
  language: BillsAgingLanguage;
}> = ({ invoice, accountId, memberAccountIds, language }) => {
  const labels = billsAgingLabels(language);
  if (!invoice) {
    return (
      <p className="text-sm text-muted-foreground">{labels.loadingLines}</p>
    );
  }
  const accountIds = memberAccountIds ?? [accountId];
  const lines = invoice.invoiceItems.filter((item) => {
    if (item.accountId == null || item.accountId <= 0) return true;
    return accountIds.includes(item.accountId);
  });
  const showShipping = chargeHitsAccount(
    invoice,
    accountIds,
    invoice.shippingAccountId,
  );
  const showExtra = chargeHitsAccount(
    invoice,
    accountIds,
    invoice.extraDiscountAccountId,
  );
  return (
    <table className="w-full max-w-xl text-sm">
      <thead>
        <tr className="text-start text-muted-foreground">
          <th className="py-1 pr-3 font-medium">{labels.item}</th>
          <th className="py-1 pr-3 font-medium text-right">{labels.qty}</th>
          <th className="py-1 pr-3 font-medium text-right">{labels.price}</th>
          <th className="py-1 pr-3 font-medium text-right">{labels.disc}</th>
          <th className="py-1 font-medium text-right">{labels.amount}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((item) => (
          <BillLineRow
            key={`${item.inventoryId}-${item.inventoryItemName}`}
            item={item}
          />
        ))}
        <tr className="border-t font-medium">
          <td className="py-1 pr-3" colSpan={4}>
            {labels.subtotal}
          </td>
          <td className="py-1 text-right tabular-nums">
            {lines
              .reduce(
                (sum, item) => sum + toNumberSafe(item.discountedPrice),
                0,
              )
              .toFixed(2)}
          </td>
        </tr>
        {showExtra && toNumberSafe(invoice.extraDiscount) > 0 ? (
          <tr>
            <td className="py-1 pr-3" colSpan={4}>
              {labels.extraDiscount}
            </td>
            <td className="py-1 text-right tabular-nums">
              −{toNumberSafe(invoice.extraDiscount).toFixed(2)}
            </td>
          </tr>
        ) : null}
        {showShipping && toNumberSafe(invoice.shippingCharges) > 0 ? (
          <tr>
            <td className="py-1 pr-3" colSpan={4}>
              {labels.shipping}
            </td>
            <td className="py-1 text-right tabular-nums">
              {toNumberSafe(invoice.shippingCharges).toFixed(2)}
            </td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
};

interface AccountCardProps {
  account: BillsAgingAccount;
  hideZeroRows?: boolean;
  hideStatus?: boolean;
  showHeadNames?: boolean;
  includeCheques?: boolean;
  heldForAccount?: (account: BillsAgingAccount) => PendingChequeHeldByAccount;
  language?: BillsAgingLanguage;
}

const AccountCard: FC<AccountCardProps> = React.memo(
  ({
    account,
    hideZeroRows = false,
    hideStatus = false,
    showHeadNames = false,
    includeCheques = false,
    heldForAccount,
    language = 'en',
  }: AccountCardProps) => {
    const isMobile = useIsMobile();
    const labels = billsAgingLabels(language);
    const visibleBills = useMemo(() => {
      return hideZeroRows
        ? account.bills.filter((b) => getFixedNumber(b.finalBalance, 0) !== 0)
        : account.bills;
    }, [account.bills, hideZeroRows]);

    const activeReceiptIndexes = useMemo(() => {
      const hasActiveFilters = hideZeroRows || hideStatus;
      if (!hasActiveFilters) {
        const maxReceipts = Math.max(
          ...account.bills.map((bill) => bill.receipts.length),
          0,
        );
        return Array.from({ length: maxReceipts }, (_, i) => i);
      }
      const set = new Set<number>();
      visibleBills.forEach((bill) => {
        bill.receipts.forEach((receipt, idx) => {
          if (receipt && receipt.receivedAmount > 0) set.add(idx);
        });
      });
      return Array.from(set).sort((a, b) => a - b);
    }, [account.bills, hideZeroRows, hideStatus, visibleBills]);

    const [openInvoiceId, setOpenInvoiceId] = useState<number | null>(null);
    const [openInvoice, setOpenInvoice] = useState<InvoiceView | null>(null);

    const toggleBillLines = useCallback(
      (invoiceId: number) => {
        if (openInvoiceId === invoiceId) {
          setOpenInvoiceId(null);
          setOpenInvoice(null);
          return;
        }
        setOpenInvoiceId(invoiceId);
        setOpenInvoice(null);
        window.electron
          .getInvoice(invoiceId)
          .then((invoice) => {
            setOpenInvoice(invoice);
          })
          .catch((error: unknown) => {
            console.error('Error loading bill lines', error);
          });
      },
      [openInvoiceId],
    );

    const outstanding =
      account.totalOutstanding - (account.totalUnallocated || 0);
    const isPositive = getFixedNumber(outstanding, 0) > 0;
    const chequeHeld = includeCheques ? heldForAccount?.(account) : undefined;
    const heldAmount = chequeHeld?.heldAmount ?? 0;
    const netAfterCheques = outstanding - heldAmount;

    return (
      <div
        className="bills-aging-account border rounded-lg p-4 max-w-full overflow-hidden bg-card shadow-xs"
        dir={language === 'ur' ? 'rtl' : 'ltr'}
        lang={language === 'ur' ? 'ur' : 'en'}
      >
        <div className="mb-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold">
              {account.accountCode} (
              {localizedLabel(
                language,
                account.accountName,
                account.accountNameUrdu,
              )}
              )
              {showHeadNames && account.headName && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  —{' '}
                  {localizedLabel(
                    language,
                    account.headName,
                    account.headNameUrdu,
                  )}
                </span>
              )}
            </h3>
            {account.memberTierLabels?.length ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {labels.tiers}: {account.memberTierLabels.join(', ')}
              </p>
            ) : null}
            {(account.phone1 || account.phone2) && (
              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-400 dark:text-slate-500">
                <span className="text-slate-400">📞</span>
                <span>
                  {[account.phone1, account.phone2].filter(Boolean).join(' / ')}
                </span>
              </div>
            )}
          </div>
          <div className="text-sm text-muted-foreground mt-1">
            {labels.totalBills}:{' '}
            {getFormattedCurrencyInt(account.totalBillAmount, {
              withoutCurrency: true,
            })}{' '}
            | {billsAgingLabels('en').received}:{' '}
            {getFormattedCurrencyInt(account.totalReceived, {
              withoutCurrency: true,
            })}{' '}
            | {labels.outstanding}:{' '}
            <span
              className={`font-medium ${
                isPositive ? 'text-red-600' : 'text-green-600'
              }`}
            >
              {getFormattedCurrencyInt(outstanding, {
                withoutCurrency: true,
              })}
            </span>
            {includeCheques ? (
              <>
                {' '}
                | Cheques held:{' '}
                <span className="font-medium tabular-nums text-foreground">
                  {getFormattedCurrencyInt(heldAmount, {
                    withoutCurrency: true,
                  })}
                </span>
                {(chequeHeld?.unspecifiedCount ?? 0) > 0 ? (
                  <span className="text-xs">
                    {' '}
                    ({chequeHeld!.unspecifiedCount} TBD)
                  </span>
                ) : null}{' '}
                | Net after cheques:{' '}
                <span className="font-medium tabular-nums text-foreground">
                  {getFormattedCurrencyInt(netAfterCheques, {
                    withoutCurrency: true,
                  })}
                </span>
              </>
            ) : null}
          </div>
        </div>

        {visibleBills.length > 0 && (
          <>
            {/* On a phone the table scrolls sideways with the amount
              columns off the edge. The bill becomes a card instead:
              the bill number and the amount head it, and each receipt
              is a labelled row. */}
            {isMobile ? (
              <div className="flex flex-col gap-2 sm:hidden">
                {visibleBills.map((bill) => {
                  const linesOpen =
                    bill.invoiceId != null && openInvoiceId === bill.invoiceId;
                  const due = formatPaymentPromiseDue(
                    bill.paymentPromiseCount,
                    bill.paymentPromiseUnit,
                    language,
                  );
                  return (
                    <div
                      key={`${account.accountId}-${bill.billNumber}-${bill.billDate}`}
                      className="rounded-lg border bg-card p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[15px] font-medium">
                            {labels.bill}{' '}
                            {localizedAgingBillNumber(
                              bill.billNumber,
                              language,
                            )}
                            {bill.invoiceId != null ? (
                              <button
                                type="button"
                                className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-sm hover:bg-muted"
                                aria-expanded={linesOpen}
                                aria-label={
                                  linesOpen
                                    ? labels.hideBillLines
                                    : labels.showBillLines
                                }
                                onClick={() => {
                                  if (bill.invoiceId != null) {
                                    toggleBillLines(bill.invoiceId);
                                  }
                                }}
                              >
                                {linesOpen ? (
                                  <ChevronDown size={16} />
                                ) : (
                                  <ChevronRight size={16} />
                                )}
                              </button>
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatJournalDiscountLabel(bill.billPercentage)} ·{' '}
                            <DateCell
                              value={bill.billDate}
                              language={language}
                            />
                          </p>
                          {due ? (
                            <p className="text-xs text-muted-foreground">
                              {due}
                            </p>
                          ) : null}
                          {bill.tierBreakdown ? (
                            <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
                              {bill.tierBreakdown}
                            </p>
                          ) : null}
                        </div>
                        <p className="shrink-0 text-right text-[15px] font-semibold tabular-nums">
                          {getFormattedCurrencyInt(bill.billAmount, {
                            withoutCurrency: true,
                          })}
                        </p>
                      </div>

                      <dl className="mt-2 flex flex-col gap-1 border-t pt-2">
                        {activeReceiptIndexes.map((i) => {
                          const receipt = bill.receipts[i];
                          return (
                            <div
                              key={`receipt-card-${i}`}
                              className="flex items-baseline justify-between gap-3"
                            >
                              <dt className="shrink-0 text-xs text-muted-foreground">
                                {labels.received} {i + 1}
                              </dt>
                              <dd className="text-right text-sm tabular-nums">
                                {receipt ? (
                                  <ReceiptAmountCell
                                    receipt={receipt}
                                    language={language}
                                  />
                                ) : (
                                  '-'
                                )}
                              </dd>
                            </div>
                          );
                        })}
                        {!hideStatus ? (
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-xs text-muted-foreground">
                              {labels.status}
                            </dt>
                            <dd
                              className={`text-right text-sm font-medium whitespace-pre-line leading-tight ${
                                bill.daysStatus.isFullyPaid
                                  ? 'text-green-600'
                                  : 'text-red-600'
                              }`}
                            >
                              {agingStatusText(bill.daysStatus, language, true)}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <div className="hidden overflow-x-auto shadow-md sm:block">
              <Table className="border-collapse w-full">
                <TableHeader>
                  <TableRow className="bg-gray-200 dark:bg-gray-900 whitespace-nowrap">
                    <TableCell className="w-[120px] align-bottom">
                      {labels.billNumber}
                    </TableCell>
                    <TableCell className="w-[100px] align-bottom">
                      {labels.billPercent}
                    </TableCell>
                    <TableCell className="w-[140px] align-bottom">
                      {labels.billDate}
                    </TableCell>
                    <TableCell className="w-[120px] text-right align-bottom">
                      {labels.billAmount}
                    </TableCell>
                    {activeReceiptIndexes.map((i) => (
                      <React.Fragment key={`receipt-head-${i}`}>
                        <TableCell className="w-[120px] text-right align-bottom">
                          {labels.received} {i + 1}
                        </TableCell>
                        <TableCell className="w-[120px] text-right align-bottom">
                          {labels.balance} {i + 1}
                        </TableCell>
                      </React.Fragment>
                    ))}
                    {!hideStatus && (
                      <TableCell className="w-[120px] text-center align-bottom">
                        {labels.daysStatus}
                      </TableCell>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleBills.map((bill) => {
                    const columnCount =
                      4 +
                      activeReceiptIndexes.length * 2 +
                      (hideStatus ? 0 : 1);
                    const linesOpen =
                      bill.invoiceId != null &&
                      openInvoiceId === bill.invoiceId;
                    return (
                      <React.Fragment
                        key={`${account.accountId}-${bill.billNumber}-${bill.billDate}`}
                      >
                        <TableRow>
                          <TableCell className="font-medium align-bottom">
                            <div>
                              <span className="inline-flex items-center gap-1">
                                {localizedAgingBillNumber(
                                  bill.billNumber,
                                  language,
                                )}
                                {bill.invoiceId != null ? (
                                  <button
                                    type="button"
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-sm hover:bg-muted"
                                    aria-expanded={linesOpen}
                                    aria-label={
                                      linesOpen
                                        ? labels.hideBillLines
                                        : labels.showBillLines
                                    }
                                    onClick={() => {
                                      if (bill.invoiceId != null) {
                                        toggleBillLines(bill.invoiceId);
                                      }
                                    }}
                                  >
                                    {linesOpen ? (
                                      <ChevronDown size={14} />
                                    ) : (
                                      <ChevronRight size={14} />
                                    )}
                                  </button>
                                ) : null}
                              </span>
                              {bill.tierBreakdown ? (
                                <div className="mt-1 whitespace-pre-line text-xs font-normal text-muted-foreground">
                                  {bill.tierBreakdown}
                                </div>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="align-bottom">
                            {formatJournalDiscountLabel(bill.billPercentage)}
                          </TableCell>
                          <TableCell className="align-bottom">
                            <BillDateWithDue
                              billDate={bill.billDate}
                              paymentPromiseCount={bill.paymentPromiseCount}
                              paymentPromiseUnit={bill.paymentPromiseUnit}
                              language={language}
                            />
                          </TableCell>
                          <TableCell className="text-right align-bottom">
                            {getFormattedCurrencyInt(bill.billAmount, {
                              withoutCurrency: true,
                            })}
                          </TableCell>
                          {activeReceiptIndexes.map((i) => {
                            const receipt = bill.receipts[i];
                            return (
                              <React.Fragment key={`receipt-cell-${i}`}>
                                <TableCell className="text-right align-bottom">
                                  {receipt ? (
                                    <ReceiptAmountCell
                                      receipt={receipt}
                                      language={language}
                                    />
                                  ) : (
                                    '-'
                                  )}
                                </TableCell>
                                <TableCell className="text-right align-bottom">
                                  {receipt
                                    ? getFormattedCurrencyInt(receipt.balance, {
                                        withoutCurrency: true,
                                      })
                                    : '-'}
                                </TableCell>
                              </React.Fragment>
                            );
                          })}
                          {!hideStatus && (
                            <TableCell className="text-center align-bottom">
                              <span
                                className={`text-sm font-medium whitespace-pre-line leading-tight ${
                                  bill.daysStatus.isFullyPaid
                                    ? 'text-green-600'
                                    : 'text-red-600'
                                }`}
                              >
                                {agingStatusText(
                                  bill.daysStatus,
                                  language,
                                  true,
                                )}
                              </span>
                            </TableCell>
                          )}
                        </TableRow>
                        {linesOpen && bill.invoiceId != null ? (
                          <TableRow>
                            <TableCell
                              colSpan={columnCount}
                              className="bg-muted/40"
                            >
                              <BillLinePanel
                                invoice={openInvoice}
                                accountId={account.accountId}
                                memberAccountIds={account.memberAccountIds}
                                language={language}
                              />
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {account.unallocatedReceipts.length > 0 && (
          <div className="mt-4 p-3 bg-muted rounded-lg">
            <h4 className="font-medium text-sm mb-2">
              {labels.unallocatedReceipts}
            </h4>
            <div className="space-y-1">
              {account.unallocatedReceipts.map((receipt) => (
                <div
                  key={`${account.accountId}-unallocated-${receipt.receivedDate}-${receipt.receivedAmount}`}
                  className="flex justify-between text-sm"
                >
                  <span>
                    <DateCell
                      value={receipt.receivedDate}
                      language={language}
                    />
                  </span>
                  <span>
                    {getFormattedCurrencyInt(receipt.receivedAmount, {
                      withoutCurrency: true,
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {includeCheques && (account.unallocatedCheques?.length ?? 0) > 0 ? (
          <div className="mt-4 p-3 bg-muted rounded-lg">
            <h4 className="font-medium text-sm mb-2">Unallocated Cheques</h4>
            <div className="space-y-1">
              {account.unallocatedCheques!.map((cheque) => (
                <div
                  key={`${account.accountId}-unallocated-chq-${cheque.chequeNumber}-${cheque.dueDate}-${cheque.amount}`}
                  className="flex justify-between text-sm"
                >
                  <span>
                    Chq#{cheque.chequeNumber}
                    {cheque.dueDate ? (
                      <>
                        {' · due '}
                        <DateCell value={cheque.dueDate} language={language} />
                      </>
                    ) : null}
                  </span>
                  <span>
                    {getFormattedCurrencyInt(cheque.amount, {
                      withoutCurrency: true,
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  },
);
AccountCard.displayName = 'AccountCard';

export const BillsAgingTables: FC<BillsAgingTablesProps> = React.memo(
  ({
    billsAging,
    hideZeroRows = false,
    hideStatus = false,
    showHeadNames = false,
    includeCheques = false,
    heldForAccount,
    language = 'en',
  }: BillsAgingTablesProps) => {
    const { accounts } = billsAging;

    const renderItem = useCallback(
      (_index: number, account: BillsAgingAccount) => (
        <div className="pb-8">
          <AccountCard
            key={account.accountId}
            account={account}
            hideZeroRows={hideZeroRows}
            hideStatus={hideStatus}
            showHeadNames={showHeadNames}
            includeCheques={includeCheques}
            heldForAccount={heldForAccount}
            language={language}
          />
        </div>
      ),
      [
        hideZeroRows,
        hideStatus,
        showHeadNames,
        includeCheques,
        heldForAccount,
        language,
      ],
    );

    if (accounts.length <= 10) {
      return (
        <div className="space-y-8 max-w-full">
          {accounts.map((account) => (
            <AccountCard
              key={account.accountId}
              account={account}
              hideZeroRows={hideZeroRows}
              hideStatus={hideStatus}
              showHeadNames={showHeadNames}
              includeCheques={includeCheques}
              heldForAccount={heldForAccount}
              language={language}
            />
          ))}
        </div>
      );
    }

    return (
      <div className="h-full min-h-0 w-full flex-1">
        <Virtuoso
          style={{ height: '100%' }}
          data={accounts}
          initialItemCount={Math.min(accounts.length, 10)}
          itemContent={renderItem}
        />
      </div>
    );
  },
);
BillsAgingTables.displayName = 'BillsAgingTables';
