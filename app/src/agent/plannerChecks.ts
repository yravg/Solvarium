// Skedy principal-planner checks (docs/roadmap/skedy-principal-planner.md, step P2): a pure
// reviewer that judges a built schedule the way a senior / principal planning engineer reads it,
// against a scenario's `planner` block (src/agent/samples/offshoreScenarios.js). Activities are
// matched to concepts by NAME (the planner regexes), never by id, so a generated schedule with
// other ids is judged the same way.
//
//   plannerReview(planner, built, opts) → { score, checks: [{ id, pass, value, detail }] }
//
// `built` is what checkSpec returns plus the spec: { spec, project, problems?, dates? }. With
// `dates` (resource-levelled ISO dates) the order and exclusivity checks read those; otherwise
// they read CPM early start / early finish. Equal weights, one check per part, 0..100.
// Pure: no React, no fetch, no I/O.
import * as E from '../engine/engine.js';
import { openEndCount, type BuilderActivityLike } from './builderScore.ts';

export interface PlannerVesselRule {
  key: string;
  match: RegExp;
}

export interface PlannerExpectation {
  concepts?: Record<string, RegExp>;
  sequences?: ReadonlyArray<readonly [before: string, after: string]>;
  milestones?: ReadonlyArray<string>;
  critical?: ReadonlyArray<string>;
  vessels?: ReadonlyArray<PlannerVesselRule>;
  exclusive?: ReadonlyArray<string>;
  groupBy?: RegExp | null;
}

export interface PlannerActivityLike extends BuilderActivityLike {
  name?: string | null;
  dur?: number;
  req?: Record<string, number | string> | null;
}

export interface PlannerBuiltSchedule {
  spec?: { workdays?: number; [key: string]: unknown };
  project?: {
    activities?: ReadonlyArray<PlannerActivityLike>;
    resources?: ReadonlyArray<{ id: string; name?: string | null }>;
    [key: string]: unknown;
  };
  problems?: ReadonlyArray<{ kind: string; id?: string }>;
  dates?: Record<string, { start: string | number; finish: string | number }>;
}

export interface PlannerReviewOptions {
  workdays?: number;
  idleDays?: number;
}

export interface PlannerCheckItem {
  id: string;
  pass: boolean;
  value: number | null;
  detail: string;
}

export interface PlannerReviewResult {
  score: number;
  checks: PlannerCheckItem[];
}

interface DateSource {
  kind: 'levelled' | 'cpm';
  start: (id: string) => string | number | undefined;
  finish: (id: string) => string | number | undefined;
}

interface CpmMapLike {
  ok: boolean;
  ES: Record<string, number>;
  EF: Record<string, number>;
  TF: Record<string, number>;
}

const MOB = /(^|[^a-z])mobili[sz]/i;
const DEMOB = /demobili[sz]/i;
const frac = (ok: number, n: number): number => (n ? Math.round((ok / n) * 1000) / 1000 : 1);

const cpmOf = (project: unknown): CpmMapLike | null => { try { const c = E.solveCPM(project) as CpmMapLike | null; return c && c.ok ? c : null; } catch { return null; } };

/** One date source for the order / exclusivity checks: levelled ISO dates when present, else CPM. */
function dateSource(built: PlannerBuiltSchedule | null | undefined): DateSource | null {
  const d = built && built.dates;
  if (d && Object.keys(d).length) {
    return { kind: 'levelled', start: (id) => d[id] && d[id].start, finish: (id) => d[id] && d[id].finish };
  }
  const cpm = cpmOf(built && built.project);
  if (!cpm) return null;
  return { kind: 'cpm', start: (id) => cpm.ES[id], finish: (id) => cpm.EF[id] };
}

const latestFinish = (date: DateSource, ids: ReadonlyArray<string>): string | number | undefined => ids.reduce<string | number | undefined>((m, id) => { const f = date.finish(id); return f !== undefined && (m === undefined || f > m) ? f : m; }, date.finish(ids[0]));
const earliestStart = (date: DateSource, ids: ReadonlyArray<string>): string | number | undefined => ids.reduce<string | number | undefined>((m, id) => { const s = date.start(id); return s !== undefined && (m === undefined || s < m) ? s : m; }, date.start(ids[0]));

/** plannerReview: score the built schedule against the planner's expectations. */
export function plannerReview(
  planner: PlannerExpectation | null | undefined,
  built: PlannerBuiltSchedule | null | undefined,
  opts: PlannerReviewOptions = {},
): PlannerReviewResult {
  const p = planner || {};
  const project = (built && built.project) || {};
  const spec = (built && built.spec) || {};
  const problems = (built && built.problems) || [];
  const activities = project.activities || [];
  const resources = project.resources || [];
  const expectedWorkdays = opts.workdays ?? 7;
  const idleDays = opts.idleDays ?? 10;
  const concepts = p.concepts || {};
  const match = (key: string): PlannerActivityLike[] => {
    const re = concepts[key];
    return re ? activities.filter(a => re.test(String(a.name || ''))) : [];
  };
  const date = dateSource(built);
  const cpm = cpmOf(project);
  const checks: PlannerCheckItem[] = [];
  const add = (id: string, pass: boolean, value: number | null, detail: string): void => { checks.push({ id, pass: !!pass, value, detail }); };

  // 1. every concept the planner names in sequences / milestones / critical is on the schedule
  const used = [...new Set([...(p.sequences || []).flat(), ...(p.milestones || []), ...(p.critical || [])])];
  const missing = used.filter(k => !match(k).length);
  add('concepts', missing.length === 0, frac(used.length - missing.length, used.length),
    missing.length ? `no activity matches ${missing.join(', ')}` : `all ${used.length} named concepts are on the schedule`);

  // 2. each [before, after] pair runs in order (latest finish of before <= earliest start of after).
  //    With groupBy (a location tag such as platform A / B) the pair is checked once per tag, and an
  //    untagged activity belongs to every tag: one platform's lift never has to follow another's.
  const pairs = p.sequences || [];
  const tagOf = (a: PlannerActivityLike): string | null => { const m = p.groupBy ? String(a.name || '').match(p.groupBy) : null; return m ? m[1] : null; };
  const groups = p.groupBy ? [...new Set(activities.map(tagOf).filter((t): t is string => t != null))] : [];
  const tags: Array<string | null> = groups.length ? groups : [null];
  const badPairs: string[] = [];
  for (const [before, after] of pairs) for (const tag of tags) {
    const scope = (a: PlannerActivityLike): boolean => tag === null || tagOf(a) === null || tagOf(a) === tag;
    const bs = match(before).filter(scope), as = match(after).filter(scope);
    const at = tag === null ? '' : ` (${tag})`;
    if (!bs.length || !as.length) {
      badPairs.push(`${before} → ${after}${at}: ${!bs.length ? before : after} is missing`);
      continue;
    }
    if (!date) { badPairs.push(`${before} → ${after}${at}: no dates to compare`); continue; }
    const lf = latestFinish(date, bs.map(a => a.id));
    const es = earliestStart(date, as.map(a => a.id));
    if (lf === undefined || es === undefined || !(lf <= es)) {
      const late = bs.filter(a => date.finish(a.id) === lf).map(a => `${a.name} finishes ${date.finish(a.id)}`);
      const early = as.filter(a => date.start(a.id) === es).map(a => `${a.name} starts ${date.start(a.id)}`);
      badPairs.push(`${before} → ${after}${at} out of order: ${late.join(', ')}; ${early.join(', ')}`);
    }
  }
  const pairChecks = pairs.length * tags.length;
  add('sequences', badPairs.length === 0, frac(pairChecks - badPairs.length, pairChecks),
    badPairs.length ? badPairs.join(' | ') : `all ${pairChecks} concept pair${pairChecks === 1 ? '' : 's'} are in order (${date ? date.kind : 'n/a'} dates)`);

  // 3. every milestone concept is a zero-duration activity
  const badMilestones = (p.milestones || []).filter(k => { const ms = match(k); return !ms.length || !ms.some(a => a.dur === 0); });
  add('milestones', badMilestones.length === 0, frac((p.milestones || []).length - badMilestones.length, (p.milestones || []).length),
    badMilestones.length ? badMilestones.map(k => { const ms = match(k); return ms.length ? `${k} has no zero-duration activity (${ms.map(a => `${a.name} ${a.dur} d`).join(', ')})` : `${k} is missing`; }).join(' | ') : `all ${(p.milestones || []).length} milestones are zero-duration`);

  // 4. every vessel the planner expects is in the schedule and has a mobilise and a demobilise activity
  const badVessels: string[] = [];
  const vesselPresent = (v: PlannerVesselRule): boolean => activities.some(a => v.match.test(String(a.name || ''))) || resources.some(r => v.match.test(String(r.name || '')));
  for (const v of p.vessels || []) {
    if (!vesselPresent(v)) { badVessels.push(`${v.key} is not in any activity or resource name`); continue; }
    const mob = activities.some(a => MOB.test(String(a.name || '')) && v.match.test(String(a.name || '')));
    const demob = activities.some(a => DEMOB.test(String(a.name || '')) && v.match.test(String(a.name || '')));
    if (!mob) badVessels.push(`${v.key} has no mobilise activity`);
    if (!demob) badVessels.push(`${v.key} has no demobilise activity`);
  }
  add('vessels', badVessels.length === 0, frac((p.vessels || []).length - badVessels.length, (p.vessels || []).length),
    badVessels.length ? badVessels.join(' | ') : `all ${(p.vessels || []).length} vessels are mobilised and demobilised`);

  // 5. one unit of each exclusive resource: its activities never overlap
  const badExclusive: string[] = [];
  for (const name of p.exclusive || []) {
    const res = resources.find(r => String(r.name || '') === name);
    const users = res ? activities.filter(a => Number((a.req || {})[res.id]) > 0) : [];
    if (!date) { badExclusive.push(`${name}: no dates to compare`); continue; }
    const timed = users.map(a => ({ a, s: date.start(a.id), f: date.finish(a.id) }))
      .filter((x): x is { a: PlannerActivityLike; s: string | number; f: string | number } => x.s != null && x.f != null)
      .sort((x, y) => (x.s < y.s ? -1 : x.s > y.s ? 1 : 0));
    let prev: { a: PlannerActivityLike; s: string | number; f: string | number } | null = null;
    for (const x of timed) {
      if (prev && x.s <= prev.f) {
        badExclusive.push(`${name} double-booked: ${prev.a.name} (${prev.s} → ${prev.f}) and ${x.a.name} (${x.s} → ${x.f})`);
        break;
      }
      if (!prev || x.f > prev.f) prev = x;
    }
  }
  add('exclusive', badExclusive.length === 0, frac((p.exclusive || []).length - badExclusive.length, (p.exclusive || []).length),
    badExclusive.length ? badExclusive.join(' | ') : `no overlap on ${(p.exclusive || []).join(', ') || 'no exclusive resource'}`);

  // 6. the planner's critical concepts carry total float 0 on CPM
  const badCritical = (p.critical || []).filter(k => {
    const ms = match(k);
    return !ms.length || !cpm || !ms.some(a => cpm.TF[a.id] === 0);
  });
  add('critical', badCritical.length === 0, frac((p.critical || []).length - badCritical.length, (p.critical || []).length),
    badCritical.length ? badCritical.map(k => {
      const ms = match(k);
      return ms.length ? `${k} has no total-float-0 activity (${ms.map(a => `${a.name} TF ${cpm ? cpm.TF[a.id] : '?'}`).join(', ')})` : `${k} is missing`;
    }).join(' | ') : `all ${(p.critical || []).length} critical concepts are on the CPM critical path`);

  // 7. one start, one finish, no open end, no builder problem
  const openEnds = openEndCount({ activities });
  const starts = activities.filter(a => !(a.preds || []).length).length;
  const succ = new Set<string>(activities.flatMap(a => (a.preds || []).map(x => (typeof x === 'object' ? x.id : x))));
  const ends = activities.filter(a => !succ.has(a.id)).length;
  const logicBad = !activities.length || openEnds > 0 || problems.length > 0;
  add('logic', !logicBad, problems.length + openEnds,
    logicBad ? `${problems.length} builder problem(s)${problems.length ? ': ' + problems.map(x => `${x.kind} ${x.id || ''}`.trim()).join(', ') : ''}; ${openEnds} open end(s); ${starts} start(s), ${ends} finish(es)` : `one start, one finish, no open end, no builder problem`);

  // 8. the calendar is the one the planner expects (offshore runs 7 days)
  add('calendar', spec.workdays === expectedWorkdays, spec.workdays ?? null,
    spec.workdays === expectedWorkdays ? `${spec.workdays}-day week` : `workdays ${spec.workdays ?? 'not set'}, expected ${expectedWorkdays}`);

  // 9. no vessel mobilisation waits on day rate: its total float is within the idle limit
  const mobs = activities.filter(a => MOB.test(String(a.name || '')) && (p.vessels || []).some(v => v.match.test(String(a.name || ''))));
  const lateMobs = cpm ? mobs.filter(a => !(cpm.TF[a.id] <= idleDays)) : mobs;
  const maxTf = cpm && mobs.length ? Math.max(...mobs.map(a => cpm.TF[a.id])) : null;
  add('justInTime', cpm ? lateMobs.length === 0 : false, maxTf,
    !cpm ? 'no CPM to read total float'
      : lateMobs.length ? lateMobs.map(a => `${a.name} waits ${cpm.TF[a.id]} d (limit ${idleDays})`).join(' | ')
        : mobs.length ? `all ${mobs.length} vessel mobilisations are within ${idleDays} d float` : 'no vessel mobilisation activity');

  const passed = checks.filter(c => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), checks };
}
