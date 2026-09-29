// Acceleration (F44): the accepted crash cuts as an acceleration plan, capped at 20% of each remaining duration,
// its days saved against the contract variance, its price against the LD avoided, and the write-back into a
// copy of the original XER that changes only TASK durations (logic, lags and constraints untouched).
import { wdBetween } from '../../engine/engine.js';
import { xerToProject, diffProjects } from '../../io/xer.js';
import { ldExposure } from './costs.js';
import { dateIdx } from './model.js';

export const ACCEL_PCT = 20;
const remOf = (a) => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur);

/** Rows per cut activity: {id, name, rem, cut, cap, take, why}. take = what the plan applies (never > cap, 0 if complete). */
export function accelPlan(project, cuts) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  return Object.entries(cuts || {}).filter(([, c]) => c > 0).map(([id, cut]) => {
    const a = map.get(id);
    if (!a) return { id, name: id, rem: 0, cut, cap: 0, take: 0, why: 'not in the schedule' };
    const rem = remOf(a), cap = Math.floor(rem * ACCEL_PCT / 100 + 1e-9);
    if (a.status === 'Complete') return { id, name: a.name, rem: 0, cut, cap: 0, take: 0, why: 'complete' };
    return { id, name: a.name, rem, cut, cap, take: Math.min(cut, cap), why: cut > cap ? 'capped at ' + ACCEL_PCT + '%' : '' };
  });
}
// T-42-02 · cut editor. Candidates: not complete, not LOE/WBS, remaining > 0, total float (wd, own calendar) ≤ threshold.
export const NEAR_CRITICAL_WD = 5;
export function accelCandidates(project, cpm, threshold = NEAR_CRITICAL_WD) {
  const out = [];
  if (!cpm || !cpm.ok) return out;
  for (const a of project.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS') continue;
    const rem = remOf(a);
    if (!(rem > 0)) continue;
    const cal = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
    const [x, y] = a.status === 'Active' ? [cpm.EF[a.id], cpm.LF[a.id]] : [cpm.ES[a.id], cpm.LS[a.id]];
    if (x == null || y == null) continue;
    const tf = signedWd(cal, x, y);
    if (tf <= threshold) out.push({ id: a.id, name: a.name, rem, tf, cap: Math.floor(rem * ACCEL_PCT / 100 + 1e-9) });
  }
  return out.sort((p, q) => p.tf - q.tf || (p.id < q.id ? -1 : 1));
}
/** Editor rows → cuts. picks = { id: { on, cut } } (cut as typed). Bad input is named per row
 *  ('whole' | 'negative' | 'over_cap') and left out of the cuts; unticked or blank rows cut nothing. */
export function editorCuts(cands, picks) {
  const cuts = {}, errors = {};
  for (const c of cands) {
    const p = picks && picks[c.id];
    if (!p || !p.on || p.cut === '' || p.cut == null) continue;
    const n = Number(p.cut);
    if (!Number.isInteger(n)) errors[c.id] = 'whole';
    else if (n < 0) errors[c.id] = 'negative';
    else if (n > c.cap) errors[c.id] = 'over_cap';
    else if (n > 0) cuts[c.id] = n;
  }
  return { cuts, errors };
}
/** Editor picks seeded from the crash cuts: rows with a cut are ticked with it (at most the cap). */
export const seedPicks = (cands, cuts) => Object.fromEntries(cands.map(c => [c.id, { on: (cuts && cuts[c.id]) > 0, cut: (cuts && cuts[c.id]) > 0 ? String(Math.min(cuts[c.id], c.cap)) : '' }]));
export const planCuts = (rows) => Object.fromEntries(rows.filter(r => r.take > 0).map(r => [r.id, r.take]));
// Agent proposal edits for a plan (T-51-11): one duration edit per activity that takes a cut; the schedule
// changes only when the planner accepts the proposal card.
export function accelEdits(project, rows) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  return rows.filter(r => r.take > 0 && map.has(r.id)).map(r => { const a = map.get(r.id); return { activityId: a.id, activityName: a.name, field: 'duration', before: a.dur, after: Math.max(0, a.dur - r.take) }; });
}

// working days from a to b on cal, negative when b is before a
const signedWd = (cal, a, b) => (b >= a ? wdBetween(cal, a, b) : -wdBetween(cal, b, a));

/**
 * normal / now = crash log rows ({end, wd, added}); main = the register's main milestone {contractDate, ldDate};
 * money = setup money. Dates come from the register only, never from the schedule.
 */
export function accelSummary({ cal, day0, main, money, normal, now }) {
  const saved = normal.wd - now.wd;
  const cIdx = main && main.contractDate ? dateIdx(day0, main.contractDate) + 1 : null; // exclusive: end of that day
  const lIdx = main && main.ldDate ? dateIdx(day0, main.ldDate) + 1 : null;
  const variance = cIdx == null ? null : signedWd(cal, cIdx, normal.end); // + = late
  const lateBefore = lIdx == null ? null : Math.max(0, signedWd(cal, lIdx, normal.end));
  const lateAfter = lIdx == null ? null : Math.max(0, signedWd(cal, lIdx, now.end));
  const ldBefore = lateBefore == null ? null : ldExposure(money || {}, lateBefore);
  const ldAfter = lateAfter == null ? null : ldExposure(money || {}, lateAfter);
  const net = variance == null ? null : saved - Math.max(0, variance);
  // state: no-gain (cuts miss the driving path) · no-contract (register has no date) · recovered · amber (saves days, still late)
  const state = saved <= 0 ? 'no-gain' : net == null ? 'no-contract' : net >= 0 ? 'recovered' : 'amber';
  return {
    saved, variance, net, state, lateBefore, lateAfter,
    price: now.added ?? null, ldBefore, ldAfter, ldAvoided: ldBefore == null || ldAfter == null ? null : ldBefore - ldAfter,
  };
}

/**
 * Patch the TASK durations of an XER text by cuts {activityId: working days}. Not-started work loses the days
 * from both planned and remaining duration, in-progress work from remaining only; completed work is untouched.
 * Every other line is copied byte for byte.
 */
export function patchXER(text, cuts) {
  const { project, meta } = xerToProject(text);
  const taskOf = new Map(Object.entries(meta.taskIdMap).map(([t, id]) => [id, t]));
  const byTask = new Map();
  for (const a of project.activities) {
    const c = cuts[a.id]; if (!(c > 0) || a.status === 'Complete') continue;
    const hpd = (project.calendars[a.cal] && project.calendars[a.cal].hoursPerDay) || 8;
    byTask.set(String(taskOf.get(a.id)), { hrs: c * hpd, active: a.status === 'Active' });
  }
  const lines = String(text).split(/(\r?\n)/); // keep the original line endings
  let table = null, f = null, n = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const L = lines[i];
    if (L.startsWith('%T')) { table = L.slice(3).trim(); f = null; continue; }
    if (table !== 'TASK') continue;
    if (L.startsWith('%F')) { const fs = L.slice(3).split('\t').map(s => s.trim()); f = { id: fs.indexOf('task_id'), tgt: fs.indexOf('target_drtn_hr_cnt'), rem: fs.indexOf('remain_drtn_hr_cnt') }; continue; }
    if (!L.startsWith('%R') || !f) continue;
    const v = L.slice(3).split('\t'), p = byTask.get(v[f.id]); if (!p) continue;
    const cut = (k) => { if (k >= 0 && v[k] !== '') v[k] = String(Math.max(0, +v[k] - p.hrs)); };
    if (!p.active) cut(f.tgt);
    cut(f.rem);
    lines[i] = '%R\t' + v.join('\t'); n++;
  }
  const out = lines.join('');
  return { text: out, patched: n, check: checkPatched(project, xerToProject(out).project, cuts) };
}

// Self-check run before every download: same activities, relationships, lags, WBS, constraints and statuses,
// and only the cut activities shorter, by exactly their cut. → { ok, problems: ['links: …', …] }
export function checkPatched(A, B, cuts) {
  const d = diffProjects(A, B), problems = [];
  for (const k of ['activities', 'links', 'lags', 'wbs']) if (d.mismatches[k]) problems.push(k + ': ' + d.details[k].slice(0, 3).join('; '));
  const byB = new Map(B.activities.map(b => [b.id, b]));
  const key = (a) => JSON.stringify([a.cstr || null, a.cstr2 || null, a.status || null]);
  const rem = (a) => (a.status === 'Active' ? a.remain : a.dur);
  const cons = [], durs = [];
  for (const a of A.activities) {
    const b = byB.get(a.id); if (!b) continue;
    if (key(a) !== key(b)) cons.push(a.id);
    const want = rem(a) - (a.status === 'Complete' ? 0 : Math.max(0, cuts[a.id] || 0));
    if (rem(b) !== Math.max(0, want)) durs.push(a.id + ' ' + rem(a) + ' → ' + rem(b));
  }
  if (cons.length) problems.push('constraints: ' + cons.slice(0, 3).join(', '));
  if (durs.length) problems.push('durations: ' + durs.slice(0, 3).join('; '));
  return { ok: !problems.length, problems };
}

// T-42-04 · Acceleration records in the Projects store (per version; not carried into later versions):
//   'acceleration-plan'      on the version it was proposed from:
//     { id, v: 1, at, name, cuts: {activityId: wd}, rows: accelPlan rows, saved, variance, net, state, price, ldAvoided,
//       placeholder: { price, ld } }   placeholder = the money figures used placeholder (demo) rates, not saved setup rates
//   'acceleration-accepted'  on the version that accepting the plan created:
//     { id, v: 1, at, planId, name, fromCid, cuts, changed: [activity ids whose duration changed] }
export const ACCEL_PLAN_KIND = 'acceleration-plan', ACCEL_ACCEPTED_KIND = 'acceleration-accepted';
export function accelPlanRecord({ name, rows, summary, placeholder, at = new Date().toISOString() }) {
  if (!name || !String(name).trim()) throw new Error('Plan name is required');
  const s = summary || {};
  return { v: 1, at, name: String(name).trim(), cuts: planCuts(rows), rows: rows.map(r => ({ ...r })),
    saved: s.saved ?? null, variance: s.variance ?? null, net: s.net ?? null, state: s.state || null, price: s.price ?? null, ldAvoided: s.ldAvoided ?? null,
    placeholder: { price: !!placeholder, ld: !!placeholder } };
}
export const saveAccelPlan = (store, cid, rec) => store.saveRecord(cid, ACCEL_PLAN_KIND, rec);
export const loadAccelPlans = (store, cid) => store.loadRecords(cid, ACCEL_PLAN_KIND);
export const acceptedOf = (store, cid) => store.loadRecords(cid, ACCEL_ACCEPTED_KIND)[0] || null;

// the engine project with the cuts applied like patchXER: not-started work loses the days from its duration (and any
// remaining duration), in-progress work from its remaining duration only, completed work is untouched. Source not mutated.
export function applyCuts(project, cuts) {
  return { ...project, activities: project.activities.map(a => {
    const c = cuts[a.id];
    if (!(c > 0) || a.status === 'Complete') return a;
    if (a.status === 'Active') return { ...a, remain: Math.max(0, (a.remain ?? a.dur) - c) };
    return { ...a, dur: Math.max(0, a.dur - c), ...(a.remain != null ? { remain: Math.max(0, a.remain - c) } : {}) };
  }) };
}

// T-42-07 · Accept a plan: save a new version named after the plan with only the cut durations changed (the source
// version is never written), record it on the new version, add an Updates feed entry and an agent lesson.
// feed = pushUpdate(kind, title, detail) | null; lessons = createLessons(...) | null. → the new cutoff row.
export async function acceptAccelPlan(store, cid, plan, { feed = null, lessons = null, projectCode = '', at = new Date().toISOString() } = {}) {
  const cuts = plan.cuts || {};
  if (!Object.keys(cuts).length) throw new Error('The plan cuts no activity');
  const { project, startDate } = await store.loadVersion(cid);
  const next = applyCuts(project, cuts), check = checkPatched(project, next, cuts);
  if (!check.ok) throw new Error('Self-check failed: ' + check.problems.join(' · '));
  const changed = next.activities.filter((a, i) => a !== project.activities[i]).map(a => a.id);
  const c = await store.saveVersion(cid, { project: next, startDate, label: plan.name, notes: 'acceleration: ' + plan.name });
  store.saveRecord(c.id, ACCEL_ACCEPTED_KIND, { v: 1, at, planId: plan.id ?? null, name: plan.name, fromCid: cid, cuts: { ...cuts }, changed });
  const detail = changed.length + ' duration' + (changed.length === 1 ? '' : 's') + ' cut' + (plan.saved != null ? ' · saves ' + plan.saved + ' wd' : '') + ' · ' + c.label;
  if (feed) feed('accepted', 'Acceleration · ' + plan.name, detail);
  if (lessons) lessons.add({ project: projectCode, version: c.label, request: 'Accelerate: ' + plan.name, summary: 'Acceleration plan ' + plan.name + ': ' + changed.map(id => id + ' −' + cuts[id]).join(', '),
    impact: plan.saved != null ? '−' + plan.saved + ' wd' : detail, nodes: changed.map(id => 'a:' + projectCode + '/' + id) });
  return c;
}
