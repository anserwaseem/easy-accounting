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

const accountsHtml = (summary: string): string => {
  if (!summary) return '—';
  return summary
    .split(' · ')
    .map((part) => `<div>${part}</div>`)
    .join('');
};

export const printChequeRegisterIframe = (opts: {
  title: string;
  subtitle: string;
  rows: ChequeRegisterPrintRow[];
}): void => {
  const { title, subtitle, rows } = opts;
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
      const agentLabel = r.tourName
        ? `${r.agentName} (${r.tourName})`
        : r.agentName || '—';
      return `
      <tr>
        <td>
          <div><strong>#${r.chequeNumber}</strong></div>
          <div class="muted">${agentLabel}</div>
          ${r.bankLabel ? `<div class="muted">${r.bankLabel}</div>` : ''}
        </td>
        <td class="num">${r.amount.toLocaleString()}</td>
        <td>${r.status}${
          r.statusDate ? `<br/><span class="muted">${r.statusDate}</span>` : ''
        }${
          r.journalPosted
            ? `<br/><span class="muted">journal posted</span>`
            : ''
        }</td>
        <td>${accountsHtml(r.accountsSummary)}</td>
        <td>${
          r.expectedClearanceDate
            ? formatDisplayDate(r.expectedClearanceDate)
            : '—'
        }</td>
        <td>${r.receivedDate ? formatDisplayDate(r.receivedDate) : '—'}</td>
        <td>${r.notes || '—'}</td>
      </tr>`;
    })
    .join('');

  doc.open();
  doc.write(`<!doctype html><html><head><title>${title}</title>
    <style>
      ${printStyles}
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
      th { background: #f3f3f3; }
      .num { text-align: right; }
      .muted { color: #666; font-size: 10px; }
      h1 { font-size: 16px; margin: 0 0 4px; }
      .sub { color: #555; margin-bottom: 12px; font-size: 12px; }
    </style></head><body>
      <h1>${title}</h1>
      <div class="sub">${subtitle}</div>
      <table>
        <thead>
          <tr>
            <th>Cheque</th>
            <th>Amount</th>
            <th>Status</th>
            <th>Accounts</th>
            <th>Due</th>
            <th>Received</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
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
