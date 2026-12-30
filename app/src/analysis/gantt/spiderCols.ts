// The Spider columns of the Gantt activity table (F06 float review): float, drag and criticality from the Spider minute CPM.
//
//   SPIDER_COLS                      column definitions (key, i18n label key, width, default on)
//   spiderCell(col, row, o)          -> { text, num, color }  for one activity row of spiderAnalysis(project) (o.unit 'h' | 'd', o.drag Map code -> { h, d },
//                                       o.rc Map code -> levelled row of runSpiderLevel (rcTfH, delay), o.delayText the delay reason as text)
//   spiderSortValue(col, row, o)     -> number | string for a header-click sort
//   fmtFloatValue(v, unit)           -> '12.5 h' / '1.56 d' (signed, a true minus)
//   sortCodes(codes, valueOf, dir)   -> stable sort, nulls last
//
// Every column is a real Spider quantity (analysis/parity/spiderFloats.js: total float = Reserv, finish float = ReservFin, free float = f_FreeReserv,
// super reserve = ReservSuper, FLEX start / finish, DRAG = f_DRAG); this file only formats and orders them, it calculates nothing.
// The settings that choose them (visible columns, hours or days, the sort) live in analysis/gantt/settings.js and are saved with a layout.
import { userPref, spiderOpt } from '../../util/userPrefs.ts';
export const SPIDER_COL_KEYS = ['tf', 'tff', 'ff', 'sup', 'fxs', 'fxf', 'neg', 'drag', 'acal', 'crit', 'ctype', 'rcf', 'dly', 'why', 'msgs', 'mgr', 'elm', 'sig']; // 'why' (F53), 'msgs' / 'mgr' (E2), 'elm' (F187 BIM links) and 'sig' (F52) are drawn by the Gantt itself
// the table always has the TF column; these are the others the chooser can add (rcf / dly appear with a levelled plan only)
export const CHOOSABLE_COLS = ['tff', 'ff', 'sup', 'fxs', 'fxf', 'neg', 'drag', 'acal', 'crit', 'ctype', 'rcf', 'dly', 'sig'];
export const LEVEL_ONLY_COLS = ['rcf', 'dly'];
export const FLOAT_UNITS = ['h', 'd'];

// w = default width in px; num = the column is a number (right aligned)
export const SPIDER_COLS: Record<string, any> = {
  tf: { label: 'spider.col_tf', title: 'spider.col_tf_title', w: 66, num: true },
  tff: { label: 'spider.col_tff', title: 'spider.col_tff_title', w: 66, num: true },
  ff: { label: 'spider.col_ff', title: 'spider.col_ff_title', w: 66, num: true },
  sup: { label: 'spider.col_sup', title: 'spider.col_sup_title', w: 70, num: true },
  fxs: { label: 'spider.col_fxs', title: 'spider.col_fxs_title', w: 70, num: true },
  fxf: { label: 'spider.col_fxf', title: 'spider.col_fxf_title', w: 70, num: true },
  neg: { label: 'ws.f06.col_neg', title: 'ws.f06.col_neg_title', w: 92, num: true }, // F06: ReservNeg, the signed start and finish float side by side
  drag: { label: 'spider.col_drag', title: 'spider.col_drag_title', w: 66, num: true },
  acal: { label: 'spider.col_cal', title: 'spider.col_cal_title', w: 96, num: false },
  crit: { label: 'spider.col_crit', title: 'spider.col_crit_title', w: 44, num: false },
  ctype: { label: 'spider.col_ctype', title: 'spider.col_ctype_title', w: 44, num: false },
  rcf: { label: 'spider.col_rcf', title: 'spider.col_rcf_title', w: 70, num: true },
  dly: { label: 'spider.col_dly', title: 'spider.col_dly_title', w: 200, num: false },
  why: { label: 'ws.f53.col_why', title: 'ws.f53.col_why_title', w: 200, num: false }, // F53: the reason of delay (resource / link / constraint), drawn by the Gantt from workspace/logic/whyTrace.js; chosen with gantt.whyCol, not the chooser
  msgs: { label: 'ws.e2.col_msgs', title: 'ws.e2.col_msgs_title', w: 60, num: true }, // E2 (671-672): chat messages of the activity, drawn by the Gantt from workspace/logic/ganttExtraCols.js; chosen with gantt.msgCol
  mgr: { label: 'ws.e2.col_mgr', title: 'ws.e2.col_mgr_title', w: 120, num: false }, // E2 (616): managers of the activity's phase; gantt.mgrCol
  elm: { label: 'ws.bim.col_elm', title: 'ws.bim.col_elm_title', w: 62, num: true }, // F187 (BIM-042): model elements linked to the activity (bim/links.js countsOf); gantt.elmCol
  sig: { label: 'ws.f52.col_sig', title: 'ws.f52.col_sig_title', w: 64, num: false }, // F52: the signal marker (drawn by the Gantt, which knows the signal)
};

// W7: the table columns that go with the assignment rows under an activity (asgTree.js); drawn by the Gantt, chosen with gantt.asgCols, not the chooser
export const ASG_COL_DEFS: Record<string, any> = {
  vol: { label: 'ws.gt.h_vol', title: 'ws.gt.h_vol_t', w: 76, num: true },
  unit: { label: 'ws.gt.h_unit', title: 'ws.gt.h_unit_t', w: 44, num: false },
  prod: { label: 'ws.gt.h_prod', title: 'ws.gt.h_prod_t', w: 88, num: true },
  exp: { label: 'ws.gt.h_exp', title: 'ws.gt.h_exp_t', w: 96, num: true },
};

const minus = (n: any = undefined) => (n < 0 ? '−' : '');
export function fmtFloatValue(v: any = undefined, unit: any = 'h'): any {
  if (v == null || !Number.isFinite(v)) return '—';
  const q = 10 ** Math.max(0, Math.min(4, userPref('decimals', 2))); // F40: decimal digits of a float cell (default 2)
  const r = Math.round(v * q) / q;
  const num = String(Math.abs(r)), [ip, fp] = num.split('.');
  return minus(r) + (spiderOpt('digitSpaces', false) ? ip.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (fp ? '.' + fp : '') : num) + (unit === 'd' ? 'd' : 'h'); // Workspace options: digit groups with spaces
}

const pick = (row: any = undefined, base: any = undefined, unit: any = undefined) => (unit === 'd' ? row[base + 'D'] : row[base + 'H']);

/** the value behind a column (hours or days), null when the activity has none (a milestone has no drag, a hammock no flex ...) */
export function spiderSortValue(col: any = undefined, row: any = undefined, o: any = {}) {
  if (!row) return null;
  const unit = o.unit === 'd' ? 'd' : 'h';
  switch (col) {
    case 'tf': return row.tf == null ? null : unit === 'd' ? row.tfD : row.tfH;
    case 'tff': return row.finFloat == null ? null : unit === 'd' ? row.finFloatD : row.finFloatH;
    case 'ff': return pick(row, 'free', unit) ?? null;
    case 'sup': return row.hammock || row.milestone ? null : pick(row, 'super', unit) ?? null;
    case 'fxs': return row.hammock || row.milestone ? null : pick(row, 'flexStart', unit) ?? null;
    case 'fxf': return row.hammock || row.milestone ? null : pick(row, 'flexFin', unit) ?? null;
    case 'neg': { const a = row.hammock ? null : unit === 'd' ? row.tfD : row.tfH, b = unit === 'd' ? row.finFloatD : row.finFloatH; const v = [a, b].filter((x: any = undefined) => x != null); return v.length ? Math.min(...v) : null; }
    case 'drag': { const x = o.drag && o.drag.get ? o.drag.get(row.code) : null; if (x == null) return null; return unit === 'd' ? x.d : x.h; }
    case 'acal': return row.calName || null;
    case 'crit': return row.critical ? 1 : 0;
    case 'ctype': return row.critType || '';
    case 'rcf': { const x = o.rc && o.rc.get ? o.rc.get(row.code) : null; return x && x.rcTfH != null ? (unit === 'd' ? x.rcTfH / (row.dayH || 8) : x.rcTfH) : null; }
    case 'dly': { const x = o.rc && o.rc.get ? o.rc.get(row.code) : null; return x && x.delay && x.delay.kind === 'resource' ? 1 : 0; }
    default: return null;
  }
}

/** one table cell: text, a number for ordering, and a colour (negative float and the critical flag are red) */
export function spiderCell(col: any = undefined, row: any = undefined, o: any = {}) {
  const unit = o.unit === 'd' ? 'd' : 'h';
  const v = spiderSortValue(col, row, o);
  const RED = '#C2410C', MUTED = '#6B6B6B', INK = '#404040';
  if (col === 'acal') return { text: v || '—', num: null, color: INK };
  if (col === 'dly') return { text: o.delayText || '—', num: v, color: v ? '#B4451F' : MUTED };
  if (col === 'neg') {
    const a = row && !row.hammock ? (unit === 'd' ? row.tfD : row.tfH) : null, b = row ? (unit === 'd' ? row.finFloatD : row.finFloatH) : null;
    if (a == null && b == null) return { text: '—', num: null, color: MUTED };
    return { text: fmtFloatValue(a, unit) + ' / ' + fmtFloatValue(b, unit), num: v, color: v < 0 ? RED : INK };
  }
  if (col === 'crit') return { text: row && row.critical ? '●' : '–', num: v, color: row && row.critical ? RED : MUTED };
  if (col === 'ctype') return { text: row && row.critType ? row.critType : '–', num: null, color: row && row.critType ? RED : MUTED };
  if (v == null) return { text: o.pending && col === 'drag' ? '…' : '—', num: null, color: MUTED };
  const color = v < 0 ? RED : col === 'drag' ? (v > 0 ? RED : MUTED) : (col === 'tf' || col === 'tff') && Math.abs(v) < 0.005 ? RED : INK;
  return { text: fmtFloatValue(v, unit), num: v, color };
}

/** stable ordering of activity codes by a value function; null values last; dir 'asc' | 'desc' */
export function sortCodes(codes: any = undefined, valueOf: any = undefined, dir: any = 'asc'): any {
  const sign = dir === 'desc' ? -1 : 1;
  return codes.map((c: any = undefined, i: any = undefined) => ({ c, i, v: valueOf(c) })).sort((a: any, b: any) => {
    const an = a.v == null || a.v === '', bn = b.v == null || b.v === '';
    if (an !== bn) return an ? 1 : -1;
    if (an) return a.i - b.i;
    const d = typeof a.v === 'string' || typeof b.v === 'string' ? String(a.v).localeCompare(String(b.v), undefined, { numeric: true }) : a.v - b.v;
    return d ? d * sign : a.i - b.i;
  }).map((x: any = undefined) => x.c);
}
