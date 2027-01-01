import { visualTemplates } from './visualReports.ts';
import { fuseTemplates } from './fuseReports.ts';
import { riskTemplates } from './riskReports.ts';
import { planlabTemplates } from './planlabReports.ts';
import { trendTemplates } from './trendReports.ts';
import { visualPlot } from './visualPlot.ts';
import { deepTemplates } from './deep.ts';
import { generalTemplates } from './general.ts';
import { printContext } from './context.ts';
import type { PrintContext, PrintCpmResult, PrintProject, PrintReportData, PrintReportTemplate, PrintRiskOverride, PrintScenarioCard } from './context.ts';
import { plotPages } from './plot.ts';
import { solveCPM } from '../../engine/engine.js';

export interface StudioLayoutItem {
  id: string;
  title: string;
  mode: 'both' | 'table' | 'chart';
  columns: string[];
  description?: string;
  build?: undefined;
}

export type StudioLibraryItem = (StudioLayoutItem | PrintReportTemplate) & { group: string; mode?: string };

export interface StudioOptions {
  skin: string;
  theme: string;
  paper: string;
  orientation: 'landscape' | 'portrait' | string;
  top: number;
  right: number;
  bottom: number;
  left: number;
  wide: number;
  scaling: 'percent' | 'fit' | string;
  percent: number;
  tall: number;
  from: string;
  to: string;
  scale: string;
  font: number;
  grid: boolean;
  group: string;
  breakGroup: boolean;
  baseline: boolean;
  progress: boolean;
  links: boolean;
  critical: boolean;
  labels: boolean;
  dataLine: boolean;
  filter: string;
  query: string;
  sort: string;
  columns: string[];
  widths: Record<string, number>;
  title: string;
  revision: string;
  checked: string;
  approved: string;
  header: string;
  footer: string;
  logo: string;
  headerOn: 'all' | 'first' | 'last' | 'none' | string;
  footerOn: 'all' | 'first' | 'last' | 'none' | string;
  ids: string[];
  scenario: number;
}

export interface StudioDimensions {
  w: number;
  h: number;
  width: number;
  height: number;
}

export interface StudioSourceInput {
  project?: PrintProject;
  cpm?: PrintCpmResult;
  startISO?: string;
  start?: string;
  cards?: PrintScenarioCard[];
  baseline?: unknown;
  name?: string;
  version?: string;
  risk?: PrintRiskOverride;
  revisions?: unknown[];
  omitted?: number;
  visible?: string[];
  selected?: string[];
}

export interface RenderedStudioPage {
  el: HTMLElement;
  label: string;
  report: { id: string; title: string; group: string };
}

export const formats: Record<string, [number, number]> = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Ledger: [279.4, 431.8] };
export const standard: string[] = ['id', 'name', 'dur', 'start', 'finish', 'tf'];
export const layouts: StudioLayoutItem[] = ([
  ['combined', 'Activity table + Gantt', 'both', standard],
  ['register', 'Detailed activity register', 'table', ['id', 'name', 'status', 'dur', 'pct', 'start', 'finish', 'tf', 'ff', 'calendar', 'preds', 'succs']],
  ['timeline', 'Full-width Gantt', 'chart', ['id', 'name']],
  ['tracking', 'Progress and baseline', 'both', ['id', 'name', 'pct', 'start', 'finish', 'baseFinish', 'finishVar']],
  ['logic', 'Relationship register', 'table', ['id', 'name', 'start', 'finish', 'tf', 'ff', 'preds', 'succs']],
  ['critical', 'Critical work', 'both', standard],
  ['milestones', 'Milestone chart', 'both', ['id', 'name', 'finish', 'tf']],
  ['lookahead', 'Three-week look-ahead', 'both', ['id', 'name', 'status', 'start', 'finish', 'pct']],
] as Array<[string, string, 'both' | 'table' | 'chart', string[]]>).map(([id, title, mode, columns]) => ({ id, title, mode, columns }));
export const groups: Array<[string, Array<StudioLayoutItem | PrintReportTemplate>]> = [['Schedule', layouts], ['Deep analysis', deepTemplates], ['General & dashboards', generalTemplates],
  ['Quality checks', fuseTemplates], ['Risk analysis', riskTemplates], ['Decision analysis', planlabTemplates], ['Dashboard V2', visualTemplates], ['Update trends', trendTemplates]];
export const library: StudioLibraryItem[] = groups.flatMap(([group, items]) => items.map(item => ({ ...item, group })));
export const defaults: StudioOptions = { skin: 'classic', theme: 'p6-default', paper: 'A3', orientation: 'landscape', top: 10, right: 10, bottom: 10, left: 10, wide: 1, scaling: 'percent', percent: 100, tall: 4, from: '', to: '', scale: 'auto', font: 9, grid: true, group: 'wbs', breakGroup: false, baseline: true, progress: true, links: false, critical: true, labels: false, dataLine: true, filter: 'all', query: '', sort: 'source', columns: standard, widths: {}, title: '', revision: '', checked: '', approved: '', header: '{project}', footer: '{version}', logo: '', headerOn: 'all', footerOn: 'all', ids: ['combined'], scenario: 0 };
export const escapeText = (v: unknown): string => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const esc = escapeText;
export function studioContext(source: StudioSourceInput, index = 0): PrintContext {
  const cards = source.cards || [], card = cards[index], project = card?.project || source.project;
  const startISO = source.startISO || source.start || project?.startDate;
  if (!project?.activities?.length || !startISO) throw Error('Open a dated schedule with activities first.');
  const cpm = (card ? solveCPM(project) : source.cpm || solveCPM(project)) as PrintCpmResult;
  if (!cpm?.S || !cpm?.F || cpm.ok === false) throw Error('Resolve the scheduling errors before printing.');
  const baseline = index > 0 && cards[0]?.project ? { project: cards[0].project, cpm: solveCPM(cards[0].project), startISO } : source.baseline;
  const ctx = printContext({ project, cpm, startISO, cards, baseline, name: source.name || project.name || 'Schedule', version: [source.version, card?.title].filter(Boolean).join(' · ') });
  return { ...ctx, risk: card?.risk || (!card || project === cards[0]?.project ? source.risk : undefined), revisions: source.revisions, omitted: source.omitted, visible: source.visible, selected: source.selected, reference: baseline && index > 0 ? cards[0].title : '' };
}
export function dimensions(o: Pick<StudioOptions, 'paper' | 'orientation' | 'left' | 'right' | 'top' | 'bottom' | 'headerOn' | 'footerOn'>): StudioDimensions {
  const [a, b] = formats[o.paper] || formats.A3;
  const [w, h] = o.orientation === 'landscape' ? [b, a] : [a, b];
  const width = w - o.left - o.right - 1, height = h - o.top - o.bottom - 1 - (o.headerOn === 'none' ? 0 : 21) - (o.footerOn === 'none' ? 0 : 13);
  if (width < 134 || height < 112) throw Error('Margins leave too little space. Reduce them or use a larger sheet.');
  return { w, h, width, height };
}
function plotContext(ctx: PrintContext, o: StudioOptions): PrintContext {
  const ids = o.filter === 'selected' ? ctx.selected : ctx.visible, allowed = new Set(ids || []);
  const end = new Date(Date.parse(ctx.dataDate) + 20 * 86400000).toISOString().slice(0, 10);
  const q = o.query.trim().toLowerCase();
  const rows = ctx.rows.filter(r => {
    if (q && ![r.id, r.name, r.activity.wbs].join(' ').toLowerCase().includes(q)) return false;
    switch (o.filter) {
      case 'visible': case 'selected': return allowed.has(r.id);
      case 'critical': return r.critical;
      case 'milestones': return r.milestone;
      case 'open': return r.activity.status !== 'Complete' && r.activity.actFinish == null;
      case 'lookahead': return r.finish >= ctx.dataDate && r.start <= end && r.activity.status !== 'Complete';
      case 'window': return (!o.from || r.finish >= o.from) && (!o.to || r.start <= o.to);
      default: return true;
    }
  });
  if (o.sort !== 'source') rows.sort((a, b) => o.sort === 'tf' ? (a.tf ?? Infinity) - (b.tf ?? Infinity) : String((a as unknown as Record<string, unknown>)[o.sort]).localeCompare(String((b as unknown as Record<string, unknown>)[o.sort]), 'en', { numeric: true }));
  return { ...ctx, rows, columns: ctx.columns.map(c => ({ ...c, width: o.widths[c.key] || c.width })) };
}
const show = (mode: string, i: number, total: number): boolean => mode === 'all' || (mode === 'first' && i === 1) || (mode === 'last' && i === total);
function substitute(text: string, ctx: PrintContext, i: number, total: number): string {
  const tokens: Record<string, unknown> = { project: ctx.name, version: ctx.version, datadate: ctx.dataDate, start: ctx.startISO, date: new Date().toLocaleDateString('en-CA'), page: i, pages: total };
  return esc(text.replace(/\{(\w+)\}/g, (all, k: string) => Object.prototype.hasOwnProperty.call(tokens, k) ? String(tokens[k] ?? '') : all));
}
function style(o: StudioOptions, d: StudioDimensions): string {
  return `:root{--pl-ink:#172e32;--pl-muted:#4f6567;--pl-tint:#edf5f4;--pl-preview:#d4dce3;--pl-rule:#a0b4c1;--pl-accent:#00786e;--pl-foot:#718b9a;--pl-note:#375568;--pl-grid:#cbd7df;--pl-head:#203f3f;--pl-stripe:#f0f5f7;--pl-frame:#c6d7dc;--pl-track:#edf3f6;--pl-shadow:#142e4630;--pl-negative:#9c4325}
@page{size:${d.w}mm ${d.h}mm;margin:0}*{box-sizing:border-box}html,body{padding:0;margin:0;background:white;color:var(--pl-ink);font:${o.font}pt/1.32 Arial,sans-serif;font-variant-numeric:tabular-nums;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.pl-page{background:white;width:${d.w - .45}mm;height:${d.h - .45}mm;padding:${o.top}mm ${o.right}mm ${o.bottom}mm ${o.left}mm;break-after:page}.pl-page:last-child{break-after:auto}.pl-content{width:${d.width}mm;height:${d.height}mm;display:flow-root}
.pl-head,.pl-foot{display:flex;align-items:center;gap:4mm;width:${d.width}mm;line-height:1.2}.pl-head{height:18mm;margin-bottom:3mm;border-block:1px solid var(--pl-rule);border-top:1mm solid var(--pl-accent)}.pl-head img{max-width:25mm;max-height:13mm;object-fit:contain}.pl-head b{font:400 13pt/1.12 Georgia,serif;display:block}.pl-head small{font-size:8pt;display:block;margin-top:1mm;color:var(--pl-muted)}.pl-head>div:first-of-type,.pl-foot>span:first-child{flex:1;min-width:0;overflow-wrap:anywhere}.pl-head>div:last-child{text-align:right;font-size:8.5pt;max-width:38%}.pl-foot{border-top:.4mm solid var(--pl-foot);margin-top:3mm;height:10mm;font-size:8pt}.pl-foot b{white-space:nowrap}.pl-foot span{overflow-wrap:anywhere}.pl-tag{font-size:8pt;color:var(--pl-accent);text-transform:uppercase;letter-spacing:1px;font-weight:bold}
.pl-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(30mm,1fr));gap:2mm;margin:0 0 2mm}.pl-metrics div{padding:1.6mm 2mm;background:var(--pl-tint);border-top:.45mm solid var(--pl-accent);overflow-wrap:anywhere}.pl-metrics strong{display:block;font:400 1.5em/1.14 Georgia,serif;margin-top:.5mm}.pl-note{color:var(--pl-note);margin:0 0 2mm;overflow-wrap:anywhere}.pl-content h2{font-size:1.06em;line-height:1.16;margin:0;padding:1.4mm 0 1mm;overflow-wrap:anywhere;color:var(--pl-ink)}.pl-content table{font:inherit;color:inherit;font-variant-numeric:tabular-nums;width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 1.2mm}.pl-content td,.pl-content th{line-height:1.16;padding:.73mm 1.45mm;overflow-wrap:anywhere;text-align:left;vertical-align:top;border:${o.grid ? '.2mm solid var(--pl-grid)' : '0'}}.pl-content th{background:var(--pl-head);color:white;font-weight:bold}.pl-content tr:nth-child(even){background:var(--pl-stripe)}.pl-content td:first-child{font-weight:600}.pl-bars{padding:0 2mm 1.5mm;border:.25mm solid var(--pl-frame);margin:0 0 1.5mm}.pl-bar{display:grid;grid-template-columns:44% 1fr 12%;align-items:center;gap:3mm;min-height:5mm;line-height:1.15;overflow-wrap:anywhere}.pl-bar i{display:block;border-top:2.7mm solid var(--pl-accent)}.pl-bar b{text-align:right}.pl-bar>div{background:var(--pl-track)}
.pl-visual{border-block:.25mm solid var(--pl-grid);margin-bottom:2mm;break-inside:avoid}.pl-keys{display:flex;gap:2mm 5mm;flex-wrap:wrap}.pl-keys span{border-left:1.5mm solid;padding-left:1.5mm;overflow-wrap:anywhere;max-width:100%}
@media screen{html.ready{background:var(--pl-preview)}html.ready body{padding:14px;background:transparent}html.ready .pl-page{display:none;zoom:var(--fit,1);box-shadow:0 2px 12px var(--pl-shadow);margin:auto}html.ready .pl-page.active{display:block}}
@media print{.pl-page.excluded{display:none}.pl-page.last{break-after:auto}}`;
}
export function renderStudio(doc: Document, ctx: PrintContext, options: StudioOptions): RenderedStudioPage[] {
  const d = dimensions(options), o = { ...options, ...d };
  if (o.from && o.to && o.from > o.to) throw Error('Timescale start must not be after finish.');
  doc.head.innerHTML = `<meta charset="utf-8"><title>${esc(ctx.name)} · Solvarium</title><style>${style(o, d)}</style>`;
  doc.documentElement.classList.remove('ready'); doc.body.replaceChildren();
  const pages: RenderedStudioPage[] = [];
  let body!: HTMLElement;
  let report!: { id: string; title: string; group: string };
  function page(label: string): HTMLElement {
    const el = doc.createElement('section'); el.className = 'pl-page';
    el.innerHTML = `${o.headerOn === 'none' ? '' : '<div class="pl-head"></div>'}<div class="pl-content"></div>${o.footerOn === 'none' ? '' : '<div class="pl-foot"></div>'}`;
    doc.body.append(el); body = el.querySelector('.pl-content') as HTMLElement;
    pages.push({ el, label, report }); return body;
  }
  const overflow = (el: HTMLElement): boolean => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  const packages = new Set(ctx.rows.map(r => r.activity?.wbs).filter((w): w is string => Boolean(w)));
  const roots = new Set([...packages].map(path => String(path).split(' / ')[0]));
  const root = roots.size === 1 && packages.size > 1 ? [...roots][0] : '';
  const prefix = root + ' / ';
  function reportPages(data: PrintReportData): void {
    const short = (value: unknown): unknown => root && typeof value === 'string' && packages.has(value) && value.startsWith(prefix) ? value.slice(prefix.length) : value;
    const useRoot = Boolean(root && (data.chart?.bars?.some(([v]) => short(v) !== v) || data.sections.some(s => s.title.startsWith(prefix) || s.headers.some(h => /\bWBS\b/i.test(h)))));
    page(report.title);
    const add = (html: string): void => {
      const el = doc.createElement('div'); el.innerHTML = html; body.append(el);
      if (overflow(body) && body.childElementCount > 1) page(report.title).append(el);
    };
    if (data.metrics?.length) add(`<div class="pl-metrics">${data.metrics.map(([a, b]) => `<div>${esc(a)}<strong>${esc(b)}</strong></div>`).join('')}</div>`);
    if (data.note) add(`<div class="pl-note">${esc(data.note)}</div>`);
    if (useRoot) add(`<div class="pl-note"><b>WBS root:</b> ${esc(root)}</div>`);
    if (data.plot) { const svg = visualPlot(data.plot, d.width, d.height, o.font); if (svg) add(svg); }
    if (data.chart?.bars?.length) {
      const vals = data.chart.bars.filter(([, v]) => Number.isFinite(v)), peak = vals.reduce((v, [, n]) => Math.max(v, Math.abs(n)), 0) || 1;
      for (let i = 0; i < vals.length; i += 10) add(`<div class="pl-bars"><h2>${esc(data.chart.title)}</h2>${vals.slice(i, i + 10).map(([label, n]) => `<div class="pl-bar"><span>${esc(short(label))}</span><div><i style="width:${100 * Math.abs(n) / peak}%;${n < 0 ? 'border-color:var(--pl-negative)' : ''}"></i></div><b>${esc(n.toLocaleString('en-US', { maximumFractionDigits: 3 }))}</b></div>`).join('')}</div>`);
    }
    for (const section of data.sections) {
      const { headers, empty } = section;
      const title = useRoot && section.title.startsWith(prefix) ? section.title.slice(prefix.length) : section.title;
      const rows = useRoot ? section.rows.map(row => row.map((v, j) => /\bWBS\b/i.test(headers[j]) ? short(v) : v)) : section.rows;
      if (!rows.length) { add(`<h2>${esc(title)}</h2><div class="pl-note">${esc(empty || 'No matching records.')}</div>`); continue; }
      const weights = headers.map((h, j) => rows.reduce((width, r) => Math.min(40, Math.max(width, String(r[j] ?? '').length)), Math.max(8, String(h).length)));
      const total = weights.reduce((a, b) => a + b, 0);
      const numeric = headers.map((_, j) => rows.some(r => typeof r[j] === 'number') && rows.every(r => r[j] == null || typeof r[j] === 'number'));
      const align = (j: number): string => numeric[j] ? ' style="text-align:right"' : '';
      const table = `<table><colgroup>${weights.map(w => `<col style="width:${w / total * 100}%">`).join('')}</colgroup><thead><tr>${headers.map((v, j) => `<th${align(j)}>${esc(v)}</th>`).join('')}</tr></thead><tbody></tbody></table>`;
      let offset = 0;
      while (offset < rows.length) {
        const block = doc.createElement('div'); block.innerHTML = `<h2>${esc(title)}${offset ? ' · continued' : ''}</h2>${table}`; body.append(block);
        const tbody = block.querySelector('tbody') as HTMLTableSectionElement;
        const count = Math.min(rows.length - offset, Math.ceil(d.height / 3) + 1);
        tbody.innerHTML = rows.slice(offset, offset + count).map(row => `<tr>${row.map((v, j) => `<td${align(j)}>${esc(v)}</td>`).join('')}</tr>`).join('');
        const end = body.getBoundingClientRect().bottom - 10;
        const trs = Array.from(tbody.rows); let keep = trs.findIndex(tr => tr.getBoundingClientRect().bottom > end);
        if (keep === -1) keep = trs.length;
        if (keep === 1 && rows.length - offset > 1 && body.childElementCount > 1) keep = 0;
        if (keep > 2 && rows.length - offset - keep === 1) keep--;
        if (!keep && body.childElementCount === 1) throw Error(`A row in ${title} is taller than the sheet. Use larger paper or smaller text.`);
        if (!keep) block.remove(); else for (let j = keep; j < trs.length; j++) trs[j].remove();
        offset += keep;
        if (offset < rows.length) page(report.title + ' · ' + title);
      }
    }
  }
  for (const id of o.ids) {
    const found = library.find(t => t.id === id); if (!found) continue;
    report = found;
    if (found.build) { reportPages(found.build(ctx)); continue; }
    const settings = { ...o, baseline: o.baseline && ctx.rows.some(r => Boolean(r.baseFinish)), mode: found.mode, columns: o.columns.filter(k => ctx.columns.some(c => c.key === k)) };
    if (!settings.columns.length && found.mode !== 'chart') throw Error('Select at least one activity column.');
    const content = plotContext(ctx, settings);
    if (!content.rows.length) throw Error('No activities match the print filter. Change the scope or search text.');
    const at = (percent: number) => plotPages(content, { ...settings, width: d.width * 100 / percent, height: d.height * 100 / percent });
    let percent = o.scaling === 'fit' ? 100 : o.percent, plots = at(percent);
    if (o.scaling === 'fit' && plots.some(p => p.band > o.tall)) {
      const floor = Math.ceil(600 / o.font);
      let lo = floor, hi = 99, best: ReturnType<typeof at> | null = null;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2), candidate = at(mid);
        if (candidate.some(p => p.band > o.tall)) hi = mid - 1;
        else { best = candidate; percent = mid; lo = mid + 1; }
      }
      if (!best) throw Error('That height would require text below 6 pt. Allow more sheets down, reduce fields or choose larger paper.');
      plots = best;
    }
    if (percent * o.font < 600) throw Error('Increase print scale or font size to keep text at least 6 pt.');
    for (const p of plots) {
      const area = page(p.label + ' · ' + percent + '%'); area.innerHTML = p.html;
      const svg = area.firstElementChild as HTMLElement | null;
      if (svg) { svg.style.width = d.width + 'mm'; svg.style.height = d.height + 'mm'; }
    }
  }
  if (!pages.length) throw Error('Select a print template.');
  if (o.ids.length > 1) {
    const contents = o.ids.map(id => {
      const matches = pages.filter(p => p.report.id === id);
      if (!matches.length) return null;
      return { title: matches[0].report.title, group: matches[0].report.group, first: pages.indexOf(matches[0]), count: matches.length };
    }).filter((x): x is { title: string; group: string; first: number; count: number } => Boolean(x));
    const per = Math.max(3, Math.floor((o.height - 20) / (o.font * .85 + 5)));
    const sheets = Math.ceil(contents.length / per), indexPages: RenderedStudioPage[] = [];
    report = { id: 'contents', title: 'Report contents', group: 'Issue register' };
    for (let start = 0; start < contents.length; start += per) {
      const front = page('Report contents');
      front.innerHTML = `<h2>${contents.length} reports · ${pages.length - 1 + sheets} sheets</h2><table><thead><tr><th style="width:9%">No.</th><th style="width:47%">Report</th><th>Discipline</th><th style="width:16%">Sheets</th></tr></thead><tbody>${contents.slice(start, start + per).map((entry, i) => { const n = entry.first + sheets + 1; return `<tr><td>${String(start + i + 1).padStart(2, '0')}</td><td>${esc(entry.title)}</td><td>${esc(entry.group)}</td><td>${n}${entry.count > 1 ? ' to ' + (n + entry.count - 1) : ''}</td></tr>`; }).join('')}</tbody></table>`;
      indexPages.push(pages.pop()!);
    }
    doc.body.prepend(...indexPages.map(p => p.el)); pages.unshift(...indexPages);
  }
  const warnings: number[] = [];
  pages.forEach(({ el, report: r, label }, i) => {
    const header = el.querySelector('.pl-head') as HTMLElement | null, footer = el.querySelector('.pl-foot') as HTMLElement | null, num = i + 1, total = pages.length;
    const sub = (s: string): string => substitute(s, ctx, num, total);
    if (header && show(o.headerOn, num, total)) header.innerHTML = `${/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(o.logo) ? `<img alt="" src="${o.logo}">` : ''}<div><b>${esc(o.title || r.title)}</b><small>${sub(o.header)}${o.title ? ' · ' + esc(r.title) : ''}</small></div><div><strong class="pl-tag">${esc(r.group)}</strong><br>Data date ${esc(ctx.dataDate)}${ctx.reference ? ' · Reference: ' + esc(ctx.reference) : ''}${o.revision ? '<br>Rev. ' + esc(o.revision) : ''}</div>`;
    if (footer && show(o.footerOn, num, total)) footer.innerHTML = `<span>${sub(o.footer) || 'SOLVARIUM'}</span>${o.checked ? '<span>Checked: ' + esc(o.checked) + '</span>' : ''}${o.approved ? '<span>Approved: ' + esc(o.approved) + '</span>' : ''}<b>${num} / ${total}</b>`;
    el.dataset.label = label; el.dataset.template = r.id;
    const content = el.querySelector('.pl-content') as HTMLElement | null;
    if ([header, footer, content].some(n => n && overflow(n))) warnings.push(num);
  });
  if (warnings.length) throw Error(`Content exceeds sheet ${warnings.slice(0, 5).join(', ')}. Increase paper size or reduce text and margins.`);
  doc.documentElement.classList.add('ready'); return pages;
}
export function pageRange(raw: string, total: number): number[] {
  if (!raw.trim()) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set<number>();
  for (const block of raw.split(',')) {
    const m = block.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m || +m[1] < 1 || +(m[2] || m[1]) > total || +(m[2] || m[1]) < +m[1]) return [];
    for (let i = +m[1]; i <= +(m[2] || m[1]); i++) set.add(i);
  }
  return [...set].sort((a, b) => a - b);
}
