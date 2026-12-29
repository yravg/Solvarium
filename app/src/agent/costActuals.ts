// WF-T08 (CONTROL-06): an accounting cost report becomes the schedule's actual cost (ACWP). A sheet is a cost report when its header row has
// an actual-cost column ("Actual to date", "Actual cost", "ACWP", "Cost to date", "Spent", "Incurred") and a code or name column ("Cost code",
// "Account", "WBS", "Activity ID", "Description"). Each row maps to an activity or a WBS node of the open schedule, by code first, then by name;
// a WBS row is spread over its activities. Accept writes a.actCost (the actual the Earned value maths reads, workspace/logic/eva.js actualOf)
// through the chat's normal Accept path, one undo step. Pure: no React, no DOM, no storage, no engine, no clock.
//
// Contract
//   amountOf(cell) -> number | null      "12,500.00", "(1,200)" (negative), "1.234,50", "£ 900", 900; null when the cell holds no number
//   costSheet(rows) -> null | { head, actual, budget, committed, keys: [col], names: [col], headers: [text] }   the first 30 rows are searched
//   mapCostReport(project, rows) -> { ok: false, reason } | { ok: true, sheet: costSheet(rows), rows: [Row], perAct: Map(id -> amount),
//       total, mappedTotal, unmatchedTotal, committedTotal, archived: [id] }
//     Row: { line (1-based sheet row), code, label, amount, status, target?, why?, spread? }
//       status 'mapped'    target { kind: 'activity', id, by } | { kind: 'wbs', path, label, by, ids } (by: 'activity id' | 'activity name' | 'WBS code' | 'WBS name')
//              'subtotal'  a WBS row with other mapped rows inside it: read as their subtotal, not added (why says so)
//              'unmatched' no activity or WBS by code or name, or a code shared by several WBS nodes (why says which)
//              'kept'      every activity it maps to has Performance Input facts (ext.F34 archive), which Earned value reads instead of a.actCost
//     A WBS amount is shared over the node's activities in proportion to their earned value (BAC x % complete), else to their budget (BAC),
//     else equally over the activities with a duration (spread names the basis); cents are rounded, the last activity takes the remainder.
//     Activities with Performance Input facts are left out of a spread (archived lists them). Total rows ("Total", "Subtotal") are skipped.
//   costChanges(project, perAct) -> [{ id, name, before, after }]   before = a.actCost or 0; activities whose amount is unchanged are left out
//   applyCostFix(project, fix) -> project   fix: { kind: 'cost', acts: [[id, amount]], source: { file, sheet, rows, total } }; sets a.actCost
//     on those activities and project.ext.costReport = source (what the CPI answer cites). Other activities keep their actual cost.
//   WF-T14 (agent/costControl.js reuses the same reading for a control budget, a PO register, a payment schedule):
//   valueSheet(rows, values, { names, cols }) -> null | { head, actual (= value), value, keys, names, headers, [col]: index | null }
//     the first header row with a column in `values` and a code or name column (names: extra name headers); cols: { key: Set } more columns to find
//   mapCostReport(project, rows, o): o.sheet a header found by the caller (its `actual` column is read), o.archive false: Performance Input facts
//     do not hold a row back, o.subtotals false: every row stands on its own (a PO register), o.weigh 'plan': a WBS amount is shared by
//     budget (BAC), else by duration (working days), else equally (cost loading: no earned value involved)
//   applyCostFix fix.field 'cost' writes a.cost (the budget, activityBac) instead of a.actCost, and ext.costLoad = source; fix.durs [[id, dur]]
//     sets durations the chat's edit resolver gave (agent.js resolveEditIntent, field 'duration'); fix.change: the change is appended to
//     ext.variations instead (a priced variation, CONTROL-05)
// Refusals never throw: mapCostReport answers { ok: false, reason: 'no-header' | 'no-plan' | 'no-rows' }.
import { activityBac } from '../analysis/gantt/progress.ts';
import { effectivePct, normalizeStatus, type ProgressActivityRecord } from '../analysis/progress/progressModel.ts';
import { pctNow, archiveTotals } from '../workspace/logic/perfInput.js';

export function costProgress(a: Partial<ProgressActivityRecord>): number {
  return normalizeStatus(a) === 'Complete' ? 100 : a.p6?.phys != null ? pctNow(a) : effectivePct(a);
}

export interface CostSheetHeader {
  head: number;
  actual: number;
  value?: number;
  budget?: number | null;
  committed?: number | null;
  keys: number[];
  names: number[];
  headers: string[];
  [k: string]: any;
}

export type CostRowTarget =
  | { kind: 'activity'; id: string; by: string }
  | { kind: 'wbs'; path: string; label: string; by: string; ids: string[] };

export interface MappedCostRow {
  line: number;
  code: string;
  label: string;
  amount: number;
  status?: 'mapped' | 'subtotal' | 'unmatched' | 'kept';
  target?: CostRowTarget;
  why?: string;
  spread?: { basis: string; acts: Array<[string, number]> };
}

export type MapCostReportResult =
  | { ok: false; reason: 'no-header' | 'no-plan' | 'no-rows'; sheet?: CostSheetHeader }
  | {
      ok: true;
      sheet: CostSheetHeader;
      rows: MappedCostRow[];
      perAct: Map<string, number>;
      total: number;
      mappedTotal: number;
      unmatchedTotal: number;
      committedTotal: number;
      archived: string[];
    };

export interface CostChangeItem {
  id: string;
  name: string;
  before: number;
  after: number;
}

export interface CostFixPayload {
  kind?: string;
  field?: 'cost' | 'actCost' | string;
  acts?: ReadonlyArray<[string, number]>;
  durs?: ReadonlyArray<[string, number]>;
  source?: Record<string, unknown>;
  change?: Record<string, unknown>;
}

const CURRENCY = /\s(?:usd|eur|gbp|idr|sgd|aud|myr|thb|jpy|cny|inr|aed|sar|qar|nok|cad|chf|nzd|rp)$/;
const head = (h: unknown): string => String(h == null ? '' : h).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim().replace(CURRENCY, '');
const ACT = new Set(['actual', 'actuals', 'actual cost', 'actual costs', 'actual to date', 'actuals to date', 'actual cost to date', 'actual costs to date', 'acwp', 'ac',
  'ac to date', 'cost to date', 'costs to date', 'spent', 'spent to date', 'incurred', 'incurred to date', 'incurred cost', 'actual itd', 'itd actual', 'itd actuals',
  'cumulative actual', 'cumulative actual cost', 'actual cumulative', 'actual amount', 'actual value']);
const BUDGET = new Set(['budget', 'budget cost', 'original budget', 'current budget', 'approved budget', 'revised budget', 'bac', 'budget at completion', 'planned cost', 'control budget']);
const COMMITTED = new Set(['committed', 'commitment', 'commitments', 'committed cost', 'committed to date', 'open commitments', 'po committed']);
const KEY = new Set(['cost code', 'cost account', 'account', 'account code', 'account no', 'gl account', 'wbs', 'wbs code', 'wbs id', 'wbs element', 'activity id', 'activity',
  'activity code', 'task id', 'task code', 'code', 'control account', 'ca', 'cost centre', 'cost center', 'job code', 'id']);
const NAME = new Set(['description', 'name', 'activity name', 'wbs name', 'title', 'cost code description', 'account description', 'account name', 'task name']);
const OTHER_COST = /\b(?:cost|acwp|spent|incurred)\b/;
const TOTAL = /^(?:grand\s+)?(?:sub-?\s?)?totals?\b|\btotals?$/i;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const cellOf = (r: ReadonlyArray<unknown> | null | undefined, j: number | null | undefined): string => (j == null || !r ? '' : String(r[j] == null ? '' : r[j]).trim());
const key = (s: unknown): string => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function amountOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v == null ? '' : v).trim();
  if (!/\d/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^-|-$/.test(s.replace(/[^\d.,()-]/g, ''));
  s = s.replace(/[^\d.,]/g, '');
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,50
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.'); // 1234,50
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) && s !== '' ? (neg ? -n : n) : null;
}

export function costSheet(rows: ReadonlyArray<ReadonlyArray<unknown>> | null | undefined): CostSheetHeader | null {
  const grid = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < Math.min(grid.length, 30); i++) {
    const h = Array.from(grid[i] || [], head), find = (set: Set<string>) => h.findIndex((c) => set.has(c)), at = (set: Set<string>) => h.map((c, j) => (set.has(c) ? j : -1)).filter((j) => j >= 0);
    const actual = find(ACT), keys = at(KEY), names = at(NAME), budget = find(BUDGET), committed = find(COMMITTED);
    if (actual < 0 || (!keys.length && !names.length)) continue;
    if (budget < 0 && committed < 0 && !OTHER_COST.test(h[actual])) continue; // a bare "Actual" column needs a budget or committed column beside it
    return { head: i, actual, budget: budget < 0 ? null : budget, committed: committed < 0 ? null : committed, keys, names, headers: Array.from(grid[i] || [], (c) => String(c == null ? '' : c).trim()) };
  }
  return null;
}

export function valueSheet(
  rows: ReadonlyArray<ReadonlyArray<unknown>> | null | undefined,
  values: Set<string>,
  { names: more = null, cols = {} }: { names?: Set<string> | null; cols?: Record<string, Set<string>> } = {},
): CostSheetHeader | null {
  const grid = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < Math.min(grid.length, 30); i++) {
    const h = Array.from(grid[i] || [], head), value = h.findIndex((c) => values.has(c));
    const keys = h.map((c, j) => (KEY.has(c) ? j : -1)).filter((j) => j >= 0), names = h.map((c, j) => (NAME.has(c) || (more && more.has(c)) ? j : -1)).filter((j) => j >= 0 && j !== value);
    if (value < 0 || (!keys.length && !names.length)) continue;
    const extra = Object.fromEntries(Object.entries(cols).map(([k, set]) => { const j = h.findIndex((c) => set.has(c)); return [k, j < 0 ? null : j]; }));
    return { head: i, actual: value, value, keys, names, headers: Array.from(grid[i] || [], (c) => String(c == null ? '' : c).trim()), ...extra };
  }
  return null;
}

const isWork = (a: Record<string, any>): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';
/** the WBS nodes of the open schedule: every prefix of every activity's path, with its code (last segment) and its name (project.wbsNames) */
function wbsNodes(p: Record<string, any>): Array<{ path: string; code: string; name: string; ids: string[] }> {
  const nodes = new Map<string, { path: string; code: string; name: string; ids: string[] }>();
  for (const a of p.activities) {
    if (!isWork(a)) continue;
    const segs = String(a.wbs || '').split(' / ').map((s) => s.trim()).filter(Boolean);
    for (let k = 1; k <= segs.length; k++) {
      const path = segs.slice(0, k).join(' / ');
      const n = nodes.get(path) || nodes.set(path, { path, code: segs[k - 1], name: (p.wbsNames && p.wbsNames[path]) || '', ids: [] }).get(path)!;
      n.ids.push(a.id);
    }
  }
  return [...nodes.values()];
}
const index = <T>(list: ReadonlyArray<T>, keyOf: (x: T) => string[]): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of list) for (const k of keyOf(x)) if (k) { const l = m.get(k) || m.set(k, []).get(k)!; if (!l.includes(x)) l.push(x); }
  return m;
};
const inside = (path: string, other: string): boolean => other === path || other.startsWith(path + ' / ');

export function mapCostReport(
  project: Record<string, any> | null | undefined,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
  o: { sheet?: CostSheetHeader | null; archive?: boolean; subtotals?: boolean; weigh?: string } = {},
): MapCostReportResult {
  if (!project || !Array.isArray(project.activities) || !project.activities.length) return { ok: false, reason: 'no-plan' };
  const sheet = o.sheet || costSheet(rows);
  if (!sheet) return { ok: false, reason: 'no-header' };
  const acts: Array<Record<string, any>> = project.activities.filter(isWork), byId = index(acts, (a) => [key(a.id)]), byName = index(acts, (a) => [key(a.name)]);
  const nodes = wbsNodes(project), wbsByCode = index(nodes, (n) => [key(n.path), key(n.code)]), wbsByName = index(nodes, (n) => [key(n.name), key(n.code), key(n.path)]);
  const rates: Record<string, number> = Object.fromEntries((project.resources || []).map((r: any) => [r.id, Number(r.rate) || 0]));
  const archive = o.archive === false ? new Map<string, unknown>() : archiveTotals((project.ext && project.ext.F34 && project.ext.F34.archive) || []);
  const out: MappedCostRow[] = [];
  let total = 0, committedTotal = 0;
  grid: for (let i = sheet.head + 1; i < rows.length; i++) {
    const r = rows[i], codes = sheet.keys.map((j) => cellOf(r, j)).filter(Boolean), labels = sheet.names.map((j) => cellOf(r, j)).filter(Boolean);
    const amount = amountOf(r && r[sheet.actual]);
    if (!codes.length && !labels.length) continue;
    if ([...codes, ...labels].some((c) => TOTAL.test(c))) continue;
    if (amount == null) continue; // a heading or a note line inside the table
    const row: MappedCostRow = { line: i + 1, code: codes[0] || '', label: labels[0] || '', amount };
    total += amount;
    if (sheet.committed != null) committedTotal += amountOf(r[sheet.committed]) || 0;
    out.push(row);
    const wbs = (n: { path: string; code: string; name: string; ids: string[] }, by: string): CostRowTarget => ({ kind: 'wbs', path: n.path, label: n.name || n.code, by, ids: n.ids });
    let shared = '';
    for (const c of codes) { // by code: an activity id, then a WBS code or path
      const a = byId.get(key(c)); if (a) { row.target = { kind: 'activity', id: a[0].id, by: 'activity id' }; continue grid; }
      const w = wbsByCode.get(key(c)); if (w && w.length === 1) { row.target = wbs(w[0], 'WBS code'); continue grid; }
      if (w && !shared) shared = `code ${c} is used by ${w.length} WBS nodes (${w.slice(0, 3).map((n) => n.path).join(', ')})`;
    }
    for (const c of [...labels, ...codes]) { // then by name: an activity name, then a WBS name
      const a = byName.get(key(c)); if (a && a.length === 1) { row.target = { kind: 'activity', id: a[0].id, by: 'activity name' }; continue grid; }
      if (a && !shared) shared = `${a.length} activities are named "${c}"`;
      const w = wbsByName.get(key(c)); if (w && w.length === 1) { row.target = wbs(w[0], 'WBS name'); continue grid; }
    }
    row.why = shared || 'no activity or WBS of the open schedule has this code or name';
  }
  if (!out.length) return { ok: false, reason: 'no-rows', sheet };
  // a WBS row with other mapped rows inside it is their subtotal: adding both would count the cost twice
  const mapped = out.filter((x) => x.target), pathOf = new Map<string, string>(acts.map((a) => [a.id, String(a.wbs || '').split(' / ').map((s) => s.trim()).filter(Boolean).join(' / ')]));
  if (o.subtotals !== false) for (const x of mapped) if (x.target && x.target.kind === 'wbs') {
    const xPath = x.target.path;
    const under = mapped.filter((y) => y !== x && y.target && (y.target.kind === 'activity' ? inside(xPath, pathOf.get(y.target.id) || '') : y.target.path !== xPath && inside(xPath, y.target.path)));
    if (under.length) { x.status = 'subtotal'; x.why = `read as the subtotal of the ${under.length} row${under.length === 1 ? '' : 's'} inside it, not added`; }
  }
  const perAct = new Map<string, number>(), add = (id: string, v: number) => perAct.set(id, r2((perAct.get(id) || 0) + v)), archived = new Set<string>();
  for (const x of out) {
    if (x.status) continue;
    if (!x.target) { x.status = 'unmatched'; continue; }
    if (x.target.kind === 'activity') {
      if (archive.get(x.target.id)) { x.status = 'kept'; archived.add(x.target.id); x.why = `${x.target.id} has Performance Input facts, which Earned value reads instead`; continue; }
      x.status = 'mapped'; add(x.target.id, x.amount); continue;
    }
    const pool = x.target.ids.map((id) => acts.find((a) => a.id === id)!).filter((a) => { if (archive.get(a.id)) { archived.add(a.id); return false; } return true; });
    if (!pool.length) { x.status = 'kept'; x.why = 'every activity of this WBS has Performance Input facts, which Earned value reads instead'; continue; }
    const bac = (a: Record<string, any>) => activityBac(a as any, rates), ev = pool.map((a) => bac(a) * costProgress(a) / 100), b = pool.map(bac), sum = (l: number[]) => l.reduce((t, v) => t + v, 0);
    let w = ev, basis = 'earned value (BAC × % complete)';
    if (o.weigh === 'plan' || !(sum(w) > 0)) { w = b; basis = 'budget (BAC)'; }
    if (o.weigh === 'plan' && !(sum(w) > 0)) { w = pool.map((a) => Math.max(0, Number(a.dur) || 0)); basis = 'duration (working days)'; }
    if (!(sum(w) > 0)) { w = pool.map((a) => (a.dur > 0 ? 1 : 0)); basis = 'equal shares'; }
    if (!(sum(w) > 0)) w = pool.map(() => 1);
    const W = sum(w), take: Array<{ id: string; w: number; amount?: number }> = pool.map((a, k) => ({ id: a.id, w: w[k] })).filter((t) => t.w > 0);
    let left = x.amount;
    take.forEach((t, k) => { const v = k === take.length - 1 ? r2(left) : r2(x.amount * t.w / W); left -= v; add(t.id, v); t.amount = v; });
    x.status = 'mapped'; x.spread = { basis, acts: take.map((t) => [t.id, t.amount!]) };
  }
  const sumOf = (st: MappedCostRow['status']) => r2(out.filter((x) => x.status === st).reduce((t, x) => t + x.amount, 0));
  return { ok: true, sheet, rows: out, perAct, total: r2(total), mappedTotal: sumOf('mapped'), unmatchedTotal: sumOf('unmatched'), committedTotal: r2(committedTotal), archived: [...archived] };
}

export function costChanges(project: Record<string, any>, perAct: Map<string, number>): CostChangeItem[] {
  const out: CostChangeItem[] = [];
  for (const a of project.activities) {
    if (!perAct.has(a.id)) continue;
    const before = Number(a.actCost) > 0 ? Number(a.actCost) : 0, after = perAct.get(a.id)!;
    if (r2(before) !== r2(after)) out.push({ id: a.id, name: a.name || '', before, after });
  }
  return out;
}

export function applyCostFix(project: Record<string, any>, fix: CostFixPayload | Record<string, any> | null | undefined): Record<string, any> {
  const set = new Map<string, number>(((fix && fix.acts) || []) as Array<[string, number]>), durs = new Map<string, number>(((fix && fix.durs) || []) as Array<[string, number]>);
  if (!set.size && !durs.size) return project;
  const field = fix && fix.field === 'cost' ? 'cost' : 'actCost', ext: Record<string, any> = { ...(project.ext || {}) };
  if (fix && fix.change) ext.variations = [...(ext.variations || []), { ...fix.change }];
  else ext[field === 'cost' ? 'costLoad' : 'costReport'] = { ...((fix && fix.source) || {}) };
  return {
    ...project,
    activities: project.activities.map((a: any) => (set.has(a.id) || durs.has(a.id) ? { ...a, ...(set.has(a.id) ? { [field]: set.get(a.id) } : {}), ...(durs.has(a.id) ? { dur: durs.get(a.id) } : {}) } : a)),
    ext,
  };
}
