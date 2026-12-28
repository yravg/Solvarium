export type NewTabItem = readonly [string, string, string];

export interface SimpleLabels {
  [key: string]: string | NewTabItem[] | Record<number, string> | Record<string, string>;
  brand: string;
  modeAria: string;
  simple: string;
  full: string;
  imp: string;
  newProj: string;
  snap: string;
  bl: string;
  blActive: string;
  undo: string;
  redo: string;
  undoTip: string;
  redoTip: string;
  finish: string;
  critical: string;
  overloads: string;
  dd: string;
  switchTitle: string;
  sampleName: string;
  sampleTag: string;
  sampleDesc: string;
  savedSnaps: string;
  actsWord: string;
  renameAria: string;
  save: string;
  rename: string;
  yourProj: string;
  close: string;
  blCompTitle: string;
  blActiveFin: string;
  blNotSet: string;
  setBl: string;
  clear: string;
  blSavedMsg: string;
  blClearedMsg: string;
  addAct: string;
  addMile: string;
  addWbs: string;
  link: string;
  unlink: string;
  schedF9: string;
  spot: string;
  stylePrefix: string;
  skinLabel: string;
  classic: string;
  modern: string;
  themePrefix: string;
  searchAria: string;
  searchPh: string;
  colId: string;
  colName: string;
  colDur: string;
  colPct: string;
  colStart: string;
  colFinish: string;
  colTf: string;
  colPreds: string;
  blBars: string;
  progSpot: string;
  switchSkin: string;
  schedF9Wasm: string;
  resHead: string;
  levelWasm: string;
  totRes: string;
  activePools: string;
  overPools: string;
  exceedLim: string;
  peakLim: string;
  none: string;
  resLoaded: string;
  across: string;
  noRes: string;
  withinLim: string;
  clickHist: string;
  resLimits: string;
  assignAria: string;
  unitsAria: string;
  assign: string;
  repTpls: string;
  execBrief: string;
  execBriefDesc: string;
  laTitle: string;
  laDesc: string;
  scTitle: string;
  scDesc: string;
  schedExports: string;
  expXer: string;
  expXml: string;
  expCsv: string;
  shareOff: string;
  dlOffHtml: string;
  copyLink: string;
  dlHtml: string;
  printPdf: string;
  fcstFinish: string;
  critPath: string;
  actNeeded: string;
  clearLbl: string;
  dcma14: string;
  critDriver: string;
  dlXlsx: string;
  printPdfShort: string;
  colWbs: string;
  colRes: string;
  noLaActs: string;
  scWbTitle: string;
  dlScXlsx: string;
  bacLbl: string;
  bacSub: string;
  evLbl: string;
  pvLbl: string;
  dcmaTip: string;
  critRatio: string;
  spiCpi: string;
  dcmaOver: string;
  tfDist: string;
  keyMiles: string;
  noMiles: string;
  tlHead: string;
  dataActs: string;
  dataLinks: string;
  dataRes: string;
  dataCals: string;
  filterDataAria: string;
  filterDataPh: string;
  colDurEdit: string;
  colPctEdit: string;
  colPred: string;
  colSucc: string;
  colType: string;
  colLag: string;
  colMaxU: string;
  colRate: string;
  colCalId: string;
  colWdWk: string;
  newTabHead: string;
  expandChat: string;
  skedyTitle: string;
  comparePlans: string;
  tools: string;
  context: string;
  models: string;
  manage: string;
  dictation: string;
  stop: string;
  noVoice: string;
  scheduleSummary: string;
  approvalRequired: string;
  connectError: string;
  failed: string;
  searchActs: string;
  emptyResults: string;
  fullChat: string;
  localEng: string;
  collapseChat: string;
  chatEmpty: string;
  lblFinish: string;
  lblOver: string;
  lblAff: string;
  lblDeltaFin: string;
  lblDeltaEV: string;
  lblDeltaPTgt: string;
  lblDeltaBuf: string;
  lblDeltaV: string;
  lblPDrag: string;
  forkWhatIf: string;
  prevDiff: string;
  apply: string;
  applied: string;
  sources: string;
  takeOver: string;
  handBack: string;
  askAria: string;
  askPh: string;
  askBefore: string;
  send: string;
  resizeTip: string;
  openTabTip: string;
  pin: string;
  unpin: string;
  openFull: string;
  loadingPipe: string;
  dismiss: string;
  dropText: string;
  wasmBadge: string;
  cpmBadge: string;
  newTabItems: NewTabItem[];
  cmpColId: string;
  cmpColName: string;
  cmpColNow: string;
  cmpColLev: string;
  cmpColShift: string;
  cmpColBars: string;
  dcmaTitles: Record<number, string>;
  dcmaSlugTitles: Record<string, string>;
  homeTab: string;
  wfBtn: string;
  wfMenuTitle: string;
  wfOpenHome: string;
  homeHeroTitle: string;
  homeHeroSub: string;
  planFromScratch: string;
  askSkedyQuick: string;
  bpSectionTitle: string;
  bpCleanBadge: string;
  bpChallenge: string;
  bpOpen: string;
  bpCustomize: string;
  bpPhasesWord: string;
  wizTitle: string;
  wizClose: string;
  wizSource: string;
  wizScratchOpt: string;
  wizProjName: string;
  wizStart: string;
  wizTarget: string;
  wizDefaultCal: string;
  wizCalHint: string;
  wizPreview: string;
  wizPhaseCals: string;
  wizCrewCaps: string;
  wizVerifyLock: string;
  wizCancel: string;
  wizOnTarget: string;
  wizCritLbl: string;
  wizOverLbl: string;
  wizLockedMsg: string;
  snapTitle: string;
  snapEmpty: string;
  snapSaveNow: string;
  snapRestore: string;
  snapRestoredMsg: string;
  calAria: string;
  calPrefix: string;
  calUpdatedMsg: string;
  crewAlertLabel: string;
  crewNoAlert: string;
  crewMitCompare: string;
  crewOptA: string;
  crewOptB: string;
  crewPreviewBtn: string;
  crewApplyLevel: string;
  crewDiscardLevel: string;
  crewUndoLast: string;
  crewOpenDiff: string;
  crewAppliedMsg: string;
  crewLeveledMsg: string;
  statusPackTitle: string;
  statusCopyExcel: string;
  statusCopiedMsg: string;
  statusTopRisks: string;
  statusNoRisks: string;
  statusMilestones: string;
  statusLa3w: string;
  statusSCurve: string;
  statusPlanned: string;
  statusEarned: string;
  colMilestone: string;
  colBaseline: string;
  colForecast: string;
  colVar: string;
  askSkedyF217: string;
  openPlaybooksF206: string;
  skedyBridgeHint: string;
  tabProgress: string;
  tabWhatIf: string;
  ganttDdPlus7: string;
  skedyCadenceHead: string;
  whatsNewBtn: string;
  warpAskPh: string;
  warpParallelBtn: string;
  warpParallelPrompt: string;
  warpClearThread: string;
  warpThreadSaved: string;
  warpColActivity: string;
  warpColWbs: string;
  warpColResource: string;
  warpComparePrompt: string;
  warpStepSnap: string;
  warpStepCloneMany: string;
  warpStepCloneOne: string;
  warpStepDispatch: string;
  warpStepRunMany: string;
  warpStepUnified: string;
  warpStepResolve: string;
  warpStepLocal: string;
}

export const L: SimpleLabels = {
  brand: 'Solvarium',
  modeAria: 'Workspace mode',
  simple: 'Simple',
  full: 'Full',
  imp: 'Import',
  newProj: '+ New',
  snap: 'Snapshot',
  bl: 'Baseline',
  blActive: '· Active',
  undo: '↶ Undo',
  redo: '↷ Redo',
  undoTip: 'Undo (Ctrl+Z)',
  redoTip: 'Redo (Ctrl+Y)',
  finish: 'Finish',
  critical: 'Critical',
  overloads: 'Overloads',
  dd: 'Data Date',
  switchTitle: 'Switch Demo or Project (Stays in Simple)',
  sampleName: 'Riverside Depot (canvas sample)',
  sampleTag: 'Read-only',
  sampleDesc: 'Original Stage 1 read-only canvas sample',
  savedSnaps: 'Saved Snapshots',
  actsWord: 'activities',
  renameAria: 'Rename project',
  save: 'Save',
  rename: 'Rename',
  yourProj: 'Your projects ↗',
  close: 'Close',
  blCompTitle: 'Baseline Comparison',
  blActiveFin: 'Active Baseline Finish:',
  blNotSet: '(not set)',
  setBl: 'Set Current as Baseline',
  clear: 'Clear',
  blSavedMsg: 'Current schedule saved as Baseline',
  blClearedMsg: 'Baseline cleared',
  addAct: '+ Activity',
  addMile: '+ Milestone',
  addWbs: '+ WBS',
  link: 'Link',
  unlink: 'Unlink',
  schedF9: '▶ Schedule (F9)',
  spot: 'Spotlight',
  stylePrefix: 'Gantt & activity table:',
  skinLabel: 'Gantt & activity table skin',
  classic: 'Classic',
  modern: 'Modern',
  themePrefix: 'Theme:',
  searchAria: 'Search activities',
  searchPh: 'Search ID, name, WBS…',
  colId: 'ID',
  colName: 'Activity Name',
  colDur: 'Dur',
  colPct: '%',
  colStart: 'Start',
  colFinish: 'Finish',
  colTf: 'TF',
  colPreds: 'Preds',
  blBars: 'Baseline Bars',
  progSpot: 'Progress Spotlight',
  switchSkin: 'Switch Gantt & table skin',
  schedF9Wasm: 'Schedule (F9 WASM)',
  resHead: 'Resources & Overload Resolution',
  levelWasm: 'Level Resources (WASM)',
  totRes: 'Total Resources',
  activePools: 'Active pools',
  overPools: 'Overloaded Pools',
  exceedLim: 'Exceeding daily limit',
  peakLim: 'Peak Demand / Limit',
  none: 'None',
  resLoaded: 'Resource-Loaded Acts',
  across: 'Across',
  noRes: 'No resources in project',
  withinLim: 'Within limit',
  clickHist: 'Click any histogram bar to inspect driving concurrent activities.',
  resLimits: 'Resource Limits (Inline Edit) & Quick Assign',
  assignAria: 'Activity to assign',
  unitsAria: 'Units per day',
  assign: 'Assign',
  repTpls: 'Report Templates (Live Data)',
  execBrief: 'Executive Status Brief',
  execBriefDesc: 'KPIs, Critical Path, DCMA & 3W Lookahead (PDF/HTML)',
  laTitle: '2W / 3W / 4W Lookahead',
  laDesc: 'Upcoming site/offshore work window (PDF/XLSX)',
  scTitle: 'S-Curve & Baseline Variance',
  scDesc: 'Multi-sheet Excel workbook (.xlsx)',
  schedExports: 'Schedule File Exports',
  expXer: 'Export XER (.xer)',
  expXml: 'Export XML (.xml)',
  expCsv: 'Export Activities (.csv)',
  shareOff: 'Share & Offline',
  dlOffHtml: 'Download Offline HTML Brief',
  copyLink: 'Copy Share Link',
  dlHtml: 'Download HTML',
  printPdf: 'Print / Save PDF',
  fcstFinish: 'Forecast Finish',
  critPath: 'Critical Path',
  actNeeded: 'Action needed',
  clearLbl: 'Clear',
  dcma14: 'DCMA-14',
  critDriver: 'Critical Driver',
  dlXlsx: 'Download .xlsx',
  printPdfShort: 'Print PDF',
  colWbs: 'WBS',
  colRes: 'Resources',
  noLaActs: 'No remaining activities in the selected lookahead window.',
  scWbTitle: 'S-Curve & Baseline Variance Workbook (.xlsx)',
  dlScXlsx: 'Download S-Curve (.xlsx)',
  bacLbl: 'Budget (BAC)',
  bacSub: 'Live sum of activity budgets',
  evLbl: 'Earned Value (EV)',
  pvLbl: 'Planned Value (PV)',
  dcmaTip: 'Click any check to focus offenders in Gantt',
  critRatio: 'Critical Ratio',
  spiCpi: 'SPI / CPI',
  dcmaOver: 'DCMA-14 / Overloads',
  tfDist: 'Total Float Distribution (Live CPM)',
  keyMiles: 'Key Milestones',
  noMiles: 'No 0-day milestones yet. Add one from Simple Gantt.',
  tlHead: 'Interactive Phase & Milestone Timeline',
  dataActs: 'Activities',
  dataLinks: 'Relationships',
  dataRes: 'Resources',
  dataCals: 'Calendars',
  filterDataAria: 'Filter data grid',
  filterDataPh: 'Filter rows…',
  colDurEdit: 'Dur (edit)',
  colPctEdit: '% (edit)',
  colPred: 'Predecessor',
  colSucc: 'Successor',
  colType: 'Type',
  colLag: 'Lag (d)',
  colMaxU: 'Max Units/d',
  colRate: 'Rate',
  colCalId: 'Calendar ID',
  colWdWk: 'Workdays / Week',
  newTabHead: 'Open a Live Simple Mode Tab (Stays Inside Simple Mode)',
  expandChat: 'Expand Skedy Copilot',
  skedyTitle: 'Skedy Copilot',
  comparePlans: 'Compare schedules',
  tools: 'Add a prompt', context: 'Schedule context', models: 'Search models', manage: 'Manage models in Full Mode',
  dictation: 'Dictate on device', stop: 'Stop', noVoice: 'On-device dictation unavailable. Check microphone access and language support.',
  scheduleSummary: ' · Full schedule: ', approvalRequired: 'Enable Ask before changes in Models before sending.',
  connectError: 'Could not activate this provider. Check Models and try again.', failed: 'Message failed. Your draft is still here.',
  searchActs: 'Find an activity', emptyResults: 'No matches', fullChat: 'Continue draft in Full Mode',
  localEng: 'Local Engine',
  collapseChat: 'Collapse chat for full-width demo',
  chatEmpty: 'Pick any daily planning playbook above or ask a question below. Runs deterministically with Skedy Local Engine even offline.',
  lblFinish: 'Finish:',
  lblOver: 'Overloads:',
  lblAff: 'Affected:',
  lblDeltaFin: 'dFinish:',
  lblDeltaEV: 'dE[V]:',
  lblDeltaPTgt: 'dP(target):',
  lblDeltaBuf: 'dBuffer:',
  lblDeltaV: 'Est. dV:',
  lblPDrag: 'Top pDRAG:',
  forkWhatIf: 'Fork as What-If',
  prevDiff: 'Preview Diff',
  apply: 'Apply',
  applied: 'Applied',
  sources: 'Sources',
  takeOver: 'Take over',
  handBack: 'Hand back',
  askAria: 'Ask Skedy',
  askPh: 'Give Skedy a task or ask anything, @ for context',
  askBefore: 'Ask before changes',
  send: 'Send',
  resizeTip: 'Drag to resize Skedy pane',
  openTabTip: 'Open another live tab',
  pin: 'Pin',
  unpin: 'Unpin',
  openFull: 'Open in Full ↗',
  loadingPipe: 'Loading Pipeline…',
  dismiss: 'Dismiss',
  dropText: 'Drop .xer, .xml, .xlsx, or .csv to open live in Simple Mode',
  wasmBadge: 'WASM · Rust Engine',
  cpmBadge: 'WASM / CPM Ready',
  newTabItems: [
    ['gantt', 'Gantt', 'Authoring, inline editing, F9 WASM schedule & Classic/Modern themes'],
    ['res', 'Resources', 'Overload histogram, inline capacity & 1-click WASM leveling'],
    ['reports', 'Reports', 'Executive Brief PDF, 2W/3W/4W Lookahead, S-Curve .xlsx & .xer/.xml/.csv'],
    ['checks', 'Checks (DCMA-14)', 'Live 14-point audit with click-to-focus offending activities'],
    ['dash', 'Dashboard', 'Live Forecast vs Baseline, Critical %, SPI/CPI & Float distribution'],
    ['timeline', 'Timeline', 'Interactive WBS phase & milestone swimlanes'],
    ['data', 'Data', 'Live editable Activities, Links, Resources & Calendars tables'],
    ['pipeline', 'Pipeline (F207)', 'Schedule inputs, engine runs, checks and report flow canvas'],
    ['progress', 'Weekly Progress (F218)', 'Advance Data Date, status active tasks & 2W/3W/6W field look-ahead'],
    ['whatif', 'Recovery & TIA (F219)', 'Sandboxed 4-lever recovery lab & Change Order Delay Impact (TIA)'],
  ],
  cmpColId: 'Activity ID',
  cmpColName: 'Activity Name',
  cmpColNow: 'Current Start / Finish',
  cmpColLev: 'Levelled Start / Finish',
  cmpColShift: 'Shift Delta',
  cmpColBars: 'Now vs Levelled',
  dcmaTitles: {
    1: 'Missing Logic',
    2: 'Leads (Negative Lag)',
    3: 'Lag Presence',
    4: 'Relationship Types (FS)',
    5: 'Hard Constraints',
    6: 'High Float (> 44d)',
    7: 'Negative Float',
    8: 'High Duration (> 44d)',
    9: 'Invalid Dates',
    10: 'Resources Assigned',
    11: 'Missed Tasks',
    12: 'Critical Path Test',
    13: 'Critical Path Length Index (CPLI)',
    14: 'Baseline Execution Index (BEI)',
  },
  dcmaSlugTitles: {
    'dcma-missing-logic': 'Missing Logic',
    'dcma-leads': 'Leads (Negative Lag)',
    'dcma-lags': 'Lag Presence',
    'dcma-rel-types': 'Relationship Types (FS)',
    'dcma-hard-constraints': 'Hard Constraints',
    'dcma-high-float': 'High Float (> 44d)',
    'dcma-negative-float': 'Negative Float',
    'dcma-high-duration': 'High Duration (> 44d)',
    'dcma-invalid-dates': 'Invalid Dates',
    'dcma-resources': 'Resources Assigned',
    'dcma-missed-tasks': 'Missed Tasks',
    'dcma-cpt': 'Critical Path Test',
    'dcma-cpli': 'Critical Path Length Index (CPLI)',
    'dcma-bei': 'Baseline Execution Index (BEI)',
  },
  homeTab: 'Home',
  wfBtn: 'Workflows ▾',
  wfMenuTitle: 'Guided Real-Work Workflows (1 Click Away)',
  wfOpenHome: 'Open Real-Work Home & Blueprints',
  homeHeroTitle: 'Guided Day-to-Day Real-Work Workflows',
  homeHeroSub: 'Start a real project from scratch, run weekly progress updates, test recovery levers, or export a boss-ready pack.',
  planFromScratch: 'Plan from Scratch',
  askSkedyQuick: 'Ask Skedy',
  bpSectionTitle: '4 Clean-Room Industry Starter Blueprints',
  bpCleanBadge: '100% Clean-Room · Real WBS, Calendars & Crew Bottlenecks',
  bpChallenge: 'Built-in real challenge:',
  bpOpen: 'Open Blueprint',
  bpCustomize: 'Customize in Wizard',
  bpPhasesWord: 'phases',
  wizTitle: 'Plan & Baseline from Scratch Wizard',
  wizClose: 'Close Wizard',
  wizSource: 'Starter Blueprint or Scratch',
  wizScratchOpt: 'Custom 3-Phase Schedule from Scratch',
  wizProjName: 'Project Name',
  wizStart: 'Project Start Date',
  wizTarget: 'Target Finish Date',
  wizDefaultCal: 'Default Working Calendar',
  wizCalHint: 'Per-phase overrides supported below & in Gantt',
  wizPreview: 'Live CPM Preview',
  wizPhaseCals: 'Per-Phase Calendar Overrides',
  wizCrewCaps: 'Crew / Equipment Daily Limits',
  wizVerifyLock: 'Verify CPM & Lock Baseline',
  wizCancel: 'Cancel',
  wizOnTarget: 'On target',
  wizCritLbl: 'critical',
  wizOverLbl: 'overloads',
  wizLockedMsg: 'Baseline locked via live CPM',
  snapTitle: 'Persisted Snapshot Checkpoints',
  snapEmpty: 'Save a snapshot to keep a reload-safe checkpoint in localStorage.',
  snapSaveNow: 'Save Checkpoint',
  snapRestore: 'Restore',
  snapRestoredMsg: 'Restored snapshot:',
  calAria: 'Working Calendar',
  calPrefix: 'Cal:',
  calUpdatedMsg: 'Calendar updated:',
  crewAlertLabel: 'Bottleneck Alert:',
  crewNoAlert: 'All crews and equipment are within calendar-week limits.',
  crewMitCompare: 'Mitigation Trade-Off: Add Crew vs Level Schedule (WASM)',
  crewOptA: 'Option A — Add Crew Capacity',
  crewOptB: 'Option B — Level Schedule (Rust/WASM)',
  crewPreviewBtn: 'Preview Levelled Schedule',
  crewApplyLevel: 'Apply Levelled',
  crewDiscardLevel: 'Discard Preview',
  crewUndoLast: 'Undo',
  crewOpenDiff: 'Open Now ↔ Levelled',
  crewAppliedMsg: 'Crew capacity updated',
  crewLeveledMsg: 'Levelled schedule applied',
  statusPackTitle: '1-Page Boss / Client Weekly Status Pack',
  statusCopyExcel: 'Copy for Excel',
  statusCopiedMsg: 'Status Pack copied (TSV for Excel / Email)',
  statusTopRisks: 'Top 3 Critical Risks & Delays',
  statusNoRisks: 'No critical slips or crew overloads detected.',
  statusMilestones: 'Key Milestones Variance',
  statusLa3w: '3-Week Field Look-Ahead Excerpt',
  statusSCurve: 'S-Curve Snapshot (Planned vs Earned %)',
  statusPlanned: 'Planned',
  statusEarned: 'Earned',
  colMilestone: 'Milestone',
  colBaseline: 'Baseline',
  colForecast: 'Forecast',
  colVar: 'Variance',
  askSkedyF217: 'Ask Skedy (F217)',
  openPlaybooksF206: 'Playbooks (F206)',
  skedyBridgeHint: 'Launches F217 Schedule Chat pre-loaded with this project & matching F206 playbook.',
  tabProgress: 'Progress (F218)',
  tabWhatIf: 'Recovery & TIA (F219)',
  ganttDdPlus7: '+7d DD',
  skedyCadenceHead: 'Planner Cadences (Daily · Weekly · Monthly)',
  whatsNewBtn: "What's New",
  warpAskPh: 'Ask Skedy… type # for activity/WBS/resource or @ for specialist/scenario/run',
  warpParallelBtn: 'Parallel: @risk-analyst + @optimiser',
  warpParallelPrompt: '@risk-analyst @optimiser assess schedule risks and level resource overloads',
  warpClearThread: 'Clear',
  warpThreadSaved: 'Thread saved',
  warpColActivity: 'Activity',
  warpColWbs: 'WBS',
  warpColResource: 'Resource',
  warpComparePrompt: 'Compare scenarios: 5 days delay vs 3 days recovery',
  warpStepSnap: 'Snapshot baseline schedule',
  warpStepCloneMany: 'Clone schedule snapshots',
  warpStepCloneOne: 'Clone schedule snapshot',
  warpStepDispatch: 'Dispatch specialists concurrently',
  warpStepRunMany: 'Run specialists concurrently',
  warpStepUnified: 'Build unified diff review',
  warpStepResolve: 'Resolve context pills',
  warpStepLocal: 'Run local analysis',
};

export const scenarioLabels = {
  series: 'Series',
  samples: ' Monte Carlo samples · Planned duration (days) · P50 ',
  board: 'Scenario comparison',
  heading: 'Skedy / Scenario comparison',
  back: 'Back to work area',
  check: 'Checking cutoffs and running simulations…',
  complete: ' complete · Actual cost: ',
  baseline: ' (first available CPM finish)',
  chance: ' · on time',
  noForecast: 'No forecast available',
  fork: 'Save as scenario',
  closed: 'No remaining work to vary. Open an earlier update to test alternatives.',
  review: 'Suggested review · ',
  experimental: ' · Experimental policy',
  stress: 'Test +10 / −5 working days',
  exportRun: 'Export run JSON',
  history: 'Success probability by schedule data date',
  missing: 'Unavailable: ',
  echo: 'Skedy · See comparison in the main pane',
  running: 'Running local comparison…',
  compare: 'Compare scenarios',
  source: 'Source evidence · Spider Project (.sprj)',
  trends: 'Native success probability trends',
  open: 'Open update',
  date: 'Data date',
  target: ' · Target: ',
};
