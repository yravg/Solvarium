// PLV book, KP Gantt (canvas row 9, board 41, cards XLG-80..84). Pure; moments in minutes (fieldTime.js), KP in km, joint length in m.
//   plvBook       XLG-80 the 13 sheets of the standard PLV book with the file name and the KES-Sch. sheet of the cut-off (reissue: fieldIssue.js)
//   kpRows / setKp XLG-81 rows Sealine > Phase with km, joints = round(km x 1000 / joint length) and a label generated from the KP fields
//   layDays / rollingRate / layForecast / scenarios  XLG-82 lay duration = km / joint length / rate; the end of lay adds the no-pipe hold of
//                 the line in progress (on-deck pipe runs out before its next shipment) and the fixed hours of the non-lay operations.
//                 ponytail: later lines are assumed to get their pipe in time; check their shipments when the forecast must hold them too
//   startGates / arTicks  XLG-83 open CoA / RFI gates before a start-up; A&R events as ticks on the lay row that holds their KP
//   kpStrip       XLG-84 actual KP per line at the cut-off from the Lay Log against the baseline KP
import { DAY, round } from './fieldTime.js';
import { fileName, sheetName } from './fieldIssue.js';

export const PLV_SHEETS = ['Settings', null, 'KES Dashboard', 'S-Curve', 'Logbook', 'Lay Log', 'Pipe Tally', 'Cargo & Shipments', 'Crossings', 'A&R Log', 'Punch List', 'Final Deliverables', 'Change Log'];

/** { project, vessel, code, cutoff, rev } -> { name, sheets } (13 sheets, the second is '<code>-Sch. DD-MMM') */
export function plvBook({ project = 'P1', vessel = 'Kestrel', code = 'KES', cutoff, rev = 0 }) {
  return { name: fileName({ project, type: 'PLB', vessel, kind: 'Pipelay', cutoff, rev }), sheets: PLV_SHEETS.map(s => s ?? sheetName(code, cutoff)) };
}

const kp3 = (x) => x.toFixed(3);
export const jointsOf = (km, jointLen) => Math.round(km * 1000 / jointLen);
export function labelOf(r) {
  if (r.kind === 'lay') return `Lay KP ${kp3(r.kpFrom)} to ${kp3(r.kpTo)}`;
  if (r.kind === 'crossing') return `Crossing ${r.id} at KP ${kp3(r.kpFrom)}`;
  return r.text || r.id;
}
/** rows [{ id, line, kind, text, kpFrom, kpTo }] + lines -> line header rows and phase rows with km, joints and label */
export function kpRows(rows, lines) {
  const out = [], byLine = new Map(lines.map(l => [l.line, l]));
  let last = null;
  for (const r of rows) {
    const L = r.line && byLine.get(r.line);
    if (r.line !== last && L) out.push({ id: null, line: L.line, kind: 'line', label: `${L.line} ${L.sealine} ${L.from}-${L.to} ${L.size}`, kpFrom: L.kpFrom, kpTo: L.kpTo, km: round(L.kpTo - L.kpFrom, 3), joints: L.joints });
    last = r.line;
    const km = r.kind === 'lay' ? round(r.kpTo - r.kpFrom, 3) : null;
    out.push({ ...r, km, joints: km == null ? null : jointsOf(km, L.jointLen), label: labelOf(r) });
  }
  return out;
}
/** Edit KP from / to of one row: the label, km and joints follow; no other row changes */
export function setKp(rows, id, { kpFrom, kpTo }) {
  return rows.map(r => r.id !== id ? r : { ...r, kpFrom: kpFrom ?? r.kpFrom, kpTo: kpTo ?? r.kpTo });
}

/** lay days of a section: km x 1000 / joint length / rate */
export const layDays = (km, jointLen, rate) => km * 1000 / jointLen / rate;
/** joints laid on the last n days before the cut-off / n */
export function rollingRate(shifts, cutoff, n = 7) {
  const d1 = cutoff / DAY, sum = shifts.filter(s => s.day >= d1 - n && s.day < d1).reduce((a, s) => a + s.joints, 0);
  return { joints: sum, days: n, rate: sum / n };
}
/** { cutoff, remaining, rate, onDeck, lineLeft, nextArrival, fixedH } -> end of lay (minutes) and the hold on the current line */
export function layForecast({ cutoff, remaining, rate, onDeck, lineLeft, nextArrival, fixedH }) {
  if (!(rate > 0)) throw new Error('plvKp: lay rate must be above 0 joints per day');
  const stockOut = cutoff + onDeck / rate * DAY;
  const hold = lineLeft > onDeck && nextArrival != null ? Math.max(0, nextArrival - stockOut) : 0;
  return { end: cutoff + remaining / rate * DAY + hold + fixedH * 60, hold, stockOut };
}
/** the three scenarios of the board: plan rate, rolling 7-day rate, target rate less the downtime allowance */
export function scenarios({ plan, target, allowance, rolling, ...f }) {
  return [['plan', plan], ['rolling', rolling], ['target', round(target * (1 - allowance), 1)]].map(([id, rate]) => ({ id, rate, ...layForecast({ ...f, rate }) }));
}

/** gates [{ line, kind, ref, party, state, due }] -> the open gates before the start-up of a line */
export function startGates(gates, line) {
  const open = gates.filter(g => g.line === line && g.state !== 'closed');
  return { line, ready: open.length === 0, open };
}
/** A&R events at a joint -> the lay row whose KP range holds it */
export function arTicks(events, rows, lines) {
  const len = new Map(lines.map(l => [l.line, l.jointLen]));
  return events.map(e => {
    const kp = round(e.joint * len.get(e.line) / 1000, 3);
    const row = rows.find(r => r.kind === 'lay' && r.line === e.line && kp >= r.kpFrom && kp <= r.kpTo);
    return { id: e.id, line: e.line, kp, row: row ? row.id : null, critical: e.critical };
  });
}

/** joints laid per line to the cut-off and the baseline lay segments [{ line, kind: 'lay', t0, t1, joints }] -> actual KP and baseline KP per line */
export function kpStrip({ lines, shifts, baseline, cutoff }) {
  const part = (x) => x.joints * Math.min(1, Math.max(0, (cutoff - x.t0) / (x.t1 - x.t0)));
  return lines.map(L => {
    const laid = shifts.filter(s => s.line === L.line && s.day * DAY < cutoff).reduce((a, s) => a + s.joints, 0);
    const plan = baseline.filter(x => x.line === L.line && x.kind === 'lay').reduce((a, x) => a + part(x), 0);
    const kp = (j) => round(Math.min(L.kpTo, L.kpFrom + j * L.jointLen / 1000), 3);
    return { line: L.line, laid, kp: kp(laid), kpTo: L.kpTo, baselineKp: kp(plan) };
  });
}
