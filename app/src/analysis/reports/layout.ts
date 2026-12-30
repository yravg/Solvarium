import { publicationCss } from './publication.ts';
// Schedule report layouts. DWTS P6 schedule is the default: header block (logo, title, data date, revision, print date),
// activity table in P6 column order with a bar per row, footer with revision and parity status. Generic is a plain table.
// The layout is data (normalizeLayout); scheduleHtml builds the printable page from it. Nothing here writes to the project.
import { scheduleOf } from '../quality/schedule.ts';
import { isoAdd, dmy } from './portfolio.ts';
import { actFinishDay } from '../../util/finishDay.js';
import { escapeHtml as esc } from '../../util/html.ts'; // QA-08: the shared escaper
import type { StudioDraft } from './studio.ts';

export type LayoutId = 'dwts' | 'generic';
export type LayoutColumn = 'id' | 'name' | 'od' | 'rd' | 'start' | 'finish' | 'baseline' | 'variance' | 'tf' | 'cal' | 'bar' | 'res';
export type LayoutPaper = 'A3 landscape' | 'A4 landscape' | 'A3 portrait' | 'A4 portrait';
export type LayoutGroupBy = 'wbs' | 'none';

export interface LayoutHeaderFlags {
  title: boolean;
  dates: boolean;
  printed: boolean;
  client: boolean;
}

export interface ReportLayout {
  id: LayoutId;
  logoText: string;
  accent: string;
  client: string;
  header: LayoutHeaderFlags;
  columns: LayoutColumn[];
  paper: LayoutPaper;
  rowsPerPage: number;
  groupBy: LayoutGroupBy;
  critRed: boolean;
  footerParity: boolean;
}

export interface LayoutStorageLike {
  getItem: (k: string) => string | null;
  setItem: (k: string, v: string) => void;
}

export interface ScheduleActRow {
  kind: 'act';
  id: string;
  name: string;
  wbs: string;
  od: number;
  rd: number;
  es: number;
  ef: number;
  ms: boolean;
  crit: boolean;
  start: string | null;
  finish: string;
  baseline: string;
  variance: number | null;
  tf: number | null;
  cal: string;
  res: string;
}

export interface ScheduleGroupRow {
  kind: 'group';
  label: string;
}

export type ScheduleTableRow = ScheduleActRow | ScheduleGroupRow;

export interface ScheduleHtmlInput {
  project: { activities: Array<{ id: string; req?: Record<string, number>; [key: string]: unknown }>; [key: string]: unknown };
  meta: { name?: string; rev?: string; dataDate?: string; startDate?: string; code?: string };
  F: { cpm: unknown };
  st: { generated: string; parity: string; version: string; author?: string };
  layout?: Partial<ReportLayout> | null;
  logo?: string | null;
  studio?: StudioDraft;
}

interface BarContext {
  min: number;
  span: number;
  w: number;
  accent: string;
  critRed: boolean;
}

export const LAYOUT_IDS: readonly LayoutId[] = ['dwts', 'generic'];
export const LAYOUT_NAMES: Record<LayoutId, string> = { dwts: 'DWTS P6 schedule', generic: 'Generic' };
export const COLUMNS: readonly LayoutColumn[] = ['id', 'name', 'od', 'rd', 'start', 'finish', 'baseline', 'variance', 'tf', 'cal', 'bar', 'res'];
export const COLUMN_LABEL: Record<LayoutColumn, string> = { id: 'ID', name: 'Activity name', od: 'OD', rd: 'RD', start: 'Start', finish: 'Finish', baseline: 'Baseline finish', variance: 'Finish Δ cd', tf: 'TF', cal: 'Calendar', bar: 'Bar chart', res: 'Resources' };
export const PAPERS: readonly LayoutPaper[] = ['A3 landscape', 'A4 landscape', 'A3 portrait', 'A4 portrait'];
export const LAYOUT_KEY = 'schedmate.reportLayout.v1';
export const DEFAULT_LAYOUT: ReportLayout = {
  id: 'dwts', logoText: '', accent: '#171717', client: '', header: { title: true, dates: true, printed: true, client: false },
  columns: ['id', 'name', 'od', 'rd', 'start', 'finish', 'tf', 'bar'], paper: 'A3 landscape', rowsPerPage: 40, groupBy: 'wbs', critRed: true, footerParity: true,
};

export function normalizeLayout(raw: unknown): ReportLayout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cols = Array.isArray(r.columns) ? COLUMNS.filter(c => (r.columns as unknown[]).includes(c)) : DEFAULT_LAYOUT.columns;
  const rows = Math.round(Number(r.rowsPerPage));
  return {
    id: LAYOUT_IDS.includes(r.id as LayoutId) ? (r.id as LayoutId) : DEFAULT_LAYOUT.id,
    logoText: String(r.logoText || '').slice(0, 40), client: String(r.client || '').slice(0, 80),
    accent: typeof r.accent === 'string' && /^#[0-9a-f]{6}$/i.test(r.accent) ? r.accent : DEFAULT_LAYOUT.accent,
    header: { ...DEFAULT_LAYOUT.header, ...((r.header && typeof r.header === 'object' ? r.header : {}) as Partial<LayoutHeaderFlags>) },
    columns: cols.length ? cols : DEFAULT_LAYOUT.columns,
    paper: PAPERS.includes(r.paper as LayoutPaper) ? (r.paper as LayoutPaper) : DEFAULT_LAYOUT.paper,
    rowsPerPage: rows >= 5 && rows <= 200 ? rows : DEFAULT_LAYOUT.rowsPerPage,
    groupBy: r.groupBy === 'none' ? 'none' : 'wbs', critRed: r.critRed !== false, footerParity: r.footerParity !== false,
  };
}
export function loadLayout(storage: LayoutStorageLike | null = typeof localStorage !== 'undefined' ? localStorage : null): ReportLayout {
  try { return normalizeLayout(JSON.parse(storage!.getItem(LAYOUT_KEY) || 'null')); } catch { return normalizeLayout(null); }
}
export function saveLayout(layout: unknown, storage: LayoutStorageLike | null = typeof localStorage !== 'undefined' ? localStorage : null): void {
  storage!.setItem(LAYOUT_KEY, JSON.stringify(normalizeLayout(layout)));
}

// Rows of the activity table: group rows (one per WBS path) and activity rows, both in WBS then start order.
export function scheduleRows(
  project: { activities: Array<{ id: string; req?: Record<string, number>; [key: string]: unknown }>; [key: string]: unknown },
  cpm: unknown,
  startDate: string | null | undefined,
  { groupBy = 'wbs', studio }: { groupBy?: LayoutGroupBy; studio?: StudioDraft } = {},
): ScheduleTableRow[] {
  const s = scheduleOf(project, cpm) as { cpm?: unknown; acts: Array<{ id: string; name: string; wbs: string; dur: number; rem: number; es: number; ef: number; ms?: boolean; crit: boolean; incomplete: boolean; tfWd: number | null; calName: string }> } | null;
  if (!s || !s.cpm) return [];
  const iso = (t: number): string | null => (startDate ? isoAdd(startDate, t) : null);
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const acts: ScheduleActRow[] = s.acts.flatMap(a => {
    const src = byId.get(a.id) || { id: a.id };
    const end = actFinishDay(src, a.ef);
    const finish = iso(end), start = iso(a.es);
    if ((studio?.scope === 'critical' && !a.crit) || (studio?.scope === 'milestones' && !a.ms) || (studio?.scope === 'incomplete' && !a.incomplete)
      || (studio?.from && (!finish || finish < studio.from)) || (studio?.to && (!start || start > studio.to))) return [];
    const baseline = typeof src.blFinish === 'number' && Number.isFinite(src.blFinish) ? actFinishDay(src, src.blFinish) : null;
    return {
      kind: 'act', id: a.id, name: a.name, wbs: a.wbs, od: a.dur, rd: a.rem, es: a.es, ef: a.ef, ms: a.dur <= 0, crit: a.crit,
      start: a.ms ? null : dmy(start), finish: dmy(finish), baseline: baseline == null ? '—' : dmy(iso(baseline)), variance: baseline == null ? null : end - baseline, tf: a.tfWd, cal: a.calName,
      res: Object.entries(src.req || {}).filter(([, u]) => u > 0).map(([r]) => r).join(', '),
    };
  });
  acts.sort((x, y) => (groupBy === 'wbs' ? x.wbs.localeCompare(y.wbs) : 0) || x.es - y.es || x.id.localeCompare(y.id));
  if (groupBy !== 'wbs') return acts;
  const out: ScheduleTableRow[] = [];
  let last: string | null = null;
  for (const a of acts) { if (a.wbs !== last) { out.push({ kind: 'group', label: a.wbs || '—' }); last = a.wbs; } out.push(a); }
  return out;
}

const cellOf = (c: LayoutColumn, a: ScheduleActRow, ctx: BarContext): string => {
  if (c === 'id') return `<td class="m">${esc(a.id)}</td>`;
  if (c === 'name') return `<td>${esc(a.name)}</td>`;
  if (c === 'od') return `<td class="n">${a.od}</td>`;
  if (c === 'rd') return `<td class="n">${a.rd}</td>`;
  if (c === 'start') return `<td class="m">${a.start ?? ''}</td>`;
  if (c === 'finish') return `<td class="m">${a.finish}</td>`;
  if (c === 'baseline') return `<td class="m">${a.baseline}</td>`;
  if (c === 'variance') return `<td class="n">${a.variance == null ? '—' : (a.variance > 0 ? '+' : '') + a.variance}</td>`;
  if (c === 'tf') return `<td class="n${a.tf != null && a.tf < 0 ? ' neg' : ''}">${a.tf == null ? '' : a.tf < 0 ? '−' + -a.tf : a.tf}</td>`;
  if (c === 'cal') return `<td>${esc(a.cal)}</td>`;
  if (c === 'res') return `<td>${esc(a.res)}</td>`;
  const x = (t: number): string => ((t - ctx.min) / ctx.span * ctx.w).toFixed(1), red = ctx.critRed && a.crit;
  const shape = a.ms ? `<path d="M${x(a.es)} 1l5 5l-5 5l-5 -5z" fill="${ctx.accent}"/>` : `<rect x="${x(a.es)}" y="2" width="${Math.max(2, (a.ef - a.es) / ctx.span * ctx.w).toFixed(1)}" height="8" rx="1" fill="${red ? '#B4451F' : ctx.accent}" opacity="${red ? 1 : .6}"/>`;
  return `<td class="bar"><svg width="${ctx.w}" height="12" viewBox="0 0 ${ctx.w} 12">${shape}</svg></td>`;
};

// x: { project, meta { name, rev, dataDate, startDate, code? }, F (facts), st (stamp), layout, logo (data URL) | null, client }
export function scheduleHtml({ project, meta, F, st, layout, logo = null, studio }: ScheduleHtmlInput): string {
  const L = normalizeLayout(layout);
  const rows = scheduleRows(project, F.cpm, meta.startDate, { groupBy: L.id === 'dwts' ? L.groupBy : 'none', studio });
  const acts = rows.filter((r): r is ScheduleActRow => r.kind === 'act');
  const chosen = L.id === 'dwts' ? L.columns : L.columns.filter(c => c !== 'bar');
  const cols = studio?.baseline ? [...new Set<LayoutColumn>([...chosen, 'baseline', 'variance'])] : chosen;
  const min = acts.reduce((day, a) => Math.min(day, a.es), 0);
  const ctx: BarContext = { min, span: Math.max(1, acts.reduce((day, row) => Math.max(day, row.ef), 1) - min), w: 220, accent: L.accent, critRed: L.critRed };
  const per = L.rowsPerPage, pages: ScheduleTableRow[][] = [];
  for (let i = 0; i < rows.length; i += per) pages.push(rows.slice(i, i + per));
  if (!pages.length) pages.push([]);
  const title = `${meta.name || ''} · Schedule report`;
  const head = `<thead><tr>${cols.map(c => `<th class="${c === 'od' || c === 'rd' || c === 'tf' ? 'n' : ''}">${esc(COLUMN_LABEL[c])}</th>`).join('')}</tr></thead>`;
  const body = (rs: ScheduleTableRow[]): string => `<tbody data-report-count="${acts.length}/${project.activities.length}">${rs.map(r => (r.kind === 'group' ? `<tr class="grp"><td colspan="${cols.length}">${esc(r.label)}</td></tr>` : `<tr class="${L.critRed && r.crit ? 'crit' : ''}">${cols.map(c => cellOf(c, r, ctx)).join('')}</tr>`)).join('') || `<tr><td colspan="${cols.length}">No activities match the report scope.</td></tr>`}</tbody>`;
  const lg = logo ? `<img src="${esc(logo)}" alt="" style="max-height:44px">` : L.logoText ? `<b class="lt">${esc(L.logoText)}</b>` : '';
  const meta$: Array<[string, string | undefined]> = ([L.header.dates && ['Data date', meta.dataDate], L.header.dates && ['Revision', meta.rev], L.header.printed && ['Printed', st.generated], L.header.client && L.client && ['Client', L.client]] as Array<false | [string, string | undefined]>).filter((x): x is [string, string | undefined] => Boolean(x));
  const header = L.id === 'dwts'
    ? `<div class="hd"><div class="lg">${lg}</div><div class="tt">${L.header.title ? `<b>${esc(title)}</b><span>${esc([meta.code && 'Project ' + meta.code, L.groupBy === 'wbs' ? 'sorted by WBS' : ''].filter(Boolean).join(' · '))}</span>` : ''}</div><table class="mt">${meta$.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v ?? '')}</td></tr>`).join('')}</table></div>`
    : `<h1>${esc(title)}</h1><p class="sub">${esc(meta$.map(([k, v]) => k + ' ' + (v ?? '')).join(' · '))}</p>`;
  const legend = L.id === 'dwts' && cols.includes('bar') ? `<span class="lgd"><i style="background:${L.accent};opacity:.6"></i>Activity <i style="background:#B4451F"></i>Critical <i style="background:${L.accent};transform:rotate(45deg);width:7px;height:7px"></i>Milestone</span>` : '';
  const foot = (n: number): string => `<div class="ft"><span>Revision ${esc(meta.rev ?? '')} · data date ${esc(meta.dataDate ?? '')}</span>${L.footerParity ? `<span>parity ${esc(st.parity)}</span>` : ''}<span>layout: ${esc(LAYOUT_NAMES[L.id])}</span><span>${esc(st.version)} · generated ${esc(st.generated)}${st.author ? ' · by ' + esc(st.author) : ''}</span>${legend}<span class="pn">Page ${n} of ${pages.length}</span></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
@page{size:${L.paper};margin:10mm}body{margin:0;font:11px/1.35 system-ui,sans-serif;color:#171717}.pg{padding:8px 12px;break-after:page}.pg:last-child{break-after:auto}
.hd{display:flex;align-items:flex-end;gap:16px;border-bottom:3px solid ${L.accent};padding-bottom:6px;margin-bottom:8px}.lg{min-width:80px}.lt{font-size:18px;color:${L.accent}}.tt{flex-grow:1;display:flex;flex-direction:column}.tt b{font-size:16px}.tt span{color:#636363}
.mt{border-collapse:collapse;font-size:10.5px}.mt th{text-align:left;color:#636363;padding:0 10px 0 0;font-weight:500}h1{font-size:18px;color:${L.accent};margin:0}.sub{margin:2px 0 8px;color:#636363}
table.t{border-collapse:collapse;width:100%}table.t th{background:${L.accent};color:#fff;text-align:left;padding:3px 6px;font-weight:600}table.t td{border-bottom:1px solid #E6DECB;padding:2px 6px}.n{text-align:right}.m{font-family:monospace;white-space:nowrap}.neg{color:#B4451F}
tr.grp td{background:#F0F0F0;font-weight:700}tr.crit td{color:#B4451F}td.bar{padding:0 6px}thead{display:table-header-group}tr{break-inside:avoid}
.ft{display:flex;gap:16px;align-items:center;border-top:2px solid ${L.accent};margin-top:8px;padding-top:4px;font:10px monospace;color:#636363}.pn{margin-left:auto}.lgd i{display:inline-block;width:14px;height:6px;margin:0 3px 0 8px}
${publicationCss}
.hd{align-items:center}.tt b{font:400 22px/1.1 var(--rep-title)}table.t th{background:${L.accent};color:#fff}
@media screen and (max-width:600px){.hd,.ft{flex-wrap:wrap}.lg:empty{display:none}.mt th,.mt td{min-width:0!important}.tt b{font-size:19px}}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>${pages.map((p, i) => `<section class="pg">${header}<table class="t">${head}${body(p)}</table>${foot(i + 1)}</section>`).join('')}</body></html>`;
}
