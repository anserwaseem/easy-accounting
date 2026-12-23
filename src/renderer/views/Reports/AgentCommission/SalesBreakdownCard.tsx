import { Fragment, useMemo, useState } from 'react';
import type {
  CommissionSalesDiscountSlice,
  CommissionSalesTypeBreakdown,
} from '@/types';
import { commissionSliceDiscountLabel } from '@/lib/commissionSalesInvoices';
import { Button } from '@/renderer/shad/ui/button';
import { Card, CardHeader, CardTitle } from '@/renderer/shad/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/renderer/shad/ui/table';
import {
  SalesBreakdownInvoiceSheet,
  type SalesBreakdownSheetSelection,
} from './SalesBreakdownInvoiceSheet';

interface SalesBreakdownCardProps {
  totalCharged: number;
  breakdown: CommissionSalesTypeBreakdown[];
  dateSubtitle: string;
  formatMoney: (val: number | null | undefined) => string;
}

const sliceLabel = (slice: CommissionSalesDiscountSlice) =>
  commissionSliceDiscountLabel(slice.kind, slice.discountPercent);

interface InvoiceCountButtonProps {
  count: number;
  title: string;
  onSelect: () => void;
  emphasized?: boolean;
}

const InvoiceCountButton: React.FC<InvoiceCountButtonProps> = ({
  count,
  title,
  onSelect,
  emphasized,
}: InvoiceCountButtonProps) => (
  <Button
    variant="link"
    className={`ml-auto h-auto p-0 text-xs font-normal tabular-nums hover:text-foreground ${
      emphasized ? 'font-semibold text-foreground' : 'text-muted-foreground'
    }`}
    onClick={onSelect}
    title={`View sale invoices for ${title}`}
    aria-label={`View ${count} sale invoices for ${title}`}
  >
    {count} {count === 1 ? 'invoice' : 'invoices'}
  </Button>
);

export const SalesBreakdownCard: React.FC<SalesBreakdownCardProps> = ({
  totalCharged,
  breakdown,
  dateSubtitle,
  formatMoney,
}: SalesBreakdownCardProps) => {
  const [selection, setSelection] =
    useState<SalesBreakdownSheetSelection | null>(null);

  const totalQty = useMemo(
    () => breakdown.reduce((sum, row) => sum + row.totalQty, 0),
    [breakdown],
  );

  const totalInvoiceCount = useMemo(() => {
    const ids = new Set<number>();
    breakdown.forEach((row) => {
      row.invoices.forEach((inv) => ids.add(inv.invoiceId));
    });
    return ids.size;
  }, [breakdown]);

  if (breakdown.length === 0) return null;

  return (
    <>
      <Card className="shadow-none border">
        <CardHeader className="py-3 px-4 border-b bg-muted/10">
          <CardTitle className="text-sm font-semibold">
            Sales by Item Type &amp; Discount
          </CardTitle>
          <p className="text-xs text-muted-foreground font-normal pt-0.5">
            Invoice pricing mix (customer discount or net rate). Not commission
            rates.
          </p>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type / Discount</TableHead>
                <TableHead className="text-right w-24 whitespace-nowrap">
                  Units
                </TableHead>
                <TableHead className="text-right w-28 whitespace-nowrap">
                  Invoices
                </TableHead>
                <TableHead className="text-right w-36 whitespace-nowrap">
                  Sales Charged
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {breakdown.map((typeRow) => {
                const typeKey = `type-${typeRow.itemTypeId ?? 'none'}-${
                  typeRow.itemTypeName
                }`;
                const typeTitle = `${typeRow.itemTypeName} sales`;
                return (
                  <Fragment key={typeKey}>
                    <TableRow className="bg-muted/30">
                      <TableCell className="font-semibold text-foreground">
                        {typeTitle}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {typeRow.totalQty.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <InvoiceCountButton
                          count={typeRow.invoiceCount}
                          title={typeTitle}
                          emphasized
                          onSelect={() =>
                            setSelection({
                              title: typeTitle,
                              invoices: typeRow.invoices,
                            })
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        Rs. {formatMoney(typeRow.totalCharged)}
                      </TableCell>
                    </TableRow>
                    {typeRow.slices.map((slice) => {
                      const label = sliceLabel(slice);
                      const sliceTitle = `${typeRow.itemTypeName} · ${label}`;
                      return (
                        <TableRow
                          key={`${typeKey}-${slice.kind}-${
                            slice.discountPercent ?? 'net'
                          }`}
                        >
                          <TableCell className="pl-8 text-muted-foreground">
                            {label}
                          </TableCell>
                          <TableCell className="text-right font-mono text-muted-foreground">
                            {slice.totalQty.toLocaleString()}
                          </TableCell>
                          <TableCell className="text-right">
                            <InvoiceCountButton
                              count={slice.invoiceCount}
                              title={sliceTitle}
                              onSelect={() =>
                                setSelection({
                                  title: sliceTitle,
                                  invoices: slice.invoices,
                                })
                              }
                            />
                          </TableCell>
                          <TableCell className="text-right font-mono text-muted-foreground">
                            Rs. {formatMoney(slice.totalCharged)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Fragment>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow className="font-semibold text-foreground">
                <TableCell>Total sales</TableCell>
                <TableCell className="text-right font-mono">
                  {totalQty.toLocaleString()}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-nowrap">
                  {totalInvoiceCount}{' '}
                  {totalInvoiceCount === 1 ? 'invoice' : 'invoices'}
                </TableCell>
                <TableCell className="text-right font-mono">
                  Rs. {formatMoney(totalCharged)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </Card>

      <SalesBreakdownInvoiceSheet
        selection={selection}
        dateSubtitle={dateSubtitle}
        formatMoney={formatMoney}
        onOpenChange={(open) => {
          if (!open) setSelection(null);
        }}
      />
    </>
  );
};
