// Builds hub-project/schedmate.json: the SchedMate / AIRL Scheduling Engine roadmap as a project in
// the yraverage PRD-generator file format, importable by yraverage Hub (Projects → Import generator
// projects → A folder on this machine → this folder).
// Run from E:/dev/yraveragehub/apps/hub:  npx tsx E:/devSchedule/SchedMate_AIRLSchedulingEngine/hub-project/build.ts
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prdToMarkdown, type Phase, type PrdResult, type Priority, type TaskStatus } from '@yraverage/prd-engine';

const here = dirname(fileURLToPath(import.meta.url));
const D: TaskStatus = 'done';
const P: TaskStatus = 'in_progress';
const T: TaskStatus = 'todo';

interface Milestone {
  name: string; slug: string; phase: Phase; priority: Priority; summary: string; criteria: string[];
  subfeatures: [string, string, string[]][];
  tasks: [string, TaskStatus][];
}

const milestones: Milestone[] = [
  {
    name: 'Interchange: XER, Spider JSON, Excel Gantt',
    slug: 'interchange',
    phase: 1, priority: 'high',
    summary: 'Schedules move in and out of SchedMate in the formats the team already uses: Primavera P6 XER, Spider Project JSON and the weekly Excel vessel Gantt.',
    criteria: [
      'A P6 XER file dropped on the app opens as a project with its WBS, calendars, relationships and resources, and the activity count equals the XER TASK rows.',
      'Exporting a project to XER and importing that file back gives the same activities, relationships, durations, lags and WBS with zero mismatches.',
      'A Spider Project JSON export opens as a project and can be exported back in a form Spider imports.',
      'The client Excel vessel Gantt (daily grid, merged spans) imports as vessel lanes and exports back in the same layout.',
      'The Validation tab shows, per imported file, how closely SchedMate CPM dates match the dates stored by P6 or Spider.',
    ],
    subfeatures: [
      ['XER import', 'Read P6 XER (PROJECT, CALENDAR, PROJWBS, TASK, TASKPRED, RSRC, TASKRSRC) into the engine model.', [
        'Task codes, names, durations in calendar days per calendar hours-per-day and all four relationship types with lags appear after import.',
        'The WBS path of each activity is visible in the Gantt table and the WBS collapse works.',
        'Progressed activities keep their actual dates and remaining duration in the import summary.',
        'Constraints found in the file are listed in a warning panel, not silently dropped.',
      ]],
      ['XER export hardening', 'Real day-0 date, WBS tree, calendar days-of-week, currency, late dates.', [
        'The exported XER opens in P6 Professional without import errors.',
        'Round-trip import of the export shows zero mismatches.',
        'Milestones export with valid start and finish dates.',
      ]],
      ['Spider Project JSON import/export', 'Spider ProjTabJSONExport structure with volume lags, calendars, WBS, assignments.', [
        'The 1km_road CPM export opens and the makespan matches Spider within one day.',
        'Hammock, switch and trigger activities are skipped with a listed warning.',
        'The exported JSON and tab-text tables re-import identically.',
      ]],
      ['Excel vessel Gantt import/export', 'Daily-grid workbook with merged spans per vessel row and day counters.', [
        'Every merged span becomes an activity with its label, dates, colour and vessel.',
        'Vessel day counters in the workbook match the sum of imported durations and gaps.',
        'Export produces a workbook in the same layout that re-reads with zero mismatches.',
      ]],
    ],
    tasks: [
      ['Import panel UI with mock file list and format badges', T],
      ['XER parser and project mapper with tests on SP Demo, PlanLab j30 pairs and client schedules', P],
      ['Harden toXER: WBS tree, real dates, calendar days, currency', P],
      ['Spider JSON reader and writer with tests on 1km_road exports', P],
      ['Excel vessel Gantt reader and writer with tests on a client workbook', P],
      ['P6-vs-SchedMate CPM comparison card in the Validation tab', T],
      ['Wire imports and exports into the header dataset chips', T],
      ['Agent intents: import, export, compare', T],
    ],
  },
  {
    name: 'Vertical timeline and WBS Gantt',
    slug: 'timeline',
    phase: 1, priority: 'high',
    summary: 'A PlanLab-style time-location chart: time flows down, one column per WBS phase, vessel or resource.',
    criteria: [
      'The Gantt tab has a Timeline mode with time on the vertical axis and one lane per WBS, resource or critical group.',
      'Overlapping activities in one lane never overlap on screen.',
      'With the links toggle on, relationships are drawn between bars.',
      'A leveled schedule shows the leveled bar and a ghost at the CPM position.',
      'The chart exports to PNG.',
    ],
    subfeatures: [
      ['Timeline mode', 'Vertical bars per activity in lanes with sticky axes.', [
        'The j120 dataset renders without visible lag when zooming.',
        'Hovering a bar shows id, name, duration, early start, early finish, float and lane.',
        'The lane selector switches between WBS, Resource and Critical groupings.',
      ]],
      ['Resource histogram strip', 'Per-resource usage versus capacity beside the lanes.', [
        'Each resource shows a day-by-day usage bar with the capacity line.',
        'Overloads are highlighted in the same colour as the Resources view.',
        'The strip hides when no resources are assigned.',
      ]],
      ['WBS tree from imports', 'Real multi-level WBS from XER and Spider.', [
        'Nested WBS levels collapse and expand independently.',
        'Summary rows show rolled-up start, finish and duration.',
        'The vessel lanes of an Excel import appear as WBS groups.',
      ]],
    ],
    tasks: [
      ['Timeline layout helper with pure-function tests', P],
      ['Timeline view component and mode chip', P],
      ['Dependency polylines and PNG export', P],
      ['Resource histogram strip', T],
      ['Multi-level WBS tree in Activities mode', T],
      ['Playwright screenshots for construction, j30, j120 and an XER import', T],
    ],
  },
  {
    name: 'Progress, baselines and scenarios',
    slug: 'progress-baselines-scenarios',
    phase: 2, priority: 'high',
    summary: 'Data date, actuals and remaining durations; named baselines; scenarios that snapshot project plus priority order and compare side by side.',
    criteria: [
      'A data date can be set and activities can hold actual start, actual finish and remaining duration; scheduling respects them.',
      'Any schedule can be saved as a named baseline and every table shows variance to the chosen baseline.',
      'Scenarios can be created, switched and compared in one table showing makespan, cost and critical path differences.',
      'The DCMA suite reports all fourteen checks including CPLI, BEI and missed tasks.',
      'Auto-progress follows the derive-never-cache rule: machine progress never overwrites user-entered actuals.',
    ],
    subfeatures: [
      ['Data date and actuals', 'Status, actual dates, remaining duration, retained logic.', [
        'Setting a data date greys out the past and moves unstarted work after it.',
        'Out-of-sequence progress is listed with the retained-logic treatment applied.',
        'Percent complete is derived from remaining duration unless the user overrides it.',
      ]],
      ['Baselines', 'Named snapshots with variance columns.', [
        'The Gantt shows baseline bars under current bars.',
        'Finish variance and float erosion per activity are visible in the table.',
        'A baseline can be exported as XER.',
      ]],
      ['Scenarios', 'Snapshot of project, order and settings; side-by-side comparison.', [
        'Two scenarios open side by side with a difference list.',
        'A scenario can be promoted to the working schedule.',
        'Scenarios persist across reloads.',
      ]],
      ['DCMA 14-point', 'Complete the suite.', [
        'Each of the fourteen checks shows count, percentage, threshold and pass or fail.',
        'CPLI and BEI use the chosen baseline and data date.',
        'The report exports as a table.',
      ]],
    ],
    tasks: [
      ['Status and data date UI on the Data tab with mock progress', T],
      ['Engine: actual dates and remaining duration in CPM and AIRL with tests', T],
      ['Baseline store and variance columns', T],
      ['Scenario manager with localStorage persistence', T],
      ['DCMA checks 12 to 14 and report export', T],
      ['Auto-progress rules with provenance tracking', T],
      ['Agent intents: set data date, progress activity, create scenario', T],
    ],
  },
  {
    name: 'Time impact assessment and EoT pack',
    slug: 'tia-eot',
    phase: 2, priority: 'high',
    summary: 'Insert a fragnet at the data date before the event, reschedule, and report the delay per AACE 29R-03 MIP 3.7 with the narrative and tables an extension-of-time submission needs.',
    criteria: [
      'A delay event entered as date, description and affected activities produces a fragnet inserted into the schedule as of the data date before the event.',
      'The result shows completion before and after, the delay in days, the critical path before and after and float consumed.',
      'Concurrent delays in the same window are flagged and listed.',
      'The TIA report exports as a table with the method, assumptions, records used and open items.',
      'Windows analysis can be run over several data dates and summed.',
    ],
    subfeatures: [
      ['Fragnet builder', 'Event to activities to logic to durations from records.', [
        'The fragnet preview lists new activities, links and the insertion point.',
        'Durations must be typed by the user; nothing is guessed.',
        'The fragnet can be saved and re-used on another schedule revision.',
      ]],
      ['Impact run and comparison', 'Impacted versus unimpacted schedule.', [
        'Completion delta, critical path change and float consumption are shown side by side.',
        'The Gantt highlights the fragnet and the shifted activities.',
        'Concurrency candidates are listed with their own delay days.',
      ]],
      ['EoT report', 'Summary table plus narrative skeleton.', [
        'The export names the method, MIP number and assumptions.',
        'Schedule-proven days and commercial valuation are kept in separate sections.',
        'The report can be produced for a chosen baseline and data date.',
      ]],
    ],
    tasks: [
      ['TIA panel UI with mock event and result cards', T],
      ['Fragnet model and insertion at data date with engine tests', T],
      ['Before and after comparison tables and Gantt highlight', T],
      ['Concurrency detection in the impact window', T],
      ['Windows analysis over several data dates', T],
      ['EoT report export (table plus narrative skeleton)', T],
      ['Agent intent: what if this event delays these activities', T],
    ],
  },
  {
    name: 'Multi-mode, vessel calendars and weather',
    slug: 'multimode-offshore',
    phase: 3, priority: 'medium',
    summary: 'Activity modes (slow, standard, accelerated), mobilisation cost, vessel calendars with weather downtime, and optimisation objectives beyond makespan.',
    criteria: [
      'An activity can carry several modes with different durations and resource units, and the optimiser chooses modes.',
      'A vessel calendar with weather downtime allowance changes the schedule and the downtime shows in the Gantt.',
      'The optimiser can target total cost including day rates, mobilisation and liquidated damages, not only makespan.',
      'PSPLIB multi-mode instances import and the result is compared to the published bound.',
    ],
    subfeatures: [
      ['Activity modes', 'MRCPSP in the engine and the Data tab.', [
        'Modes are editable per activity with duration and units.',
        'The chosen mode is shown per activity after optimisation.',
        'Single-mode projects behave exactly as before.',
      ]],
      ['Vessel calendars and weather', 'Per-vessel calendars, WoW allowance, seasonality.', [
        'Weather downtime days appear as hatched blocks on vessel lanes.',
        'A P50 and a P90 downtime setting give two schedules for comparison.',
        'Vessel standby days are counted and costed.',
      ]],
      ['Cost objectives', 'Day rates, mob and demob, LDs, early bonus.', [
        'The KPI strip shows total cost broken down by category.',
        'The optimiser accepts an objective choice and reports the trade-off.',
        'Results are reproducible with the same seed.',
      ]],
    ],
    tasks: [
      ['Modes editor UI with mock modes', T],
      ['Engine: multi-mode placement and search with tests on PSPLIB .mm', T],
      ['Vessel calendar editor with weather allowance', T],
      ['Cost model and objective selector', T],
      ['Weather blocks in Gantt and Timeline', T],
      ['Agent intents: change mode, add weather allowance', T],
    ],
  },
  {
    name: 'Agent parity with PlanLab coworkers',
    slug: 'agent-parity',
    phase: 3, priority: 'medium',
    summary: 'The scheduling agent covers generation, assurance, optimisation, TIA and reporting from chat, always through proposals.',
    criteria: [
      'Every capability of the app can be triggered from the agent chat with a proposal the user accepts or rejects.',
      'The agent never edits the schedule directly; every change goes through a proposal with before and after values.',
      'A report request produces a narrative with the tables and a chart image.',
      'Local LLM and rule-based modes give the same proposal for the documented example prompts.',
    ],
    subfeatures: [
      ['Intent coverage', 'Import, export, compare, progress, baseline, scenario, TIA, report.', [
        'Each documented example prompt yields the expected proposal in tests.',
        'Unknown requests get a clarifying question, not a guess.',
        'The capability list in the Agent tab matches the tests.',
      ]],
      ['Agentic reporting', 'Narrative plus tables plus chart.', [
        'A weekly report includes progress, critical path, float trends and next-period look-ahead.',
        'The report exports as a document.',
        'Numbers in the narrative match the tables.',
      ]],
      ['Knowledge grounding', 'Answers cite the file or dataset behind each number.', [
        'Each figure in an answer names its source dataset or import.',
        'The agent says when a value is not in the records.',
        'Sources are clickable to the row in the Data tab.',
      ]],
    ],
    tasks: [
      ['Agent capability matrix page with mock statuses', T],
      ['Intents for import, export and compare', T],
      ['Intents for progress, baseline and scenario', T],
      ['Intents for TIA and windows', T],
      ['Report generator with chart image', T],
      ['Source citations in agent answers', T],
      ['Prompt test suite covering every intent', T],
    ],
  },
];

let taskId = 0;
const features = milestones.map((m, i) => ({
  id: i + 1, idx: i, name: m.name, slug: m.slug, summary: m.summary, phase: m.phase, priority: m.priority,
  goal: m.summary, criteria: m.criteria,
  subfeatures: m.subfeatures.map(([name, summary, criteria]) => ({ name, summary, goal: summary, criteria })),
  tasks: m.tasks.map(([title, status], j) => ({ id: ++taskId, code: `T-${String(i + 1).padStart(2, '0')}-${String(j + 1).padStart(2, '0')}`, title, status, orderIdx: j })),
}));

const prd: PrdResult = {
  overview: 'SchedMate (AIRL Scheduling Engine) is a browser-based CPM and resource-levelling engine with a scheduling agent, built to reach PlanLab.ai-level capability for offshore EPCI T&I campaigns and generic construction. The engine (CPM with calendars, AIRL placement, memetic search, drag, DCMA) is finished and self-tested (j30 optimum 43, j12051_2 = 227 d). This roadmap adds interchange (XER, Spider JSON, Excel Gantt), a vertical timeline, progress and baselines, scenarios, time impact assessment for EoT, multi-mode and vessel calendars, and agent parity. Repo: E:/devSchedule/SchedMate_AIRLSchedulingEngine (app/ is the Vite + React implementation).',
  requirements: [
    { name: 'A. Interchange', detail: 'Import and export P6 XER, Spider Project JSON and the weekly Excel vessel Gantt with round-trip proof on real files.' },
    { name: 'B. Visualisation', detail: 'Vertical timeline (time-location) chart, multi-level WBS Gantt, resource histograms, PNG export.' },
    { name: 'C. Progress and baselines', detail: 'Data date, actuals, remaining duration, named baselines with variance, scenarios, complete DCMA 14-point.' },
    { name: 'D. Forensic delay', detail: 'Fragnet TIA per AACE 29R-03 MIP 3.7, windows analysis, concurrency flags, EoT report with method and assumptions.' },
    { name: 'E. Offshore optimisation', detail: 'Activity modes, vessel calendars with weather downtime, cost objectives including day rates and LDs.' },
    { name: 'F. Agent', detail: 'All capabilities reachable from chat through proposals; never a direct edit; answers cite their source.' },
    { name: 'G. Invariants', detail: 'Engine self-tests and benchmark invariants stay green on every change; no number is invented.' },
  ],
  coreFeatures: milestones.map((m, i) => ({ name: `${i + 1}. ${m.name}`, detail: `${m.summary} Sub-features: ${m.subfeatures.map((s) => s[0]).join('; ')}.` })),
  userFlow: [
    { name: 'Import', detail: 'Enrico drops an XER, Spider JSON or Excel Gantt on the app; the project opens with WBS, calendars and resources.' },
    { name: 'Check', detail: 'He runs the DCMA suite and compares SchedMate CPM dates to the dates stored in the file.' },
    { name: 'Level and optimise', detail: 'He levels resources with AIRL and searches for a shorter or cheaper order.' },
    { name: 'Look', detail: 'He reads the vertical timeline per vessel or WBS and the P6-style Gantt.' },
    { name: 'Progress', detail: 'He sets the data date, enters actuals, saves a baseline and creates scenarios.' },
    { name: 'Assess', detail: 'He inserts a delay fragnet, runs the TIA and exports the EoT tables.' },
    { name: 'Export', detail: 'He exports XER for P6, JSON for Spider or the Excel Gantt for the weekly update.' },
    { name: 'Ask', detail: 'He asks the agent for any of the above and accepts or rejects its proposal.' },
  ],
  architectureNote: 'Vite + React 18 app; src/engine/engine.js is the trusted maths (self-tested); src/io/* are format adapters producing the engine project model; src/agent/* turns chat into proposals; views render a flat values object from App.jsx.',
  architectureDiagram: [
    'sequenceDiagram',
    '  participant E as Enrico',
    '  participant U as App views',
    '  participant I as io adapters',
    '  participant G as Engine',
    '  participant A as Agent',
    '  E->>U: Drop XER / Spider JSON / Excel Gantt',
    '  U->>I: parse file',
    '  I->>G: project model',
    '  G-->>U: CPM, AIRL, drag, DCMA',
    '  E->>A: ask in chat',
    '  A->>G: evaluate proposal',
    '  A-->>E: proposal with before and after',
    '  E->>U: accept',
    '  U->>G: apply and reschedule',
    '  E->>I: export',
    '  I-->>E: XER / JSON / XLSX',
  ].join('\n'),
  schemaNote: 'In-memory project model plus localStorage for baselines, scenarios, best orders and chat.',
  schemaDiagram: [
    'erDiagram',
    '  PROJECT ||--o{ ACTIVITY : has',
    '  PROJECT ||--o{ RESOURCE : has',
    '  PROJECT ||--o{ CALENDAR : has',
    '  ACTIVITY ||--o{ RELATIONSHIP : preds',
    '  ACTIVITY ||--o{ ASSIGNMENT : req',
    '  PROJECT ||--o{ BASELINE : snapshots',
    '  PROJECT ||--o{ SCENARIO : variants',
    '  SCENARIO ||--o{ FRAGNET : tia',
    '  PROJECT {',
    '    string key',
    '    string name',
    '    string defaultCal',
    '    date day0',
    '    date dataDate',
    '  }',
    '  ACTIVITY {',
    '    string id',
    '    string name',
    '    int dur',
    '    string wbs',
    '    string cal',
    '    date actStart',
    '    date actFinish',
    '    int remain',
    '  }',
    '  RELATIONSHIP {',
    '    string pred',
    '    string type',
    '    int lag',
    '  }',
  ].join('\n'),
  techStackNote: 'Kept as the prototype: plain JS so the verified engine is reused byte-for-byte.',
  techStack: [
    { layer: 'App', items: [{ name: 'Vite 5, React 18, plain JSX', reason: 'Faithful port of the verified prototype.' }] },
    { layer: 'Engine', items: [{ name: 'engine.js (CPM, AIRL, memetic search, drag, DCMA)', reason: 'Self-tested invariants: j30 = 43, j12051_2 = 227 d.' }] },
    { layer: 'Interchange', items: [{ name: 'src/io: xer.js, spider.js, xlsxGantt.js', reason: 'P6, Spider and the weekly Excel Gantt.' }] },
    { layer: 'Agent', items: [{ name: 'Rule-based intents plus optional Ollama', reason: 'The model never edits the schedule directly.' }] },
    { layer: 'Quality', items: [{ name: 'Node test scripts, Playwright drives', reason: 'test:engine, test:agent, test:xer, test:spider, test:xlsx, test:timeline.' }] },
  ],
};

const at = Date.UTC(2026, 8, 23);
const project = {
  id: 'schedmate',
  name: 'SchedMate AIRL Scheduling Engine',
  slug: 'schedmate',
  idea: 'Bring the AIRL Scheduling Engine to PlanLab.ai level: XER, Spider JSON and Excel Gantt interchange, vertical timeline, progress and baselines, scenarios, TIA for EoT, multi-mode and vessel calendars, and a scheduling agent that covers every task through proposals.',
  language: 'en',
  status: 'ready',
  tagline: 'PlanLab-level scheduling, offline, on your own files.',
  stackMode: 'ai',
  stackChoice: '',
  answers: [],
  research: null,
  prd,
  prdMarkdown: prdToMarkdown({ name: 'SchedMate AIRL Scheduling Engine', language: 'en', research: null }, prd),
  createdAt: at,
  updatedAt: at,
  features,
};

writeFileSync(resolve(here, 'schedmate.json'), `${JSON.stringify(project, null, 2)}\n`);
console.log(`${features.length} features, ${taskId} tasks -> ${resolve(here, 'schedmate.json')}`);
