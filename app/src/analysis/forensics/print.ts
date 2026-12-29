// Print-to-PDF page for forensic outputs. Same pattern as analysis/reports/pack.js page() (A4 margins, repeated
// table heads, rows kept whole, "Page n of m" and a footer line in the page margin), kept here because pack.js does
// not export it and belongs to another package. Pure string in, string out: the screen opens it and prints.
import { escapeHtml } from '../../util/html.ts';
export const escHtml = escapeHtml; // QA-08: the shared escaper
const cssStr = (s: unknown): string => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/[<\n]/g, (c) => (c === '<' ? '\\3C ' : '\\A ')) + '"';
const withHeads = (html: string): string => html.replace(/<table>(<tr>(?:<th>[^<]*<\/th>)+<\/tr>)/g, '<table><thead>$1</thead>');

export const printTable = (head: unknown[], rows: unknown[][]): string =>
  `<table><thead><tr>${head.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export function printPage(title: string, body: string, footer: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>
@page{size:A4 landscape;margin:14mm 12mm 18mm;@bottom-left{content:${cssStr(footer)};font:8px monospace;color:#636363;width:78%;text-align:left}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8px monospace;color:#636363;width:22%;text-align:right}}
body{font:12px/1.5 system-ui,sans-serif;color:#171717;margin:20px auto;padding:0 16px}h1{font-size:19px;margin:0 0 4px}h2{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#171717;margin:16px 0 4px;break-after:avoid}p{orphans:3;widows:3;margin:3px 0}
.tag{font:10px monospace;border:1px solid #171717;border-radius:4px;padding:0 5px;margin-right:6px;color:#171717;white-space:nowrap}.stats span{display:inline-block;margin-right:16px}
table{border-collapse:collapse;width:100%;font-size:11px}td,th{border-bottom:1px solid #EBEBEB;padding:3px 6px;text-align:left;vertical-align:top}thead{display:table-header-group}tr{break-inside:avoid}
tr.red td{background:#FBE9E3}tr.ren td{background:#FBF1DC}footer{margin-top:20px;border-top:2px solid #171717;padding-top:6px;font:10px monospace;color:#636363}
@media print{body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}footer{display:none}}</style></head><body>${withHeads(body)}<footer>${escHtml(footer)}</footer></body></html>`;
}

// open the page in a window and print it; the caller falls back to a file download when the window is blocked
export function printHtml(html: string): boolean {
  const w = typeof window !== 'undefined' && window.open ? window.open('', '_blank') : null;
  if (!w) return false;
  w.document.write(html); w.document.close(); w.focus(); w.print();
  return true;
}
