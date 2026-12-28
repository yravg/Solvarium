import { flows } from './plannerDesk.js';

export const WF_TEXT = {
  title: 'Workflows',
  blueprintLabel: 'Workflow blueprint',
  runAll: 'Run workflow',
  stop: 'Stop',
  running: 'Running',
  stopped: 'Stopped',
  viewCanvas: 'Blueprint',
  viewList: 'Sequence',
  inspector: 'Inspector',
  resetLayout: 'Reset layout',
  fit: 'Fit',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  back: 'Back to work area',
  close: 'Close',
  canvasAria: 'Workflow blueprint canvas',
  canvasGuide: 'Drag background to pan. Drag step headers to arrange. Scroll to zoom. Click a step to inspect.',
  statusAttention: 'Needs attention',
  statusReady: 'Ready',
  statusDone: 'Done',
  statusRunning: 'Running',
  statusStopped: 'Stopped',
  openAction: 'Open',
  runChatAction: 'Run in chat',
  runStepAction: 'Run check',
  inspectAction: 'Inspect',
  runsZero: '0 runs',
  runOne: '1 run',
  runsMany: 'runs',
  dataDate: 'Data Date',
  finish: 'Forecast finish',
  attentionCount: 'need attention',
  doneCount: 'done',
  readyCount: 'ready',
  scopeAuto: 'Read-only local analysis (schedule unchanged)',
  scopeInteractive: 'Interactive workspace tool',
  lastOutput: 'Latest run output',
  noOutputYet: 'Not run yet in this session. Use Run workflow or run this step directly.',
  sourcesLabel: 'Cited activities',
  stepOf: 'Step',
  readOnlyFooter: 'Blueprint layout is stored in this browser tab only. Automated checks never mutate activities.',
  noProject: 'Open a schedule to evaluate live workflow status.',
  baselineNone: 'No baseline set',
  overloadsNone: '0 crew overloads',
  checksClean: 'All checks clear',
  allClear: 'All steps clear',
  progressLabel: 'avg progress',
  criticalLabel: 'critical',
  activitiesLabel: 'activities',
  overloadsLabel: 'crew overloads',
  issuesLabel: 'checks need review',
  dcmaLabel: 'DCMA',
  vsBl: 'vs baseline',
  runsSummaryPrefix: 'Last workflow run',
};

const BASE_FLOW_MAP = Object.fromEntries(flows.map(([id, title, hint]) => [id, { id, title, hint }]));

export const STEP_DEFS = {
  coord: {
    ...BASE_FLOW_MAP.coord,
    orchestrator: 'Coordination workers · Time × location',
    mode: 'interactive',
  },
  checks: {
    ...BASE_FLOW_MAP.checks,
    orchestrator: 'Local DCMA 14-point & logic engine',
    mode: 'auto',
  },
  progress: {
    ...BASE_FLOW_MAP.progress,
    orchestrator: 'Progress & Field Look-Ahead (F218)',
    mode: 'interactive',
  },
  res: {
    ...BASE_FLOW_MAP.res,
    orchestrator: 'Resource demand & overload scan',
    mode: 'auto',
  },
  canvas: {
    ...BASE_FLOW_MAP.canvas,
    orchestrator: 'Scenario canvas · Infinite board',
    mode: 'interactive',
  },
  compare: {
    ...BASE_FLOW_MAP.compare,
    orchestrator: 'Monte Carlo P50/P80 · Delay vs recovery',
    mode: 'interactive',
  },
  'pb-bl': {
    ...BASE_FLOW_MAP['pb-bl'],
    orchestrator: 'Skedy local playbook · Read-only',
    mode: 'auto',
    chatPlaybook: true,
  },
  'pb-brief': {
    ...BASE_FLOW_MAP['pb-brief'],
    orchestrator: 'Skedy local playbook · Read-only',
    mode: 'auto',
    chatPlaybook: true,
  },
  reports: {
    ...BASE_FLOW_MAP.reports,
    orchestrator: 'Print Studio & schedule reports',
    mode: 'interactive',
  },
  whatif: {
    id: 'whatif',
    title: 'Recovery & TIA lab',
    hint: 'Test 4-lever recovery options and Time Impact Analysis (F219).',
    orchestrator: 'Recovery Lab & Simple TIA (F219)',
    mode: 'interactive',
  },
  'cadence-daily': {
    id: 'cadence-daily',
    title: 'Daily 48h / 14d lookahead',
    hint: 'Scan immediate work fronts, active crews and field triage notes.',
    orchestrator: 'Skedy daily cadence · Read-only',
    mode: 'auto',
    cadence: true,
  },
  'cadence-monthly': {
    id: 'cadence-monthly',
    title: 'Monthly controls & risk',
    hint: 'Compute EVA (SPI/CPI), forensics windows and Monte Carlo P50/P80.',
    orchestrator: 'Skedy monthly cadence · Read-only',
    mode: 'auto',
    cadence: true,
  },
};

export const WORKFLOW_BLUEPRINTS = [
  {
    id: 'weekly',
    label: 'Weekly Update',
    summary: 'Full 9-step planner cycle from contractor intake to weekly brief and reports.',
    nodes: [
      { id: 'coord', col: 0, row: 0 },
      { id: 'checks', col: 1, row: 0 },
      { id: 'progress', col: 2, row: 0 },
      { id: 'res', col: 0, row: 1 },
      { id: 'canvas', col: 1, row: 1 },
      { id: 'compare', col: 2, row: 1 },
      { id: 'pb-bl', col: 0, row: 2 },
      { id: 'pb-brief', col: 1, row: 2 },
      { id: 'reports', col: 2, row: 2 },
    ],
    edges: [
      ['coord', 'checks'],
      ['checks', 'progress'],
      ['progress', 'res'],
      ['res', 'canvas'],
      ['res', 'compare'],
      ['canvas', 'compare'],
      ['progress', 'pb-bl'],
      ['compare', 'pb-brief'],
      ['pb-bl', 'pb-brief'],
      ['pb-brief', 'reports'],
    ],
  },
  {
    id: 'daily',
    label: 'Daily Field',
    summary: 'Daily 48h/14d lookahead, contractor clash check, logic scan and field progress.',
    nodes: [
      { id: 'cadence-daily', col: 0, row: 0 },
      { id: 'coord', col: 1, row: 0 },
      { id: 'checks', col: 0, row: 1 },
      { id: 'progress', col: 1, row: 1 },
    ],
    edges: [
      ['cadence-daily', 'coord'],
      ['cadence-daily', 'checks'],
      ['coord', 'progress'],
      ['checks', 'progress'],
    ],
  },
  {
    id: 'coordination',
    label: 'Contractor Coordination',
    summary: 'Consolidate contractor submissions, check logic, test alternatives and issue pack.',
    nodes: [
      { id: 'coord', col: 0, row: 0 },
      { id: 'checks', col: 1, row: 0 },
      { id: 'canvas', col: 0, row: 1 },
      { id: 'compare', col: 1, row: 1 },
      { id: 'reports', col: 2, row: 1 },
    ],
    edges: [
      ['coord', 'checks'],
      ['checks', 'canvas'],
      ['checks', 'compare'],
      ['canvas', 'compare'],
      ['compare', 'reports'],
    ],
  },
  {
    id: 'recovery',
    label: 'Recovery & TIA',
    summary: 'Diagnose logic and crew peaks, build recovery scenarios and explain variance.',
    nodes: [
      { id: 'checks', col: 0, row: 0 },
      { id: 'res', col: 1, row: 0 },
      { id: 'whatif', col: 2, row: 0 },
      { id: 'canvas', col: 0, row: 1 },
      { id: 'compare', col: 1, row: 1 },
      { id: 'pb-bl', col: 2, row: 1 },
    ],
    edges: [
      ['checks', 'res'],
      ['res', 'whatif'],
      ['whatif', 'canvas'],
      ['whatif', 'compare'],
      ['canvas', 'compare'],
      ['compare', 'pb-bl'],
    ],
  },
  {
    id: 'monthly',
    label: 'Monthly Controls',
    summary: 'Logic audit, period update, baseline variance, EVA/Monte Carlo and report pack.',
    nodes: [
      { id: 'checks', col: 0, row: 0 },
      { id: 'progress', col: 1, row: 0 },
      { id: 'res', col: 2, row: 0 },
      { id: 'pb-bl', col: 0, row: 1 },
      { id: 'cadence-monthly', col: 1, row: 1 },
      { id: 'reports', col: 2, row: 1 },
    ],
    edges: [
      ['checks', 'progress'],
      ['progress', 'res'],
      ['progress', 'pb-bl'],
      ['res', 'cadence-monthly'],
      ['pb-bl', 'cadence-monthly'],
      ['cadence-monthly', 'reports'],
    ],
  },
];

export const NODE_W = 304;
export const NODE_H = 188;
export const COL_GAP = 64;
export const ROW_GAP = 54;

export function blueprintById(id) {
  return WORKFLOW_BLUEPRINTS.find(b => b.id === id) || WORKFLOW_BLUEPRINTS[0];
}

export function defaultNodePos(col, row) {
  return { x: 24 + col * (NODE_W + COL_GAP), y: 24 + row * (NODE_H + ROW_GAP) };
}

export function formatRunCount(n) {
  if (!n) return WF_TEXT.runsZero;
  return n === 1 ? WF_TEXT.runOne : `${n} ${WF_TEXT.runsMany}`;
}

export function isStepHidden(id, { hideAi, hideRep, hideRes }) {
  if (hideRep && id === 'reports') return true;
  if (hideRes && id === 'res') return true;
  if (hideAi && (id.startsWith('pb-') || id.startsWith('cadence-'))) return true;
  return false;
}

export function evaluateStepSignal(id, { project, kpis, health }) {
  const acts = (project && project.activities) || [];
  const total = kpis?.total ?? acts.length;
  const crit = kpis?.critical ?? 0;
  const over = kpis?.overloads ?? 0;
  const issues = (health || []).filter(h => h && (h.status === 'fail' || h.status === 'warn'));
  const fails = issues.filter(h => h.status === 'fail');
  const ddISO = kpis?.ddISO || '—';
  const finISO = kpis?.finishISO || '—';
  const avgPct = Number.isFinite(kpis?.avgPct) ? Math.round(kpis.avgPct) : 0;
  const varDays = kpis?.varianceDays;

  if (!total) return { status: 'ready', metric: WF_TEXT.noProject };

  if (id === 'checks') {
    const score = `${WF_TEXT.dcmaLabel} ${kpis?.dcmaPass ?? 0}/${kpis?.dcmaTotal ?? 14}`;
    if (issues.length > 0) {
      return { status: 'attention', metric: `${issues.length} ${WF_TEXT.issuesLabel} · ${score}` };
    }
    return { status: 'done', metric: `${WF_TEXT.checksClean} · ${score}` };
  }
  if (id === 'res') {
    if (over > 0) return { status: 'attention', metric: `${over} ${WF_TEXT.overloadsLabel}` };
    return { status: 'done', metric: WF_TEXT.overloadsNone };
  }
  if (id === 'progress') {
    return { status: avgPct > 0 ? 'ready' : 'attention', metric: `${WF_TEXT.dataDate} ${ddISO} · ${avgPct}% ${WF_TEXT.progressLabel}` };
  }
  if (id === 'pb-bl') {
    if (varDays == null) return { status: 'ready', metric: WF_TEXT.baselineNone };
    const sign = varDays > 0 ? '+' : '';
    return { status: varDays > 0 ? 'attention' : 'done', metric: `${sign}${varDays}d ${WF_TEXT.vsBl} · ${finISO}` };
  }
  if (id === 'pb-brief') {
    return { status: fails.length > 0 || over > 0 ? 'attention' : 'ready', metric: `${finISO} · ${crit} ${WF_TEXT.criticalLabel}` };
  }
  if (id === 'coord') {
    return { status: 'ready', metric: `${total} ${WF_TEXT.activitiesLabel} · ${crit} ${WF_TEXT.criticalLabel}` };
  }
  if (id === 'canvas' || id === 'compare' || id === 'whatif') {
    const varTxt = varDays == null ? `${crit} ${WF_TEXT.criticalLabel}` : `${varDays > 0 ? '+' : ''}${varDays}d ${WF_TEXT.vsBl}`;
    return { status: varDays > 0 || over > 0 ? 'attention' : 'ready', metric: `${finISO} · ${varTxt}` };
  }
  if (id === 'cadence-daily') {
    return { status: 'ready', metric: `${WF_TEXT.dataDate} ${ddISO} · ${crit} ${WF_TEXT.criticalLabel}` };
  }
  if (id === 'cadence-monthly') {
    const spi = Number.isFinite(kpis?.spi) ? `SPI ${kpis.spi.toFixed(2)}` : finISO;
    return { status: 'ready', metric: `${spi} · ${total} ${WF_TEXT.activitiesLabel}` };
  }
  return { status: 'ready', metric: `${finISO} · ${total} ${WF_TEXT.activitiesLabel}` };
}

export function evaluateWorkflow({ blueprintId, project, kpis, health, runs = {}, activeRunId = '', stopped = false, hideAi = false, hideRep = false, hideRes = false }) {
  const bp = blueprintById(blueprintId);
  const visibleNodes = bp.nodes.filter(n => STEP_DEFS[n.id] && !isStepHidden(n.id, { hideAi, hideRep, hideRes }));
  const visibleSet = new Set(visibleNodes.map(n => n.id));
  const steps = visibleNodes.map((n, index) => {
    const def = STEP_DEFS[n.id];
    const sig = evaluateStepSignal(n.id, { project, kpis, health });
    const run = runs[n.id] || null;
    let status = sig.status;
    if (activeRunId === n.id) status = 'running';
    else if (stopped && run?.stopped) status = 'stopped';
    else if (run && run.ok && status !== 'attention') status = 'done';
    const statusLabel = {
      attention: WF_TEXT.statusAttention,
      ready: WF_TEXT.statusReady,
      done: WF_TEXT.statusDone,
      running: WF_TEXT.statusRunning,
      stopped: WF_TEXT.statusStopped,
    }[status] || WF_TEXT.statusReady;
    return {
      ...def,
      index: index + 1,
      col: n.col,
      row: n.row,
      defaultPos: defaultNodePos(n.col, n.row),
      status,
      statusLabel,
      metric: sig.metric,
      run,
      runCount: run?.count || 0,
    };
  });
  const edges = bp.edges.filter(([a, b]) => visibleSet.has(a) && visibleSet.has(b));
  const counts = {
    attention: steps.filter(s => s.status === 'attention').length,
    done: steps.filter(s => s.status === 'done').length,
    ready: steps.filter(s => s.status === 'ready').length,
  };
  return { blueprint: bp, steps, edges, counts };
}

export function buildLocalStepCheck(stepId, { project, kpis, health }) {
  const issues = (health || []).filter(h => h && (h.status === 'fail' || h.status === 'warn'));
  if (stepId === 'checks') {
    const top = issues.slice(0, 4).map(h => `${h.title}: ${h.text || h.message || h.status}`).join(' · ');
    return {
      ok: true,
      title: STEP_DEFS.checks.title,
      summary: issues.length
        ? `${issues.length} schedule check(s) flagged (DCMA ${kpis?.dcmaPass ?? 0}/${kpis?.dcmaTotal ?? 14}). ${top}`
        : `All ${kpis?.dcmaTotal ?? 14} schedule logic checks passed cleanly.`,
      sources: issues.slice(0, 5).flatMap(h => (Array.isArray(h.ids) ? h.ids.slice(0, 2) : [])),
    };
  }
  if (stepId === 'res') {
    const over = kpis?.overloads ?? 0;
    const resCount = (project?.resources || []).length;
    return {
      ok: true,
      title: STEP_DEFS.res.title,
      summary: over > 0
        ? `${over} crew overload period(s) detected across ${resCount} resource(s). Review Resources or run leveling before committing recovery.`
        : `No crew overloads detected across ${resCount} resource(s).`,
      sources: [],
    };
  }
  return null;
}

export function edgePath(fromPos, toPos) {
  const sx = fromPos.x + NODE_W;
  const sy = fromPos.y + NODE_H / 2;
  const tx = toPos.x;
  const ty = toPos.y + NODE_H / 2;
  if (tx >= sx - 8) {
    const mx = (sx + tx) / 2;
    return `M${sx} ${sy} L${mx} ${sy} L${mx} ${ty} L${tx} ${ty}`;
  }
  const bx = fromPos.x + NODE_W / 2;
  const by = fromPos.y + NODE_H;
  const cx = toPos.x + NODE_W / 2;
  const cy = toPos.y;
  const my = (by + cy) / 2;
  return `M${bx} ${by} L${bx} ${my} L${cx} ${my} L${cx} ${cy}`;
}
