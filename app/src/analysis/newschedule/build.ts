// New schedule wizard (PRD NS-S3/S4): answers (+ optional dropped file) -> a solved engine project.
// Pure: no React, no DOM, no clock (today is passed in), no engine import (the `schedule` API object from agent/scheduleApi.js reaches it).
//
// Contract
//   buildProject(state, { schedule, file = null, mergeOpts = {}, today }) -> { ok, project, plan, problems, warnings, finish, dates }
//     state     questions.ts state { answers, given, cites }
//     file      fileToAnswers result (or a bare project { activities }): merged into the pack template with merge.ts; pack 'none' + file = the file is the base
//     plan      mergePlan result or null
//     problems  { kind, id, pred? } named like scheduleBuilder.checkSpec: bad_duration missing_pred duplicate no_logic loop unsolvable over_cap, plus
//               no_base (no pack and no file), bad_start. ok is true only with none. Nothing throws.
//     warnings  { kind: 'milestone_unmatched' | 'progress_not_applied' | merge warnings (duplicate_file_id, ...) }
//     dates     { id: { start, finish } } ISO, finish 'yyyy-mm-dd' of the last activity. Same input -> byte-identical JSON.
// Answers applied: identity (name, pack template), dates (start = day 0, data date, target -> deadlineWd), week + holidays + extra calendars,
// units (currency), structure (ids renumbered prefix + step, only when answered), resources (caps + rates, only when answered),
// materials (project.ext.ns.materials), contract (milestones -> FNLT constraints, form -> ext.ns.contractForm), quality (ext.ns.quality).
// shortcut: progress (% complete) and per-row calendars of a file are reported, not applied; the contract record (ext.F189) is made on Accept by the Contract tab, upgrade when Q10 owns it.
import { packById } from '../../agent/industry/index.ts';
import { checkSpec } from '../../agent/scheduleBuilder.js';
import { mergePlan, applyMerge, normKey, type MergePlanOptions, type MergePlanResult, type MergeProjectInput, type MergeActivityInput } from './merge.ts';
import type { WizardState, WizardQuestionKey } from './questions.ts';
import { isoAddDays as addDays } from '../../util/dates.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';

export interface BuildProblem {
  kind: string;
  id: string;
  pred?: string;
}

export interface BuildWarning {
  kind: string;
  id?: string;
  [k: string]: unknown;
}

export interface BuildScheduleApi {
  calendar: (id: string, name: string, week: number[], day0: number, horizon: number, opts?: { nonWorkDays?: number[] }) => Record<string, unknown>;
  wdBetween: (cal: unknown, a: number, b: number) => number;
  cpm: (proj: unknown) => { ok: boolean; S: Record<string, number>; F: Record<string, number>; [k: string]: unknown };
  order: (proj: unknown, rule: string) => string[];
  level: (order: string[], proj: unknown) => { ok: boolean; S: Record<string, number>; F: Record<string, number>; [k: string]: unknown };
  [k: string]: unknown;
}

export interface BuildProjectOptions {
  schedule?: BuildScheduleApi;
  file?: { project?: BuildFileProject; activities?: BuildFileActivity[] } | BuildFileProject | null;
  mergeOpts?: MergePlanOptions;
  today?: string;
}

export interface BuildFileActivity extends MergeActivityInput {
  req?: Record<string, number>;
  cost?: number;
  materials?: unknown[];
  pct?: number;
  [k: string]: unknown;
}

export interface BuildFileProject extends MergeProjectInput {
  activities: BuildFileActivity[];
  [k: string]: unknown;
}

export interface BuiltResource {
  id: string;
  name: string;
  cap: number;
  rate: number;
  color: string;
}

export interface BuiltActivity extends MergeActivityInput {
  cal?: string;
  req: Record<string, number>;
  cost?: number;
  materials?: unknown[];
  cstr?: { type: string; day: number };
  [k: string]: unknown;
}

export interface BuiltProject {
  key: string;
  name: string;
  unit: string;
  defaultCal: string;
  resources: BuiltResource[];
  activities: BuiltActivity[];
  dayCost: number;
  deadlineWd: number | null;
  penaltyPerDay: number;
  horizon?: number;
  calendars?: Record<string, Record<string, unknown>>;
  dataDate?: number;
  currency?: string;
  ext?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface BuildProjectResult {
  ok: boolean;
  project: BuiltProject | null;
  plan: MergePlanResult | null;
  problems: BuildProblem[];
  warnings: BuildWarning[];
  finish: string | null;
  dates: Record<string, { start: string; finish: string }> | null;
}

const DAY = 864e5;
const idxOf = (start: string, iso: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / DAY);
const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const fail = (problems: BuildProblem[]): BuildProjectResult => ({ ok: false, project: null, plan: null, problems, warnings: [], finish: null, dates: null });

/** Template ids renumbered prefix + step * (n); links follow. Only used when the planner answered the ID rule. */
function renumber(acts: BuiltActivity[], prefix: string, step: number): BuiltActivity[] {
  const map = new Map(acts.map((a, i) => [a.id, prefix + step * (i + 1)]));
  if (map.size !== acts.length || new Set(map.values()).size !== acts.length) return acts;
  return acts.map((a) => ({ ...a, id: map.get(a.id)!, preds: (a.preds || []).map((p) => ({ ...p, id: map.get(p.id) || p.id })) }));
}

export function buildProject(state: Partial<WizardState> | null | undefined, { schedule, file = null, mergeOpts = {}, today }: BuildProjectOptions = {}): BuildProjectResult {
  const a = (state && state.answers) || ({} as Partial<WizardState['answers']>);
  const given = (state && state.given) || {};
  const did = (k: WizardQuestionKey): boolean => Boolean(given[k] && given[k] !== 'default');
  if (!a.identity || !a.week || !a.dates || !schedule) return fail([{ kind: 'bad_start', id: '—' }]);
  const start = isIso(a.dates.start) ? a.dates.start : isIso(today) ? today : null;
  if (!start) return fail([{ kind: 'bad_start', id: '—' }]);
  const fileProj = file && ('project' in file && file.project ? file.project : (file as BuildFileProject)) as BuildFileProject | null;
  const fileActs: BuildFileActivity[] = fileProj && Array.isArray(fileProj.activities) ? fileProj.activities : [];
  const pack = packById(a.identity.pack) as { id: string; reference: { spec: Record<string, unknown> } } | null;
  const wd = a.week.workdays, name = String(a.identity.name || '').trim();
  const problems: BuildProblem[] = [], warnings: BuildWarning[] = [];

  // (a) base project: the pack template, else the file alone
  let base: BuiltProject;
  if (pack) {
    const spec = structuredClone(pack.reference.spec);
    spec.workdays = wd; if (name) spec.name = name;
    const c = checkSpec(schedule, spec, { start }, today) as { problems: BuildProblem[]; project: BuiltProject };
    problems.push(...c.problems.filter((p) => p.kind !== 'over_cap'));
    base = c.project;
    if (did('structure') && a.structure) base.activities = renumber(base.activities, a.structure.prefix, a.structure.step);
  } else if (fileActs.length) base = { key: 'new-schedule', name: name || 'New schedule', unit: 'wd', defaultCal: 'main', resources: [], activities: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0 };
  else return fail([{ kind: 'no_base', id: '—' }]);

  // (c) merge the dropped file
  let plan: MergePlanResult | null = null, proj: BuiltProject = { ...base, activities: base.activities.map((x) => ({ ...x })) };
  if (fileActs.length) {
    plan = mergePlan(base as MergeProjectInput, { activities: fileActs }, mergeOpts);
    proj = applyMerge(base as MergeProjectInput, plan) as BuiltProject;
    for (const w of plan.warnings) { if (w.kind === 'loop') problems.push({ kind: 'loop', id: String(w.id || '—') }); else warnings.push(w as unknown as BuildWarning); }
    // resources, cost and materials of file rows: merge.ts carries links and durations only
    const res = proj.resources = proj.resources.map((r) => ({ ...r })), rid = new Map<string, string>(res.map((r) => [r.name, r.id]));
    const made = new Set<string>();
    const resId = (n: string, q: number): string => {
      if (!rid.has(n)) { const nid = 'R' + (res.length + 1); rid.set(n, nid); made.add(nid); res.push({ id: nid, name: n, cap: 1, rate: 0, color: '#3E7CB1' }); }
      const r = res.find((x) => x.id === rid.get(n))!;
      if (made.has(r.id)) r.cap = Math.max(r.cap, Math.ceil(q)); // a resource the file introduced is sized to its largest requirement
      return r.id;
    };
    const toResult = new Map<string, string>([...plan.matched.map((m): [string, string] => [m.fileId, m.id]), ...plan.added.map((x): [string, string] => [x.id, x.id])]);
    const byId = new Map<string, BuiltActivity>(proj.activities.map((x) => [x.id, x]));
    for (const f of fileActs) {
      const targetId = toResult.get(String(f.id).trim());
      const t = targetId ? byId.get(targetId) : undefined;
      if (!t) continue;
      const req = Object.entries(f.req || {});
      if (req.length) t.req = Object.fromEntries(req.map(([n, q]) => [resId(n, q), q]));
      if (f.cost != null) t.cost = f.cost;
      if (f.materials) t.materials = f.materials;
      if ((f.pct || 0) > 0) warnings.push({ kind: 'progress_not_applied', id: t.id });
    }
    proj.activities = proj.activities.map((x) => ({ ...x, cal: 'main' }));
  }

  // (b) answers: resources (only when the planner or the file answered them)
  const res = proj.resources = (proj.resources || []).map((r) => ({ ...r }));
  if (did('resources') && a.resources) {
    for (const r of a.resources.resources) {
      const t = res.find((x) => x.name === r.name);
      if (t) { t.cap = r.cap; t.rate = r.rate || 0; } else res.push({ id: 'R' + (res.length + 1), name: r.name, cap: r.cap, rate: r.rate || 0, color: '#3E7CB1' });
    }
  }
  for (const act of proj.activities) for (const r of res) if (((act.req && act.req[r.id]) || 0) > r.cap) problems.push({ kind: 'over_cap', id: act.id, pred: r.name });

  // calendars: week, holidays, extra calendars, horizon
  const week = [1, 1, 1, 1, 1, wd >= 6 ? 1 : 0, wd >= 7 ? 1 : 0], day0 = (new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const hol = [...new Set(((a.holidays && a.holidays.holidays) || []).map((h) => idxOf(start, h)).filter((i) => i >= 0))].sort((x, y) => x - y);
  const total = proj.activities.reduce((s, x) => s + (x.dur || 0) + (x.preds || []).reduce((m, p) => m + Math.max(0, p.lag || 0), 0), 0);
  const H = Math.ceil(total * 7 / wd) + 60 + hol.length * 2;
  proj.horizon = H;
  proj.calendars = { main: schedule.calendar('main', wd + '-day week', week, day0, H, { nonWorkDays: hol }) };
  proj.calendars.main.hoursPerDay = a.week.hoursPerDay;
  for (const c of (a.holidays && a.holidays.extra) || []) {
    const w = [1, 1, 1, 1, 1, c.workdays >= 6 ? 1 : 0, c.workdays >= 7 ? 1 : 0];
    proj.calendars[c.id] = schedule.calendar(String(c.id), String(c.id), w, day0, H, { nonWorkDays: hol });
  }

  // milestones -> constraints, target -> deadline, data date, ext
  const ms = (a.contract && a.contract.milestones) || [];
  for (const m of ms) {
    if (!m.date) continue;
    const k = normKey(m.id), hit = proj.activities.find((x) => x.id === m.id) || proj.activities.find((x) => normKey(x.name) === k) || proj.activities.find((x) => Boolean(k) && normKey(x.name).includes(k));
    if (!hit) { warnings.push({ kind: 'milestone_unmatched', id: String(m.id) }); continue; }
    hit.cstr = { type: 'FNLT', day: idxOf(start, m.date) + 1 }; // a finish day is exclusive, as in checkSpec
  }
  proj.dataDate = isIso(a.dates.dataDate) ? Math.max(0, idxOf(start, a.dates.dataDate)) : 0;
  proj.deadlineWd = isIso(a.dates.target) ? schedule.wdBetween(proj.calendars.main, 0, idxOf(start, a.dates.target)) : null;
  proj.name = name || proj.name; proj.currency = a.units ? a.units.currency : proj.currency;
  proj.ext = { ...(proj.ext || {}), ns: {
    pack: pack ? pack.id : 'none', scope: a.scope ? a.scope.scope : null, structure: a.structure, dateFormat: a.units && a.units.dateFormat, materials: a.materials ? a.materials.materials : [],
    contractForm: a.contract ? a.contract.form : null, quality: a.quality, code: a.identity.code, startDate: start,
  } };

  // (d) solve
  let finish: string | null = null, dates: Record<string, { start: string; finish: string }> | null = null;
  if (!problems.some((p) => p.kind === 'loop' || p.kind === 'missing_pred')) {
    const cpm = schedule.cpm(proj);
    if (!cpm.ok) problems.push({ kind: 'unsolvable', id: '—' });
    else {
      for (const x of proj.activities) if (!Number.isFinite(cpm.F[x.id]) || cpm.F[x.id] > H) problems.push({ kind: 'unsolvable', id: x.id });
      if (!problems.some((p) => p.kind === 'unsolvable')) {
        const lev = res.length && !problems.length ? schedule.level(schedule.order(proj, 'LST'), proj) : null, sch = lev && lev.ok ? lev : cpm;
        finish = addDays(start, Math.max(0, Math.max(0, ...proj.activities.map((x) => sch.F[x.id] || 0)) - 1)) as string;
        dates = Object.fromEntries(proj.activities.map((x) => [x.id, { start: addDays(start, actStartDay(x, sch.S[x.id])) as string, finish: addDays(start, x.dur ? sch.F[x.id] - 1 : actFinishDay(x, sch.S[x.id])) as string }]));
      }
    }
  }
  return { ok: !problems.length, project: proj, plan, problems, warnings, finish, dates };
}
