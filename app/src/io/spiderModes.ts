// Spider Modes (the `layouts` table of a .sprj or Spider JSON export) -> Gantt layouts + pane widget descriptions (PRD DSH-M01..M03). Pure.
//
//   importModes(layoutsRows) -> { modes: [{ code, name, gantt: { columns, filters, sort, scale }, panes: [description], unknownBits: [{ pane, field, bit }] }],
//                                 report: [{ code, becomes: 'Gantt layout' | 'Gantt + panes', panes, result }] }
//
// A Mode's Source is XML: <Project><GantAct> (columns, filter, scale) with <Diags><Diag> panes; each pane's series are <Graph><Source> and
// <SubGraph><Source> lines "P <Kind>:<code>,Field:..,Name:..,Color:..,<flag>:Y". Pane description shape: app/src/dashboard/describe.js.
// The file is untrusted: nothing throws, unmapped kinds / owner types / style bits are kept in query.raw and reported (DSH-M03).
import { parseXML, kid, kidsOf, txt, findAll } from './p6xml.ts';

export interface SpiderLayoutRow {
  Code?: string | number | null;
  Name?: string | number | null;
  Source?: string | null;
  f_DoNotShowInTables?: string;
}

export interface SpiderGanttColumn {
  field: string;
  width: number;
  flag: number;
}

export interface SpiderGanttScale {
  unit: number | null;
  begin: number | null;
  end: number | null;
}

export interface SpiderGanttConfig {
  columns: SpiderGanttColumn[];
  filters: string[];
  sort: string | null;
  scale: SpiderGanttScale;
  view?: 'act' | 'res' | 'mat' | 'table';
  structure?: string;
  split?: number | null;
  splitEnd?: number | null;
  bound?: number | null;
  visualStyle?: number;
  lines?: number | null;
  detail?: number | null;
  exceptions?: string[];
  collapsed?: string[];
  expanded?: string[];
  condition?: string;
  filterName?: string;
  paths?: Record<string, string>;
}

export interface SpiderUnknownBit {
  pane: string;
  field: string;
  bit: number | string;
}

export interface SpiderPaneQuery {
  source: string;
  period: string;
  measure?: string;
  split?: string;
  owner?: { type: string; id?: string };
  ids?: string[];
  cumulative?: boolean;
  baseline?: string;
  alap?: boolean;
  withPlan?: boolean;
  withFact?: boolean;
  spend?: string;
  raw: { diag: Record<string, string>; series: Array<{ text: string; sub: boolean }> };
}

export interface SpiderPaneDescription {
  v: 1;
  id: string;
  title: string;
  form: 'flow' | 'banana' | 'stacked' | 'line' | 'histogram';
  query: SpiderPaneQuery;
  options: {
    height?: number;
    colors?: Record<string, string>;
    followFilters?: boolean;
  };
}

export interface SpiderMode {
  code: string;
  name: string;
  gantt: SpiderGanttConfig;
  panes: SpiderPaneDescription[];
  unknownBits: SpiderUnknownBit[];
}

export interface SpiderModeReport {
  code: string;
  becomes: 'Gantt layout' | 'Gantt + panes';
  panes: number;
  result: string;
}

export interface ImportedSpiderModes {
  modes: SpiderMode[];
  report: SpiderModeReport[];
}

interface XmlNode {
  name: string;
  text: string;
  kids: XmlNode[];
}

interface ParsedSeriesEntry {
  type: string;
  pairs: Array<[string, string]>;
  f: Record<string, string>;
  sub: boolean;
  kind: string;
  code: string;
  text?: string;
}

// Series kind -> query.source. Evidence: the two Spider sample projects (34 + 32 Modes, 120 series): CenterCost / Cost on the cost Modes
// (035, 037, 550, 560), CenterRes / Resource on the resource Modes (050, 055, 057, 060, 120), Material on 045, 047, 110, 115 (SpendType I / E
// on a materials schedule), UserField on a user-field pane. No series kind marks cash: the cash Modes (550-570) are cost centres, so they import as 'cost'.
const SOURCE_OF: Record<string, string> = { CenterCost: 'cost', Cost: 'cost', CenterRes: 'resource', Resource: 'resource', Material: 'material', UserField: 'userfield' };
const CENTRES: ReadonlyArray<string> = ['CenterCost', 'CenterRes'];
// A series with Field and no object (Modes 055, 059) is a project total of that field.
const FIELD_SOURCE: Record<string, string> = { CostTotal: 'cost', WorkLoadSum: 'resource', Number: 'resource' };
const MEASURE_OF: Record<string, string> = { WorkLoadSum: 'hours', Number: 'units' };
// Diag MainObjType -> owner type. Evidence: each pane's MainObjCode matched against the sample tables: 0x82000000 = a wbsCont node
// (MainObjIsMain 1 = the level-1 root, i.e. the project; struct_main nodes are phases), 0x83000000 = an obsCont node, 0x02000000 = an activity.
// 0x03000000 (resources) and 0x04000000 (materials) also occur but the description has no such owner: kept in raw, reported.
const OWNER_OF: Record<number, string> = { [0x82000000]: 'phase', [0x83000000]: 'obs', [0x02000000]: 'activity' };
const CUMULATIVE = 64; // Style bit 64 = cumulative: the one bit confirmed across the sample
// Style bits set on every pane of both samples (87 panes): they never tell two panes apart, so they stay in raw and are not reported.
const EVERY_PANE: ReadonlyArray<number> = [8, 128, 16384, 8388608, 16777216, 33554432, 67108864];
const SPEND: Record<string, string> = { I: 'income', E: 'expense' };

const yes = (v: unknown): boolean => /^(y|yes|1|true)$/i.test(String(v || '').trim());

/** "P CenterCost:c1,Name:a, b,Color:255" -> { type: 'P', pairs: [['CenterCost', 'c1'], ['Name', 'a, b'], ['Color', '255']] } (a comma inside a value stays in it) */
export function parseSeries(text: string): { type: string; pairs: Array<[string, string]> } {
  const m = /^(\S+)\s+([\s\S]*)$/.exec(text.trim()), pairs: Array<[string, string]> = [];
  for (const part of (m ? m[2] : text).split(',')) {
    const i = part.indexOf(':'), k = part.slice(0, i).trim();
    if (i > 0 && /^\w+$/.test(k)) pairs.push([k, part.slice(i + 1)]);
    else if (pairs.length) pairs[pairs.length - 1][1] += ',' + part;
  }
  return { type: m ? m[1] : '', pairs };
}

/** non-negative integer -> its set bits (safe beyond 2^31, where JS bit operators wrap) */
const bitsOf = (n: number): number[] => { const out: number[] = []; for (let b = 1; b <= n && out.length < 53; b *= 2) if (Math.floor(n / b) % 2) out.push(b); return out; };

/** Windows COLORREF (0x00BBGGRR, Spider's Color) -> '#rrggbb', or null */
export const hex = (v: unknown): string | null => {
  const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 0xffffff) return null;
  return '#' + [n % 256, Math.floor(n / 256) % 256, Math.floor(n / 65536)].map(x => x.toString(16).padStart(2, '0')).join('');
};

function modeCode(name: string, used: Set<string>): string {
  const m = /\bmod[eo]\s*(\d+)/i.exec(name);
  const base = m ? m[1] : (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'mode');
  let code = base; for (let n = 2; used.has(code); n++) code = base + '-' + n;
  used.add(code);
  return code;
}

function ganttOf(g: XmlNode, hidden?: string): SpiderGanttConfig {
  const cols = txt(g, 'Columns2').split(/\s+/).filter(Boolean), columns: SpiderGanttColumn[] = [];
  for (let i = 0; i < cols.length; i += 3) columns.push({ field: cols[i], width: Number(cols[i + 1]) || 0, flag: Number(cols[i + 2]) || 0 });
  const n = (k: string): number | null => (txt(g, k) === '' || !Number.isFinite(Number(txt(g, k))) ? null : Number(txt(g, k)));
  const excluded = new Set(typeof hidden === 'string' ? hidden.split('|') : []);
  const groups = (key: string) => kid(g, key) ? (kidsOf(kid(g, key), 'Group') as XmlNode[]).map(row => row.text.trim()) : undefined;
  const exceptions=(kidsOf(kid(g,'Exceptions'),'Exception') as XmlNode[]).map(e=>txt(e,'Code')).filter(Boolean);
  const style = n('VisObjStyle');
  const view = !excluded.has('GanttAct') ? 'act' : !excluded.has('GanttRes') ? 'res' : !excluded.has('GanttMat') ? 'mat' : 'table';
  return { ...(exceptions.length?{exceptions}:{}), ...(style != null || excluded.size || txt(g, 'CurStruct') || n('SplitPos0') != null
    ? { view, ...(style!=null ? {visualStyle:style} : {}), structure: txt(g, 'CurStruct'), split: n('SplitPos0'), splitEnd: n('SplitPos1'), bound: n('ColBound'), collapsed: groups('CollapsedGroups'), expanded: groups('ExpandedGroups'), lines: n('RowLines'), detail: n('LastDetailLevel') } : {}),
    columns, filters: txt(g, 'Filter') ? [txt(g, 'Filter')] : [], sort: txt(g, 'Sort') || null, scale: { unit: n('ScaleUnit'), begin: n('ScaleBegin'), end: n('ScaleEnd') } };
}

function paneOf(d: XmlNode, id: string, unknown: SpiderUnknownBit[]): SpiderPaneDescription | null {
  const raw: { diag: Record<string, string>; series: Array<{ text: string; sub: boolean }> } = { diag: {}, series: [] };
  for (const k of d.kids) if (!k.kids.length) raw.diag[k.name] = k.text;
  const lines: Array<{ text: string; sub: boolean }> = [...(kidsOf(d, 'Graph') as XmlNode[]), ...(kidsOf(d, 'SubGraph') as XmlNode[])].flatMap(g => (kidsOf(g, 'Source') as XmlNode[]).map(s => ({ text: s.text, sub: g.name === 'SubGraph' })));
  const all: ParsedSeriesEntry[] = lines.map(({ text, sub }) => { const p = parseSeries(text), f = Object.fromEntries(p.pairs); raw.series.push({ text, sub }); return { ...p, f, sub, kind: p.pairs[0] ? p.pairs[0][0] : '', code: p.pairs[0] ? p.pairs[0][1] : '' }; });
  const note = (field: string, bit: number | string): void => { unknown.push({ pane: id, field, bit }); };

  for (const field of ['Style', 'Style1']) {
    const t = txt(d, field), n = Number(t);
    if (t === '') continue;
    if (!Number.isSafeInteger(n) || n < 0) { note(field, t); continue; }
    for (const b of bitsOf(n)) if (!(field === 'Style' && (b === CUMULATIVE || EVERY_PANE.includes(b)))) note(field, b);
  }
  const shape = txt(d, 'f_DiagramShape');
  if (shape && !/^(histogram|line)$/i.test(shape)) note('f_DiagramShape', shape);

  const srcOf = (s: ParsedSeriesEntry): string | undefined => (s.kind === 'Field' ? FIELD_SOURCE[s.code] : SOURCE_OF[s.kind]);
  const mapped = all.filter(s => Boolean(srcOf(s)));
  for (const s of all) if (!srcOf(s)) note('series', s.kind === 'Field' ? 'Field:' + s.code : s.kind || s.text || '');
  if (!mapped.length) return null;

  const query: SpiderPaneQuery = { source: srcOf(mapped[0])!, period: 'day', raw };
  const field = mapped.map(s => s.kind === 'Field' ? s.code : s.f.Field).find(x => Boolean(x && MEASURE_OF[x]));
  const spends = [...new Set(mapped.map(s => SPEND[String(s.f.SpendType || '').trim().toUpperCase()]).filter(Boolean))];
  if (field) query.measure = MEASURE_OF[field];
  else if (spends.length) query.measure = spends.length > 1 ? 'inout' : spends[0] === 'income' ? 'in' : 'out';
  const centres = mapped.filter(s => CENTRES.includes(s.kind)), objs = mapped.filter(s => s.kind !== 'Field' && !CENTRES.includes(s.kind));
  const ids = [...new Set(mapped.filter(s => s.kind !== 'Field').map(s => s.code))];
  if (centres.length && (objs.length || mapped.some(s => s.sub))) query.split = 'component';
  else if (centres.length && centres.every(s => s.kind === 'CenterCost')) query.split = 'costCentre';
  else if (new Set(objs.map(s => s.code)).size > 1) query.split = 'member';

  const type = Number(txt(d, 'MainObjType')), code = txt(d, 'MainObjCode');
  let owner = OWNER_OF[type];
  if (owner === 'phase') owner = txt(d, 'MainObjIsMain') === '1' ? 'project' : (txt(d, 'MainObjStructCode') || 'struct_main') === 'struct_main' ? 'phase' : 'wbs';
  if (owner) query.owner = code ? { type: owner, id: code } : { type: owner };
  else if (txt(d, 'MainObjType')) note('MainObjType', Number.isSafeInteger(type) ? type : txt(d, 'MainObjType'));
  if (ids.length) query.ids = ids;
  const style = Number(txt(d, 'Style'));
  if (Number.isSafeInteger(style) && style > 0 && txt(d,'DurPlan') === '1') {
    if (style % 4 === 2) query.period = 'week';
    if (style % 4 === 3) query.period = 'month';
  }
  query.cumulative = (Number.isSafeInteger(style) && style >= 0 && bitsOf(style).includes(CUMULATIVE)) || mapped.some(s => yes(s.f.Inc));
  const base = mapped.some(s => yes(s.f.BaseType)), alap = mapped.some(s => yes(s.f.Alap));
  if (base) query.baseline = 'baseline';
  if (alap) query.alap = true;
  for (const [k, q] of [['WithPlan', 'withPlan'], ['WithFact', 'withFact']] as const) { const s = mapped.find(x => x.f[k] != null); if (s) query[q] = yes(s.f[k]); }
  if (spends.length === 1) query.spend = spends[0];
  query.raw = raw;

  const form: SpiderPaneDescription['form'] = spends.length ? 'flow' : alap && mapped.some(s => !yes(s.f.Alap)) ? 'banana' : query.split === 'component' && (mapped.some(s=>s.sub) || !query.cumulative) && query.source !== 'cost' ? 'stacked' : mapped.length > 1 && query.split === 'component' || base || /^line$/i.test(shape) ? 'line' : 'histogram';
  const options: SpiderPaneDescription['options'] = {};
  const h = Number(txt(d, 'Height'));
  if (Number.isFinite(h) && h > 0) options.height = h;
  const colors: Record<string, string> = {}; for (const s of mapped) { const c = hex(s.f.Color), n = (s.f.Name || s.code).trim(); if (c && n && !(n in colors)) colors[n] = c; }
  if (Object.keys(colors).length) options.colors = colors;
  options.followFilters = true;
  return { v: 1, id, title: txt(d, 'ObjName') || (mapped[0].f.Name || '').trim() || id, form, query, options };
}

/** layoutsRows: the Spider `layouts` table rows ({ Code, Name, Source }) */
export function importModes(layoutsRows: ReadonlyArray<SpiderLayoutRow | null | undefined> | null | undefined): ImportedSpiderModes {
  const modes: SpiderMode[] = [], report: SpiderModeReport[] = [], used = new Set<string>();
  for (const row of Array.isArray(layoutsRows) ? layoutsRows : []) {
    if (!row || typeof row !== 'object') continue;
    const name = String(row.Name ?? row.Code ?? '').trim(), code = modeCode(name, used);
    const source = typeof row.Source === 'string' ? row.Source : '';
    const gantt = source ? (findAll(parseXML(source), 'GantAct')[0] as XmlNode | undefined) ?? null : null;
    if (!gantt) { report.push({ code, becomes: 'Gantt layout', panes: 0, result: source ? 'skipped: no Gantt layout (GantAct) in the Mode Source' : 'skipped: the Mode has no Source' }); continue; }
    const unknownBits: SpiderUnknownBit[] = [], panes: SpiderPaneDescription[] = [];
    (kidsOf(kid(gantt, 'Diags'), 'Diag') as XmlNode[]).forEach((d, i) => { const p = paneOf(d, code + '-' + (i + 1), unknownBits); if (p) panes.push(p); });
    modes.push({ code, name, gantt: ganttOf(gantt, row.f_DoNotShowInTables), panes, unknownBits });
    report.push({ code, becomes: panes.length ? 'Gantt + panes' : 'Gantt layout', panes: panes.length, result: unknownBits.length ? 'imported, bits kept' : 'imported' });
  }
  return { modes, report };
}
