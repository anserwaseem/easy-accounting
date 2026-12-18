import { formatDisplayDate } from '@/lib/displayDate';
import { printStyles } from '../components/printStyles';

export interface ChequeRegisterPrintRow {
  expectedClearanceDate: string;
  chequeNumber: string;
  amount: number;
  accountsSummary: string;
  agentName: string;
  tourName: string;
  status: string;
  statusDate: string;
  receivedDate: string;
  notes: string;
  bankLabel: string;
  /** export-only: local journal ids are not stable across synced devices */
  journalPosted: string;
}

export type ChequeRegisterPrintColumnId =
  | 'chequeNumber'
  | 'amount'
  | 'expectedClearanceDate'
  | 'accounts'
  | 'receivedDate'
  | 'notes';

const accountsHtml = (summary: string): string => {
  if (!summary) return '—';
  return summary
    .split(' · ')
    .map((part) => `<div>${part}</div>`)
    .join('');
};

const PRINT_COLUMNS: Array<{
  id: ChequeRegisterPrintColumnId;
  header: string;
  cell: (r: ChequeRegisterPrintRow) => string;
}> = [
  {
    id: 'chequeNumber',
    header: 'Cheque',
    cell: (r) => {
      const agentLabel = r.tourName
        ? `${r.agentName} (${r.tourName})`
        : r.agentName || '—';
      return `<div><strong>#${r.chequeNumber}</strong></div>
          <div class="muted">${agentLabel}</div>
          ${r.bankLabel ? `<div class="muted">${r.bankLabel}</div>` : ''}`;
    },
  },
  {
    id: 'amount',
    header: 'Amount',
    cell: (r) => r.amount.toLocaleString(),
  },
  {
    id: 'expectedClearanceDate',
    header: 'Status',
    cell: (r) =>
      `${r.status}${
        r.statusDate ? `<br/><span class="muted">${r.statusDate}</span>` : ''
      }${
        r.journalPosted ? `<br/><span class="muted">journal posted</span>` : ''
      }`,
  },
  {
    id: 'accounts',
    header: 'Accounts',
    cell: (r) => accountsHtml(r.accountsSummary),
  },
  {
    id: 'receivedDate',
    header: 'Received',
    cell: (r) => (r.receivedDate ? formatDisplayDate(r.receivedDate) : '—'),
  },
  {
    id: 'notes',
    header: 'Notes',
    cell: (r) => r.notes || '—',
  },
];

export const printChequeRegisterIframe = (opts: {
  title: string;
  /** shown beside the title in a small non-bold face */
  dateLabel: string;
  rows: ChequeRegisterPrintRow[];
  visibleColumnIds: ReadonlySet<string>;
  totalAmount?: number;
}): void => {
  const { title, dateLabel, rows, visibleColumnIds, totalAmount } = opts;
  const cols = PRINT_COLUMNS.filter((c) => visibleColumnIds.has(c.id));
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  const bodyRows = rows
    .map((r) => {
      const cells = cols
        .map((c) => {
          const html = c.cell(r);
          if (c.id === 'amount') {
            return `<td class="num">${html}</td>`;
          }
          return `<td>${html}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const amountTotal =
    totalAmount ?? rows.reduce((sum, row) => sum + (row.amount || 0), 0);
  const totalCells = cols
    .map((c) => {
      if (c.id === 'chequeNumber') {
        return `<td><strong>Total (${rows.length})</strong></td>`;
      }
      if (c.id === 'amount') {
        return `<td class="num"><strong>${amountTotal.toLocaleString()}</strong></td>`;
      }
      return '<td></td>';
    })
    .join('');

  const headers = cols.map((c) => `<th>${c.header}</th>`).join('');

  doc.open();
  doc.write(`<!doctype html><html><head><title>${title}</title>
    <style>
      ${printStyles}
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
      th { background: #f3f3f3; }
      .num { text-align: right; }
      .muted { color: #666; font-size: 10px; }
      h1 { font-size: 16px; margin: 0 0 12px; font-weight: bold; }
      h1 .date { font-weight: normal; font-size: 12px; color: #555; margin-left: 0.5rem; }
      tfoot td { border-top: 2px solid #333; }
    </style></head><body>
      <h1>${title}${
        dateLabel ? ` <span class="date">${dateLabel}</span>` : ''
      }</h1>
      <table>
        <thead>
          <tr>${headers}</tr>
        </thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr>${totalCells}</tr></tfoot>
      </table>
    </body></html>`);
  doc.close();

  const win = iframe.contentWindow;
  if (!win) {
    document.body.removeChild(iframe);
    return;
  }

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) document.body.removeChild(iframe);
    }, 500);
  };

  win.focus();
  win.print();
  cleanup();
};
