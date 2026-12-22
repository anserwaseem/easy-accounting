import { getFixedNumber, getMonthsAndDaysBetween } from 'renderer/lib/utils';
import {
  buildPartyTypingContext,
  getHeaderTypedSuffixFromCode,
  isTypedPartyAccount,
} from 'renderer/views/NewInvoice/lib/partyAccountTyping';
import { getPartyFamilyAccountIds } from 'renderer/views/NewInvoice/lib/partyFamilyBalance';
import type { BillItem, BillsAgingAccount, BillReceipt } from './types';

type FamilyBill = {
  bill: BillItem;
  accountId: number;
};

export interface FamilyAccountIdentity {
  id: number;
  name: string;
  nameUrdu?: string | null;
  city?: string | null;
  cityUrdu?: string | null;
  code?: string | number | null;
  headName?: string;
}

const formatTierAmount = (amount: number): string =>
  amount.toLocaleString('en-US', { maximumFractionDigits: 2 });

const tierLine = (
  account: BillsAgingAccount,
  bill: BillItem,
  context: ReturnType<typeof buildPartyTypingContext>,
): string => {
  const suffix = getHeaderTypedSuffixFromCode(
    { code: account.accountCode },
    context,
  );
  const tier = suffix.headerIsTyped ? `${suffix.headerSuffix} · ` : '';
  const percentage =
    bill.billPercentage === '-' || bill.billPercentage === ''
      ? ''
      : `${bill.billPercentage}% — `;
  return `${tier}${percentage}${formatTierAmount(bill.billAmount)}`;
};

const allocateFamilyCredits = (
  familyBills: FamilyBill[],
  sourceBills: FamilyBill[],
  accounts: BillsAgingAccount[],
  asOfDate: Date,
): {
  bills: BillItem[];
  unallocatedReceipts: BillsAgingAccount['unallocatedReceipts'];
  totalReceived: number;
  totalOutstanding: number;
  totalUnallocated: number;
} => {
  const creditsByDate = new Map<string, number>();
  const addCredit = (date: string, amount: number) => {
    if (amount > 0)
      creditsByDate.set(date, (creditsByDate.get(date) ?? 0) + amount);
  };

  for (const { bill } of sourceBills) {
    for (const receipt of bill.receipts) {
      addCredit(receipt.receivedDate, receipt.receivedAmount);
    }
  }
  for (const account of accounts) {
    for (const receipt of account.unallocatedReceipts) {
      addCredit(receipt.receivedDate, receipt.receivedAmount);
    }
  }

  const credits = [...creditsByDate.entries()]
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, amount]) => ({ date, amount }));
  const bills = familyBills
    .map(({ bill }) => ({ ...bill, receipts: [] as BillReceipt[] }))
    .sort(
      (a, b) =>
        new Date(a.billDate).getTime() - new Date(b.billDate).getTime() ||
        a.billNumber.localeCompare(b.billNumber),
    );

  let creditIndex = 0;
  for (const bill of bills) {
    let balance = bill.billAmount;
    while (balance > 0 && creditIndex < credits.length) {
      const credit = credits[creditIndex];
      const receivedAmount = Math.min(balance, credit.amount);
      balance = getFixedNumber(balance - receivedAmount, 2);
      credit.amount = getFixedNumber(credit.amount - receivedAmount, 2);
      bill.receipts.push({
        receivedDate: credit.date,
        receivedAmount,
        balance,
      });
      if (credit.amount === 0) creditIndex += 1;
    }
    bill.finalBalance = getFixedNumber(balance, 2);
  }

  const unallocatedReceipts = credits
    .slice(creditIndex)
    .filter((credit) => credit.amount > 0)
    .map((credit) => ({
      receivedDate: credit.date,
      receivedAmount: credit.amount,
    }));

  for (const bill of bills) {
    const isFullyPaid = bill.finalBalance === 0;
    const billDate = new Date(bill.billDate);
    const referenceDate =
      isFullyPaid && bill.receipts.length > 0
        ? new Date(bill.receipts[bill.receipts.length - 1].receivedDate)
        : asOfDate;
    const days = Math.max(
      0,
      Math.ceil(
        (referenceDate.getTime() - billDate.getTime()) / (1000 * 60 * 60 * 24),
      ),
    );
    const dateDiff = getMonthsAndDaysBetween(billDate, referenceDate);
    bill.daysStatus = {
      isFullyPaid,
      days,
      months: dateDiff.months,
      remainingDays: dateDiff.remainingDays,
    };
  }

  const totalReceived = bills.reduce(
    (total, bill) =>
      total +
      bill.receipts.reduce((sum, receipt) => sum + receipt.receivedAmount, 0),
    0,
  );
  const totalOutstanding = bills.reduce(
    (total, bill) => total + bill.finalBalance,
    0,
  );
  const totalUnallocated = unallocatedReceipts.reduce(
    (total, receipt) => total + receipt.receivedAmount,
    0,
  );

  return {
    bills,
    unallocatedReceipts,
    totalReceived,
    totalOutstanding,
    totalUnallocated,
  };
};

/** Collapse account-level aging into one FIFO aging ledger per party family. */
export const combineFamilyAging = (
  accounts: BillsAgingAccount[],
  itemTypeNames: string[],
  asOfDate: Date,
  accountIdentities: FamilyAccountIdentity[] = accounts.map((account) => ({
    id: account.accountId,
    name: account.accountName,
    nameUrdu: account.accountNameUrdu,
    city: account.city,
    cityUrdu: account.cityUrdu,
    code: account.accountCode,
    headName: account.headName,
  })),
): BillsAgingAccount[] => {
  const accountsById = new Map(
    accounts.map((account) => [account.accountId, account]),
  );
  const remainingIds = new Set(accounts.map((account) => account.accountId));
  const combined: BillsAgingAccount[] = [];

  while (remainingIds.size > 0) {
    const firstId = remainingIds.values().next().value;
    if (firstId === undefined) break;
    const first = accountsById.get(firstId);
    if (!first) {
      remainingIds.delete(firstId);
      continue;
    }

    const sameHeadIdentities = accountIdentities.filter(
      (account) => account.headName === first.headName,
    );
    const familyIds = getPartyFamilyAccountIds(
      firstId,
      sameHeadIdentities,
      itemTypeNames,
    );
    const members = accounts.filter(
      (account) =>
        remainingIds.has(account.accountId) &&
        familyIds.includes(account.accountId),
    );
    members.forEach((account) => remainingIds.delete(account.accountId));

    const familyIdentities = sameHeadIdentities.filter((account) =>
      familyIds.includes(account.id),
    );
    const typingContext = buildPartyTypingContext(
      familyIdentities,
      itemTypeNames,
    );
    const baseIdentity = familyIdentities.find(
      (account) => !isTypedPartyAccount(account, typingContext),
    );
    const activeBase =
      members.find((account) => account.accountId === baseIdentity?.id) ??
      first;
    const base: BillsAgingAccount = baseIdentity
      ? {
          ...activeBase,
          accountId: baseIdentity.id,
          accountName: baseIdentity.name,
          accountNameUrdu: baseIdentity.nameUrdu ?? activeBase.accountNameUrdu,
          city: baseIdentity.city ?? activeBase.city,
          cityUrdu: baseIdentity.cityUrdu ?? activeBase.cityUrdu,
          accountCode: baseIdentity.code ?? undefined,
          headName: baseIdentity.headName,
          headNameUrdu: activeBase.headNameUrdu,
        }
      : activeBase;

    const allBills: FamilyBill[] = members.flatMap((account) =>
      account.bills.map((bill) => ({ bill, accountId: account.accountId })),
    );
    const groupedBills: FamilyBill[] = [];
    const splitGroups = new Map<string, FamilyBill[]>();
    for (const familyBill of allBills) {
      if (familyBill.bill.invoiceId == null) {
        groupedBills.push(familyBill);
        continue;
      }
      const dateKey = familyBill.bill.billDate.slice(0, 10);
      const key = `${familyBill.bill.billNumber}\u0000${dateKey}`;
      const group = splitGroups.get(key) ?? [];
      group.push(familyBill);
      splitGroups.set(key, group);
    }

    for (const group of splitGroups.values()) {
      const distinctAccounts = new Set(group.map((item) => item.accountId));
      if (distinctAccounts.size < 2) {
        groupedBills.push(...group);
        continue;
      }

      const firstBill = group[0].bill;
      const breakdown = group
        .map((item) => {
          const account = accountsById.get(item.accountId);
          return account
            ? tierLine(account, item.bill, typingContext)
            : formatTierAmount(item.bill.billAmount);
        })
        .join('\n');
      const tierDiscounts = group.flatMap(({ bill }) => {
        const discount = Number(bill.billPercentage);
        return bill.billPercentage !== '-' &&
          bill.billPercentage !== '' &&
          Number.isFinite(discount)
          ? [discount]
          : [];
      });
      groupedBills.push({
        accountId: base.accountId,
        bill: {
          ...firstBill,
          invoiceId: group.find((item) => item.bill.invoiceId != null)?.bill
            .invoiceId,
          billPercentage: '-',
          tierBreakdown: breakdown,
          tierDiscounts,
          billAmount: group.reduce(
            (sum, item) => sum + item.bill.billAmount,
            0,
          ),
          receipts: [],
          finalBalance: group.reduce(
            (sum, item) => sum + item.bill.finalBalance,
            0,
          ),
        },
      });
    }

    const familyAccounts = members;
    const allocation = allocateFamilyCredits(
      groupedBills,
      allBills,
      familyAccounts,
      asOfDate,
    );
    combined.push({
      ...base,
      memberAccountIds: members.map((account) => account.accountId),
      memberTierLabels: members
        .filter((account) => account.accountId !== base.accountId)
        .map((account) => {
          const suffix = getHeaderTypedSuffixFromCode(
            { code: account.accountCode },
            typingContext,
          );
          return suffix.headerIsTyped
            ? suffix.headerSuffix
            : String(account.accountCode ?? account.accountName);
        }),
      bills: allocation.bills,
      unallocatedReceipts: allocation.unallocatedReceipts,
      totalBillAmount: allocation.bills.reduce(
        (total, bill) => total + bill.billAmount,
        0,
      ),
      totalReceived: allocation.totalReceived,
      totalOutstanding: allocation.totalOutstanding,
      totalUnallocated: allocation.totalUnallocated,
    });
  }

  return combined;
};
