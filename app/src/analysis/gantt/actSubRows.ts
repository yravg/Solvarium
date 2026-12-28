// Sub-rows of the Activity Gantt, moved out of state/ganttView.js unchanged (800-line cap); pure, display only.
// materialActRows: F59 / F68 material rows under the activity bar (Ctrl+M) and the Material Gantt mode; `mm` is workspace/logic/materials.js ganttMaterials on the schedule drawn.
import { getLocale, tr } from '../../i18n/index.js';

export interface GanttSubRow {
  key: string;
  isAsg?: boolean;
  isMat?: boolean;
  isAct?: boolean;
  isGroup?: boolean;
  aid: string | null;
  parentId?: string | null;
  h: number;
  lvl?: number;
  id?: string;
  name?: string;
  units?: number;
  color?: string;
  label?: string;
  tip?: string;
  dur?: string;
  sd?: string;
  geo?: { bar: { x: number; w: number; color: string }; barTop: number; barH: number };
  barStyle?: string;
  lblStyle?: string;
  lbl?: string;
  [key: string]: unknown;
}

export interface GanttMaterialSummaryItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  consumption: number;
  supply: number;
  min: number;
  negative: boolean;
  negFrom?: number;
}

export interface GanttMaterialActItem {
  mat: string;
  code: string;
  name: string;
  unit: string;
  qty: number;
  S: number;
  F: number;
}

export interface GanttMaterialsModel {
  summary: GanttMaterialSummaryItem[];
  byAct: Map<string, GanttMaterialActItem[]>;
}

export interface MaterialActRowsInput {
  rows: GanttSubRow[];
  mm: GanttMaterialsModel;
  matMode: boolean;
  dd: { S: Record<string, number>; F: Record<string, number> };
  ppd: number;
  asgH: number;
  fmtDate: (day: number | undefined) => string;
}

export interface MaterialActRowsResult {
  rows: GanttSubRow[];
  matNote: { pill: string; help: string } | null;
  status: string;
}

export interface LegacyAsgItem {
  rid: string;
  name: string;
  units: number;
  color: string;
  S: number;
  F: number;
}

export interface LegacyAsgRowsInput {
  list: LegacyAsgItem[];
  a: { id: string; name?: string };
  r: { lvl?: number };
  asgH: number;
  ppd: number;
  fmtDate: (day: number) => string;
}

/** the Material use colour: bars, summary rows and the legend swatch (the board draws material green, the pause and data-date reds stay as they are) */
export const MAT_GREEN = '#5B8A72';

export function materialActRows({ rows, mm, matMode, dd, ppd, asgH, fmtDate }: MaterialActRowsInput): MaterialActRowsResult {
  const fq = (q: number): string => (Math.round(q * 100) / 100).toLocaleString(getLocale() || undefined);
  const mrow = (
    key: string,
    parentId: string | null,
    lvl: number,
    label: string,
    tip: string,
    x: number,
    w: number,
    color: string,
    lbl: string,
    dur = '',
    sd = '',
  ): GanttSubRow => ({ key, isAsg: true, isMat: true, isAct: false, isGroup: false, aid: null, parentId, h: asgH, lvl, id: '', name: label, color, label, tip, dur, sd, // G-01: quantity under DUR and 'total' under START, like the board
    geo: { bar: { x, w, color }, barTop: Math.floor(asgH / 2) - 4, barH: 8 },
    barStyle: 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + (Math.floor(asgH / 2) - 4) + 'px; width:' + w.toFixed(1) + 'px; height:8px; border-radius:2px; background:' + color + '; opacity:.85; z-index:2;',
    lblStyle: 'position:absolute; left:' + (x + w + 6).toFixed(1) + 'px; top:0; line-height:' + asgH + 'px; font-size:9px; color:#6B6B6B; white-space:nowrap; z-index:3; pointer-events:none;', lbl });
  const out2: GanttSubRow[] = []; let matNote: { pill: string; help: string } | null = null;
  if (matMode) {
    for (const sm of mm.summary) {
      const mine = [...mm.byAct.entries()].filter(([, rs]) => rs.some(r => r.mat === sm.id)).map(([id]) => id);
      if (!mine.length) continue;
      const s0 = Math.min(...mine.map(id => dd.S[id])), f0 = Math.max(...mine.map(id => dd.F[id])), x0 = s0 * ppd;
      const neg = sm.negative, color = neg ? '#C2410C' : MAT_GREEN;
      out2.push(mrow('matsum_' + sm.id, null, 0, sm.code + ' · ' + sm.name + ' · ' + sm.unit, sm.name + ': used ' + fq(sm.consumption) + ' ' + sm.unit + ', supplied ' + fq(sm.supply) + ', lowest balance ' + fq(sm.min) + (neg ? ', negative from ' + fmtDate(sm.negFrom) : ''), x0, Math.max(2, (f0 - s0) * ppd), color,
        (neg ? 'negative from ' + fmtDate(sm.negFrom) + ' · ' : '') + 'min ' + fq(sm.min) + ' ' + sm.unit));
    }
  }
  for (const r of rows) {
    if (matMode && !((r.isAct && r.aid && mm.byAct.has(r.aid)) || (r.isAsg && !r.isMat && r.parentId && mm.byAct.has(r.parentId)))) continue;
    out2.push(r);
    if (!(r.isAct && r.aid) || !mm.byAct.has(r.aid)) continue;
    for (const x of mm.byAct.get(r.aid)!) {
      const negMat = mm.summary.some(sm => sm.id === x.mat && sm.negative), color = x.qty < 0 ? '#2F6B4F' : negMat ? '#C2410C' : MAT_GREEN;
      out2.push(mrow('mat_' + r.aid + '_' + x.mat, r.aid, (r.lvl || 0) + 1, (x.code === x.name ? x.name : x.code + ' · ' + x.name) + ' · ' + x.unit, r.aid + ' · ' + x.code + ' ' + x.name + ' ' + fq(x.qty) + ' ' + x.unit, x.S * ppd, Math.max(2, (x.F - x.S) * ppd), color, x.code + ' ' + fq(x.qty), fq(x.qty), tr('ws.gt.mat_total')));
    }
  }
  if (matMode) matNote = { pill: tr('ws.gt.mat_pill', { n: mm.byAct.size, m: rows.filter(r => r.isAct && r.aid).length }), help: tr('ws.gt.mat_help') };
  const nRows = [...mm.byAct.values()].reduce((s2, rs) => s2 + rs.length, 0), nNeg = mm.summary.filter(sm => sm.negative).length, st0 = tr('ws.mat.gantt_status', { n: nRows, neg: nNeg });
  const status = nRows ? (st0 === 'ws.mat.gantt_status' ? 'materials: ' + nRows + ' rows' + (nNeg ? ', ' + nNeg + ' negative' : '') : st0) : '';
  return { rows: out2, matNote, status };
}

/** The classic (asgNew off) assignment rows of one opened activity `a` under its row `r`: one bar per resource assignment `q` of ganttPanes.js asgRows. */
export function legacyAsgRows({ list, a, r, asgH, ppd, fmtDate }: LegacyAsgRowsInput): GanttSubRow[] {
  const out: GanttSubRow[] = [];
  for (const q of list) {
    const bx = q.S * ppd, bw = Math.max(2, (q.F - q.S) * ppd);
    out.push({ key: 'asg_' + a.id + '_' + q.rid, isAsg: true, isAct: false, isGroup: false, aid: null, parentId: a.id, h: asgH, lvl: (r.lvl || 0) + 1, id: q.rid, name: q.name, units: q.units, color: q.color,
      label: q.rid + ' · ' + q.name + ' · ' + q.units + ' u', tip: a.id + ' ' + a.name + ' · ' + q.rid + ' ' + q.name + ' × ' + q.units + ' · ' + fmtDate(q.S) + ' → ' + fmtDate(Math.max(q.S, q.F - 1)),
      geo: { bar: { x: bx, w: bw, color: q.color }, barTop: Math.floor(asgH / 2) - 4, barH: 8 },
      barStyle: 'position:absolute; left:' + bx.toFixed(1) + 'px; top:' + (Math.floor(asgH / 2) - 4) + 'px; width:' + bw.toFixed(1) + 'px; height:8px; border-radius:2px; background:' + q.color + '; opacity:.85; z-index:2;',
      lblStyle: 'position:absolute; left:' + (bx + bw + 6).toFixed(1) + 'px; top:0; line-height:' + asgH + 'px; font-size:9px; color:#6B6B6B; white-space:nowrap; z-index:3; pointer-events:none;', lbl: q.units + ' u' });
  }
  return out;
}
