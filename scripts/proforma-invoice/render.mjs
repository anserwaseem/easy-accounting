// one-off export invoice (proforma or commercial): node render.mjs data.json [out.pdf]
// renders a clean A4 page and prints it to PDF through headless Chrome.
// put real company/customer data in an untracked json (this repo is public).
// optional stampImage: png path (relative to the json) overlaid on the first signature box.
// run like this:
// node scripts/proforma-invoice/render.mjs data.json [out.pdf]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const [dataPath, outArg] = process.argv.slice(2);
if (!dataPath) {
  console.error('usage: node render.mjs data.json [out.pdf]');
  process.exit(1);
}
const dataFile = resolve(dataPath);
const d = JSON.parse(readFileSync(dataFile, 'utf8'));
const esc = (v) =>
  String(v).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const money = (n) => `${d.currencySymbol}${Number(n).toFixed(2)}`;
const charges = Array.isArray(d.charges) ? d.charges : [];
const totalQty = d.items.reduce((s, i) => s + i.qty, 0);
const total =
  d.items.reduce((s, i) => s + i.amount, 0) +
  charges.reduce((s, i) => s + (i.amount == null ? 0 : i.amount), 0);

const documentTitle = d.documentTitle ?? 'PROFORMA INVOICE';
const billToTitle = d.billToTitle ?? 'Bill To / Consignee';
const invoiceNumberLabel = d.invoiceNumberLabel ?? 'Proforma Invoice #';

const rows = d.items
  .map(
    (i, n) =>
      `<tr><td class="c">${n + 1}</td><td>${esc(
        i.description,
      )}</td><td class="c">${esc(i.weight)}</td><td class="c">${esc(
        i.dimensions,
      )}</td><td class="c">${i.qty}</td><td class="r">${money(
        i.amount,
      )}</td></tr>`,
  )
  .join('');

const chargeRows = charges
  .map(
    (c) =>
      `<tr><td></td><td colspan="4">${esc(
        c.description,
      )}</td><td class="r">${
        c.amount == null ? '' : money(c.amount)
      }</td></tr>`,
  )
  .join('');

const detail = (label, value) =>
  value == null || value === ''
    ? ''
    : `<div><b>${esc(label)}:</b> ${esc(value)}</div>`;

const billLines = (
  d.billTo.lines ?? (d.billTo.location ? [d.billTo.location] : [])
)
  .map((line) => `<div>${esc(line)}</div>`)
  .join('');

const purpose = d.purpose
  ? `<div class="purpose"><b>Purpose of machine:</b> ${esc(d.purpose)}</div>`
  : '';

let stampDataUri = '';
if (d.stampImage) {
  const stampPath = resolve(dirname(dataFile), d.stampImage);
  if (!existsSync(stampPath)) {
    console.error(`stampImage not found: ${stampPath}`);
    process.exit(1);
  }
  const b64 = readFileSync(stampPath).toString('base64');
  const mime = stampPath.toLowerCase().endsWith('.jpg')
    ? 'image/jpeg'
    : 'image/png';
  stampDataUri = `data:${mime};base64,${b64}`;
}

const signatures = Array.isArray(d.signatures) ? d.signatures : [];
const signBlocks = signatures
  .map((s, idx) => {
    const stamp =
      idx === 0 && stampDataUri
        ? `<div class="stamp"><img src="${stampDataUri}" alt="" /></div>`
        : '';
    return `<div class="sign${
      stamp ? ' has-stamp' : ''
    }"><h4>${esc(s.title)}</h4><div class="who">${esc(
      s.name,
    )}</div>${stamp}<div class="line">${esc(s.caption)}</div></div>`;
  })
  .join('');
const signRow = signBlocks
  ? `<div class="signs${signatures.length === 1 ? ' one' : ''}">${signBlocks}</div>`
  : '';
const note = d.footerNote
  ? `<div class="note">${esc(d.footerNote)}</div>`
  : '';

const bank = d.bank
  ? `<div class="bank"><h4>Bank details</h4>${detail(
      'Bank',
      d.bank.name,
    )}${detail('Branch', d.bank.branch)}${detail(
      'Branch code',
      d.bank.branchCode,
    )}${detail('Account title', d.bank.title)}${detail(
      'Account number',
      d.bank.accountNumber,
    )}${detail('IBAN', d.bank.iban)}${detail('SWIFT', d.bank.swift)}</div>`
  : '';

const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(
  documentTitle,
)} ${esc(d.invoiceNumber)}</title>
<style>
@page{size:A4;margin:12mm}
*{box-sizing:border-box}
body{font-family:Helvetica,Arial,sans-serif;color:#111;font-size:12.5px;margin:0}
.head{text-align:center;border-bottom:3px solid #111;padding-bottom:8px}
.head h1{margin:0;font-size:26px;letter-spacing:3px}
.head p{margin:2px 0;color:#333}
.title{text-align:center;font-size:18px;font-weight:700;letter-spacing:2px;margin:12px 0}
.meta{display:flex;gap:16px;margin-bottom:12px}
.box{border:1px solid #999;padding:8px 10px;flex:1}
.box h4{margin:0 0 6px;font-size:11px;text-transform:uppercase;color:#666;letter-spacing:1px}
.box div{margin:2px 0}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #999;padding:7px 8px;text-align:left;vertical-align:top}
th{background:#eee;font-size:11px}
.r{text-align:right}.c{text-align:center}
tfoot td{font-weight:700}
.purpose{margin-top:10px;border:1px solid #999;padding:8px 10px;line-height:1.4}
.words{margin-top:10px;font-style:italic}
.bank{margin-top:12px;border:1px solid #999;padding:8px 10px}
.bank h4{margin:0 0 6px;font-size:11px;text-transform:uppercase;color:#666;letter-spacing:1px}
.bank div{margin:2px 0}
.signs{display:flex;gap:16px;margin-top:12px}
.signs.one .sign{max-width:48%}
.sign{flex:1;border:1px solid #999;padding:10px 12px;min-height:96px}
.sign.has-stamp{min-height:158px}
.sign h4{margin:0 0 4px;font-size:11px;text-transform:uppercase;color:#666;letter-spacing:1px}
.sign .who{font-weight:700}
.sign .stamp{margin:8px 0 2px;line-height:0}
.sign .stamp img{display:block;max-width:94%;max-height:78px;width:auto;height:auto;object-fit:contain;object-position:left center}
.sign .line{margin-top:34px;border-top:1px solid #111;padding-top:4px;font-size:11px}
.sign.has-stamp .line{margin-top:4px}
.note{margin-top:14px;color:#444;font-size:11px}
</style></head><body>
<div class="head"><h1>${esc(d.company.name)}</h1>
<p>${esc(d.company.address)}</p><p>${esc(d.company.contact)}</p><p><b>${esc(
  d.company.taxIds,
)}</b></p></div>
<div class="title">${esc(documentTitle)}</div>
<div class="meta">
<div class="box"><h4>${esc(billToTitle)}</h4><div><b>${esc(
  d.billTo.name,
)}</b></div>${billLines}</div>
<div class="box"><h4>Details</h4><div><b>${esc(invoiceNumberLabel)}:</b> ${esc(
  d.invoiceNumber,
)}</div><div><b>Date:</b> ${esc(d.date)}</div><div><b>Currency:</b> ${esc(
  d.currency,
)}</div>${detail('Origin', d.origin)}${detail('H.S. Code', d.hsCode)}${detail(
  'Condition',
  d.condition,
)}${detail('Shipment', d.shipment)}${detail(
  'Port of loading',
  d.portOfLoading,
)}${detail('Port of discharge', d.portOfDischarge)}${detail(
  'Payment',
  d.payment,
)}</div>
</div>
<table><thead><tr><th class="c" style="width:36px">#</th><th>Description</th><th class="c">Weight</th><th class="c">Dimensions (L x W x H)</th><th class="c">Qty</th><th class="r">Amount</th></tr></thead>
<tbody>${rows}${chargeRows}</tbody>
<tfoot><tr><td colspan="4" class="r">${esc(d.totalLabel ?? 'Total')}</td><td class="c">${totalQty}</td><td class="r">${money(
  total,
)}</td></tr></tfoot></table>
${purpose}
<div class="words">Amount in words: ${esc(d.amountInWords)}</div>
${bank}
${signRow}
${note}
</body></html>`;

const tmp = join(mkdtempSync(join(tmpdir(), 'proforma-')), 'invoice.html');
writeFileSync(tmp, html);
const outDefault = documentTitle.toLowerCase().includes('proforma')
  ? `Proforma-Invoice-${d.invoiceNumber}.pdf`
  : `Invoice-${d.invoiceNumber}.pdf`;
const out = resolve(outArg ?? outDefault);
const chrome =
  process.env.CHROME ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
execFileSync(
  chrome,
  [
    '--headless',
    '--disable-gpu',
    '--no-pdf-header-footer',
    `--print-to-pdf=${out}`,
    tmp,
  ],
  { stdio: 'ignore' },
);
console.log(`wrote ${out}`);
