import { solveCPM } from '../engine/engine.js';
import { simulate } from '../analysis/risk/mc.js';
import { actStartDay, finishDayOf } from '../util/finishDay.js';
import { isoOf } from '../workspace/logic/projectProps.js';
import { nextReview } from '../agent/plannerPolicy.ts';

export interface RiskActivity {
  id: string;
  name?: string;
  dur?: number;
  remain?: number | null;
  status?: string;
  actFinish?: unknown;
  kind?: string;
  [key: string]: unknown;
}

export interface RiskProject {
  activities: RiskActivity[];
  dataDate?: number;
  ext?: {
    F34?: { archive?: Array<{ rows?: Array<{ actualCost?: number }> }> };
    spiderRiskHistory?: unknown;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface AssessedMilestone {
  id: string;
  name: string | undefined;
  day: number;
  date: string;
  status: string | undefined;
  float: number;
}

export interface RiskAssessment {
  milestones: AssessedMilestone[];
  source: unknown;
  dataDate: string;
  end: string;
  actual: number | null;
  periods: number;
  done: number;
  total: number;
  target: string;
  day: number;
  p50?: string;
  p80?: string;
  probability?: number;
  run?: unknown;
  review?: unknown;
  [key: string]: unknown;
}

export interface CompareStep extends RiskAssessment {
  title: string;
  project: RiskProject;
  driver?: string;
  name?: string;
}

export const remaining = (a: RiskActivity): number =>
  a.status === 'Complete' || a.actFinish != null || a.kind === 'LOE' ? 0 : a.status === 'Active' ? (a.remain ?? a.dur ?? 0) : (a.dur ?? 0);

export const finish = (start: string, t: number): string => isoOf(finishDayOf(t), start);

export function assess(project: RiskProject, start: string, target?: string | null): RiskAssessment {
  const plan = solveCPM(project);
  if (!plan.ok) throw Error('Resolve schedule logic before comparing.');
  const inputs: Record<string, { o: number; ml: number; p: number; dist: string }> = {};
  const tracked: string[] = [];
  for (const a of project.activities) {
    const ml = remaining(a);
    if (ml > 0) inputs[a.id] = { o: ml * 0.85, ml, p: ml * 1.3, dist: 'tri' };
    if (a.status !== 'Complete' && a.kind !== 'LOE') tracked.push(a.id);
  }
  const end = finish(start, plan.makespan);
  const archive = project.ext?.F34?.archive || [];
  const costs = archive.flatMap(p => p.rows || []).map(r => r.actualCost).filter((v): v is number => Number.isFinite(v));
  const actual = costs.length ? costs.reduce((s, v) => s + v, 0) : null;
  const done = project.activities.filter(a => a.status === 'Complete').length;
  const milestones: AssessedMilestone[] = project.activities
    .filter(a => a.dur === 0 && a.kind !== 'LOE' && Number.isFinite(plan.S[a.id]))
    .map(a => ({ id: a.id, name: a.name, day: actStartDay(a, plan.S[a.id]), date: isoOf(actStartDay(a, plan.S[a.id]), start), status: a.status, float: plan.TF[a.id] }));
  const result: RiskAssessment = { milestones, source: project.ext?.spiderRiskHistory, dataDate: isoOf(project.dataDate ?? 0, start), end, actual, periods: archive.length, done, total: project.activities.length, target: target || end, day: plan.makespan };
  if (Object.keys(inputs).length && tracked.length <= 600 && project.activities.length <= 1200) {
    const run = simulate(project, { inputs, tracked }, { iterations: 250, seed: 7123 });
    if (!run.ok) throw Error('Simulation unavailable: ' + run.error);
    const draws: number[] = (run.finish as number[][])
      .reduce((acc: number[], series: number[]) => series.map((t, i) => Math.max(t, acc[i])), Array<number>(run.iterations).fill(0))
      .sort((a, b) => a - b);
    result.p50 = finish(start, draws[Math.ceil(draws.length * 0.5) - 1]);
    result.p80 = finish(start, draws[Math.ceil(draws.length * 0.8) - 1]);
    result.probability = draws.filter(t => finish(start, t) <= result.target).length / draws.length;
    result.run = run.fingerprint;
  }
  result.review = nextReview(project as any, plan, result.probability ?? null, actual == null && done > 0);
  return result;
}

export function compare(project: RiskProject, start: string, q: string, target?: string | null): CompareStep[] {
  return [...compareSteps(project, start, q, target)];
}

export function* compareSteps(project: RiskProject, start: string, q: string, target?: string | null): Generator<CompareStep> {
  if (project.activities.length > 1200) throw Error('Use the full risk workspace for more than 1,200 activities.');
  const plan = solveCPM(project);
  if (!plan.ok || !start) throw Error('Check the schedule and start date.');
  const id = q.match(/#([^\s,;]+)/)?.[1]?.replace(/[.:?!]+$/, '');
  const eligible = project.activities.filter(a => remaining(a) > 0 && (!id || String(a.id) === id));
  const driver = eligible.sort((a, b) => plan.TF[a.id] - plan.TF[b.id] || remaining(b) - remaining(a))[0];
  const now = assess(project, start, target);
  if (id && !driver) throw Error('Choose an unfinished activity by #ID.');
  yield { title: 'Current CPM', project, ...now };
  if (!driver) return;
  const days = (verb: string, fallback: number): number => {
    const m = q.match(new RegExp(`(\\d+)\\s*(?:working\\s+days?|days?|wd|d)\\s*${verb}|${verb}\\s*(?:by\\s*)?(\\d+)`, 'i'));
    const n = m ? Number(m[1] || m[2]) : fallback;
    if (n < 1 || n > 365) throw Error('Use 1 to 365 working days.');
    return n;
  };
  const delay = days('(?:delay|slip)', 5), recover = days('(?:recovery|recover|crash)', 3);
  for (const [title, delta] of [['Delay', delay], ['Recovery', -Math.min(recover, remaining(driver) - 1)]] as const) {
    if (!delta || (title === 'Recovery' && delta > 0)) continue;
    const field = driver.status === 'Active' ? 'remain' : 'dur';
    const p: RiskProject = { ...project, activities: project.activities.map(a => a !== driver ? a : { ...a, [field]: remaining(a) + delta }) };
    yield { title: `${title} ${delta > 0 ? '+' : ''}${delta} wd`, driver: driver.id, name: driver.name, project: p, ...assess(p, start, now.target) };
  }
}
