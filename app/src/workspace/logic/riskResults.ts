// Risk menu dialogs (board S-04): the pure logic of the Risk results window F98 and of the Risk menu state. Nothing here touches the app; a window turns the
// returned project into ONE api.commit (one Undo step). Built on the stored data that already exists: the Monte Carlo setup (ext.F66, mcSetup.js), the
// optimistic / pessimistic versions (ext.F60, riskScenarios.js) and the fixed targets of Analyze risks (ext.F63).
//   riskState(project)                          counts for the menu: { runs, trends, opt, pes, scen, impact, stored }
//   percentilesOf(run)                          the P50 / P80 / P90 the dialog offers
//   valuesModel(project, run, p, startIso)      Now vs From-MC rows (finish, duration, cost) and the refusal when the MC finish is before the data date
//   applyValues(project, run, p)                { project, changed, costChanged, snapshot } durations (and, per the write mode, fixed costs) at the p-th percentile of the run's own inputs
//   setWriteMode(project, mode)                 the allowlist of fields Set values may write (ext.F66.write: dur | durcost | any), default dur
//   parseScenarios(text, project, startIso)     the scenarios file -> { ok, rows (slot, name, durs, finish), unknown, mlDiff } or { ok:false, error }
//   applyImport(project, parsed, replace)       optimistic and pessimistic durations written to ext.F60
//   exportScenarios(project, opts, startIso, names)   the three versions as a JSON file in the import format -> { name, file, text }
//   deleteModel(project) / applyDelete(project, keys)   the three result sets and their removal
//   setToVersion(project, which)                the project's durations set to the optimistic / pessimistic version
// ASSUMED (no Spider documentation or probe): P50 / P80 / P90 are the percentiles offered; the export is JSON only, carries the import format plus optional finish / cost / loads per scenario; "set values" writes activity durations, not project dates
// (the project has no finish field); the scenarios file format below; "impact results" = the targets Analyze risks fixed (ext.F63.fixed).
import { setupOf, setProjectValues, WRITE_MODES, ALLOW, writeModeOf } from './mcSetup.js';
import { scenOf, setDur, variantProject, evaluate, WHICH } from './riskScenarios.js';
import { finishDayOfWd, isoOf } from './projectProps.js';
import { finishDayOf } from '../../util/finishDay.js';
import { riskState, hasOverrides } from './riskMenu.ts';
export { riskState, WRITE_MODES, ALLOW, writeModeOf };

export interface ValuesRow {
  key: 'finish' | 'duration' | 'cost';
  now: string | number | null;
  mc: string | number | null;
  change: number | null;
  pct?: number | null;
  unit: 'days' | 'wd' | 'cost';
}

export interface ValuesModel {
  p: number;
  ok: boolean;
  refused: 'before_dd' | null;
  rows: ValuesRow[];
}

export interface ParsedScenarioRow {
  slot: string;
  name: string;
  durs: Record<string, number>;
  finish: string;
}

export type ParseScenariosResult =
  | { ok: true; rows: ParsedScenarioRow[]; unknown: number; mlDiff: number }
  | { ok: false; error: 'json' | 'shape' | 'count' | 'order'; n?: number; id?: string };

export interface ExportScenariosOptions {
  dates?: boolean;
  costs?: boolean;
  loads?: boolean;
}

export interface DeleteModelRow {
  key: 'mc' | 'scen' | 'impact';
  n: number;
  runs?: number;
  trends?: number;
  last?: string;
}

export const PCTS = Object.freeze([50, 80, 90] as const);
// ------------------------------------------------------------------ set project values from Monte Carlo
export const percentilesOf = (run: Record<string, any> | null | undefined): number[] => PCTS.filter(p => run && run.p && run.p[p] != null);
const usable = (run: Record<string, any> | null | undefined): boolean => !!(run && run.inputs && !run.inputs.truncated && run.inputs.inputs);

export function valuesModel(project: Record<string, any>, run: Record<string, any> | null | undefined, p: number, startIso: string): ValuesModel {
  const now: any = evaluate(project), mcWd: number | null = run && run.p ? run.p[p] : null, dd = project.dataDate | 0;
  const nowDay = now.ok ? finishDayOf(now.finish) : null, mcDay = mcWd == null ? null : finishDayOfWd(project, mcWd);
  const cost: number | null = run && run.cost ? run.cost[p] : null, d = (a: number | null, b: number | null): number | null => (a == null || b == null ? null : b - a);
  return {
    p, ok: now.ok && mcWd != null,
    refused: mcDay != null && mcDay < dd ? 'before_dd' : null,
    rows: [
      { key: 'finish', now: nowDay == null ? '' : isoOf(nowDay, startIso), mc: mcDay == null ? '' : isoOf(mcDay, startIso), change: d(nowDay, mcDay), unit: 'days' },
      { key: 'duration', now: now.ok ? now.wd : null, mc: mcWd, change: d(now.ok ? now.wd : null, mcWd), unit: 'wd' },
      { key: 'cost', now: now.ok ? Math.round(now.cost) : null, mc: cost == null ? null : Math.round(cost), change: d(now.ok ? now.cost : null, cost), pct: now.ok && now.cost && cost != null ? (cost - now.cost) / now.cost * 100 : null, unit: 'cost' },
    ],
  };
}

/** The durations at the p-th percentile of the inputs the run was fed (run.inputs, QSR-014); a run stored without them uses the setup as it is now. */
export function applyValues(project: Record<string, any>, run: Record<string, any> | null | undefined, p: number) {
  const r = setProjectValues(project, setupOf(project), p, usable(run) ? run!.inputs.inputs : undefined);
  return { ...r, snapshot: usable(run) };
}

/** Apply N values (board S-04): the fields ticked in the table. Finish and duration are both carried by the activity durations, the cost by the fixed costs that follow the changed durations (write mode durcost / any), so nothing is written when neither finish nor duration is ticked or no duration changes. */
export const applyCount = (tick: { finish?: boolean; duration?: boolean }, mode: string, changed: number): number => (!changed || !(tick.finish || tick.duration) ? 0 : (tick.finish ? 1 : 0) + (tick.duration ? 1 : 0) + (mode !== 'dur' ? 1 : 0));

/** the project with the write mode stored (an unknown mode is stored as the default); no re-solve, the caller commits or setExt's it */
export function setWriteMode(project: Record<string, any>, mode: string): Record<string, any> {
  const w = WRITE_MODES.includes(mode) ? mode : 'dur';
  return { ...project, ext: { ...(project.ext || {}), F66: { ...setupOf(project), write: w } } };
}

// ------------------------------------------------------------------ import three scenarios (file format ASSUMED)
const withDurs = (project: Record<string, any>, durs: Record<string, number>) => ({ ...project, activities: project.activities.map((a: any) => (a.id in durs && a.status !== 'Complete' ? { ...a, dur: durs[a.id] } : a)) });

export function parseScenarios(text: string, project: Record<string, any>, startIso: string): ParseScenariosResult {
  let j: any; try { j = JSON.parse(text); } catch { return { ok: false, error: 'json' }; }
  const list = Array.isArray(j) ? j : j && j.scenarios;
  if (!Array.isArray(list)) return { ok: false, error: 'shape' };
  if (list.length !== 3) return { ok: false, error: 'count', n: list.length };
  if (!list.every((x: any) => x && typeof x === 'object' && (x.durations || x.durs) && typeof (x.durations || x.durs) === 'object')) return { ok: false, error: 'shape' };
  const bySlot = list.every((x: any) => WHICH.includes(x.slot)) && new Set(list.map((x: any) => x.slot)).size === 3;
  const ordered = bySlot ? WHICH.map((w: string) => list.find((x: any) => x.slot === w)) : list;
  const by = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), seen = new Set<string>();
  const rows: ParsedScenarioRow[] = ordered.map((x: any, i: number) => {
    const durs: Record<string, number> = {};
    for (const [id, v] of Object.entries(x.durations || x.durs)) {
      if (!by.has(id)) { seen.add(id); continue; }
      const n = Math.round(+(v as any));
      if (v === null || v === '' || !Number.isFinite(n) || n < 0) continue;
      durs[id] = n;
    }
    const ev: any = evaluate(withDurs(project, durs), project);
    return { slot: WHICH[i], name: String(x.name || ''), durs, finish: ev.ok ? isoOf(finishDayOf(ev.finish), startIso) : '' };
  });
  const [o, m, pe] = rows;
  for (const a of project.activities) {
    if (a.status === 'Complete') continue;
    const ml = a.dur, od = o.durs[a.id] ?? ml, pd = pe.durs[a.id] ?? ml;
    if (od > ml || pd < ml) return { ok: false, error: 'order', id: a.id };
  }
  const mlDiff = Object.entries(m.durs).filter(([id, d]) => by.get(id).status !== 'Complete' && d !== by.get(id).dur).length;
  return { ok: true, rows, unknown: seen.size, mlDiff };
}

export function applyImport(
  project: Record<string, any>,
  parsed: { rows: ParsedScenarioRow[] },
  replace: boolean,
): { ok: false; error: 'exists' } | { ok: true; project: Record<string, any>; n: number } {
  const s: any = scenOf(project);
  if (!replace && (hasOverrides(s.opt) || hasOverrides(s.pes))) return { ok: false, error: 'exists' };
  let p = project, n = 0;
  if (replace) for (const w of ['opt', 'pes']) for (const id of Object.keys(s[w].durs)) p = setDur(p, w, id, null);
  const by = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  for (const w of ['opt', 'pes']) for (const [id, d] of Object.entries(parsed.rows.find(r => r.slot === w)!.durs)) if (d !== by.get(id).dur) { p = setDur(p, w, id, d); n++; }
  return { ok: true, project: p, n };
}

// ------------------------------------------------------------------ export three scenarios (JSON only; the file imports again as it is)
/** opts = { dates, costs, loads }. Durations are always written (activities of the open plan that are not finished: the import format). Extra keys are ignored by parseScenarios. */
export function exportScenarios(
  project: Record<string, any>,
  opts: ExportScenariosOptions = {},
  startIso = '',
  names: Record<string, string> = {},
) {
  const base: string[] = project.activities.filter((a: any) => a.status !== 'Complete').map((a: any) => a.id);
  const scenarios = WHICH.map((w: string) => {
    const v: any = variantProject(project, w), by = new Map<string, any>(v.activities.map((a: any) => [a.id, a])), ev: any = evaluate(v, project);
    const o: Record<string, any> = { slot: w, name: names[w] || w, durations: {} as Record<string, number> };
    for (const id of base) if (by.has(id)) o.durations[id] = by.get(id).dur;
    if (opts.dates && ev.ok) { o.finish = isoOf(finishDayOf(ev.finish), startIso); o.durationWd = ev.wd; }
    if (opts.costs && ev.ok) o.cost = { direct: Math.round(ev.direct), indirect: Math.round(ev.indirect), total: Math.round(ev.cost) };
    if (opts.loads) { o.loads = {}; for (const a of v.activities) for (const [r, n] of Object.entries(a.req || {})) o.loads[r] = (o.loads[r] || 0) + (a.dur || 0) * (+(n as any) || 0); } // unit-days per resource
    return o;
  });
  const file = { scenarios };
  return { name: 'scenarios-' + (String(project.name || 'project').replace(/[^\w.-]+/g, '-').slice(0, 40) || 'project') + '.json', file, text: JSON.stringify(file, null, 2) };
}

// ------------------------------------------------------------------ delete risk results
/** The three result sets of the Delete dialog. Three-scenario results are computed live from the optimistic / pessimistic inputs (kept), so none is stored: n = 0. */
export function deleteModel(project: Record<string, any>): DeleteModelRow[] {
  const s: any = setupOf(project), last = s.runs.length ? s.runs[s.runs.length - 1].at || '' : '', st = riskState(project);
  return [
    { key: 'mc', n: s.runs.length + s.trends.length, runs: s.runs.length, trends: s.trends.length, last },
    { key: 'scen', n: 0 },
    { key: 'impact', n: st.impact },
  ];
}
export function applyDelete(project: Record<string, any>, keys: string[]): Record<string, any> {
  const ext = { ...(project.ext || {}) };
  if (keys.includes('mc') && ext.F66) ext.F66 = { ...ext.F66, runs: [], trends: [] };
  if (keys.includes('impact') && ext.F63) ext.F63 = { ...ext.F63, fixed: null };
  return { ...project, ext };
}

// ------------------------------------------------------------------ set the project to the optimistic / pessimistic version
/** Durations of the stored version written into the open plan; finished and in-progress activities keep theirs (history, and remaining duration is not a version value). */
export function setToVersion(project: Record<string, any>, which: string): { project: Record<string, any>; changed: Array<{ id: string; from: number; to: number }> } {
  const v = new Map<string, any>(variantProject(project, which).activities.map((a: any) => [a.id, a])), changed: Array<{ id: string; from: number; to: number }> = [];
  const activities = project.activities.map((a: any) => {
    const b = v.get(a.id);
    if (!b || a.status === 'Complete' || a.status === 'Active' || b.dur === a.dur) return a;
    changed.push({ id: a.id, from: a.dur, to: b.dur });
    return { ...a, dur: b.dur };
  });
  return { project: { ...project, activities }, changed };
}

/** Save the open version first (Save version) when the project is a saved one; false = the save failed or was refused, so nothing may be written. */
export async function saveFirst(api: Record<string, any>): Promise<{ ok: true; version: string | null } | { ok: false }> {
  const app = api.app, a = app.projActive ? app.projActive() : null;
  if (!a) return { ok: true, version: null };
  const c = await app.projSaveVersion(a.cutoff.id);
  return c ? { ok: true, version: c.label } : { ok: false };
}

/** Risk > Three scenarios > Set project to optimistic / pessimistic: version saved first, then one commit (one Undo step). */
export async function runSetToVersion(api: any, which?: string) {
  const wKey = which || 'opt';
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.s4.' + k, v), w = t('w_' + wKey);
  if (!setToVersion(api.project(), wKey).changed.length) { api.toast(t('set_none')); return null; }
  if (!(await saveFirst(api)).ok) { api.toast(t('save_failed')); return null; }
  const r = setToVersion(api.project(), wKey), c = api.commit(r.project, t('set_label', { w }));
  if (c && c.ok === false) { api.toast(String(c.error)); return null; }
  api.toast(t('set_done', { w, n: r.changed.length }));
  return r;
}
/** Working-day duration of a plan, the figure the Set values preview shows for the plan the Apply would leave behind. */
export const afterWd = (project: Record<string, any>): number | null => { const e: any = evaluate(project); return e.ok ? e.wd : null; };
