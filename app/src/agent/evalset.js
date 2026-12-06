// Accuracy benchmark for the scheduling agent, on the built-in construction
// project (E.buildConstruction, "Riverside Depot"). Each case is a request a
// planner might type and the one edit it must turn into: operation, value
// and the exact activities touched. test:agent holds the rule parser to
// 100 %; the Models tab runs the same cases through the connected model.
import { resolveEditIntent } from './agent.js';
import { parseDashIntent, resolveDash } from './dashChat.js';
import { TEMPLATES } from '../dashboard/templates.js';
import { CATALOGUE } from '../dashboard/catalogue.js';

const PILING = ['A7', 'A8'];
const SUPER = ['A14', 'A15', 'A16', 'A17'];
const ENVELOPE = ['A18', 'A19', 'A20'];

export const EVAL_CASES = [
  // canonical wording (PlanLab templates)
  { q: 'Add 50% to the duration of all #Piling activities', kind: 'multiply_duration', value: 1.5, ids: PILING },
  { q: 'Add 3 days lag after every #Piling activity', kind: 'add_lag_after', value: 3, ids: PILING },
  { q: 'Delay #Superstructure by 10 days', kind: 'delay_start', value: 10, ids: SUPER },
  { q: 'Reduce the duration of #A14 by 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'] },
  { q: 'Set the duration of #A20 to 4 days', kind: 'set_duration', value: 4, ids: ['A20'] },
  { q: 'Add 2 days to the duration of #A3', kind: 'add_duration_days', value: 2, ids: ['A3'] },
  { q: 'Double the duration of #A5', kind: 'multiply_duration', value: 2, ids: ['A5'] },
  { q: 'Halve the duration of #A27', kind: 'multiply_duration', value: 0.5, ids: ['A27'] },
  { q: 'Increase the duration of #MEP by 10%', kind: 'multiply_duration', value: 1.1, ids: ['A21', 'A22', 'A25', 'A29'] },
  { q: '#"Steel frame A" needs 3 Steel crew', kind: 'set_resource', value: 3, ids: ['A14'] },
  // everyday paraphrases
  { q: 'Extend #A7 by 3 days', kind: 'add_duration_days', value: 3, ids: ['A7'] },
  { q: 'Make #A12 take 2 days longer', kind: 'add_duration_days', value: 2, ids: ['A12'] },
  { q: 'Shorten #A16 by 2 days', kind: 'add_duration_days', value: -2, ids: ['A16'] },
  { q: 'Crash #A24 by 1 day', kind: 'add_duration_days', value: -1, ids: ['A24'] },
  { q: 'Push #A18 back by 5 days', kind: 'delay_start', value: 5, ids: ['A18'] },
  { q: 'Postpone #Envelope by 4 days', kind: 'delay_start', value: 4, ids: ENVELOPE },
  { q: 'Slip #A21 by 3 days', kind: 'delay_start', value: 3, ids: ['A21'] },
  { q: '#A9 should take 5 days', kind: 'set_duration', value: 5, ids: ['A9'] },
  { q: 'Change #A26 to 4 days', kind: 'set_duration', value: 4, ids: ['A26'] },
  { q: 'Make the steel frames 10% faster', kind: 'multiply_duration', value: 0.9, ids: ['A14', 'A15'] },
  { q: 'Piling will be 25% slower', kind: 'multiply_duration', value: 1.25, ids: PILING },
  { q: 'Extend #Envelope by 20%', kind: 'multiply_duration', value: 1.2, ids: ENVELOPE },
  { q: 'Make #A17 twice as long', kind: 'multiply_duration', value: 2, ids: ['A17'] },
  { q: 'Put a 2 day gap after #A11', kind: 'add_lag_after', value: 2, ids: ['A11'] },
  { q: 'Add a 1 week buffer before #A29', kind: 'add_lag_before', value: 7, ids: ['A29'] },
  { q: 'Lengthen #A2 by 1 week', kind: 'add_duration_days', value: 7, ids: ['A2'] },
  { q: 'Give #A6 3 more days', kind: 'add_duration_days', value: 3, ids: ['A6'] },
  { q: '#A10 needs 2 extra days', kind: 'add_duration_days', value: 2, ids: ['A10'] },
  { q: 'Cut 2 days off #A4', kind: 'add_duration_days', value: -2, ids: ['A4'] },
  { q: 'Reduce #Piling by 1 day', kind: 'add_duration_days', value: -1, ids: PILING },
  { q: 'Speed up #A25 by 15%', kind: 'multiply_duration', value: 0.85, ids: ['A25'] },
  { q: 'Excavation will take 30% longer', kind: 'multiply_duration', value: 1.3, ids: ['A4', 'A5'] },
  { q: 'Hold #A19 for 2 days', kind: 'delay_start', value: 2, ids: ['A19'] },
  { q: 'Make #A28 last 7 days', kind: 'set_duration', value: 7, ids: ['A28'] },
  { q: 'Change the duration of #A3 to 4', kind: 'set_duration', value: 4, ids: ['A3'] },
  { q: 'Add 2 days to #A13', kind: 'add_duration_days', value: 2, ids: ['A13'] },
  { q: 'Add 1 week to #A23', kind: 'add_duration_days', value: 7, ids: ['A23'] },
];

// WF-T03: plain questions answered in the thread with the value and its source (agent/answers.js ANSWER_ROUTES, answersApp.js). Each must route to
// `route` by its wording alone; test:agent holds the router to 100 % and checks no edit case, catalogue case or analysis preset is taken.
export const ANSWER_CASES = [
  { q: 'Draft the weekly status email for the client', route: 'draft' },
  { q: 'write the monthly update narrative', route: 'draft' },
  { q: 'Write the basis of schedule', route: 'draft' },
  { q: 'Draft the EoT notice letter for the late steel delivery', route: 'draft' },
  { q: 'milestone forecast table for the monthly report', route: 'draft' },
  { q: 'print the 3-week look-ahead for the site meeting', route: 'draft' },
  { q: 'weekly one-pager for Monday', route: 'draft' },
  { q: 'Draft the MPR schedule section', route: 'draft' },
  { q: "make 5 slides for tomorrow's progress meeting", route: 'draft' },
  { q: 'Analyze this schedule', route: 'review' },
  { q: 'Review this schedule', route: 'review' },
  { q: 'Can you check this programme?', route: 'review' },
  { q: 'What is the CPI?', route: 'evm' },
  { q: 'CPI, SPI, EAC?', route: 'evm' },
  { q: 'What is the SPI', route: 'evm' },
  { q: 'What is the EAC and the ETC?', route: 'evm' },
  { q: 'What is the BAC?', route: 'evm' },
  { q: 'Why is CPI red?', route: 'evm' },
  { q: 'Explain the cost and schedule variance for the report', route: 'evm' },
  { q: 'When is the forecast finish of milestone Handover?', route: 'milestone' },
  { q: 'Milestone forecast vs baseline for the monthly report', route: 'milestone' },
  { q: 'What is the project finish date?', route: 'finish' },
  { q: 'When do we finish?', route: 'finish' },
  { q: "What's the forecast finish?", route: 'finish' },
  { q: 'How many activities are critical?', route: 'critcount' },
  { q: 'How many critical activities are there?', route: 'critcount' },
  { q: 'What changed since last update?', route: 'changed' },
  { q: 'What changed since last month?', route: 'changed' },
  { q: 'Why did the finish move?', route: 'changed' },
  { q: 'Steel for A14 arrives 8 working days late, what EoT do we get?', route: 'tia' },
  { q: 'What extension of time do we get?', route: 'tia' },
  { q: 'Run a TIA: late permits hold up A7 by 5 days', route: 'tia' },
  { q: 'Show the 3-week look-ahead', route: 'lookahead' },
  { q: 'look-ahead 3 weeks', route: 'lookahead' },
  { q: 'Which activities slipped against the baseline?', route: 'variance' },
  { q: 'Variance vs baseline', route: 'variance' },
  { q: 'Did the critical path change?', route: 'cpchange' },
  { q: 'How did the critical path change since the last version?', route: 'cpchange' },
  { q: 'Save this as the baseline', route: 'baseline' },
  { q: 'Set baseline', route: 'baseline' },
  { q: 'Save this as a new version', route: 'saveversion' },
  { q: 'Save version', route: 'saveversion' },
  { q: 'Export to XER', route: 'export' },
  { q: 'Export the schedule to P6', route: 'export' },
  // WF-T13 progress (agent/progressChat.js PROGRESS_ROUTES)
  { q: 'What is due but not reported?', route: 'progmissing' },
  { q: 'What should have started but has not been reported?', route: 'progmissing' },
  { q: 'Make progress request sheets per discipline', route: 'progsheets' },
  { q: 'Set rules of credit for piping: erect 60, weld 30, test 10', route: 'credit' },
  { q: 'Move the data date to Friday and reschedule (retained logic)', route: 'datadate' },
  { q: 'Clean up out-of-sequence progress', route: 'oos' },
  { q: 'write the monthly progress report', route: 'draft' },
  { q: 'Review this update', route: 'draft' },
  { q: 'answer these comments', route: 'draft' },
  { q: 'close the period', route: 'draft' },
  { q: 'Prepare the baseline submission package for the client', route: 'draft' },
  // WF-T11 contract notices, key dates and claims (agent/claims.js CLAIM_ROUTES)
  { q: 'Which notices are due or time-barred this week?', route: 'notices' },
  { q: 'Which contract notices are due in the next 14 days?', route: 'notices' },
  { q: 'Check the schedule against the contract key dates', route: 'keydates' },
  { q: 'Are we meeting the contract milestones?', route: 'keydates' },
  { q: 'Build the chronology for EV-01', route: 'chronology' },
  { q: 'Is there concurrency in window 2?', route: 'concurrency' },
  { q: 'Should we accelerate or pay the LDs?', route: 'accelld' },
  { q: 'If we accelerate instead of claiming, what does it cost against the liquidated damages?', route: 'accelld' },
  { q: 'What is the prolongation cost of EV-01..EV-03?', route: 'prolong' },
  { q: 'Review the other side\'s EoT claim schedule', route: 'claimreview' },
  // WF-T18 files in and out (agent/filesChat.js FILE_ROUTES)
  { q: 'Send this update back to P6', route: 'p6back' },
  { q: 'Run the round-trip check before I hand the file back to P6', route: 'p6back' },
  { q: 'Print the Gantt A3 landscape for the wall', route: 'print' },
  { q: 'Excel look-ahead for the site team, 3 weeks, by area', route: 'laxlsx' },
  { q: 'The subcontractor sent an .mpp file', route: 'mpp' },
  { q: 'Merge the subcontractor schedule into the master', route: 'merge' },
  // WF-T17 planning (agent/planChat.js PLAN_ROUTES, after every route above)
  { q: "Make this schedule DCMA-clean for Friday's submission", route: 'subqa' },
  { q: 'Is the schedule ready for submission?', route: 'subqa' },
  { q: 'Fix lags', route: 'fixlags' },
  { q: 'Fix hard constraints', route: 'fixhard' },
  { q: 'Is the critical path credible?', route: 'cpreview' },
  { q: 'Review the logic and driving path before issue', route: 'cpreview' },
  { q: 'Set a 6-day working week calendar with 1 May 2027 as a holiday', route: 'calendar' },
  { q: 'Which activities have no discipline code?', route: 'uncoded' },
  { q: 'Load resources: 4 welders on all Install activities', route: 'resload' },
  { q: 'Which templates do we have?', route: 'template' },
  { q: 'New schedule for a 3 storey office building starting 5 January 2027', route: 'newsched' },
  { q: 'Make this schedule realistic', route: 'schedgen' }, // T-GEN-01 SchedGen enrichment (schedgen/intent.js)
  { q: 'How many days can we claim for the late steel?', route: 'claimdays' },
  { q: "Which new events are in this week's letters?", route: 'weekevents' },
  { q: 'Which activities become critical then?', route: 'critthen' },
  { q: 'Draft a reservation of rights for the late steel', route: 'rights' },
];

// WF-T15: project controls wording (agent/controlAnswers.js CONTROL_ROUTES, checked before the plain answers). route 'draft' = the Drafts
// route of ANSWER_CASES (one-pager, slides, steering deck). test:control-kpis holds every case and checks no other case set is taken.
export const CONTROL_CASES = [
  { q: 'one-pager for the PM meeting', route: 'draft' },
  { q: 'slides for the weekly meeting', route: 'draft' },
  { q: 'make the monthly meeting slides', route: 'draft' },
  { q: 'make the steering committee deck for this month', route: 'draft' },
  { q: 'KPI dashboard this week', route: 'kpi' },
  { q: 'What are the KPIs this week?', route: 'kpi' },
  { q: 'weekly management dashboard', route: 'kpi' },
  { q: 'trend over the updates', route: 'trend' },
  { q: 'trend since baseline for the monthly report', route: 'trend' },
  { q: 'show the finish trend, BEI and SPI(t) over the versions', route: 'trend' },
  { q: 'warn me when CPI < 0.95 or float erodes', route: 'warn' },
  { q: 'alert me if SPI drops below 0.9', route: 'warn' },
  { q: 'show my warning rules', route: 'warn' },
  { q: 'S-curve planned vs actual', route: 'scurve' },
  { q: 'planned vs actual progress curve for the monthly report', route: 'scurve' },
  { q: 'milestone trend analysis', route: 'mta' },
  { q: 'MTA for the key milestones', route: 'mta' },
  { q: 'portfolio status', route: 'portfolio' },
  { q: 'roll-up of all my projects for the PMO', route: 'portfolio' },
  { q: 'manpower histogram peak', route: 'manpower' },
  { q: 'when is the manpower peak in the next 3 months?', route: 'manpower' },
];

// HUB-021 / HUB-022: feature questions. The rule path (no model) must answer each from the feature catalogue (agent/catalogue.js) with an
// Open chip for `feature`, and propose no edit; test:agent asks every one through the chat. Data only, so this file stays light.
export const CATALOGUE_CASES = [
  { q: 'Where do I set public holidays?', feature: 'F03' },
  { q: 'Where do I set calendars?', feature: 'F03' },
  { q: 'How do I run a Monte Carlo risk analysis?', feature: 'F66' },
  { q: 'Which screen shows earned value?', feature: 'F46' },
  { q: 'What is SolvaHealth?', feature: 'F85' },
  { q: 'Open the knowledge base', feature: 'F87' },
  { q: 'How do I change the theme?', feature: 'F56' },
  { q: 'Di mana saya mengatur hari libur?', feature: 'F03' },
];

// DSH-030..032 (PRD 7.5): dashboard requests on the construction demo with the Executive summary template as the board. Each must parse to
// its tool with these arguments (page / widget words resolved to ids on that board); test:agent and test-dashboard-agent hold the rules to 100 %.
export const DASH_CASES = [
  { q: 'make me an executive dashboard', tool: 'create_from_template', args: { template: 'tpl-exec' } },
  { q: 'add a banana curve for phase 2', tool: 'add_widget', args: { catalogue: 'C08', owner: { type: 'wbs', id: 'Groundworks & foundations' } } },
  { q: 'show cash flow monthly, cumulative', tool: 'add_widget', args: { catalogue: 'C17', period: 'month', cumulative: true } },
  { q: 'remove the pie', tool: 'remove_widget', args: { widget: 'w6', page: 'page-tpl-exec' } },
  { q: 'why is SPI red', tool: 'explain_widget', args: { widget: 'w3', colour: 'red', measure: 'spi' } },
  { q: 'write me a custom javascript chart for crane lifts', tool: 'refuse_code', args: {} },
  { q: 'move the milestone tracker to the top', tool: 'move_widget', args: { widget: 'w9', y: 0 } },
  { q: 'make the banana curve full width', tool: 'resize_widget', args: { widget: 'w5', w: 12 } },
  { q: 'change the pie to a bar chart', tool: 'set_query', args: { widget: 'w6', form: 'histogram' } },
  { q: 'show the banana curve monthly', tool: 'set_query', args: { widget: 'w5', period: 'month' } },
  { q: 'filter the dashboard to superstructure', tool: 'set_filters', args: { wbs: 'Superstructure' } },
  // DFS-010: format requests (the series by name on the board, the one tile the format fits when none is named)
  { q: 'make the late curve red', tool: 'format_widget', args: { widget: 'w5', format: { series: { 'Late (ALAP) cumulative': { color: '#DC2626' } } } } },
  { q: 'hide the legend', tool: 'format_widget', args: { widget: 'w5', format: { legend: { position: 'hidden' } } } },
  { q: 'top 5 only on the pie', tool: 'format_widget', args: { widget: 'w6', format: { sort: { by: 'value', dir: 'desc' }, top: { n: 5, from: 'top', other: true } } } },
  { q: 'start the axis at zero', tool: 'format_widget', args: { widget: 'w5', format: { axes: { y: { min: 0 } } } } },
  { q: 'show data labels on the banana curve', tool: 'format_widget', args: { widget: 'w5', format: { labels: { show: true } } } },
  { q: 'put the legend at the bottom', tool: 'format_widget', args: { widget: 'w5', format: { legend: { position: 'bottom' } } } },
  // every render form by its everyday name (FORM_ALIAS), as a change of form and, for the catalogue rows of the dense / structure forms, as an add
  { q: 'change the pie to a heat map', tool: 'set_query', args: { widget: 'w6', form: 'heatmap' } },
  { q: 'show the banana curve as small multiples', tool: 'set_query', args: { widget: 'w5', form: 'smallmultiples' } },
  { q: 'change the DCMA check bar to a sparkline table', tool: 'set_query', args: { widget: 'w7', form: 'sparktable' } },
  { q: 'turn the pie into a bullet chart', tool: 'set_query', args: { widget: 'w6', form: 'bullet' } },
  { q: 'show the milestone tracker as a KPI with trend', tool: 'set_query', args: { widget: 'w9', form: 'kpispark' } },
  { q: 'change the banana curve to an S curve', tool: 'set_query', args: { widget: 'w5', form: 'scurve' } },
  // AUTO-DASH AD-60..63: the four new forms by name
  { q: 'change the pie to a bridge', tool: 'set_query', args: { widget: 'w6', form: 'waterfall' } },
  { q: 'turn the pie into a stage bar', tool: 'set_query', args: { widget: 'w6', form: 'stagebar' } },
  { q: 'show the banana curve as a status strip', tool: 'set_query', args: { widget: 'w5', form: 'statusstrip' } },
  { q: 'show the milestone tracker as a milestone trend analysis', tool: 'set_query', args: { widget: 'w9', form: 'mta' } },
  { q: 'change the milestone tracker to an MTA', tool: 'set_query', args: { widget: 'w9', form: 'mta' } },
  { q: 'change the pie to a tornado chart', tool: 'set_query', args: { widget: 'w6', form: 'tornado' } },
  { q: 'change the DCMA check bar to a waterfall', tool: 'set_query', args: { widget: 'w7', form: 'waterfall' } },
  { q: 'show the pie as a doughnut', tool: 'set_query', args: { widget: 'w6', form: 'pie' } },
  { q: 'change the banana curve to a scatter plot', tool: 'set_query', args: { widget: 'w5', form: 'scatter' } },
  { q: 'change the milestone tracker to a gantt strip', tool: 'set_query', args: { widget: 'w9', form: 'ganttstrip' } },
  { q: 'change the DCMA check bar to horizontal bars', tool: 'set_query', args: { widget: 'w7', form: 'ranked' } },
  { q: 'change the pie to status chips', tool: 'set_query', args: { widget: 'w6', form: 'chips' } },
  { q: 'change the banana curve to a time-location chart', tool: 'set_query', args: { widget: 'w5', form: 'timeloc' } },
  { q: 'change the milestone tracker to a network diagram', tool: 'set_query', args: { widget: 'w9', form: 'network' } },
  { q: 'add a heat map', tool: 'add_widget', args: { catalogue: 'C44' } },
  { q: 'add small multiples of resource load', tool: 'add_widget', args: { catalogue: 'C45' } },
  { q: 'add a sparkline table', tool: 'add_widget', args: { catalogue: 'C46' } },
  { q: 'add a bullet chart of progress', tool: 'add_widget', args: { catalogue: 'C47' } },
  { q: 'add a KPI with trend', tool: 'add_widget', args: { catalogue: 'C48' } },
  { q: 'add a scatter of finish against cost', tool: 'add_widget', args: { catalogue: 'C31' } },
  { q: 'add the network diagram', tool: 'add_widget', args: { catalogue: 'C33' } },
  { q: 'add a gantt strip', tool: 'add_widget', args: { catalogue: 'C34' } },
  { q: 'add the materials gantt', tool: 'add_widget', args: { catalogue: 'C11' } },
  { q: 'show the distribution of durations', tool: 'add_widget', args: { catalogue: 'C30' } },
  // DFS-009 the format painter and DFS-020 the page style through the proposal card
  { q: 'paint the banana curve onto the cost page', cost: true, tool: 'paint_format', args: { widget: 'w5', to: 'page-cost' } },
  { q: 'paint this tile onto the cost page', cost: true, tool: 'paint_format', args: { widget: undefined, to: 'page-cost' } },
  { q: 'copy the format of the banana curve to every tile', cost: true, tool: 'paint_format', args: { widget: 'w5', to: undefined } },
  { q: 'use the Ledger style', tool: 'set_page_style', args: { style: { name: 'Ledger' } } },
  { q: 'make this page dark', tool: 'set_page_style', args: { page: undefined, style: { mode: 'dark' } } },
  { q: 'use the B4 style on the cost page', cost: true, tool: 'set_page_style', args: { page: 'page-cost', style: { name: 'B4' } } },
  { q: 'switch the dashboard to the tide skin', tool: 'set_page_style', args: { style: { skin: 'tide' } } },
  { q: 'make the cost page light', cost: true, tool: 'set_page_style', args: { page: 'page-cost', style: { mode: 'light' } } },
];
/** the cost the DASH_CASES see: each activity's crew rate x units x duration as a fixed amount (the rated fallback, no inputs needed) */
export const dashEvalCtx = (project) => ({ startIso: '2024-07-15', priced: Object.fromEntries(project.activities.map(a => [a.id, { td: 0,
  fixed: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (((project.resources || []).find(r => r.id === k) || {}).rate || 0) * a.dur, 0) }]).filter(([, c]) => c.fixed > 0)) });
/** the board the DASH_CASES are asked on: one page of the Executive summary template; with cost, a Cost page with one KPI-with-trend tile (painter and style targets) */
const F0 = { wbs: 'All', phase: 'All', responsible: 'All', period: 'week' };
export const dashEvalBoard = (cost = false) => ({ boards: { pages: [{ id: 'page-tpl-exec', title: TEMPLATES[0].name, filters: F0, widgets: TEMPLATES[0].widgets },
  ...(cost ? [{ id: 'page-cost', title: 'Cost', filters: F0, widgets: [{ ...CATALOGUE.find(c => c.id === 'C48').description, id: 'c1', layout: { x: 0, y: 0, w: 6, h: 4 } }] }] : [])] } });
/** the board a case is asked on: the cases marked cost: true see the Cost page too */
export const dashCaseBoard = (c) => dashEvalBoard(!!c.cost);
/** the rule parser's call for one request on `dash` -> { tool, args } | null */
export const dashAnswer = (project, schedule, dash, q, ctx = dashEvalCtx(project)) => resolveDash({ project, schedule, dash, ctx }, parseDashIntent(project, q));
export function scoreDashCase(c, got) {
  if (!got) return { pass: false, why: 'not read as a dashboard request' };
  if (got.tool !== c.tool) return { pass: false, why: `tool ${got.tool}, want ${c.tool}` };
  const off = Object.keys(c.args).filter(k => JSON.stringify(got.args[k]) !== JSON.stringify(c.args[k]));
  return off.length ? { pass: false, why: off.map(k => `${k} ${JSON.stringify(got.args[k])}, want ${JSON.stringify(c.args[k])}`).join('; ') } : { pass: true, why: '' };
}

const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-6;

/** got = { kind, value, ids } (or null when nothing was proposed). */
export function scoreCase(c, got) {
  if (!got || !got.kind || got.kind === 'unknown') return { pass: false, why: 'no edit proposed' };
  if (got.kind !== c.kind) return { pass: false, why: `operation ${got.kind}, want ${c.kind}` };
  if (!near(got.value, c.value)) return { pass: false, why: `value ${got.value}, want ${c.value}` };
  const a = [...new Set(got.ids || [])].sort().join(','), b = [...c.ids].sort().join(',');
  if (a !== b) return { pass: false, why: `scope ${a || '∅'}, want ${b}` };
  return { pass: true, why: '' };
}

/** Rule parser answer for one request, in scoreCase's shape. */
export function rulesAnswer(project, q) {
  const r = resolveEditIntent(project, q);
  return r.kind === 'unknown' ? null : { kind: r.kind, value: r.value, ids: [...new Set((r.proposal ? r.proposal.edits : []).map(e => e.activityId))] };
}

/** solve(q) → { kind, value, ids } | null, sync or async. */
export async function runEval(solve, cases = EVAL_CASES) {
  const rows = [];
  for (const c of cases) {
    let got = null, err = '';
    try { got = await solve(c.q); } catch (e) { err = e.message; }
    const s = err ? { pass: false, why: err } : scoreCase(c, got);
    rows.push({ q: c.q, ...s, got });
  }
  const pass = rows.filter(r => r.pass).length;
  return { pass, total: rows.length, pct: Math.round((100 * pass) / rows.length), rows };
}
