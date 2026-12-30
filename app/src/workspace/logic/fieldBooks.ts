// View models of the HLV and PLV books (windows F122-F125, canvas rows 8-9): the synthetic sample books (analysis/xlg/hlvSample.js,
// plvSample.js) with the planner's edits kept on the project (api.ext('F122') for the HLV book, api.ext('F124') for the PLV book) run
// through the pure cores. Pure; the windows only render these objects and validate an edit with the same core before saving it.
//   HLV edits { daf: { liftId: x }, ticks: [{ no, key }], moves: [{ leg, depth, shift }] }
//   PLV edits { kp: { rowId: { kpFrom, kpTo } }, standby: { 'line:day:shift': code } }
import { DAY, toMin } from '../../analysis/xlg/fieldTime.ts';
import { alignCutoff, timescale, pairLegacyRows, printPlan } from '../../analysis/xlg/hlvGantt.ts';
import { liftRegister, liftKpis } from '../../analysis/xlg/hlvLifts.ts';
import { tick, counts, delays, stepPlan, rollup, importRemainingWorks } from '../../analysis/xlg/hlvHookup.ts';
import { shiftHours, moveCut, checkMain, bargeScenario, vesselPool, fuelPlan } from '../../analysis/xlg/hlvSimops.ts';
import { vesselTime, wbsRows, weightedProgress, hlvTiles } from '../../analysis/xlg/hlvDash.ts';
import { changeLog, checkIssue } from '../../analysis/xlg/fieldIssue.ts';
import { plvBook, kpRows, setKp, rollingRate, scenarios, startGates, arTicks, kpStrip } from '../../analysis/xlg/plvKp.ts';
import { layLog, closeOut, dayRate, lineQty } from '../../analysis/xlg/plvLayLog.ts';
import { tallyRows, cargo, pipeOnBoard, mom } from '../../analysis/xlg/plvTally.ts';
import { crossingRegister, arLog, headBox, handover } from '../../analysis/xlg/plvCross.ts';
import { kmWeights, sCurve, forecastHistory, vesselTimePlv, plvTiles, signOff } from '../../analysis/xlg/plvDash.ts';
import * as H from '../../analysis/xlg/hlvSample.ts';
import * as P from '../../analysis/xlg/plvSample.ts';

export interface HlvBookEdits {
  daf?: Record<string, number>;
  ticks?: Array<{ no: any; key: string }>;
  moves?: Array<{ leg: any; depth: any; shift: any }>;
}

export interface PlvBookEdits {
  kp?: Record<string, { kpFrom?: number; kpTo?: number }>;
  standby?: Record<string, string>;
}

export interface LayBarEntry {
  baseline: { t0: number; t1: number } | null;
  actual: { t0: number; t1: number } | null;
  forecast: Array<{ t0: number; t1: number }> | null;
}

export const HLV_WINDOW = toMin('2026-01-30 06:00');
const CUT_DAY = Math.floor(H.CUTOFF / DAY);

/** the PB-05 hook-up platform of the Rev.1 remaining-works sheet with the saved ticks applied (a refused tick is skipped) */
export function hookupPlatform(ticks: any[] = []): { p: any; confirm: any } {
  const rw: any = importRemainingWorks(H.remainingWorks());
  let p: any = { id: 'PB-05', rev: 'Rev.1', items: rw.items, coats: rw.coats, links: rw.links };
  for (const k of ticks) { const r: any = tick(p, k, CUT_DAY); if (r.platform) p = r.platform; }
  return { p, confirm: rw.confirm };
}
export const hlvLifts = (daf: Record<string, number> = {}): any[] => H.lifts().map((l: any) => (daf[l.id] != null ? { ...l, daf: daf[l.id] } : l));
export const hlvMatrix = (moves: any[] = []): any => moves.reduce((mx: any, v: any) => moveCut(mx, v.leg, v.depth, v.shift), H.matrix());

export function hlvModel(st: HlvBookEdits & Record<string, any> = {}): any {
  const imp: any = pairLegacyRows(H.legacyRows()), files = H.LEGACY_FILES.map((f: any) => ({ name: f.name, ...alignCutoff({ dataEnd: f.dataEnd, logbook: H.NIGHT_LOG }) }));
  const scale = timescale({ from: HLV_WINDOW, to: HLV_WINDOW + 16 * DAY, colMin: 360 }), print: any = printPlan({ acts: imp.activities, windowFrom: HLV_WINDOW, days: 16 });
  const lifts = hlvLifts(st.daf), reg = liftRegister({ lifts, bars: H.liftBars() }), piles: any[] = H.piles();
  const kpis = liftKpis({ lifts, bars: H.liftBars(), piles, from: H.CUTOFF - DAY, to: H.CUTOFF });
  const { p, confirm } = hookupPlatform(st.ticks), hu: any = rollup(p, { paintBar: 'P5-HUC-PNT', summary: 'P5-HUC' }), late: any[] = delays(p, CUT_DAY);
  const time = vesselTime({ rows: H.timeRows(), cutoff: H.CUTOFF });
  const cur = { id: 'PB-05', weight: 0.25, actual: H.PB05_ACTUAL, plan: H.PB05_PLAN, hookup: hu.summary };
  const wbs = weightedProgress(wbsRows({ platforms: ['PB-02', 'PB-03', 'PB-04'].map(id => ({ id, weight: 0.25, complete: true })), current: cur }));
  const driven = piles.filter(x => x.pen > 0).length, plats = [...new Set(piles.map(x => x.platform))];
  const tiles = hlvTiles({ wbs, hookup: { ...hu.summary, late: late.length, platform: 'PB-05' }, lifts: kpis as any, piles: { platforms: plats.length, platformsDone: plats.filter(id => piles.filter(x => x.platform === id).every(x => x.pen > 0)).length, driven, total: piles.length }, time, finish: H.FINISH, punch: H.PUNCH });
  const iss: any[] = H.issues();
  return {
    cutoff: H.CUTOFF, imp, files, scale, print, acts: imp.activities.filter((a: any) => print.rows.includes(a.id)),
    reg, piles, kpis, hookup: { p, confirm, counts: counts(p), rollup: hu, late, plan: stepPlan(p, CUT_DAY) },
    simops: { hours: shiftHours({ matrix: hlvMatrix(st.moves), shifts: H.shifts() }), matrix: hlvMatrix(st.moves), main: checkMain({ tasks: H.tasks(), shifts: H.shifts() }), tasks: H.tasks() },
    barges: H.barges(), bargeScenario: bargeScenario({ barges: H.barges(), campaignEnd: H.CAMPAIGN_END }), pool: vesselPool(H.bookings()), bookings: H.bookings(), fuel: fuelPlan(H.fuel()),
    time, wbs, tiles, issues: iss, log: changeLog(iss.map(x => ({ name: x.name, content: x.content }))), checks: iss.map(x => ({ name: x.name, ...checkIssue({ name: x.name, sheet: x.sheet, cutoffCell: x.cutoffCell }) })),
  };
}

// --- PLV
export const shiftKey = (s: { line: string; day: number; shift: number }): string => `${s.line}:${s.day}:${s.shift}`;
export function plvRows(kp: Record<string, any> = {}): any[] { return Object.entries(kp).reduce((rows: any, [id, v]) => setKp(rows, id, v), P.ROWS); }
const FIX = { crossing: 12, change: 18 + 24 + 18, last: 12 };
/** time bars per lay row: baseline (k-th baseline lay segment of the line), actual (the shifts over the row's joints), forecast (the open
 *  rows in lay order L2 > L3 > L4 at the scenario rate from the cut-off, the hold splits the row it falls in, fixed hours as in plvKp) */
export function layBars({ rows, lines, shifts, baseline, cutoff, rate, hold, stockOut }: { rows: any[]; lines: any[]; shifts: any[]; baseline: any[]; cutoff: number; rate: number; hold: number; stockOut: number }): { bars: Map<string, LayBarEntry>; end: number } {
  const out = new Map<string, LayBarEntry>(), seg = (line: string): any[] => baseline.filter(e => e.line === line && e.kind === 'lay');
  let t = cutoff, prevLine: string | null = null;
  for (const L of lines) {
    const lay = rows.filter(r => r.line === L.line && r.kind === 'lay'), sh = shifts.filter(s => s.line === L.line && s.joints > 0).sort((a, b) => a.day - b.day || a.shift - b.shift);
    let j0 = 0;
    lay.forEach((r, k) => {
      const j1 = j0 + r.joints, mine: any[] = [], b = seg(L.line)[k];
      let c = 0;
      for (const s of sh) { const a = c; c += s.joints; if (c > j0 && a < j1) mine.push(s); }
      const start = (s: any): number => s.day * DAY + s.shift * 720, done = mine.filter(s => start(s) + 720 <= cutoff);
      const actual = done.length ? { t0: start(done[0]), t1: start(done[done.length - 1]) + 720 } : null;
      const before = sh.filter(s => start(s) + 720 <= cutoff).reduce((a, s) => a + s.joints, 0), left = Math.max(0, j1 - Math.max(j0, before));
      let forecast: Array<{ t0: number; t1: number }> | null = null;
      if (left > 0) {
        if (prevLine && prevLine !== L.line) t += FIX.change * 60;
        const t0 = t; t += left / rate * DAY;
        const parts = hold > 0 && stockOut >= t0 && stockOut < t ? [{ t0, t1: stockOut }, { t0: stockOut + hold, t1: t + hold }] : [{ t0, t1: t }];
        if (parts.length > 1) t += hold;
        forecast = parts; prevLine = L.line;
        if (k + 1 < lay.length) t += FIX.crossing * 60;
      }
      out.set(r.id, { baseline: b ? { t0: b.t0, t1: b.t1 } : null, actual, forecast });
      j0 = j1;
    });
  }
  return { bars: out, end: t + FIX.last * 60 };
}

export function plvModel(st: PlvBookEdits & Record<string, any> = {}): any {
  const lines: any[] = P.LINES, std = st.standby || {}, shifts: any[] = P.shifts().map((s: any) => (std[shiftKey(s)] ? { ...s, standby: std[shiftKey(s)] } : s));
  const raw = plvRows(st.kp), rows = kpRows(raw, lines), cutoff = P.CUTOFF;
  const l2 = shifts.filter(s => s.line === 'L2'), roll: any = rollingRate(l2, cutoff), laid = shifts.filter(s => s.day * DAY < cutoff).reduce((a, s) => a + s.joints, 0);
  const lineJoints = lines.reduce((a, L) => a + L.joints, 0), l2laid = l2.filter(s => s.day * DAY < cutoff).reduce((a, s) => a + s.joints, 0);
  const pipes: any = P.pipes(), tally = tallyRows(pipes.joints, P.JOINT), cg: any = cargo({ shipments: P.shipments(), rows: tally, lineJoints });
  const next = cg.rows.find((s: any) => s.line === 'L2' && s.arrived == null);
  const f = { cutoff, remaining: lineJoints - laid, onDeck: cg.deck, lineLeft: lineQty(lines[1], cutoff / DAY) - l2laid, nextArrival: next ? next.eta : null, fixedH: 168 };
  const sc: any[] = scenarios({ plan: 60, target: 80, allowance: 0.18, rolling: roll.rate, ...f });
  const base: any = P.baseline(), rolling = sc.find(s => s.id === 'rolling');
  const bars = layBars({ rows, lines: ['L2', 'L3', 'L4', 'L1'].map(id => lines.find(L => L.line === id)), shifts, baseline: base.events, cutoff, rate: roll.rate, hold: rolling.hold, stockOut: rolling.stockOut });
  const close: any = closeOut({ lines, shifts, layHours: P.LAY_HOURS });
  const tlog = P.timeLog(), time: any = vesselTimePlv(tlog), weatherH = (time.causes.find((c: any) => c.k === 'Weather') || { h: 0 }).h;
  const toArrive = cg.rows.filter((s: any) => s.arrived == null).reduce((a: number, s: any) => a + s.shipped, 0);
  const pts: number[] = []; for (let t = P.MOB; t <= P.CLOSE; t += 7 * DAY) pts.push(t);
  return {
    cutoff, book: plvBook({ cutoff }), lines, rows, bars, roll, scenarios: sc, baselineEnd: P.BASELINE_END, gates: startGates(P.gates(), 'L3'), ticks: arTicks(P.arEvents(), raw, lines),
    strip: kpStrip({ lines, shifts, baseline: base.events, cutoff }), shifts,
    layLog: layLog({ shifts, line: 'L2', jointLen: P.JOINT, from: cutoff / DAY - 6, to: cutoff / DAY - 1 }),
    day: dayRate({ shifts, line: 'L2', day: cutoff / DAY - 1, timeLog: tlog, cycles: P.jointCycles() }), zero: shifts.filter(s => s.joints === 0 && s.day * DAY < cutoff),
    qty: lines[1].qty, tally, rejected: pipes.rejected, cargo: cg,
    warning: pipeOnBoard({ cutoff, onDeck: cg.deck, rate: roll.rate, lastJoint: l2laid, jointLen: P.JOINT, next: next && { id: next.id, eta: next.eta }, owner: 'Operator B', code: 'S>CS' }),
    mom: mom({ lineJoints, laid: cg.laid, onDeck: cg.deck, toArrive, rejected: cg.rejected, returned: cg.returned }),
    crossings: crossingRegister({ crossings: P.crossings(), lines, nextNcr: P.NCR_NEXT }), ar: arLog(P.arEvents()), heads: headBox(P.heads() as any),
    deliverables: P.deliverables(), punch: P.punch(), handover: handover({ deliverables: P.deliverables(), punch: P.punch(), effective: P.ACTUAL_END }),
    tiles: plvTiles({ close: close.total, time, weatherH, jointLen: P.JOINT }), weights: kmWeights(lines), curve: sCurve({ lines, actual: P.actual() as any, baseline: base.events, points: [...pts, P.CLOSE] }),
    history: forecastHistory({ kept: P.FORECASTS, current: { at: cutoff / DAY - 1, rate: roll.rate, end: Math.floor(rolling.end / DAY) }, baselineEnd: P.BASELINE_END, actualEnd: P.ACTUAL_END }),
    time, signOff: signOff(P.signatures()), mob: P.MOB, closeAt: P.CLOSE, closeOut: close,
  };
}
