import type { FC } from 'react';

interface LedgerFigureBoxProps {
  label: string;
  value: string;
}

/** one bills-aging-style figure card for the ledger header summary */
export const LedgerFigureBox: FC<LedgerFigureBoxProps> = ({
  label,
  value,
}: LedgerFigureBoxProps) => (
  <div className="flex min-w-0 flex-col rounded-lg border bg-card/80 px-2.5 py-1.5">
    <span className="text-[10px] font-semibold leading-tight tracking-normal text-muted-foreground">
      {label}
    </span>
    <span className="mt-0.5 text-[15px] font-semibold leading-tight tabular-nums">
      {value}
    </span>
  </div>
);
