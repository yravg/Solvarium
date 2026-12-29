// Development shelf on Projects home (C2, docs/roadmap/skedy-principal-planner.md): the Skedy scenario runs and the road update cycle,
// saved runs, and the periodic update of a real project. Logic only; the panels are DevFolder.jsx. Agent code loads on first run.
import { OFFSHORE_SCENARIOS } from '../agent/samples/offshoreScenarios.ts';
import { latestCutoff, fmtDate, addDays } from './store.js';
import { planWhatIfs, savedPlan } from '../agent/workflow/explore.js';
import { tr } from '../i18n/index.js';
import { withDevAgreement } from '../analysis/contract/devAgreement.ts'; // CT-08: every development project carries a synthetic agreement
import { INDUSTRY_PACKS, detectIndustry, packById } from '../agent/industry/index.js';

export interface DevItem {
  key: string;
  name: string;
  kind: 'benchmark' | 'pack' | 'cycle';
  code: string;
  acts: number;
  scenario?: Record<string, any>;
  cadence?: string;
}

export interface DevSavedRun {
  id: string;
  scenario: string;
  at: string;
  score: number | null;
  stages?: any[];
  pending?: any[];
  periods?: any[];
  p: Record<string, any>;
  cid: string;
}

export interface DevRow {
  key: string;
  name: string;
  code: string;
  item: DevItem;
  p: Record<string, any> | null;
  runs: DevSavedRun[];
  edited: string;
  details: string;
}

export type DevCadence = 'weekly' | 'monthly';

export const RUN_KIND = 'skedy-run';
const CODES: Record<string, string> = { 'reuse-total': 'DEV-TOTAL', 'reuse-topside': 'DEV-TOPSIDE', 'two-platforms': 'DEV-TWOPLAT' }; // project codes stay short (the store caps them)
const ROAD: DevItem = { key: 'road-cycle', code: 'DEV-ROAD', name: 'Solvarium bridge: update cycle (5 versions)', kind: 'cycle', acts: 40 };
const packName = (p: Record<string, any>): string => String(p.label).split(' (')[0];
// pack references have no planner turns: build, review and impact still run
const packScenario = (p: Record<string, any>): Record<string, any> => ({ id: 'pack-' + p.id, name: packName(p), answers: p.reference.answers, reference: p.reference.spec, planner: p.reference.planner, turns: p.reference.turns || [] });

export const devItems = (): DevItem[] => [
  ...OFFSHORE_SCENARIOS.map((s: any): DevItem => ({ key: s.id, name: s.name, kind: 'benchmark', code: CODES[s.id] || 'DEV-' + String(s.id).slice(0, 8).toUpperCase(), acts: (s.reference.activities || []).length, scenario: s })),
  ...INDUSTRY_PACKS.map((p: any): DevItem => ({ key: 'pack-' + p.id, name: packName(p), kind: 'pack', code: 'DEVP-' + String(p.id).replace(/-/g, '').slice(0, 6).toUpperCase(), acts: p.reference.spec.activities.length, scenario: packScenario(p), cadence: p.cadence })),
  ROAD,
];
export const DEV_NOTE = 'skedy-dev:';
/** A development project: seeded from a scenario, kept apart from My projects. */
export const isDev = (p: { notes?: unknown }): boolean => String(p.notes || '').startsWith(DEV_NOTE);
const ago = (a: unknown): string => String(a || '').slice(0, 10);

/** Saved runs of every project the store lists: [{ ...record, p, cid }], newest first. */
export function savedRuns(pv: Record<string, any>): DevSavedRun[] {
  const out: DevSavedRun[] = [];
  if (!pv.store) return out; // no store: no runs
  for (const p of pv.rows) for (const c of p.cutoffs || []) for (const r of pv.store.loadRecords(c.id, RUN_KIND)) out.push({ ...r, p, cid: c.id });
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Shelf rows: one per development project (seeded or not yet), with its latest saved run. */
export function devRows(pv: Record<string, any>): DevRow[] {
  const runs = savedRuns(pv);
  return devItems().map(it => {
    const p = pv.rows.find((x: any) => x.notes === DEV_NOTE + it.key) || null, mine = p ? runs.filter(r => r.p.id === p.id) : [], last = mine[0];
    return {
      key: it.key, name: it.name, code: p ? p.code : it.code, item: it, p, runs: mine, edited: last ? ago(last.at) : '',
      details: [tr('ws.dv.kind_' + it.kind), tr('ws.dv.acts', { n: it.acts }), last ? tr('ws.dv.last', { score: last.score ?? '-', date: fmtDate(ago(last.at)) }) : tr('ws.dv.never')].join(' · '),
    };
  });
}

const sleep = (): Promise<void> => new Promise(r => setTimeout(r, 0)); // let the busy state paint before the synchronous run

async function roadVersions(): Promise<Array<{ label: string; project: Record<string, any>; startDate: string }>> {
  const { spiderToProject } = await import('../io/spider.js');
  return Promise.all([1, 2, 3, 4, 5].map(async n => {
    const res = await fetch(`/uploads/solvarium-demo/corridor_${n}.json`);
    if (!res.ok) throw new Error('corridor_' + n + '.json: HTTP ' + res.status);
    const { project } = spiderToProject(await res.text());
    return { label: 'v' + n, project, startDate: project.startDate };
  }));
}

/** Run an item in the browser → { kind: 'scenario', id, stages, score, pending } | { kind: 'cycle', id, periods }. */
export async function runDev(item: DevItem): Promise<Record<string, any>> {
  await sleep();
  if (item.kind === 'cycle') {
    const { updateCycle } = await import('../agent/update/periodUpdate.ts');
    return { kind: 'cycle', id: item.key, periods: updateCycle(await roadVersions()) };
  }
  const { runScenario } = await import('../agent/workflow/scenarioRun.ts');
  return { kind: 'scenario', ...(await runScenario(item.scenario)) };
}

async function projectOf(item: DevItem): Promise<{ project: Record<string, any>; startDate: string }> {
  if (item.kind === 'cycle') { const v = (await roadVersions()).pop()!; return { project: v.project, startDate: v.startDate }; }
  const [E, { scheduleApi }, { checkSpec }] = await Promise.all([import('../engine/engine.js'), import('../agent/scheduleApi.js'), import('../agent/scheduleBuilder.js')]);
  const start = (item.scenario?.answers && item.scenario.answers.start) || '2026-11-02';
  return { project: checkSpec(scheduleApi({ E }), item.scenario!.reference, item.scenario!.answers, start).project, startDate: start };
}

/** The development project of this item: found by its note, else created (the road with its five versions, v1 the baseline). */
export async function ensureDevProject(pv: Record<string, any>, item: DevItem): Promise<Record<string, any>> {
  const have = pv.rows.find((r: any) => r.notes === DEV_NOTE + item.key);
  if (have) return have;
  const base = { name: item.name, code: item.code, notes: DEV_NOTE + item.key };
  if (item.kind !== 'cycle') { const o = await projectOf(item); return pv.createDev({ ...o, project: withDevAgreement(o.project, item, o.startDate), ...base }); }
  const vs = await roadVersions();
  const wa = (v: { project: Record<string, any> }) => withDevAgreement(v.project, item, vs[0].startDate); // one agreement over all five versions
  return pv.createDev({ project: wa(vs[0]), startDate: vs[0].startDate, ...base, versions: vs.slice(1).map(v => ({ project: wa(v), startDate: v.startDate })) });
}

/** Create every missing development project, one at a time; onStep(done, total) after each. Safe to repeat. */
export async function seedDev(pv: Record<string, any>, onStep?: (done: number, total: number) => void): Promise<number> {
  const todo = devItems().filter(it => !pv.rows.some((r: any) => r.notes === DEV_NOTE + it.key));
  let n = 0;
  for (const it of todo) { await ensureDevProject(pv, it); if (onStep) onStep(++n, todo.length); }
  return n;
}

/** Keep a run as a record on the project's current version. Stage turns keep what the table shows, not the engine edits. */
export function saveDevRun(pv: Record<string, any>, p: Record<string, any>, item: DevItem, result: Record<string, any>): unknown {
  const stages = (result.stages || []).map((s: any) => ({ ...s, turns: (s.turns || []).map(({ got, ...t }: any) => ({ ...t, got: got ? { kind: got.kind, value: got.value, ids: got.ids } : null })) }));
  const at = new Date().toISOString();
  const rec = {
    id: item.key + '-' + at.replace(/\D/g, ''), scenario: item.key, at, score: result.score ?? null, stages, pending: result.pending || [],
    ...(result.periods ? { periods: result.periods.map(({ label, dataDate, finish, critical, floatErosion, narrative }: any) => ({ label, dataDate, finish, critical, floatErosion, narrative })) } : {}),
  };
  return pv.store.saveRecord(latestCutoff(p).id, RUN_KIND, rec);
}

export const CADENCES: readonly DevCadence[] = ['weekly', 'monthly'];
/** Cadence a pack recommends for a project of this name; monthly when no pack matches. */
export const defaultCadence = (name: string): DevCadence => { const p = INDUSTRY_PACKS.find((x: any) => x.id === detectIndustry(name)); return p && CADENCES.includes(p.cadence as DevCadence) ? (p.cadence as DevCadence) : 'monthly'; };
/** Next update due after the project's latest version, on the chosen cadence. */
export async function nextDue(p: Record<string, any>, cadence: string): Promise<string | null> {
  const last = latestCutoff(p);
  if (!last) return null;
  const { cadenceDates } = await import('../agent/update/periodUpdate.ts');
  return cadenceDates(last.cutoff_date, cadence, addDays(last.cutoff_date, 62))[0] || null;
}

/** Update the project's schedule story: first version = baseline, last two = previous and current. Reads versions only. */
export async function runProjectUpdate(pv: Record<string, any>, p: Record<string, any>, cadence: string): Promise<Record<string, any>> {
  const cuts = [...p.cutoffs].sort((a: any, b: any) => String(a.cutoff_date).localeCompare(String(b.cutoff_date)) || a.ver - b.ver);
  if (cuts.length < 2) throw new Error(tr('ws.dv.uc_need'));
  const revs: Array<{ label: string; cutoff: string; project: Record<string, any>; startDate: string }> = [];
  for (const c of cuts) { const v = await pv.store.loadVersion(c.id); revs.push({ label: c.label, cutoff: c.cutoff_date, project: v.project, startDate: v.startDate || c.cutoff_date }); }
  const [{ runUpdate }, { runPeriod, periodRecord, savePeriod }] = await Promise.all([import('../agent/update/periodUpdate.ts'), import('../analysis/forensics/monthly.ts')]);
  const upd = runUpdate({ baseline: revs[0], previous: revs[revs.length - 2], current: revs[revs.length - 1] });
  let saved: { ym: string } | { error: string } | null = null;
  try {
    const run = runPeriod(revs); // the monthly record is the existing one; the update rides on it
    if (run) {
      savePeriod(pv.store, cuts[cuts.length - 1].id, { ...periodRecord(run), update: { cadence, at: new Date().toISOString(), narrative: upd.narrative, finish: upd.finish } });
      saved = { ym: run.periods[run.at].ym };
    }
  } catch (e) { saved = { error: e instanceof Error ? e.message : String(e) }; }
  return { ...upd, saved };
}

/** Explore scenarios (agent/workflow/explore.js) on the project's current version: the project, its start date and the planner's preset what-ifs (the panel streams the solutions). */
export async function exploreRun(pv: Record<string, any>, row: DevRow): Promise<{ project: Record<string, any>; startDate: string; own: boolean; pack: unknown; presets: unknown[] }> {
  const v = await (row.p ? pv.store.loadVersion(latestCutoff(row.p).id) : projectOf(row.item));
  const project = v.project, it = row.item, pack = packById(it.kind === 'pack' ? it.key.slice(5) : it.kind === 'benchmark' ? 'offshore-oil-gas' : detectIndustry(row.name));
  await sleep();
  const own = (project.dayCost || 0) > 0 || project.resources.some((r: any) => (r.rate || 0) > 0); // no rates of its own: the costs are the synthetic table
  return { project, startDate: v.startDate, own, pack, presets: (planWhatIfs as (p: any, pack: any) => unknown[])(project, pack).slice(0, 5) };
}

/** Apply one solution as a NEW version of the development project (never edits the current one): its crew durations and dates, held by start-no-earlier-than where the explorer's crew pool delayed them. */
export async function exploreApply(pv: Record<string, any>, row: DevRow, ex: { project: Record<string, any>; startDate: string }, scen: { name: string; levers: unknown }, sol: unknown): Promise<{ code: string; label: string }> {
  const p = row.p || await ensureDevProject(pv, row.item);
  const project = savedPlan(ex.project, scen.levers, sol); // the solution's crews and dates, without the explorer's labour-crew pool
  const c = await pv.store.saveVersion(latestCutoff(p).id, { project, startDate: ex.startDate, notes: tr('ws.dv.ex_applied_note', { name: scen.name }) });
  return { code: p.code, label: c.label };
}
