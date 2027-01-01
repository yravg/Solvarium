import * as E from '../../engine/engine.js';
import { runHealth, dcmaCounts, dcmaHealthScore, openEndInfo } from '../../agent/dcma.js';
import { runSimplePlaybook, runCadencePlaybook } from '../../agent/simplePlaybooks.ts';
import { activeProvider, callModel, isDecisionProvider, providerReady, readModelConfig } from '../../agent/models.js';
import { runRecoveryLab } from '../../workspace/logic/simpleWhatIf.ts';
import { buildPeriodUpdateQueue, detectOutOfSequence } from '../../workspace/logic/simpleProgress.ts';
import { effectivePct } from '../../analysis/progress/progressModel.ts';
import { conflicts, coordinate, locations } from '../../projects/coordination.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { isoAddDays } from '../../util/dates.ts';
import { bestEffort } from '../../util/safe.js';
import { moneyText } from '../../util/money.ts';
import { blueprintBase } from './plannerWorkflows.ts';
import type {
  GateDecisionInput,
  ReworkOption,
  StageMetrics,
  TimelineStep,
  WorkflowArtifact,
  WorkflowBlueprint,
  WorkflowRunRecord,
  WorkflowStage,
  WorkflowTransition,
} from './workflowTypes.ts';

const MAX_STEPS_PER_INVOCATION = 32;

export interface ScheduleApiLike {
  cpm: (project: unknown) => Record<string, unknown>;
  levelAsync?: (order: unknown, project: unknown) => Promise<Record<string, unknown>>;
  level?: (project: unknown) => Record<string, unknown>;
}

export interface LlmStageInput {
  stage: WorkflowStage;
  prompt: string;
  baseOutput: string;
  metrics: StageMetrics;
  reworkNote?: string;
  projectName: string;
  startISO: string;
}

export interface StageExecutionResult {
  ok: boolean;
  engine: string;
  out: string;
  metrics?: StageMetrics;
  sources?: string[];
  artifacts?: WorkflowArtifact[];
  error?: string;
  branchFlags?: {
    hasOverloads?: boolean;
    hasSlip?: boolean;
    blockingLogic?: boolean;
  };
}

export interface ReworkContext {
  pass: number;
  fromStage: string;
  note?: string;
}

export type CustomStageExecutor = (args: {
  stage: WorkflowStage;
  bp: WorkflowBlueprint;
  ctx: WorkflowExecutionContext;
  run: WorkflowRunRecord;
  rework: ReworkContext | null;
}) => Promise<StageExecutionResult> | StageExecutionResult;

export interface WorkflowExecutionContext {
  project: Record<string, unknown> | null;
  cpm: Record<string, unknown> | null;
  kpis: Record<string, unknown> | null;
  health?: Array<Record<string, unknown>>;
  schedule?: ScheduleApiLike | null;
  order?: unknown;
  startISO?: string;
  hideAi?: boolean;
  modelConfig?: Record<string, unknown> | null;
  fetchImpl?: typeof globalThis.fetch;
  callLlm?: (input: LlmStageInput) => Promise<string | null>;
  stageExecutors?: Record<string, CustomStageExecutor>;
}

export interface RunnerHooks {
  onUpdate?: (run: WorkflowRunRecord) => void;
  now?: () => number;
  tick?: () => Promise<void>;
}

const defaultNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const defaultTick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export function formatElapsedMs(ms: number): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  if (safe < 1000) return `${Math.max(1, Math.round(safe))}ms`;
  return `${(safe / 1000).toFixed(2)}s`;
}

function fmtIso(startISO: string, day: unknown): string {
  if (typeof day !== 'number' || !Number.isFinite(day)) return '—';
  try {
    return isoAddDays(startISO || '2026-06-15', Math.round(day));
  } catch (err) {
    bestEffort('workflow date format')(err);
    return `Day ${Math.round(day)}`;
  }
}

function cloneRun(run: WorkflowRunRecord): WorkflowRunRecord {
  return {
    ...run,
    artifacts: run.artifacts.map((a) => ({ ...a })),
    timeline: run.timeline.map((t) => ({
      ...t,
      metrics: t.metrics ? { ...t.metrics } : undefined,
      sources: t.sources ? [...t.sources] : undefined,
    })),
  };
}

function upsertArtifact(list: WorkflowArtifact[], art: WorkflowArtifact): void {
  const idx = list.findIndex((a) => a.stage === art.stage && a.kind === art.kind && a.name === art.name);
  if (idx >= 0) list[idx] = art;
  else list.push(art);
}

function getBaseStagePrompt(bpId: string, stageId: string): string {
  const base = blueprintBase(bpId);
  const found = (base?.stages || []).find((s: { id: string }) => s.id === stageId);
  return found && typeof found.prompt === 'string' ? found.prompt : '';
}

function isHumanWorker(worker: string): boolean {
  return /^human\b/i.test(String(worker || '').trim());
}

export type ExecutorKind =
  | 'terminal'
  | 'dcma'
  | 'leveler'
  | 'progress'
  | 'recovery'
  | 'coord-map'
  | 'coord-solve'
  | 'brief'
  | 'monthly'
  | 'human';

export function resolveExecutorKind(stage: WorkflowStage): ExecutorKind {
  if (stage.type === 'terminal') return 'terminal';
  const w = String(stage.worker || '').trim();
  if (isHumanWorker(w)) return 'human';
  if (w === '@solvarium/dcma-auditor') return 'dcma';
  if (w === '@solvarium/wasm-leveler') return 'leveler';
  if (w === '@solvarium/progress-worker') return 'progress';
  if (w === '@skedy/recovery-planner') return 'recovery';
  if (w === '@skedy/brief-writer') return 'brief';
  if (w === '@skedy/monthly-controls') return 'monthly';
  if (w === '@solvarium/coord-worker') {
    return stage.id === 'solve-seq' ? 'coord-solve' : 'coord-map';
  }
  if (stage.id === 'logic-audit') return 'dcma';
  if (stage.id === 'crew-leveling') return 'leveler';
  if (stage.id === 'progress-update') return 'progress';
  if (stage.id === 'scenario-recovery') return 'recovery';
  if (stage.id === 'solve-seq') return 'coord-solve';
  if (stage.id === 'contractor-sync' || stage.id === 'map-fronts') return 'coord-map';
  if (stage.id === 'monthly-risk' || stage.cadence) return 'monthly';
  if (stage.id === 'executive-brief' || stage.id === 'baseline-var' || stage.chatPlaybook) return 'brief';
  return 'brief';
}

function ensureSchedule(ctx: WorkflowExecutionContext): ScheduleApiLike {
  if (ctx.schedule && typeof ctx.schedule.cpm === 'function') return ctx.schedule;
  return {
    cpm: (p: unknown) => E.solveCPM(p as never) as unknown as Record<string, unknown>,
    levelAsync: async (order: unknown, p: unknown) => {
      const ord = Array.isArray(order) && order.length ? order : E.makeOrder(p as never, 'LST');
      return E.airl(p as never, ord as never) as unknown as Record<string, unknown>;
    },
    level: (p: unknown) => {
      const ord = E.makeOrder(p as never, 'LST');
      return E.airl(p as never, ord as never) as unknown as Record<string, unknown>;
    },
  };
}

function ensureCpm(project: Record<string, unknown>, ctx: WorkflowExecutionContext, schedule: ScheduleApiLike): Record<string, unknown> {
  if (ctx.cpm && ctx.cpm.ok && ctx.cpm.S && ctx.cpm.F && ctx.cpm.TF) return ctx.cpm;
  return schedule.cpm(project);
}

async function tryEnhanceWithLlm(
  stage: WorkflowStage,
  baseOut: string,
  metrics: StageMetrics,
  ctx: WorkflowExecutionContext,
  rework: ReworkContext | null,
): Promise<{ text: string; llmUsed: boolean; provider?: string }> {
  if (ctx.hideAi) return { text: baseOut, llmUsed: false };
  const projectName = String((ctx.project && ctx.project.name) || 'Schedule');
  const startISO = ctx.startISO || String((ctx.project && ctx.project.startDate) || '2026-06-15');
  const input: LlmStageInput = {
    stage,
    prompt: stage.prompt,
    baseOutput: baseOut,
    metrics,
    reworkNote: rework?.note,
    projectName,
    startISO,
  };

  if (typeof ctx.callLlm === 'function') {
    try {
      const reply = await ctx.callLlm(input);
      if (reply && reply.trim()) {
        return { text: reply.trim(), llmUsed: true, provider: 'configured-llm' };
      }
    } catch (err) {
      bestEffort('workflow custom llm stage')(err);
    }
    return { text: baseOut, llmUsed: false };
  }

  try {
    const cfg = ctx.modelConfig || readModelConfig({ getItem: () => null });
    if (!cfg || !cfg.on) return { text: baseOut, llmUsed: false };
    const prov = activeProvider(cfg as never);
    if (
      !prov ||
      !providerReady(prov) ||
      isDecisionProvider(prov) ||
      prov.kind === 'claude-cli' ||
      prov.kind === 'codex-cli'
    ) {
      return { text: baseOut, llmUsed: false };
    }
    const system =
      'You are a concise schedule controls analyst in Solvarium. Use ONLY the verified CPM, DCMA, and engine metrics provided. Do not invent dates or floats. Reply in 2 to 3 crisp sentences.';
    const userMsg = [
      `Project: ${projectName} (Start ${startISO})`,
      `Stage: ${stage.label} · Worker: ${stage.worker}`,
      `Stage instructions: ${stage.prompt}`,
      rework?.note ? `Reviewer rework note (pass #${rework.pass}): ${rework.note}` : '',
      `Verified engine summary: ${baseOut}`,
      `Verified metrics JSON: ${JSON.stringify(metrics)}`,
    ]
      .filter(Boolean)
      .join('\n');
    const res = await callModel(
      prov,
      system,
      [{ role: 'user', content: userMsg }],
      ctx.fetchImpl || globalThis.fetch,
    );
    const reply = res && typeof res.text === 'string' ? res.text.trim() : '';
    if (reply) {
      return { text: reply, llmUsed: true, provider: prov.name || prov.id };
    }
  } catch (err) {
    bestEffort('workflow llm enhancement fallback')(err);
  }
  return { text: baseOut, llmUsed: false };
}

function applyReworkAndPromptPrefix(
  baseText: string,
  stage: WorkflowStage,
  bpId: string,
  rework: ReworkContext | null,
  llmUsed: boolean,
): { out: string; promptCustomized: boolean } {
  const basePrompt = getBaseStagePrompt(bpId, stage.id);
  const promptCustomized = Boolean(stage.prompt && basePrompt && stage.prompt.trim() !== basePrompt.trim());
  const parts: string[] = [];
  if (rework) {
    const noteSuffix = rework.note ? ` (Note: "${rework.note}")` : '';
    parts.push(`Rework pass #${rework.pass}${noteSuffix}:`);
  }
  parts.push(baseText);
  if (promptCustomized && !llmUsed) {
    const snippet = stage.prompt.trim().slice(0, 120);
    parts.push(`[Prompt rule: ${snippet}${stage.prompt.trim().length > 120 ? '…' : ''}]`);
  }
  return { out: parts.join(' '), promptCustomized };
}

async function executeBoundStage(
  stage: WorkflowStage,
  bp: WorkflowBlueprint,
  ctx: WorkflowExecutionContext,
  run: WorkflowRunRecord,
  rework: ReworkContext | null,
): Promise<StageExecutionResult> {
  if (ctx.stageExecutors && typeof ctx.stageExecutors[stage.id] === 'function') {
    return await ctx.stageExecutors[stage.id]({ stage, bp, ctx, run, rework });
  }

  const project = ctx.project;
  const acts = Array.isArray(project?.activities) ? (project.activities as Array<Record<string, unknown>>) : [];
  if (!project || acts.length === 0) {
    return {
      ok: false,
      engine: 'foreman',
      out: 'No open schedule with activities to execute.',
      error: 'No open schedule loaded',
    };
  }

  const startISO = ctx.startISO || String(project.startDate || '2026-06-15');
  const schedule = ensureSchedule(ctx);
  const cpm = ensureCpm(project, ctx, schedule);
  if (!cpm || !cpm.ok) {
    return {
      ok: false,
      engine: 'cpm',
      out: `CPM calculation failed: ${String((cpm && cpm.error) || 'invalid network')}`,
      error: String((cpm && cpm.error) || 'CPM failed'),
    };
  }

  const kind = resolveExecutorKind(stage);
  const finISO = fmtIso(startISO, finishDayOf(cpm.makespan as number));
  const ddDay = typeof project.dataDate === 'number' && Number.isFinite(project.dataDate) ? project.dataDate : 0;
  const ddISO = fmtIso(startISO, ddDay);
  const tfMap = (cpm.TF || {}) as Record<string, number>;
  const critCount = acts.filter((a) => (tfMap[String(a.id)] ?? 999) <= 0).length;
  const overBefore = Array.isArray(cpm.overloads) ? cpm.overloads.length : 0;
  const kpis = ctx.kpis || {};

  if (kind === 'terminal') {
    if (stage.id === 'end') {
      const doneSteps = run.timeline.filter((t) => t.status === 'done').length;
      const metrics: StageMetrics = {
        activities: acts.length,
        finish: finISO,
        stepsCompleted: doneSteps,
        artifacts: run.artifacts.length,
        reworkCount: run.reworkCount,
      };
      return {
        ok: true,
        engine: 'foreman',
        out: `Run archived for ${String(project.name || 'Schedule')} · Finish ${finISO} · ${run.artifacts.length} artifact(s) · ${run.reworkCount} rework pass(es).`,
        metrics,
      };
    }
    const metrics: StageMetrics = {
      activities: acts.length,
      critical: critCount,
      overloads: overBefore,
      dataDate: ddISO,
      finish: finISO,
    };
    return {
      ok: true,
      engine: 'foreman',
      out: `${stage.id === 'c-start' ? 'Control cycle initialized' : 'Snapshot locked'}: ${acts.length} activities (${critCount} critical), DD ${ddISO}, forecast finish ${finISO}. Master unchanged.`,
      metrics,
    };
  }

  if (kind === 'dcma') {
    const findings = runHealth(project as never, cpm as never) || [];
    const counts = dcmaCounts(findings);
    const score = dcmaHealthScore(findings);
    const openEnds = openEndInfo(project as never, cpm as never);
    const flagged = findings.filter((f: { status: string }) => f.status === 'fail' || f.status === 'warn');
    const sources: string[] = [
      ...new Set<string>(flagged.flatMap((f: { ids?: string[] }) => (Array.isArray(f.ids) ? f.ids : []))),
    ].slice(0, 8);
    const openStarts = Array.isArray(openEnds?.openStarts) ? openEnds.openStarts.length : 0;
    const openFinishes = Array.isArray(openEnds?.openEnds) ? openEnds.openEnds.length : 0;
    const baseText = `DCMA score ${score ?? '—'}/100 (${counts.pass} pass, ${counts.warn} warn, ${counts.fail} fail). Open ends: ${openStarts} start / ${openFinishes} finish.`;
    const metrics: StageMetrics = {
      score: score ?? null,
      pass: counts.pass,
      warn: counts.warn,
      fail: counts.fail,
      openStarts,
      openFinishes,
      worker: stage.worker,
    };
    const { out, promptCustomized } = applyReworkAndPromptPrefix(baseText, stage, bp.id, rework, false);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: 'dcma-14',
      out,
      metrics,
      sources,
      artifacts: [
        {
          name: `DCMA Audit (${score ?? '—'}/100 · ${counts.pass}/${counts.pass + counts.warn + counts.fail})`,
          kind: 'Check',
          stage: stage.id,
          detail: `${counts.fail} fail, ${counts.warn} warn`,
        },
      ],
      branchFlags: { blockingLogic: false },
    };
  }

  if (kind === 'progress') {
    const oos = detectOutOfSequence(project as never);
    const queue = buildPeriodUpdateQueue(project as never, cpm as never, ddDay, startISO);
    const pb = await runSimplePlaybook('pb-prog', {
      project: project as never,
      cpm: cpm as never,
      schedule: schedule as never,
      order: ctx.order as never,
      startISO,
    });
    // STALE-01: the period line must quote the same percent every surface shows (canonical model),
    // never an orphan raw field left behind by an older apply path.
    const avgPct = Math.round(
      acts.reduce((sum, a) => sum + effectivePct(a), 0) / Math.max(1, acts.length),
    );
    const proposed = Array.isArray(pb?.changes) ? pb.changes.length : 0;
    const baseText = `DD ${ddISO}: ${queue.length} in-window activity(ies), ${oos.length} out-of-sequence alert(s), ${avgPct}% avg progress, ${proposed} status roll-up candidate(s).`;
    const metrics: StageMetrics = {
      dataDate: ddISO,
      inWindow: queue.length,
      outOfSequence: oos.length,
      avgPct,
      proposedUpdates: proposed,
      worker: stage.worker,
    };
    const { out, promptCustomized } = applyReworkAndPromptPrefix(baseText, stage, bp.id, rework, false);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: 'simple-progress',
      out,
      metrics,
      sources: (pb?.sources || []).slice(0, 6),
      artifacts: [
        {
          name: `Progress Check (DD ${ddISO} · ${avgPct}%)`,
          kind: 'Progress',
          stage: stage.id,
          detail: `${queue.length} in-window, ${oos.length} OOS`,
        },
      ],
    };
  }

  if (kind === 'leveler') {
    const pb = await runSimplePlaybook('pb-level', {
      project: project as never,
      cpm: cpm as never,
      schedule: schedule as never,
      order: ctx.order as never,
      startISO,
    });
    if (!pb || pb.ok === false) {
      return {
        ok: false,
        engine: 'wasm-leveler',
        out: pb?.summary || 'Resource leveling failed.',
        error: pb?.summary || 'Leveling failed',
      };
    }
    const m = (pb.metrics || {}) as Record<string, unknown>;
    const overAfter = typeof m.overAfter === 'number' ? m.overAfter : overBefore;
    const moved = typeof m.affected === 'number' ? m.affected : 0;
    const finishAfter = String(m.finishAfter || finISO);
    const hasOverloads = overBefore > 0 || overAfter > 0;
    const varDays = typeof kpis.varianceDays === 'number' ? kpis.varianceDays : 0;
    const hasSlip = varDays > 0 || finishAfter !== finISO;
    const baseText = `${pb.summary} (${hasOverloads || hasSlip ? 'routing to recovery analysis' : '0 overloads — eligible to skip recovery'}).`;
    const metrics: StageMetrics = {
      overBefore,
      overAfter,
      moved,
      finishBefore: finISO,
      finishAfter,
      worker: stage.worker,
    };
    const { out, promptCustomized } = applyReworkAndPromptPrefix(baseText, stage, bp.id, rework, false);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: 'wasm-leveler',
      out,
      metrics,
      sources: (pb.sources || []).slice(0, 6),
      artifacts: [
        {
          name: `Leveling Diff (${overBefore}→${overAfter} overloads · ${moved} moved)`,
          kind: 'Leveling',
          stage: stage.id,
          detail: `${finISO} → ${finishAfter}`,
        },
      ],
      branchFlags: { hasOverloads, hasSlip },
    };
  }

  if (kind === 'recovery') {
    const rec = runRecoveryLab(project as never, cpm as never, schedule as never, {
      startISO,
      levers: {
        crash: true,
        fastTrack: true,
        calendarShift: Boolean(rework && rework.pass >= 1),
        levelCrew: overBefore > 0,
      },
    }) as Record<string, unknown>;
    const bl = await runSimplePlaybook('pb-bl', {
      project: project as never,
      cpm: cpm as never,
      schedule: schedule as never,
      order: ctx.order as never,
      startISO,
    });
    const kpiDelta = rec && rec.ok && rec.delta ? (rec.delta as Record<string, unknown>) : null;
    const afterInfo = rec && rec.ok && rec.after ? (rec.after as Record<string, unknown>) : null;
    const finishAfter = String((afterInfo && afterInfo.finishISO) || finISO);
    const deltaDays = typeof kpiDelta?.finishDays === 'number' ? kpiDelta.finishDays : 0;
    const costDelta = typeof kpiDelta?.cost === 'number' ? kpiDelta.cost : 0;
    const targetAct = rec && rec.target ? (rec.target as Record<string, unknown>) : null;
    const baseSummary = rec && rec.ok
      // MONEY-01: generated narratives use the canonical money notation (util/money.ts).
      ? `Recovery lab tested on ${String(targetAct?.id || 'critical path')}: finish ${finISO} → ${finishAfter} (${deltaDays >= 0 ? '+' : ''}${deltaDays}d, cost ${moneyText(costDelta, String((project && (project as any).currency) || ''))}). ${bl?.summary || ''}`
      : `${bl?.summary || `Forecast finish ${finISO}.`} (${String(rec?.error || 'no crash lever applicable')})`;
    const metrics: StageMetrics = {
      finishBefore: finISO,
      finishAfter,
      finishDeltaDays: deltaDays,
      costDelta,
      targetActivity: targetAct ? String(targetAct.id) : null,
      overloads: overBefore,
      worker: stage.worker,
    };
    const enhanced = await tryEnhanceWithLlm(stage, baseSummary, metrics, ctx, rework);
    if (enhanced.llmUsed) metrics.llmProvider = enhanced.provider || 'llm';
    const { out, promptCustomized } = applyReworkAndPromptPrefix(enhanced.text, stage, bp.id, rework, enhanced.llmUsed);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: enhanced.llmUsed ? 'simple-whatif+llm' : 'simple-whatif',
      out,
      metrics,
      sources: [
        ...(targetAct?.id ? [String(targetAct.id)] : []),
        ...(bl?.sources || []),
      ].slice(0, 6),
      artifacts: [
        {
          name: `Recovery Scenario (${finishAfter}, ${deltaDays >= 0 ? '+' : ''}${deltaDays}d)`,
          kind: 'Scenario',
          stage: stage.id,
          detail: targetAct ? `Target ${String(targetAct.id)}` : undefined,
        },
      ],
    };
  }

  if (kind === 'coord-map') {
    const map = locations(project as never);
    const clash = conflicts(map, cpm as never);
    const baseText = `Mapped ${map.mapped.length} located activity(ies) (${map.excluded.length} unmapped/locked) across ${acts.length} master activities; detected ${clash.pairs.length} spatial work-front overlap(s).`;
    const metrics: StageMetrics = {
      activities: acts.length,
      mapped: map.mapped.length,
      excluded: map.excluded.length,
      overlaps: clash.pairs.length,
      worker: stage.worker,
    };
    const { out, promptCustomized } = applyReworkAndPromptPrefix(baseText, stage, bp.id, rework, false);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: 'coordination',
      out,
      metrics,
      sources: clash.pairs.slice(0, 6).map((p: { a: string }) => p.a),
      artifacts: [
        {
          name: `Work-Front Overlap Register (${clash.pairs.length} clashes)`,
          kind: 'Coord',
          stage: stage.id,
          detail: `${map.mapped.length} mapped`,
        },
      ],
    };
  }

  if (kind === 'coord-solve') {
    if (acts.length > 1200) {
      return {
        ok: true,
        engine: 'coordination',
        out: `Schedule has ${acts.length} activities (above 1,200-activity coordination solver window). Filter a package before sequence search.`,
        metrics: { activities: acts.length, trials: 0, worker: stage.worker },
      };
    }
    const prot = await coordinate(project as never, startISO, [], { resolve: true, hold: true });
    const flex = await coordinate(project as never, startISO, [], { resolve: true, hold: false });
    const baseText = `Protected search: ${prot.trials} trial(s), ${prot.links.length} link(s), ${prot.after.length} overlap(s) left (finish ${prot.ends[2]}). Flexible search: ${flex.trials} trial(s), ${flex.links.length} link(s), ${flex.after.length} overlap(s) left (finish ${flex.ends[2]}).`;
    const metrics: StageMetrics = {
      overlapsBefore: prot.before.length,
      protectedLinks: prot.links.length,
      protectedRemaining: prot.after.length,
      protectedFinish: prot.ends[2],
      flexibleLinks: flex.links.length,
      flexibleRemaining: flex.after.length,
      flexibleFinish: flex.ends[2],
      trials: prot.trials + flex.trials,
      worker: stage.worker,
    };
    const { out, promptCustomized } = applyReworkAndPromptPrefix(baseText, stage, bp.id, rework, false);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: 'coordination',
      out,
      metrics,
      sources: [...prot.links.slice(0, 3).map((l: { pred: string }) => l.pred), ...flex.links.slice(0, 3).map((l: { succ: string }) => l.succ)],
      artifacts: [
        {
          name: `Coordination Sequences (${prot.after.length}/${flex.after.length} overlaps left)`,
          kind: 'Coord',
          stage: stage.id,
          detail: `${prot.trials + flex.trials} trials`,
        },
      ],
    };
  }

  if (kind === 'monthly') {
    const outRes = await runCadencePlaybook('cadence-monthly', {
      E: E as never,
      project: project as never,
      versions: undefined as never,
      startISO,
    });
    if (!outRes || outRes.ok === false) {
      return {
        ok: false,
        engine: 'cadence-monthly',
        out: outRes?.summary || 'Monthly controls playbook failed.',
        error: outRes?.summary || 'Monthly controls failed',
      };
    }
    const metrics: StageMetrics = {
      finish: finISO,
      activities: acts.length,
      critical: critCount,
      drivers: Array.isArray(outRes.sources) ? outRes.sources.length : 0,
      worker: stage.worker,
    };
    const enhanced = await tryEnhanceWithLlm(stage, outRes.summary, metrics, ctx, rework);
    if (enhanced.llmUsed) metrics.llmProvider = enhanced.provider || 'llm';
    const { out, promptCustomized } = applyReworkAndPromptPrefix(enhanced.text, stage, bp.id, rework, enhanced.llmUsed);
    if (promptCustomized) metrics.promptCustomized = true;
    return {
      ok: true,
      engine: enhanced.llmUsed ? 'cadence-monthly+llm' : 'cadence-monthly',
      out,
      metrics,
      sources: (outRes.sources || []).slice(0, 6),
      artifacts: [
        {
          name: `Monthly Controls & Risk (${ddISO})`,
          kind: 'Controls',
          stage: stage.id,
        },
      ],
    };
  }

  if (kind === 'human') {
    const metrics: StageMetrics = {
      finish: finISO,
      critical: critCount,
      overloads: overBefore,
      worker: stage.worker,
    };
    return {
      ok: true,
      engine: 'human-gate',
      out: `Human checkpoint (${stage.worker}) — Finish ${finISO}, ${critCount}/${acts.length} critical, ${overBefore} overload(s).`,
      metrics,
    };
  }

  const pbId = stage.chatPlaybook || (stage.id === 'baseline-var' ? 'pb-bl' : 'pb-brief');
  const pb = await runSimplePlaybook(pbId, {
    project: project as never,
    cpm: cpm as never,
    schedule: schedule as never,
    order: ctx.order as never,
    startISO,
  });
  if (!pb || pb.ok === false) {
    return {
      ok: false,
      engine: 'simple-playbooks',
      out: pb?.summary || 'Brief generation failed.',
      error: pb?.summary || 'Playbook failed',
    };
  }
  const metrics: StageMetrics = {
    playbook: pbId,
    finish: finISO,
    critical: critCount,
    overloads: overBefore,
    worker: stage.worker,
  };
  const enhanced = await tryEnhanceWithLlm(stage, pb.summary, metrics, ctx, rework);
  if (enhanced.llmUsed) metrics.llmProvider = enhanced.provider || 'llm';
  const { out, promptCustomized } = applyReworkAndPromptPrefix(enhanced.text, stage, bp.id, rework, enhanced.llmUsed);
  if (promptCustomized) metrics.promptCustomized = true;
  return {
    ok: true,
    engine: enhanced.llmUsed ? 'simple-playbooks+llm' : 'simple-playbooks',
    out,
    metrics,
    sources: (pb.sources || []).slice(0, 6),
    artifacts: [
      {
        name: pbId === 'pb-bl' ? `Baseline Variance (${finISO})` : `Management Weekly Brief (${ddISO})`,
        kind: pbId === 'pb-bl' ? 'Variance' : 'Brief',
        stage: stage.id,
      },
    ],
  };
}

export function getForwardTransition(
  bp: WorkflowBlueprint,
  stageId: string,
  branchFlags?: StageExecutionResult['branchFlags'],
): WorkflowTransition | null {
  const outgoing = bp.transitions.filter((t) => t.from === stageId && !t.rework);
  if (outgoing.length === 0) return null;
  if (outgoing.length === 1) return outgoing[0];
  const skipEdge = outgoing.find((t) => t.skip);
  const normalEdge = outgoing.find((t) => !t.skip) || outgoing[0];
  if (skipEdge && branchFlags && !branchFlags.hasOverloads && !branchFlags.hasSlip) {
    return skipEdge;
  }
  return normalEdge;
}

export function getReworkOptions(
  bp: WorkflowBlueprint,
  run: WorkflowRunRecord,
  gateStageId: string,
): ReworkOption[] {
  const stageMap = new Map(bp.stages.map((s) => [s.id, s]));
  const gateStage = stageMap.get(gateStageId);
  const seen = new Set<string>();
  const options: ReworkOption[] = [];

  for (const t of bp.transitions) {
    if (t.from === gateStageId && t.rework && stageMap.has(t.to) && !seen.has(t.to)) {
      seen.add(t.to);
      options.push({
        stageId: t.to,
        stageLabel: stageMap.get(t.to)!.label,
        rule: t.rule,
        fromTransition: true,
      });
    }
  }

  if (gateStage && gateStage.type !== 'terminal' && !isHumanWorker(gateStage.worker) && !seen.has(gateStage.id)) {
    seen.add(gateStage.id);
    options.push({
      stageId: gateStage.id,
      stageLabel: gateStage.label,
      rule: 'Re-execute this stage with reviewer note',
      fromTransition: false,
    });
  }

  for (let i = run.timeline.length - 1; i >= 0; i--) {
    const step = run.timeline[i];
    if (step.stage === gateStageId || seen.has(step.stage)) continue;
    const st = stageMap.get(step.stage);
    if (!st || st.type === 'terminal' || isHumanWorker(st.worker)) continue;
    seen.add(st.id);
    options.push({
      stageId: st.id,
      stageLabel: st.label,
      rule: `Re-run earlier stage ${st.label} and replay downstream`,
      fromTransition: false,
    });
  }

  return options;
}

async function advanceDag(
  run: WorkflowRunRecord,
  startStageId: string,
  bp: WorkflowBlueprint,
  ctx: WorkflowExecutionContext,
  hooks: RunnerHooks,
  initialRework: ReworkContext | null,
  skipInitialGateCheck: boolean,
): Promise<WorkflowRunRecord> {
  const now = hooks.now || defaultNow;
  const tick = hooks.tick || defaultTick;
  const emit = () => {
    run.duration =
      run.status === 'waiting_human'
        ? `${formatElapsedMs(run.elapsedMs)} (paused)`
        : formatElapsedMs(run.elapsedMs);
    if (hooks.onUpdate) hooks.onUpdate(cloneRun(run));
  };

  const stageMap = new Map(bp.stages.map((s) => [s.id, s]));
  let currentId: string | null = startStageId;
  let reworkCtx: ReworkContext | null = initialRework;
  let stepsExecuted = 0;

  while (currentId && stepsExecuted < MAX_STEPS_PER_INVOCATION) {
    const stage = stageMap.get(currentId);
    if (!stage) {
      run.status = 'failed';
      run.error = `Unknown stage: ${currentId}`;
      emit();
      return cloneRun(run);
    }

    stepsExecuted += 1;
    run.status = 'running';
    run.currentStage = stage.id;
    const shouldGate = Boolean(stage.humanGate) && !(skipInitialGateCheck && stepsExecuted === 1);

    if (shouldGate) {
      const prevStep = [...run.timeline].reverse().find((t) => t.status === 'done');
      const gateStep: TimelineStep = {
        id: `${stage.id}-gate-${Date.now()}-${run.timeline.length}`,
        stage: stage.id,
        stageLabel: stage.label,
        worker: stage.worker,
        prompt: stage.prompt,
        engine: 'human-gate',
        status: 'gate',
        startedAtMs: Date.now(),
        elapsedMs: 0,
        dur: 'Waiting',
        out: reworkCtx
          ? `Returned to Human Gate on ${stage.label} after rework pass #${reworkCtx.pass}${reworkCtx.note ? ` ("${reworkCtx.note}")` : ''}.`
          : `Paused at Human Gate (${stage.label}): awaiting ${stage.worker} approval.${prevStep ? ` Latest: ${prevStep.stageLabel} (${prevStep.dur}).` : ''}`,
        attempt: run.timeline.filter((t) => t.stage === stage.id).length + 1,
      };
      run.timeline.push(gateStep);
      run.status = 'waiting_human';
      run.currentStage = stage.id;
      emit();
      return cloneRun(run);
    }

    const attempt = run.timeline.filter((t) => t.stage === stage.id && t.status !== 'gate').length + 1;
    const step: TimelineStep = {
      id: `${stage.id}-${Date.now()}-${run.timeline.length}`,
      stage: stage.id,
      stageLabel: stage.label,
      worker: stage.worker,
      prompt: stage.prompt,
      engine: resolveExecutorKind(stage),
      status: 'running',
      startedAtMs: Date.now(),
      elapsedMs: 0,
      dur: 'Running…',
      out: `Executing ${stage.label} with ${stage.worker}…`,
      attempt,
    };
    run.timeline.push(step);
    emit();
    await tick();

    const t0 = now();
    let result: StageExecutionResult;
    try {
      result = await executeBoundStage(stage, bp, ctx, run, reworkCtx);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      result = {
        ok: false,
        engine: resolveExecutorKind(stage),
        out: `Stage ${stage.label} threw an error: ${msg}`,
        error: msg,
      };
    }
    const elapsed = Math.max(0, now() - t0);
    run.elapsedMs += elapsed;

    step.engine = result.engine || step.engine;
    step.elapsedMs = Math.round(elapsed * 10) / 10;
    step.dur = result.ok ? formatElapsedMs(elapsed) : 'Failed';
    step.out = result.out;
    if (result.metrics) step.metrics = result.metrics;
    if (result.sources && result.sources.length) step.sources = result.sources;

    if (!result.ok) {
      step.status = 'failed';
      step.error = result.error || result.out;
      run.status = 'failed';
      run.currentStage = stage.id;
      run.error = step.error;
      emit();
      return cloneRun(run);
    }

    step.status = 'done';
    if (result.artifacts) {
      for (const art of result.artifacts) upsertArtifact(run.artifacts, art);
    }
    emit();

    if (shouldGate) {
      const gateStep: TimelineStep = {
        id: `${stage.id}-gate-${Date.now()}-${run.timeline.length}`,
        stage: stage.id,
        stageLabel: stage.label,
        worker: stage.worker,
        prompt: stage.prompt,
        engine: 'human-gate',
        status: 'gate',
        startedAtMs: Date.now(),
        elapsedMs: 0,
        dur: 'Waiting',
        out: reworkCtx
          ? `Paused at Human Gate on ${stage.label} after rework pass #${reworkCtx.pass}. Review updated output before advancing.`
          : `Paused at Human Gate on ${stage.label}: review real ${result.engine} results before advancing.`,
        metrics: result.metrics ? { ...result.metrics } : undefined,
        attempt,
      };
      run.timeline.push(gateStep);
      run.status = 'waiting_human';
      run.currentStage = stage.id;
      emit();
      return cloneRun(run);
    }

    reworkCtx = null;

    if (stage.id === 'end') {
      run.status = 'completed';
      run.currentStage = 'end';
      emit();
      return cloneRun(run);
    }

    const nextTrans = getForwardTransition(bp, stage.id, result.branchFlags);
    if (!nextTrans) {
      run.status = 'completed';
      run.currentStage = stage.id;
      emit();
      return cloneRun(run);
    }
    currentId = nextTrans.to;
  }

  run.status = 'failed';
  run.error = `Execution stopped after ${MAX_STEPS_PER_INVOCATION} stage hops (possible cycle).`;
  emit();
  return cloneRun(run);
}

export async function runBlueprint(args: {
  bp: WorkflowBlueprint;
  runNumber: number;
  ctx: WorkflowExecutionContext;
  hooks?: RunnerHooks;
}): Promise<WorkflowRunRecord> {
  const { bp, runNumber, ctx, hooks = {} } = args;
  const ddISO = String((ctx.kpis && ctx.kpis.ddISO) || (ctx.project && ctx.project.startDate) || '—');
  const startStage = bp.stages.find((s) => s.id === 'start') || bp.stages[0];
  const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const run: WorkflowRunRecord = {
    id: `run-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title: `${bp.label} #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
    bpId: bp.id,
    status: 'running',
    currentStage: startStage ? startStage.id : 'start',
    startedAt: at,
    startedAtMs: Date.now(),
    elapsedMs: 0,
    duration: '0ms',
    reworkCount: 0,
    artifacts: [],
    timeline: [],
  };
  if (!startStage) {
    run.status = 'failed';
    run.error = 'Blueprint has no stages.';
    return run;
  }
  return advanceDag(run, startStage.id, bp, ctx, hooks, null, false);
}

export async function resumeBlueprintFromGate(args: {
  run: WorkflowRunRecord;
  decision: GateDecisionInput;
  bp: WorkflowBlueprint;
  ctx: WorkflowExecutionContext;
  hooks?: RunnerHooks;
}): Promise<WorkflowRunRecord> {
  const { decision, bp, ctx, hooks = {} } = args;
  const run = cloneRun(args.run);
  const stageMap = new Map(bp.stages.map((s) => [s.id, s]));
  const gateStage = stageMap.get(run.currentStage);
  const gateStep = [...run.timeline].reverse().find((t) => t.stage === run.currentStage && t.status === 'gate')
    || run.timeline[run.timeline.length - 1];
  const note = typeof decision.note === 'string' ? decision.note.trim() : '';
  if (note) run.lastNote = note;

  if (decision.action === 'reject') {
    if (gateStep) {
      gateStep.status = 'rejected';
      gateStep.dur = 'Rejected';
      gateStep.decision = 'reject';
      if (note) gateStep.note = note;
      gateStep.out = `Rejected at ${gateStage?.label || run.currentStage}${note ? ` — "${note}"` : ''}. Run halted; master schedule unchanged.`;
    }
    run.status = 'rejected';
    run.duration = formatElapsedMs(run.elapsedMs);
    if (hooks.onUpdate) hooks.onUpdate(cloneRun(run));
    return cloneRun(run);
  }

  if (decision.action === 'rework') {
    const options = getReworkOptions(bp, run, run.currentStage);
    const targetId =
      (decision.targetStageId && stageMap.has(decision.targetStageId) ? decision.targetStageId : null) ||
      options[0]?.stageId ||
      run.currentStage;
    const targetStage = stageMap.get(targetId);
    run.reworkCount += 1;
    if (gateStep) {
      gateStep.status = 'rework';
      gateStep.dur = 'Rework';
      gateStep.decision = 'rework';
      gateStep.reworkTarget = targetId;
      if (note) gateStep.note = note;
      gateStep.out = `Requested rework #${run.reworkCount} → ${targetStage?.label || targetId}${note ? ` — "${note}"` : ''}.`;
    }
    const reworkCtx: ReworkContext = {
      pass: run.reworkCount,
      fromStage: run.currentStage,
      note: note || undefined,
    };
    if (hooks.onUpdate) hooks.onUpdate(cloneRun(run));
    return advanceDag(run, targetId, bp, ctx, hooks, reworkCtx, false);
  }

  const prevDone = [...run.timeline].reverse().find((t) => t.stage === run.currentStage && t.status === 'done' && t.engine !== 'human-gate');
  const runAfterApproval = gateStage && !prevDone && resolveExecutorKind(gateStage) !== 'human';
  const branchFlags =
    prevDone && prevDone.metrics
      ? {
          hasOverloads:
            typeof prevDone.metrics.overBefore === 'number' || typeof prevDone.metrics.overAfter === 'number'
              ? Number(prevDone.metrics.overBefore || 0) > 0 || Number(prevDone.metrics.overAfter || 0) > 0
              : undefined,
          hasSlip:
            typeof prevDone.metrics.finishBefore === 'string' && typeof prevDone.metrics.finishAfter === 'string'
              ? prevDone.metrics.finishBefore !== prevDone.metrics.finishAfter
              : undefined,
        }
      : undefined;
  const nextTrans = gateStage ? getForwardTransition(bp, gateStage.id, branchFlags) : null;
  if (gateStep) {
    gateStep.status = 'done';
    gateStep.dur = 'Approved';
    gateStep.decision = 'approve';
    if (note) gateStep.note = note;
    const nextLabel = runAfterApproval ? gateStage.label : nextTrans ? stageMap.get(nextTrans.to)?.label || nextTrans.to : 'End';
    gateStep.out = `Approved at ${gateStage?.label || run.currentStage}${note ? ` — "${note}"` : ''} → ${nextLabel}.`;
  }
  if (runAfterApproval) {
    if (hooks.onUpdate) hooks.onUpdate(cloneRun(run));
    return advanceDag(run, gateStage.id, bp, ctx, hooks, null, true);
  }
  if (gateStage && gateStage.openTarget === 'reports') {
    const ddISO = String((ctx.kpis && ctx.kpis.ddISO) || '—');
    upsertArtifact(run.artifacts, {
      name: `Approved Report Pack (${ddISO})`,
      kind: 'Reports',
      stage: gateStage.id,
      detail: note || undefined,
    });
  }
  if (gateStage && gateStage.id === 'coord-gate') {
    const ddISO = String((ctx.kpis && ctx.kpis.ddISO) || '—');
    upsertArtifact(run.artifacts, {
      name: `F80 Coordination Fork (${ddISO})`,
      kind: 'Scenario',
      stage: gateStage.id,
      detail: note || undefined,
    });
  }

  if (!nextTrans) {
    run.status = 'completed';
    run.duration = formatElapsedMs(run.elapsedMs);
    if (hooks.onUpdate) hooks.onUpdate(cloneRun(run));
    return cloneRun(run);
  }
  if (hooks.onUpdate) hooks.onUpdate(cloneRun(run));
  return advanceDag(run, nextTrans.to, bp, ctx, hooks, null, false);
}

export async function retryBlueprintStage(args: {
  run: WorkflowRunRecord;
  stageId: string;
  bp: WorkflowBlueprint;
  ctx: WorkflowExecutionContext;
  hooks?: RunnerHooks;
}): Promise<WorkflowRunRecord> {
  const { stageId, bp, ctx, hooks = {} } = args;
  const run = cloneRun(args.run);
  run.error = undefined;
  return advanceDag(run, stageId, bp, ctx, hooks, null, false);
}
