// The synthetic PLV book of canvas row 9 (boards 41-45): PLB Kestrel, Package 1 (sealines SL-01..04 between PB-01..06), mobilised 03 Oct
// 2025, KP Gantt and pipe tally cut-off 27 Nov 2025 24:00 (DPR-056), close-out DPR-101 on 11 Jan 2026. Every board number comes out of the
// cores on this data (test-xlg-plv.mjs). Synthetic names only. Days are day numbers (minute / 1440), moments minutes (fieldTime.ts).
import { toMin, DAY } from './fieldTime.ts';
import type { LayLineSpec, LayShiftRow } from './plvLayLog.ts';

const m = toMin, d = (s: string): number => toMin(s) / DAY;
export const CUTOFF = m('2025-11-28 00:00'); // 27 Nov 24:00
export const CLOSE = m('2026-01-12 00:00'); // 11 Jan 24:00, DPR-101
export const MOB = m('2025-10-03 00:00');
export const dprOf = (day: number): string => 'DPR-' + String(day - d('2025-10-03') + 1).padStart(3, '0');
export const JOINT = 12.2;

export interface PlvLineDef extends LayLineSpec {
  sealine: string;
  from: string;
  to: string;
  size: string;
  kpFrom: number;
  kpTo: number;
}

export const LINES: PlvLineDef[] = [
  { line: 'L1', sealine: 'SL-01', from: 'PB-01', to: 'PB-02', size: '18in', kpFrom: 0, kpTo: 6.039, joints: 495, jointLen: JOINT },
  { line: 'L2', sealine: 'SL-02', from: 'PB-02', to: 'PB-04', size: '18in', kpFrom: 0, kpTo: 13.054, joints: 1070, jointLen: JOINT, qty: [{ from: d('2025-10-01'), joints: 1080 }, { from: d('2025-11-14'), joints: 1070, note: 'route shortened at PB-04 approach' }] },
  { line: 'L3', sealine: 'SL-03', from: 'PB-04', to: 'PB-05', size: '14in', kpFrom: 0, kpTo: 4.148, joints: 340, jointLen: JOINT },
  { line: 'L4', sealine: 'SL-04', from: 'PB-05', to: 'PB-06', size: '16in', kpFrom: 0, kpTo: 8.503, joints: 697, jointLen: JOINT },
];

// Joints laid per day: a number (split night / day as floor(n / 2) / rest) or [night, day]
const DAYS: Record<string, [string, Array<number | [number, number]>]> = {
  L1: ['2025-10-12', [16, 20, 22, 24, 26, 24, 26, 28, 24, [21, 0], [0, 6], 28, 31, 30, 34, 36, 44, 20, [0, 0], 10, 15, 10]],
  L2: ['2025-11-05', [16, 22, 26, 28, 30, 30, 28, 32, [8, 10], 36, 40, 42, 38, 40, 44, 38, 30, [24, 28], [27, 31], [14, 0], [22, 30], [28, 32], [36, 42], [26, 24], [24, 0], [0, 6], [30, 30], [28, 30], [20, 0]]],
  L3: ['2025-12-07', [20, 30, 40, 30, 66, 50, 44, 40, 20]],
  L4: ['2025-12-19', [30, 40, 50, 60, 66, 71, 50, [12, 10], 50, 40, 30, 45, 50, 40, 30, 15, 8]],
};
// Weld repairs: joint numbers per line (L2 22-27 Nov as on board 42)
const REPAIRS: Record<string, number[]> = {
  L1: [18, 47, 66, 102, 131, 158, 190, 222, 264, 301, 342, 377, 420, 468],
  L2: [31, 88, 140, 205, 266, 322, 380, 437, 489, 520, 551, 640, 701, 801, 838],
  L3: [26, 71, 118, 160, 212, 275, 330],
  L4: [40, 95, 166, 240, 318, 401, 470, 538, 590, 641, 688],
};
const CAUSE: Record<string, string> = { L1: 'porosity', L2: 'porosity', L3: 'lack of fusion', L4: 'porosity' };
const ANCHORS: Record<string, number> = { L1: 80, L2: 170, L3: 55, L4: 112 };
// L2 board rows 22-27 Nov keep their anchor moves
const PIN_ANCH: Record<string, [number, number]> = { '2025-11-22': [4, 5], '2025-11-23': [5, 5], '2025-11-24': [2, 0], '2025-11-25': [4, 5], '2025-11-26': [5, 5], '2025-11-27': [5, 4] };

/** Lay Log shift rows [{ line, day, shift: 0 (00-12) | 1 (12-24), joints, repairs: [joint], anchors, dpr }] of the whole campaign */
export function shifts(): LayShiftRow[] {
  const out: LayShiftRow[] = [];
  for (const L of LINES) {
    const [start, list] = DAYS[L.line], d0 = d(start); let jt = 0;
    const rows: Array<LayShiftRow & { first?: number }> = [];
    list.forEach((v, i) => {
      const [a, b] = Array.isArray(v) ? v : [Math.floor(v / 2), v - Math.floor(v / 2)];
      for (const [s, n] of [[0, a], [1, b]] as Array<[0 | 1, number]>) {
        rows.push({ line: L.line, day: d0 + i, shift: s, joints: n, first: jt + 1, repairs: REPAIRS[L.line].filter((j) => j > jt && j <= jt + n), anchors: 0, dpr: dprOf(d0 + i) });
        jt += n;
      }
    });
    // anchor moves: the pinned board rows, the rest spread over the laying shifts by joints (largest remainder)
    let left = ANCHORS[L.line]; const free: Array<LayShiftRow & { first?: number }> = [];
    for (const r of rows) { const iso = new Date(r.day * DAY * 60000).toISOString().slice(0, 10), pin = PIN_ANCH[iso]; if (L.line === 'L2' && pin) { r.anchors = pin[r.shift]; left -= r.anchors; } else if (r.joints) free.push(r); }
    const tot = free.reduce((s, r) => s + r.joints, 0), share = free.map((r) => left * r.joints / tot); let given = 0;
    free.forEach((r, i) => { r.anchors = Math.floor(share[i]); given += r.anchors; });
    free.map((_r, i): [number, number] => [share[i] - Math.floor(share[i]), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left - given).forEach(([, i]) => free[i].anchors++);
    for (const r of rows) { delete r.first; out.push(r); }
  }
  return out;
}
export const repairCause = (line: string): string => CAUSE[line];

// Time log (Logbook, PLV mode): 24 h every day from mobilisation to the close-out, 2,424 h.
const LAY_H: Record<string, number> = { L1: 3960, L2: 5472, L3: 1848, L4: 3220 }; // tenths of an hour
export const LAY_HOURS: Record<string, number> = Object.fromEntries(Object.entries(LAY_H).map(([k, v]) => [k, v / 10]));
export const DOWNTIME: Array<[string, string, string, number]> = [
  ['AHT Tern anchors', 'spread vessel', 'S>CTS', 98], ['Tensioner', 'Contractor A', 'S>MDT', 62], ['Anchor winch', 'Contractor A', 'S>MDT', 41], ['Weather', 'weather', 'S>W', 39],
  ['Weld repair, Sub C', 'subcontractors', 'S>MDT', 36], ['Welding machines', 'Contractor A', 'S>MDT', 33], ['Line pipe late SH-04', 'Operator B', 'S>CS', 32], ['Others', 'Contractor A', 'S>MDT', 29],
  ['A&R winch', 'Contractor A', 'S>MDT', 28], ['NDT crawler', 'subcontractors', 'S>MDT', 24], ['Field joint coating', 'subcontractors', 'S>MDT', 19],
];
export function timeLog(): Array<{ day: number; code: string; h: number; line?: string; cause?: string; party?: string }> {
  const sh = shifts(), rows: Array<{ day: number; code: string; h: number; line?: string; cause?: string; party?: string }> = [], byDay = new Map<number, number>();
  const add = (day: number, code: string, h: number, extra: { line?: string; cause?: string; party?: string } = {}): void => {
    if (h <= 0) return;
    rows.push({ day, code, h: Math.round(h * 10) / 10, ...extra });
    byDay.set(day, Math.round(((byDay.get(day) || 0) + h) * 10) / 10);
  };
  const d0 = d('2025-10-03'), d1 = d('2026-01-11');
  add(d0, 'MOB', 0); for (let k = 0; k < 7; k++) add(d0 + k, 'MOB', 24); add(d0 + 7, 'MOB', 12);
  for (let k = 0; k < 4; k++) add(d1 - k, 'DEMOB', 24); add(d1 - 4, 'DEMOB', 12);
  const pins = new Map<number, Array<[string, number, string | null, string?]>>([[d('2025-11-27'), [['O>PL>PL', 22.4, 'L2'], ['S>MDT', 1.6, null, 'Tensioner']]], [d('2025-11-24'), [['S>CTS', 12, null, 'AHT Tern anchors']]], [d('2025-10-30'), [['S>W', 24, null, 'Weather']]]]);
  const used = new Map(DOWNTIME.map((c) => [c[0], 0]));
  for (const [day, list] of pins) for (const [code, h, line, cause] of list) { add(day, code, h, line ? { line } : { cause, party: DOWNTIME.find((c) => c[0] === cause)![1] }); if (cause) used.set(cause, used.get(cause)! + h); }
  // lay hours per line over its laying days; 24 Nov (12 h entanglement) and 27 Nov (pinned) take a fixed share
  const FIX = new Map([[d('2025-11-24'), 120]]);
  for (const L of LINES) {
    const days = [...new Set(sh.filter((r) => r.line === L.line && r.joints > 0).map((r) => r.day))].filter((x) => !(L.line === 'L2' && x === d('2025-11-27')));
    let total = LAY_H[L.line] - (L.line === 'L2' ? 224 : 0);
    for (const x of days.filter((x) => FIX.has(x))) { add(x, 'O>PL>PL', FIX.get(x)! / 10, { line: L.line }); total -= FIX.get(x)!; }
    const rest = days.filter((x) => !FIX.has(x)), base = Math.floor(total / rest.length);
    let extra = total - base * rest.length;
    for (const x of rest) { add(x, 'O>PL>PL', (base + (extra > 0 ? 1 : 0)) / 10, { line: L.line }); if (extra > 0) extra--; }
  }
  for (let x = d0; x <= d1; x++) {
    let free = Math.round((24 - (byDay.get(x) || 0)) * 10) / 10;
    for (const [cause, party, code, hours] of DOWNTIME) {
      if (free <= 0) break;
      const take = Math.min(free, Math.round((hours - used.get(cause)!) * 10) / 10);
      if (take > 0) { add(x, code, take, { cause, party }); used.set(cause, Math.round((used.get(cause)! + take) * 10) / 10); free = Math.round((free - take) * 10) / 10; }
    }
    if (free > 0) add(x, 'O>OPS', free);
  }
  return rows;
}
/** Per-joint rows of 27 Nov from the time log: 78 joints, cycle minutes around 18 */
export const jointCycles = (): Array<{ day: number; joint: number; min: number }> => Array.from({ length: 78 }, (_, i) => ({ day: d('2025-11-27'), joint: 775 + i, min: 18 + ((i * 7) % 9) - 4 }));

// KP Gantt rows of board 41 (the phases of each line)
type KpRowTuple = [string, string | null, string, string | null, number?, number?];
const CX_BASE: Record<string, number> = { L1: 1, L2: 2, L3: 4, L4: 5 };
export const ROWS = (
  [
    ['M-010', null, 'mob', 'Mob, 8-point anchor spread at PB-01'], ['M-020', null, 'pipe', 'SH-01 on deck, LPB-1, 520 jts'],
    ...([['L1', [3.61]], ['L2', [6.42, 9.88]], ['L3', [1.27]], ['L4', [2.15, 5.93]]] as Array<[string, number[]]>).flatMap(([line, cx]) => {
      const L = LINES.find((x) => x.line === line)!, cuts = [L.kpFrom, ...cx, L.kpTo], out: KpRowTuple[] = [[`${line}-010`, line, 'startup', 'Start-up head, initiation anchor', L.kpFrom]];
      for (let i = 0; i + 1 < cuts.length; i++) {
        out.push([`${line}-0${2 + i}0`, line, 'lay', null, cuts[i], cuts[i + 1]]);
        if (i + 2 < cuts.length) out.push([`CX-0${CX_BASE[line] + i}`, line, 'crossing', null, cuts[i + 1]]);
      }
      out.push([`${line}-090`, line, 'laydown', 'Lay-down head', L.kpTo]);
      return out;
    }),
    ['C-010', null, 'survey', 'Post-lay survey, all lines'], ['C-020', null, 'demob', 'Demob, anchors up, sail to base P1'],
  ] as KpRowTuple[]
).map(([id, line, kind, text, kpFrom, kpTo]) => ({ id, line, kind, text, kpFrom: kpFrom ?? null, kpTo: kpTo ?? null }));

export const shipments = () => [
  { id: 'SH-01', barge: 'LPB-1', line: 'L1', shipped: 520, rejected: 6, returned: 19, arrived: d('2025-10-08') as number | null, eta: [] as number[] },
  { id: 'SH-02', barge: 'LPB-2', line: 'L2', shipped: 590, rejected: 2, returned: 0, arrived: d('2025-11-01') as number | null, eta: [] as number[] },
  { id: 'SH-03', barge: 'LPB-3', line: 'L2', shipped: 340, rejected: 2, returned: 0, arrived: d('2025-11-18') as number | null, eta: [] as number[] },
  { id: 'SH-04', barge: 'LPB-1', line: 'L2', shipped: 180, rejected: 0, returned: 0, arrived: null as number | null, eta: [m('2025-11-27 06:00'), m('2025-11-30 16:00')] },
  { id: 'SH-05', barge: 'LPB-2', line: 'L3', shipped: 360, rejected: 0, returned: 0, arrived: null as number | null, eta: [m('2025-12-03 06:00')] },
  { id: 'SH-06', barge: 'LPB-3', line: 'L4', shipped: 420, rejected: 0, returned: 0, arrived: null as number | null, eta: [m('2025-12-12 06:00')] },
  { id: 'SH-07', barge: 'LPB-1', line: 'L4', shipped: 305, rejected: 0, returned: 0, arrived: null as number | null, eta: [m('2025-12-22 06:00')] },
];
/** Pipe tally of L1 and L2 at the 27 Nov cut-off: one row per pipe of SH-01..03 laid or on deck, rejected pipes listed apart */
export function pipes() {
  const sh = shifts().filter((r) => r.day * DAY < CUTOFF);
  const joints: Array<{ line: string; joint: number; pipe: string; heat: string; len: number; ship: string; bay: string; status: 'laid' | 'deck'; weld: string | null; dpr: string | number | null }> = [];
  const rejected: Array<{ pipe: string; heat: string; ship: string; why: string }> = [];
  const laidBy = new Map<string, LayShiftRow>();
  for (const L of ['L1', 'L2']) { let j = 0; for (const r of sh.filter((x) => x.line === L)) for (let k = 0; k < r.joints; k++) laidBy.set(L + ':' + (++j), r); }
  const add = (line: string, joint: number, ship: string, n: number, heatBase: number): void => {
    const r = laidBy.get(line + ':' + joint);
    joints.push({ line, joint, pipe: `${ship.replace('-', '')}-${String(n).padStart(4, '0')}`, heat: 'H-' + (heatBase + Math.floor(n / 10)), len: Math.round((12.23 - 0.006 * (((joint - 837) % 11 + 11) % 11)) * 1000) / 1000, ship, bay: 'B' + (1 + Math.floor((n - 1) / 60)), status: r ? 'laid' : 'deck', weld: r ? 'W' + String(joint).padStart(4, '0') : null, dpr: r ? (r.dpr ?? null) : null });
  };
  for (let j = 1; j <= 495; j++) add('L1', j, 'SH-01', j, 41600);
  for (let j = 1; j <= 588; j++) add('L2', j, 'SH-02', j, 41700);
  for (let j = 589; j <= 926; j++) add('L2', j, 'SH-03', j - 588, 41800);
  rejected.push({ pipe: 'SH03-R1', heat: 'H-41812', ship: 'SH-03', why: 'dent' }, { pipe: 'SH03-R2', heat: 'H-41825', ship: 'SH-03', why: 'bevel damage' });
  return { joints, rejected };
}

export const crossings = () => (
  [
    ['CX-01', 'L1', 3.61, 296, 'PB-01 export', '2 sleepers', 300, 318, '2025-10-24'], ['CX-02', 'L2', 6.42, 526, '16in gas line', 'sleepers + mattress', 300, 296, '2025-11-21'],
    ['CX-03', 'L2', 9.88, 810, 'power cable PC-2', '2 mattresses', 500, 512, '2025-11-27'], ['CX-04', 'L3', 1.27, 104, 'new SL-02', '2 sleepers', 300, 305, '2025-12-10'],
    ['CX-05', 'L4', 2.15, 176, 'new SL-01', '2 sleepers', 300, 322, '2025-12-22'], ['CX-06', 'L4', 5.93, 486, 'PB-05 export', '3 sleepers', 300, 310, '2025-12-29'],
  ] as Array<[string, string, number, number, string, string, number, number, string]>
).map(([id, line, kpDesign, joint, asset, protection, sepDesign, sepLaid, date]) => ({ id, line, kpDesign, joint, asset, protection, sepDesign, sepLaid, day: d(date), sub: protection.includes('mattress') && !protection.includes('sleeper') ? 'MATTRESS' : 'SLEEPER' }));
export const NCR_NEXT = 7;
export const arEvents = () => (
  [
    ['AR-01', 'L1', 231, 'weather, Hs 2.6 m', '2025-10-21 14:20', '2025-10-22 16:50', 'W'], ['AR-02', 'L2', 220, 'tensioner 2', '2025-11-13 03:10', '2025-11-13 17:10', 'MDT'],
    ['AR-03', 'L2', 926, 'no pipe, SH-04', '2025-11-29 10:05', '2025-11-30 17:41', 'CS'], ['AR-04', 'L4', 379, 'buckle alarm', '2025-12-26 08:40', '2025-12-26 18:10', 'MDT'],
  ] as Array<[string, string, number, string, string, string, string]>
).map(([id, line, joint, reason, abandon, recover, code]) => ({ id, line, joint, reason, abandon: m(abandon), recover: m(recover), code, critical: code !== 'CS' }));
export const heads = () => (
  [
    ['start', 'L1', 'PB-01', 'riser R-01 · S-01A', -4, 1.2, '2025-10-11', 'CoA-014'], ['end', 'L1', 'PB-02', 'riser R-02 · S-01B', 7, 1.8, '2025-11-03', 'CoA-019'],
    ['start', 'L2', 'PB-02', 'riser R-03 · S-02A', 3, 0.8, '2025-11-04', 'CoA-020'], ['end', 'L2', 'PB-04', 'riser R-04 · S-02B', 7, 2.4, '2025-12-05', 'CoA-027'],
    ['start', 'L3', 'PB-04', 'riser R-05 · S-03A', -2, 1.5, '2025-12-06', 'CoA-028'], ['end', 'L3', 'PB-05', 'S-03B metrology', 12, 3.1, '2025-12-17', 'CoA-031'],
    ['start', 'L4', 'PB-05', 'riser R-07 · S-04A', 1, 0.6, '2025-12-18', 'CoA-032'], ['end', 'L4', 'PB-06', 'riser R-08 · S-04B', -5, 2, '2026-01-06', 'CoA-036'],
  ] as Array<[string, string, string, string, number, number, string, string]>
).map(([end, line, at, iface, along, across, date, coa]) => ({ end, line, at, iface, spool: iface.match(/S-\d\d[AB]/)![0], wpk: 'Post_Installed_Riser', along, across, day: d(date), coa }));
export const deliverables = () => (
  [
    ['Tally / weld book', 'issued'], ['NDT and AUT records', 'issued'], ['Field joint coating records', 'issued'], ['A&R records', 'issued'], ['Touchdown monitoring', 'issued'], ['Start-up / lay-down head records', 'issued'],
    ['As-laid survey', 'due', '2026-01-25'], ['CX-02 crossing report', 'due', null], ['Hydrotest interface', 'due', null],
  ] as Array<[string, string, (string | null)?]>
).map(([name, status, due]) => ({ name, status, due: due ? d(due) : null }));
export const punch = () => [
  ...Array.from({ length: 9 }, (_, i) => ({ id: 'PL-' + String(i + 1).padStart(2, '0'), cls: i < 3 ? 'A' : 'B', text: `Closed item ${i + 1}`, open: false })),
  { id: 'PL-10', cls: 'A', text: 'CX-02 separation 296 mm, NCR-07 concession', open: true }, { id: 'PL-11', cls: 'B', text: 'L3 end head out of box, S-03B metrology', open: true },
  { id: 'PL-12', cls: 'B', text: 'CX-03 mattress edge debris, ROV as-left', open: true },
];
export const gates = () => [
  { line: 'L3', kind: 'CoA', ref: 'L3 initiation CoA', party: 'Surveyor D', state: 'open', due: d('2025-12-04') },
  { line: 'L3', kind: 'RFI', ref: 'L3 Ready For Installation', party: 'Operator B', state: 'open', due: d('2025-12-04') },
  { line: 'L4', kind: 'CoA', ref: 'L4 initiation CoA', party: 'Surveyor D', state: 'open', due: d('2025-12-15') },
  { line: 'L2', kind: 'CoA', ref: 'L2 initiation CoA', party: 'Surveyor D', state: 'closed', due: d('2025-11-03') },
];
// Kept forecasts of the earlier cut-offs (each with the 7-day rate it used); 27 Nov is computed
export const FORECASTS = ([['2025-10-31', 25.7, '2026-02-01'], ['2025-11-14', 25.1, '2026-02-04'], ['2025-12-12', 33.7, '2026-01-09'], ['2025-12-27', 52.4, '2026-01-02']] as Array<[string, number, string]>).map(([at, rate, end]) => ({ at: d(at), rate, end: d(end) }));
export const signatures = () => [
  { role: 'Planner', party: 'Contractor A', at: m('2026-01-11 21:40'), method: 'PAdES' }, { role: 'OCM', party: 'Contractor A', at: m('2026-01-11 22:05'), method: 'PAdES' },
  { role: 'CSR', party: 'Operator B', at: m('2026-01-12 08:15'), method: 'PAdES' },
];

// Baseline at 60 j/d from 09 Oct 06:00 in the order L1 L4 L2 L3 (start-up 18 h, crossing 12 h, lay-down 18 h, line change 24 h)
export const BASE_ORDER = ['L1', 'L4', 'L2', 'L3'];
export function baseline() {
  const ev: Array<{ line: string; kind: string; at?: number; t0?: number; t1?: number; joints?: number }> = [], cx = crossings(); let t = m('2025-10-09 06:00');
  BASE_ORDER.forEach((line, k) => {
    const L = LINES.find((x) => x.line === line)!, cuts = [0, ...cx.filter((c) => c.line === line).map((c) => Math.round(c.kpDesign * 1000 / JOINT)), L.joints];
    if (k) t += 24 * 60;
    t += 18 * 60; ev.push({ line, kind: 'startup', at: t });
    cx.filter((c) => c.line === line).forEach((_c, i) => { const n = cuts[i + 1] - cuts[i]; ev.push({ line, kind: 'lay', t0: t, t1: t + n / 60 * DAY, joints: n }); t += n / 60 * DAY + 12 * 60; ev.push({ line, kind: 'crossing', at: t }); });
    const n = L.joints - cuts[cuts.length - 2]; ev.push({ line, kind: 'lay', t0: t, t1: t + n / 60 * DAY, joints: n }); t += n / 60 * DAY + 18 * 60; ev.push({ line, kind: 'laydown', at: t });
  });
  for (const L of LINES) ev.push({ line: L.line, kind: 'survey', at: m('2025-12-07') });
  return { events: ev, end: t };
}
/** Actual events: heads, crossings, lay shift rows, post-lay survey 09 Jan 24:00 */
export function actual() {
  const ev: Array<{ line: string; kind: string; at?: number; t0?: number; t1?: number; joints?: number }> = [];
  for (const h of heads()) ev.push({ line: h.line, kind: h.end === 'start' ? 'startup' : 'laydown', at: (h.day + 1) * DAY });
  for (const c of crossings()) ev.push({ line: c.line, kind: 'crossing', at: (c.day + 1) * DAY });
  for (const r of shifts()) if (r.joints) ev.push({ line: r.line, kind: 'lay', t0: r.day * DAY + r.shift * 720, t1: r.day * DAY + r.shift * 720 + 720, joints: r.joints });
  for (const L of LINES) ev.push({ line: L.line, kind: 'survey', at: m('2026-01-10') });
  return ev;
}
export const BASELINE_END = d('2025-12-03'), ACTUAL_END = d('2026-01-06');
