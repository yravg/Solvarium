// Pure model for the Planner Workflow Bar (S06 Option A, CSP18/CSP20).
// Stages stay inside the current header menubar so the strip does not jump groups.
import { groupOf } from './headerNav.js';

export const WORKFLOW_STAGES = [
  { id: '01', key: 'setup', fLabel: 'F16/F03', windows: ['F16', 'F03'], tabs: ['projects', 'home'] },
  { id: '02', key: 'build', fLabel: 'Gantt/F01', windows: ['F01', 'F15'], tabs: ['gantt'] },
  { id: '03', key: 'resources', fLabel: 'F17/F44', windows: ['F17', 'F44', 'F18'], tabs: ['sim'] },
  { id: '04', key: 'baseline', fLabel: 'F209', windows: ['F209', 'F05'], tabs: [] },
  { id: '05', key: 'progress', fLabel: 'F218/F34', windows: ['F218', 'F34', 'F07', 'F210'], tabs: [] },
  { id: '06', key: 'lookahead', fLabel: 'F218/F219', windows: ['F219', 'F11', 'F12'], tabs: ['drag', 'valid'] },
  { id: '07', key: 'reports', fLabel: 'F116', windows: ['F116', 'F85'], tabs: ['report', 'reports', 'dash'] },
];

/** Which of the 7 stages belong on each header group. Empty = hide the bar. */
export const GROUP_STAGE_IDS = {
  home: ['01'],
  plan: ['01'],
  schedule: ['02', '03', '04', '05'],
  analyse: ['06'],
  report: ['07'],
  assist: [],
  addins: [],
  community: [],
  teams: [],
  learn: [],
};

export function stageIdsForGroup(gid) {
  return GROUP_STAGE_IDS[gid] || [];
}

export function workflowGroupOf(tab, group) {
  if (group) return group;
  const g = groupOf(tab);
  if (g) return g;
  if (tab === 'report') return 'report';
  return 'schedule';
}

function shortDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s.slice(0, 12);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mo = months[Math.max(0, Math.min(11, Number(m[2]) - 1))];
  return `${m[3]}-${mo}`;
}

function getActivities(project, v) {
  if (v && v.schedule && Array.isArray(v.schedule.activities)) return v.schedule.activities;
  if (project && Array.isArray(project.activities)) return project.activities;
  return [];
}

function getResources(project) {
  if (!project) return [];
  if (Array.isArray(project.resources)) return project.resources;
  if (project.resources && typeof project.resources === 'object') return Object.keys(project.resources);
  return [];
}

function countCritical(acts, v) {
  if (v && v.schedule && Array.isArray(v.schedule.critical)) return v.schedule.critical.length;
  let n = 0;
  for (const a of acts) {
    const tf = a && (a.totalFloat ?? a.tf ?? a.float);
    if (a && (a.critical === true || (typeof tf === 'number' && tf <= 0))) n++;
  }
  return n;
}

function countOverallocated(project, v) {
  if (v && v.schedule && Array.isArray(v.schedule.overallocated)) return v.schedule.overallocated.length;
  if (v && typeof v.overloadedCount === 'number') return v.overloadedCount;
  if (project && Array.isArray(project.overallocated)) return project.overallocated.length;
  return 0;
}

function baselineInfo(project) {
  if (!project) return { count: 0, name: '', date: '' };
  const list = Array.isArray(project.baselines) ? project.baselines : [];
  if (list.length > 0) {
    const bl = list[0];
    return {
      count: list.length,
      name: (bl && (bl.code || bl.name)) || 'BL-01',
      date: shortDate(bl && (bl.savedAt || bl.date || bl.createdAt)),
    };
  }
  if (project.baseline && (project.baseline.activities || project.baseline.savedAt)) {
    return {
      count: 1,
      name: project.baseline.name || 'BL-01',
      date: shortDate(project.baseline.savedAt || project.baseline.date),
    };
  }
  return { count: 0, name: '', date: '' };
}

function lookaheadCount(acts, dataDate) {
  if (!acts.length) return 0;
  const baseMs = dataDate ? Date.parse(dataDate) : Date.now();
  if (!Number.isFinite(baseMs)) return Math.min(acts.length, 15);
  const endMs = baseMs + 21 * 86400000;
  let n = 0;
  for (const a of acts) {
    const st = a && (a.earlyStartDate || a.startDate || a.start);
    const ms = st ? Date.parse(st) : NaN;
    if (Number.isFinite(ms) && ms >= baseMs - 86400000 && ms <= endMs) n++;
  }
  return n;
}

export function activeStageFor({ tab, focusWinId, lastStage, group } = {}) {
  const gid = workflowGroupOf(tab, group);
  const allowed = stageIdsForGroup(gid);
  const inGroup = (id) => !allowed.length || allowed.includes(id);
  if (focusWinId) {
    const byWin = WORKFLOW_STAGES.find(s => s.windows.includes(focusWinId) && inGroup(s.id));
    if (byWin) return byWin.id;
  }
  if (tab) {
    const byTab = WORKFLOW_STAGES.find(s => s.tabs.includes(tab) && inGroup(s.id));
    if (byTab) return byTab.id;
  }
  if (lastStage && inGroup(lastStage) && WORKFLOW_STAGES.some(s => s.id === lastStage)) return lastStage;
  return allowed[0] || '02';
}

export function buildWorkflowStages({ project, v, tab, focusWinId, lastStage, recentExportsCount = 0, t, group } = {}) {
  const tr = typeof t === 'function' ? t : (k) => k;
  const gid = workflowGroupOf(tab, group);
  const allowed = stageIdsForGroup(gid);
  const acts = getActivities(project, v);
  const res = getResources(project);
  const crit = countCritical(acts, v);
  const over = countOverallocated(project, v);
  const bl = baselineInfo(project);
  const pName = (project && (project.name || project.title || project.code)) || tr('ws.wf.no_project');
  const shortName = String(pName).length > 14 ? String(pName).slice(0, 13) + '…' : String(pName);
  const calDays = (project && project.workweek && Array.isArray(project.workweek)) ? project.workweek.filter(Boolean).length : 5;
  const rawDD = (project && (project.dataDate || project.statusDate || project.startDate)) || (v && v.startDate) || '';
  const ddText = shortDate(rawDD) || tr('ws.wf.not_set');
  const la3w = lookaheadCount(acts, rawDD);
  const activeId = activeStageFor({ tab, focusWinId, lastStage, group: gid });

  const doneMap = {
    '01': !!project,
    '02': acts.length > 0,
    '03': res.length > 0,
    '04': bl.count > 0,
    '05': !!(project && (project.dataDate || project.statusDate)),
    '06': false,
    '07': recentExportsCount > 0,
  };

  const subs = {
    '01': project ? tr('ws.wf.sub_setup', { name: shortName, days: calDays }) : tr('ws.wf.no_project'),
    '02': tr('ws.wf.sub_build', { acts: acts.length, crit }),
    '03': tr('ws.wf.sub_resources', { count: res.length, over }),
    '04': bl.count > 0
      ? (bl.date ? tr('ws.wf.sub_baseline_set', { name: bl.name, date: bl.date }) : bl.name)
      : tr('ws.wf.sub_baseline_none'),
    '05': tr('ws.wf.sub_progress', { date: ddText }),
    '06': tr('ws.wf.sub_lookahead', { count: la3w }),
    '07': tr('ws.wf.sub_reports', { count: recentExportsCount }),
  };

  return WORKFLOW_STAGES.filter(st => allowed.includes(st.id)).map(st => ({
    ...st,
    group: gid,
    label: tr('ws.wf.stage_' + st.key),
    sub: subs[st.id],
    active: st.id === activeId,
    done: st.id !== activeId && !!doneMap[st.id],
  }));
}

export function openWorkflowStage(stageId, app, stageMemory) {
  if (!app) return;
  const mem = (stageMemory && stageMemory[stageId]) || {};
  switch (stageId) {
    case '01':
      if (app.wsOpen) app.wsOpen('F16');
      else if (app.setState) app.setState({ tab: 'projects' });
      break;
    case '02':
      if (app.setState) app.setState({ tab: 'gantt' });
      break;
    case '03':
      if (app.wsOpen) app.wsOpen('F17');
      break;
    case '04':
      if (app.wsOpen) app.wsOpen('F209');
      break;
    case '05':
      if (app.wsOpen) app.wsOpen('F218');
      break;
    case '06':
      if (app.wsOpen) app.wsOpen('F219');
      break;
    case '07':
      if (app.setState) app.setState({ tab: 'report' });
      else if (app.wsOpen) app.wsOpen('F116');
      break;
    default:
      break;
  }
}
