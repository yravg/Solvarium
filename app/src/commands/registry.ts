import type {
  CommandAppLike,
  CommandCategory,
  CommandContext,
  CommandDef,
  CommandSearchMatch,
} from './types.ts';

export const COMMAND_CATEGORIES: CommandCategory[] = [
  'Navigation',
  'File',
  'Scheduling',
  'Analysis',
  'Scenarios',
  'Blueprints',
  'Drive',
  'Coordinate',
  'Gantt',
  'Settings',
];

const RECENT_STORAGE_KEY = 'solv.cmdPalette.recent.v1';
const MAX_RECENT = 10;

function emitEvent(name: string, detail?: Record<string, unknown>): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
  }
}

function goTab(ctx: CommandContext, tab: string, sub?: string, simpleKind?: string): void {
  if (ctx.mode === 'simple' && simpleKind && ctx.app && typeof ctx.app.simpleOpen === 'function') {
    ctx.app.simpleOpen(simpleKind, 'command-palette');
    return;
  }
  ctx.setTab(tab, sub);
}

function openF(ctx: CommandContext, fid: string, fallbackTab?: string, fallbackSub?: string): void {
  if (ctx.app && typeof ctx.app.wsOpen === 'function' && (!ctx.app.wsFeature || ctx.app.wsFeature(fid))) {
    ctx.app.wsOpen(fid);
    return;
  }
  if (fallbackTab) {
    ctx.setTab(fallbackTab, fallbackSub);
    return;
  }
  ctx.openScreen(fid);
}

function navScreen(
  id: string,
  screenId: string,
  title: string,
  aliases: string[],
  shortcut?: string,
  category: CommandCategory = 'Navigation',
  fallbackTab?: string,
  fallbackSub?: string,
): CommandDef {
  return {
    id,
    title,
    category,
    shortcut,
    screenId,
    legacyId: 'open:' + screenId,
    aliases: [screenId, screenId.toLowerCase(), ...aliases],
    execute: (ctx) => openF(ctx, screenId, fallbackTab, fallbackSub),
  };
}

export const COMMAND_REGISTRY: CommandDef[] = [
  {
    id: 'nav:home',
    title: 'Go to Home & Projects',
    category: 'Navigation',
    shortcut: 'Alt+H',
    aliases: ['Start Page', 'Projects Home', 'EPS Home', 'P6 Projects', 'MSP Backstage', 'Spider Workspace'],
    execute: (ctx) => goTab(ctx, 'home', undefined, 'home'),
  },
  {
    id: 'nav:gantt',
    title: 'Open Gantt Chart',
    category: 'Navigation',
    shortcut: 'Alt+1',
    aliases: ['Bar Chart', 'Activities View', 'P6 Activities', 'MSP Gantt Chart', 'Spider Activity Gantt'],
    execute: (ctx) => goTab(ctx, 'gantt', undefined, 'gantt'),
  },
  {
    id: 'nav:data',
    title: 'Open Data Table',
    category: 'Navigation',
    shortcut: 'Alt+2',
    aliases: ['Activity Table', 'Task Sheet', 'P6 Activity Table', 'MSP Task Sheet', 'Spider Activity Table'],
    execute: (ctx) => goTab(ctx, 'data', undefined, 'data'),
  },
  {
    id: 'nav:dashboard',
    title: 'Open Executive Dashboard',
    category: 'Navigation',
    shortcut: 'Alt+3',
    aliases: ['KPI Dashboard', 'Project Summary', 'P6 Dashboard', 'MSP Project Overview', 'Spider Summary'],
    execute: (ctx) => goTab(ctx, 'dash', undefined, 'dash'),
  },
  {
    id: 'nav:projects',
    title: 'Open Projects Gallery',
    category: 'Navigation',
    aliases: ['Project List', 'Open Project', 'P6 EPS Projects', 'MSP Open', 'Spider Project Archive'],
    execute: (ctx) => goTab(ctx, 'projects', 'home', 'home'),
  },
  navScreen('screen:F01', 'F01', 'Activity Properties (F01)', ['Task Information', 'Activity Details', 'P6 Activity Details', 'MSP Task Information', 'Spider Activity Form'], 'Enter'),
  navScreen('screen:F06', 'F06', 'Float & Criticality Diagnostics (F06)', ['Total Float', 'Free Float', 'Superfloat', 'P6 Float', 'MSP Slack', 'Spider Float Table'], undefined, 'Analysis'),
  navScreen('screen:F07', 'F07', 'Gantt Layout & Bars (F07)', ['Bar Styles', 'Bars Setup', 'P6 Bars', 'MSP Bar Styles', 'Spider Gantt Setup'], undefined, 'Gantt'),
  navScreen('screen:F08', 'F08', 'Calendars & Workweeks (F08)', ['Working Time', 'Shift Calendar', 'P6 Calendars', 'MSP Change Working Time', 'Spider Calendars'], undefined, 'Scheduling'),
  navScreen('screen:F10', 'F10', 'Calculation Log & Schedule Report (F10)', ['Schedule Log', 'F9 Log', 'P6 Schedule Log', 'MSP Schedule Report', 'Spider Calculation Protocol'], undefined, 'Scheduling'),
  navScreen('screen:F12', 'F12', 'Export Schedule Package (F12)', ['Export XER', 'Export XML', 'Export SLV', 'P6 Export', 'MSP Save As XML', 'Spider Export'], 'Ctrl+Shift+E', 'File'),
  navScreen('screen:F14', 'F14', 'Schedule Print & Reports Setup (F14)', ['Page Setup', 'Print Preview', 'P6 Print Setup', 'MSP Print', 'Spider Print Layout'], 'Ctrl+P', 'File'),
  navScreen('screen:F15', 'F15', 'Resource Dictionary & Table (F15)', ['Resource Sheet', 'Crew List', 'P6 Resources', 'MSP Resource Sheet', 'Spider Resources Table'], undefined, 'Navigation'),
  navScreen('screen:F16', 'F16', 'Import Schedule File (F16)', ['Import XER', 'Import XML', 'Import MPP', 'Import SPRJ', 'P6 Import', 'MSP Open XML', 'Spider Import'], 'Ctrl+O', 'File'),
  navScreen('screen:F17', 'F17', 'Resource Leveling & Profile (F17)', ['Level Resources', 'Resource Usage Profile', 'P6 Level Resources', 'MSP Level All', 'Spider Resource Scheduling'], 'Shift+F9', 'Scheduling'),
  navScreen('screen:F18', 'F18', 'Leveling Rules & Priorities (F18)', ['Leveling Options', 'Priority Rules', 'P6 Leveling Priorities', 'MSP Leveling Options', 'Spider Optimization Rules'], undefined, 'Scheduling'),
  navScreen('screen:F21', 'F21', 'WBS & Phases Structure (F21)', ['Work Breakdown Structure', 'Outline', 'P6 WBS', 'MSP Summary Tasks', 'Spider Phases'], undefined, 'Navigation'),
  navScreen('screen:F24', 'F24', 'Filters & Group/Sort (F24)', ['Activity Filter', 'Custom Filter', 'P6 Filters', 'MSP AutoFilter', 'Spider Filters'], 'Ctrl+Shift+F', 'Gantt'),
  navScreen('screen:F28', 'F28', 'Hotkeys & Keyboard Shortcuts (F28)', ['Shortcut Sheet', 'Keymap', 'P6 Hotkeys', 'MSP Shortcuts', 'Spider Hotkeys'], '?', 'Settings'),
  navScreen('screen:F34', 'F34', 'Progress & Status Update (F34)', ['Update Progress', 'Actuals', 'Apply Actuals', 'P6 Apply Actuals', 'MSP Update Project', 'Spider Performance Accounting'], undefined, 'Scheduling'),
  navScreen('screen:F40', 'F40', 'Bar Colors & Gantt Palette (F40)', ['Color Scheme', 'Gantt Theme', 'P6 Bar Colors', 'MSP Text Styles', 'Spider Palette'], undefined, 'Gantt'),
  navScreen('screen:F44', 'F44', 'Multi-Resource Optimization (F44)', ['Resource Optimization', 'RCPSP', 'P6 Resource Optimization', 'MSP Resource Leveling', 'Spider Resource Optimization'], undefined, 'Scheduling'),
  navScreen('screen:F47', 'F47', 'Activity Codes & Categorization (F47)', ['Activity Codes', 'Outline Codes', 'P6 Activity Codes', 'MSP Custom Outline Codes', 'Spider User Codes'], undefined, 'Navigation'),
  navScreen('screen:F53', 'F53', 'Trace Logic & Driving Predecessors (F53)', ['Why Started Here', 'Driving Relationships', 'P6 Trace Logic', 'MSP Task Path', 'Spider Driving Links'], undefined, 'Analysis'),
  navScreen('screen:F55', 'F55', 'Resource Histograms & S-Curves (F55)', ['Usage Graph', 'Manpower Curve', 'P6 Resource Usage Profile', 'MSP Resource Graph', 'Spider Resource Diagrams'], undefined, 'Analysis'),
  navScreen('screen:F56', 'F56', 'Appearance & Dark/Light Theme (F56)', ['Theme', 'Dark Mode', 'Light Mode', 'Display Density', 'UI Theme'], undefined, 'Settings'),
  navScreen('screen:F70', 'F70', 'Script Console & Command Reference (F70)', ['Automation Console', 'Macro', 'P6 SDK', 'MSP VBA', 'Spider Script'], undefined, 'Settings'),
  navScreen('screen:F72', 'F72', 'Line of Balance / Time-Location (F72)', ['Linear Schedule', 'March Chart', 'Tilos', 'Time Distance Diagram', 'Spider Line of Balance'], undefined, 'Analysis'),
  navScreen('screen:F73', 'F73', 'Cost, Cashflow & Payments (F73)', ['Cost Loading', 'Cash Flow', 'Expenses', 'P6 Expenses', 'MSP Cost Table', 'Spider Cost Components'], undefined, 'Analysis'),
  navScreen('screen:F80', 'F80', 'Scenario Comparison & What-If (F80)', ['Reflections', 'What-If Analysis', 'P6 Reflections', 'MSP Interim Plans', 'Spider Version Comparison'], undefined, 'Scenarios'),
  navScreen('screen:F85', 'F85', 'Portfolio & Multi-Project View (F85)', ['Program View', 'Master Schedule', 'P6 Portfolios', 'MSP Master Project', 'Spider Portfolio'], undefined, 'Navigation'),
  navScreen('screen:F90', 'F90', 'Plan Lab & Capability Explorer (F90)', ['Feature Lab', 'Scheduling Tools', 'Solvarium Lab'], undefined, 'Navigation'),
  navScreen('screen:F171', 'F171', 'Add-ins & Extensions (F171)', ['Plugins', 'Mods', 'SolvaMods', 'MSP Add-ins'], undefined, 'Settings'),
  navScreen('screen:F173', 'F173', 'MCP & CLI Integration (F173)', ['Model Context Protocol', 'Claude Desktop MCP', 'CLI Tools', 'API Bridge'], undefined, 'Settings'),
  navScreen('screen:F174', 'F174', 'Community & Templates (F174)', ['Schedule Forum', 'Shared Templates', 'Planner Community'], undefined, 'Navigation'),
  navScreen('screen:F189', 'F189', 'Contract, Claims & EoT Register (F189)', ['Extension of Time', 'Delay Claims', 'Forensic Contract', 'AACE 29R-03'], undefined, 'Analysis'),
  navScreen('screen:F192', 'F192', 'Schedule Optimizer & RCPSP Solver (F192)', ['Optimize Schedule', 'Crash Schedule', 'ALICE Optimize', 'Spider Resource Optimization'], undefined, 'Analysis'),
  navScreen('screen:F201', 'F201', 'Tutorials & Learning Guides (F201)', ['Video Guides', 'Training', 'Onboarding'], undefined, 'Navigation'),
  navScreen('screen:F204', 'F204', 'Feedback Inbox (F204)', ['Send Feedback', 'Bug Report', 'Feature Request'], undefined, 'Settings'),
  navScreen('screen:F205', 'F205', 'People & Access Control (F205)', ['Team Members', 'Roles', 'Permissions', 'RBAC'], undefined, 'Settings'),
  navScreen('screen:F206', 'F206', 'AI Playbooks & Schedule Checks (F206)', ['Skills', 'Automated Audit', 'Health Playbooks'], undefined, 'Analysis'),
  navScreen('screen:F207', 'F207', 'Schedule Pipeline & Automation (F207)', ['Workflow Pipeline', 'Batch Jobs'], undefined, 'Scheduling'),
  navScreen('screen:F208', 'F208', 'Now vs Levelled Comparison (F208)', ['Compare Leveling', 'Pre-Level vs Post-Level', 'P6 Leveling Compare'], undefined, 'Scheduling'),
  navScreen('screen:F209', 'F209', 'Baselines Manager (F209)', ['Maintain Baselines', 'Assign Baselines', 'P6 Maintain Baselines', 'MSP Set Baseline', 'Spider Baseline Version'], undefined, 'Scheduling'),
  navScreen('screen:F210', 'F210', 'Resource Curves & Financial Periods (F210)', ['Distribution Curves', 'Bell Curve', 'P6 Resource Curves', 'MSP Work Contours', 'Spider Spread Profiles'], undefined, 'Scheduling'),
  navScreen('screen:F211', 'F211', 'Global Change Batch Editor (F211)', ['Bulk Edit', 'Find and Replace', 'P6 Global Change', 'MSP Fill Down', 'Spider Formulas'], undefined, 'Scheduling'),
  navScreen('screen:F212', 'F212', 'Scale & Engine Benchmarks (F212)', ['Performance Test', '10k Activities', '35k ScaleArena', 'Rust WASM Benchmark'], undefined, 'Analysis'),
  navScreen('screen:F213', 'F213', 'Enterprise & Shared Dictionaries (F213)', ['Global Calendars', 'Enterprise Resources', 'P6 Enterprise Data', 'Spider Reference Books'], undefined, 'Settings'),
  navScreen('screen:F214', 'F214', 'EPS & Multi-Project Workspace (F214)', ['Enterprise Project Structure', 'P6 EPS', 'MSP Subprojects', 'Spider Multi-Project'], undefined, 'Navigation'),
  navScreen('screen:F215', 'F215', 'AI & Agents Hub (F215)', ['AI Specialists', 'Agent Roster', 'Skedy Hub'], undefined, 'Settings'),
  navScreen('screen:F216', 'F216', 'Check Setup Doctor (F216)', ['System Diagnostics', 'WASM Health', 'Provider Doctor'], undefined, 'Settings'),
  navScreen('screen:F217', 'F217', 'Schedule Chat — Ask Skedy (F217)', ['AI Assistant', 'Copilot', 'Schedule Chat', 'Skedy'], 'F8', 'Analysis'),
  navScreen('screen:F218', 'F218', 'Weekly Progress Update & Look-Ahead (F218)', ['Site Progress', '3-Week Lookahead', 'P6 Progress Spotlight', 'MSP Status Date Update', 'Spider Progress Period'], undefined, 'Scheduling'),
  navScreen('screen:F219', 'F219', 'Recovery Lab & Simple TIA (F219)', ['Schedule Recovery', 'Fast Track', 'Crash Recovery', 'Mitigation Plan'], undefined, 'Analysis'),
  navScreen('screen:F220', 'F220', 'How-to Center & Planner Guide (F220)', ['User Guide', 'Documentation', 'Help Center', 'P6 to Solvarium Guide'], 'F1', 'Settings'),
  navScreen('screen:F221', 'F221', 'Practice Lessons — Learn Mode (F221)', ['Interactive Lessons', 'Sandbox Training', 'CPM Tutorial'], undefined, 'Settings'),
  navScreen('screen:U01', 'U01', 'Project Window & Explorer (U01)', ['Project Navigator', 'Open Windows', 'P6 Project Directory', 'Spider Project Window'], 'F2', 'Navigation'),
  navScreen('screen:U04', 'U04', 'Floating Activity Inspector (U04)', ['Activity Inspector', 'Properties Pane', 'P6 Bottom Layout', 'MSP Task Form'], 'Alt+I', 'Navigation'),
  {
    id: 'file:import',
    title: 'Import Schedule (XER / XML / MPP / SPRJ / XLSX / CSV)',
    category: 'File',
    shortcut: 'Ctrl+I',
    aliases: ['Open File', 'Load XER', 'Primavera XER', 'MS Project XML', 'MSP MPP', 'Spider SPRJ', 'Excel Import'],
    execute: (ctx) => {
      emitEvent('ops-open-import');
      openF(ctx, 'F16');
    },
  },
  {
    id: 'file:export-xer',
    title: 'Export Primavera P6 XER',
    category: 'File',
    aliases: ['Save XER', 'P6 Export XER', 'Primavera Exchange'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.onExport === 'function') ctx.app.onExport('xer');
      else openF(ctx, 'F12');
    },
  },
  {
    id: 'file:export-msp',
    title: 'Export MS Project XML (MSPDI)',
    category: 'File',
    aliases: ['MSP Export', 'Save MSPDI', 'Microsoft Project XML'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.onExport === 'function') ctx.app.onExport('mspdi');
      else openF(ctx, 'F12');
    },
  },
  {
    id: 'file:export-slv',
    title: 'Export Universal Solvarium (.slv)',
    category: 'File',
    aliases: ['Save SLV', 'SLV1 Archive', 'Lossless Backup', 'Project Package'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.onExport === 'function') ctx.app.onExport('slv');
      else openF(ctx, 'F12');
    },
  },
  {
    id: 'file:export-xlsx',
    title: 'Export Excel Workbook (.xlsx)',
    category: 'File',
    aliases: ['Export Spreadsheet', 'Excel Schedule', 'P6 Export Excel', 'MSP Export Excel', 'Spider Excel'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.onExport === 'function') ctx.app.onExport('xlsx');
      else openF(ctx, 'F12');
    },
  },
  {
    id: 'file:save-version',
    title: 'Save Schedule Snapshot / Version',
    category: 'File',
    shortcut: 'Ctrl+S',
    legacyId: 'save-version',
    aliases: ['Commit Revision', 'Create Cutoff', 'P6 Save Baseline', 'MSP Save Interim', 'Spider Save Version'],
    execute: (ctx) => {
      emitEvent('ops-save-version');
      ctx.toast('Snapshot save triggered');
    },
  },
  {
    id: 'file:undo',
    title: 'Undo Last Schedule Edit',
    category: 'File',
    shortcut: 'Ctrl+Z',
    legacyId: 'undo',
    aliases: ['Revert Edit', 'P6 Undo', 'MSP Undo', 'Spider Undo'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.undo === 'function') ctx.app.undo();
    },
  },
  {
    id: 'file:redo',
    title: 'Redo Schedule Edit',
    category: 'File',
    shortcut: 'Ctrl+Y',
    legacyId: 'redo',
    aliases: ['Repeat Edit', 'P6 Redo', 'MSP Redo', 'Spider Redo'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.redo === 'function') ctx.app.redo();
    },
  },
  {
    id: 'sched:cpm',
    title: 'Schedule Project — Run CPM (F9)',
    category: 'Scheduling',
    shortcut: 'F9',
    legacyId: 'cpm',
    aliases: ['Calculate Schedule', 'Recalculate', 'Forward Backward Pass', 'P6 Schedule F9', 'MSP Calculate Project', 'Spider Time Schedule'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.runCpm === 'function') {
        ctx.app.runCpm();
      } else if (ctx.app && typeof ctx.app.solveCpm === 'function') {
        ctx.app.solveCpm();
      } else {
        emitEvent('ops-run-f9');
      }
      ctx.toast('CPM schedule calculated (F9)');
    },
  },
  {
    id: 'sched:level',
    title: 'Level Resources',
    category: 'Scheduling',
    shortcut: 'Shift+F9',
    legacyId: 'level',
    aliases: ['Resource Leveling', 'Resolve Overallocations', 'P6 Level Resources', 'MSP Level All', 'Spider Resource-Constrained Schedule'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.level === 'function') ctx.app.level();
      else openF(ctx, 'F17');
    },
  },
  {
    id: 'sched:baselines',
    title: 'Manage & Assign Baselines',
    category: 'Scheduling',
    aliases: ['Set Baseline', 'Baseline Variance', 'P6 Maintain Baselines', 'MSP Set Baseline', 'Spider Baseline Comparison'],
    execute: (ctx) => openF(ctx, 'F209'),
  },
  {
    id: 'sched:advance-dd',
    title: 'Advance Data Date (+7 Days)',
    category: 'Scheduling',
    aliases: ['Move Status Date', 'Weekly Data Date', 'P6 Data Date', 'MSP Status Date', 'Spider Update Date'],
    execute: (ctx) => {
      emitEvent('ops-advance-dd', { days: 7 });
      ctx.toast('Advanced data date by +7 days');
    },
  },
  {
    id: 'sched:add-activity',
    title: 'Add New Activity',
    category: 'Scheduling',
    shortcut: 'Insert',
    aliases: ['Insert Task', 'New Task', 'P6 Add Activity', 'MSP Insert Task', 'Spider Create Activity'],
    execute: (ctx) => {
      emitEvent('ops-add-activity');
      goTab(ctx, 'gantt', undefined, 'gantt');
    },
  },
  {
    id: 'sched:add-milestone',
    title: 'Add New Milestone',
    category: 'Scheduling',
    aliases: ['Insert Milestone', 'Zero Duration', 'P6 Finish Milestone', 'MSP Insert Milestone', 'Spider Milestone'],
    execute: (ctx) => {
      emitEvent('ops-add-milestone');
      goTab(ctx, 'gantt', undefined, 'gantt');
    },
  },
  {
    id: 'sched:lookahead',
    title: 'Open 3-Week Look-Ahead',
    category: 'Scheduling',
    aliases: ['Lookahead Filter', 'Short Interval Plan', 'P6 Progress Spotlight', 'MSP Date Range Filter', 'Spider Work Period'],
    execute: (ctx) => openF(ctx, 'F218', 'gantt'),
  },
  {
    id: 'sched:simple-mode',
    title: 'Switch to Simple Planner Mode',
    category: 'Scheduling',
    aliases: ['Simple Mode', 'Clean Workspace', 'Quick Planner View'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.simpleToggle === 'function') ctx.app.simpleToggle(true);
      else emitEvent('ops-simple-mode', { on: true });
    },
  },
  {
    id: 'sched:full-mode',
    title: 'Switch to Full P6/Spider Workspace Mode',
    category: 'Scheduling',
    aliases: ['Full Mode', 'Classic P6 Mode', 'Pro Workspace', 'Desktop Shell'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.simpleToggle === 'function') ctx.app.simpleToggle(false);
      else if (ctx.app && typeof ctx.app.simpleOpenFull === 'function') ctx.app.simpleOpenFull('gantt');
      else emitEvent('ops-simple-mode', { on: false });
    },
  },
  {
    id: 'analysis:float-paths',
    title: 'Multiple Float Paths (Path 1, 2, 3...)',
    category: 'Analysis',
    shortcut: 'Alt+Shift+P',
    aliases: ['Longest Path', 'Near-Critical Paths', 'Driving Chain', 'Subcritical Path', 'P6 Multiple Float Paths', 'MSP Task Path', 'Spider Critical Structure'],
    execute: (ctx) => ctx.openFloatPaths(),
  },
  {
    id: 'analysis:dcma',
    title: 'DCMA 14-Point Schedule Health Check',
    category: 'Analysis',
    aliases: ['Schedule Quality', 'DCMA 14', 'Health Check', 'Acumen Fuse', 'P6 Schedule Check', 'MSP Schedule Inspector', 'Spider Logic Check'],
    execute: (ctx) => goTab(ctx, 'assurance', 'quality', 'checks'),
  },
  {
    id: 'analysis:scorecard',
    title: 'Schedule Health Scorecard',
    category: 'Analysis',
    aliases: ['Quality Score', 'Schedule Grade', 'DCMA Scorecard', 'Fuse Score'],
    execute: (ctx) => goTab(ctx, 'assurance', 'scorecard', 'checks'),
  },
  {
    id: 'analysis:parity',
    title: 'P6 Date Parity Check',
    category: 'Analysis',
    aliases: ['Primavera Parity', 'Compare P6 Dates', 'XER Verification', 'Spider Parity'],
    execute: (ctx) => goTab(ctx, 'assurance', 'parity', 'checks'),
  },
  {
    id: 'analysis:risk',
    title: 'Monte Carlo Schedule Risk Simulation',
    category: 'Analysis',
    aliases: ['P50 P80 P90', 'Probabilistic Risk', 'PERT', 'PRA', 'Primavera Risk Analysis', 'Acumen Risk', 'Spider Monte Carlo'],
    execute: (ctx) => goTab(ctx, 'risk', 'results', 'whatif'),
  },
  {
    id: 'analysis:risk-paths',
    title: 'Probabilistic Criticality & Merge Bias Paths',
    category: 'Analysis',
    aliases: ['Criticality Index', 'Merge Bias', 'Near Critical Risk', 'Sensitivity Tornado'],
    execute: (ctx) => goTab(ctx, 'risk', 'paths', 'whatif'),
  },
  {
    id: 'analysis:eva',
    title: 'Earned Value Analysis (EVA / SPI / CPI)',
    category: 'Analysis',
    aliases: ['EVM', 'BCWS BCWP ACWP', 'Schedule Performance Index', 'P6 Earned Value', 'MSP Earned Value', 'Spider Earned Value'],
    execute: (ctx) => goTab(ctx, 'assurance', 'metrics', 'reports'),
  },
  {
    id: 'analysis:optimize',
    title: 'Time-Cost Optimization & Crashing',
    category: 'Analysis',
    aliases: ['Crash Schedule', 'Pareto Front', 'Cost-Time Tradeoff', 'Accelerate Finish'],
    execute: (ctx) => goTab(ctx, 'timecost', 'crash', 'whatif'),
  },
  {
    id: 'analysis:vbp',
    title: 'Value-Based Planning & Critical Path Drag',
    category: 'Analysis',
    aliases: ['Drag Cost', 'Critical Path Drag', 'VBP', 'Devaux Drag', 'Superfloat'],
    execute: (ctx) => goTab(ctx, 'drag', undefined, 'whatif'),
  },
  {
    id: 'analysis:forensics-compare',
    title: 'Forensic Schedule Compare (AACE 29R-03)',
    category: 'Analysis',
    aliases: ['Claim Digger', 'Schedule Comparison', 'P6 Visualizer Compare', 'MSP Compare Projects', 'Spider Version Diff'],
    execute: (ctx) => goTab(ctx, 'forensics', 'compare', 'compare'),
  },
  {
    id: 'analysis:tia',
    title: 'Time Impact Analysis (TIA)',
    category: 'Analysis',
    aliases: ['Fragnet', 'Delay Impact', 'MIP 3.6', 'MIP 3.7', 'EoT Delay Analysis'],
    execute: (ctx) => goTab(ctx, 'forensics', 'tia', 'whatif'),
  },
  {
    id: 'analysis:logic-repair',
    title: 'Open Ends & Logic Repair Check',
    category: 'Analysis',
    aliases: ['Dangling Activities', 'Missing Predecessors', 'Missing Successors', 'P6 Open Ends', 'MSP Unlinked Tasks'],
    execute: (ctx) => goTab(ctx, 'assurance', 'cleanse', 'checks'),
  },
  {
    id: 'analysis:reports',
    title: 'Executive Status Reports & Pack',
    category: 'Analysis',
    aliases: ['Monthly Report', 'RAG Status', 'S-Curve Pack', 'P6 Reports', 'MSP Visual Reports', 'Spider Reports'],
    execute: (ctx) => goTab(ctx, 'reports', 'reports', 'reports'),
  },
  {
    id: 'scenarios:workbench',
    title: 'Open Scenarios & What-If Workbench',
    category: 'Scenarios',
    aliases: ['Scenario Matrix', 'Compare Alternatives', 'P6 Reflections', 'MSP What-If', 'Spider Alternative Scenarios'],
    execute: (ctx) => {
      if (ctx.mode === 'simple') goTab(ctx, 'gantt', undefined, 'whatif');
      else openF(ctx, 'F80');
    },
  },
  {
    id: 'scenarios:fork',
    title: 'Fork New What-If Scenario',
    category: 'Scenarios',
    aliases: ['Clone Schedule', 'Create Reflection', 'Branch Plan', 'P6 Create Reflection'],
    execute: (ctx) => {
      emitEvent('ops-fork-scenario');
      openF(ctx, 'F80');
    },
  },
  {
    id: 'scenarios:compare',
    title: 'Compare Active Scenario vs Baseline',
    category: 'Scenarios',
    aliases: ['Variance Comparison', 'Baseline Diff', 'P6 Baseline Comparison', 'MSP Tracking Gantt'],
    execute: (ctx) => goTab(ctx, 'forensics', 'compare', 'compare'),
  },
  {
    id: 'blueprints:epci',
    title: 'Load Blueprint: EPCI Offshore T&I Campaign',
    category: 'Blueprints',
    aliases: ['Offshore Template', 'Jacket Topside', 'Marine Installation', 'EPCI Blueprint'],
    execute: (ctx) => {
      emitEvent('ops-load-blueprint', { id: 'epci-ti' });
      ctx.toast('Blueprint requested: EPCI Offshore T&I');
    },
  },
  {
    id: 'blueprints:meupredio',
    title: 'Load Blueprint: MeuPredio Building Fit-Out',
    category: 'Blueprints',
    aliases: ['Construction Template', 'Commercial Building', 'Fitout Schedule', 'High-Rise Template'],
    execute: (ctx) => {
      emitEvent('ops-load-blueprint', { id: 'meupredio-fitout' });
      ctx.toast('Blueprint requested: MeuPredio Fit-Out');
    },
  },
  {
    id: 'blueprints:turnaround',
    title: 'Load Blueprint: Plant Turnaround / Shutdown',
    category: 'Blueprints',
    aliases: ['TAR Schedule', 'Refinery Outage', 'Maintenance Shutdown', 'Shutdown Template'],
    execute: (ctx) => {
      emitEvent('ops-load-blueprint', { id: 'plant-turnaround' });
      ctx.toast('Blueprint requested: Plant Turnaround');
    },
  },
  {
    id: 'blueprints:erp',
    title: 'Load Blueprint: Enterprise ERP Go-Live',
    category: 'Blueprints',
    aliases: ['IT Program', 'Software Rollout', 'Cutover Plan', 'ERP Template'],
    execute: (ctx) => {
      emitEvent('ops-load-blueprint', { id: 'erp-golive' });
      ctx.toast('Blueprint requested: Enterprise ERP Go-Live');
    },
  },
  {
    id: 'drive:open',
    title: 'Open Solvarium Drive & Project Files',
    category: 'Drive',
    aliases: ['Document Vault', 'Schedule Repository', 'Recent Exports', 'Attachments Drive'],
    execute: (ctx) => {
      emitEvent('ops-open-drive');
      if (ctx.mode !== 'simple') goTab(ctx, 'projects', 'home');
    },
  },
  {
    id: 'drive:exports',
    title: 'View Recent Schedule Exports',
    category: 'Drive',
    aliases: ['Download History', 'Exported Packs', 'PDF History'],
    execute: (ctx) => {
      emitEvent('ops-open-recent-exports');
      goTab(ctx, 'reports', 'reports', 'reports');
    },
  },
  {
    id: 'coord:desk',
    title: 'Open Contractor Coordination Desk',
    category: 'Coordinate',
    aliases: ['Subcontractor Updates', 'Time Location Clash', 'Workfront Coordination', 'Field Submissions'],
    execute: (ctx) => {
      emitEvent('ops-open-coordinate');
      if (ctx.mode !== 'simple') goTab(ctx, 'teamchat');
    },
  },
  {
    id: 'coord:team',
    title: 'Open Team & Collaboration Feed',
    category: 'Coordinate',
    aliases: ['Comments', 'Review Decisions', 'Team Chat', 'Activity Feed'],
    execute: (ctx) => goTab(ctx, 'teamchat', undefined, 'home'),
  },
  {
    id: 'gantt:split-task',
    title: 'Split Selected Activity into Segments',
    category: 'Gantt',
    shortcut: 'Alt+Shift+S',
    aliases: ['Split Task', 'Interrupt Activity', 'Insert Gap', 'MSP Split Task', 'P6 Suspend Resume', 'Spider Split Activity', 'Non-Contiguous Bar'],
    execute: (ctx) => {
      emitEvent('ops-split-task', { id: ctx.selectedIds[0] || null });
    },
  },
  {
    id: 'gantt:join-task',
    title: 'Join Split Activity Segments',
    category: 'Gantt',
    aliases: ['Merge Split', 'Remove Split Gap', 'Unsplit Task', 'MSP Rejoin Task', 'P6 Clear Suspend', 'Spider Merge Splits'],
    execute: (ctx) => {
      emitEvent('ops-join-task', { id: ctx.selectedIds[0] || null });
    },
  },
  {
    id: 'gantt:critical-filter',
    title: 'Toggle Critical Path Only Filter',
    category: 'Gantt',
    aliases: ['Show Critical Tasks', 'Zero Float Filter', 'P6 Critical Filter', 'MSP Critical Tasks', 'Spider Critical Filter'],
    execute: (ctx) => {
      emitEvent('ops-filter-critical');
      goTab(ctx, 'gantt', undefined, 'gantt');
    },
  },
  {
    id: 'gantt:zoom-fit',
    title: 'Zoom Gantt to Fit Whole Project',
    category: 'Gantt',
    aliases: ['Fit Timeline', 'Zoom to Entire Project', 'P6 Zoom to Best Fit', 'MSP Entire Project', 'Spider Fit Gantt'],
    execute: (ctx) => {
      emitEvent('ops-gantt-zoom', { zoom: 'Fit' });
      goTab(ctx, 'gantt', undefined, 'gantt');
    },
  },
  {
    id: 'settings:general',
    title: 'Open Settings & Preferences',
    category: 'Settings',
    shortcut: 'Ctrl+,',
    aliases: ['Options', 'User Preferences', 'P6 User Preferences', 'MSP Options', 'Spider Settings'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.openSettings === 'function') ctx.app.openSettings('general');
      else ctx.setTab('settings');
    },
  },
  {
    id: 'settings:ai-providers',
    title: 'Configure AI Provider Accounts & Models',
    category: 'Settings',
    aliases: ['LLM Keys', 'Local Ollama', 'OpenAI', 'Claude', 'Gemini', 'AI Models'],
    execute: (ctx) => {
      if (ctx.app && typeof ctx.app.openSettings === 'function') ctx.app.openSettings('models');
      else ctx.setTab('models');
    },
  },
  {
    id: 'settings:theme-toggle',
    title: 'Toggle Dark / Light Theme',
    category: 'Settings',
    aliases: ['Switch Theme', 'Dark Mode', 'Light Mode', 'Night Mode'],
    execute: (ctx) => {
      const btn = typeof document !== 'undefined' ? document.querySelector<HTMLButtonElement>('[data-testid="ws-sb-theme"]') : null;
      if (btn) btn.click();
      else openF(ctx, 'F56');
    },
  },
  {
    id: 'settings:glossary',
    title: 'Open P6 / MSP / Spider Terminology Glossary',
    category: 'Settings',
    legacyId: 'planner-glossary',
    aliases: ['Dictionary', 'Jargon Help', 'Primavera Terms', 'MSP Terms', 'Spider Terms'],
    execute: () => {
      emitEvent('solvarium:open-glossary');
    },
  },
  {
    id: 'settings:tour',
    title: 'Start Interactive Guided Tour',
    category: 'Settings',
    aliases: ['Walkthrough', 'Onboarding Tour', 'Spotlight Guide'],
    execute: () => {
      emitEvent('solvarium:start-tour');
    },
  },
  {
    id: 'settings:focus-mode',
    title: 'Toggle Focus / Presentation Mode',
    category: 'Settings',
    shortcut: 'F11',
    legacyId: 'focus-mode',
    aliases: ['Zen Mode', 'Full Screen', 'Hide Chrome', 'Presentation Mode'],
    execute: () => {
      emitEvent('ws-apply-layout', { mode: 'presenting' });
    },
  },
];

export function getCommandById(id: string): CommandDef | undefined {
  return COMMAND_REGISTRY.find((c) => c.id === id || c.legacyId === id);
}

export function getRecentCommands(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function recordRecentCommand(id: string): string[] {
  const prev = getRecentCommands().filter((x) => x !== id);
  const next = [id, ...prev].slice(0, MAX_RECENT);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return next;
    }
  }
  return next;
}

export function clearRecentCommands(): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      return;
    }
  }
}

export function fuzzyScoreText(target: string, query: string): number {
  const t = target.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 820 - Math.min(200, t.length - q.length);
  const idx = t.indexOf(q);
  if (idx >= 0) {
    const atBoundary = idx === 0 || /[\s\-_/:(]/.test(t[idx - 1]);
    return (atBoundary ? 680 : 540) - Math.min(180, idx * 2);
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((tok) => t.includes(tok))) {
    return 520 - Math.min(120, t.length);
  }
  let ti = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let score = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi];
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found < 0) return 0;
    if (found === ti) {
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
      score += 14 + consecutive * 3;
    } else {
      consecutive = 0;
      const boundary = found === 0 || /[\s\-_/:(]/.test(t[found - 1]);
      score += boundary ? 12 : 5;
    }
    ti = found + 1;
  }
  return Math.min(480, score + maxConsecutive * 8);
}

export function searchCommands(
  query: string,
  commands: readonly CommandDef[] = COMMAND_REGISTRY,
  category?: CommandCategory | 'All',
  limit = 60,
): CommandSearchMatch[] {
  const q = query.trim();
  const ql = q.toLowerCase();
  const pool = category && category !== 'All' ? commands.filter((c) => c.category === category) : commands;
  if (!q) {
    return pool.slice(0, limit).map((command) => ({ command, score: 1 }));
  }
  const matches: CommandSearchMatch[] = [];
  for (const command of pool) {
    let best = 0;
    let matchedAlias: string | undefined;

    if (command.screenId && command.screenId.toLowerCase() === ql) {
      best = 10000;
    } else if (command.id.toLowerCase() === ql || (command.legacyId && command.legacyId.toLowerCase() === ql)) {
      best = 9500;
    }

    const titleScore = fuzzyScoreText(command.title, q);
    if (titleScore > best) {
      best = titleScore + 80;
    }

    const idScore = fuzzyScoreText(command.id, q);
    if (idScore > best) {
      best = idScore;
    }

    const catScore = fuzzyScoreText(command.category, q);
    if (catScore > 0 && catScore * 0.7 > best) {
      best = Math.round(catScore * 0.7);
    }

    if (command.shortcut) {
      const scScore = fuzzyScoreText(command.shortcut, q);
      if (scScore > best) {
        best = scScore;
      }
    }

    for (const alias of command.aliases) {
      const aScore = fuzzyScoreText(alias, q);
      if (aScore > best) {
        best = aScore;
        matchedAlias = alias;
      } else if (aScore > 0 && !matchedAlias && titleScore === 0) {
        matchedAlias = alias;
      }
    }

    if (best > 0) {
      matches.push({ command, score: best, matchedAlias });
    }
  }

  matches.sort((a, b) => b.score - a.score || a.command.title.localeCompare(b.command.title));
  return matches.slice(0, limit);
}

export function buildCommandContext(app: CommandAppLike | null, mode: 'full' | 'simple'): CommandContext {
  const rawSel = app && app.state ? app.state.selection : null;
  const selectedIds = Array.isArray(rawSel)
    ? rawSel.filter((x): x is string => typeof x === 'string')
    : typeof rawSel === 'string' && rawSel
      ? [rawSel]
      : [];

  return {
    app,
    mode,
    selectedIds,
    openScreen: (featureId, props) => {
      if (app && typeof app.wsOpen === 'function') {
        app.wsOpen(featureId, props);
      } else {
        emitEvent('ops-open-screen', { featureId, props });
      }
    },
    setTab: (tab, sub) => {
      if (app && typeof app.setState === 'function') {
        app.setState((prev) => ({
          ...prev,
          tab,
          menu: null,
          ...(sub ? { sub: { ...((prev.sub as Record<string, string>) || {}), [tab]: sub } } : {}),
        }));
      }
    },
    openFloatPaths: () => {
      emitEvent('ops-open-float-paths', { mode });
    },
    dispatchCommandEvent: emitEvent,
    toast: (message) => {
      if (app && typeof app.toastNote === 'function') app.toastNote(message);
      else emitEvent('ops-toast', { message });
    },
  };
}
