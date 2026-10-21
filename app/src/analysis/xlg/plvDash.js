// PLV book, Dashboard (canvas row 9, board 45, cards XLG-96..99). Pure; moments in minutes, hours decimal.
//   plvTiles      XLG-96 tiles from the Lay Log close-out and the vessel time, each with its source and readOnly
//   kmWeights / progressAt / sCurve  XLG-97 line weight = km share; inside a line start-up 5, lay 75 (by joints), crossings 5 (split over the
//                 line's crossings), lay-down 5, post-lay survey 10. Events: milestones { line, kind, at } and lay segments
//                 { line, kind: 'lay', t0, t1, joints } (a segment counts in proportion to the time passed)
//   forecastHistory XLG-98 each cut-off's forecast with the rate it used, against baseline and actual
//   vesselTimePlv / signOff XLG-99 time log hours by class (Lay, Other ops, Mob, Demob, Downtime) and downtime by cause and party; the sign-off
import { round } from './fieldTime.js';

export const LINE_STEPS = { startup: 5, lay: 75, crossing: 5, laydown: 5, survey: 10 };

export function kmWeights(lines) {
  const km = lines.reduce((a, L) => a + (L.kpTo - L.kpFrom), 0);
  return { km: round(km, 3), rows: lines.map(L => ({ line: L.line, km: round(L.kpTo - L.kpFrom, 3), w: (L.kpTo - L.kpFrom) / km, pct: round(100 * (L.kpTo - L.kpFrom) / km, 1) })) };
}
/** events of one plan (actual or baseline) -> weighted % complete at t */
export function progressAt({ lines, events }, t) {
  const W = new Map(kmWeights(lines).rows.map(r => [r.line, r.w]));
  let p = 0;
  for (const L of lines) {
    const ev = events.filter(e => e.line === L.line), cx = ev.filter(e => e.kind === 'crossing').length, w = W.get(L.line);
    for (const e of ev) {
      if (e.kind === 'lay') p += w * LINE_STEPS.lay * (e.joints / L.joints) * Math.min(1, Math.max(0, (t - e.t0) / (e.t1 - e.t0)));
      else if (e.at <= t) p += w * (e.kind === 'crossing' ? LINE_STEPS.crossing / cx : LINE_STEPS[e.kind]);
    }
  }
  return round(p, 1);
}
/** points [moments] -> planned and actual % per point */
export const sCurve = ({ lines, actual, baseline, points }) => points.map(t => ({ t, actual: progressAt({ lines, events: actual }, t), planned: progressAt({ lines, events: baseline }, t) }));

/** kept [{ at, rate, end }] + the computed forecast of this cut-off -> history sorted by cut-off, variance to the baseline in days */
export function forecastHistory({ kept, current, baselineEnd, actualEnd }) {
  const rows = [...kept.filter(k => k.at !== current.at), current].sort((a, b) => a.at - b.at).map(k => ({ ...k, rate: round(k.rate, 1), vsBaseline: k.end - baselineEnd }));
  return { rows, baselineEnd, actualEnd, actualVs: actualEnd == null ? null : actualEnd - baselineEnd };
}

const CLS = (code) => code === 'O>PL>PL' ? 'Lay' : code === 'MOB' ? 'Mob' : code === 'DEMOB' ? 'Demob' : code.startsWith('S>') ? 'Downtime' : 'Other ops';
export const VESSEL_CLASSES = ['Lay', 'Other ops', 'Mob', 'Demob', 'Downtime'];
/** time log [{ code, h, cause, party }] -> hours per class, downtime by cause and by party (tenths of an hour summed as integers) */
export function vesselTimePlv(log) {
  const t = (h) => Math.round(h * 10), sum = new Map(VESSEL_CLASSES.map(c => [c, 0])), cause = new Map(), party = new Map();
  for (const r of log) {
    const c = CLS(r.code); sum.set(c, sum.get(c) + t(r.h));
    if (c === 'Downtime') { cause.set(r.cause, (cause.get(r.cause) || 0) + t(r.h)); party.set(r.party, (party.get(r.party) || 0) + t(r.h)); }
  }
  const total = [...sum.values()].reduce((a, b) => a + b, 0), list = (m) => [...m].map(([k, v]) => ({ k, h: v / 10 })).sort((a, b) => b.h - a.h || (a.k < b.k ? -1 : 1));
  return { total: total / 10, rows: VESSEL_CLASSES.map(c => ({ cls: c, h: sum.get(c) / 10, pct: total ? round(100 * sum.get(c) / total, 1) : 0 })), causes: list(cause), parties: list(party), downtime: sum.get('Downtime') / 10 };
}

/** the tiles; close = closeOut().total, time = vesselTimePlv(), weatherH = weather downtime hours */
export function plvTiles({ close, time, weatherH, plan = 60, target = 80, jointLen }) {
  const t = (id, value, sub, sheet) => ({ id, value, sub, source: { sheet }, readOnly: true });
  const lay = time.rows.find(r => r.cls === 'Lay').h, km = close.km;
  return [
    t('laid', `${km.toFixed(2)} km`, `${close.laid} joints`, 'Lay Log'),
    t('perDay', `${close.perDay} j/d`, `plan ${plan} · target ${target} · peak ${close.peak}`, 'Lay Log'),
    t('perHour', `${round(close.laid / lay, 2)} j/h`, `${close.laid} jts / ${lay} h lay`, 'Logbook'),
    t('kmDay', `${round(km / (lay / 24), 2)} km/d`, `${close.layDays} lay days · peak ${round(close.peak * jointLen / 1000, 2)}`, 'Lay Log'),
    t('repair', `${close.repairRate} %`, `${close.repairs} of ${close.laid}`, 'Lay Log'),
    t('downtime', `${round(100 * time.downtime / time.total, 1)} %`, `${time.downtime} of ${time.total} h · weather ${round(100 * weatherH / time.total, 1)} %`, 'Logbook'),
  ];
}

/** signatures [{ role, party, at, method }] -> the sign-off block; complete when every required role signed */
export function signOff(signatures, roles = ['Planner', 'OCM', 'CSR']) {
  const by = new Map(signatures.map(s => [s.role, s]));
  return { rows: roles.map(r => by.get(r) || { role: r, at: null }), signed: roles.filter(r => by.get(r)?.at != null).length, of: roles.length };
}
