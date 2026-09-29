// What the Time–Cost screens work on: the demo engine project (Riverside · 30, rev 07) or the open project,
// plus its stored inputs. Plain JS so tests can call it.
import { solveCPM } from '../../engine/engine.js';
import { DEMO, demoInputs, isoToUtc } from './demo.js';
import { loadInputs, emptyInputs, priceProject } from './costs.js';

const DAY = 86400000;
export function baseOf(ctx) {
  if (ctx.isDemo || !ctx.project) return { project: DEMO.project, day0: DEMO.day0, projectId: 'riverside-30', rev: 'rev 07', demo: true };
  return { project: ctx.project, day0: ctx.startDate, projectId: ctx.meta.name || 'project', rev: ctx.meta.rev || 'current', demo: false };
}
export function inputsFor(base) {
  return loadInputs(base.projectId, base.rev) || (base.demo ? demoInputs() : emptyInputs());
}
export function modelOf(ctx, inputsOverride) {
  const base = baseOf(ctx);
  const cpm = solveCPM(base.project);
  const inputs = inputsOverride || inputsFor(base);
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
export function listScenarios(projectId) { return sget(SKEY + projectId); }
export function saveScenario(projectId, sc) {
  const all = listScenarios(projectId).filter(x => x.id !== sc.id);
  sset(SKEY + projectId, [...all, sc]);
  return sc;
}
