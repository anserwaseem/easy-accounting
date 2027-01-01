import type { FC } from 'react';
import { DateCell } from '@/renderer/components/common/DateCell';
import {
  formatPaymentPromiseDue,
  type PaymentPromiseUnit,
} from '@/lib/paymentPromise';
import type { BillsAgingLanguage } from './billsAgingLabels';

interface BillDateWithDueProps {
  billDate: string;
  paymentPromiseCount?: number | null;
  paymentPromiseUnit?: PaymentPromiseUnit | string | null;
  language?: BillsAgingLanguage;
}

/** bill date, with the spoken payment promise on a second line when one was saved */
export const BillDateWithDue: FC<BillDateWithDueProps> = ({
  billDate,
  paymentPromiseCount,
  paymentPromiseUnit,
  language = 'en',
}: BillDateWithDueProps) => {
  const due = formatPaymentPromiseDue(
    paymentPromiseCount,
    paymentPromiseUnit,
    language,
  );
  return (
    <div>
      <DateCell value={billDate} language={language} />
      {due ? (
        <div className="text-xs text-muted-foreground whitespace-nowrap">
          {due}
        </div>
      ) : null}
    </div>
  );
};
