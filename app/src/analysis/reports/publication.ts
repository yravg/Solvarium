import { escapeHtml as esc } from '../../util/html.ts';

export const publicationCss = `
:root{--rep-ink:#172e32;--rep-muted:#4f6567;--rep-grid:#cad9d5;--rep-paper:#fff;--rep-soft:#edf5f2;--rep-positive:#086c60;--rep-adverse:#a23f2b;--rep-title:Georgia,serif}
body{color:var(--rep-ink);background:var(--rep-paper)}
h1{font:400 30px/1.08 var(--rep-title);letter-spacing:-.026em;color:var(--rep-ink);margin:.38em 0 .42em}
h2,h3{color:var(--rep-ink)}h2{font-size:14px;letter-spacing:.045em;margin-top:1.15em}
table{font-variant-numeric:tabular-nums}td,th{border-color:var(--rep-grid);overflow-wrap:anywhere}
thead th{background:var(--rep-soft);color:var(--rep-ink)}
tbody tr:nth-child(even){background:#f7faf9}table.source{font-family:system-ui,sans-serif;background:var(--rep-soft);border-left:3px solid var(--rep-positive)}
table.source td,table.source th{padding-block:2px}table.source tr{background:none}
.cite{white-space:normal;border:0;border-radius:0;font-family:inherit;color:var(--rep-muted)}
.pass,.cr-kpi.ok b{color:var(--rep-positive)}.fail,.cr-kpi.bad b,tr.crit td{color:var(--rep-adverse)}
.cr-kpis{display:flex;flex-wrap:wrap;gap:0;border-block:1px solid var(--rep-grid);padding:6px 0}
.cr-kpi{background:none;border:0;border-radius:0;flex:1 1 100px;padding:5px 10px}
.cr-kpi+.cr-kpi{border-left:1px solid var(--rep-grid)}
.cr-kpi span{display:block;font-size:10px;letter-spacing:.045em;text-transform:uppercase;color:var(--rep-muted)}
.cr-kpi b{display:block;font:400 20px/1.16 var(--rep-title);margin-top:3px}
.pub-figure{margin:10px 0 15px;break-inside:avoid}.pub-figure svg{display:block;width:100%;height:auto}
.pub-figure figcaption,.pub-note{color:var(--rep-muted);font-size:.9em}
.pub-meter{display:flex;height:12px;background:var(--rep-soft);margin:6px 0}
.pub-meter i{height:100%}.pub-key{display:flex;gap:12px;flex-wrap:wrap;margin:3px 0 8px}
.pub-key span::before{content:"";display:inline-block;width:.65em;height:.65em;background:var(--swatch);margin-right:.35em}
.pub-band{border-left:3px solid var(--rep-positive);background:var(--rep-soft);padding:7px 10px;margin:8px 0 12px}
.pub-tone-negative{color:var(--rep-adverse);font-weight:700}.pub-tone-positive{color:var(--rep-positive);font-weight:700}
.pub-source{font-size:10px;color:var(--rep-muted)}
@media screen and (max-width:600px){
body{margin-inline:auto;max-width:100%;box-sizing:border-box}
h1{font-size:25px}
table:not(.source){display:block;overflow-x:auto}
table:not(.source) th,table:not(.source) td{min-width:3.5em}
.pub-figure{overflow-x:auto}.pub-figure svg{min-width:500px}
}
@media print{body{margin:0;max-width:none;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
figure,thead,tr,.cr-kpis,.pub-band{break-inside:avoid}h1,h2,h3{break-after:avoid}
thead{display:table-header-group}}
`;

export const publicationPalette = ['#087467', '#83aea4', '#d2e4dd', '#b4432a', '#8c6227'] as const;
export type ReportValue = string | number | null | undefined;
export const publicationCssText = (text: unknown): string =>
  '"' + String(text ?? '').replace(/[\\"<>\u0000-\u001f\u007f]/g, char => '\\' + char.charCodeAt(0).toString(16) + ' ') + '"';

export function reportMetrics(metrics: Array<[string, ReportValue, ('ok' | 'warn' | 'bad')?]>): string {
  return '<div class="cr-kpis">' + metrics.map(([label, value, tone]) =>
    `<div class="cr-kpi ${tone || ''}"><span>${esc(label)}</span><b>${esc(value ?? '—')}</b></div>`).join('') + '</div>';
}

export function reportStack(segments: Array<{ label: string; value: number; color: string }>): string {
  const sum = segments.reduce((n, s) => n + s.value, 0);
  if (!(sum > 0)) return '';
  const content = segments.filter(s => s.value > 0);
  const key = segments.map(s => `<span style="--swatch:${esc(s.color)}">${esc(s.label)} <b>${s.value}</b></span>`).join('');
  return `<div class="pub-meter" aria-hidden="true">${content.map(s => `<i style="width:${100 * s.value / sum}%;background:${esc(s.color)}"></i>`).join('')}</div><div class="pub-key">${key}</div>`;
}

export function reportBars(
  rows: Array<{ label: string; value: number }>,
  options: { label: string; caption: string; signed?: boolean; adverse?: 'positive' | 'negative' },
): string {
  const plot = rows.filter(r => Number.isFinite(r.value)).slice(0, 8);
  if (!plot.length) return '';
  const span = Math.max(1, ...plot.map(r => Math.abs(r.value)));
  const x0 = options.signed ? 390 : 218;
  const maxWidth = options.signed ? 160 : 322;
  const height = 18 + 28 * plot.length;
  const bars = plot.map((r, i) => {
    const y = 15 + i * 28, width = Math.abs(r.value) * maxWidth / span;
    const neg = options.signed && r.value < 0;
    const x = neg ? x0 - width : x0;
    const value = options.signed && r.value > 0 ? '+' + r.value : String(r.value);
    const tone = (options.adverse === 'positive' && r.value > 0) || (options.adverse === 'negative' && r.value < 0) ? publicationPalette[3] : publicationPalette[0];
    const short = r.label.length > 29 ? r.label.slice(0, 28) + '…' : r.label;
    return `<g><title>${esc(r.label)}: ${esc(value)}</title><text x="0" y="${y + 10}" fill="#172e32">${esc(short)}</text><rect x="${x}" y="${y - 2}" width="${width}" height="14" rx="2" fill="${tone}"/><text x="${neg ? x - 5 : x + width + 5}" y="${y + 9}" text-anchor="${neg ? 'end' : 'start'}" fill="#172e32">${esc(value)}</text></g>`;
  }).join('');
  return `<figure class="pub-figure"><svg viewBox="0 0 650 ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(options.label)}" font-family="system-ui,sans-serif" font-size="14"><title>${esc(options.label)}</title><line x1="${x0}" x2="${x0}" y1="3" y2="${height - 4}" stroke="#9cb5ae"/>${bars}</svg><figcaption>${esc(options.caption)}</figcaption></figure>`;
}

export function publicationTable(head: string[], rows: ReportValue[][], empty = 'No matching records.'): string {
  const body = rows.length ? rows.map(row => '<tr>' + row.map(cell => `<td>${esc(cell ?? '—')}</td>`).join('') + '</tr>').join('')
    : `<tr><td colspan="${head.length}">${esc(empty)}</td></tr>`;
  return '<table><thead><tr>' + head.map(h => `<th scope="col">${esc(h)}</th>`).join('') + '</tr></thead><tbody>' + body + '</tbody></table>';
}
