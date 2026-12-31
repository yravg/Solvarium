import { scenarioMeta } from '../../workspace/logic/scenarioOps.ts';
import { rollupProgressEdits } from '../../workspace/logic/simpleProgress.ts';
import {
  evaluateProjectValue,
  evaluateValueDistribution,
  resolvePlan,
} from '../../analysis/value/valueFunction.ts';
import type { CpmResult, ScenarioEntry, ScheduleProject } from './scenarioTypes.ts';

export interface ProposalEdit {
  actId: string;
  toPct?: number;
}

export interface ProposalCrashEdit {
  actId: string;
  cut?: number;
}

export interface ProposalApplyPlan {
  kind?: string;
  label?: string;
  branchId?: string;
  project?: ScheduleProject;
  edits?: ProposalEdit[];
  actId?: string;
  delta?: number;
  crashEdit?: ProposalCrashEdit;
  res?: CpmResult | null;
  plan?: CpmResult | null;
  order?: string[];
  engine?: string;
  extraDirectCost?: number;
  [key: string]: unknown;
}

export interface ProposalForkSpec {
  name?: string;
  project?: ScheduleProject;
  plan?: CpmResult | null;
  order?: string[];
  wasLeveled?: boolean;
}

export interface ProposalValueMeta {
  afterEV?: number;
  afterPTarget?: number;
  bufferPct?: number;
}

export interface SimpleProposal {
  title?: string;
  summary?: string;
  forkSpec?: ProposalForkSpec | null;
  applyPlan?: ProposalApplyPlan | null;
  valueMeta?: ProposalValueMeta | null;
}

export interface ForkProposalOptions {
  startISO?: string;
  name?: string;
}

export interface ProposalAppLike {
  project?: ScheduleProject | null;
  scenarios?: ScenarioEntry[];
  state?: { startDate?: string; scenRev?: number; [key: string]: unknown };
  activeScenarioId?: string | null;
  order?: string[];
  orderRule?: string;
  changeBaseline?: unknown;
  leveled?: CpmResult | null;
  baseline?: CpmResult | null;
  saveScenarios?: () => void;
  setState?: (updater: (prev: Record<string, unknown>) => Record<string, unknown>) => void;
  forceUpdate?: () => void;
  snapUndo?: (label: string) => void;
  span?: (plan: CpmResult | null | undefined) => number;
  agentLevelCommit?: (plan: CpmResult, spanVal: number) => void;
}

export function cloneSimpleProject<T extends Record<string, any>>(p: T): T;
export function cloneSimpleProject(p: null | undefined): null;
export function cloneSimpleProject<T extends Record<string, any>>(p: T | null | undefined): T | null;
export function cloneSimpleProject<T extends Record<string, any>>(p: T | null | undefined): T | null {
  if (!p) return null;
  return {
    ...p,
    ext: p.ext ? (JSON.parse(JSON.stringify(p.ext)) as Record<string, unknown>) : undefined,
    calendars: Object.fromEntries(Object.entries((p.calendars || {}) as Record<string, Record<string, unknown>>).map(([k, c]) => [k, { ...c }])),
    resources: ((p.resources || []) as Array<Record<string, unknown>>).map((r) => ({ ...r })),
    activities: ((p.activities || []) as Array<Record<string, unknown>>).map((a) => ({
      ...a,
      preds: ((a.preds || []) as Array<Record<string, unknown>>).map((x) => ({ ...x })),
      req: { ...((a.req || {}) as Record<string, number>) },
    })),
  } as T;
}

function materializeProposalProject(
  baseProject: ScheduleProject,
  proposal: SimpleProposal,
): ScheduleProject | null {
  if (proposal && proposal.forkSpec && proposal.forkSpec.project) {
    return cloneSimpleProject(proposal.forkSpec.project);
  }
  const plan = proposal && proposal.applyPlan;
  if (plan && plan.project) {
    return cloneSimpleProject(plan.project);
  }
  const copy = cloneSimpleProject(baseProject);
  if (!copy || !plan) return copy;
  if (plan.kind === 'logic' && Array.isArray(plan.edits)) {
    for (const e of plan.edits) {
      const idx = copy.activities.findIndex((x) => x.id === e.actId);
      if (idx > 0 && !(copy.activities[idx].preds || []).length) {
        copy.activities[idx].preds = [{ id: copy.activities[idx - 1].id, type: 'FS', lag: 0 }];
      }
    }
  } else if (plan.kind === 'progress' && Array.isArray(plan.edits)) {
    // STALE-01: route through the canonical writer so the what-if/fork after-project carries the same
    // status/remain/pct state an applied roll-up would leave behind.
    const rolled = rollupProgressEdits(copy, plan.edits, copy.dataDate);
    if (rolled) copy.activities = rolled.activities;
  } else if (plan.kind === 'tia' && plan.actId) {
    const a = copy.activities.find((x) => x.id === plan.actId);
    if (a) a.dur = (a.dur || 0) + (plan.delta || 0);
  } else if (plan.kind === 'whatif_branch' && plan.crashEdit) {
    const a = copy.activities.find((x) => x.id === plan.crashEdit?.actId);
    if (a) a.dur = Math.max(1, (a.dur || 0) - (plan.crashEdit.cut || 0));
  }
  return copy;
}

export function forkProposalToF80Scenario(
  app: ProposalAppLike | null | undefined,
  proposal: SimpleProposal | null | undefined,
  opts: ForkProposalOptions = {},
): ScenarioEntry | null {
  if (!app || !app.project || !proposal) return null;
  const list = Array.isArray(app.scenarios) ? app.scenarios : [];
  const startISO = opts.startISO || (app.state && app.state.startDate) || '2026-06-15';
  const rawName = opts.name ||
    (proposal.forkSpec && proposal.forkSpec.name) ||
    (proposal.applyPlan && proposal.applyPlan.label) ||
    proposal.title ||
    'What-If Fork';

  const buildMeta = scenarioMeta as unknown as (
    existing: ScenarioEntry[],
    opts: { name: string; creator: string; dataDate: string; parent: string | null },
  ) => { id: string; name: string; createdAt: number; parent?: string | null; creator?: string; dataDate?: string | null };
  const meta = buildMeta(list, {
    name: rawName,
    creator: 'agent',
    dataDate: startISO,
    parent: app.activeScenarioId || null,
  });

  const forkedProject = materializeProposalProject(app.project, proposal);
  if (!forkedProject) return null;
  const rawPlan = (proposal.forkSpec && proposal.forkSpec.plan) ||
    (proposal.applyPlan && (proposal.applyPlan.res || proposal.applyPlan.plan)) ||
    null;
  const solvedPlan = resolvePlan(forkedProject, rawPlan) as CpmResult | null;
  const extraDirectCost = Number((proposal.applyPlan && proposal.applyPlan.extraDirectCost) || 0) || 0;
  const evNow = evaluateProjectValue(forkedProject, solvedPlan, { extraDirectCost }) as {
    projections: { joint: { value: number } };
    finishWd: number;
  };
  const dist = evaluateValueDistribution(forkedProject, solvedPlan, { extraDirectCost }, { iterations: 120 }) as {
    expectedV: number;
    pTarget: number;
    bufferConsumedPct: number;
  };

  const order = (
    (proposal.forkSpec && proposal.forkSpec.order) ||
    (proposal.applyPlan && proposal.applyPlan.order) ||
    (solvedPlan && solvedPlan.order) ||
    app.order ||
    []
  ).slice();

  const wasLeveled = Boolean(
    (proposal.forkSpec && proposal.forkSpec.wasLeveled) ||
    (proposal.applyPlan && proposal.applyPlan.kind === 'level') ||
    (proposal.applyPlan && proposal.applyPlan.kind === 'whatif_branch' && proposal.applyPlan.engine !== 'cpm'),
  );

  const clonedBase = cloneSimpleProject(app.project);
  const entry: ScenarioEntry = {
    ...meta,
    prompt: proposal.title || rawName,
    note: proposal.summary || '',
    project: forkedProject,
    base: clonedBase ? clonedBase.activities : [],
    order,
    orderRule: app.orderRule || 'LST',
    changeBaseline: app.changeBaseline || null,
    wasLeveled,
    res: solvedPlan,
    valueEval: {
      expectedV: proposal.valueMeta && Number.isFinite(proposal.valueMeta.afterEV) ? proposal.valueMeta.afterEV : dist.expectedV,
      value: evNow.projections.joint.value,
      finishWd: evNow.finishWd,
      pTarget: proposal.valueMeta && Number.isFinite(proposal.valueMeta.afterPTarget) ? proposal.valueMeta.afterPTarget : dist.pTarget,
      bufferPct: proposal.valueMeta && Number.isFinite(proposal.valueMeta.bufferPct) ? proposal.valueMeta.bufferPct : dist.bufferConsumedPct,
    },
  };

  app.scenarios = [...list, entry];
  if (typeof app.saveScenarios === 'function') app.saveScenarios();
  if (typeof app.setState === 'function') {
    app.setState((s) => ({ ...(s || {}), scenRev: (Number(s && s.scenRev) || 0) + 1 }));
  }
  return entry;
}

export function applySpecialProposalPlan(
  app: ProposalAppLike | null | undefined,
  plan: ProposalApplyPlan | null | undefined,
  commitProject: (label: string, mutator: (p: ScheduleProject) => void) => void,
): string | null {
  if (!app || !app.project || !plan) return null;
  if (plan.kind === 'whatif_branch') {
    const label = `Skedy: ${plan.label || plan.branchId || 'What-If Branch'}`;
    if (plan.crashEdit && plan.crashEdit.actId) {
      const crashEdit = plan.crashEdit;
      commitProject(label, (p) => {
        const a = p.activities.find((x) => x.id === crashEdit.actId);
        if (a) a.dur = Math.max(1, (a.dur || 0) - (crashEdit.cut || 0));
      });
      if (plan.plan && plan.plan.ok && plan.engine !== 'cpm') {
        app.leveled = plan.plan;
        if (Array.isArray(plan.order) && plan.order.length) app.order = plan.order.slice();
        if (typeof app.forceUpdate === 'function') app.forceUpdate();
      }
      return label;
    }
    if (plan.plan && plan.plan.ok) {
      const now = app.leveled && app.leveled.ok ? app.leveled : app.baseline;
      if (typeof app.snapUndo === 'function') app.snapUndo(label);
      if (Array.isArray(plan.order) && plan.order.length) app.order = plan.order.slice();
      if (typeof app.agentLevelCommit === 'function') {
        app.agentLevelCommit(plan.plan, app.span ? app.span(now) : (now && now.makespan) || 0);
      } else {
        app.leveled = plan.plan;
        if (typeof app.forceUpdate === 'function') app.forceUpdate();
      }
      return label;
    }
    if (plan.project) {
      const planProject = plan.project;
      commitProject(label, (p) => {
        const next = cloneSimpleProject(planProject);
        if (!next) return;
        p.activities = next.activities;
        if (next.ext) p.ext = next.ext;
      });
      return label;
    }
    return null;
  }

  if (plan.kind === 'sdpm_targets' && plan.project) {
    const label = `Skedy: ${plan.label || 'Lock SDPM Targets'}`;
    const planProject = plan.project;
    commitProject(label, (p) => {
      const next = cloneSimpleProject(planProject);
      if (!next) return;
      p.activities = next.activities;
      p.ext = next.ext;
      if (next.calendars) p.calendars = next.calendars;
    });
    return label;
  }

  return null;
}
