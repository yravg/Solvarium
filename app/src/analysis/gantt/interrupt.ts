// Gantt interruptions (board G-02, GNT-003): what the chart draws for an interrupted activity. Pure, no DOM.
// Modes: 'bar' = today (the pauses are cut out of the one bar), 'pieces' = + a thin line across every pause,
// 'detailed' = + the stages as focusable pieces with a label, the stage lags as hatched boxes, the levelling pauses labelled.
// Sources: stages = a.intr.stages (F69, imported workInterruptions), their placement stagePiecesDays; pauses = res.pieces of a levelled day-grid run.
// ASSUMED: the look is the owner-approved mock's proposal (Spider's own drawing is not documented); the control lives in the Gantt options bar.
import { satelliteMain } from '../../workspace/logic/activityTypes.ts';
import { stagePiecesDays, pieceGapsDays, optionsOf } from '../../workspace/logic/interruptions.js';
import { requireAnalysisWasm, wasmGanttInterruptBatch } from '../../engine/analysisWasmBridge.ts';

export interface InterruptStageDef {
  pct: number;
  lag: number;
}

export interface InterruptActivity {
  id: string;
  dur: number;
  intr?: {
    stages?: InterruptStageDef[];
    split?: boolean;
    workDur?: number | null;
  } | null;
  [key: string]: unknown;
}

export interface InterruptProject {
  activities?: InterruptActivity[];
  [key: string]: unknown;
}

export interface StageCheckResult {
  n: number;
  sum: number;
  ok: boolean;
}

export interface InterruptionsAvailableResult {
  ok: boolean;
  reason: 'none' | 'option' | null;
}

export interface InterruptStagePiece {
  k: number;
  n: number;
  pct: number;
  workD: number;
  s: number;
  f: number;
  lag: number;
}

export interface InterruptLagGap {
  x0: number;
  x1: number;
  days: number;
  k: number;
}

export interface InterruptPauseGap {
  x0: number;
  x1: number;
}

export interface InterruptGeometry {
  stages: InterruptStagePiece[];
  lags: InterruptLagGap[];
  pauses: InterruptPauseGap[];
  bad: { n: number; sum: number } | null;
  merged: boolean;
}

export interface InterruptItemOptions {
  mode: 'bar' | 'pieces' | 'detailed' | string;
  ppd: number;
  yPad: number;
  barH: number;
  color: string;
  id: string;
  date: (day: number) => string;
  t: (key: string, vars?: Record<string, unknown>) => string;
}

export interface InterruptOverlayItem {
  key: string;
  kind: string;
  style: string;
  text?: string;
  title?: string;
  focus?: boolean;
  card?: string[];
  cardStyle?: string;
}

/** A pause narrower than this many pixels is not drawn as a gap: the pieces merge into one bar with thin ticks (mock "too small to draw"). */
export const MERGE_PX = 3;
/** From this many activities Pieces / Detailed take long enough to draw that the control shows the Loading state first. */
export const INTR_BUSY_ACTS = 500;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/** null = no stages; else { n, sum, ok }. ok follows the importer: at least two stages and volumes that add up to 100 %. */
export function stageCheck(a: InterruptActivity): StageCheckResult | null {
  const st = a.intr && a.intr.stages;
  if (!st || !st.length) return null;
  const sum = +st.reduce((s, x) => s + (Number(x.pct) || 0), 0).toFixed(3);
  return { n: st.length, sum, ok: st.length >= 2 && near(sum, 100) };
}

/** Whether the control has anything to show: { ok, reason }, reason 'none' (no activity has stages or may split) | 'option' (some may split, the project option is off). */
export function interruptionsAvailable(project: InterruptProject): InterruptionsAvailableResult {
  const acts = project.activities || [];
  if (acts.some(a => stageCheck(a))) return { ok: true, reason: null };
  if (!acts.some(a => a.intr && a.intr.split)) return { ok: false, reason: 'none' };
  return optionsOf(project).mode === 'off' ? { ok: false, reason: 'option' } : { ok: true, reason: null };
}

/**
 * The pieces to draw on the bar of `a`, in day indices (dd = the Gantt's day-grid run, E = the engine).
 * { stages: [{ k, n, pct, s, f, lag }], lags: [{ x0, x1, days, k }], pauses: [{ x0, x1 }], bad: { n, sum } | null, merged }
 * null when there is nothing to draw (no stages and no pauses, or a satellite hammock, which keeps the cut bar of its main).
 */
export function interruptGeometry(
  project: InterruptProject,
  a: InterruptActivity,
  dd: { kind?: string; S: Record<string, number>; res?: unknown },
  E: unknown,
  ppd: number,
): InterruptGeometry | null {
  if (satelliteMain(project, a)) return null; // ponytail: a satellite hammock keeps the cut bar of its main; its pieces are not labelled
  const chk = stageCheck(a), start = dd.S[a.id];
  if (start == null) return null;
  const pauses: InterruptPauseGap[] = dd.kind === 'airl' ? (pieceGapsDays(dd.res, a.id) as InterruptPauseGap[]) : [];
  let stages: InterruptStagePiece[] = [], lags: InterruptLagGap[] = [];
  if (chk && chk.ok && a.intr && a.intr.stages) {
    const pc = (stagePiecesDays(project, a, start, E) || []) as Array<{ s: number; f: number }>, st = a.intr.stages;
    const work = a.intr.workDur != null ? a.intr.workDur : a.dur;
    const raw = requireAnalysisWasm(
      'interruptGeometry',
      wasmGanttInterruptBatch(
        Uint32Array.of(0, st.length),
        Float64Array.from(st.map(x => Number(x.pct) || 0)),
        Float64Array.from(pc.map(q => q.s)),
        Float64Array.from(pc.map(q => q.f)),
        Uint32Array.of(0, pauses.length),
        Float64Array.from(pauses.map(p => p.x0)),
        Float64Array.from(pauses.map(p => p.x1)),
        Float64Array.of(work),
        ppd,
        MERGE_PX,
      ),
      new Float64Array(5 + st.length),
    );
    stages = pc.map((q, k) => ({ k: k + 1, n: pc.length, pct: st[k].pct, workD: raw[5 + k], s: q.s, f: q.f, lag: k < pc.length - 1 ? st[k].lag : 0 }));
    lags = pc.slice(1).map((q, k) => ({ x0: pc[k].f, x1: q.s, days: st[k].lag, k: k + 1 })).filter(g => g.x1 > g.x0);
    if (!stages.length && !pauses.length && !(chk && !chk.ok)) return null;
    return { stages, lags, pauses, bad: chk && !chk.ok ? { n: chk.n, sum: chk.sum } : null, merged: raw[3] !== 0 };
  }
  if (!stages.length && !pauses.length && !(chk && !chk.ok)) return null;
  const merged = pauses.some(g => (g.x1 - g.x0) * ppd < MERGE_PX);
  return { stages, lags, pauses, bad: chk && !chk.ok ? { n: chk.n, sum: chk.sum } : null, merged };
}

const f1 = (x: number): string => (+x).toFixed(1);
/**
 * The overlay elements of one bar: [{ key, kind, style, text, title, focus }]. o = { mode, ppd, yPad, barH, color, id, date(day) -> text, t(key, vars) }.
 * 'pieces' draws a line across every pause (solid for a stage lag, dotted for a levelling pause); 'detailed' adds the stage pieces (focusable, named),
 * the lag boxes (hatched, dashed edge, labelled in days: not colour only) and the pause labels. A bad stage table draws no pattern, only a text marker.
 */
export function interruptItems(g: InterruptGeometry, o: InterruptItemOptions): InterruptOverlayItem[] {
  const out: InterruptOverlayItem[] = [];
  const px = (d: number): string => (d * o.ppd).toFixed(1);
  const mid = o.yPad + Math.floor(o.barH / 2);
  const range = (s: number, f: number): string => o.t('ws.gt.intr_range', { from: o.date(s), to: o.date(Math.max(s, f - 1)) });
  const under = (day: number): string => 'position:absolute; left:' + px(day) + 'px; top:' + (o.yPad + o.barH) + 'px; transform:translateX(-50%); font-size:8px; line-height:9px; color:#636363; font-family:ui-monospace,Menlo,monospace; white-space:nowrap; pointer-events:none; z-index:4;'; // the board puts the lag / pause label under the bar
  const gaps: Array<{ x0: number; x1: number; kind: 'lag' | 'pause' }> = [...g.lags.map(x => ({ ...x, kind: 'lag' as const })), ...g.pauses.map(x => ({ ...x, kind: 'pause' as const }))];
  if (g.bad) out.push({ key: 'ib', kind: 'bad', text: o.t('ws.gt.intr_bad', { sum: g.bad.sum }), title: o.t('ws.gt.intr_bad_title', { id: o.id, n: g.bad.n, sum: g.bad.sum }), style: 'position:absolute; left:4px; top:' + o.yPad + 'px; height:' + o.barH + 'px; line-height:' + o.barH + 'px; font-size:8.5px; font-weight:700; padding:0 3px; background:#FFFFFF; color:#B4451F; border:1px solid #B4451F; border-radius:2px; white-space:nowrap; z-index:5;' });
  if (g.merged) {
    gaps.forEach((x, i) => out.push({ key: 'it' + i, kind: 'tick', style: 'position:absolute; left:' + px(x.x0) + 'px; top:' + o.yPad + 'px; width:1px; height:' + o.barH + 'px; background:#FFFFFF; z-index:4; pointer-events:none;' }));
    if (o.mode === 'detailed' && g.stages.length) out.push({ key: 'im', kind: 'merged', text: o.t('ws.gt.intr_merged', { n: g.stages.length }), style: 'position:absolute; left:' + px(g.stages[0].s) + 'px; top:' + o.yPad + 'px; line-height:' + o.barH + 'px; font-size:8.5px; color:#FFFFFF; padding-inline-start:3px; white-space:nowrap; z-index:5; pointer-events:none;' });
    return out;
  }
  gaps.forEach((x, i) => out.push({ key: 'ij' + i, kind: 'join', style: 'position:absolute; left:' + px(x.x0) + 'px; top:' + mid + 'px; width:' + ((x.x1 - x.x0) * o.ppd).toFixed(1) + 'px; height:0; border-top:1px ' + (x.kind === 'pause' ? 'dotted' : 'solid') + ' ' + o.color + '; z-index:4; pointer-events:none;' }));
  if (o.mode !== 'detailed') return out;
  g.lags.forEach((x, i) => {
    const w = (x.x1 - x.x0) * o.ppd, d = f1(x.days);
    out.push({ key: 'il' + i, kind: 'lag', text: '', title: o.t('ws.gt.intr_lag_tip', { id: o.id, k: x.k, d }), style: 'position:absolute; left:' + px(x.x0) + 'px; top:' + o.yPad + 'px; width:' + w.toFixed(1) + 'px; height:' + o.barH + 'px; box-sizing:border-box; border:1px dashed #6B6B6B; border-radius:2px; background:repeating-linear-gradient(135deg,rgba(138,130,100,.38) 0,rgba(138,130,100,.38) 3px,transparent 3px,transparent 6px); color:#404040; font-size:8.5px; line-height:' + (o.barH - 2) + 'px; text-align:center; overflow:hidden; white-space:nowrap; z-index:4;' });
    out.push({ key: 'ill' + i, kind: 'lagLbl', text: o.t('ws.gt.intr_lag_lbl', { d: +d }), style: under(x.x0 + (x.x1 - x.x0) / 2) });
  });
  g.pauses.forEach((x, i) => out.push({ key: 'ipl' + i, kind: 'pauseLbl', text: o.t('ws.gt.intr_pause'), style: under(x.x0 + (x.x1 - x.x0) / 2) }));
  g.pauses.forEach((x, i) => out.push({ key: 'ip' + i, kind: 'pause', text: '', title: o.t('ws.gt.intr_pause_tip', { id: o.id, range: range(x.x0, x.x1) }), style: 'position:absolute; left:' + px(x.x0) + 'px; top:' + o.yPad + 'px; width:' + ((x.x1 - x.x0) * o.ppd).toFixed(1) + 'px; height:' + o.barH + 'px; color:#404040; font-size:8.5px; line-height:' + o.barH + 'px; text-align:center; overflow:hidden; white-space:nowrap; z-index:4;' }));
  g.stages.forEach((x) => {
    const w = (x.f - x.s) * o.ppd, vars = { id: o.id, k: x.k, n: x.n, pct: +(+x.pct).toFixed(2), range: range(x.s, x.f), work: (+x.workD).toFixed(2), lag: f1(x.lag) };
    out.push({ key: 'is' + x.k, kind: 'stage', focus: true, text: w >= 44 ? o.t('ws.gt.intr_stage_lbl', vars) : w >= 18 ? 'S' + x.k : '', card: [o.t('ws.gt.intr_card1', vars), o.t('ws.gt.intr_card2', vars), ...(x.k < x.n ? [o.t('ws.gt.intr_card3', vars)] : [])], cardStyle: 'position:absolute; left:' + px(x.s) + 'px; top:' + (o.yPad + o.barH + 4) + 'px; padding:6px 9px; border-radius:6px; background:#171717; color:#FFFFFF; font-size:10px; line-height:14px; white-space:nowrap; z-index:30; pointer-events:none; box-shadow:0 4px 12px rgba(0,0,0,.25);', title: o.t(x.k < x.n ? 'ws.gt.intr_stage_tip' : 'ws.gt.intr_stage_tip_last', vars), style: 'position:absolute; left:' + px(x.s) + 'px; top:' + o.yPad + 'px; width:' + Math.max(2, w).toFixed(1) + 'px; height:' + o.barH + 'px; border-radius:2px; color:#FFFFFF; font-size:8.5px; font-weight:700; line-height:' + o.barH + 'px; padding-inline-start:3px; box-sizing:border-box; overflow:hidden; white-space:nowrap; z-index:4;' });
  });
  return out;
}
