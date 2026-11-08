// Development shelf on Projects home (C2, docs/roadmap/skedy-principal-planner.md): the Skedy scenario runs and the road update cycle,
// saved runs, and the periodic update of a real project. Logic only; the panels are DevFolder.jsx. Agent code loads on first run.
import { OFFSHORE_SCENARIOS } from '../agent/samples/offshoreScenarios.js';
import { latestCutoff, fmtDate, addDays } from './store.js';
import { tr } from '../i18n/index.js';

// shortcut: industry-pack references (agent/industry INDUSTRY_PACKS) are not on this branch; add one row each here when that module lands.
export const RUN_KIND = 'skedy-run';
const CODES = { 'reuse-total': 'DEV-TOTAL', 'reuse-topside': 'DEV-TOPSIDE', 'two-platforms': 'DEV-TWOPLAT' }; // project codes stay short (the store caps them)
const ROAD = { key: 'road-cycle', code: 'DEV-ROAD', name: '1 km road: update cycle (5 versions)', kind: 'cycle', acts: 17 };
export const devItems = () => [...OFFSHORE_SCENARIOS.map(s => ({ key: s.id, name: s.name, kind: 'benchmark', code: CODES[s.id] || 'DEV-' + s.id.slice(0, 8).toUpperCase(), acts: (s.reference.activities || []).length, scenario: s })), ROAD];
const code = (it) => it.code;
const ago = (a) => String(a || '').slice(0, 10);

/** Saved runs of every project the store lists: [{ ...record, p, cid }], newest first. */
export function savedRuns(pv) {
  const out = [];
  try { for (const p of pv.rows) for (const c of p.cutoffs || []) for (const r of pv.store.loadRecords(c.id, RUN_KIND)) out.push({ ...r, p, cid: c.id }); } catch { /* no store: no runs */ }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Shelf rows: one per scenario, then one per saved run. */
export function devRows(pv) {
  const runs = savedRuns(pv), items = devItems(), name = (id) => (items.find(i => i.key === id) || {}).name || id;
  const scen = items.map(it => {
    const last = runs.find(r => r.scenario === it.key);
    return { key: it.key, name: it.name, code: code(it), item: it, edited: last ? ago(last.at) : '',
      details: [tr('ws.dv.kind_' + it.kind), tr('ws.dv.acts', { n: it.acts }), last ? tr('ws.dv.last', { score: last.score ?? '-', date: fmtDate(ago(last.at)) }) : tr('ws.dv.never')].join(' · ') };
  });
  const saved = runs.map(r => ({ key: 'run:' + r.p.id + ':' + r.id, name: name(r.scenario), code: 'RUN', run: r, edited: ago(r.at),
    details: [tr('ws.dv.kind_run'), r.score != null ? tr('ws.dv.run_score', { score: r.score }) : (r.periods || []).length + ' periods', r.p.code].join(' · ') }));
  return [...scen, ...saved];
}

const sleep = () => new Promise(r => setTimeout(r, 0)); // let the busy state paint before the synchronous run

async function roadVersions() {
  const { spiderToProject } = await import('../io/spider.js');
  return Promise.all([1, 2, 3, 4, 5].map(async n => {
    const res = await fetch(`/uploads/spider-demo/1km_road_${n}.json`);
    if (!res.ok) throw new Error('1km_road_' + n + '.json: HTTP ' + res.status);
    const { project } = spiderToProject(await res.text());
    return { label: 'v' + n, project, startDate: project.startDate };
  }));
}

/** Run an item in the browser → { kind: 'scenario', id, stages, score, pending } | { kind: 'cycle', id, periods }. */
export async function runDev(item) {
  await sleep();
  if (item.kind === 'cycle') {
    const { updateCycle } = await import('../agent/update/periodUpdate.js');
    return { kind: 'cycle', id: item.key, periods: updateCycle(await roadVersions()) };
  }
  const { runScenario } = await import('../agent/workflow/scenarioRun.js');
  return { kind: 'scenario', ...(await runScenario(item.scenario)) };
}

async function projectOf(item) {
  if (item.kind === 'cycle') { const v = (await roadVersions()).pop(); return { project: v.project, startDate: v.startDate }; }
  const [E, { scheduleApi }, { checkSpec }] = await Promise.all([import('../engine/engine.js'), import('../agent/scheduleApi.js'), import('../agent/scheduleBuilder.js')]);
  const start = (item.scenario.answers && item.scenario.answers.start) || '2026-11-02';
  return { project: checkSpec(scheduleApi({ E }), item.scenario.reference, item.scenario.answers, start).project, startDate: start };
}

/** The project that holds this item's reference schedule (created once, found again by its note). */
export async function ensureDevProject(pv, item) {
  const note = 'skedy-dev:' + item.key, have = pv.rows.find(r => r.notes === note);
  if (have) return have;
  return pv.createDev({ ...(await projectOf(item)), name: item.name, code: code(item), notes: note });
}

/** Keep a run as a record on the project's current version. Stage turns keep what the table shows, not the engine edits. */
export function saveDevRun(pv, p, item, result) {
  const stages = (result.stages || []).map(s => ({ ...s, turns: (s.turns || []).map(({ got, ...t }) => ({ ...t, got: got ? { kind: got.kind, value: got.value, ids: got.ids } : null })) }));
  const at = new Date().toISOString();
  const rec = { id: item.key + '-' + at.replace(/\D/g, ''), scenario: item.key, at, score: result.score ?? null, stages, pending: result.pending || [],
    ...(result.periods ? { periods: result.periods.map(({ label, dataDate, finish, critical, floatErosion, narrative }) => ({ label, dataDate, finish, critical, floatErosion, narrative })) } : {}) };
  return pv.store.saveRecord(latestCutoff(p).id, RUN_KIND, rec);
}

export const CADENCES = ['weekly', 'monthly'];
/** Next update due after the project's latest version, on the chosen cadence. */
export async function nextDue(p, cadence) {
  const last = latestCutoff(p);
  if (!last) return null;
  const { cadenceDates } = await import('../agent/update/periodUpdate.js');
  return cadenceDates(last.cutoff_date, cadence, addDays(last.cutoff_date, 62))[0] || null;
}

/** Update the project's schedule story: first version = baseline, last two = previous and current. Reads versions only. */
export async function runProjectUpdate(pv, p, cadence) {
  const cuts = [...p.cutoffs].sort((a, b) => String(a.cutoff_date).localeCompare(String(b.cutoff_date)) || a.ver - b.ver);
  if (cuts.length < 2) throw new Error(tr('ws.dv.uc_need'));
  const revs = [];
  for (const c of cuts) { const v = await pv.store.loadVersion(c.id); revs.push({ label: c.label, cutoff: c.cutoff_date, project: v.project, startDate: v.startDate || c.cutoff_date }); }
  const [{ runUpdate }, { runPeriod, periodRecord, savePeriod }] = await Promise.all([import('../agent/update/periodUpdate.js'), import('../analysis/forensics/monthly.js')]);
  const upd = runUpdate({ baseline: revs[0], previous: revs[revs.length - 2], current: revs[revs.length - 1] });
  let saved = null;
  try {
    const run = runPeriod(revs); // the monthly record is the existing one; the update rides on it
    savePeriod(pv.store, cuts[cuts.length - 1].id, { ...periodRecord(run), update: { cadence, at: new Date().toISOString(), narrative: upd.narrative, finish: upd.finish } });
    saved = { ym: run.periods[run.at].ym };
  } catch (e) { saved = { error: e.message }; }
  return { ...upd, saved };
}
