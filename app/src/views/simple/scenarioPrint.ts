import { scenarioSkinCss } from '../../analysis/printLab/skin.js';
import { printModel } from './scenarioPrintModel.ts';
import type { PrintResultInput } from './scenarioPrintModel.ts';
import { ganttPages } from './scenarioGanttPrint.ts';

export const printLabel = 'Print / PDF';
const esc = (value: unknown): string => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const delta = (date: string | undefined, base: string | undefined): string => {
  const days = (Date.parse(date ?? '') - Date.parse(base ?? '')) / 86400000;
  return Number.isFinite(days) ? `${days > 0 ? '+' : ''}${days} d` : 'N/A';
};
const table = (headers: string[], rows: string[][]): string =>
  `<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr>${row
          .map((v) => `<td class="${/^(?:.*\()?\+\d+ d/.test(v) ? 'late' : /^(?:.*\()?-\d+ d/.test(v) ? 'early' : ''}">${esc(v)}</td>`)
          .join('')}</tr>`,
    )
    .join('')}</tbody></table>`;

const css = `@media screen{html{background:#dae2e7}body{padding:16px}.sheet{display:none;background:white;margin:auto;box-shadow:0 2px 12px #142e4626;zoom:var(--preview-scale,1)}.sheet.active{display:block}}
@page{size:A3 landscape;margin:12mm}*{box-sizing:border-box}body{margin:0;color:#142e46;font:16px Arial,sans-serif;font-variant-numeric:tabular-nums;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.sheet{width:396mm;position:relative;min-height:272mm;break-after:page}.sheet:last-child{break-after:auto}.folio{height:12mm;display:flex;align-items:center;justify-content:space-between;border-top:1px solid #95aeb6;color:#36556a;font-size:14px;letter-spacing:.6px}
.brief{min-height:259mm;padding:7mm 5mm}.brief .brand{color:#00786e;font-weight:bold;letter-spacing:2px;border-top:5px solid;padding:6mm 0 0}.brief h1{font-size:38px;margin:5mm 0 2mm}.brief p{font-size:18px;line-height:1.45;margin:2mm 0 5mm}.brief h2{font-size:23px;margin:8mm 0 3mm}.brief table{border-collapse:collapse;width:100%;font-size:18px}.brief td,.brief th{border-bottom:1px solid #bccdd3;padding:4mm 3mm;text-align:left}.brief th{background:#142e46;color:white}.brief td:first-child{font-weight:bold}.brief .metrics{display:flex;gap:6mm;margin:8mm 0}.brief .metrics div{flex:1;background:#edf5f4;border-left:4px solid #00786e;padding:5mm}.brief strong{display:block;font-size:29px;margin-top:2mm}.brief .method{border-top:1px solid #91a7af;padding-top:4mm;color:#405d70;font-size:16px}.brief .register td{padding:2.4mm 3mm;font-size:16px}.brief tr:nth-child(even){background:#f3f7f9}.brief td.late{color:#953611;font-weight:bold;background:#fff0e5}.brief td.early{color:#00695c;font-weight:bold;background:#e3f5ef}.brief .register td:first-child{max-width:125mm;overflow-wrap:anywhere}`;

export function packetHtml(result: PrintResultInput): string {
  const model = printModel(result);
  const { cards, name, version, method } = model;
  const [base, option] = cards;
  const baseMilestones = base.milestones || [];
  const reference = model.linked ? 'parent' : 'current';
  const heading = (title: string): string =>
    `<div class="brand">SOLVARIUM &nbsp; / &nbsp; ${title}</div><h1>${esc(name)}</h1><p>${esc([version, 'Data date: ' + base.dataDate].filter(Boolean).join(' · '))}</p>`;
  const metrics: Array<[string, string | number | undefined]> = [
    [model.linked ? 'Parent finish' : 'Current finish', base.end],
    ['Target finish', base.target],
    ['Activities complete', `${base.done} / ${base.total}`],
    ['Milestones', baseMilestones.length],
  ];
  const summary = table(
    ['Schedule', 'CPM finish', 'vs ' + reference, 'vs target', 'On time', 'P50 finish', 'P80 finish'],
    cards.map((r) => [
      r.title || '',
      r.end || '',
      delta(r.end, base.end),
      delta(r.end, base.target),
      r.probability == null ? (r.done === r.total ? 'Closed' : 'Not simulated') : (r.probability * 100).toFixed(1) + '%',
      r.p50 || 'N/A',
      r.p80 || 'N/A',
    ]),
  );
  const labels = ['Schedule and risk'];
  const pages = [
    `<section class="brief">${heading('SCENARIO REVIEW')}<div class="metrics">${metrics.map(([k, v]) => `<div>${k}<strong>${esc(v)}</strong></div>`).join('')}</div><h2>Finish dates and schedule risk</h2>${summary}<h2>${option ? 'What changed' : 'Current schedule'}</h2><p>${option ? `Each alternative changes only ${esc(option.driver)} · ${esc(option.name)}. Each option starts from the ${reference} schedule. Changes in duration (wd) use working days. Finish shifts (d) use calendar days.` : 'No alternative was calculated.'}</p><p class="method">${esc(cards.some((r) => r.run) ? method : 'CPM dates only. No risk simulation was run.')} On time means finishing by the target date. P50 is the median simulated finish.</p></section>`,
  ];
  const lookup = cards.map((r) => new Map((r.milestones || []).map((m) => [m.id, m.date])));
  const rows = baseMilestones.map((m) => [
    `${m.id} · ${m.name}`,
    m.date,
    ...lookup.slice(1).map((map) => (map.has(m.id) ? `${map.get(m.id)} (${delta(map.get(m.id), m.date)})` : 'N/A')),
  ]);
  for (let i = 0; i < rows.length; i += 14) {
    labels.push('Milestones ' + (i + 1) + ' to ' + Math.min(rows.length, i + 14));
    pages.push(
      `<section class="brief">${heading('MILESTONE REGISTER')}<h2>Milestones ${i + 1} to ${Math.min(rows.length, i + 14)} of ${rows.length}</h2><p>Calendar days relative to the ${reference} schedule. Positive values indicate a later finish.</p><div class="register">${table(['Milestone', ...cards.map((c) => c.title || '')], rows.slice(i, i + 14))}</div></section>`,
    );
  }
  const charts = ganttPages(model);
  const per = Math.ceil(charts.length / Math.max(1, cards.length - 1));
  charts.forEach((chart, i) => {
    labels.push((cards[1 + Math.floor(i / per)] || base).title + ' · Gantt ' + ((i % per) + 1) + ' / ' + per);
    pages.push(chart);
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(name)} | Scenario review</title><style>${css}${scenarioSkinCss(result.theme, result.skin)}</style></head><body>${pages.map((content, i) => `<div class="sheet" data-label="${esc(labels[i]).replaceAll('"', '&quot;')}">${content}<div class="folio"><b>SOLVARIUM &nbsp; / &nbsp; SCENARIO REVIEW</b><span>${esc(version)} &nbsp; · &nbsp; ${i + 1} / ${pages.length}</span></div></div>`).join('')}</body></html>`;
}
