export interface PlannerGuideEntry {
  id: string;
  kind: 'task' | 'screen';
  file: string;
  slug: string;
  docsUrl: string;
  title: string;
  short: string;
  category: string;
  screenshot: string | null;
  screens: string[];
  keywords: string[];
}

export interface ScreenGuideMatch {
  fNumber: string;
  guideId: string;
  title: string;
  short: string;
  docsUrl: string;
  section: string | null;
  openProps: { guide: string; section: string | null; fromScreen: string };
}

export type ResolvedGuideTarget =
  | ({ kind: 'guide' } & ScreenGuideMatch)
  | {
      kind: 'index';
      fNumber: string | null;
      guideId: null;
      title: string;
      short: string;
      docsUrl: string;
      section: null;
      openProps: { index: true; fromScreen: string | null };
    };

export interface GuideSearchHit {
  guide: PlannerGuideEntry;
  score: number;
  matchedScreen: string | null;
}

export type ParsedGuideBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'ol'; items: Array<{ text: string; sub: string[] }> }
  | { type: 'ul'; items: string[] }
  | { type: 'p'; text: string };

export interface ParsedGuideMarkdown {
  title: string;
  imageAlt: string;
  blocks: ParsedGuideBlock[];
}

export const TASK_GUIDES: PlannerGuideEntry[] = [
  {
    id: 'getting-started',
    kind: 'task',
    file: '10-getting-started.md',
    slug: '10-getting-started.html',
    docsUrl: '/docs/10-getting-started.html',
    title: 'Getting Started with Solvarium',
    short: 'Modes, menus, Ctrl+K, F-numbers',
    category: 'Start',
    screenshot: 'guide-01-getting-started.webp',
    screens: ['F202', 'F203', 'F220', 'F221', 'F28', 'F92', 'F102'],
    keywords: ['start', 'getting started', 'simple', 'modern', 'classic', 'p6', 'mode', 'menu', 'ctrl+k', 'search', 'f-number', 'help'],
  },
  {
    id: 'open-demo-project',
    kind: 'task',
    file: '11-open-demo-project.md',
    slug: '11-open-demo-project.html',
    docsUrl: '/docs/11-open-demo-project.html',
    title: 'Open the Demo Project',
    short: 'F11 Demos, Riverside Depot, MeuPredio',
    category: 'Start',
    screenshot: 'guide-02-open-demo-project.webp',
    screens: ['F11', 'F05', 'F214', 'F75'],
    keywords: ['demo', 'sample', 'riverside', 'meupredio', 'bridge', 'turnaround', 'blueprint', 'projects home', 'f11', 'new tab', 'sandbox'],
  },
  {
    id: 'import-schedules',
    kind: 'task',
    file: '12-import-schedules.md',
    slug: '12-import-schedules.html',
    docsUrl: '/docs/12-import-schedules.html',
    title: 'Import P6 XER, P6 XML, MS Project & Spider .sprj',
    short: 'F16 SolvaImport, F45 fidelity report',
    category: 'Exchange',
    screenshot: 'guide-03-import-schedules.webp',
    screens: ['F16', 'F13', 'F45'],
    keywords: ['import', 'xer', 'p6 xml', 'primavera', 'ms project', 'msp', 'mpp', 'spider', 'sprj', 'slv', 'excel', 'xlsx', 'f16', 'f45', 'solvaimport'],
  },
  {
    id: 'build-schedule-from-scratch',
    kind: 'task',
    file: '13-build-schedule-from-scratch.md',
    slug: '13-build-schedule-from-scratch.html',
    docsUrl: '/docs/13-build-schedule-from-scratch.html',
    title: 'Build a Schedule from Scratch',
    short: 'WBS (F21), Activities (F01), Calendars (F03), Resources (F17)',
    category: 'Plan',
    screenshot: 'guide-04-build-schedule.webp',
    screens: ['F21', 'F20', 'F01', 'F03', 'F04', 'F17', 'F14', 'F23', 'F210', 'F213'],
    keywords: ['build', 'scratch', 'blank', 'wbs', 'phase', 'structures', 'activity', 'milestone', 'relationship', 'predecessor', 'successor', 'fs', 'ss', 'ff', 'lag', 'calendar', 'holiday', 'resource', 'crew', 'f21', 'f01', 'f03', 'f17'],
  },
  {
    id: 'schedule-f9-critical-path',
    kind: 'task',
    file: '14-schedule-f9-critical-path.md',
    slug: '14-schedule-f9-critical-path.html',
    docsUrl: '/docs/14-schedule-f9-critical-path.html',
    title: 'Schedule (F9) and Read the Critical Path & Float',
    short: 'F9 CPM, Critical bars, Total Float (F06), Why? (F53)',
    category: 'Schedule',
    screenshot: 'guide-05-schedule-f9-critical-path.webp',
    screens: ['F07', 'F24', 'F22', 'F06', 'F10', 'F53', 'F110', 'F18', 'F44', 'F208', 'F85'],
    keywords: ['schedule', 'f9', 'cpm', 'critical path', 'total float', 'free float', 'slack', 'drag', 'why', 'trace logic', 'level', 'levelling', 'overload', 'f07', 'f06', 'f10', 'f53', 'f110', 'f208'],
  },
  {
    id: 'baselines-and-compare',
    kind: 'task',
    file: '15-baselines-and-compare.md',
    slug: '15-baselines-and-compare.html',
    docsUrl: '/docs/15-baselines-and-compare.html',
    title: 'Set and Compare Baselines',
    short: 'F209 Baselines Manager, F36 Comparison',
    category: 'Control',
    screenshot: 'guide-06-baselines-and-compare.webp',
    screens: ['F209', 'F36'],
    keywords: ['baseline', 'maintain baseline', 'assign baseline', 'update baseline', 'restore', 'compare', 'comparison', 'visualizer', 'diff', 'variance', 'evm', 'f209', 'f36'],
  },
  {
    id: 'weekly-progress-lookahead',
    kind: 'task',
    file: '16-weekly-progress-lookahead.md',
    slug: '16-weekly-progress-lookahead.html',
    docsUrl: '/docs/16-weekly-progress-lookahead.html',
    title: 'Weekly Progress Update and Look-Ahead',
    short: 'F218 Data Date, inline statusing, 2W/3W/6W Look-Ahead',
    category: 'Control',
    screenshot: 'guide-07-weekly-progress-lookahead.webp',
    screens: ['F218', 'F34', 'F54', 'F111'],
    keywords: ['progress', 'weekly', 'update', 'data date', 'status date', 'actual start', 'actual finish', 'remaining duration', 'percent complete', 'out of sequence', 'look-ahead', 'lookahead', '2w', '3w', '6w', 'excel', 'f218', 'f34', 'f54', 'f111'],
  },
  {
    id: 'recovery-and-delay-tia',
    kind: 'task',
    file: '17-recovery-and-delay-tia.md',
    slug: '17-recovery-and-delay-tia.html',
    docsUrl: '/docs/17-recovery-and-delay-tia.html',
    title: 'Recovery and Delay Analysis (TIA)',
    short: 'F219 Recovery Lab, F113 TIA Wizard, F112 As-Planned vs As-Built',
    category: 'Risk & Forensics',
    screenshot: 'guide-08-recovery-and-delay-tia.webp',
    screens: ['F219', 'F113', 'F112', 'F80', 'F153', 'F66', 'F98'],
    keywords: ['recovery', 'what-if', 'crash', 'fast-track', 'calendar shift', 'delay', 'tia', 'time impact analysis', 'fragnet', 'eot', 'change order', 'variation order', 'as-planned', 'as-built', 'monte carlo', 'f219', 'f113', 'f112'],
  },
  {
    id: 'reports-and-export',
    kind: 'task',
    file: '18-reports-and-export.md',
    slug: '18-reports-and-export.html',
    docsUrl: '/docs/18-reports-and-export.html',
    title: 'Reports and Export',
    short: 'F12 Export, F47 SolvaReport, S-Curves, PDF Print',
    category: 'Reports',
    screenshot: 'guide-09-reports-and-export.webp',
    screens: ['F12', 'F47', 'F159', 'F55', 'F99', 'F116'],
    keywords: ['report', 'export', 's-curve', 'earned hours', 'pdf', 'print', 'preview', 'xlsx', 'excel', 'xer', 'p6 xml', 'ms project', 'slv', 'svg', 'png', 'status pack', 'f12', 'f47', 'f159'],
  },
  {
    id: 'planner-glossary',
    kind: 'task',
    file: '19-planner-glossary.md',
    slug: '19-planner-glossary.html',
    docsUrl: '/docs/19-planner-glossary.html',
    title: 'Planner Glossary: P6, MS Project & Spider → Solvarium',
    short: 'Every P6 / MSP / Spider term mapped to F-numbers',
    category: 'Reference',
    screenshot: 'guide-10-planner-glossary.webp',
    screens: ['F211', 'F212', 'F215', 'F217', 'F206', 'F173', 'F68', 'F73', 'F108'],
    keywords: ['glossary', 'p6', 'primavera', 'ms project', 'microsoft project', 'spider', 'terms', 'mapping', 'f-number', 'total slack', 'eps', 'global change', 'trace logic', 'pra', 'skedy'],
  },
];

function screenGuide(fid: string, slugBase: string, title: string, short: string, category: string, keywords: string[]): PlannerGuideEntry {
  const file = `screens/${fid.toLowerCase()}-${slugBase}.md`;
  const slug = `screen-${fid.toLowerCase()}-${slugBase}.html`;
  return {
    id: `screen-${fid.toLowerCase()}-${slugBase}`,
    kind: 'screen',
    file,
    slug,
    docsUrl: `/docs/${slug}`,
    title: `${fid} — ${title}`,
    short,
    category,
    screenshot: null,
    screens: [fid],
    keywords: [fid.toLowerCase(), ...keywords],
  };
}

export const SECONDARY_SCREEN_GUIDES: PlannerGuideEntry[] = [
  screenGuide('F09', 'table', 'Table Engine', 'Activities, links, assignments, WBS/OBS/RBS tables', 'Screen Guide', ['table', 'columns', 'select fields', 'filter', 'fill', 'wbs', 'obs', 'rbs']),
  screenGuide('F15', 'links', 'Links Table', 'All FS/SS/FF/SF relationships, lags & driving status', 'Screen Guide', ['links', 'relationships', 'predecessor', 'successor', 'lag', 'driving', 'fs', 'ss', 'ff', 'sf']),
  screenGuide('F19', 'scheduling-options', 'Scheduling Options', 'CPM rules, retained logic, progress override, P6 options', 'Screen Guide', ['scheduling options', 'retained logic', 'progress override', 'p6 options', 'cpm', 'reserves']),
  screenGuide('F25', 'performance-capacity', 'Performance, Capacity & Determinism', 'Engine benchmarks, 10k/100k CPM & determinism checks', 'Screen Guide', ['performance', 'benchmark', 'capacity', 'determinism', 'storage', 'speed']),
  screenGuide('F26', 'bulk-editing', 'Bulk Editing', 'Search & replace, group properties, fill series', 'Screen Guide', ['bulk', 'mass edit', 'search replace', 'fill down', 'series', 'group properties']),
  screenGuide('F31', 'undo-logbook', 'Undo List & Logbook', '200-step session undo history and audit logbook', 'Screen Guide', ['undo', 'redo', 'logbook', 'history', 'revert', 'audit']),
  screenGuide('F32', 'cost-components', 'Cost Components & Entries', 'Unit costs, formulas, entries & time-phased profiles', 'Screen Guide', ['cost', 'cost components', 'entries', 'expenses', 'unit cost', 'time-phased']),
  screenGuide('F43', 'analyze-risks', 'SolvaRisk · Analyze Risks', 'P50/P70/P80/P90 finish & cost probability analysis', 'Screen Guide', ['risk', 'qsra', 'p50', 'p70', 'p80', 'p90', 'solvarisk', 'probability', 'pra']),
  screenGuide('F46', 'earned-value', 'Earned Value', 'PV, EV, AC, SPI, CPI, EAC, ETC & control trends', 'Screen Guide', ['earned value', 'evm', 'eva', 'spi', 'cpi', 'eac', 'bcws', 'bcwp', 'acwp']),
  screenGuide('F48', 'fragnets-reference-books', 'Fragnets & Reference Books', 'Reusable WBS sub-networks & corporate productivity norms', 'Screen Guide', ['fragnet', 'reference books', 'norms', 'templates', 'sub-network']),
  screenGuide('F49', 'user-fields-formulas', 'User Fields & Formulas', 'Custom UDFs, calculated fields & formula editor', 'Screen Guide', ['udf', 'user fields', 'custom fields', 'formulas', 'stakeholder', '2d-modeling']),
  screenGuide('F51', 'crews-skills-teams', 'Crews, Skills & Teams', 'Multi-resource gangs, skill pools & team hierarchies', 'Screen Guide', ['crews', 'skills', 'teams', 'roles', 'multi-resource', 'gang']),
  screenGuide('F52', 'signals-indicators', 'Signals & Indicators', 'Traffic-light float/SPI/CPI rules, markers & bar styles', 'Screen Guide', ['signals', 'indicators', 'markers', 'traffic light', 'bar styles', 'colour rule']),
  screenGuide('F57', 'resource-periods', 'Resource Periods', 'Time-phased availability, rates, productivity & overtime', 'Screen Guide', ['resource periods', 'availability', 'productivity', 'overtime', 'ramp-up', 'cost rate']),
  screenGuide('F58', 'cost-centres', 'Cost Centres & Derived Centres', 'CBS cost accounts, roll-ups & derived budget buckets', 'Screen Guide', ['cost centres', 'cost centers', 'cbs', 'cost accounts', 'derived', 'roll-up']),
  screenGuide('F59', 'materials', 'Materials, Sets & Deliveries', 'Material master, BoQ kits, deliveries & balance Gantt', 'Screen Guide', ['materials', 'material sets', 'deliveries', 'consumption', 'supply', 'boq']),
  screenGuide('F60', 'three-scenarios', 'Three Scenarios', 'Optimistic, Expected & Pessimistic schedule versions', 'Screen Guide', ['three scenarios', 'optimistic', 'expected', 'pessimistic', 'pert', 'three-point']),
  screenGuide('F61', 'switch-trigger', 'Switch & Trigger', 'Conditional go/no-go branching and probabilistic triggers', 'Screen Guide', ['switch', 'trigger', 'branching', 'probabilistic', 'conditional', 'gate']),
  screenGuide('F62', 'trend-variance', 'Trend & Variance Tables', 'Multi-version finish, cost & probability trend tracking', 'Screen Guide', ['trend', 'variance', 'slippage', 'finish trend', 'version history']),
  screenGuide('F63', 'targets-buffers', 'Targets, Buffers & Trends', 'Probabilistic target dates, project & feeding buffers', 'Screen Guide', ['targets', 'buffers', 'critical chain', 'feeding buffer', 'deadlines']),
  screenGuide('F64', 'funding-cashflow', 'Funding, Financing & Cash Flow', 'Payment milestones, net cash flow, currencies & cost caps', 'Screen Guide', ['funding', 'financing', 'cash flow', 'cost of money', 'currencies', 'cost-constrained']),
  screenGuide('F65', 'publish', 'Publish', 'Offline HTML pack, ZIP bundle, PDF & web share', 'Screen Guide', ['publish', 'offline html', 'zip', 'pdf', 'share', 'reports pack']),
  screenGuide('F67', 'measurement-round', 'Measurement Round', 'Distribute phase progress forms & consolidate actuals', 'Screen Guide', ['measurement round', 'progress forms', 'consolidate', 'sub-file', 'split merge']),
  screenGuide('F69', 'interruptions', 'Interruptions', 'Allow or block activity splitting during resource levelling', 'Screen Guide', ['interruptions', 'split', 'contiguous', 'interruptible', 'stages', 'levelling']),
  screenGuide('F71', 'script-editor', 'Script Editor, Library & Recorder', 'Automate workflows, record macros & run sandbox scripts', 'Screen Guide', ['script', 'macro', 'recorder', 'batch', 'automation', 'sandbox', 'proposal']),
  screenGuide('F72', 'time-location', 'SolvaTL · Time-Location Chart', 'Linear / March / Chainage chart & crew clash detection', 'Screen Guide', ['time-location', 'tilos', 'linear', 'march chart', 'chainage', 'solvatl', 'balance lines']),
  screenGuide('F76', 'alerts-recommendations', 'Alerts & Recommendations', 'Disruption log, rule alerts & recovery recommendations', 'Screen Guide', ['alerts', 'disruption', 'rule alerts', 'recommendations', 'thresholds', 'issues']),
  screenGuide('F77', 'cost-material-periods', 'Cost & Material Periods', 'Weekly, monthly, quarterly & yearly cost/material tables', 'Screen Guide', ['cost periods', 'material periods', 'financial periods', 'timephased', 'actual', 'planned']),
  screenGuide('F78', 'programme-expenses', 'Expenses by Cost Centre (Programme)', 'Portfolio-wide cost centre roll-up across projects', 'Screen Guide', ['programme', 'portfolio', 'expenses', 'cost centre', 'eps roll-up']),
  screenGuide('F84', 'schedule-changes', 'Schedule Changes', 'Change register, critical path diff & edit review', 'Screen Guide', ['schedule changes', 'change log', 'critical path comparison', 'claim digger', 'review edits']),
  screenGuide('F190', 'new-schedule', 'New Schedule Wizard', '11-step guided project setup with industry packs', 'Screen Guide', ['new schedule', 'wizard', 'industry pack', 'setup', 'drop a file']),
  screenGuide('F191', 'logic-review', 'Logic Review', 'Audit selection links, chain tasks & toggle soft/hard logic', 'Screen Guide', ['logic review', 'soft links', 'hard links', 'chain', 'driving path', 'crossing links']),
  screenGuide('F192', 'optimize', 'Optimize', 'Multi-scenario time-cost Pareto schedule optimization', 'Screen Guide', ['optimize', 'solvaopt', 'pareto', 'time-cost', 'idle cost', 'solutions']),
  screenGuide('F207', 'pipeline', 'Pipeline', 'Visual free-canvas and lane board for schedule workshops', 'Screen Guide', ['pipeline', 'lanes', 'canvas', 'network diagram', 'visual board', 'templates']),
  screenGuide('F27', 'glossary', 'Glossary (Scheduling Terms)', 'Search scheduling terminology and export Markdown glossary', 'Screen Guide', ['glossary', 'terms', 'p6', 'msp', 'spider', 'terminology', 'markdown']),
  screenGuide('F30', 'headless-cli-api', 'Headless CLI & Automation API', 'CLI console, OpenAPI spec, JS/Python snippets & API tokens', 'Screen Guide', ['cli', 'headless', 'api', 'openapi', 'tokens', 'python', 'javascript', 'automation']),
  screenGuide('F40', 'workplace-settings', 'Workplace Settings & Colours', 'Row density, fonts, colour sets & per-user/project options', 'Screen Guide', ['workplace', 'settings', 'colours', 'colors', 'density', 'row height', 'preferences']),
  screenGuide('F42', 'guided-tutorials', 'Guided Tutorials & Workflow Gallery', 'Interactive Riverside, House A, FinMat & persona walkthroughs', 'Screen Guide', ['tutorials', 'workflow gallery', 'riverside', 'house a', 'finmat', 'personas']),
  screenGuide('F50', 'language-locale', 'Language, Locale & Date Order', 'Display language, DMY/MDY/YMD date order & translation review', 'Screen Guide', ['language', 'locale', 'date order', 'dmy', 'mdy', 'ymd', 'translations']),
  screenGuide('F56', 'themes-accessibility', 'Themes, Accessibility & Contrast', 'Light/dark/high-contrast themes & WCAG AA contrast fixes', 'Screen Guide', ['themes', 'dark mode', 'accessibility', 'contrast', 'wcag', 'aa', 'palette']),
  screenGuide('F74', 'users-access-rights', 'Users, Access Rights & Notifications', 'Local user roles, read/write tests, passphrases & notifications', 'Screen Guide', ['users', 'access rights', 'permissions', 'passphrase', 'roles', 'notifications']),
  screenGuide('F86', 'skills', 'Skills (Planning Routines & Lab)', 'JSON planning routines, Skill lab & levelling priority orders', 'Screen Guide', ['skills', 'skill lab', 'routines', 'priority order', 'triggers', 'json']),
  screenGuide('F87', 'knowledge-base', 'Knowledge Base', 'Project wiki, Basis of Schedule, cited facts & conflicting sources', 'Screen Guide', ['knowledge base', 'wiki', 'notes', 'basis of schedule', 'conflicting sources', 'errata']),
  screenGuide('F100', 'execute-script', 'Execute Script', 'Run saved automation scripts in Proposal or Run-now mode', 'Screen Guide', ['execute script', 'run script', 'proposal', 'macro', 'batch']),
  screenGuide('F103', 'data-transfer', 'Data Transfer', 'Transfer norms, resources & cost data between schedule and books', 'Screen Guide', ['data transfer', 'reference book', 'norms', 'sync', 'to_doc', 'to_book']),
  screenGuide('F104', 'properties', 'Object Properties', 'Full property sheet for selected activity, WBS, resource or link', 'Screen Guide', ['properties', 'object properties', 'activity details', 'attributes', 'fields']),
  screenGuide('F114', 'excel-sync', 'Excel Sync (Vessel Gantt Push & Sync)', 'Push vessel bars by days, keep notes & sync to Excel workbook', 'Screen Guide', ['excel sync', 'push bar', 'vessel gantt', 'xlsm', 'xlsx', 'sync']),
  screenGuide('F115', 'workbook-viewer', 'Workbook Viewer', 'Inspect linked Excel sheets, changed cells & open in GridCraft', 'Screen Guide', ['workbook viewer', 'excel preview', 'sheets', 'changed cells', 'gridcraft']),
  screenGuide('F117', 'vessel-movement', 'Vessel Movement (Offshore Field Map)', 'UTM field map of daily vessel positions, transits & standby', 'Screen Guide', ['vessel movement', 'offshore', 'marine', 'map', 'utm', 'coordinates', 'transit']),
  screenGuide('F118', 'dsv-schedule', 'DSV Schedule (Diving Support Vessel)', 'Diving vessel campaign tasks, status codes & multi-book drop', 'Screen Guide', ['dsv', 'diving', 'vessel schedule', 'offshore', 'spool', 'tie-in']),
  screenGuide('F119', 'dsv-logbook', 'DSV Logbook & Charter', '24-hour DSV logbook audit, midnight splits & charter summary', 'Screen Guide', ['dsv logbook', 'charter', '24h', 'downtime', 'midnight split', 'dpr']),
  screenGuide('F120', 'dsv-dashboard', 'DSV Dashboard & S-Curve', 'Weighted DSV progress, S-curve chart & DPR block copy', 'Screen Guide', ['dsv dashboard', 's-curve', 'weighted complete', 'sealine', 'spool', 'dpr']),
  screenGuide('F121', 'dsv-registers', 'DSV Registers & Book Health', 'Subsea tie-in points, gaskets, closure evidence & book health', 'Screen Guide', ['dsv registers', 'tie-in', 'flange', 'gaskets', 'book health', 'punch']),
  screenGuide('F122', 'hlv-book', 'HLV Book (Heavy Lift Vessel)', 'Heavy lift campaign hours, bilingual labels & period close-out', 'Screen Guide', ['hlv', 'heavy lift', 'vessel book', 'close period', 'charter class']),
  screenGuide('F123', 'hlv-registers', 'HLV Registers (Lifts & Piling)', 'Crane hook load, DAF, utilisation sign-off & pile driving log', 'Screen Guide', ['hlv registers', 'heavy lift', 'hook load', 'daf', 'crane', 'piling', 'blows']),
  screenGuide('F124', 'plv-book', 'PLV Book (Pipelay Vessel)', 'Pipelay KP progress, joints laid, rate scenarios & shift posting', 'Screen Guide', ['plv', 'pipelay', 'kp', 'joints', 'standby code', 'end of lay']),
  screenGuide('F125', 'plv-registers', 'PLV Registers (Pipe Tally, Welds & Stock-Out)', 'Pipe tally, heat search, barge inventory & deck stock-out alerts', 'Screen Guide', ['plv registers', 'pipe tally', 'welds', 'heat search', 'stock-out', 'barge']),
  screenGuide('F126', 'field-reports', 'Field Reports (Inbox & Classifier)', 'Classify local DPR folders by vessel & day without opening PII', 'Screen Guide', ['field reports', 'dpr inbox', 'classifier', 'vessels', 'privacy']),
  screenGuide('F127', 'field-extract', 'Field Extract (DPR Value Extraction)', 'Extract structured values from PDF/Excel/Word DPRs to Review', 'Screen Guide', ['field extract', 'dpr extract', 'pdf', 'docx', 'xlsx', 'review']),
  screenGuide('F128', 'dpr-to-schedule', 'DPR to Schedule', 'Map DPR logbook rows to activity types and post actuals', 'Screen Guide', ['dpr to schedule', 'post actuals', 'logbook', 'activity types']),
  screenGuide('F129', 'pob-gates', 'POB & Gates (Personnel on Board)', 'Vessel POB vs beds capacity & certificate gates without PII', 'Screen Guide', ['pob', 'personnel on board', 'beds', 'certificates', 'capacity', 'privacy']),
  screenGuide('F130', 'contract-dates', 'Contract Dates (CD Register & History)', 'NTP-driven Completion Dates register, late CDs & Excel export', 'Screen Guide', ['contract dates', 'cd', 'completion date', 'ntp', 'register']),
  screenGuide('F131', 'time-to-cd', 'Time to CD (Completion Date Monitor)', 'Countdown, forecast & float to every open Completion Date', 'Screen Guide', ['time to cd', 'completion date', 'countdown', 'driver schedule', 'float']),
  screenGuide('F132', 'cd-risk', 'CD Risk (LD Deterministic vs P80)', 'Deterministic vs P80 Liquidated Damages exposure & LD cap', 'Screen Guide', ['cd risk', 'ld', 'liquidated damages', 'p80', 'cap', 'exposure']),
  screenGuide('F133', 'exhibit-c', 'Exhibit C (Schedule Compliance & 60-Day Look-Ahead)', 'Contract Exhibit C checks, submissions & 60-day look-ahead', 'Screen Guide', ['exhibit c', 'compliance', 'submissions', '60-day look-ahead']),
  screenGuide('F134', 'report-standards', 'Report Standards', 'DPR field completeness (A/B/C), charter classes & Sample DPR', 'Screen Guide', ['report standards', 'dpr standard', 'charter class', 'core fields']),
  screenGuide('F135', 'new-book', 'New Book (Project Book Setup)', 'Configure project code, name, time zone & book parameters', 'Screen Guide', ['new book', 'project code', 'time zone', 'book setup']),
  screenGuide('F137', 'standards-library', 'Standards Library', 'Versioned reporting standards, inheritance & pinned upgrades', 'Screen Guide', ['standards library', 'versioned standard', 'inheritance', 'upgrade']),
  screenGuide('F138', 'rules-bindings', 'Rules & Bindings', 'Edit numeric standard rules, contract clauses & test vectors', 'Screen Guide', ['rules', 'bindings', 'test vectors', 'clause', 'thresholds']),
  screenGuide('F139', 'apply-standard', 'Apply a Standard', 'Validate test vectors, preview CD diffs & apply/unapply standard', 'Screen Guide', ['apply standard', 'unapply', 'preview', 'cd diff', 'stamp']),
  screenGuide('F140', 'vessel-profiles', 'Vessel Profiles (Production Rate Library)', 'Historical vessel curves, close-out DPR imports & mapping queue', 'Screen Guide', ['vessel profiles', 'production rate', 'library', 'curves', 'close-out']),
  screenGuide('F141', 'rate-dashboard', 'Rate Dashboard (Production Rates)', 'P50/P10/P90 production rates, learning curves & actual vs plan', 'Screen Guide', ['rate dashboard', 'p50', 'p10', 'p90', 'learning curve', 'productivity']),
  screenGuide('F142', 'rates-to-schedule', 'Rates to Schedule', 'Convert vessel/crew production rates into schedule durations', 'Screen Guide', ['rates to schedule', 'production rate', 'joints', 'duration feed']),
  screenGuide('F143', 'rate-forecast', 'Rate Forecast', '3-day & Rolling 7 production alarms and actuals draft push', 'Screen Guide', ['rate forecast', 'rolling 7', '3-day average', 'p10 alarm', 'actuals draft']),
  screenGuide('F144', 'solvarium-for-excel', 'Solvarium for Excel (Embedded Ribbon & Task Pane)', 'Excel-style ribbon, Link/Export & undockable Solvarium panes', 'Screen Guide', ['solvarium for excel', 'excel ribbon', 'task pane', 'undock', 'xlsm']),
  screenGuide('F145', 'sequence', 'Sequence (Platform & Bar Sequence Rules)', 'Platform rule chains, bar-to-bar lags & sequence break resolver', 'Screen Guide', ['sequence', 'rule chain', 'platform', 'sequence break', 'vessel logic']),
  screenGuide('F146', 'write-back', 'Write Back (Excel Write-Back Preview)', 'Preview merged bars, moved names & macro-safe Excel write-back', 'Screen Guide', ['write back', 'excel write-back', 'merged bars', 'orphan names', 'xlsm']),
  screenGuide('F147', 'link-workbook', 'Link a Workbook', 'Link vessel Gantt .xlsm/.xlsx, verify layout & re-link safely', 'Screen Guide', ['link workbook', 'gantt sheet', 'date row', 'vba', 're-link']),
  screenGuide('F148', 'names', 'Names (Excel Named Ranges)', 'Audit Excel Defined Names, old/new refs & downstream readers', 'Screen Guide', ['names', 'named ranges', 'defined names', 'old ref', 'new ref']),
  screenGuide('F149', 'ntp-milestones', 'NTP Milestones (Workbook Milestone Sheet)', 'Evaluate workbook milestone formulas, moved dates & export table', 'Screen Guide', ['ntp milestones', 'milestone sheet', 'moved dates', 'formulas']),
  screenGuide('F150', 'trace', 'Trace (Formula & Milestone Cell Trace)', 'Step-by-step dependency trace for workbook milestone cells', 'Screen Guide', ['trace', 'formula trace', 'cell trace', 'precedents', 'milestone cell']),
  screenGuide('F151', 'revisions', 'Revisions (Workbook Revision Compare)', 'Compare linked workbook revisions for moved, resized & added bars', 'Screen Guide', ['revisions', 'workbook compare', 'bars moved', 'duration changed']),
  screenGuide('F152', 'scenarios-from-chat', 'Scenarios from Chat', 'Build what-if scenarios via chat prompts with # vessel/task tags', 'Screen Guide', ['scenarios from chat', 'what-if', 'compare', 'vessel scenarios']),
  screenGuide('F154', 'scenario-book', 'Scenario Book', 'Export multi-sheet Excel scenario book with finish-date deltas', 'Screen Guide', ['scenario book', 'multi-sheet excel', 'what-if pack', 'tab order']),
  screenGuide('F155', 'weather-windows', 'Weather Windows & Downtime', 'Fixed-share or Hs sea-state downtime scenarios without mutating plan', 'Screen Guide', ['weather windows', 'downtime', 'hs', 'sea-state', 'monsoon', 'offshore']),
  screenGuide('F156', 'vessel-utilisation', 'Vessel Utilisation & Standby Cost', 'Day/week/fortnight vessel hire cost, standby spend & idle gaps', 'Screen Guide', ['vessel utilisation', 'utilization', 'standby cost', 'day rate', 'hire']),
  screenGuide('F157', 'simops-board', 'SIMOPS Board (Simultaneous Operations)', 'Detect platform vessel overlaps & track OIM/permit approvals', 'Screen Guide', ['simops', 'simultaneous operations', 'permit', 'oim', 'overlap']),
  screenGuide('F158', 'transit-calculator', 'Transit Calculator', 'Compute nautical miles & sailing time and add vessel transit bars', 'Screen Guide', ['transit calculator', 'nmi', 'knots', 'sailing', 'transit leg']),
  screenGuide('F160', 'activity-log', 'Activity Log (Audit Trail)', 'Filter edit/write history by Who & Kind, export CSV & undo', 'Screen Guide', ['activity log', 'audit trail', 'history', 'csv', 'restore']),
  screenGuide('F171', 'extensions', 'Extensions (Add-ins)', 'Browse, install, request & manage Solvarium add-ins', 'Screen Guide', ['extensions', 'add-ins', 'plugins', 'store', 'install']),
  screenGuide('F181', 'project-folders', 'Project Folders', 'Organize schedules and documents in a folder hierarchy', 'Screen Guide', ['project folders', 'folder tree', 'library', 'eps']),
  screenGuide('F182', 'gridcraft-spreadsheet', 'GridCraft Spreadsheet', 'Embedded Excel workbook editor with tracked cell acceptance', 'Screen Guide', ['gridcraft', 'spreadsheet', 'excel editor', 'accept change']),
  screenGuide('F183', 'agent-team', 'Agent Team', 'Curated AI scheduling specialists roster led by Skedy', 'Screen Guide', ['agent team', 'skedy', 'specialists', 'ai', 'models']),
  screenGuide('F185', 'recipes', 'Recipes (Construction & Work Recipes)', 'Reusable operation sequences, duration formulas & adjacency rules', 'Screen Guide', ['recipes', 'recipe matrix', 'adjacency', 'operations', 'library']),
  screenGuide('F186', 'boq-to-zones', 'BoQ to Zones', 'Import Excel BoQ, map columns & tag quantities to zones', 'Screen Guide', ['boq', 'bill of quantities', 'zones', 'unit rate', 'scope']),
  screenGuide('F187', 'bim-workspace', 'BIM Workspace (4D Model & Zones)', 'Load IFC 3D models, inspect properties & link zones for 4D', 'Screen Guide', ['bim', 'ifc', '4d', '3d model', 'building explorer', 'zones']),
  screenGuide('F188', 'google-drive-sheets', 'Google Drive & Sheets', 'Connect Google Drive to push/pull schedule tables in Sheets', 'Screen Guide', ['google drive', 'google sheets', 'sync', 'cloud spreadsheet']),
  screenGuide('F189', 'contract', 'Contract (Agreement, Milestones, LD & Notices)', 'Contract agreement, LD milestones, Exhibits A/C, exposure & EoT notices', 'Screen Guide', ['contract', 'agreement', 'ld', 'liquidated damages', 'exhibit a', 'exhibit c', 'notices', 'eot']),
  screenGuide('F193', 'site-canvas', 'Site Canvas', 'Spatial site/PDF drawing board with work blocks & Gantt filtering', 'Screen Guide', ['site canvas', 'site plan', 'pdf drawing', 'blocks', 'sequence', 'logistics']),
  screenGuide('F194', 'schedule-generator', 'Schedule Generator', '4-step wizard generating schedules from BoQ, zones & methodology', 'Screen Guide', ['schedule generator', 'methodology', 'template', 'zone set', 'boq']),
  screenGuide('F195', 'generated-views', 'Generated Views', 'Group generated schedules by WBS/Zone/Trade & export', 'Screen Guide', ['generated views', 'group by', 'wbs', 'export p6']),
  screenGuide('F196', 'period-map', 'Period Map', 'Step period-by-period through active work zones & trades', 'Screen Guide', ['period map', 'zone occupancy', 'trade stacking', 'periods']),
  screenGuide('F197', 'generator-data', 'Generator Data', 'Inspect task BoQ rows, daily outputs, range levelling & cost versions', 'Screen Guide', ['generator data', 'task scope', 'daily output', 'update scope', 'cost versions']),
  screenGuide('F198', 'drafts', 'Drafts (Schedule Narratives & Memos)', 'Generate grounded progress narratives & memos with source counts', 'Screen Guide', ['drafts', 'narrative', 'memo', 'sources cited', 'progress summary']),
  screenGuide('F199', 'pdfcraft-editor', 'PdfCraft PDF Editor', 'Local in-browser PDF annotate, fill, sign, redact & OCR editor', 'Screen Guide', ['pdfcraft', 'pdf editor', 'annotate', 'sign', 'redact', 'ocr']),
  screenGuide('F200', 'reviews-signoff', 'Reviews & Sign-Off', 'Formal baseline/proposal sign-off with SHA-256 file verification', 'Screen Guide', ['reviews', 'sign-off', 'sha-256', 'approval', 'register', 'version history']),
  screenGuide('F201', 'tutorials', 'Tutorials (Ranked Planner Workflows)', 'Search ranked planning workflows by role, category & status', 'Screen Guide', ['tutorials', 'top 5', 'top 20', 'workflows', 'claims', 'control']),
  screenGuide('F205', 'people-access', 'People & Access', 'Manage server organisation members, roles & project permissions', 'Screen Guide', ['people', 'access', 'organisation', 'members', 'roles', 'invite']),
  screenGuide('F216', 'check-setup', 'Check Setup (Environment & AI Doctor)', 'Run automated connection, server & AI provider diagnostics', 'Screen Guide', ['check setup', 'doctor', 'diagnostics', 'connection', 'fix']),
];

export const PLANNER_GUIDES: PlannerGuideEntry[] = [...TASK_GUIDES, ...SECONDARY_SCREEN_GUIDES];

export function normalizeFNumber(input: unknown): string | null {
  if (input == null) return null;
  const raw = String(input).trim().toUpperCase();
  const m = raw.match(/^F?(\d{1,4})$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return 'F' + (n < 10 ? '0' + n : String(n));
}

export const SCREEN_GUIDE_MAP: Readonly<Record<string, { guideId: string; section: string | null }>> = Object.freeze((() => {
  const map: Record<string, { guideId: string; section: string | null }> = {};
  for (const g of PLANNER_GUIDES) {
    for (const s of g.screens) {
      const fid = normalizeFNumber(s);
      if (fid && !map[fid]) map[fid] = { guideId: g.id, section: null };
    }
  }
  return map;
})());

export function getGuideById(guideId: string | null | undefined): PlannerGuideEntry | null {
  return PLANNER_GUIDES.find((g) => g.id === guideId) || null;
}

export function getGuideForScreen(fNumber: unknown): ScreenGuideMatch | null {
  const fid = normalizeFNumber(fNumber);
  if (!fid) return null;
  const entry = SCREEN_GUIDE_MAP[fid];
  if (!entry) return null;
  const g = getGuideById(entry.guideId);
  if (!g) return null;
  return {
    fNumber: fid,
    guideId: g.id,
    title: g.title,
    short: g.short,
    docsUrl: g.docsUrl,
    section: entry.section || null,
    openProps: { guide: g.id, section: entry.section || null, fromScreen: fid },
  };
}

export function resolveGuideTargetForScreen(fNumber: unknown): ResolvedGuideTarget {
  const fid = normalizeFNumber(fNumber);
  const hit = fid ? getGuideForScreen(fid) : null;
  if (hit) {
    return { kind: 'guide', ...hit };
  }
  return {
    kind: 'index',
    fNumber: fid,
    guideId: null,
    title: 'How-to Center (All Guides)',
    short: 'Browse all task-based planner guides',
    docsUrl: '/docs/',
    section: null,
    openProps: { index: true, fromScreen: fid },
  };
}

export function openGuideForScreen(app: { wsOpen?: (id: string, props?: Record<string, unknown>) => void } | null | undefined, fNumber: unknown): boolean {
  const target = resolveGuideTargetForScreen(fNumber);
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen('F220', target.openProps);
    return true;
  }
  return false;
}

export function openGuideById(
  app: { wsOpen?: (id: string, props?: Record<string, unknown>) => void } | null | undefined,
  guideId: string | null | undefined,
  extraProps: Record<string, unknown> = {},
): boolean {
  const g = getGuideById(guideId);
  const props = g ? { guide: g.id, ...extraProps } : { index: true, ...extraProps };
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen('F220', props);
    return true;
  }
  return false;
}

export function searchPlannerGuides(query: unknown, rawById: Record<string, string> | null = null): GuideSearchHit[] {
  const raw = String(query || '').trim();
  if (!raw) return PLANNER_GUIDES.map((guide) => ({ guide, score: 0, matchedScreen: null }));

  const fid = normalizeFNumber(raw);
  if (fid && SCREEN_GUIDE_MAP[fid]) {
    const direct = getGuideById(SCREEN_GUIDE_MAP[fid].guideId);
    if (direct) {
      const rest = PLANNER_GUIDES.filter((g) => g.id !== direct.id && g.screens.includes(fid)).map((guide) => ({ guide, score: 80, matchedScreen: fid }));
      return [{ guide: direct, score: 100, matchedScreen: fid }, ...rest];
    }
  }

  const words = raw.toLowerCase().split(/\s+/).filter(Boolean);
  const out: GuideSearchHit[] = [];
  for (const g of PLANNER_GUIDES) {
    const head = `${g.title} ${g.short} ${g.category} ${g.screens.join(' ')} ${g.keywords.join(' ')}`.toLowerCase();
    const body = rawById && rawById[g.id] ? String(rawById[g.id]).toLowerCase() : '';
    const full = `${head} ${body}`;
    if (!words.every((w) => full.includes(w))) continue;
    const headHits = words.filter((w) => head.includes(w)).length;
    out.push({ guide: g, score: headHits * 10 + words.length, matchedScreen: fid && g.screens.includes(fid) ? fid : null });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function parseGuideMarkdown(md: unknown): ParsedGuideMarkdown {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let imageAlt = '';
  const blocks: ParsedGuideBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !title) { title = h1[1].trim(); i++; continue; }

    const img = line.match(/<img\s+[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/i);
    if (img) { imageAlt = img[2]; i++; continue; }

    const h = line.match(/^(#{2,3})\s+(.+)$/);
    if (h) {
      blocks.push({ type: 'heading', level: h[1].length, text: h[2].trim() });
      i++;
      continue;
    }

    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const parseRow = (r: string): string[] => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: Array<{ text: string; sub: string[] }> = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, '').trim();
        i++;
        const sub: string[] = [];
        while (i < lines.length && /^\s{2,}[-*]\s+/.test(lines[i])) {
          sub.push(lines[i].replace(/^\s+[-*]\s+/, '').trim());
          i++;
        }
        items.push({ text, sub });
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\||[-*]\s|\d+\.\s|<img\b)/.test(lines[i].trim())) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'p', text: para.join(' ') });
  }

  return { title, imageAlt, blocks };
}
