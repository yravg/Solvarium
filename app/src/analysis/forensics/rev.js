// Revision model shared by every forensic analysis (F12–F18, F43).
// A revision = { label, project (engine project), startDate ('YYYY-MM-DD' = day 0), file?, options? }.
// prep() solves it once on the analysis CPM (engine.solveCPM, read-only) and adds lookups.
// Dates leave the day grid as ISO strings so revisions with different day 0 compare.
import * as E from '../../engine/engine.js';

const DAY = 86400000;
export const addDaysIso = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetweenIso = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const dmy = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—');
export const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—');
export const dmyShort = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');
export const fin = (iso) => (iso ? dmy(iso) + ' 17:00' : '—');
export const sta = (iso) => (iso ? dmy(iso) + ' 08:00' : '—');
export const sgn = (n) => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');

// The two SPI(t) definitions in the product; every screen and export that shows one names which.
export const SPIT_TREND = 'SPI(t) · Trend: ES ÷ AT (earned schedule ÷ actual time)';
export const SPIT_PMR = 'SPI(t) · Monthly PMR: Σ baseline duration ÷ Σ (actual + remaining duration)';

export const isLOE = (a) => a.kind === 'LOE' || a.kind === 'WBS';
export const isDone = (a) => a.status === 'Complete';

// P6 scheduling options as far as the revision knows them (XER meta or explicit); null = not recorded.
export function optionsOf(r) {
  const o = r.options || (r.project && (r.project.schedOptions || (r.project.meta && r.project.meta.schedOptions))) || null;
  return o ? { retainedLogic: o.retainedLogic !== false && !o.progressOverride, progressOverride: !!o.progressOverride, ...o } : null;
}
// US-SO01 · every scheduling option the importer provides is compared, not a fixed four. Values are normalised
// (P6 'Y'/'N', true/false → Yes/No); a key recorded in only one of the two files is "not recorded", never a change.
// retainedLogic / progressOverride are derived into one progress mode and compared as that mode.
const OPTION_LABELS = {
  lagEarlyStart: 'Lag from early start', useExpectEnd: 'Use expected finish dates',
  calendarOnRelationshipLag: 'Calendar for relationship lag', floatType: 'Total float calculation', openCriticalFlag: 'Open ends critical',
  criticalDrtn: 'Critical float threshold', outOfSequence: 'Out-of-sequence progress', multipleFloatPaths: 'Multiple float paths',
  retainedLogic: 'Retained logic', progressOverride: 'Progress override',
};
const camel = (k) => String(k).replace(/^sched_/, '').replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
export const optionLabel = (k) => OPTION_LABELS[k] || OPTION_LABELS[camel(k)] || (() => { const w = camel(k).replace(/([A-Z])/g, ' $1').trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); })();
export const optionValue = (v) => (v == null || v === '' ? null : v === true || v === 'Y' || v === 'true' || v === 'TRUE' ? 'Yes' : v === false || v === 'N' || v === 'false' || v === 'FALSE' ? 'No' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export function optionChanges(oA, oB) {
  if (!oA || !oB) return [];
  const out = [];
  for (const k of new Set([...Object.keys(oA), ...Object.keys(oB)])) {
    if (k === 'retainedLogic' || k === 'progressOverride') continue;
    const a = optionValue(oA[k]), b = optionValue(oB[k]);
    if (a == null || b == null || a === b) continue;
    out.push({ key: k, label: optionLabel(k), a, b });
  }
  return out;
}
export const optionsEqual = (oA, oB) => !!oA && !!oB && progressMode(oA) === progressMode(oB) && !optionChanges(oA, oB).length;

// start / finish milestone: P6 task type when the importer kept it, else a zero-duration activity with no
// predecessor (start) or with predecessors (finish), the same split the XER writer uses. LOE / WBS and tasks → null.
export function mileKind(a) {
  const t = a.p6 && a.p6.type;
  if (t === 'TT_Mile') return 'start';
  if (t === 'TT_FinMile') return 'finish';
  if (a.kind === 'LOE' || a.kind === 'WBS' || (t && t !== 'TT_Mile' && t !== 'TT_FinMile')) return null;
  return a.dur === 0 ? ((a.preds || []).length ? 'finish' : 'start') : null;
}

// A revision from a file read by io/readSchedule: { label, project, startDate, options, file } for prep().
export function revisionFromRead(res, name, fallbackStart) {
  if (!res || !res.project) throw new Error('not a schedule file');
  const meta = res.meta || {};
  return { label: String(name || 'file').replace(/\.[^.]+$/, ''), file: name, project: res.project, startDate: meta.day0 || fallbackStart || '2024-07-15', options: meta.schedOptions || null };
}

export const progressMode = (o) => (!o ? 'Retained logic' : o.progressOverride ? 'Progress override' : o.retainedLogic ? 'Retained logic' : 'Actual dates');

export function prep(r) {
  if (r.cpm && r.byId) return r;
  const o = optionsOf(r);
  const cpm = E.solveCPM(r.project, { outOfSequence: o && o.progressOverride ? 'progressOverride' : 'retained' });
  if (!cpm.ok) throw new Error((r.label || 'revision') + ': ' + cpm.error);
  const byId = new Map(r.project.activities.map(a => [a.id, a]));
  return { ...r, cpm, byId };
}

// solve a chain of saved versions; versions the engine cannot schedule (loops, bad data) are left out
// and named in `skipped` so screens can say so -> { revs, skipped: [label] }
export function prepChain(raw) {
  const revs = [], skipped = [];
  for (const r of raw || []) { try { revs.push(prep(r)); } catch { skipped.push(r.label || '?'); } }
  return { revs, skipped };
}

const calOf = (r, a) => r.project.calendars[(a && a.cal) || r.project.defaultCal] || r.project.calendars[r.project.defaultCal];
export const dayIso = (r, t) => addDaysIso(r.startDate, t);
export const dataDateIso = (r) => dayIso(r, r.project.dataDate | 0);
export const startIso = (r, id) => (r.cpm.S[id] == null ? null : dayIso(r, r.cpm.S[id]));
// engine finishes are exclusive day indices: the last working day is F−1 (milestones sit on F)
export function finishIso(r, id) {
  const S = r.cpm.S[id], F = r.cpm.F[id];
  if (F == null) return null;
  return dayIso(r, F > S ? F - 1 : F);
}
export const isActual = (r, id) => isDone(r.byId.get(id));

// working days before absolute day t on the calendar; outside the grid, count Mon–Fri
// (ponytail: weekday fallback ignores holidays beyond the horizon; extend the grid if that matters)
function wdIdx(r, cal, t) {
  if (t >= 0 && t <= cal.horizon + 1) return cal.idxBefore[t];
  const edge = t < 0 ? 0 : cal.horizon + 1, base = cal.idxBefore[edge];
  const a = Math.min(edge, t), b = Math.max(edge, t);
  let n = 0;
  for (let d = a; d < b; d++) { const wd = new Date(Date.parse(r.startDate + 'T00:00:00Z') + d * DAY).getUTCDay(); if (wd !== 0 && wd !== 6) n++; }
  return t < 0 ? base - n : base + n;
}
// signed working days from ISO date a to ISO date b on r's calendar `calId` (default calendar)
export function wdDiff(r, isoA, isoB, calId) {
  if (!isoA || !isoB) return null;
  const cal = r.project.calendars[calId || r.project.defaultCal] || calOf(r, null);
  return wdIdx(r, cal, daysBetweenIso(r.startDate, isoB)) - wdIdx(r, cal, daysBetweenIso(r.startDate, isoA));
}
// total float in working days on the activity's own calendar; null for complete / LOE
export function tfWd(r, id) {
  const a = r.byId.get(id);
  if (!a || isDone(a) || isLOE(a)) return null;
  const cal = calOf(r, a), c = r.cpm;
  const [x, y] = a.status === 'Active' ? [c.EF[id], c.LF[id]] : [c.ES[id], c.LS[id]];
  if (x == null || y == null) return null;
  return wdIdx(r, cal, y) - wdIdx(r, cal, x);
}
export const hoursPerDay = (r, a) => { const c = calOf(r, a); return (c && c.hoursPerDay) || 8; };

// the finish activity of a revision: latest early finish among non-LOE work (ties → last in list)
export function finishActivity(r) {
  let best = null;
  for (const a of r.project.activities) if (!isLOE(a) && (best == null || r.cpm.F[a.id] >= r.cpm.F[best])) best = a.id;
  return best;
}
export const milestoneIds = (r) => r.project.activities.filter(a => a.dur === 0 && !isLOE(a)).map(a => a.id);

// duration display in the time units the strip offers (d · h:mm · h:mm:ss)
export function fmtDur(days, hpd, unit) {
  if (days == null) return '—';
  if (unit === 'd' || !unit) return days + ' d';
  const mins = Math.round(days * (hpd || 8) * 60), neg = mins < 0, m = Math.abs(mins);
  const s = Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + (unit === 'h:mm:ss' ? ':00' : '');
  return (neg ? '−' : '') + s;
}

// deep clone of an engine project; calendars are shared (immutable typed arrays)
export function cloneProject(p) {
  return { ...p, activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) } })) };
}
