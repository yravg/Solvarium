import { scenarioMeta } from '../../workspace/logic/scenarioOps.js';
import {
  evaluateProjectValue,
  evaluateValueDistribution,
  resolvePlan,
} from '../../analysis/value/valueFunction.js';

export function cloneSimpleProject(p) {
  if (!p) return null;
  return {
    ...p,
    ext: p.ext ? JSON.parse(JSON.stringify(p.ext)) : undefined,
    calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]) => [k, { ...c }])),
    resources: (p.resources || []).map((r) => ({ ...r })),
    activities: (p.activities || []).map((a) => ({
      ...a,
      preds: (a.preds || []).map((x) => ({ ...x })),
      req: { ...(a.req || {}) },
    })),
  };
}

function materializeProposalProject(baseProject, proposal) {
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
    for (const e of plan.edits) {
      const a = copy.activities.find((x) => x.id === e.actId);
      if (a) a.pct = e.toPct;
    }
  } else if (plan.kind === 'tia' && plan.actId) {
    const a = copy.activities.find((x) => x.id === plan.actId);
    if (a) a.dur = (a.dur || 0) + (plan.delta || 0);
  } else if (plan.kind === 'whatif_branch' && plan.crashEdit) {
    const a = copy.activities.find((x) => x.id === plan.crashEdit.actId);
    if (a) a.dur = Math.max(1, (a.dur || 0) - (plan.crashEdit.cut || 0));
  }
  return copy;
}

export function forkProposalToF80Scenario(app, proposal, opts = {}) {
  if (!app || !app.project || !proposal) return null;
  const list = Array.isArray(app.scenarios) ? app.scenarios : [];
  const startISO = opts.startISO || (app.state && app.state.startDate) || '2026-06-15';
  const rawName = opts.name ||
    (proposal.forkSpec && proposal.forkSpec.name) ||
    (proposal.applyPlan && proposal.applyPlan.label) ||
    proposal.title ||
    'What-If Fork';

  const meta = scenarioMeta(list, {
    name: rawName,
    creator: 'agent',
    dataDate: startISO,
    parent: app.activeScenarioId || null,
  });

  const forkedProject = materializeProposalProject(app.project, proposal);
  const rawPlan = (proposal.forkSpec && proposal.forkSpec.plan) ||
    (proposal.applyPlan && (proposal.applyPlan.res || proposal.applyPlan.plan)) ||
    null;
  const solvedPlan = resolvePlan(forkedProject, rawPlan);
  const extraDirectCost = Number((proposal.applyPlan && proposal.applyPlan.extraDirectCost) || 0) || 0;
  const evNow = evaluateProjectValue(forkedProject, solvedPlan, { extraDirectCost });
  const dist = evaluateValueDistribution(forkedProject, solvedPlan, { extraDirectCost }, { iterations: 120 });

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
    (proposal.applyPlan && proposal.applyPlan.kind === 'whatif_branch' && proposal.applyPlan.engine !== 'cpm')
  );

  const entry = {
    ...meta,
    prompt: proposal.title || rawName,
    note: proposal.summary || '',
    project: forkedProject,
    base: cloneSimpleProject(app.project).activities,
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
    app.setState((s) => ({ ...(s || {}), scenRev: ((s && s.scenRev) || 0) + 1 }));
  }
  return entry;
}

export function applySpecialProposalPlan(app, plan, commitProject) {
  if (!app || !app.project || !plan) return null;
  if (plan.kind === 'whatif_branch') {
    const label = `Skedy: ${plan.label || plan.branchId || 'What-If Branch'}`;
    if (plan.crashEdit && plan.crashEdit.actId) {
      commitProject(label, (p) => {
        const a = p.activities.find((x) => x.id === plan.crashEdit.actId);
        if (a) a.dur = Math.max(1, (a.dur || 0) - (plan.crashEdit.cut || 0));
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
      commitProject(label, (p) => {
        const next = cloneSimpleProject(plan.project);
        p.activities = next.activities;
        if (next.ext) p.ext = next.ext;
      });
      return label;
    }
    return null;
  }

  if (plan.kind === 'sdpm_targets' && plan.project) {
    const label = `Skedy: ${plan.label || 'Lock SDPM Targets'}`;
    commitProject(label, (p) => {
      const next = cloneSimpleProject(plan.project);
      p.activities = next.activities;
      p.ext = next.ext;
      if (next.calendars) p.calendars = next.calendars;
    });
    return label;
  }

  return null;
}
