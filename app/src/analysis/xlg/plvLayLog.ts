// PLV book, Lay Log and the Logbook in PLV mode (canvas row 9, board 42, cards XLG-85..88). Pure; days are day numbers, moments minutes.
// Shift row: { line, day, shift: 0 (00-12) | 1 (12-24), joints, repairs: [joint no], anchors, dpr }. Welded = laid = joints, NDT shots =
// joints + repairs (each repair is re-shot), field joints coated = joints. Brought forward, to date and balance are always derived.
//   layLog        XLG-85 per line and shift: KP from / to and metres from the line's joint length, b/f at the window start, day total vs plan
//   closeOut      XLG-86 per line and total: laid, balance, lay days (lay hours / 24), joints per lay day, repairs, repair rate against a
//                 threshold (2.5 % unless the book sets one), NDT, FJC, anchor moves, peak day
//   dayRate       XLG-87 joints of a day against plan and target, production hours (O > PL > PL rows), joints per hour, median joint cycle
//   postShift / lineQty / STANDBY  XLG-88 a 0-joint shift needs a standby code W / CS / CTS / MDT; line quantity is versioned by date
import { round } from './fieldTime.ts';
import { wasmPlvLayLog, wasmPlvCloseOut, wasmPlvDayRate } from '../../engine/analysisWasmBridge.ts';

export type StandbyCode = 'W' | 'CS' | 'CTS' | 'MDT';

export interface LayShiftRow {
  line: string;
  day: number;
  shift: 0 | 1;
  joints: number;
  repairs: Array<string | number>;
  anchors: number;
  dpr?: string | number;
  standby?: StandbyCode;
  [k: string]: unknown;
}

export interface LayLogRow extends LayShiftRow {
  shiftLabel: string;
  kpFrom: number;
  kpTo: number;
  welded: number;
  laid: number;
  metres: number;
  rep: number;
  ndt: number;
  fjc: number;
  dayJoints?: number;
  vsPlan?: number;
}

export interface LayLineSpec {
  line: string;
  joints: number;
  jointLen: number;
  qty?: Array<{ from: number; joints: number; note?: string }>;
}

export interface CloseOutRow {
  line: string;
  joints: number;
  metres: number;
  laid: number;
  balance: number;
  layDays: number;
  perDay: number;
  repairs: number;
  repairRate: number;
  red: boolean;
  ndt: number;
  fjc: number;
  anchors: number;
  peak: number;
}

export const STANDBY: Record<StandbyCode, string> = { W: 'weather', CS: 'client standby', CTS: 'contractor standby', MDT: 'mechanical downtime' };
export const REPAIR_LIMIT = 2.5;
const SHIFT = ['00-12', '12-24'];
const ord = (a: LayShiftRow, b: LayShiftRow): number => a.day - b.day || a.shift - b.shift;

/** { shifts, line, jointLen, from, to, plan } -> { bf, rows, toDate } for the days [from, to] of one line */
export function layLog({ shifts, line, jointLen, from = -Infinity, to = Infinity, plan = 60 }: { shifts: LayShiftRow[]; line: string; jointLen: number; from?: number; to?: number; plan?: number }) {
  const lineShifts = shifts.filter((s) => s.line === line);
  if (lineShifts.length) {
    const days = new Int32Array(lineShifts.length);
    const shs = new Uint8Array(lineShifts.length);
    const jts = new Float64Array(lineShifts.length);
    const reps = new Uint32Array(lineShifts.length);
    for (let i = 0; i < lineShifts.length; i++) {
      days[i] = lineShifts[i].day | 0; shs[i] = lineShifts[i].shift; jts[i] = lineShifts[i].joints; reps[i] = lineShifts[i].repairs.length;
    }
    const wr = wasmPlvLayLog(days, shs, jts, reps, jointLen, from, to, plan);
    if (wr) {
      const nRows = wr[4] | 0;
      const rows: LayLogRow[] = [];
      for (let k = 0; k < nRows; k++) {
        const o = 5 + k * 7;
        const s = lineShifts[wr[o] | 0];
        const r: LayLogRow = { ...s, shiftLabel: SHIFT[s.shift], kpFrom: wr[o + 1], kpTo: wr[o + 2], welded: s.joints, laid: s.joints, metres: wr[o + 3], rep: s.repairs.length, ndt: wr[o + 4], fjc: s.joints };
        if (!Number.isNaN(wr[o + 5])) { r.dayJoints = wr[o + 5]; r.vsPlan = wr[o + 6]; }
        rows.push(r);
      }
      return { bf: { joints: wr[0], kp: wr[1] }, rows, toDate: { joints: wr[2], kp: wr[3] } };
    }
  }
  const all = lineShifts.sort(ord), kp = (j: number): number => round(j * jointLen / 1000, 3);
  let jt = all.filter((s) => s.day < from).reduce((a, s) => a + s.joints, 0);
  const bf = { joints: jt, kp: kp(jt) }, rows: LayLogRow[] = [];
  for (const s of all.filter((s) => s.day >= from && s.day <= to)) {
    const r: LayLogRow = { ...s, shiftLabel: SHIFT[s.shift], kpFrom: kp(jt), kpTo: kp(jt + s.joints), welded: s.joints, laid: s.joints, metres: round(s.joints * jointLen, 1), rep: s.repairs.length, ndt: s.joints + s.repairs.length, fjc: s.joints };
    jt += s.joints;
    if (s.shift === 1) { const day = all.filter((x) => x.day === s.day).reduce((a, x) => a + x.joints, 0); r.dayJoints = day; r.vsPlan = round(100 * day / plan); }
    rows.push(r);
  }
  return { bf, rows, toDate: { joints: jt, kp: kp(jt) } };
}

/** { lines, shifts, layHours: { line: h }, threshold } -> rows per line and the total */
export function closeOut({ lines, shifts, layHours, threshold = REPAIR_LIMIT }: { lines: LayLineSpec[]; shifts: LayShiftRow[]; layHours: Record<string, number>; threshold?: number }) {
  if (lines.length) {
    const lineIdx = new Map(lines.map((L, i) => [L.line, i]));
    const lJoints = new Float64Array(lines.length);
    const lLen = new Float64Array(lines.length);
    const lHours = new Float64Array(lines.length);
    for (let i = 0; i < lines.length; i++) { lJoints[i] = lines[i].joints; lLen[i] = lines[i].jointLen; lHours[i] = layHours[lines[i].line]; }
    const sLine = new Uint32Array(shifts.length);
    const sDay = new Int32Array(shifts.length);
    const sJoints = new Float64Array(shifts.length);
    const sReps = new Uint32Array(shifts.length);
    const sAnc = new Float64Array(shifts.length);
    let nextExtra = lines.length;
    const extraMap = new Map<string, number>();
    for (let i = 0; i < shifts.length; i++) {
      const sh = shifts[i];
      let lid = lineIdx.get(sh.line);
      if (lid === undefined) { lid = extraMap.get(sh.line); if (lid === undefined) { lid = nextExtra++; extraMap.set(sh.line, lid); } }
      sLine[i] = lid; sDay[i] = sh.day | 0; sJoints[i] = sh.joints; sReps[i] = sh.repairs.length; sAnc[i] = sh.anchors;
    }
    const wr = wasmPlvCloseOut(lJoints, lLen, lHours, sLine, sDay, sJoints, sReps, sAnc, threshold);
    if (wr) {
      const unpack = (id: string, o: number): CloseOutRow => ({
        line: id, joints: wr[o], metres: wr[o + 1], laid: wr[o + 2], balance: wr[o + 3], layDays: wr[o + 4], perDay: wr[o + 5],
        repairs: wr[o + 6], repairRate: wr[o + 7], red: wr[o + 8] !== 0, ndt: wr[o + 9], fjc: wr[o + 10], anchors: wr[o + 11], peak: wr[o + 12],
      });
      const per = lines.map((L, i) => unpack(L.line, i * 13));
      const totOff = lines.length * 13;
      return { rows: per, total: { ...unpack('Total', totOff), km: wr[totOff + 13] }, threshold };
    }
  }
  const row = (id: string, Ls: LayLineSpec[], sh: LayShiftRow[], hours: number): CloseOutRow => {
    const joints = Ls.reduce((a, L) => a + L.joints, 0), laid = sh.reduce((a, s) => a + s.joints, 0), rep = sh.reduce((a, s) => a + s.repairs.length, 0);
    const days = new Map<string, number>(); for (const s of sh) days.set(s.line + ':' + s.day, (days.get(s.line + ':' + s.day) || 0) + s.joints);
    const layD = hours / 24, rate = joints ? 100 * rep / joints : 0;
    return {
      line: id, joints, metres: round(Ls.reduce((a, L) => a + L.joints * L.jointLen, 0)), laid, balance: joints - laid, layDays: round(layD, 1), perDay: layD ? round(laid / layD) : 0,
      repairs: rep, repairRate: round(rate, 1), red: rate > threshold, ndt: laid + rep, fjc: laid, anchors: sh.reduce((a, s) => a + s.anchors, 0), peak: Math.max(0, ...days.values()),
    };
  };
  const per = lines.map((L) => row(L.line, [L], shifts.filter((s) => s.line === L.line), layHours[L.line]));
  return { rows: per, total: { ...row('Total', lines, shifts, lines.reduce((a, L) => a + layHours[L.line], 0)), km: round(lines.reduce((a, L) => a + L.joints * L.jointLen, 0) / 1000, 2) }, threshold };
}
/** repairs of one line [{ joint, cause, dpr }] */
export const repairList = (shifts: LayShiftRow[], line: string, cause: string) =>
  shifts.filter((s) => s.line === line).sort(ord).flatMap((s) => s.repairs.map((j) => ({ joint: j, cause, dpr: s.dpr })));

const median = (xs: number[]): number | null => { const a = [...xs].sort((p, q) => p - q), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
/** { shifts, line, day, plan, target, timeLog: [{ day, code, h, line }], cycles: [{ day, min }] } -> the lay rate panel of a day */
export function dayRate({ shifts, line, day, plan = 60, target = 80, timeLog = [], cycles = [] }: { shifts: LayShiftRow[]; line: string; day: number; plan?: number; target?: number; timeLog?: Array<{ day: number; code: string; h: number; line?: string }>; cycles?: Array<{ day: number; min: number }> }) {
  const lineShifts = shifts.filter((s) => s.line === line);
  const sDays = new Int32Array(lineShifts.length);
  const sJoints = new Float64Array(lineShifts.length);
  for (let i = 0; i < lineShifts.length; i++) { sDays[i] = lineShifts[i].day | 0; sJoints[i] = lineShifts[i].joints; }
  const lDays = new Int32Array(timeLog.length);
  const lIsPl = new Uint8Array(timeLog.length);
  const lH = new Float64Array(timeLog.length);
  for (let i = 0; i < timeLog.length; i++) { lDays[i] = timeLog[i].day | 0; lIsPl[i] = timeLog[i].code === 'O>PL>PL' && (!timeLog[i].line || timeLog[i].line === line) ? 1 : 0; lH[i] = timeLog[i].h; }
  const cDays = new Int32Array(cycles.length);
  const cMins = new Float64Array(cycles.length);
  for (let i = 0; i < cycles.length; i++) { cDays[i] = cycles[i].day | 0; cMins[i] = cycles[i].min; }
  const wr = wasmPlvDayRate(sDays, sJoints, lDays, lIsPl, lH, cDays, cMins, day | 0, plan, target);
  if (wr) {
    return { day, joints: wr[0], ofPlan: wr[1], ofTarget: wr[2], prodH: wr[3], perHour: Number.isNaN(wr[4]) ? null : wr[4], cycleMedian: Number.isNaN(wr[5]) ? null : wr[5], cycleRows: wr[6] };
  }
  const joints = lineShifts.filter((s) => s.day === day).reduce((a, s) => a + s.joints, 0);
  const prodH = round(timeLog.filter((r) => r.day === day && r.code === 'O>PL>PL' && (!r.line || r.line === line)).reduce((a, r) => a + r.h, 0), 1);
  const c = cycles.filter((x) => x.day === day).map((x) => x.min);
  return { day, joints, ofPlan: round(100 * joints / plan), ofTarget: round(100 * joints / target), prodH, perHour: prodH ? round(joints / prodH, 2) : null, cycleMedian: median(c), cycleRows: c.length };
}

/** a shift with 0 joints posts only with a standby code */
export function postShift<T extends Record<string, any>>(row: T, code?: string): { posted: true; row: T & { standby?: StandbyCode } } | { posted: false; why: string; options: StandbyCode[] } {
  if ((Number(row.joints) || 0) > 0) return { posted: true, row };
  if (!code || !(code in STANDBY)) return { posted: false, why: '0 joints: pick a standby code', options: Object.keys(STANDBY) as StandbyCode[] };
  return { posted: true, row: { ...row, standby: code as StandbyCode } };
}
/** the line quantity in force on a day: qty [{ from, joints, note }] sorted by from, else the line's joints */
export function lineQty(L: Pick<LayLineSpec, 'joints' | 'qty'>, day: number): number {
  const q = (L.qty || []).filter((x) => x.from <= day).sort((a, b) => a.from - b.from).pop();
  return q ? q.joints : L.joints;
}
