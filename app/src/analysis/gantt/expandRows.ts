// Expandable Resource Gantt and Material Gantt rows (Spider style): a resource (or a material) is a parent row, the activities that use it are its
// indented child rows with their own numbers and their own bar. Pure, display only: every number comes from the assignment data the screens already
// read (activity.req + the engine schedule for resources, the F59 consumption events for materials). Nothing here changes a date or a quantity.
import { consumptionEvents, normalizeMaterials, priceAt } from '../../workspace/logic/materials.js';

export interface BarSegment {
  x: number;
  w: number;
  color: string;
}

export interface SplitAtDataDateResult {
  actual: [number, number] | null;
  remaining: [number, number] | null;
}

export interface TreeNavRow {
  key: string;
  level: number;
  expandable?: boolean;
  open?: boolean;
  foldKey?: string;
  parentKey?: string;
  onReveal?: unknown;
  onSelect?: unknown;
}

export interface TreeKeyEvent {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

export type TreeNavAction =
  | { focus: number }
  | { toggle: number }
  | { open: number }
  | { select: number }
  | null;

export interface AssignmentNumbers {
  units: number;
  hours: number;
  dur: number;
  cost: number;
}

export interface SummedAssignmentNumbers {
  hours: number;
  dur: number;
  cost: number;
}

export interface SplitValue {
  r: number;
  a: number;
}

export interface MaterialGanttChildRow {
  aid: string | null;
  kind: 'act' | 'deliv';
  name: string;
  code: string;
  S: number | null;
  F: number | null;
  cons: SplitValue;
  sup: SplitValue;
  cost: SplitValue;
  tot: SplitValue;
}

export interface MaterialGanttParentRow {
  kind: 'mat';
  matId: string;
  name: string;
  code: string;
  unit: string;
  unitCost: number;
  cons: SplitValue;
  sup: SplitValue;
  cost: SplitValue;
  tot: SplitValue;
  nKids: number;
  S: number | null;
  F: number | null;
}

export interface MaterialGanttRootRow {
  kind: 'root';
  name: string;
  code: string;
  cost: SplitValue;
  nKids: number;
  S: number | null;
  F: number | null;
}

export interface MaterialGanttResult {
  root: MaterialGanttRootRow;
  mats: Array<{ row: MaterialGanttParentRow; kids: MaterialGanttChildRow[] }>;
  nActs: number;
}

export interface MaterialGanttCtx {
  dd?: number;
  startIso?: string;
  project: { code?: string; activities: Array<{ id: string; name?: string }> };
  byId: Map<string, { id: string; name?: string }>;
  cpm: { S: Record<string, number>; F: Record<string, number> };
}

/** Colours of the expanded rows (Spider's Material Gantt): grey actual, cyan remaining, green parent total, blue child text, light cyan child tint. */
export const MG = Object.freeze({
  actual: 'var(--mg-actual, #6B6B6B)', remaining: 'var(--mg-remaining, #00D6E6)', parent: 'var(--mg-parent, #7CEB8A)', root: 'var(--mg-root, #0A1CB4)',
  childText: 'var(--mg-child-text, #1736C4)', childBg: 'var(--mg-child-bg, #D8FBFF)', rootBg: 'var(--mg-root-bg, #FBEBC5)',
});

const EPS = 1e-9;
/** Split an activity span [S, F) at the data date: the part before it is actual (grey), the rest remaining (cyan). A null side means no such part. */
export function splitAtDataDate(S: number, F: number, dd: number): SplitAtDataDateResult {
  const cut = Math.max(S, Math.min(F, dd > 0 ? dd : S));
  return { actual: cut > S ? [S, cut] : null, remaining: F > cut || F === S ? [cut, F] : null };
}
/** Bar segments in px for a span: [{ x, w, color }]. kind 'child' = grey/cyan split, 'parent' = grey/green, 'root' = grey/blue. */
export function barSegments(S: number | null | undefined, F: number | null | undefined, dd: number, ppd: number, kind?: 'child' | 'parent' | 'root'): BarSegment[] {
  if (S == null || F == null) return [];
  const sp = splitAtDataDate(S, F, dd), rem = kind === 'parent' ? MG.parent : kind === 'root' ? MG.root : MG.remaining;
  const pairs: Array<[[number, number] | null, string]> = [[sp.actual, MG.actual], [sp.remaining, rem]];
  return pairs
    .filter((pair): pair is [[number, number], string] => pair[0] !== null)
    .map(([r, color]) => ({ x: +(r[0] * ppd).toFixed(1), w: +Math.max(2, (r[1] - r[0]) * ppd).toFixed(1), color }));
}

/**
 * Keyboard model of the expandable rows (an ARIA tree on the Resource / Material Gantt). rows = the rows in view (`expandable`, `open`, `key`, `foldKey`,
 * `parentKey`, `onReveal`, `onSelect`), i = the focused row. -> null | { focus: index } | { toggle: index } | { open: index } | { select: index }
 *   Up / Down / Home / End move   Right or + opens a closed row, else steps into its first child   Left or - closes an open row, else goes to the parent
 *   Enter shows the activity in the Activity Gantt (a parent row opens or closes)   Space selects the activity
 */
export function treeAction(rows: TreeNavRow[], i: number, e: TreeKeyEvent): TreeNavAction {
  const n = rows.length, r = rows[i]; if (!n || !r || e.altKey || e.ctrlKey || e.metaKey) return null;
  const clamp = (x: number): number => Math.max(0, Math.min(n - 1, x));
  const parent = (): number => rows.findIndex(x => x.key === r.parentKey || (x.foldKey && x.foldKey === r.parentKey));
  switch (e.key) {
    case 'ArrowDown': return { focus: clamp(i + 1) };
    case 'ArrowUp': return { focus: clamp(i - 1) };
    case 'Home': return { focus: 0 };
    case 'End': return { focus: n - 1 };
    case '+': case '=': return r.expandable && !r.open ? { toggle: i } : null;
    case '-': case '_': return r.expandable && r.open ? { toggle: i } : null;
    case 'ArrowRight': return r.expandable && !r.open ? { toggle: i } : r.expandable && rows[i + 1] && rows[i + 1].level > r.level ? { focus: i + 1 } : null;
    case 'ArrowLeft': { if (r.expandable && r.open) return { toggle: i }; const q = parent(); return q >= 0 ? { focus: q } : null; }
    case 'Enter': return r.onReveal ? { open: i } : r.expandable ? { toggle: i } : null;
    case ' ': return r.onSelect ? { select: i } : null;
    default: return null;
  }
}

// ---------------------------------------------------------------- Resource Gantt: resource > activities
/** The numbers of one assignment (resource r on activity a): units, hours, working duration and cost, as the resource row adds them up. */
export const assignmentNums = (a: { dur: number; req: Record<string, number> }, r: { id: string; rate?: number }): AssignmentNumbers =>
  ({ units: a.req[r.id], hours: a.req[r.id] * a.dur * 8, dur: a.dur, cost: a.req[r.id] * a.dur * (r.rate || 0) });
/** Sum of assignment numbers: the parent row's hours, duration and cost. */
export const sumNums = (list: Array<{ hours: number; dur: number; cost: number }>): SummedAssignmentNumbers =>
  list.reduce((t, x) => ({ hours: t.hours + x.hours, dur: t.dur + x.dur, cost: t.cost + x.cost }), { hours: 0, dur: 0, cost: 0 });

// ---------------------------------------------------------------- Material Gantt: materials > activities
const z = (): SplitValue => ({ r: 0, a: 0 });
const add = (t: SplitValue, x: SplitValue): SplitValue => { t.r += x.r; t.a += x.a; return t; };
const sumRows = <K extends string>(rows: Array<Record<K, SplitValue>>, k: K): SplitValue => rows.reduce((t, x) => add(t, x[k]), z());

interface RawMaterialDef {
  id: string;
  name: string;
  code: string;
  unit: string;
}

interface NormalizedMaterials {
  materials: RawMaterialDef[];
  spiderSplit?: Record<string, { fact: number; plan: number }>;
}

interface ConsumptionEvent {
  mat: string;
  act?: string | null;
  t: number;
  qty: number;
}

/**
 * One block per material: the parent row (consumption, unit price, cost, supply and total, each Remaining / Actual / Cumulative) and one child row per
 * activity that consumes it, in project order. Actual / Remaining, mode 'spider' (default, when the model holds Spider's own split `spiderSplit`):
 * the Fact (actual) and Plan (remaining) the Spider file keeps per activity and material, as the Spider Material Gantt shows them; mode 'date' (and any
 * pair without a Spider row): Actual = events before the data date, Remaining = from it on. Supply = negative quantities on activities plus the dated deliveries; deliveries are their own child row so the children
 * add up to the parent. Total = consumption - supply (net use). A child's unit price is left empty (it is the material's).
 * model = project.ext.F59 (raw ok), ctx = workspace/logic/ctx.js makeCtx. -> { root (name is set by the view), mats: [{ row, kids }], nActs }
 */
export function materialGantt(rawModel: unknown, ctx: MaterialGanttCtx, mode: 'spider' | 'date' = 'spider'): MaterialGanttResult {
  const model = normalizeMaterials(rawModel) as NormalizedMaterials;
  const dd = (ctx.dd ?? 0) | 0, p = ctx.project, order = new Map<string, number>(p.activities.map((a, i) => [a.id, i]));
  const ev = consumptionEvents(model, ctx) as ConsumptionEvent[], byMat = new Map<string, ConsumptionEvent[]>();
  for (const e of ev) { const l = byMat.get(e.mat) || []; l.push(e); byMat.set(e.mat, l); }
  const mats: Array<{ row: MaterialGanttParentRow; kids: MaterialGanttChildRow[] }> = [], actsUsing = new Set<string>();
  for (const mt of model.materials) {
    const mine = byMat.get(mt.id) || [];
    if (!mine.length && !(mode === 'spider' && model.spiderSplit && Object.keys(model.spiderSplit).some(k => k.endsWith('|' + mt.id)))) continue;
    const kidMap = new Map<string, MaterialGanttChildRow>();
    for (const e of mine) {
      const key = e.act || '';
      const k: MaterialGanttChildRow = kidMap.get(key) || { aid: e.act || null, kind: 'deliv', name: '', code: '', S: null, F: null, cons: z(), sup: z(), cost: z(), tot: z() };
      const side: 'a' | 'r' = e.t < dd ? 'a' : 'r';
      if (e.qty > 0) { k.cons[side] += e.qty; if (side === 'r') k.cost.r += e.qty * priceAt(model, mt, e.t, ctx.startIso); } else k.sup[side] -= e.qty;
      kidMap.set(key, k);
    }
    if (mode === 'spider' && model.spiderSplit) for (const key of Object.keys(model.spiderSplit)) { const [aid, mid] = key.split('|'); if (mid === mt.id && !kidMap.has(aid)) kidMap.set(aid, { aid, kind: 'act', name: '', code: '', S: null, F: null, cons: z(), sup: z(), cost: z(), tot: z() }); } // Spider lists a finished activity by its Fact even where the plan has no event
    const kids = [...kidMap.values()].sort((x, y) => Number(x.aid == null) - Number(y.aid == null) || (x.aid != null ? order.get(x.aid) ?? 1e9 : 1e9) - (y.aid != null ? order.get(y.aid) ?? 1e9 : 1e9));
    const sp = mode === 'spider' ? model.spiderSplit : undefined;
    for (const k of kids) {
      const s = sp && k.aid ? sp[k.aid + '|' + mt.id] : undefined;
      if (s && s.fact + s.plan > EPS) { k.cons = { a: s.fact, r: s.plan }; k.cost.r = s.plan * priceAt(model, mt, dd, ctx.startIso); } // the file's own numbers: remaining cost = Plan x the unit price
      const act = k.aid ? ctx.byId.get(k.aid) : null;
      k.kind = k.aid ? 'act' : 'deliv'; k.name = act ? act.name || '' : ''; k.code = k.aid || '';
      k.S = act ? ctx.cpm.S[act.id] ?? null : null; k.F = act ? ctx.cpm.F[act.id] ?? null : null;
      k.tot = { r: k.cons.r - k.sup.r, a: k.cons.a - k.sup.a };
      if (k.aid && k.cons.r + k.cons.a > EPS) actsUsing.add(k.aid);
    }
    const acts = kids.filter((k): k is MaterialGanttChildRow & { S: number; F: number } => k.S != null && k.F != null);
    const cons = sumRows(kids, 'cons'), sup = sumRows(kids, 'sup'), cost = sumRows(kids, 'cost');
    const row: MaterialGanttParentRow = { kind: 'mat', matId: mt.id, name: mt.name, code: mt.code, unit: mt.unit, unitCost: priceAt(model, mt, dd, ctx.startIso),
      cons, sup, cost, tot: { r: cons.r - sup.r, a: cons.a - sup.a }, nKids: kids.length,
      S: acts.length ? Math.min(...acts.map(k => k.S)) : null, F: acts.length ? Math.max(...acts.map(k => k.F)) : null };
    mats.push({ row, kids });
  }
  const spans = mats.filter((m): m is { row: MaterialGanttParentRow & { S: number; F: number }; kids: MaterialGanttChildRow[] } => m.row.S != null && m.row.F != null);
  const root: MaterialGanttRootRow = { kind: 'root', name: '', code: p.code || '', cost: sumRows(mats.map(m => m.row), 'cost'), nKids: mats.length,
    S: spans.length ? Math.min(...spans.map(m => m.row.S)) : null, F: spans.length ? Math.max(...spans.map(m => m.row.F)) : null };
  return { root, mats, nActs: actsUsing.size };
}
