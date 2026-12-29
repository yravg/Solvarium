// PLV book, Lay Log and the Logbook in PLV mode (canvas row 9, board 42, cards XLG-85..88). Pure; days are day numbers, moments minutes.
// Shift row: { line, day, shift: 0 (00-12) | 1 (12-24), joints, repairs: [joint no], anchors, dpr }. Welded = laid = joints, NDT shots =
// joints + repairs (each repair is re-shot), field joints coated = joints. Brought forward, to date and balance are always derived.
//   layLog        XLG-85 per line and shift: KP from / to and metres from the line's joint length, b/f at the window start, day total vs plan
//   closeOut      XLG-86 per line and total: laid, balance, lay days (lay hours / 24), joints per lay day, repairs, repair rate against a
//                 threshold (2.5 % unless the book sets one), NDT, FJC, anchor moves, peak day
//   dayRate       XLG-87 joints of a day against plan and target, production hours (O > PL > PL rows), joints per hour, median joint cycle
//   postShift / lineQty / STANDBY  XLG-88 a 0-joint shift needs a standby code W / CS / CTS / MDT; line quantity is versioned by date
import { round } from './fieldTime.ts';
import { requireAnalysisWasm, wasmPlvLayLog, wasmPlvCloseOut, wasmPlvDayRate } from '../../engine/analysisWasmBridge.ts';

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
    const wr = requireAnalysisWasm('layLog', wasmPlvLayLog(days, shs, jts, reps, jointLen, from, to, plan), new Float64Array(5));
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
  return { bf: { joints: 0, kp: 0 }, rows: [], toDate: { joints: 0, kp: 0 } };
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
    const wr = requireAnalysisWasm('closeOut', wasmPlvCloseOut(lJoints, lLen, lHours, sLine, sDay, sJoints, sReps, sAnc, threshold), new Float64Array((lines.length + 1) * 13 + 1));
    const unpack = (id: string, o: number): CloseOutRow => ({
      line: id, joints: wr[o], metres: wr[o + 1], laid: wr[o + 2], balance: wr[o + 3], layDays: wr[o + 4], perDay: wr[o + 5],
      repairs: wr[o + 6], repairRate: wr[o + 7], red: wr[o + 8] !== 0, ndt: wr[o + 9], fjc: wr[o + 10], anchors: wr[o + 11], peak: wr[o + 12],
    });
    const per = lines.map((L, i) => unpack(L.line, i * 13));
    const totOff = lines.length * 13;
    return { rows: per, total: { ...unpack('Total', totOff), km: wr[totOff + 13] }, threshold };
  }
  return { rows: [], total: { line: 'Total', joints: 0, metres: 0, laid: 0, balance: 0, layDays: 0, perDay: 0, repairs: 0, repairRate: 0, red: false, ndt: 0, fjc: 0, anchors: 0, peak: 0, km: 0 }, threshold };
}
/** repairs of one line [{ joint, cause, dpr }] */
export const repairList = (shifts: LayShiftRow[], line: string, cause: string) =>
  shifts.filter((s) => s.line === line).sort(ord).flatMap((s) => s.repairs.map((j) => ({ joint: j, cause, dpr: s.dpr })));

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
  const wr = requireAnalysisWasm('dayRate', wasmPlvDayRate(sDays, sJoints, lDays, lIsPl, lH, cDays, cMins, day | 0, plan, target), new Float64Array([0, 0, 0, 0, Number.NaN, Number.NaN, 0]));
  return { day, joints: wr[0], ofPlan: wr[1], ofTarget: wr[2], prodH: wr[3], perHour: Number.isNaN(wr[4]) ? null : wr[4], cycleMedian: Number.isNaN(wr[5]) ? null : wr[5], cycleRows: wr[6] };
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
