// AGT-001: the typed schedule API of the chat agent. The agent's turn code (state/agent.js, state/agentChat.js, agent/analysisTools.js,
// agent/sources.js, the proposal impact, workspace/logic/chatWire.js and editStream.js) reaches the engine and the open plan only through
// this object: it reads and solves freely, a change is a change set that `propose` hands to the planner, and `commit` is the one place
// that writes the plan. The skills sandbox has the same contract in a worker (workspace/logic/skillWorkerCore.js SCHEDULE_API).
import { toolGate } from './tiers.js';

export const CHAT_SCHEDULE_API = {
  read: { args: '()', returns: 'the open project (read only: activities, resources, calendars)' },
  cpm: { args: '(project = open project)', returns: 'the CPM of the engine: { ok, makespan, makespanWd, ES, EF, LS, LF, TF, critical } or { ok: false, error }' },
  level: { args: '(order = current order, project = open project)', returns: 'the resource-levelled plan of the Level button' },
  levelAsync: { args: '(order = current order, project = open project)', returns: 'a promise of the same plan, made off the page from 2,000 activities' },
  order: { args: '(project, rule = "LST")', returns: '[id] priority order' },
  crashWhatIf: { args: '(activityId: string, cutDays: number)', returns: 'the finish with that activity shortened, on the current order' },
  costs: { args: '(project, result)', returns: '{ total, ... }' },
  propose: { args: '(proposal: { summary: string, edits | rows: [object] })', returns: 'the proposal with its impact, status pending (nothing is applied)' },
  commit: { args: '(changeSet: { label: string, edits: [object] }, plan: { project?, baseline?, leveled?, levelEvents?, order?, orderRule? }, by = "planner")', returns: 'undefined; the planner only (tier T2)' },
};

export function validateChangeSet(cs) {
  if (!cs || typeof cs !== 'object') return 'a change set is an object';
  if (typeof cs.label !== 'string' || !cs.label.trim()) return 'a change set needs a label';
  if (!Array.isArray(cs.edits)) return 'a change set needs an edits array';
  return null;
}

const PLAN_KEYS = ['project', 'baseline', 'leveled', 'levelEvents', 'order', 'orderRule'];
const isProject = (p) => !!p && Array.isArray(p.activities);
const need = (c, m) => { if (!c) throw new TypeError(m); };

/** host: the App (or, for read and cpm only, { E, project }). */
export function scheduleApi(host) {
  return Object.freeze({
    read: () => host.project,
    cpm: (project = host.project) => { need(isProject(project), 'cpm(project): a project'); return host.E.solveCPM(project); },
    level: (order = host.order, project = host.project) => { need(Array.isArray(order) && isProject(project), 'level(order, project): an order and a project'); return host.levelPlan(order, project); },
    levelAsync: (order = host.order, project = host.project) => { need(Array.isArray(order) && isProject(project), 'levelAsync(order, project): an order and a project'); return project.activities.length < 2000 ? Promise.resolve(host.levelPlan(order, project)) : host.levelPlanAsync(order, project); },
    order: (project = host.project, rule = 'LST') => { need(isProject(project), 'order(project, rule): a project'); return host.E.makeOrder(project, rule); },
    crashWhatIf: (id, cut) => { need(id != null && Number.isFinite(cut), 'crashWhatIf(activityId, cutDays)'); return host.E.crashWhatIf(host.project, id, cut, { mode: 'airl', order: host.order }); },
    costs: (project, res) => { need(isProject(project) && res, 'costs(project, result)'); return host.E.computeCosts(project, res); },
    propose: (p) => { const e = validateChangeSet({ label: p && p.summary, edits: p && (p.edits || p.rows || []) }); if (e) throw new TypeError('propose: ' + e); return host.attachProposalImpact(p); },
    commit: (cs, plan, by = 'planner') => {
      const e = validateChangeSet(cs); if (e) throw new TypeError('commit: ' + e);
      need(plan && Object.keys(plan).every(k => PLAN_KEYS.includes(k)), 'commit(changeSet, plan): plan holds only ' + PLAN_KEYS.join(', '));
      need(!('project' in plan) || isProject(plan.project), 'commit: plan.project is a project');
      if (!toolGate('commit', by).ok) throw new TypeError('commit: only the planner commits');
      Object.assign(host, plan);
    },
  });
}
