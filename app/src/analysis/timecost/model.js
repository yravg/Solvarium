// What the Time–Cost screens work on: the demo engine project (Riverside · 30, rev 07) or the open project,
// plus its stored inputs. Plain JS so tests can call it.
import { solveCPM } from '../../engine/engine.js';
import { DEMO, demoInputs, isoToUtc } from './demo.js';
import { loadInputs, saveInputs, emptyInputs, priceProject, ldReferenced } from './costs.js';
import { createStore } from '../../projects/store.js';
import { contractSelector, ldDate, calOf, withNoticeDefault } from '../forensics/eot.js';
import { optionsFor } from './crash.js';

const DAY = 86400000;
// Projects store for per-version records (setup inputs, crash scenarios). One instance: in node it is memory-backed.
let recStore = null;
export const records = () => recStore || (recStore = createStore({ E: null, fetchText: async () => '' }));
// version (cutoff) id of the open project, when it was opened from the Projects store
const openCid = () => { try { const s = records().session(); return (s && s.cutoff_id) || null; } catch { return null; } };
export function baseOf(ctx) {
  if (ctx.isDemo || !ctx.project) return { project: DEMO.project, day0: DEMO.day0, projectId: 'riverside-30', rev: 'rev 07', demo: true, cid: null };
  return { project: ctx.project, day0: ctx.startDate, projectId: ctx.meta.name || 'project', rev: ctx.meta.rev || 'current', demo: false, cid: openCid() };
}
const SETUP = 'setup'; // record kind: one row (id 1) per version, carried into the next saved version
const setupRow = (base) => { try { return base.cid ? records().loadRecords(base.cid, SETUP)[0] || null : null; } catch { return null; } };
export function inputsFor(base) {
  const row = setupRow(base);
  if (row) { const { id, ...v } = row; return { ...v, rev: base.rev, inherited: v.rev && v.rev !== base.rev ? v.rev : null }; }
  return loadInputs(base.projectId, base.rev) || (base.demo ? demoInputs() : emptyInputs());
}
// Setup calls over the store records: read = inputsFor(base), saveSetup, markSetupReviewed.
const minute = () => new Date().toISOString().slice(0, 16);
/** Save setup inputs. A Contract engineer's save counts as reviewed; anyone else's save needs a new review. */
export function saveSetup(base, inputs, opts = {}) {
  const role = opts.role || 'Planner', when = opts.when || minute();
  return persistSetup(base, { ...inputs, reviewed: role === 'Contract engineer' ? { by: role, when } : null }, { ...opts, role, when });
}
/** Mark the saved setup reviewed: reviewer and time, one audit line; who entered the values is kept. */
export function markSetupReviewed(base, by, when = minute()) {
  return persistSetup(base, { ...inputsFor(base), reviewed: { by, when } }, { role: by, when, note: 'Reviewed by ' + by, keepEntered: true });
}
// into the open version's Projects-store record when there is one, else the costs sidecar
function persistSetup(base, inputs, opts) {
  if (!base.cid) return saveInputs(base.projectId, base.rev, inputs, opts);
  const saved = saveInputs(base.projectId, base.rev, inputs, { ...opts, before: inputsFor(base), write: false });
  records().saveRecord(base.cid, SETUP, { ...saved, id: 1 }, { carry: true });
  return saved;
}
/** Main contract milestone for the time–cost screens: the setup's main row, else the EoT register's governing
 *  milestone through the read-only selector; null = "Contract date not set" (no date is assumed). */
export function mainMilestone(inputs, reg, finishId) {
  const m = ((inputs && inputs.contract) || []).find(c => c.main);
  if (m) return m;
  const g = contractSelector(reg, finishId).milestone;
  return g ? { id: g.id, name: g.name, act: g.act, contractDate: g.contract, ldDate: g.ld, main: true, fromRegister: true } : null;
}
/** Crash slopes from Project setup for the agent's least-cost tool: one {id, maxCutWd, slope} per activity. */
// ponytail: multi-segment options average into one slope per activity; feed crashModel instead if step costs matter.
export function crashSlopes(ctx) {
  const base = baseOf(ctx);
  return Object.entries(optionsFor(base.project, inputsFor(base))).map(([id, os]) => {
    const cap = os.reduce((s, o) => s + o.cap, 0);
    return { id, maxCutWd: cap, slope: os.reduce((s, o) => s + o.total, 0) / cap };
  });
}
export function modelOf(ctx, inputsOverride) {
  const base = baseOf(ctx);
  const cpm = solveCPM(base.project);
  const inputs = ldReferenced(inputsOverride || inputsFor(base));
  const price = cpm.ok ? priceProject(base.project, cpm, inputs, null) : null;
  return { ...base, cpm, inputs, price };
}

// Day index → date (the engine grid is calendar days from day 0). Finishes are exclusive: show the day before.
const pad = (n) => String(n).padStart(2, '0');
export function idxDate(day0, idx, { finish = false, short = false, time = true } = {}) {
  if (idx == null || !day0) return '—';
  const d = new Date(isoToUtc(day0) + (idx - (finish ? 1 : 0)) * DAY);
  const s = pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + (short ? '' : '/' + d.getUTCFullYear());
  return time ? s + (finish ? ' 17:00' : ' 08:00') : s;
}
export const dateIdx = (day0, iso) => (iso ? Math.round((isoToUtc(iso) - isoToUtc(day0)) / DAY) : null);
export const isoDate = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—');
export const k = (v, d = 1) => (v == null || !isFinite(v) ? '—' : v.toFixed(d) + 'k');

// ---- crash scenarios (F21): the ops that built a crash state + the inputs it ran with, so a reopen
// replays to the same finish and total even after setup changes.
const SKEY = 'schedmate.crashScenarios.v1:';
const sget = (k) => { try { return JSON.parse(globalThis.localStorage.getItem(k)) || []; } catch { return memS.get(k) || []; } };
const sset = (k, v) => { memS.set(k, v); try { globalThis.localStorage.setItem(k, JSON.stringify(v)); } catch { /* memory only */ } };
const memS = new Map();
export const opsOf = (state) => state.log.slice(1).map(r => (r.type === 'manual' ? { type: 'manual', id: r.acts[0], days: r.cut } : { type: 'auto' }));
export function replay(model, ops, softened) {
  let s = softened ? model.soften() : model.start();
  for (const o of ops) s = o.type === 'manual' ? model.manual(s, o.id, o.days) : model.step(s);
  return s;
}
// Projects-store record shapes of the Time–Cost area (kind → rows, one list per version):
//   'setup'          one row (id 1, carried): the costs.js emptyInputs() fields + rev, audit[], entered, reviewed
//   'crash-scenario' { id, name, createdAt, rev, inputs, ops, softened, result, end, wd, total } (carried)
//   result (a time–cost result) = { normal: point, now: point, steps }
//   point = { wd, end, calDays, direct, indirect, total } (money null when unpriced, never 0)
const point = (r) => ({ wd: r.wd, end: r.end, calDays: r.calDays ?? null, direct: r.direct ?? null, indirect: r.indirect ?? null, total: r.total ?? null });
export const tcResult = (state) => ({ normal: point(state.log[0]), now: point(state.log[state.log.length - 1]), steps: state.log.length - 1 });
/** Crash scenario record from a crash state; replay(model, ops, softened) rebuilds the state. */
export function scenarioRecord({ id, name, createdAt, rev, inputs, state }) {
  if (!String(name || '').trim()) throw new Error('Scenario name is required');
  const result = tcResult(state);
  return { id: id || 'cs-' + Date.now(), name: String(name).trim(), createdAt: createdAt || new Date().toISOString(), rev: rev ?? null, inputs,
    ops: opsOf(state), softened: !!(state.softened && state.softened.length), result, end: result.now.end, wd: result.now.wd, total: result.now.total };
}
// With a store version (cid) scenarios are 'crash-scenario' records of that version, carried forward; else localStorage.
const SC = 'crash-scenario';
export function listScenarios(projectId, cid) {
  if (cid) { try { return records().loadRecords(cid, SC); } catch { return []; } }
  return sget(SKEY + projectId);
}
export function saveScenario(projectId, sc, cid) {
  if (cid) return records().saveRecord(cid, SC, sc, { carry: true });
  const all = listScenarios(projectId).filter(x => x.id !== sc.id);
  sset(SKEY + projectId, [...all, sc]);
  return sc;
}

// ---- the rest of the app (main Gantt, KPI strip, header): the crash on show is the newer of the applied
// steps and an opened scenario, and only for the project it was run on (tc = ctx.an.timecost).
export function activeCrash(tc, project) {
  if (!tc || !project) return null;
  const c = tc.crash, sc = tc.scenario;
  const h = c && c.project === project && c.hist && c.hist.length > 1 ? { state: c.hist[c.hist.length - 1], at: c.at || 0, name: null, day0: c.day0 } : null;
  const o = sc && sc.project === project && sc.state ? { state: sc.state, at: sc.at || 0, name: sc.name, day0: sc.day0 } : null;
  const pick = h && o ? (o.at >= h.at ? o : h) : h || o;
  if (!pick) return null;
  const log = pick.state.log, normal = log[0], now = log[log.length - 1];
  return { cuts: pick.state.cuts || {}, normal, now, name: pick.name, day0: pick.day0, saved: (normal.wd ?? 0) - (now.wd ?? 0) };
}
// Playback day (index on the time-cost grid from day0) as a day index on another grid starting at startIso.
export const shiftDay = (t, day0, startIso) => (t == null || !day0 || !startIso ? null : t + Math.round((isoToUtc(day0) - isoToUtc(startIso)) / DAY));

// Step log as rows for CSV: head row given by the caller (translated), then one row per step after Normal.
// Paths = activities cut together in that step (more than one means parallel critical paths).
export const logRows = (log, nApplied, fin, head, lab = { applied: 'applied', projected: 'projected' }) => [head, ...log.slice(1).map(r => [
  r.step, r.step < nApplied ? r.type : r.kind, r.acts.join(' + '), r.acts.length, r.cut, r.slope == null ? '' : +r.slope.toFixed(2),
  r.wd, fin(r), r.total == null ? '' : +r.total.toFixed(1), r.step < nApplied ? lab.applied : lab.projected])];

/** Contract/EoT register import (T-37-09): register milestones as setup contract rows. The governing milestone
 *  (register's choice or the one on finishId) becomes the main row; the LD date is contract + in-time awarded EoT. */
export function contractRowsFromRegister(reg, finishId) {
  const gov = contractSelector(reg, finishId).milestone;
  return ((withNoticeDefault(reg) || {}).milestones || []).filter(m => m.id).map(m => { // register notice limit applies
    const l = ldDate(m, calOf(reg)), row = { id: m.id, name: m.name || '', contractDate: m.contract || null, eotWd: l.awarded, ldDate: l.iso, note: m.ld || '' };
    if (m.act) row.act = m.act;
    if (gov && gov.id === m.id) row.main = true;
    return row;
  });
}
const CFIELDS = ['name', 'act', 'contractDate', 'eotWd', 'ldDate', 'note', 'main'];
/** Preview before the import replaces the setup rows: each incoming row is new, changed (with the fields) or same;
 *  setup rows missing from the register are listed as removed. → { rows: [{ id, status, row, was, fields }], counts } */
export function contractImportPreview(current, incoming) {
  const cur = new Map((current || []).map(c => [c.id, c])), inc = new Set(incoming.map(n => n.id));
  const rows = incoming.map(n => {
    const c = cur.get(n.id);
    if (!c) return { id: n.id, status: 'new', row: n, was: null, fields: [] };
    const fields = CFIELDS.filter(k => (k === 'main' ? !!c[k] !== !!n[k] : (c[k] ?? null) !== (n[k] ?? null)));
    return { id: n.id, status: fields.length ? 'changed' : 'same', row: n, was: c, fields };
  });
  for (const c of current || []) if (!inc.has(c.id)) rows.push({ id: c.id, status: 'removed', row: c, was: c, fields: [] });
  const counts = { new: 0, changed: 0, same: 0, removed: 0 };
  for (const r of rows) counts[r.status]++;
  return { rows, counts };
}

// T-40-10 · a crash state's cuts ({ id: working days }) as agent duration edits (Accept applies them).
// An in-progress activity loses the cut from its duration, which shortens its remaining work by the same days.
export function crashEdits(project, cuts) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  return Object.entries(cuts || {}).filter(([id, c]) => c > 0 && map.has(id))
    .map(([id, c]) => { const a = map.get(id); return { activityId: id, activityName: a.name, field: 'duration', before: a.dur, after: Math.max(0, a.dur - c) }; });
}
