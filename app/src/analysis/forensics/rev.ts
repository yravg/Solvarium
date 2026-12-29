// Revision model shared by every forensic analysis (F12–F18, F43).
// A revision = { label, project (engine project), startDate ('YYYY-MM-DD' = day 0), file?, options? }.
// prep() solves it once on the analysis CPM (engine.solveCPM, read-only) and adds lookups.
// Dates leave the day grid as ISO strings so revisions with different day 0 compare.
import * as E from '../../engine/engine.js';
import { actFinishDay } from '../../util/finishDay.js';

const DAY: any = 86400000;
import { isoAddDays as addDaysIso } from '../../util/dates.js'; // CODE-17
export { addDaysIso };
export const daysBetweenIso: any = (a: any = undefined, b: any = undefined) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const dmy: any = (iso: any = undefined) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—');
export const dm: any = (iso: any = undefined) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—');
export const dmyShort: any = (iso: any = undefined) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');
export const fin: any = (iso: any = undefined) => (iso ? dmy(iso) + ' 17:00' : '—');
export const sta: any = (iso: any = undefined) => (iso ? dmy(iso) + ' 08:00' : '—');
export const sgn: any = (n: any = undefined) => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');

// The two SPI(t) definitions in the product; every screen and export that shows one names which.
export const SPIT_TREND: any = 'SPI(t) · Trend: ES ÷ AT (earned schedule ÷ actual time)';
export const SPIT_PMR: any = 'SPI(t) · Monthly PMR: Σ baseline duration ÷ Σ (actual + remaining duration)';

export const isLOE: any = (a: any = undefined) => a.kind === 'LOE' || a.kind === 'WBS';
export const isDone: any = (a: any = undefined) => a.status === 'Complete';

// P6 scheduling options as far as the revision knows them (XER meta or explicit); null = not recorded.
export function optionsOf(r: any = undefined) {
  const o: any = r.options || (r.project && (r.project.schedOptions || (r.project.meta && r.project.meta.schedOptions))) || null;
  return o ? { retainedLogic: o.retainedLogic !== false && !o.progressOverride, progressOverride: !!o.progressOverride, ...o } : null;
}
// US-SO01 · every scheduling option the importer provides is compared, not a fixed four. Values are normalised
// (P6 'Y'/'N', true/false → Yes/No); a key recorded in only one of the two files is "not recorded", never a change.
// retainedLogic / progressOverride are derived into one progress mode and compared as that mode.
const OPTION_LABELS: Record<string, any> = {
  lagEarlyStart: 'Lag from early start', useExpectEnd: 'Use expected finish dates',
  calendarOnRelationshipLag: 'Calendar for relationship lag', floatType: 'Total float calculation', openCriticalFlag: 'Open ends critical',
  criticalDrtn: 'Critical float threshold', outOfSequence: 'Out-of-sequence progress', multipleFloatPaths: 'Multiple float paths',
  retainedLogic: 'Retained logic', progressOverride: 'Progress override',
};
const camel: any = (k: any = undefined) => String(k).replace(/^sched_/, '').replace(/_([a-z0-9])/g, (_: any = undefined, c: any = undefined) => c.toUpperCase());
export const optionLabel: any = (k: any = undefined) => OPTION_LABELS[k] || OPTION_LABELS[camel(k)] || (() => { const w: any = camel(k).replace(/([A-Z])/g, ' $1').trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); })();
export const optionValue: any = (v: any = undefined) => (v == null || v === '' ? null : v === true || v === 'Y' || v === 'true' || v === 'TRUE' ? 'Yes' : v === false || v === 'N' || v === 'false' || v === 'FALSE' ? 'No' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export function optionChanges(oA: any = undefined, oB: any = undefined) {
  if (!oA || !oB) return [];
  const out: any[] = [];
  for (const k of new Set([...Object.keys(oA), ...Object.keys(oB)])) {
    if (k === 'retainedLogic' || k === 'progressOverride') continue;
    const a: any = optionValue(oA[k]), b = optionValue(oB[k]);
    if (a == null || b == null || a === b) continue;
    out.push({ key: k, label: optionLabel(k), a, b });
  }
  return out;
}
export const optionsEqual: any = (oA: any = undefined, oB: any = undefined) => !!oA && !!oB && progressMode(oA) === progressMode(oB) && !optionChanges(oA, oB).length;

// start / finish milestone: P6 task type when the importer kept it, else a zero-duration activity with no
// predecessor (start) or with predecessors (finish), the same split the XER writer uses. LOE / WBS and tasks → null.
export function mileKind(a: any = undefined) {
  const t: any = a.p6 && a.p6.type;
  if (t === 'TT_Mile') return 'start';
  if (t === 'TT_FinMile') return 'finish';
  if (a.kind === 'LOE' || a.kind === 'WBS' || (t && t !== 'TT_Mile' && t !== 'TT_FinMile')) return null;
  return a.dur === 0 ? ((a.preds || []).length ? 'finish' : 'start') : null;
}

// A revision from a file read by io/readSchedule: { label, project, startDate, options, file } for prep().
export function revisionFromRead(res: any = undefined, name: any = undefined, fallbackStart: any = undefined) {
  if (!res || !res.project) throw new Error('not a schedule file');
  const meta: any = res.meta || {};
  return { label: String(name || 'file').replace(/\.[^.]+$/, ''), file: name, project: res.project, startDate: meta.day0 || fallbackStart || '2024-07-15', options: meta.schedOptions || null };
}

export const progressMode: any = (o: any = undefined) => (!o ? 'Retained logic' : o.progressOverride ? 'Progress override' : o.retainedLogic ? 'Retained logic' : 'Actual dates');

export function prep(r: any = undefined) {
  if (r.cpm && r.byId) return r;
  const o: any = optionsOf(r);
  const cpm: any = E.solveCPM(r.project, { outOfSequence: o && o.progressOverride ? 'progressOverride' : 'retained' });
  if (!cpm.ok) throw new Error((r.label || 'revision') + ': ' + cpm.error);
  const byId: any = new Map(r.project.activities.map((a: any) => [a.id, a]));
  return { ...r, cpm, byId };
}

// solve a chain of saved versions; versions the engine cannot schedule (loops, bad data) are left out
// and named in `skipped` so screens can say so -> { revs, skipped: [label] }
export function prepChain(raw: any = undefined) {
  const revs: any = [], skipped = [];
  for (const r of raw || []) { try { revs.push(prep(r)); } catch { skipped.push(r.label || '?'); } }
  return { revs, skipped };
}

const calOf: any = (r: any = undefined, a: any = undefined) => r.project.calendars[(a && a.cal) || r.project.defaultCal] || r.project.calendars[r.project.defaultCal];
export const dayIso: any = (r: any = undefined, t: any = undefined) => addDaysIso(r.startDate, t);
export const dataDateIso: any = (r: any = undefined) => dayIso(r, r.project.dataDate | 0);
export const startIso: any = (r: any = undefined, id: any = undefined) => (r.cpm.S[id] == null ? null : dayIso(r, r.cpm.S[id]));
// engine finishes are exclusive day indices: the last working day is F−1; a start milestone sits on F, a finish milestone reads the day of the
// work it closes (util/finishDay.js actFinishDay, the status-bar rule)
export function finishIso(r: any = undefined, id: any = undefined) {
  const S: any = r.cpm.S[id], F = r.cpm.F[id];
  if (F == null) return null;
  return dayIso(r, F > S ? F - 1 : actFinishDay(r.byId.get(id), F));
}
export const isActual: any = (r: any = undefined, id: any = undefined) => isDone(r.byId.get(id));

// working days before absolute day t on the calendar; outside the grid, count Mon–Fri
// (ponytail: weekday fallback ignores holidays beyond the horizon; extend the grid if that matters)
function wdIdx(r: any = undefined, cal: any = undefined, t: any = undefined) {
  if (t >= 0 && t <= cal.horizon + 1) return cal.idxBefore[t];
  const edge: any = t < 0 ? 0 : cal.horizon + 1, base = cal.idxBefore[edge];
  const a: any = Math.min(edge, t), b = Math.max(edge, t);
  let n: any = 0;
  for (let d: any = a; d < b; d++) { const wd: any = new Date(Date.parse(r.startDate + 'T00:00:00Z') + d * DAY).getUTCDay(); if (wd !== 0 && wd !== 6) n++; }
  return t < 0 ? base - n : base + n;
}
// signed working days from ISO date a to ISO date b on r's calendar `calId` (default calendar)
export function wdDiff(r: any = undefined, isoA: any = undefined, isoB: any = undefined, calId: any = undefined) {
  if (!isoA || !isoB) return null;
  const cal: any = r.project.calendars[calId || r.project.defaultCal] || calOf(r, null);
  return wdIdx(r, cal, daysBetweenIso(r.startDate, isoB)) - wdIdx(r, cal, daysBetweenIso(r.startDate, isoA));
}
// total float in working days on the activity's own calendar; null for complete / LOE
export function tfWd(r: any = undefined, id: any = undefined) {
  const a: any = r.byId.get(id);
  if (!a || isDone(a) || isLOE(a)) return null;
  const cal: any = calOf(r, a), c = r.cpm;
  const [x, y] = a.status === 'Active' ? [c.EF[id], c.LF[id]] : [c.ES[id], c.LS[id]];
  if (x == null || y == null) return null;
  return wdIdx(r, cal, y) - wdIdx(r, cal, x);
}
export const hoursPerDay: any = (r: any = undefined, a: any = undefined) => { const c: any = calOf(r, a); return (c && c.hoursPerDay) || 8; };

// the finish activity of a revision: latest early finish among non-LOE work (ties → last in list)
export function finishActivity(r: any = undefined) {
  let best: any = null;
  for (const a of r.project.activities) if (!isLOE(a) && (best == null || r.cpm.F[a.id] >= r.cpm.F[best])) best = a.id;
  return best;
}
export const milestoneIds: any = (r: any = undefined) => r.project.activities.filter((a: any) => a.dur === 0 && !isLOE(a)).map((a: any) => a.id);

// deep clone of an engine project; calendars are shared (immutable typed arrays)
export function cloneProject(p: any = undefined) {
  return { ...p, activities: p.activities.map((a: any) => ({ ...a, preds: (a.preds || []).map((x: any) => ({ ...x })), req: { ...(a.req || {}) } })) };
}
