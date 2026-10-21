// PLV book, Lay Log and the Logbook in PLV mode (canvas row 9, board 42, cards XLG-85..88). Pure; days are day numbers, moments minutes.
// Shift row: { line, day, shift: 0 (00-12) | 1 (12-24), joints, repairs: [joint no], anchors, dpr }. Welded = laid = joints, NDT shots =
// joints + repairs (each repair is re-shot), field joints coated = joints. Brought forward, to date and balance are always derived.
//   layLog        XLG-85 per line and shift: KP from / to and metres from the line's joint length, b/f at the window start, day total vs plan
//   closeOut      XLG-86 per line and total: laid, balance, lay days (lay hours / 24), joints per lay day, repairs, repair rate against a
//                 threshold (2.5 % unless the book sets one), NDT, FJC, anchor moves, peak day
//   dayRate       XLG-87 joints of a day against plan and target, production hours (O > PL > PL rows), joints per hour, median joint cycle
//   postShift / lineQty / STANDBY  XLG-88 a 0-joint shift needs a standby code W / CS / CTS / MDT; line quantity is versioned by date
import { round } from './fieldTime.js';

export const STANDBY = { W: 'weather', CS: 'client standby', CTS: 'contractor standby', MDT: 'mechanical downtime' };
export const REPAIR_LIMIT = 2.5;
const SHIFT = ['00-12', '12-24'];
const ord = (a, b) => a.day - b.day || a.shift - b.shift;

/** { shifts, line, jointLen, from, to, plan } -> { bf, rows, toDate } for the days [from, to] of one line */
export function layLog({ shifts, line, jointLen, from = -Infinity, to = Infinity, plan = 60 }) {
  const all = shifts.filter(s => s.line === line).sort(ord), kp = (j) => round(j * jointLen / 1000, 3);
  let jt = all.filter(s => s.day < from).reduce((a, s) => a + s.joints, 0);
  const bf = { joints: jt, kp: kp(jt) }, rows = [];
  for (const s of all.filter(s => s.day >= from && s.day <= to)) {
    const r = { ...s, shiftLabel: SHIFT[s.shift], kpFrom: kp(jt), kpTo: kp(jt + s.joints), welded: s.joints, laid: s.joints, metres: round(s.joints * jointLen, 1), rep: s.repairs.length, ndt: s.joints + s.repairs.length, fjc: s.joints };
    jt += s.joints;
    if (s.shift === 1) { const day = all.filter(x => x.day === s.day).reduce((a, x) => a + x.joints, 0); r.dayJoints = day; r.vsPlan = round(100 * day / plan); }
    rows.push(r);
  }
  return { bf, rows, toDate: { joints: jt, kp: kp(jt) } };
}

/** { lines, shifts, layHours: { line: h }, threshold } -> rows per line and the total */
export function closeOut({ lines, shifts, layHours, threshold = REPAIR_LIMIT }) {
  const row = (id, Ls, sh, hours) => {
    const joints = Ls.reduce((a, L) => a + L.joints, 0), laid = sh.reduce((a, s) => a + s.joints, 0), rep = sh.reduce((a, s) => a + s.repairs.length, 0);
    const days = new Map(); for (const s of sh) days.set(s.line + ':' + s.day, (days.get(s.line + ':' + s.day) || 0) + s.joints);
    const layD = hours / 24, rate = joints ? 100 * rep / joints : 0;
    return {
      line: id, joints, metres: round(Ls.reduce((a, L) => a + L.joints * L.jointLen, 0)), laid, balance: joints - laid, layDays: round(layD, 1), perDay: layD ? round(laid / layD) : 0,
      repairs: rep, repairRate: round(rate, 1), red: rate > threshold, ndt: laid + rep, fjc: laid, anchors: sh.reduce((a, s) => a + s.anchors, 0), peak: Math.max(0, ...days.values()),
    };
  };
  const per = lines.map(L => row(L.line, [L], shifts.filter(s => s.line === L.line), layHours[L.line]));
  return { rows: per, total: { ...row('Total', lines, shifts, lines.reduce((a, L) => a + layHours[L.line], 0)), km: round(lines.reduce((a, L) => a + L.joints * L.jointLen, 0) / 1000, 2) }, threshold };
}
/** repairs of one line [{ joint, cause, dpr }] */
export const repairList = (shifts, line, cause) => shifts.filter(s => s.line === line).sort(ord).flatMap(s => s.repairs.map(j => ({ joint: j, cause, dpr: s.dpr })));

const median = (xs) => { const a = [...xs].sort((p, q) => p - q), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
/** { shifts, line, day, plan, target, timeLog: [{ day, code, h, line }], cycles: [{ day, min }] } -> the lay rate panel of a day */
export function dayRate({ shifts, line, day, plan = 60, target = 80, timeLog = [], cycles = [] }) {
  const joints = shifts.filter(s => s.line === line && s.day === day).reduce((a, s) => a + s.joints, 0);
  const prodH = round(timeLog.filter(r => r.day === day && r.code === 'O>PL>PL' && (!r.line || r.line === line)).reduce((a, r) => a + r.h, 0), 1);
  const c = cycles.filter(x => x.day === day).map(x => x.min);
  return { day, joints, ofPlan: round(100 * joints / plan), ofTarget: round(100 * joints / target), prodH, perHour: prodH ? round(joints / prodH, 2) : null, cycleMedian: median(c), cycleRows: c.length };
}

/** a shift with 0 joints posts only with a standby code */
export function postShift(row, code) {
  if (row.joints > 0) return { posted: true, row };
  if (!code || !STANDBY[code]) return { posted: false, why: '0 joints: pick a standby code', options: Object.keys(STANDBY) };
  return { posted: true, row: { ...row, standby: code } };
}
/** the line quantity in force on a day: qty [{ from, joints, note }] sorted by from, else the line's joints */
export function lineQty(L, day) {
  const q = (L.qty || []).filter(x => x.from <= day).sort((a, b) => a.from - b.from).pop();
  return q ? q.joints : L.joints;
}
