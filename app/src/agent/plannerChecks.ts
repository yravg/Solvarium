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
import { detachedSchedule } from './scheduleApi.ts';
import type { BuilderActivityLike } from './builderScore.ts';
import { requireAgentWasm, wasmAgentPlannerChecks } from '../engine/agentWasmBridge.ts';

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

const cpmOf = (project: unknown): CpmMapLike | null => { try { const c = detachedSchedule.cpm(project) as CpmMapLike | null; return c && c.ok ? c : null; } catch { return null; } };
const toNumDate = (v: string | number | undefined): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return Math.round(Date.parse(v.slice(0, 10) + 'T00:00:00Z') / 864e5);
  return null;
};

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
  const concepts = p.concepts || {};
  const vessels = p.vessels || [];
  const cpm = cpmOf(project);
  const builtDates = built && built.dates;
  const hasLevelled = Boolean(builtDates && Object.keys(builtDates).length);
  const dates: Record<string, { start: number; finish: number }> = {};
  if (hasLevelled && builtDates) {
    for (const [id, d] of Object.entries(builtDates)) {
      const s = toNumDate(d?.start), f = toNumDate(d?.finish);
      if (s != null && f != null) dates[id] = { start: s, finish: f };
    }
  } else if (cpm) {
    for (const a of activities) {
      if (cpm.ES[a.id] != null && cpm.EF[a.id] != null) dates[a.id] = { start: Math.round(cpm.ES[a.id]), finish: Math.round(cpm.EF[a.id]) };
    }
  }
  const input = {
    expectations: {
      sequences: (p.sequences || []).map(([a, b]) => [a, b]),
      milestones: [...(p.milestones || [])],
      critical: [...(p.critical || [])],
      vessels: vessels.map((v) => v.key),
      exclusive: [...(p.exclusive || [])],
    },
    activities: activities.map((a) => {
      const name = String(a.name || '');
      const tagM = p.groupBy ? name.match(p.groupBy) : null;
      const req: Record<string, number> = {};
      for (const [rid, u] of Object.entries(a.req || {})) req[rid] = Math.round(Number(u) || 0);
      return {
        id: a.id,
        name,
        dur: Math.round(Number(a.dur) || 0),
        preds: a.preds || [],
        req,
        concepts: Object.entries(concepts).filter(([, re]) => re.test(name)).map(([k]) => k),
        group_tag: tagM ? tagM[1] : null,
        vessel_keys: vessels.filter((v) => v.match.test(name)).map((v) => v.key),
      };
    }),
    resources: resources.map((r) => {
      const name = String(r.name || '');
      return { id: r.id, name, vessel_keys: vessels.filter((v) => v.match.test(name)).map((v) => v.key) };
    }),
    problems: problems.map((x) => ({ kind: x.kind, id: x.id || '' })),
    dates_kind: hasLevelled ? 'levelled' : cpm ? 'cpm' : null,
    dates,
    cpm_tf: cpm ? Object.fromEntries(Object.entries(cpm.TF).map(([k, v]) => [k, Math.round(v)])) : null,
    spec_workdays: spec.workdays != null ? Math.round(Number(spec.workdays)) : null,
    expected_workdays: opts.workdays ?? 7,
    idle_days: opts.idleDays ?? 10,
  };
  return requireAgentWasm('plannerReview', wasmAgentPlannerChecks<PlannerReviewResult>({ input }));
}
