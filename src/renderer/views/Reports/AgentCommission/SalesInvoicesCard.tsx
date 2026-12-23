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
import { formatDisplayDate } from '@/lib/displayDate';
import type {
  CommissionSalesInvoiceGrouping,
  CommissionSalesInvoiceListRow,
} from '@/lib/commissionSalesInvoices';

interface SalesInvoicesCardProps {
  grouping: CommissionSalesInvoiceGrouping;
  onGroupingChange: (grouping: CommissionSalesInvoiceGrouping) => void;
  rows: CommissionSalesInvoiceListRow[];
  formatMoney: (val: number | null | undefined) => string;
}

const formatCustomerCell = (
  name: string,
  code: string | null | undefined,
): string => {
  if (code == null || code === '') return name;
  return `${name} (${code})`;
};

export const SalesInvoicesCard: React.FC<SalesInvoicesCardProps> = ({
  grouping,
  onGroupingChange,
  rows,
  formatMoney,
}: SalesInvoicesCardProps) => {
  if (rows.length === 0) return null;

  const byType = grouping === 'type';
  const totalQty = rows.reduce((sum, row) => sum + row.quantity, 0);
  const totalCharged = rows.reduce((sum, row) => sum + row.chargedAmount, 0);

  return (
    <Card className="shadow-none border">
      <CardHeader className="py-3 px-4 border-b bg-muted/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-semibold">
              {byType ? 'Sales Invoices by Type & Discount' : 'Sales Invoices'}
            </CardTitle>
            <p className="text-xs text-muted-foreground font-normal pt-0.5">
              Newest date first. Print and Excel follow this grouping.
            </p>
          </div>
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label="Sales invoice grouping"
          >
            <Button
              type="button"
              size="sm"
              variant={grouping === 'invoice' ? 'secondary' : 'outline'}
              aria-pressed={grouping === 'invoice'}
              onClick={() => onGroupingChange('invoice')}
            >
              Whole invoice
            </Button>
            <Button
              type="button"
              size="sm"
              variant={grouping === 'type' ? 'secondary' : 'outline'}
              aria-pressed={grouping === 'type'}
              onClick={() => onGroupingChange('type')}
            >
              By type
            </Button>
          </div>
        </div>
      </CardHeader>
      <div className="max-h-[min(420px,50vh)] overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {byType ? <TableHead>Type</TableHead> : null}
              {byType ? (
                <TableHead className="whitespace-nowrap">Discount</TableHead>
              ) : null}
              <TableHead className="whitespace-nowrap">Date</TableHead>
              <TableHead className="whitespace-nowrap">Sale #</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="text-right w-24 whitespace-nowrap">
                Units
              </TableHead>
              <TableHead className="text-right w-36 whitespace-nowrap">
                Charged
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={`${row.invoiceId}:${row.itemTypeName ?? ''}:${
                  row.discountLabel ?? ''
                }`}
              >
                {byType ? (
                  <TableCell>{row.itemTypeName ?? ''}</TableCell>
                ) : null}
                {byType ? (
                  <TableCell className="whitespace-nowrap">
                    {row.discountLabel ?? ''}
                  </TableCell>
                ) : null}
                <TableCell className="whitespace-nowrap">
                  {formatDisplayDate(row.invoiceDate)}
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {row.invoiceNumber}
                </TableCell>
                <TableCell>
                  {formatCustomerCell(row.accountName, row.accountCode)}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {row.quantity.toLocaleString()}
                </TableCell>
                <TableCell className="text-right font-mono">
                  Rs. {formatMoney(row.chargedAmount)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="font-semibold text-foreground">
              <TableCell colSpan={byType ? 5 : 3}>
                {byType
                  ? `${rows.length} type rows`
                  : `${rows.length} ${
                      rows.length === 1 ? 'invoice' : 'invoices'
                    }`}
              </TableCell>
              <TableCell className="text-right font-mono">
                {totalQty.toLocaleString()}
              </TableCell>
              <TableCell className="text-right font-mono">
                Rs. {formatMoney(totalCharged)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </Card>
  );
};
