// Planner-job template pack: ready-made prompts grouped by what a planner is trying to do (change the schedule, ask what if, level resources, read the
// critical path, price risk and cost, recover, check health, report, support a claim), the way PlanLab's solution areas are grouped
// (docs/references/planlab-templates.md). It EXTENDS the one catalogue: templates.js appends PACK_TEMPLATES to QUERY_TEMPLATES, so the Templates
// popover, templateGroups() and allTemplateIds() show it without a second list. No cues of its own: classifyQuery() on a typed prompt is unchanged.
//
// Each template: id, category, title, text (the prompt, with {placeholders}), route, description.
//   route = where agentSend (state/agentChat.js) sends the filled prompt:
//     query       matchQuery answers it (read-only; Level / Optimize replan what is on screen)
//     edit        resolveEditIntent / parseStructural make a proposal card, the planner Accepts
//     generative  resolveGenerativeIntent / chatWire make a scenario (what-if) or a strategy table
//     analysis    detectAnalysisIntent -> agent/analysisTools.js (needs a prompt without '#')
//   placeholders: {wbs} busiest WBS phase (#mention)  {act} longest activity (#mention)  {actId} / {actName} the same activity, plain text
//                 {res} the most-used resource, plain name  {pct} 10
// scripts/test-agent-templates.mjs sends every template, filled on seven synthetic projects, Riverside and a Spider road, and checks the route.

export type TemplateRoute = 'query' | 'edit' | 'generative' | 'analysis';

export interface PackTemplate {
  id: string;
  category: string;
  priority: number;
  title: string;
  text: string;
  route: TemplateRoute;
  description: string;
  mapsTo: string;
  scopeRules: string;
  intentKind: null;
  examples: string[];
  cues: string[];
}

export interface TemplateRef {
  kind: 'wbs' | 'activity' | 'resource';
  id: string;
  label: string;
}

export interface PackStarter {
  id: string;
  category: string;
  title: string;
  route: TemplateRoute;
  text: string;
}

export const PACK_CATEGORIES: Record<string, string> = {
  pack_change: 'Pack: schedule change',
  pack_whatif: 'Pack: delay and what-if',
  pack_resource: 'Pack: resources and levelling',
  pack_critical: 'Pack: critical path and float',
  pack_risk: 'Pack: risk',
  pack_cost: 'Pack: cost',
  pack_recovery: 'Pack: recovery and crash',
  pack_health: 'Pack: DCMA and health',
  pack_report: 'Pack: reporting',
  pack_forensic: 'Pack: forensic',
};

const ROUTE: Record<TemplateRoute, readonly [string, string]> = {
  query: ['agent.matchQuery', 'Read-only answer from the open plan (CPM, or the levelled / Spider RSC plan on screen).'],
  edit: ['propose_edits', 'Proposal card with before / after; nothing changes until Accept.'],
  generative: ['generative.applyIntent', 'Scenario or strategy table; hard logic always wins, the open schedule is not touched.'],
  analysis: ['analysisTools.answerAnalysis', 'Analysis module answer citing its source; no #mention in the prompt.'],
};
const t = (category: string, id: string, title: string, route: TemplateRoute, text: string, what: string): PackTemplate => ({
  id, category, priority: 50, title, text, route, description: title + '. ' + what,
  mapsTo: ROUTE[route][0], scopeRules: ROUTE[route][1], intentKind: null, examples: [text], cues: [],
});

export const PACK_TEMPLATES: readonly PackTemplate[] = [
  // schedule change
  t('pack_change', 'change-delay-phase', 'Delay a phase', 'edit', 'Delay {wbs} by 10 days', 'Push a WBS phase and see where the finish lands.'),
  t('pack_change', 'change-stretch-phase', 'Stretch a phase', 'edit', 'Add 20% to the duration of all {wbs} activities', 'Scale every duration in a phase up by a percentage.'),
  t('pack_change', 'change-shrink-phase', 'Shrink a phase', 'edit', 'Reduce the duration of all {wbs} activities by 15%', 'Scale every duration in a phase down by a percentage.'),
  t('pack_change', 'change-shorten-activity', 'Shorten one activity', 'edit', 'Shorten {act} by 2 days', 'Take whole days off one activity.'),
  t('pack_change', 'change-lag-after', 'Add lag after a phase', 'edit', 'Add 3 days lag after every {wbs} activity', 'Hold successors back, for example for curing or approval time.'),
  t('pack_change', 'change-insert-inspection', 'Insert an inspection', 'edit', 'Add inspection activity 5 days after {wbs} activities', 'Add an activity after every activity in a scope, with the links bridged.'),
  t('pack_change', 'change-remove-activity', 'Remove an activity', 'edit', 'Remove {act} activity', 'Delete an activity; its successors are re-linked to its predecessors.'),
  t('pack_change', 'change-start-constraint', 'Date constraint', 'edit', 'Make {act} start no earlier than day 30', 'Add a start-no-earlier-than constraint on the day grid.'),
  t('pack_change', 'change-assign-crew', 'Assign a crew', 'edit', 'Assign 1 {res} to {act}', 'Set the resource demand of an activity.'),
  // delay and what-if
  t('pack_whatif', 'whatif-weather-phase', 'Weather downtime on a phase', 'generative', "What if there's weather downtime during {wbs}", 'Scenario with standby days on one scope, compared with the open schedule.'),
  t('pack_whatif', 'whatif-delay-activity', 'Late delivery on one activity', 'edit', 'Delay {act} by 2 weeks', 'Push one activity back, for example an equipment delivery.'),
  t('pack_whatif', 'whatif-productivity', 'Productivity drop', 'edit', 'Productivity of all {wbs} is down 20%', 'Crew output down, so durations stretch.'),
  t('pack_whatif', 'whatif-double-duration', 'Twice as long', 'edit', 'Double the duration of {act}', 'Test a poor estimate on the longest activity.'),
  t('pack_whatif', 'whatif-phase-twice', 'Phase takes twice as long', 'generative', 'What if {wbs} takes twice as long?', 'Scenario for a whole phase running over, with the finish change.'),
  t('pack_whatif', 'whatif-phase-late', 'Phase starts three weeks late', 'generative', 'What if we delay {wbs} by 3 weeks?', 'Scenario for a late phase start, shown against the open schedule.'),
  // resources and levelling
  t('pack_resource', 'res-level', 'Level resources', 'query', 'Level resources', 'Resolve over-capacity with the levelling engine (AIRL, or Spider RSC on a Spider project).'),
  t('pack_resource', 'res-rc-duration', 'Resource-constrained duration', 'query', 'What is the resource-constrained duration?', 'Project length once resources are respected, next to the CPM length.'),
  t('pack_resource', 'res-usage', 'Resource usage', 'query', 'Show resource usage for {res}', 'Capacity, demand and the activities that use one resource.'),
  t('pack_resource', 'res-overload', 'Overloaded days', 'query', 'How many overloaded resource-days are there?', 'Count the resource-days above capacity on the plan.'),
  t('pack_resource', 'res-add-another', 'Add another crew or vessel', 'generative', 'What if we add another {res}?', 'Scenario with one more unit of the busiest resource.'),
  t('pack_resource', 'res-optimize', 'Optimise the order', 'query', 'Optimize the order', 'Search activity orderings for a shorter resource-constrained finish.'),
  t('pack_resource', 'res-sequence-strategies', 'Compare sequences', 'generative', 'Generate 5 sequencing strategies', 'Five different work orders, finish against cost.'),
  // critical path and float
  t('pack_critical', 'crit-path', 'Critical path', 'query', 'Show critical path', 'The zero-float chain and the project finish.'),
  t('pack_critical', 'crit-zero-float', 'Zero-float activities', 'query', 'Which activities have zero float?', 'List what cannot slip without moving the finish.'),
  t('pack_critical', 'crit-float-of', 'Float of an activity', 'query', 'What is the total float of {act}?', 'Total float in working days of the activity own calendar.'),
  t('pack_critical', 'crit-drag-top', 'Biggest delay driver', 'query', 'Which activity is causing the most delay?', 'Activities ranked by drag, the days each one adds to the finish.'),
  t('pack_critical', 'crit-drag-of', 'Drag of an activity', 'query', 'What is the drag of {act}?', 'Days removing the activity would take off the finish.'),
  t('pack_critical', 'crit-driving-path', 'Driving path', 'query', 'Show the driving path to {act}', 'The chain of driving predecessors behind one activity.'),
  t('pack_critical', 'crit-compare', 'Compare critical paths', 'query', 'Compare critical path', 'Baseline chain against the current one.'),
  t('pack_critical', 'crit-finish', 'Finish date of an activity', 'query', 'When does {act} finish?', 'Early start and finish of one activity on the plan on screen.'),
  // risk
  t('pack_risk', 'risk-p80', 'P80 finish', 'analysis', 'What is the P80 finish?', 'Monte Carlo finish at 80% confidence.'),
  t('pack_risk', 'risk-probability', 'Chance of meeting the date', 'analysis', 'What is the probability of finishing on time?', 'Probability of making the target date from the Monte Carlo run.'),
  t('pack_risk', 'risk-drivers', 'Risk drivers', 'analysis', 'What are the top risk drivers?', 'Activities and risks that put the finish at risk, by criticality.'),
  t('pack_risk', 'risk-identify', 'Identify risks', 'analysis', 'Identify the risks for this schedule', 'Proposed risk register entries with categories, to review and accept.'),
  t('pack_risk', 'risk-uncertainty', 'Three-point ranges', 'analysis', 'Apply three-point uncertainty ranges', 'Optimistic, most likely and pessimistic durations from a template.'),
  t('pack_risk', 'risk-weather-mc', 'Weather risk (Monte Carlo)', 'generative', 'What if there is weather risk with about {pct}% downtime on the overall schedule, give P50/P80/P90', 'Downtime as a risk: P50, P80 and P90 finish.'),
  // cost
  t('pack_cost', 'cost-curve', 'Time-cost curve', 'analysis', 'Show the time-cost curve', 'Cost of each step toward the least-duration plan.'),
  t('pack_cost', 'cost-acceleration', 'Cost of acceleration', 'analysis', 'What does acceleration cost?', 'Price of finishing earlier, from the crash data.'),
  t('pack_cost', 'cost-least', 'Least-cost crash', 'analysis', 'Crash to least cost', 'Cheapest set of compressions that recovers the time.'),
  t('pack_cost', 'cost-finish-earlier', 'Cost of finishing earlier', 'analysis', 'What does it cost to finish 10 days sooner?', 'Price of a given recovery, with the activities compressed.'),
  t('pack_cost', 'cost-crash-ranked', 'Cheapest activities to crash', 'query', 'Which activities are worth crashing?', 'Crashable activities ranked by cost per day saved.'),
  // recovery and crash
  t('pack_recovery', 'rec-accelerate', 'Pull an activity earlier', 'query', 'What activities do I need to accelerate to get {act} 2 weeks earlier?', 'Compression candidates on the path to one activity.'),
  t('pack_recovery', 'rec-crash-advice', 'What to crash', 'query', 'What should I crash?', 'Crash options by days saved and cost.'),
  t('pack_recovery', 'rec-halve', 'Halve an activity', 'edit', 'Halve the duration of {act}', 'A second shift or a bigger crew on the longest activity.'),
  t('pack_recovery', 'rec-double-crew', 'Double the crew', 'generative', 'Double the {res}', 'Scenario with twice the busiest resource.'),
  t('pack_recovery', 'rec-strategies', 'Finish-earlier strategies', 'generative', 'Generate 5 strategies to finish earlier', 'Strategies from the levers on this schedule, finish against cost.'),
  t('pack_recovery', 'rec-order-strategies', 'Re-sequence to recover', 'generative', 'Generate 5 sequencing strategies', 'Change the work order only; durations and crews stay as planned.'),
  // DCMA and health
  t('pack_health', 'health-dcma', 'DCMA checks', 'query', 'Run DCMA checks', 'Logic, leads, lags, float, critical path test and density checks.'),
  t('pack_health', 'health-assurance', 'Schedule assurance', 'query', 'Show schedule assurance', 'The assurance report with findings by check.'),
  t('pack_health', 'health-open-ends', 'Fix open ends', 'analysis', 'Fix open ends', 'Propose links for activities with no predecessor or successor.'),
  t('pack_health', 'health-score', 'Health score', 'analysis', 'What is the health score?', 'The composite health scorecard with version and data date.'),
  t('pack_health', 'health-quality', 'Quality score', 'analysis', 'What is the schedule quality score?', 'DCMA-based quality score and what drags it down.'),
  t('pack_health', 'health-logic', 'Logic checks', 'analysis', 'Run the logic checks', 'Loops, dangling logic and other guards on the network.'),
  t('pack_health', 'health-cleanse', 'Cleanse the logic', 'analysis', 'Cleanse the schedule', 'Proposed fixes for lead, lag and open-end findings.'),
  // reporting
  t('pack_report', 'rep-summary', 'Schedule summary', 'query', 'Show schedule summary', 'Counts, dates and critical chain on one card.'),
  t('pack_report', 'rep-pdf', 'Summary as PDF', 'query', 'Export schedule summary PDF', 'The summary as a printable report.'),
  t('pack_report', 'rep-duration', 'Project duration', 'query', 'How long is the project?', 'Finish date and working days from the plan on screen.'),
  t('pack_report', 'rep-lookahead', 'Next-month lookahead', 'query', 'Show me {wbs} activities for next month', 'What runs in a scope over the next month.'),
  t('pack_report', 'rep-monthly', 'Monthly metrics', 'analysis', 'Show the monthly metrics', 'Month-end progress and performance metrics.'),
  t('pack_report', 'rep-ready', 'Reports ready to issue', 'analysis', 'Which reports are ready to issue?', 'Which report pack modules have the data they need.'),
  t('pack_report', 'rep-changes', 'What changed', 'analysis', 'What changed since the last update?', 'Differences between the two latest versions.'),
  t('pack_report', 'rep-progress', 'Record progress', 'analysis', 'Record progress for this week', 'Start a progress update for the data date.'),
  // forensic
  t('pack_forensic', 'for-delay-analysis', 'Delay analysis summary', 'analysis', 'Summarise the delay analysis', 'Findings of the delay analysis windows and the entitlement so far.'),
  t('pack_forensic', 'for-eot', 'Extension of time', 'analysis', 'Draft the extension of time narrative', 'Entitlement narrative from the delay events and the register.'),
  t('pack_forensic', 'for-diff', 'Forensic diff', 'analysis', 'Run a forensic diff of the last two revisions', 'What changed between two revisions, grouped by cause.'),
  t('pack_forensic', 'for-fragnet', 'Build a fragnet', 'analysis', 'Build a fragnet for a 10 day delay to {actId}', 'A delay event as a fragnet to insert in a time impact analysis.'),
  t('pack_forensic', 'for-tia', 'Time impact analysis', 'analysis', 'Run a TIA for {actId}', 'Impact of a delay event on the completion date.'),
  t('pack_forensic', 'for-why-late', 'Why is it late', 'query', 'Why is the start of {actName} starting so late?', 'The driving predecessor behind a late start.'),
  t('pack_forensic', 'for-trace', 'Trace an activity', 'analysis', 'Trace {actId}', 'Logic path from the activity back to the project start.'),
];

const hash = (s: string): string => (/\s/.test(s) ? '#"' + s + '"' : '#' + s);
const by = <T>(list: readonly T[], score: (x: T) => number): T | null => list.reduce<T | null>((m, x) => (score(x) > (m ? score(m) : -Infinity) ? x : m), null); // first of the highest

/** a template -> { text, refs }: the placeholders pointed at real entities of the open project (the same refs shape as presets.fillPreset) */
export function fillTemplate(template: { text: string }, project: Record<string, any>): { text: string; refs: TemplateRef[] } {
  const acts: Array<Record<string, any>> = project.activities || [], res: Array<Record<string, any>> = project.resources || [];
  const span: Record<string, number> = {}, uses: Record<string, number> = {};
  for (const a of acts) { if (a.wbs) span[a.wbs] = (span[a.wbs] || 0) + (a.dur || 0); for (const r of Object.keys(a.req || {})) uses[r] = (uses[r] || 0) + 1; }
  const phase = by(Object.keys(span), (w) => span[w]) || (acts[0] ? String(acts[0].id) : '');
  const act = by(acts, (a) => Number(a.dur || 0)) || { id: '', name: '' };
  const crew = by(res.filter((r) => uses[r.id]), (r) => uses[r.id]) || res[0] || { id: '', name: '' };
  const refs: TemplateRef[] = [];
  const text = template.text.replace(/\{(wbs|act|actId|actName|res|pct)\}/g, (_m, k: string) => {
    if (k === 'pct') return '10';
    if (k === 'wbs') { refs.push({ kind: span[phase] != null ? 'wbs' : 'activity', id: phase, label: phase }); return hash(phase); }
    if (k === 'res') { refs.push({ kind: 'resource', id: crew.id, label: crew.name }); return crew.name; }
    refs.push({ kind: 'activity', id: act.id, label: act.id + ' ' + act.name });
    return k === 'act' ? hash(act.id) : k === 'actId' ? act.id : act.name;
  });
  return { text, refs };
}

/** one filled starter per category (the first template of each), for a starter list in a chat panel: [{ id, category, title, route, text }] */
export function packStarters(project: Record<string, any>): PackStarter[] {
  return Object.keys(PACK_CATEGORIES)
    .map((c) => PACK_TEMPLATES.find((x) => x.category === c)!)
    .map((x) => ({ id: x.id, category: x.category, title: x.title, route: x.route, text: fillTemplate(x, project).text }));
}
