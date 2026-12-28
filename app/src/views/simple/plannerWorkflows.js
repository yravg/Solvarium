export const WF_TEXT = {
  title: 'Blueprint',
  workflows: 'Workflows',
  blueprintLabel: 'Workflow blueprint',
  edit: 'Edit',
  doneEdit: 'Done editing',
  newRun: '+ New run',
  running: 'Running…',
  stop: 'Stop',
  minimap: 'Minimap',
  filterAll: 'All',
  filterGates: 'Human gates',
  filterRework: 'Rework loops',
  yamlToggle: '</>',
  yamlTitle: 'solvarium-workflow.yaml · Blueprint-as-Code',
  yamlReadOnly: 'Read-only',
  yamlEditing: 'Editing live',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit',
  back: 'Back to work area',
  close: 'Close',
  tabOverview: 'Overview',
  tabConfig: 'Config',
  tabRuns: 'Runs',
  stagesHeading: 'Stages',
  transitionsHeading: 'Transitions',
  reworkBadge: 'Rework',
  gateBadge: 'Gate',
  workerLabel: 'Worker',
  promptLabel: 'Prompt / Stage rules',
  humanGateLabel: 'Human gate',
  humanGateDesc: 'Pause run for planner approval before advancing',
  contractLabel: 'Contract (Inputs → Outputs)',
  inPrefix: 'In:',
  outPrefix: 'Out:',
  liveSignalLabel: 'Live schedule signal',
  openToolPrefix: 'Open in',
  askSkedyBtn: 'Ask Skedy on this stage',
  runInChat: 'Run in chat',
  runsZero: '0 runs',
  runOne: '1 run',
  runsMany: 'runs',
  statusCompleted: 'Completed',
  statusNeedsReview: 'Needs review',
  statusRunning: 'Running',
  reviewDecision: 'Review decision',
  reviewBannerSingle: '1 run requires planner review',
  reviewBannerMany: 'runs require planner review',
  pausedAt: 'paused at',
  timelineHeading: 'Run timeline',
  artifactsHeading: 'Artifacts',
  stepsUnit: 'steps',
  noRunsYet: 'No runs recorded yet. Click + New run to run this blueprint on the open schedule.',
  gateApproveReview: '(Recommended) Approve F80 recovery & draft Weekly Brief',
  gateApproveReviewHint: 'Exits weekly-cycle → routes to executive-brief',
  gateReworkRecovery: 'Request rework — re-test recovery options',
  gateReworkRecoveryHint: 'Follows rework loop: planner-review → scenario-recovery',
  gateReworkLogic: 'Send back to logic-audit to fix open ends',
  gateReworkLogicHint: 'Follows rework loop: planner-review → logic-audit',
  gateApprovePublish: '(Recommended) Approve & mark report pack issued',
  gateApprovePublishHint: 'Routes publish-gate → End and archives artifacts',
  gateApproveCoord: '(Recommended) Approve coordination option & save F80',
  gateApproveCoordHint: 'Master schedule remains unchanged',
  gateReworkCoord: 'Request rework — adjust overlap constraints',
  gateReworkCoordHint: 'Follows rework loop: coord-signoff → solve-sequence',
  canvasAria: 'Workflow blueprint canvas',
  orchestratedBy: 'Orchestrated by',
  terminalStage: 'Terminal stage',
  reworkCountLabel: 'rework',
  stageLabel: 'Stage',
  footerNote: 'Blueprint edits and run history stay in this browser tab. Automated checks never mutate master activities.',
  resetBlueprint: 'Reset blueprint',
  viewCanvas: 'Blueprint',
  viewList: 'Sequence',
  noProject: 'Open a schedule to run this blueprint.',
};

export const WORKERS = [
  '@solvarium/foreman',
  '@solvarium/coord-worker',
  '@solvarium/dcma-auditor',
  '@solvarium/progress-worker',
  '@solvarium/wasm-leveler',
  '@skedy/recovery-planner',
  '@skedy/brief-writer',
  '@skedy/monthly-controls',
  'Human (Lead Planner)',
  'Human (Project Manager)',
];

export const WORKFLOW_BLUEPRINTS = [
  {
    id: 'weekly',
    label: 'Weekly Update (core)',
    version: '1.0.0',
    groups: [
      { id: 'weekly-cycle', label: 'weekly-cycle', nestedLabel: '6 nested stages', worker: '@solvarium/foreman', x: 74, y: 184, w: 396, h: 484 },
    ],
    stages: [
      {
        id: 'start', label: 'Start', type: 'terminal', icon: '▶', worker: '@solvarium/foreman',
        x: 142, y: 24, w: 260, desc: 'Entry point for a weekly cut-off run on the open schedule.',
        prompt: 'Load open schedule revision, Data Date, and baseline reference without mutating master activities.',
        humanGate: false, inputs: 'Open schedule revision, Data Date', outputs: 'Run context & baseline snapshot',
        tool: 'Work area', openTarget: 'work',
      },
      {
        id: 'contractor-sync', label: 'contractor-sync', icon: '⇄', worker: '@solvarium/coord-worker',
        x: 142, y: 100, w: 260, desc: 'Check incoming contractor submissions and map shared work-front overlaps.',
        prompt: 'Compare submitted durations against master schedule. Flag exceptions and time-location clashes without mutating master.',
        humanGate: false, inputs: 'Master schedule + CSV/XER updates', outputs: 'Clash register & proposed links',
        tool: 'Coordinate', openTarget: 'coord', legacyId: 'coord',
      },
      {
        id: 'c-start', label: 'Start', parent: 'weekly-cycle', type: 'terminal', icon: '▶', worker: '@solvarium/foreman',
        x: 120, y: 230, w: 300, desc: 'Enter weekly schedule control loop.',
        prompt: 'Begin logic audit, progress verification, resource leveling, and recovery cycle.',
        humanGate: false, inputs: 'Synchronized working schedule', outputs: 'Cycle state',
        tool: 'Gantt', openTarget: 'gantt',
      },
      {
        id: 'logic-audit', label: 'logic-audit', parent: 'weekly-cycle', icon: '✓', worker: '@solvarium/dcma-auditor',
        x: 120, y: 296, w: 300, desc: 'Run DCMA 14-point checks: open ends, negative lags, hard constraints, high float.',
        prompt: 'Evaluate all 14 DCMA metrics. If blocking logic errors exist, route back to contractor-sync; otherwise advance to progress-update.',
        humanGate: false, inputs: 'CPM network & links', outputs: 'DCMA score + issue list',
        tool: 'Checks', openTarget: 'checks', legacyId: 'checks', mode: 'auto',
      },
      {
        id: 'progress-update', label: 'progress-update', parent: 'weekly-cycle', icon: '◷', worker: '@solvarium/progress-worker',
        x: 120, y: 366, w: 300, desc: 'Verify Data Date, actual starts/finishes, and remaining durations for in-window work.',
        prompt: 'Check out-of-sequence progress and stale activities before Data Date. Prepare 3-week field look-ahead.',
        humanGate: false, inputs: 'DCMA-checked network + Data Date', outputs: 'Updated % complete & look-ahead',
        tool: 'Progress (F218)', openTarget: 'progress', legacyId: 'progress',
      },
      {
        id: 'crew-leveling', label: 'crew-leveling', parent: 'weekly-cycle', icon: '▤', worker: '@solvarium/wasm-leveler',
        x: 120, y: 436, w: 300, desc: 'Detect resource over-allocations and evaluate leveled finish impact.',
        prompt: 'Scan resource demand peaks. If crew overloads > 0, route to scenario-recovery; if 0 overloads, skip directly to planner-review.',
        humanGate: false, inputs: 'Resource assignments & limits', outputs: 'Overload count & Now vs Levelled diff',
        tool: 'Resources', openTarget: 'res', legacyId: 'res', mode: 'auto',
      },
      {
        id: 'scenario-recovery', label: 'scenario-recovery', parent: 'weekly-cycle', icon: '◫', worker: '@skedy/recovery-planner',
        x: 120, y: 506, w: 300, desc: 'Explore delay vs recovery alternatives and baseline variance on the Scenario Canvas.',
        prompt: 'Test bounded recovery options against the current finish target and explain baseline variance drivers. Keep master unchanged.',
        humanGate: false, inputs: 'Overloads + critical drivers', outputs: 'F80 candidate recovery scenario + P80',
        tool: 'Canvas', openTarget: 'canvas', legacyId: 'canvas',
      },
      {
        id: 'planner-review', label: 'planner-review', parent: 'weekly-cycle', icon: '✋', worker: 'Human (Lead Planner)',
        x: 120, y: 576, w: 300, desc: 'Human approval gate: review logic exceptions, overloads, and finish risk before drafting brief.',
        prompt: 'Pause run for Lead Planner sign-off. Approve to exit weekly-cycle, or request rework back to scenario-recovery or logic-audit.',
        humanGate: true, inputs: 'DCMA report + F80 recovery fork', outputs: 'Signed-off planner decision',
        tool: 'Scenarios', openTarget: 'compare', legacyId: 'compare',
      },
      {
        id: 'executive-brief', label: 'executive-brief', icon: '✦', worker: '@skedy/brief-writer',
        x: 142, y: 704, w: 260, desc: 'Draft management weekly brief citing forecast finish, variance drivers, and next actions.',
        prompt: 'Synthesize verified CPM finish, baseline variance, top critical drivers, and approved recovery actions into a management brief.',
        humanGate: false, inputs: 'Approved cycle outputs', outputs: 'Management Weekly Status Brief',
        tool: 'Skedy Chat', openTarget: 'pb-brief', legacyId: 'pb-brief', chatPlaybook: 'pb-brief', mode: 'auto',
      },
      {
        id: 'publish-gate', label: 'publish-gate', icon: '✋', worker: 'Human (Project Manager)',
        x: 142, y: 780, w: 260, desc: 'Final human release gate before exporting client PDF / Print Studio pack.',
        prompt: 'Require explicit Project Manager confirmation before marking report pack ready for issue.',
        humanGate: true, inputs: 'Weekly Brief + Print Studio pack', outputs: 'Issued report bundle',
        tool: 'Reports', openTarget: 'reports', legacyId: 'reports',
      },
      {
        id: 'end', label: 'End', type: 'terminal', icon: '◉', worker: '@solvarium/foreman',
        x: 142, y: 856, w: 260, desc: 'Weekly update run complete with archived artifacts and decision trail.',
        prompt: 'Record final run metrics, artifacts, and audit log.',
        humanGate: false, inputs: 'Issued bundle', outputs: 'Completed run record',
        tool: 'Reports', openTarget: 'reports',
      },
    ],
    transitions: [
      { id: 't1', from: 'start', to: 'contractor-sync', rule: 'On weekly cut-off trigger' },
      { id: 't2', from: 'contractor-sync', to: 'c-start', rule: 'Submissions checked' },
      { id: 't3', from: 'c-start', to: 'logic-audit', rule: 'Begin cycle' },
      { id: 't4', from: 'logic-audit', to: 'progress-update', rule: 'No blocking cycle / open-end' },
      { id: 't5', from: 'logic-audit', to: 'contractor-sync', rule: 'Blocking logic error → rework', rework: true },
      { id: 't6', from: 'progress-update', to: 'crew-leveling', rule: 'Data Date verified' },
      { id: 't7', from: 'crew-leveling', to: 'scenario-recovery', rule: 'Overloads > 0 or finish slip' },
      { id: 't8', from: 'crew-leveling', to: 'planner-review', rule: '0 overloads (skip recovery)', skip: true },
      { id: 't9', from: 'scenario-recovery', to: 'planner-review', rule: 'Recovery fork ready' },
      { id: 't10', from: 'planner-review', to: 'scenario-recovery', rule: 'Planner requests rework', rework: true },
      { id: 't11', from: 'planner-review', to: 'logic-audit', rule: 'Fix logic first', rework: true },
      { id: 't12', from: 'planner-review', to: 'executive-brief', rule: 'Approved by Lead Planner' },
      { id: 't13', from: 'executive-brief', to: 'publish-gate', rule: 'Brief drafted' },
      { id: 't14', from: 'publish-gate', to: 'end', rule: 'PM approves issue' },
    ],
  },
  {
    id: 'coordination',
    label: 'Contractor Coordination',
    version: '1.0.0',
    groups: [
      { id: 'clash-loop', label: 'clash-resolution', nestedLabel: '3 nested stages', worker: '@solvarium/coord-worker', x: 74, y: 120, w: 396, h: 286 },
    ],
    stages: [
      {
        id: 'start', label: 'Start', type: 'terminal', icon: '▶', worker: '@solvarium/foreman',
        x: 142, y: 24, w: 260, desc: 'Ingest multi-contractor CSV/XER submissions.',
        prompt: 'Validate IDs, durations, and dates against master.',
        humanGate: false, inputs: 'Contractor files', outputs: 'Validated delta table',
        tool: 'Coordinate', openTarget: 'coord',
      },
      {
        id: 'map-fronts', label: 'map-work-fronts', parent: 'clash-loop', icon: '⇄', worker: '@solvarium/coord-worker',
        x: 120, y: 166, w: 300, desc: 'Plot time × location chart and detect spatial overlaps.',
        prompt: 'Map located unfinished work and list exclusive work-front clashes.',
        humanGate: false, inputs: 'Location UDFs + schedule', outputs: 'Overlap register',
        tool: 'Coordinate', openTarget: 'coord', legacyId: 'coord', mode: 'auto',
      },
      {
        id: 'solve-seq', label: 'solve-sequence', parent: 'clash-loop', icon: '◫', worker: '@solvarium/coord-worker',
        x: 120, y: 236, w: 300, desc: 'Run parallel protected vs flexible worker searches (96 trials).',
        prompt: 'Compare protect-dates vs allow-movement branches without mutating master.',
        humanGate: false, inputs: 'Overlap register', outputs: '2 candidate sequences',
        tool: 'Coordinate', openTarget: 'coord',
      },
      {
        id: 'coord-gate', label: 'coord-signoff', parent: 'clash-loop', icon: '✋', worker: 'Human (Lead Planner)',
        x: 120, y: 306, w: 300, desc: 'Planner confirms reviewed changes before saving separate F80 scenario.',
        prompt: 'Require explicit review of exceptions and remaining overlaps.',
        humanGate: true, inputs: 'Protected & flexible options', outputs: 'Approved F80 fork',
        tool: 'Scenarios', openTarget: 'compare', legacyId: 'compare',
      },
      {
        id: 'end', label: 'End', type: 'terminal', icon: '◉', worker: '@solvarium/foreman',
        x: 142, y: 444, w: 260, desc: 'Decision record exported and F80 scenario saved.',
        prompt: 'Archive coordination decision record.',
        humanGate: false, inputs: 'F80 fork', outputs: 'Decision record JSON',
        tool: 'Reports', openTarget: 'reports',
      },
    ],
    transitions: [
      { id: 'c1', from: 'start', to: 'map-fronts', rule: 'Files validated' },
      { id: 'c2', from: 'map-fronts', to: 'solve-seq', rule: 'Overlaps detected' },
      { id: 'c3', from: 'solve-seq', to: 'coord-gate', rule: 'Both searches finished' },
      { id: 'c4', from: 'coord-gate', to: 'solve-seq', rule: 'Adjust constraints → rework', rework: true },
      { id: 'c5', from: 'coord-gate', to: 'end', rule: 'Approved & saved to F80' },
    ],
  },
  {
    id: 'monthly',
    label: 'Monthly Controls',
    version: '1.0.0',
    groups: [
      { id: 'controls-cycle', label: 'controls-cycle', nestedLabel: '4 nested stages', worker: '@skedy/monthly-controls', x: 74, y: 120, w: 396, h: 356 },
    ],
    stages: [
      {
        id: 'start', label: 'Start', type: 'terminal', icon: '▶', worker: '@solvarium/foreman',
        x: 142, y: 24, w: 260, desc: 'Monthly cut-off package trigger.',
        prompt: 'Load current cut-off and prior baseline versions.',
        humanGate: false, inputs: 'Cut-off versions', outputs: 'Control context',
        tool: 'Work area', openTarget: 'work',
      },
      {
        id: 'logic-audit', label: 'logic-audit', parent: 'controls-cycle', icon: '✓', worker: '@solvarium/dcma-auditor',
        x: 120, y: 166, w: 300, desc: 'Run DCMA 14-point audit before monthly EVA and risk.',
        prompt: 'Verify schedule integrity before computing earned value and Monte Carlo.',
        humanGate: false, inputs: 'CPM network', outputs: 'DCMA score',
        tool: 'Checks', openTarget: 'checks', legacyId: 'checks', mode: 'auto',
      },
      {
        id: 'progress-update', label: 'progress-update', parent: 'controls-cycle', icon: '◷', worker: '@solvarium/progress-worker',
        x: 120, y: 236, w: 300, desc: 'Confirm period actuals and Data Date cut-off.',
        prompt: 'Check period progress and remaining durations.',
        humanGate: false, inputs: 'Cut-off schedule', outputs: 'Period progress summary',
        tool: 'Progress (F218)', openTarget: 'progress', legacyId: 'progress',
      },
      {
        id: 'baseline-var', label: 'baseline-variance', parent: 'controls-cycle', icon: '✦', worker: '@skedy/brief-writer',
        x: 120, y: 306, w: 300, desc: 'Explain finish movement vs baseline and critical drivers.',
        prompt: 'Compute finish movement and top critical path drivers vs baseline.',
        humanGate: false, inputs: 'Current vs Baseline', outputs: 'Variance narrative',
        tool: 'Skedy Chat', openTarget: 'pb-bl', legacyId: 'pb-bl', chatPlaybook: 'pb-bl', mode: 'auto',
      },
      {
        id: 'monthly-risk', label: 'eva-and-risk', parent: 'controls-cycle', icon: '⚖', worker: '@skedy/monthly-controls',
        x: 120, y: 376, w: 300, desc: 'Run EVA (SPI/CPI), forensics windows, and 500-iter Monte Carlo.',
        prompt: 'Compute SPI, CPI, BAC, P50/P80, and starter report readiness.',
        humanGate: false, inputs: 'Schedule + cost + uncertainty', outputs: 'Monthly Controls & Risk summary',
        tool: 'Reports', openTarget: 'reports', cadence: 'cadence-monthly', mode: 'auto',
      },
      {
        id: 'publish-gate', label: 'publish-gate', icon: '✋', worker: 'Human (Project Manager)',
        x: 142, y: 514, w: 260, desc: 'Project Manager sign-off before issuing monthly report pack.',
        prompt: 'Confirm EVA, risk P80, and variance narrative before release.',
        humanGate: true, inputs: 'Monthly summary + PDF pack', outputs: 'Issued monthly pack',
        tool: 'Reports', openTarget: 'reports', legacyId: 'reports',
      },
      {
        id: 'end', label: 'End', type: 'terminal', icon: '◉', worker: '@solvarium/foreman',
        x: 142, y: 590, w: 260, desc: 'Monthly controls run archived.',
        prompt: 'Archive monthly run artifacts.',
        humanGate: false, inputs: 'Issued pack', outputs: 'Archived run',
        tool: 'Reports', openTarget: 'reports',
      },
    ],
    transitions: [
      { id: 'm1', from: 'start', to: 'logic-audit', rule: 'Monthly cut-off' },
      { id: 'm2', from: 'logic-audit', to: 'progress-update', rule: 'Logic audited' },
      { id: 'm3', from: 'progress-update', to: 'baseline-var', rule: 'Actuals verified' },
      { id: 'm4', from: 'baseline-var', to: 'monthly-risk', rule: 'Variance computed' },
      { id: 'm5', from: 'monthly-risk', to: 'publish-gate', rule: 'EVA & P80 ready' },
      { id: 'm6', from: 'publish-gate', to: 'baseline-var', rule: 'Re-check variance → rework', rework: true },
      { id: 'm7', from: 'publish-gate', to: 'end', rule: 'PM approves monthly issue' },
    ],
  },
];

export function blueprintBase(id) {
  return WORKFLOW_BLUEPRINTS.find(b => b.id === id) || WORKFLOW_BLUEPRINTS[0];
}

export function isStageHidden(stage, { hideAi, hideRep, hideRes }) {
  if (!stage) return false;
  if (hideRep && stage.openTarget === 'reports' && stage.type !== 'terminal') return true;
  if (hideRes && stage.openTarget === 'res') return true;
  if (hideAi && (stage.chatPlaybook || stage.cadence)) return true;
  return false;
}

export function applyBlueprintOverrides(id, overrides = {}, visibility = {}) {
  const base = blueprintBase(id);
  const ov = overrides[id] || {};
  const stages = base.stages
    .filter(s => !isStageHidden(s, visibility))
    .map(s => {
      const patch = ov[s.id];
      if (!patch) return { ...s };
      const humanGate = typeof patch.humanGate === 'boolean' ? patch.humanGate : s.humanGate;
      return {
        ...s,
        worker: patch.worker || s.worker,
        prompt: typeof patch.prompt === 'string' ? patch.prompt : s.prompt,
        humanGate,
        icon: humanGate ? '✋' : (s.humanGate ? '✓' : s.icon),
      };
    });
  const keep = new Set(stages.map(s => s.id));
  const transitions = base.transitions.filter(t => keep.has(t.from) && keep.has(t.to));
  return { ...base, groups: base.groups.map(g => ({ ...g })), stages, transitions };
}

export function evaluateLiveSignals({ project, kpis, health }) {
  const acts = (project && project.activities) || [];
  const total = kpis?.total ?? acts.length;
  const crit = kpis?.critical ?? 0;
  const over = kpis?.overloads ?? 0;
  const issues = (health || []).filter(h => h && (h.status === 'fail' || h.status === 'warn'));
  const ddISO = kpis?.ddISO || '—';
  const finISO = kpis?.finishISO || '—';
  const varDays = kpis?.varianceDays;
  const varTxt = varDays == null ? 'No baseline' : `${varDays > 0 ? '+' : ''}${varDays}d vs BL`;
  const dcmaTxt = `DCMA ${kpis?.dcmaPass ?? 0}/${kpis?.dcmaTotal ?? 14}`;
  if (!total) return { start: WF_TEXT.noProject };
  return {
    start: `DD ${ddISO} · ${total} acts`,
    'c-start': `${total} acts · ${crit} critical`,
    'contractor-sync': `${total} master acts · ready`,
    'logic-audit': issues.length ? `${issues.length} checks flagged · ${dcmaTxt}` : `All checks clear · ${dcmaTxt}`,
    'progress-update': `DD ${ddISO} · ${Math.round(kpis?.avgPct || 0)}% avg`,
    'crew-leveling': over > 0 ? `${over} crew overloads` : '0 crew overloads',
    'scenario-recovery': `${finISO} · ${varTxt}`,
    'planner-review': issues.length || over > 0 ? `${issues.length} checks · ${over} overloads` : 'Ready for sign-off',
    'executive-brief': `${finISO} · ${crit} critical`,
    'publish-gate': `Pack ready · ${finISO}`,
    'map-fronts': `${total} activities · ready to map`,
    'solve-seq': 'Protected vs flexible (96 trials)',
    'coord-gate': 'Review before F80 save',
    'baseline-var': `${varTxt} · ${finISO}`,
    'monthly-risk': `${Number.isFinite(kpis?.spi) ? `SPI ${kpis.spi.toFixed(2)}` : finISO} · ${total} acts`,
    end: `Target ${finISO}`,
  };
}

export function serializeBlueprintYaml(bp) {
  const lines = [
    `version: "${bp.version}"`,
    `blueprint: ${bp.id}`,
    `name: "${bp.label}"`,
    'stages:',
  ];
  for (const s of bp.stages) {
    lines.push(`  - id: ${s.id}`);
    if (s.parent) lines.push(`    parent: ${s.parent}`);
    lines.push(`    worker: "${s.worker}"`);
    lines.push(`    human_gate: ${Boolean(s.humanGate)}`);
    lines.push(`    tool: "${s.tool}"`);
  }
  lines.push('transitions:');
  for (const t of bp.transitions) {
    lines.push(`  - from: ${t.from}`);
    lines.push(`    to: ${t.to}`);
    lines.push(`    when: "${t.rule}"${t.rework ? '  # rework loop' : ''}`);
  }
  return lines.join('\n');
}

export function edgePathD(t, stageMap) {
  const a = stageMap[t.from];
  const b = stageMap[t.to];
  if (!a || !b) return '';
  if (t.rework) {
    const goLeft = t.id === 't5' || t.id === 't11' || t.id === 'm6';
    const lane = goLeft ? 36 : 498;
    const sx = goLeft ? a.x : a.x + a.w;
    const sy = a.y + 24;
    const tx = goLeft ? b.x : b.x + b.w;
    const ty = b.y + 24;
    return `M${sx} ${sy} L${lane} ${sy} L${lane} ${ty} L${tx} ${ty}`;
  }
  if (t.skip) {
    const lane = 450;
    const sx = a.x + a.w;
    const sy = a.y + 24;
    const tx = b.x + b.w;
    const ty = b.y + 20;
    return `M${sx} ${sy} L${lane} ${sy} L${lane} ${ty} L${tx} ${ty}`;
  }
  const sx = a.x + a.w / 2;
  const sy = a.y + 50;
  const tx = b.x + b.w / 2;
  const ty = b.y;
  const my = (sy + ty) / 2;
  return `M${sx} ${sy} L${sx} ${my} L${tx} ${my} L${tx} ${ty}`;
}

export function formatRunCount(n) {
  if (!n) return WF_TEXT.runsZero;
  return n === 1 ? WF_TEXT.runOne : `${n} ${WF_TEXT.runsMany}`;
}

export function createRunRecord({ bp, runNumber, project, kpis, health, blOut, briefOut, monthlyOut }) {
  const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const issues = (health || []).filter(h => h && (h.status === 'fail' || h.status === 'warn'));
  const over = kpis?.overloads ?? 0;
  const ddISO = kpis?.ddISO || '—';
  const finISO = kpis?.finishISO || '—';
  const dcma = `DCMA ${kpis?.dcmaPass ?? 0}/${kpis?.dcmaTotal ?? 14}`;
  const stageMap = Object.fromEntries(bp.stages.map(s => [s.id, s]));

  if (bp.id === 'coordination') {
    const gate = stageMap['coord-gate'];
    const timeline = [
      { stage: 'map-fronts', worker: stageMap['map-fronts']?.worker || '@solvarium/coord-worker', dur: '0.6s', status: 'done', out: `Scanned ${(project?.activities || []).length} activities for location bands and shared work fronts.` },
      { stage: 'solve-seq', worker: stageMap['solve-seq']?.worker || '@solvarium/coord-worker', dur: '1.1s', status: 'done', out: 'Prepared protected vs flexible search options (master schedule untouched).' },
    ];
    if (gate?.humanGate) {
      timeline.push({ stage: 'coord-gate', worker: gate.worker, dur: 'Waiting', status: 'gate', out: 'Paused at Human Gate: confirm sequence before saving separate F80 scenario.' });
      return {
        id: 'run-' + Date.now(),
        title: `${bp.label} #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
        bpId: bp.id, status: 'waiting_human', currentStage: 'coord-gate',
        startedAt: at, duration: '1.7s (paused)', reworkCount: 0,
        artifacts: [{ name: `Coordination preview (${finISO})`, kind: 'Coord' }],
        timeline,
      };
    }
    timeline.push({ stage: 'end', worker: '@solvarium/foreman', dur: '0.1s', status: 'done', out: 'Coordination run complete.' });
    return {
      id: 'run-' + Date.now(),
      title: `${bp.label} #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
      bpId: bp.id, status: 'completed', currentStage: 'end',
      startedAt: at, duration: '1.8s', reworkCount: 0,
      artifacts: [{ name: `Coordination preview (${finISO})`, kind: 'Coord' }],
      timeline,
    };
  }

  if (bp.id === 'monthly') {
    const timeline = [
      { stage: 'logic-audit', worker: stageMap['logic-audit']?.worker || '@solvarium/dcma-auditor', dur: '0.5s', status: 'done', out: `${dcma}. ${issues.length} check(s) flagged.` },
      { stage: 'progress-update', worker: stageMap['progress-update']?.worker || '@solvarium/progress-worker', dur: '0.4s', status: 'done', out: `Data Date ${ddISO} · ${Math.round(kpis?.avgPct || 0)}% avg progress.` },
    ];
    if (stageMap['baseline-var']) {
      timeline.push({ stage: 'baseline-var', worker: stageMap['baseline-var'].worker, dur: '0.7s', status: 'done', out: blOut?.summary || `Forecast finish ${finISO}.`, sources: blOut?.sources || [] });
    }
    if (stageMap['monthly-risk']) {
      timeline.push({ stage: 'monthly-risk', worker: stageMap['monthly-risk'].worker, dur: '1.2s', status: 'done', out: monthlyOut?.summary || `Monthly EVA & risk computed for ${finISO}.`, sources: monthlyOut?.sources || [] });
    }
    const gate = stageMap['publish-gate'];
    const artifacts = [
      { name: `DCMA Audit (${dcma})`, kind: 'Check' },
      { name: `Monthly Controls & Risk (${ddISO})`, kind: 'Controls' },
    ];
    if (gate?.humanGate) {
      timeline.push({ stage: 'publish-gate', worker: gate.worker, dur: 'Waiting', status: 'gate', out: 'Paused at Human Gate: Project Manager sign-off before monthly pack release.' });
      return {
        id: 'run-' + Date.now(),
        title: `${bp.label} #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
        bpId: bp.id, status: 'waiting_human', currentStage: 'publish-gate',
        startedAt: at, duration: '2.8s (paused)', reworkCount: 0,
        artifacts, timeline,
      };
    }
    timeline.push({ stage: 'end', worker: '@solvarium/foreman', dur: '0.1s', status: 'done', out: 'Monthly controls run complete.' });
    return {
      id: 'run-' + Date.now(),
      title: `${bp.label} #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
      bpId: bp.id, status: 'completed', currentStage: 'end',
      startedAt: at, duration: '2.9s', reworkCount: 0,
      artifacts, timeline,
    };
  }

  const timeline = [
    { stage: 'contractor-sync', worker: stageMap['contractor-sync']?.worker || '@solvarium/coord-worker', dur: '0.4s', status: 'done', out: `Verified ${(project?.activities || []).length} master activities; no unreviewed external edits applied.` },
    { stage: 'logic-audit', worker: stageMap['logic-audit']?.worker || '@solvarium/dcma-auditor', dur: '0.7s', status: 'done', out: `${dcma}. ${issues.length} warning/fail check(s) flagged — no blocking cycle.` },
    { stage: 'progress-update', worker: stageMap['progress-update']?.worker || '@solvarium/progress-worker', dur: '0.5s', status: 'done', out: `Data Date ${ddISO} confirmed · ${kpis?.critical ?? 0}/${kpis?.total ?? 0} critical.` },
  ];
  const artifacts = [{ name: `DCMA Audit (${dcma})`, kind: 'Check' }];
  if (stageMap['crew-leveling']) {
    const routeNote = over > 0 ? `${over} crew overload(s) → routed to scenario-recovery.` : '0 crew overloads → skipped recovery directly to planner-review.';
    timeline.push({ stage: 'crew-leveling', worker: stageMap['crew-leveling'].worker, dur: '0.6s', status: 'done', out: routeNote });
  }
  if ((over > 0 || (kpis?.varianceDays ?? 0) > 0) && stageMap['scenario-recovery']) {
    timeline.push({
      stage: 'scenario-recovery',
      worker: stageMap['scenario-recovery'].worker,
      dur: '0.9s',
      status: 'done',
      out: blOut?.summary || `Forecast finish ${finISO}. Recovery candidates ready on Canvas (master unchanged).`,
      sources: blOut?.sources || [],
    });
    artifacts.push({ name: `Recovery & Variance (${finISO})`, kind: 'Scenario' });
  }
  const reviewGate = stageMap['planner-review'];
  if (reviewGate?.humanGate) {
    timeline.push({
      stage: 'planner-review',
      worker: reviewGate.worker,
      dur: 'Waiting',
      status: 'gate',
      out: `Paused at Human Gate: ${issues.length} check(s) & ${over} overload(s) awaiting Lead Planner disposition.`,
    });
    return {
      id: 'run-' + Date.now(),
      title: `Weekly Update #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
      bpId: bp.id, status: 'waiting_human', currentStage: 'planner-review',
      startedAt: at, duration: '3.1s (paused)', reworkCount: 0,
      artifacts, timeline,
    };
  }
  if (stageMap['executive-brief']) {
    timeline.push({
      stage: 'executive-brief',
      worker: stageMap['executive-brief'].worker,
      dur: '0.8s',
      status: 'done',
      out: briefOut?.summary || `Management Weekly Status Brief drafted for ${finISO}.`,
      sources: briefOut?.sources || [],
    });
    artifacts.push({ name: `Management Weekly Brief (${ddISO})`, kind: 'Brief' });
  }
  timeline.push({ stage: 'end', worker: '@solvarium/foreman', dur: '0.1s', status: 'done', out: 'Weekly update run complete.' });
  return {
    id: 'run-' + Date.now(),
    title: `Weekly Update #${String(runNumber).padStart(2, '0')} · DD ${ddISO}`,
    bpId: bp.id, status: 'completed', currentStage: 'end',
    startedAt: at, duration: '4.0s', reworkCount: 0,
    artifacts, timeline,
  };
}

export function applyGateDecision(run, action, { bp, kpis, briefOut, blOut }) {
  const next = {
    ...run,
    artifacts: [...run.artifacts],
    timeline: run.timeline.map(t => ({ ...t })),
  };
  const last = next.timeline[next.timeline.length - 1];
  const stageMap = Object.fromEntries(bp.stages.map(s => [s.id, s]));
  const ddISO = kpis?.ddISO || '—';
  const finISO = kpis?.finishISO || '—';

  if (action === 'approve_review') {
    last.status = 'done';
    last.dur = 'Approved';
    last.out = 'Lead Planner approved cycle outputs → routed to executive-brief.';
    if (stageMap['executive-brief']) {
      next.timeline.push({
        stage: 'executive-brief',
        worker: stageMap['executive-brief'].worker,
        dur: '0.9s',
        status: 'done',
        out: briefOut?.summary || `Drafted Management Weekly Status Brief (${finISO}).`,
        sources: briefOut?.sources || [],
      });
      next.artifacts.push({ name: `Management Weekly Brief (${ddISO})`, kind: 'Brief' });
    }
    if (stageMap['publish-gate']?.humanGate) {
      next.timeline.push({
        stage: 'publish-gate',
        worker: stageMap['publish-gate'].worker,
        dur: 'Waiting',
        status: 'gate',
        out: 'Paused at Project Manager release gate before marking report pack issued.',
      });
      next.currentStage = 'publish-gate';
      next.status = 'waiting_human';
    } else {
      next.timeline.push({ stage: 'end', worker: '@solvarium/foreman', dur: '0.1s', status: 'done', out: 'Run completed.' });
      next.currentStage = 'end';
      next.status = 'completed';
    }
    return next;
  }

  if (action === 'rework_recovery') {
    last.status = 'rework';
    last.dur = 'Rework';
    last.out = 'Lead Planner requested rework → routed back to scenario-recovery.';
    next.reworkCount += 1;
    next.timeline.push(
      {
        stage: 'scenario-recovery',
        worker: stageMap['scenario-recovery']?.worker || '@skedy/recovery-planner',
        dur: '1.1s',
        status: 'done',
        out: `Rework pass #${next.reworkCount}: ${blOut?.summary || `Re-evaluated recovery candidates for ${finISO} (master unchanged).`}`,
        sources: blOut?.sources || [],
      },
      {
        stage: 'planner-review',
        worker: stageMap['planner-review']?.worker || 'Human (Lead Planner)',
        dur: 'Waiting',
        status: 'gate',
        out: `Returned to Human Gate after rework pass #${next.reworkCount}.`,
      },
    );
    next.artifacts.push({ name: `Recovery Rework #${next.reworkCount} (${finISO})`, kind: 'Scenario' });
    next.currentStage = 'planner-review';
    next.status = 'waiting_human';
    return next;
  }

  if (action === 'rework_logic') {
    last.status = 'rework';
    last.dur = 'Rework';
    last.out = 'Lead Planner routed back to logic-audit to resolve open ends / lags.';
    next.reworkCount += 1;
    next.timeline.push(
      {
        stage: 'logic-audit',
        worker: stageMap['logic-audit']?.worker || '@solvarium/dcma-auditor',
        dur: '0.6s',
        status: 'done',
        out: `Rework pass #${next.reworkCount}: DCMA ${kpis?.dcmaPass ?? 0}/${kpis?.dcmaTotal ?? 14} re-audited.`,
      },
      {
        stage: 'planner-review',
        worker: stageMap['planner-review']?.worker || 'Human (Lead Planner)',
        dur: 'Waiting',
        status: 'gate',
        out: `Returned to Human Gate after logic rework #${next.reworkCount}.`,
      },
    );
    next.currentStage = 'planner-review';
    next.status = 'waiting_human';
    return next;
  }

  if (action === 'approve_publish') {
    last.status = 'done';
    last.dur = 'Approved';
    last.out = 'Project Manager approved release → routed to End.';
    next.timeline.push({ stage: 'end', worker: '@solvarium/foreman', dur: '0.1s', status: 'done', out: 'Run completed. Artifacts archived.' });
    next.artifacts.push({ name: `Report Pack (${ddISO})`, kind: 'Reports' });
    next.currentStage = 'end';
    next.status = 'completed';
    return next;
  }

  if (action === 'approve_coord') {
    last.status = 'done';
    last.dur = 'Approved';
    last.out = 'Lead Planner approved coordination sequence → routed to End.';
    next.timeline.push({ stage: 'end', worker: '@solvarium/foreman', dur: '0.1s', status: 'done', out: 'Coordination run complete.' });
    next.artifacts.push({ name: `F80 Coordination Fork (${ddISO})`, kind: 'Scenario' });
    next.currentStage = 'end';
    next.status = 'completed';
    return next;
  }

  if (action === 'rework_coord') {
    last.status = 'rework';
    last.dur = 'Rework';
    last.out = 'Lead Planner requested rework → routed back to solve-sequence.';
    next.reworkCount += 1;
    next.timeline.push(
      { stage: 'solve-seq', worker: stageMap['solve-seq']?.worker || '@solvarium/coord-worker', dur: '1.0s', status: 'done', out: `Rework pass #${next.reworkCount}: re-ran protected vs flexible overlap search.` },
      { stage: 'coord-gate', worker: stageMap['coord-gate']?.worker || 'Human (Lead Planner)', dur: 'Waiting', status: 'gate', out: `Returned to coord-signoff after rework #${next.reworkCount}.` },
    );
    next.currentStage = 'coord-gate';
    next.status = 'waiting_human';
    return next;
  }

  return next;
}
