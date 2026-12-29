import { bestEffort } from '../../util/safe.ts';
import { groupOf } from './headerNav.js';

export const WF_COLLAPSED_KEY = 'solv.wfBarCollapsed.v1';

export const WORKFLOW_STAGES = [
  { id: '01', key: 'setup', fLabel: 'F16/F03', windows: ['F16', 'F03'], tabs: ['projects', 'home'] },
  { id: '02', key: 'build', fLabel: 'Gantt/F07', windows: ['F07', 'F01', 'F09', 'F15'], tabs: ['gantt'] },
  { id: '03', key: 'resources', fLabel: 'F17/F44', windows: ['F17', 'F44', 'F18'], tabs: ['sim'] },
  { id: '04', key: 'baseline', fLabel: 'F209', windows: ['F209', 'F05'], tabs: [] },
  { id: '05', key: 'progress', fLabel: 'F218/F34', windows: ['F218', 'F34', 'F210'], tabs: [] },
  { id: '06', key: 'lookahead', fLabel: 'F218/F219', windows: ['F219', 'F11'], tabs: ['drag', 'timecost'] },
  { id: '07', key: 'reports', fLabel: 'F116/F47', windows: ['F116', 'F47', 'F85', 'F46', 'F12'], tabs: ['reports', 'report', 'dash', 'valid', 'assurance'] },
];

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

export function stageIdsForGroup(gid?: any) {
  return (GROUP_STAGE_IDS as Record<string, any>)[gid] || [];
}

export function workflowGroupOf(tab?: any, group?: any) {
  if (group) return group;
  const g = groupOf(tab);
  if (g) return g;
  if (tab === 'report' || tab === 'reports') return 'report';
  return 'schedule';
}

export function getWorkflowCollapsed(store?: any) {
  const s = store || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
  try {
    return !!(s && s.getItem && s.getItem(WF_COLLAPSED_KEY) === '1');
  } catch (e: any) {
    bestEffort('workflowBar readCollapsed')(e);
    return false;
  }
}

export function setWorkflowCollapsed(collapsed?: any, store?: any) {
  const next = !!collapsed;
  const s = store || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
  try {
    if (s && s.setItem) s.setItem(WF_COLLAPSED_KEY, next ? '1' : '0');
  } catch (e: any) {
    bestEffort('workflowBar writeCollapsed')(e);
  }
  return next;
}

function shortDate(raw?: any) {
  if (!raw) return '';
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    const dmy = s.match(/^(\d{1,2}-[A-Za-z]{3})(?:-\d{2,4})?$/);
    return dmy ? dmy[1] : s.slice(0, 12);
  }
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mo = months[Math.max(0, Math.min(11, Number(m[2]) - 1))];
  return `${m[3]}-${mo}`;
}

function shortDateYear(raw?: any) {
  if (!raw) return '';
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s.slice(0, 12);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${m[3]}-${months[Math.max(0, Math.min(11, Number(m[2]) - 1))]}-${m[1].slice(2)}`;
}

function getActivities(project?: any, v?: any) {
  if (v && v.schedule && Array.isArray(v.schedule.activities)) return v.schedule.activities;
  if (project && Array.isArray(project.activities)) return project.activities;
  return [];
}

function getResources(project?: any) {
  if (!project) return [];
  if (Array.isArray(project.resources)) return project.resources;
  if (project.resources && typeof project.resources === 'object') return Object.keys(project.resources);
  return [];
}

export function countScheduleCritical(acts?: any, v?: any, app?: any) {
  if (v && v.schedule && Array.isArray(v.schedule.critical)) return v.schedule.critical.length;
  const bl = app && app.baseline ? app.baseline : null;
  if (bl && bl.critical && typeof bl.critical.size === 'number') {
    if (!acts.length) return bl.critical.size;
    let c = 0;
    for (const a of acts) if (a && bl.critical.has(a.id)) c++;
    return c;
  }
  if (bl && bl.TF && typeof bl.TF === 'object') {
    let c = 0;
    for (const a of acts) {
      if (a && !a.done && a.status !== 'Complete' && typeof bl.TF[a.id] === 'number' && bl.TF[a.id] <= 0) c++;
    }
    return c;
  }
  let n = 0;
  for (const a of acts) {
    const tf = a && (a.totalFloat ?? a.tf ?? a.float);
    if (a && (a.critical === true || (typeof tf === 'number' && tf <= 0))) n++;
  }
  return n;
}

export function computeStatusMetrics(app?: any, v?: any, t?: any) {
  const tr = typeof t === 'function' ? t : (k?: any) => k;
  const proj = app && app.project ? app.project : null;
  const acts = getActivities(proj, v);
  const total = acts.length;
  const critical = countScheduleCritical(acts, v, app);
  const f218DD = proj && proj.ext && proj.ext.F218 && proj.ext.F218.dataDate ? String(proj.ext.F218.dataDate) : '';
  const strDD = f218DD
    || (proj && typeof proj.dataDate === 'string' ? proj.dataDate : '')
    || (proj && typeof proj.statusDate === 'string' ? proj.statusDate : '')
    || (proj && typeof proj.startDate === 'string' ? proj.startDate : '');
  const numDD = (!strDD && proj && typeof proj.dataDate === 'number' && app && typeof app.fmtDate === 'function')
    ? app.fmtDate(proj.dataDate)
    : '';
  const rawDD = strDD || numDD || (v && v.startDate) || '';
  const dataDate = shortDateYear(rawDD) || tr('ws.wf.not_set');
  let finish = '';
  if (v && Array.isArray(v.kpis)) {
    const fk = v.kpis.find((k?: any) => k && k.key === 'finish');
    if (fk && fk.value) finish = String(fk.value).trim();
  }
  if (!finish && v && v.gtFootRight) {
    finish = String(v.gtFootRight).split(' · ')[0].replace(/^finish\s+/i, '').trim();
  }
  if (!finish && v && v.schedule && v.schedule.finishDate) {
    finish = shortDateYear(v.schedule.finishDate);
  }
  if (!finish && proj && proj.finishDate) {
    finish = shortDateYear(proj.finishDate);
  }
  if (!finish) finish = tr('ws.wf.not_set');
  return { dataDate, finish, critical, total };
}

function countOverallocated(project?: any, v?: any) {
  if (v && v.schedule && Array.isArray(v.schedule.overallocated)) return v.schedule.overallocated.length;
  if (v && typeof v.overloadedCount === 'number') return v.overloadedCount;
  if (v && Array.isArray(v.kpis)) {
    const k = v.kpis.find((x?: any) => x && x.key === 'over');
    if (k && k.value != null) {
      const parsed = Number.parseInt(String(k.value), 10);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  if (project && Array.isArray(project.overallocated)) return project.overallocated.length;
  return 0;
}

function baselineInfo(project?: any, app?: any) {
  if (!project) return { count: 0, name: '', date: '' };
  const f209 = project.ext && project.ext.F209 && Array.isArray(project.ext.F209.list) ? project.ext.F209.list : [];
  if (f209.length > 0) {
    const bl = f209[0];
    return {
      count: f209.length,
      name: (bl && (bl.code || bl.name)) || 'BL-01',
      date: shortDate(bl && (bl.savedAt || bl.date || bl.createdAt)),
    };
  }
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
  if (app && app.changeBaseline) {
    return { count: 1, name: 'BL-01', date: '' };
  }
  return { count: 0, name: '', date: '' };
}

function lookaheadCount(acts?: any, rawDD?: any, project?: any, app?: any, calDays?: any) {
  if (!acts.length) return 0;
  const hasIsoActDates = acts.some((a?: any) => a && typeof (a.earlyStartDate || a.startDate || a.start) === 'string');
  if (hasIsoActDates) {
    const baseMs = rawDD ? Date.parse(rawDD) : NaN;
    if (!Number.isFinite(baseMs)) return Math.min(acts.length, 15);
    const endMs = baseMs + 21 * 86400000;
    let n = 0;
    for (const a of acts) {
      const st = a && (a.earlyStartDate || a.startDate || a.start);
      const ms = typeof st === 'string' ? Date.parse(st) : NaN;
      if (Number.isFinite(ms) && ms >= baseMs - 86400000 && ms <= endMs) n++;
    }
    return n;
  }
  const sched = (app && app.leveled && app.leveled.ok ? app.leveled : (app && app.baseline)) || null;
  if (sched && sched.S) {
    const ddOff = (project && typeof project.dataDate === 'number' && Number.isFinite(project.dataDate)) ? project.dataDate : 0;
    const horizon = calDays === 7 ? 21 : 15;
    let n = 0;
    for (const a of acts) {
      if (!a || a.done || a.status === 'Complete' || Number(a.pctComplete ?? a.pct ?? 0) >= 100) continue;
      const s = sched.S[a.id];
      const f = sched.F && sched.F[a.id] != null ? sched.F[a.id] : (Number.isFinite(s) ? s + Number(a.dur || 0) : NaN);
      if (!Number.isFinite(s)) continue;
      if (s <= ddOff + horizon && f >= ddOff) n++;
    }
    return n;
  }
  return 0;
}

export function activeStageFor({ tab, focusWinId, activeViewId, lastStage, group }: any = {}) {
  const gid = workflowGroupOf(tab, group);
  const allowed = stageIdsForGroup(gid);
  const inGroup = (id?: any) => !allowed.length || allowed.includes(id);
  if (activeViewId && String(activeViewId).startsWith('tab:')) {
    const viewTab = String(activeViewId).slice(4) || tab;
    const byViewTab = WORKFLOW_STAGES.find((s?: any) => s.tabs.includes(viewTab) && inGroup(s.id));
    if (byViewTab) return byViewTab.id;
  }
  if (activeViewId && String(activeViewId).startsWith('win:')) {
    const winId = String(activeViewId).slice(4);
    const byViewWin = WORKFLOW_STAGES.find((s?: any) => s.windows.includes(winId) && inGroup(s.id));
    if (byViewWin) return byViewWin.id;
  }
  if (focusWinId) {
    const byWin = WORKFLOW_STAGES.find((s?: any) => s.windows.includes(focusWinId) && inGroup(s.id));
    if (byWin) return byWin.id;
  }
  if (tab) {
    const byTab = WORKFLOW_STAGES.find((s?: any) => s.tabs.includes(tab) && inGroup(s.id));
    if (byTab) return byTab.id;
  }
  if (lastStage && inGroup(lastStage) && WORKFLOW_STAGES.some((s?: any) => s.id === lastStage)) return lastStage;
  return allowed[0] || '02';
}

export function buildWorkflowStages({ project, v, app, tab, focusWinId, activeViewId, lastStage, recentExportsCount = 0, t, group, allStages = false }: any = {}) {
  const tr = typeof t === 'function' ? t : (k?: any) => k;
  const gid = workflowGroupOf(tab, group);
  const allowed = stageIdsForGroup(gid);
  const acts = getActivities(project, v);
  const res = getResources(project);
  const crit = countScheduleCritical(acts, v, app);
  const over = countOverallocated(project, v);
  const bl = baselineInfo(project, app);
  const pName = (project && (project.name || project.title || project.code)) || tr('ws.wf.no_project');
  const shortName = String(pName).length > 14 ? String(pName).slice(0, 13) + '…' : String(pName);
  const calDays = (project && project.workweek && Array.isArray(project.workweek)) ? project.workweek.filter(Boolean).length : 5;
  const f218DD = project && project.ext && project.ext.F218 && project.ext.F218.dataDate ? String(project.ext.F218.dataDate) : '';
  const strDD = f218DD
    || (project && typeof project.dataDate === 'string' ? project.dataDate : '')
    || (project && typeof project.statusDate === 'string' ? project.statusDate : '')
    || (project && typeof project.startDate === 'string' ? project.startDate : '');
  const numDD = (!strDD && project && typeof project.dataDate === 'number' && app && typeof app.fmtDate === 'function')
    ? app.fmtDate(project.dataDate)
    : '';
  const rawDD = strDD || numDD || (v && (v.startDate || v.startLabel)) || '';
  const ddText = shortDate(rawDD) || tr('ws.wf.not_set');
  const la3w = lookaheadCount(acts, strDD || (v && v.startDate) || '', project, app, calDays);
  const activeId = activeStageFor({ tab, focusWinId, activeViewId, lastStage, group: gid });
  const hasProgress = !!(
    f218DD
    || (project && typeof project.dataDate === 'string' && project.dataDate.trim().length > 0)
    || (project && typeof project.dataDate === 'number' && project.dataDate > 0)
    || (project && project.statusDate)
    || (project && project.ext && project.ext.F218 && Array.isArray(project.ext.F218.history) && project.ext.F218.history.length > 0)
    || acts.some((a?: any) => a && (a.done || a.status === 'Complete' || Number(a.pctComplete ?? a.pct ?? 0) > 0))
  );

  const doneMap = {
    '01': !!project,
    '02': acts.length > 0,
    '03': res.length > 0,
    '04': bl.count > 0,
    '05': hasProgress,
    '06': la3w > 0 && hasProgress,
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

  const list = allStages ? WORKFLOW_STAGES : WORKFLOW_STAGES.filter((st?: any) => allowed.includes(st.id));
  return list.map((st?: any) => ({
    ...st,
    group: gid,
    label: tr('ws.wf.stage_' + st.key),
    sub: (subs as Record<string, any>)[st.id],
    active: st.id === activeId,
    done: st.id !== activeId && !!(doneMap as Record<string, any>)[st.id],
  }));
}

function ensureScheduleHostTab(app?: any) {
  const cur = app && app.state && app.state.tab;
  if (cur && ['home', 'projects', 'reports', 'report', 'settings', 'models'].includes(cur) && typeof app.setState === 'function') {
    app.setState({ tab: 'gantt', tour: -1, menu: null });
  }
}

export function openWorkflowStage(stageId?: any, app?: any, stageMemory?: any, tabStore?: any) {
  if (!app) return;
  const mem = (stageMemory && stageMemory[stageId]) || {};
  const openWin = (fid?: any, code?: any, label?: any, tone = 'slate') => {
    ensureScheduleHostTab(app);
    if (tabStore && typeof tabStore.openView === 'function') {
      tabStore.openView({ id: 'win:' + fid, kind: 'win', target: fid, code, label, tone });
    }
    if (typeof app.wsOpen === 'function') app.wsOpen(fid);
  };
  switch (stageId) {
    case '01':
      if (typeof app.wsOpen === 'function') openWin('F16', 'F16', 'Import Wizard');
      else if (typeof app.setState === 'function') app.setState({ tab: 'projects' });
      break;
    case '02': {
      const targetTab = mem.tab === 'data' ? 'data' : 'gantt';
      if (tabStore && typeof tabStore.openView === 'function') {
        tabStore.openView(
          targetTab === 'data'
            ? { id: 'tab:data', kind: 'tab', target: 'data', code: 'ACT', label: 'Activities Table', tone: 'teal' }
            : { id: 'tab:gantt', kind: 'tab', target: 'gantt', code: 'GNT', label: 'Activities & Gantt', tone: 'teal' },
        );
      }
      if (typeof app.setState === 'function') app.setState({ tab: targetTab });
      break;
    }
    case '03':
      openWin('F17', 'F17', 'Resource Master');
      break;
    case '04':
      openWin('F209', 'F209', 'Baselines Manager');
      break;
    case '05':
      openWin('F218', 'F218', 'Progress Update');
      break;
    case '06':
      openWin('F219', 'F219', 'Look-Ahead & Delays');
      break;
    case '07':
      if (tabStore && typeof tabStore.openView === 'function') {
        tabStore.openView({ id: 'tab:reports', kind: 'tab', target: 'reports', code: 'RPT', label: 'Reports & Print', tone: 'blue' });
      }
      if (typeof app.setState === 'function') app.setState({ tab: 'reports' });
      else if (typeof app.wsOpen === 'function') app.wsOpen('F116');
      break;
    default:
      break;
  }
}
