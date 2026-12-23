import { Link } from 'react-router-dom';
import type { CommissionSalesBreakdownInvoice } from '@/types';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/renderer/shad/ui/sheet';
import { formatDisplayDate } from '@/lib/displayDate';

export interface SalesBreakdownSheetSelection {
  title: string;
  invoices: CommissionSalesBreakdownInvoice[];
}

interface SalesBreakdownInvoiceSheetProps {
  selection: SalesBreakdownSheetSelection | null;
  dateSubtitle: string;
  formatMoney: (val: number | null | undefined) => string;
  onOpenChange: (open: boolean) => void;
}

const formatCustomerCell = (
  name: string,
  code: string | null | undefined,
): string => {
  if (code == null || code === '') return name;
  return `${name} (${code})`;
};

export const SalesBreakdownInvoiceSheet: React.FC<
  SalesBreakdownInvoiceSheetProps
> = ({
  selection,
  dateSubtitle,
  formatMoney,
  onOpenChange,
}: SalesBreakdownInvoiceSheetProps) => {
  return (
    <Sheet open={selection != null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
        <SheetHeader className="pr-10">
          <SheetTitle>{selection?.title ?? ''}</SheetTitle>
          <SheetDescription>
            {selection
              ? `${selection.invoices.length} ${
                  selection.invoices.length === 1 ? 'invoice' : 'invoices'
                }`
              : ''}
            {dateSubtitle ? ` · ${dateSubtitle}` : ''}
          </SheetDescription>
        </SheetHeader>
        {selection ? (
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-3 font-medium">Sale #</th>
                <th className="py-2 pr-3 font-medium">Customer</th>
                <th className="py-2 pr-3 text-right font-medium">Qty</th>
                <th className="py-2 text-right font-medium">Charged</th>
              </tr>
            </thead>
            <tbody>
              {selection.invoices.map((inv) => (
                <tr key={inv.invoiceId} className="border-b last:border-0">
                  <td className="py-2 pr-3">
                    {formatDisplayDate(inv.invoiceDate)}
                  </td>
                  <td className="py-2 pr-3">
                    <Link
                      className="text-primary underline-offset-2 hover:underline"
                      to={`/sale/invoices/${inv.invoiceId}`}
                    >
                      {inv.invoiceNumber}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">
                    {formatCustomerCell(inv.accountName, inv.accountCode)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {inv.quantity.toLocaleString()}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    Rs. {formatMoney(inv.chargedAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-semibold">
                <td className="py-2 pr-3" colSpan={3}>
                  Total
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {selection.invoices
                    .reduce((sum, inv) => sum + inv.quantity, 0)
                    .toLocaleString()}
                </td>
                <td className="py-2 text-right tabular-nums">
                  Rs.{' '}
                  {formatMoney(
                    selection.invoices.reduce(
                      (sum, inv) => sum + inv.chargedAmount,
                      0,
                    ),
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        ) : null}
      </SheetContent>
    </Sheet>
  );
};
