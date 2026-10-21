// XLG-153..156 PLV profile of the report standard (board 59): section 5 of a pipelay vessel's DPR. Pure; lengths as integer metres or
// decimetres (joint length 12.2 m = 122 dm, stored once per line), rates half up, so JS and Rust agree.
// production({ line, laidBefore, shifts, log }, { jointDm }) -> per shift and day: joints (the only typed value), metres = joints x joint length,
//   KP from / to = laid joints x joint length (start-up at KP 0), productive h from the OP.LAY rows inside the shift, joints per hour.
//   shifts: [{ shift: '06-18'|'18-06', joints, fjc, ndt, accepted, repairs }]; log: the DPR time log (stdCore).
// lineQuantity(versions, laid, { jointDm }) -> per line the latest version (with its change note), km, laid, balance, repair rate, lay days and
//   joints per lay day from the OP.LAY minutes. versions: [{ line, size, joints, note }] oldest first; laid: { line: { joints, repairs, layMin } }.
// balanceDays(balance, avg7, cutoff) -> days to go at the 7-day average and the forecast day. repairRate(repairs, welded) -> % to 0.1.
// specialOps(ops) -> ops with their type checked and the A&R hours (abandon to recover). ops: [{ type, id, kp, line, status, abandon, recover, detail }]
// anchorPattern(anchors, log) -> the 8 anchors with the runs read from the OP.ANCH.<anchor> rows (party = the AHT), nothing typed.
// bdTotals(log) -> breakdown hours per PLB sub-code under the common class BD, total, unknown sub-codes.
// plvKpis({ versions, laid, log, calendarH, dayJoints }) -> joints per lay day per line, peak, km per lay day, repair rate, downtime and weather %.
// heronPrints(log) -> one record, two prints: the Operator layout (class name, hours) and the coded table (Code > WPK > SubCode); same total.
import { atMoment, isoOf } from './fieldUtil.js';
import { classRollup, DOWNTIME_CLASSES, CLASSES, opMinutes, parseCode, rowMin } from './stdCore.js';

const rdiv = (a, b) => Math.floor((2 * a + b) / (2 * b));
const m10 = (dm) => rdiv(dm, 10); // decimetres -> metres, half up
const SHIFTS = { '06-18': [0, 720], '18-06': [720, 1440] };

export function production({ line, laidBefore, shifts, log = [] }, { jointDm = 122 } = {}) {
  let laid = laidBefore;
  const rows = shifts.map(s => {
    const [a, b] = SHIFTS[s.shift] || [0, 1440], min = opMinutes(log.filter(r => !r.line || r.line === line), 'OP.LAY', { fromMin: a, toMin: b });
    const from = m10(laid * jointDm); laid += s.joints;
    return { line, shift: s.shift, joints: s.joints, metres: s.joints * jointDm / 10, kpFrom: from / 1000, kpTo: m10(laid * jointDm) / 1000,
      prodH: Math.round(min / 6) / 10, jph: min ? rdiv(s.joints * 600, min) / 10 : 0, fjc: s.fjc, ndt: s.ndt, accepted: s.accepted, repairs: s.repairs };
  });
  const sum = (k) => rows.reduce((x, r) => x + r[k], 0), joints = sum('joints'), min = rows.reduce((x, r) => x + Math.round(r.prodH * 60), 0);
  return { rows, day: { joints, metres: joints * jointDm / 10, kpFrom: rows.length ? rows[0].kpFrom : null, kpTo: rows.length ? rows[rows.length - 1].kpTo : null,
    prodH: Math.round(min / 6) / 10, jph: min ? rdiv(joints * 600, min) / 10 : 0, fjc: sum('fjc'), ndt: sum('ndt'), accepted: sum('accepted'), repairs: sum('repairs') } };
}

export const repairRate = (repairs, welded) => (welded ? rdiv(repairs * 1000, welded) / 10 : 0);
export function lineQuantity(versions, laid = {}, { jointDm = 122 } = {}) {
  const latest = new Map(), history = new Map();
  for (const v of versions) { latest.set(v.line, v); history.set(v.line, [...(history.get(v.line) || []), v.joints]); }
  const rows = [...latest.values()].map(v => {
    const l = laid[v.line] || { joints: 0, repairs: 0, layMin: 0 };
    return { line: v.line, size: v.size, joints: v.joints, versions: history.get(v.line), note: v.note || '', km: m10(v.joints * jointDm) / 1000,
      laid: l.joints, laidKm: m10(l.joints * jointDm) / 1000, balance: v.joints - l.joints, repairs: l.repairs, rate: l.joints ? repairRate(l.repairs, l.joints) : null,
      layDays: Math.round(l.layMin / 144) / 10, perDay: l.layMin ? rdiv(l.joints * 1440, l.layMin) : null };
  });
  const s = (k) => rows.reduce((x, r) => x + r[k], 0), joints = s('joints'), laidJ = s('laid');
  return { rows, total: { joints, km: m10(joints * jointDm) / 1000, laid: laidJ, laidKm: m10(laidJ * jointDm) / 1000, balance: s('balance'), repairs: s('repairs'),
    rate: repairRate(s('repairs'), laidJ), laidPct: joints ? rdiv(laidJ * 100, joints) : 0 } };
}

export function balanceDays(balance, avg7, cutoff) {
  if (!(avg7 > 0)) return { days: null, forecast: null };
  const t = atMoment(cutoff) + Math.round(balance / avg7 * 1440);
  return { days: Math.round(balance / avg7 * 10) / 10, forecast: isoOf(Math.floor(t / 1440)) };
}

export const SPECIAL_TYPES = ['start-up', 'A&R', 'crossing', 'lay-down', 'riser'];
export function specialOps(ops) {
  return ops.map(o => {
    const a = atMoment(o.abandon), r = atMoment(o.recover);
    return { ...o, known: SPECIAL_TYPES.includes(o.type), hours: o.type === 'A&R' && a != null && r != null ? Math.round((r - a) / 6) / 10 : null };
  });
}

export function anchorPattern(anchors, log) {
  const runs = log.map(r => ({ r, p: parseCode(r.code) })).filter(x => x.p && x.p.cls === 'OP' && x.p.op === 'ANCH')
    .map(({ r, p }) => ({ anchor: p.sub, by: r.party || '', at: r.from, min: rowMin(r) }));
  return anchors.map(a => { const run = runs.filter(x => x.anchor === a.id); return { ...a, runs: run, status: run.length ? 're-run' : 'deployed' }; });
}

export const BD_SUBCODES = { ANCH: 'anchor winch', TENS: 'tensioner', AR: 'A&R winch', CONV: 'conveyor', WELD: 'welding', NDT: 'crawler', FJC: 'coating', REP: 'weld repair' };
export function bdTotals(log) {
  const min = {}, unknown = [];
  let total = 0;
  for (const r of log) {
    const p = parseCode(r.code);
    if (!p || p.cls !== 'BD') continue;
    const m = rowMin(r);
    total += m;
    if (!BD_SUBCODES[p.op]) unknown.push(r.code);
    min[p.op] = (min[p.op] || 0) + m;
  }
  const h = (m) => Math.round(m / 60 * 100) / 100;
  return { bySub: Object.fromEntries(Object.entries(min).map(([k, v]) => [k, h(v)])), total: h(total), unknown };
}

export function plvKpis({ versions, laid, log, calendarH, dayJoints = [] }) {
  const q = lineQuantity(versions, laid), cl = classRollup(log).hours, down = DOWNTIME_CLASSES.reduce((a, c) => a + Math.round(cl[c] * 60), 0);
  const layMin = Object.values(laid).reduce((a, l) => a + l.layMin, 0), cal = calendarH * 60;
  return { perDay: q.rows.map(r => r.perDay), peak: dayJoints.length ? Math.max(...dayJoints) : null, kmPerLayDay: layMin ? Math.round(q.total.laidKm * 1440 / layMin * 1000) / 1000 : null,
    rate: q.total.rate, downtimePct: rdiv(down * 1000, cal) / 10, weatherPct: rdiv(Math.round(cl.WX * 60) * 1000, cal) / 10, joints: q.total.laid, km: q.total.laidKm };
}

export function heronPrints(log) {
  const coded = new Map(), names = Object.fromEntries(CLASSES.map(c => [c.code, c.name])), op = new Map();
  for (const r of log) {
    const p = parseCode(r.code);
    if (!p) continue;
    const k = r.code, m = rowMin(r);
    coded.set(k, { code: p.cls, wpk: p.op, sub: p.sub, min: ((coded.get(k) || {}).min || 0) + m });
    op.set(p.cls, (op.get(p.cls) || 0) + m);
  }
  const h = (m) => Math.round(m / 60 * 100) / 100, sum = (it) => [...it].reduce((a, b) => a + b, 0);
  return { operator: CLASSES.filter(c => op.has(c.code)).map(c => ({ cls: names[c.code], hours: h(op.get(c.code)) })),
    coded: [...coded.values()].sort((a, b) => (a.code + a.wpk + a.sub < b.code + b.wpk + b.sub ? -1 : 1)).map(({ min, ...c }) => ({ ...c, hours: h(min) })),
    same: sum(op.values()) === sum([...coded.values()].map(c => c.min)), total: h(sum(op.values())) };
}
