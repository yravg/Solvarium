// Material Gantt rows (Spider style) for the Gantt tab: All Materials > material > the activities that use it. View model only: the numbers are
// expandRows.js materialGantt (F59 consumption events on the schedule drawn), this file adds the columns, the number format, the bars in px and
// the fold / select / reveal handlers. `app` supplies the date format and the state; everything else comes in through `c`.
import { materialGantt, barSegments } from './expandRows.ts';
import type { BarSegment, MaterialGanttCtx, MaterialGanttResult, SplitValue } from './expandRows.ts';
import { getLocale, tr } from '../../i18n/index.js';

export type MatSplitMode = 'spider' | 'date';

export interface MatColumnDef {
  k: string;
  label: string;
}

export interface MaterialGanttRowVM {
  key: string;
  kind: 'root' | 'mat' | 'act' | 'deliv';
  level: 1 | 2 | 3;
  lvl: string;
  name: string;
  code: string;
  cells: Record<string, string>;
  raw: unknown;
  segs: BarSegment[];
  h: number;
  aid?: string | null;
  parentKey?: string;
  selected?: boolean;
  tip?: string;
  split?: { mode: MatSplitMode; onToggle: () => void } | null;
  expandable?: boolean;
  open?: boolean;
  foldKey?: string;
  onToggle?: () => void;
  onSelect?: (() => void) | null;
  onReveal?: (() => void) | null;
}

export interface MaterialGanttRowsApp {
  setState: (patch: Record<string, unknown> | ((prev: { matSplitRev?: number }) => Record<string, unknown>)) => void;
  gtSet: (key: string, value: unknown) => void;
  fmtDate: (day: number) => string;
  gtRevealActivity: (aid: string | null) => void;
}

export interface MaterialGanttRowsContext {
  p: {
    dataDate?: number;
    activities: unknown[];
    ext?: { F59?: { spiderSplit?: Record<string, unknown>; [key: string]: unknown } };
  };
  gs: { resFold?: Record<string, boolean> };
  st: { selection?: string | null };
  ppd: number;
  ctx: MaterialGanttCtx;
}

export interface MaterialGanttRowsResult {
  rows: MaterialGanttRowVM[];
  nActs: number;
  nAll: number;
  data: MaterialGanttResult;
}

/** Columns after Level / Name / Code, in the order of Spider's Material Gantt (a function: the labels follow the locale). */
export const matCols = (): MatColumnDef[] => [
  ['consR', 'cons', 'rem'], ['unitCost', 'cost', 'unit'], ['costR', 'cost', 'rem'], ['consA', 'cons', 'act'], ['consC', 'cons', 'cum'],
  ['supR', 'sup', 'rem'], ['supA', 'sup', 'act'], ['supC', 'sup', 'cum'], ['totR', 'tot', 'rem'], ['totA', 'tot', 'act'], ['totC', 'tot', 'cum'],
].map(([k, g, s]) => ({ k, label: tr('ws.gt.mc_' + g) + ' [' + tr('ws.gt.mc_' + s) + ']' }));
export const MAT_COL_W = { lvl: 30, name: 170, code: 56, num: 74 };

const fmt = (v: number | null | undefined): string => (v == null || Math.abs(v) < 1e-9 ? '' : v.toLocaleString(getLocale() || undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const cumul = (x: SplitValue): number => x.r + x.a;
const cellsOf = (r: { kind: string; unitCost?: number; cons: SplitValue; cost: SplitValue; sup: SplitValue; tot: SplitValue }): Record<string, string> => ({
  consR: fmt(r.cons.r), unitCost: r.kind === 'mat' ? fmt(r.unitCost) : '', costR: fmt(r.cost.r), consA: fmt(r.cons.a), consC: fmt(cumul(r.cons)),
  supR: fmt(r.sup.r), supA: fmt(r.sup.a), supC: fmt(cumul(r.sup)), totR: fmt(r.tot.r), totA: fmt(r.tot.a), totC: fmt(cumul(r.tot)),
});

// Actual / Remaining split: 'spider' = the file's own Fact / Plan per activity (Spider's rule), 'date' = events before the data date. A visible switch
// (ResXTools, material view, only when the project carries Spider's split) stored like the neighbouring options.
const SPLIT_KEY = 'airl.gantt.matsplit.v1';
export const matSplitMode = (): MatSplitMode => { try { return localStorage.getItem(SPLIT_KEY) === 'date' ? 'date' : 'spider'; } catch { return 'spider'; } };
export const setMatSplitMode = (m: MatSplitMode | string): boolean => { try { localStorage.setItem(SPLIT_KEY, m === 'date' ? 'date' : 'spider'); return true; } catch { return false; } }; // false in a private window: the choice holds until reload

export function materialGanttRows(app: MaterialGanttRowsApp, c: MaterialGanttRowsContext): MaterialGanttRowsResult {
  const { p, gs, st, ppd, ctx } = c, ddate = (p.dataDate ?? 0) | 0, fold = gs.resFold || {};
  const g = materialGantt(p.ext && p.ext.F59, ctx, matSplitMode()), rows: MaterialGanttRowVM[] = [];
  const toggled = (k: string): Record<string, boolean> => { const o = { ...fold }; if (o[k]) delete o[k]; else o[k] = true; return o; };
  const root = { ...g.root, name: tr('ws.gt.mc_all') };
  const split = p.ext && p.ext.F59 && p.ext.F59.spiderSplit ? { mode: matSplitMode(), onToggle: () => { setMatSplitMode(matSplitMode() === 'spider' ? 'date' : 'spider'); app.setState(s => ({ matSplitRev: ((s.matSplitRev ?? 0) | 0) + 1 })); } } : null;
  const rootKey = 'm:*';
  rows.push({ key: 'mat_root', kind: 'root', level: 1, lvl: '1', name: root.name, code: root.code, cells: { costR: fmt(root.cost.r) },
    raw: { costR: root.cost.r }, segs: barSegments(root.S, root.F, ddate, ppd, 'root'), h: 24, split, expandable: g.mats.length > 0, open: !fold[rootKey], foldKey: rootKey, onToggle: () => app.gtSet('resFold', toggled(rootKey)) });
  if (fold[rootKey]) return { rows, nActs: g.nActs, nAll: p.activities.length, data: g };
  for (const m of g.mats) {
    const fk = 'm:' + m.row.matId, open = !fold[fk];
    rows.push({ key: 'mat_' + m.row.matId, kind: 'mat', level: 2, lvl: '', name: m.row.name, code: m.row.code, cells: cellsOf(m.row), raw: m.row, segs: barSegments(m.row.S, m.row.F, ddate, ppd, 'parent'), h: 24,
      expandable: m.kids.length > 0, open, foldKey: fk, onToggle: () => app.gtSet('resFold', toggled(fk)), parentKey: 'mat_root', tip: m.row.name + ' · ' + m.row.unit });
    if (!open) continue;
    for (const k of m.kids) {
      const isAct = k.kind === 'act';
      rows.push({ key: 'matk_' + m.row.matId + '_' + (k.aid || 'deliveries'), kind: k.kind, level: 3, lvl: '', name: isAct ? k.name : tr('ws.gt.mc_deliveries'), code: k.code, cells: cellsOf({ ...k, kind: 'act' }), raw: k,
        segs: isAct ? barSegments(k.S, k.F, ddate, ppd, 'child') : [], h: 22, aid: k.aid, parentKey: 'mat_' + m.row.matId, selected: !!k.aid && st.selection === k.aid,
        tip: isAct ? k.aid + ' — ' + k.name + (k.S != null && k.F != null ? ' · ' + app.fmtDate(k.S) + ' → ' + app.fmtDate(Math.max(k.S, k.F - 1)) : '') : tr('ws.gt.mc_deliveries'),
        onSelect: isAct ? () => app.setState({ selection: st.selection === k.aid ? null : k.aid }) : null, onReveal: isAct ? () => app.gtRevealActivity(k.aid) : null });
    }
  }
  return { rows, nActs: g.nActs, nAll: p.activities.length, data: g };
}
