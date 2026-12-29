// P3 (docs/roadmap/skedy-principal-planner.md): replay how a principal planner works an offshore
// scenario, stage by stage, with the real agent code, and score it. Pure: no I/O, no model, no
// network, so the app can call it from a Development shelf.
//
//   runScenario(scenario, { today }) → { id, stages: [{ stage, pass, passes, total, detail, turns }], score, pending }
//
// Stages:
//   build    the sample-data builder (no model) on scenario.answers, then the reference; the
//            reference must score 100 on plannerReview, the sample score is recorded only.
//   review   DCMA (runHealth / dcmaSummary) on the reference: every failing check with its detail.
//   event    every stage-'event' turn through the rule parser (resolveEditIntent) on the reference;
//            kind, value and ids must match. A miss is pending with what was produced instead.
//   impact   for each parsed event turn with a delay: finish movement after applying it must equal
//            max(0, delay − total float of the hit activity) on CPM (E.solveCPM).
//   recover  the recover-stage turns, parsed like event turns, plus the crash / recovery advice the
//            agent already has on the delayed project: at least one proposal on a critical activity.
//            Proposals only, never applied.
//   explore  (C5, workflow/explore.js) planWhatIfs + exploreScenarios on the reference: every what-if returns at least 5 distinct
//            solutions; the best of the main exclusive resource +1 is not later than the base; saturate is not later than any
//            other resource what-if (overtime shortens durations, so it is left out of that bound).
//
// Floors are the test's business (scripts/test-skedy-offshore.mjs): a stage's `passes` may only go up.
import * as E from '../../engine/engine.js';
import { scheduleApi } from '../scheduleApi.js';
import { checkSpec, generate, packOf } from '../scheduleBuilder.js';
import { plannerReview } from '../plannerChecks.ts';
import { resolveEditIntent, applyEdits, crashAdvice, compressionCandidates } from '../agent.js';
import { runHealth } from '../dcma.js';
import { industryScheme } from '../industryScheme.ts';
import { planWhatIfs, exploreScenarios } from './explore.js';

export interface ScenarioTurnAnswer {
  kind: string;
  value: unknown;
  ids: string[];
  edits: Record<string, any>[];
}

export interface ScenarioTurnRow {
  q: string;
  kind?: string;
  value?: unknown;
  ids?: string[];
  pass: boolean;
  pending?: boolean;
  detail: string;
  got?: ScenarioTurnAnswer;
}

export interface ScenarioStageResult {
  stage: string;
  pass: boolean;
  passes: number;
  total: number;
  value: string;
  detail: string;
  turns: ScenarioTurnRow[];
}

export interface ScenarioRunResult {
  id: string;
  stages: ScenarioStageResult[];
  score: number;
  pending: Array<{ stage: string; q: string; why: string }>;
}

const schedule = scheduleApi({ E });
const near = (a: unknown, b: unknown): boolean => Math.abs(Number(a) - Number(b)) < 1e-6;
const cpmOf = (project: Record<string, any>): Record<string, any> | null => { try { const c = E.solveCPM(project); return c && c.ok ? c : null; } catch { return null; } };

/** The rule parser's answer, in the turn's own shape: { kind, value, ids, edits }. */
function answerOf(project: Record<string, any>, q: string): ScenarioTurnAnswer {
  const it = resolveEditIntent(project, q);
  const edits: Record<string, any>[] = it.proposal ? it.proposal.edits : [];
  return { kind: it.kind, value: it.value, ids: [...new Set(edits.map(e => e.activityId as string))], edits };
}

/** The turn's expectation against the answer (same rule as evalset.scoreCase). */
function scoreTurn(turn: Record<string, any>, got: ScenarioTurnAnswer): { pass: boolean; why: string } {
  if (!got || !got.kind || got.kind === 'unknown') return { pass: false, why: 'no edit proposed' };
  if (got.kind !== turn.kind) return { pass: false, why: `operation ${got.kind}, want ${turn.kind}` };
  if (!near(got.value, turn.value)) return { pass: false, why: `value ${got.value}, want ${turn.value}` };
  const a = got.ids.slice().sort().join(','), b = [...(turn.ids || [])].sort().join(',');
  if (a !== b) return { pass: false, why: `scope ${a || '∅'}, want ${b}` };
  return { pass: true, why: '' };
}

/** Working days one edit adds to its activity (duration change, or a lag on an incoming / outgoing link). */
const editDelay = (e: Record<string, any>): number => e.after - e.before;

function turnRows(turns: Record<string, any>[], project: Record<string, any>): ScenarioTurnRow[] {
  const rows: ScenarioTurnRow[] = [];
  for (const t of turns) {
    const got = answerOf(project, t.q);
    const s = scoreTurn(t, got);
    rows.push({ q: t.q, kind: t.kind, value: t.value, ids: t.ids || [], pass: s.pass, pending: !s.pass, detail: s.why, got });
  }
  return rows;
}

/**
 * runScenario: replay the planner's workflow on one scenario and score every stage.
 * opts.today defaults to the scenario's own start date.
 */
export async function runScenario(scenario: Record<string, any> = {}, opts: { today?: string } = {}): Promise<ScenarioRunResult> {
  const today = opts.today || (scenario.answers && scenario.answers.start) || '2026-11-02';
  const built = checkSpec(schedule, scenario.reference, scenario.answers, today);
  const project = built.project;
  const reference = { spec: scenario.reference, project, problems: built.problems, dates: built.dates ?? undefined };
  const cpm = cpmOf(project);
  const stages: ScenarioStageResult[] = [];
  const pending: Array<{ stage: string; q: string; why: string }> = [];
  const addStage = (stage: string, passes: number, total: number, detail: string, turns: ScenarioTurnRow[] = []) => {
    stages.push({ stage, pass: passes === total, passes, total, value: `${passes}/${total}`, detail, turns });
  };

  // ---- build: the sample builder (no model) is recorded; the reference must be a principal planner's schedule
  const got = await generate({ schedule, answers: scenario.answers, lang: 'en', today });
  const sample = plannerReview(scenario.planner, { spec: got.spec, project: got.project ?? undefined, problems: got.problems, dates: (got as any).dates ?? undefined });
  const ref = plannerReview(scenario.planner, reference);
  addStage('build', ref.score === 100 ? 1 : 0, 1,
    `reference ${ref.score}/100${ref.score === 100 ? '' : ': ' + ref.checks.filter((c: { pass: boolean }) => !c.pass).map((c: { id: string }) => c.id).join(', ')}; ` +
    `sample builder ${sample.score}/100 (recorded, not a pass/fail: ${sample.checks.filter((c: { pass: boolean }) => !c.pass).map((c: { id: string }) => c.id).join(', ') || 'all pass'})`);

  // ---- review: DCMA on the reference, each failing check with its detail
  const pack = packOf(scenario.answers || {}); // G5: the thresholds of the scenario's industry
  const findings: Record<string, any>[] = cpm ? runHealth(project, cpm, industryScheme(pack && pack.id)) : [];
  const fails = findings.filter(f => f.status === 'fail');
  const warns = findings.filter(f => f.status === 'warn');
  addStage('review', findings.length - fails.length, findings.length,
    `${fails.length} DCMA fail, ${warns.length} warn of ${findings.length}: ` +
    (fails.length ? fails.map(f => `${f.no || f.code} ${f.id}: ${f.message}`).join(' | ') : 'none'),
    fails.map(f => ({ q: `${f.no || f.code} ${f.id}`, pass: false, detail: f.message })));

  // ---- event: the planner's sentences through the rule parser
  const eventTurns = (scenario.turns || []).filter((t: Record<string, any>) => t.stage === 'event');
  const events = turnRows(eventTurns, project);
  for (const r of events) if (!r.pass) pending.push({ stage: 'event', q: r.q, why: r.detail });
  addStage('event', events.filter(r => r.pass).length, events.length,
    events.length ? `${events.filter(r => r.pass).length} of ${events.length} planner turns parsed to the expected edit` : 'no event turns',
    events);

  // ---- impact: finish movement = max(0, delay − total float of the hit activity) on CPM
  const impacts: ScenarioTurnRow[] = [];
  if (cpm) for (const r of events) {
    if (!r.pass || !r.got || !r.ids) continue; // a parser miss is already pending; there is no right edit to apply
    const hit = r.ids.map(id => ({ id, delay: Math.max(0, ...r.got!.edits.filter(e => e.activityId === id).map(editDelay)) }));
    const moved = hit.filter(h => h.delay > 0);
    if (!moved.length) continue; // no delay value on this turn
    const after = cpmOf(applyEdits(project, r.got.edits));
    const actual = after ? after.makespan - cpm.makespan : null;
    // shortcut: a turn that hits several activities takes its largest single effect; every offshore
    // turn hits one, so stack path effects here when a turn hits a chain.
    const expected = Math.max(...moved.map(h => Math.max(0, h.delay - (cpm.TF[h.id] || 0))));
    const ok = actual === expected;
    impacts.push({ q: r.q, pass: ok, detail: `finish +${actual}, expected +${expected} (delay ${moved.map(h => h.delay).join('/')} d − float ${moved.map(h => cpm.TF[h.id] || 0).join('/')} d)` });
  }
  addStage('impact', impacts.filter(r => r.pass).length, impacts.length,
    impacts.length ? `${impacts.filter(r => r.pass).length} of ${impacts.length} delays move the finish by delay − float` : 'no event turn carries a delay',
    impacts);

  // ---- recover: recover turns parsed like event turns, plus the agent's crash / recovery advice
  const recoverTurns = (scenario.turns || []).filter((t: Record<string, any>) => t.stage === 'recover');
  const recover = turnRows(recoverTurns, project);
  for (const r of recover) if (!r.pass) pending.push({ stage: 'recover', q: r.q, why: r.detail });

  let delayed = project;
  for (const r of events) if (r.pass && r.got) delayed = applyEdits(delayed, r.got.edits);
  const dcpm = cpmOf(delayed);
  const crit = (id: string): boolean => !!(dcpm && dcpm.TF[id] === 0);
  const crash: Record<string, any>[] = dcpm ? crashAdvice(delayed, (id: string, cut: number) => E.crashWhatIf(delayed, id, cut)) : [];
  const crashHits = crash.filter(r => crit(r.actId));
  let advice = '', recoverAdvice = crashHits.length > 0;
  if (recoverAdvice) advice = `crash advice: ${crashHits.length} proposal(s) on critical (${crashHits.slice(0, 3).map(r => `${r.actId} −${r.cut} d, net ${r.net}`).join('; ')})`;
  else {
    const finish = delayed.activities[delayed.activities.length - 1];
    const rec = dcpm && finish ? compressionCandidates(delayed, { targetText: finish.id, days: 3 }, dcpm) : { edits: [] };
    const recHits = (rec.edits || []).filter((e: Record<string, any>) => crit(e.activityId));
    recoverAdvice = recHits.length > 0;
    advice = recoverAdvice
      ? `no crash data; recovery advice: ${recHits.length} proposal(s) on critical toward ${finish.id} (${recHits.slice(0, 3).map((e: Record<string, any>) => `${e.activityId} ${e.before}→${e.after} d`).join('; ')})`
      : 'no crash data and no recovery proposal lands on a critical activity';
  }
  addStage('recover', recover.filter(r => r.pass).length + (recoverAdvice ? 1 : 0), recover.length + 1,
    `${recover.filter(r => r.pass).length} of ${recover.length} recover turns parsed; ${advice}`,
    recover);

  // ---- explore: the what-ifs a principal planner would try, each as a cloud of solutions
  const wis = planWhatIfs(project);
  const ex = exploreScenarios(project, wis, { n: 10, budget: 60 });
  const thin = ex.scenarios.filter((sc: Record<string, any>) => sc.solutions.length < 5);
  const mainName = scenario.planner && scenario.planner.exclusive && scenario.planner.exclusive[0]; // the planner's one-unit resource (the HLV)
  const mainRes = project.resources.find((r: Record<string, any>) => r.name === mainName) || project.resources[0];
  const plus = mainRes && ex.scenarios.find((sc: Record<string, any>) => sc.id === `plus-${mainRes.id}`);
  const sat = ex.scenarios.find((sc: Record<string, any>) => sc.id === 'saturate');
  const rivals = ex.scenarios.filter((sc: Record<string, any>) => sc.id !== 'saturate' && sc.id !== 'overtime' && sc.best);
  const checks = [
    { ok: thin.length === 0, text: thin.length ? `${thin.map((sc: Record<string, any>) => sc.name).join(', ')} under 5 solutions` : `${ex.scenarios.length} what-ifs, 5+ solutions each` },
    { ok: !plus || !plus.best || plus.best.finish <= ex.base.best.finish, text: plus && plus.best ? `${plus.name} ${plus.best.finish} d vs base ${ex.base.best.finish} d` : 'no exclusive resource' },
    { ok: !sat || !sat.best || rivals.every((sc: Record<string, any>) => sat.best.finish <= sc.best.finish), text: sat && sat.best ? `saturate ${sat.best.finish} d` : 'no saturate' },
  ];
  addStage('explore', checks.filter(c => c.ok).length, checks.length, checks.map(c => (c.ok ? 'ok: ' : 'FAIL: ') + c.text).join('; '),
    ex.scenarios.map((sc: Record<string, any>) => ({ q: sc.name, pass: sc.solutions.length >= 5, detail: `${sc.solutions.length} solutions, ${sc.range ? sc.range.days.join('-') : '-'} calendar days, best ${sc.best ? sc.best.finish : '-'} wd` })));

  // any turn on a stage this runner does not run
  for (const t of scenario.turns || []) {
    if (!['event', 'recover'].includes(t.stage)) pending.push({ stage: t.stage, q: t.q, why: 'stage not run' });
  }

  const passes = stages.reduce((s, x) => s + x.passes, 0);
  const total = stages.reduce((s, x) => s + x.total, 0);
  return { id: scenario.id, stages, score: total ? Math.round((100 * passes) / total) : 0, pending };
}
