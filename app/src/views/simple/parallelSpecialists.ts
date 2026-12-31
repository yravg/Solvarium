import { ROSTER, rosterById } from '../../agent/roster.ts';
import { runSimplePlaybook, runSdpmValuePlaybook } from '../../agent/simplePlaybooks.ts';
import { runHealth } from '../../agent/dcma.js';
import { computeSimpleKpis } from '../../analysis/reports/simpleBrief.ts';
import { moneyText } from '../../util/money.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { isoAddDays } from '../../util/dates.ts';
import { rollupProgressEdits } from '../../workspace/logic/simpleProgress.ts';
import { cloneSimpleProject } from './simpleProposalOps.ts';
import { buildFullDiffRows } from './chatBlockStore.ts';
import type {
  ActivityDiffRow,
  ChatProposalData,
  ParallelAgentRun,
  ParallelConflict,
  ProposalMetrics,
} from './chatBlockTypes.ts';
import type { ResolvedPromptContext } from './richContextPills.ts';

function fmtIso(startISO: string, day: number): string {
  if (!Number.isFinite(day)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(day)); } catch { return 'Day ' + day; }
}

function toProposalData(
  raw: any,
  beforeProject: any,
  beforeCpm: any,
  agentId: string
): ChatProposalData | null {
  if (!raw) return null;
  const afterProject = raw.forkSpec?.project || raw.applyPlan?.project || beforeProject;
  const afterCpm = raw.forkSpec?.plan || raw.applyPlan?.res || raw.applyPlan?.plan || beforeCpm;
  const diffRows = buildFullDiffRows({
    beforeProject,
    beforeCpm,
    afterProject,
    afterCpm,
    changes: Array.isArray(raw.changes) ? raw.changes : [],
    agentId,
  });
  return {
    id: raw.id,
    ok: raw.ok !== false,
    engine: raw.engine || `@${agentId}`,
    title: String(raw.title || agentId),
    summary: String(raw.summary || ''),
    metrics: raw.metrics || null,
    valueMeta: raw.valueMeta || null,
    sources: Array.isArray(raw.sources) ? raw.sources : [],
    changes: Array.isArray(raw.changes) ? raw.changes : [],
    diffRows,
    applyPlan: raw.applyPlan || null,
    forkSpec: raw.forkSpec || null,
  };
}

export async function runSingleSpecialistOnClone(opts: {
  agentId: string;
  project: any;
  cpm: any;
  schedule: any;
  order: string[];
  startISO: string;
  prompt: string;
  context?: ResolvedPromptContext;
}): Promise<ParallelAgentRun> {
  const startedAt = Date.now();
  const id = String(opts.agentId || '').toLowerCase();
  const entry = rosterById(id) || ROSTER[0];
  const cloned = cloneSimpleProject(opts.project);
  const baseCpm = opts.cpm && opts.cpm.ok ? opts.cpm : (opts.schedule?.cpm ? opts.schedule.cpm(cloned) : { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] });
  const ctx = { project: cloned, cpm: baseCpm, schedule: opts.schedule, order: (opts.order || []).slice(), startISO: opts.startISO };

  try {
    let raw: any = null;
    const lc = String(opts.prompt || '').toLowerCase();

    if (id === 'optimiser') {
      raw = /value|npv|recover|crash|what.?if/.test(lc)
        ? await runSdpmValuePlaybook('vbp-whatif', ctx)
        : await runSimplePlaybook('pb-level', ctx);
    } else if (id === 'risk-analyst') {
      if (/delay|tia|slip/.test(lc)) {
        raw = await runSimplePlaybook('pb-tia', ctx);
      } else {
        raw = await runSdpmValuePlaybook('vbp-pdrag', ctx);
      }
    } else if (id === 'assurance-agent') {
      raw = await runSimplePlaybook('pb-logic', ctx);
    } else if (id === 'claims-analyst') {
      raw = /tia|delay|slip|fragnet/.test(lc)
        ? await runSimplePlaybook('pb-tia', ctx)
        : await runSimplePlaybook('pb-bl', ctx);
    } else if (id === 'report-writer') {
      raw = /progress|update|data date/.test(lc)
        ? await runSimplePlaybook('pb-prog', ctx)
        : await runSimplePlaybook('pb-brief', ctx);
    } else if (id === 'cost-evm-analyst') {
      const kpis = computeSimpleKpis(cloned, baseCpm, [], opts.startISO);
      const sdpm = await runSdpmValuePlaybook('vbp-fever', ctx);
      raw = {
        ...sdpm,
        title: 'Cost & EVM Analysis',
        // MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels the amount.
        summary: `BAC ${moneyText(kpis.bac || 0, (cloned && (cloned as any).currency) || '')} · SPI ${kpis.spi ?? '—'} · CPI ${kpis.cpi ?? '—'}. ${sdpm.summary}`,
      };
    } else if (id === 'editor') {
      const pctMatch = lc.match(/([+-]?\d+)\s*%/);
      const dayMatch = lc.match(/([+-]\d+)\s*d/);
      const targets = (opts.context?.activities && opts.context.activities.length)
        ? opts.context.activities
        : (opts.context?.wbsNames && opts.context.wbsNames.length)
          ? (cloned.activities || []).filter((a: any) => opts.context?.wbsNames.some((w) => String(a.wbs || '').toLowerCase() === w.toLowerCase()))
          : [];
      if (targets.length && (pctMatch || dayMatch)) {
        const edited = cloneSimpleProject(cloned);
        const edits: Array<{ actId: string; name: string; change: string }> = [];
        for (const t of targets) {
          const a = edited.activities.find((x: any) => x.id === t.id);
          if (!a) continue;
          const prevDur = Number(a.dur || 0);
          const nextDur = dayMatch
            ? Math.max(1, prevDur + Number(dayMatch[1]))
            : Math.max(1, Math.round(prevDur * (1 + Number(pctMatch![1]) / 100)));
          if (nextDur !== prevDur) {
            a.dur = nextDur;
            edits.push({ actId: a.id, name: a.name, change: `Duration ${prevDur}d -> ${nextDur}d` });
          }
        }
        const nextCpm = opts.schedule?.cpm ? opts.schedule.cpm(edited) : baseCpm;
        raw = {
          id: 'editor-edit',
          ok: true,
          engine: '@editor',
          title: 'Schedule Editor Dry-Run',
          summary: edits.length
            ? `Proposed ${edits.length} duration edit(s) on cloned snapshot; finish ${fmtIso(opts.startISO, finishDayOf(baseCpm.makespan))} -> ${fmtIso(opts.startISO, finishDayOf(nextCpm.makespan))}.`
            : 'No matching duration changes computed.',
          metrics: {
            finishBefore: fmtIso(opts.startISO, finishDayOf(baseCpm.makespan)),
            finishAfter: fmtIso(opts.startISO, finishDayOf(nextCpm.makespan)),
            overBefore: (baseCpm.overloads || []).length,
            overAfter: (nextCpm.overloads || []).length,
            affected: edits.length,
          },
          sources: edits.map((e) => e.actId),
          changes: edits,
          applyPlan: edits.length ? { kind: 'whatif_branch', label: 'Editor Dry-Run', engine: 'cpm', project: edited, plan: nextCpm } : null,
          forkSpec: edits.length ? { name: 'Editor Dry-Run', project: edited, plan: nextCpm, order: opts.order || [], wasLeveled: false } : null,
        };
      } else {
        raw = await runSimplePlaybook('pb-prog', ctx);
      }
    } else if (id === 'schedule-analyst') {
      const acts = Array.isArray(cloned.activities) ? cloned.activities : [];
      const scoped = (opts.context?.activities?.length)
        ? opts.context.activities
        : acts.filter((a: any) => baseCpm.TF && baseCpm.TF[a.id] <= 0);
      const list = scoped.length ? scoped : acts.slice(0, 6);
      raw = {
        id: 'schedule-analyst',
        ok: true,
        engine: '@schedule-analyst',
        title: 'Critical Path & Float Analysis',
        summary: `Finish ${fmtIso(opts.startISO, finishDayOf(baseCpm.makespan))} (${baseCpm.makespanWd || baseCpm.makespan} wd). ${list.length} driving/scoped activity(ies) inspected.`,
        sources: list.slice(0, 12).map((a: any) => a.id),
        changes: list.map((a: any) => ({
          actId: a.id,
          name: a.name,
          change: `Start Day ${Math.round(baseCpm.S?.[a.id] ?? 0)} · Finish Day ${Math.round(baseCpm.F?.[a.id] ?? 0)} · TF ${Math.round(baseCpm.TF?.[a.id] ?? 0)}d`,
        })),
        applyPlan: null,
      };
    } else {
      const health = (() => { try { return runHealth(cloned, baseCpm) || []; } catch { return []; } })();
      const pass = health.filter((h: any) => h.status === 'pass').length;
      raw = {
        id,
        ok: true,
        engine: '@' + id,
        title: entry.name,
        summary: `Diagnostics on cloned snapshot: ${pass}/${health.length || 14} checks passing, ${(baseCpm.overloads || []).length} resource overload(s), finish ${fmtIso(opts.startISO, finishDayOf(baseCpm.makespan))}.`,
        sources: (cloned.activities || []).slice(0, 5).map((a: any) => a.id),
        changes: health.filter((h: any) => h.status !== 'pass').map((h: any) => ({
          actId: String(h.id || h.no || 'CHK'),
          name: String(h.name || 'Check'),
          change: `${h.status}: ${h.detail || h.value || ''}`,
        })),
        applyPlan: null,
      };
    }

    const proposal = toProposalData(raw, cloned, baseCpm, id);
    const hasMutatingPlan = Boolean(proposal && proposal.applyPlan);
    const contextNote = opts.context?.contextSummaryLines?.length
      ? ` [Context: ${opts.context.contextSummaryLines.slice(0, 2).join('; ')}]`
      : '';
    return {
      agentId: id,
      agentName: entry.name,
      domain: entry.domain,
      status: 'done',
      startedAt,
      elapsedMs: Math.max(1, Date.now() - startedAt),
      summary: (proposal?.summary || 'Analysis completed.') + contextNote,
      sources: proposal?.sources || [],
      diffRows: proposal?.diffRows || [],
      proposal,
      included: hasMutatingPlan,
    };
  } catch (err: any) {
    return {
      agentId: id,
      agentName: entry.name,
      domain: entry.domain,
      status: 'failed',
      startedAt,
      elapsedMs: Math.max(1, Date.now() - startedAt),
      summary: `Specialist failed: ${err?.message || String(err)}`,
      sources: [],
      diffRows: [],
      proposal: null,
      included: false,
      error: err?.message || String(err),
    };
  }
}

function applyPlanToClone(targetProj: any, plan: Record<string, any> | null | undefined): { leveledPlan: any; order: string[] | null } {
  if (!plan) return { leveledPlan: null, order: null };
  if (plan.kind === 'logic' && Array.isArray(plan.edits)) {
    for (const e of plan.edits) {
      const idx = targetProj.activities.findIndex((x: any) => x.id === e.actId);
      if (idx > 0 && !(targetProj.activities[idx].preds || []).length) {
        targetProj.activities[idx].preds = [{ id: targetProj.activities[idx - 1].id, type: 'FS', lag: 0 }];
      }
    }
  } else if (plan.kind === 'progress' && Array.isArray(plan.edits)) {
    // STALE-01: canonical writer - a raw pct-only write stays invisible to every effectivePct() reader.
    const rolled = rollupProgressEdits(targetProj, plan.edits, targetProj.dataDate);
    if (rolled) targetProj.activities = rolled.activities;
  } else if (plan.kind === 'tia' && plan.actId) {
    const a = targetProj.activities.find((x: any) => x.id === plan.actId);
    if (a) a.dur = Math.max(0, (a.dur || 0) + (Number(plan.delta) || 0));
  } else if (plan.kind === 'whatif_branch' && plan.crashEdit) {
    const a = targetProj.activities.find((x: any) => x.id === plan.crashEdit.actId);
    if (a) a.dur = Math.max(1, (a.dur || 0) - (Number(plan.crashEdit.cut) || 0));
  } else if ((plan.kind === 'whatif_branch' || plan.kind === 'sdpm_targets') && plan.project) {
    const srcActs = new Map<string, any>();
    for (const a of (plan.project.activities || [])) srcActs.set(String(a.id), a);
    for (const a of (targetProj.activities || [])) {
      const s = srcActs.get(String(a.id));
      if (!s) continue;
      if (s.dur !== a.dur) a.dur = s.dur;
      if (s.pct !== a.pct) a.pct = s.pct;
      if (JSON.stringify(s.preds || []) !== JSON.stringify(a.preds || [])) {
        a.preds = (s.preds || []).map((x: any) => ({ ...x }));
      }
    }
    if (plan.project.ext) targetProj.ext = JSON.parse(JSON.stringify(plan.project.ext));
  } else if (plan.kind === 'level' && plan.res && plan.res.ok) {
    return { leveledPlan: plan.res, order: Array.isArray(plan.res.order) ? plan.res.order.slice() : null };
  }
  return { leveledPlan: null, order: null };
}

export function buildUnifiedParallelProposal(opts: {
  baseProject: any;
  baseCpm: any;
  runs: ParallelAgentRun[];
  schedule: any;
  order: string[];
  startISO: string;
}): {
  proposal: ChatProposalData | null;
  unifiedDiffRows: ActivityDiffRow[];
  conflicts: ParallelConflict[];
} {
  const includedRuns = (opts.runs || []).filter((r) => r.status === 'done' && r.included && r.proposal?.applyPlan);
  const touchedByKey = new Map<string, string[]>();
  for (const r of includedRuns) {
    for (const row of r.diffRows) {
      if (row.field === 'Change') continue;
      const k = `${row.actId}::${row.field}`;
      const list = touchedByKey.get(k) || [];
      if (!list.includes(r.agentId)) list.push(r.agentId);
      touchedByKey.set(k, list);
    }
  }
  const conflicts: ParallelConflict[] = [];
  for (const [k, agents] of touchedByKey.entries()) {
    if (agents.length > 1) {
      const [actId, field] = k.split('::');
      conflicts.push({ actId, field, agents });
    }
  }

  const allDiffRows: ActivityDiffRow[] = [];
  for (const r of (opts.runs || [])) {
    if (r.status !== 'done') continue;
    for (const row of r.diffRows) {
      allDiffRows.push({ ...row, agentId: row.agentId || r.agentId });
    }
  }

  if (!includedRuns.length) {
    return { proposal: null, unifiedDiffRows: allDiffRows, conflicts };
  }

  const mergedProj = cloneSimpleProject(opts.baseProject);
  let leveledPlan: any = null;
  let mergedOrder: string[] | null = null;
  for (const r of includedRuns) {
    const res = applyPlanToClone(mergedProj, r.proposal?.applyPlan);
    if (res.leveledPlan) leveledPlan = res.leveledPlan;
    if (res.order) mergedOrder = res.order;
  }

  const afterCpm = leveledPlan && leveledPlan.ok
    ? leveledPlan
    : (opts.schedule?.cpm ? opts.schedule.cpm(mergedProj) : opts.baseCpm);

  const mergedDiffRows = buildFullDiffRows({
    beforeProject: opts.baseProject,
    beforeCpm: opts.baseCpm,
    afterProject: mergedProj,
    afterCpm,
    changes: includedRuns.flatMap((r) => r.proposal?.changes || []),
  });

  const taggedRows: ActivityDiffRow[] = mergedDiffRows.map((row) => {
    const owner = includedRuns.find((r) => r.diffRows.some((d) => d.actId === row.actId));
    return { ...row, agentId: owner ? owner.agentId : includedRuns[0].agentId };
  });

  const metrics: ProposalMetrics = {
    finishBefore: fmtIso(opts.startISO, finishDayOf(opts.baseCpm?.makespan)),
    finishAfter: fmtIso(opts.startISO, finishDayOf(afterCpm?.makespan)),
    overBefore: (opts.baseCpm?.overloads || []).length,
    overAfter: (afterCpm?.overloads || []).length,
    affected: taggedRows.length,
  };

  const includedAgents = includedRuns.map((r) => r.agentId);
  const label = `Unified (${includedAgents.map((a) => '@' + a).join(' + ')})`;

  const proposal: ChatProposalData = {
    id: 'parallel-unified',
    ok: true,
    engine: 'Parallel Specialists',
    title: label,
    summary: `Merged ${includedAgents.length} specialist proposal(s): Finish ${metrics.finishBefore} -> ${metrics.finishAfter}, Overloads ${metrics.overBefore} -> ${metrics.overAfter}, ${metrics.affected} change(s).`,
    metrics,
    valueMeta: null,
    sources: [...new Set(includedRuns.flatMap((r) => r.sources))],
    changes: taggedRows.map((r) => ({ actId: r.actId, name: r.name, change: r.change })),
    diffRows: taggedRows,
    applyPlan: {
      kind: 'parallel_merge',
      label,
      project: mergedProj,
      leveledPlan,
      order: mergedOrder || opts.order || [],
      includedAgents,
    },
    forkSpec: {
      name: label,
      project: mergedProj,
      plan: afterCpm,
      order: mergedOrder || opts.order || [],
      wasLeveled: Boolean(leveledPlan && leveledPlan.ok),
    },
  };

  return { proposal, unifiedDiffRows: taggedRows, conflicts };
}

export async function runParallelSpecialists(opts: {
  specialistIds: string[];
  project: any;
  cpm: any;
  schedule: any;
  order: string[];
  startISO: string;
  prompt: string;
  context?: ResolvedPromptContext;
  onUpdate?: (runs: ParallelAgentRun[]) => void;
}): Promise<{
  runs: ParallelAgentRun[];
  proposal: ChatProposalData | null;
  unifiedDiffRows: ActivityDiffRow[];
  conflicts: ParallelConflict[];
}> {
  const uniqueIds = [...new Set((opts.specialistIds || []).map((s) => String(s).toLowerCase()))];
  const initialRuns: ParallelAgentRun[] = uniqueIds.map((id) => {
    const entry = rosterById(id) || ROSTER[0];
    return {
      agentId: id,
      agentName: entry.name,
      domain: entry.domain,
      status: 'running',
      startedAt: Date.now(),
      elapsedMs: 0,
      summary: 'Running on cloned schedule snapshot…',
      sources: [],
      diffRows: [],
      proposal: null,
      included: false,
    };
  });
  opts.onUpdate?.(initialRuns.slice());

  const currentRuns = initialRuns.slice();
  const settled = await Promise.all(
    uniqueIds.map(async (agentId, idx) => {
      const res = await runSingleSpecialistOnClone({
        agentId,
        project: opts.project,
        cpm: opts.cpm,
        schedule: opts.schedule,
        order: opts.order,
        startISO: opts.startISO,
        prompt: opts.prompt,
        context: opts.context,
      });
      currentRuns[idx] = res;
      opts.onUpdate?.(currentRuns.slice());
      return res;
    })
  );

  const unified = buildUnifiedParallelProposal({
    baseProject: opts.project,
    baseCpm: opts.cpm,
    runs: settled,
    schedule: opts.schedule,
    order: opts.order,
    startISO: opts.startISO,
  });

  return { runs: settled, ...unified };
}
