import { computeCosts, solveCPM } from '../../engine/engine.js';
import { decisionWindow, decisionDelay } from '../../workspace/logic/decisionDelay.ts';
import { reportingAge } from '../../workspace/logic/reportingAge.ts';
import { rankScenarios } from '../../workspace/logic/scenarioRank.ts';
import { shiftAdvisor } from '../../workspace/logic/shiftAdvisor.ts';
import { mobilisation } from '../optimize/objective.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { isoOf } from '../../workspace/logic/projectProps.js';
import { nextReview } from '../../agent/plannerPolicy.ts';
import type { PrintActivity, PrintContext, PrintProject, PrintReportData, PrintReportSection, PrintReportTemplate } from './context.ts';

interface DecisionWindowRow {
  id: string;
  name: string;
  ls: number;
  floatWd: number;
  critical: boolean;
}

const template = (id: string, title: string, description: string, build: (c: PrintContext) => PrintReportData): PrintReportTemplate => ({ id: 'planlab-' + id, title, description, build });
const na = 'Not available';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const money = (n: unknown): string => num(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : na;
const date = (c: PrintContext, d: unknown): string => num(d) ? isoOf(d, c.startISO) : na;
const end = (c: PrintContext, t: number): string => date(c, finishDayOf(t));
const table = (title: string, headers: string[], rows: unknown[][], empty?: string): PrintReportSection => ({ title, headers, rows: rows.map(row => row.map(v => v == null || v === '' || (typeof v === 'number' && !num(v)) ? na : v)), empty });
const pack = (metrics: Record<string, unknown>, note: string, ...sections: PrintReportSection[]): PrintReportData => ({ metrics: Object.entries(metrics), note, sections });
const scope = (c: PrintContext): string => c.project.currency || 'project units';
const priced = (p: PrintProject): boolean => !!(p.dayCost || p.penaltyPerDay || p.resources?.some(r => (r.rate ?? 0) > 0));
const windows = (c: PrintContext): DecisionWindowRow[] => (decisionWindow(c.project, { solve: () => c.cpm }) as DecisionWindowRow[]).filter(a => num(a.floatWd));
const owner = (a: PrintActivity): string => a.responsible || a.owner || 'Unassigned';
const scenario = (c: PrintContext) => c.cards?.find(card => card.project === c.project);

function brief(c: PrintContext): PrintReportData {
  const card = scenario(c), p = c.project, open = windows(c), critical = open.filter(a => a.critical);
  const review = card?.review || nextReview(p as Parameters<typeof nextReview>[0], c.cpm as Parameters<typeof nextReview>[1], card?.probability, card?.actual == null && (card?.done ?? 0) > 0);
  const byId = new Map(c.rows.map(r => [r.id, r]));
  const sources = (c.cards || []).filter(a => a.review);
  return pack({ 'Forecast finish': end(c, c.cpm.makespan), 'Open tasks': open.length, 'Critical tasks': critical.length, 'Negative float': open.filter(a => a.floatWd < 0).length },
    `Skedy local decision policy. ${card?.review ? 'Recommendations from the scenario canvas.' : 'No scenario review attached. The policy uses the open schedule without simulated finish confidence.'} Review with the named owners before changing the plan.`,
    table('Recommended next step', ['Action', 'Basis', 'Review scope'], [[review.action, review.reason, card?.title || c.name]]),
    table('Priority work · ten lowest float values', ['ID', 'Activity', 'Owner', 'Finish', 'Float (wd)', 'Planner check'], open.slice(0, 10).map(a => {
      const r = byId.get(a.id)!;
      return [a.id, a.name, owner(r.activity), r.finish, a.floatWd, a.floatWd < 0 ? 'Test recovery against the deadline' : a.critical ? 'Confirm readiness and handoff' : 'Confirm remaining float'];
    }), 'No open tasks with calculated float.'),
    table('Canvas review log', ['Board', 'Changed activity', 'Action', 'Evidence'], sources.map(a => [a.title, a.driver || 'Reference', a.review!.action, a.review!.reason]), 'Open Print Studio from the scenario canvas to include board recommendations.'));
}
function delays(c: PrintContext): PrintReportData {
  const pending = new Set(c.rows.filter(r => r.activity.actStart == null && r.activity.status !== 'Active').map(r => r.id));
  const list = windows(c).filter(a => pending.has(a.id)), limit = c.rows.length > 3000 ? 0 : c.rows.length > 500 ? 3 : 10;
  const trials = list.slice(0, limit).map(a => {
    const results = [1, 5, 10].map(days => decisionDelay(c.project, a.id, days) as { ok: boolean; dFinishWd: number; dCost: number });
    const mid = results[1];
    return [a.id, a.name, date(c, a.ls), a.floatWd, ...results.map(r => r.ok ? r.dFinishWd : 'Not solved'), mid.ok && priced(c.project) ? money(mid.dCost) : na];
  });
  return pack({ 'Pending tasks': list.length, Tested: trials.length, 'Finish slips at +5 wd': trials.filter(r => typeof r[5] === 'number' && r[5] > 0).length },
    `Lowest float first. Each delay is tested independently by shifting incoming ties or a start constraint. Columns show project finish movement in working days, not cumulative impact. The five-day cost change includes time, idle and penalty costs in ${scope(c)}; unpriced plans show no cost.`,
    table('Decision sensitivity', ['ID', 'Activity', 'Latest start', 'Float (wd)', '+1 wd', '+5 wd', '+10 wd', 'Cost change at +5'], trials, limit ? 'No pending tasks to delay.' : 'Run one decision at a time for schedules above 3,000 activities.'));
}
function freshness(c: PrintContext): PrintReportData {
  const cut = c.project.dataDate;
  if (!Number.isInteger(cut) || cut! < 0) return pack({ 'Data date': 'Not set' }, 'Set a data date before evaluating progress age.', table('Status evidence', ['ID', 'Activity'], [], 'No dated update supplied.'));
  const activities = new Map(c.project.activities.map(a => [a.id, a]));
  const a = reportingAge(c.project, { today: cut, staleDays: 7, solve: () => c.cpm } as Parameters<typeof reportingAge>[1]) as {
    active: Array<{ id: string; name: string; asOf: number; age: number; stale: boolean }>;
    staleCount: number;
    missing: Array<{ id: string; name: string; plannedStart: number; lateBy: number }>;
  };
  return pack({ 'Review date': date(c, cut), Running: a.active.length, 'Over 7 days old': a.staleCount, 'Missing starts': a.missing.length },
    'Measured at the schedule data date, not today. A running task without its own progress date inherits the cutoff. Missing starts use the current CPM start, not a contractual baseline.',
    table('Running work · oldest updates first', ['ID', 'Activity', 'Status as of', 'Age (days)', 'Source', 'Follow-up'], a.active.map(r => [r.id, r.name, date(c, r.asOf), r.age, activities.get(r.id)?.progDate == null ? 'Cutoff fallback' : 'Activity update', r.stale ? 'Request update' : 'Within threshold']), 'No active tasks.'),
    table('Unreported starts', ['ID', 'Activity', 'Planned start', 'Days overdue'], a.missing.map(r => [r.id, r.name, date(c, r.plannedStart), r.lateBy]), 'No missing starts detected.'));
}
function choices(c: PrintContext): PrintReportData {
  const cards = (c.cards || []).filter((a): a is typeof a & { project: PrintProject } => Boolean(a.project?.activities?.length));
  if (cards.length < 2) return pack({ Comparison: 'Not run' }, 'Open the scenario canvas and choose Print Studio after comparing at least two boards.', table('Scenario ranking', ['Board', 'Finish'], [], 'A single plan cannot establish a preferred alternative.'));
  const costed = cards.every(a => priced(a.project)) && new Set(cards.map(a => a.project.currency)).size === 1;
  const models = cards.map(a => ({ name: a.title, project: a.project }));
  const solved = new Map(models.map(a => [a.project, solveCPM(a.project) as { ok: boolean; [key: string]: unknown }]));
  if ([...solved.values()].some(r => !r.ok)) throw Error('Resolve the scenario CPM errors before ranking boards.');
  const ranked = (rankScenarios as (m: unknown, s: unknown, c: unknown) => unknown)(models, (p: PrintProject) => solved.get(p), costed ? (p: PrintProject, res: unknown) => computeCosts(p, res).total : null) as Array<{
    rank: number; name: string; finish: number; delta: number; cost: number; base?: boolean; costDelta: number; score: number;
  }>;
  return pack({ Boards: cards.length, 'First ranked': ranked[0].name, Reference: cards[0].title, 'Best finish': end(c, Math.min(...ranked.map(a => a.finish))) },
    `Lower scores rank first. ${costed ? 'Finish and time, idle and penalty costs each carry equal weight after range normalization. Costs in ' + scope(c) + '.' : 'Finish only: no comparable cost basis across all boards.'} Deltas use the first board. No resource levelling or acceleration premium is included.`,
    table('Decision matrix', ['Rank', 'Board', 'CPM finish', 'Change (calendar days)', 'Modelled cost', 'Cost change', 'Score'], ranked.map(a => [a.rank, a.name, end(c, a.finish), a.delta, money(a.cost), a.base ? 'Reference' : money(a.costDelta), +a.score.toFixed(3)])),
    table('Canvas uncertainty · 250 trials, seed 7123, independent triangular durations at 85 / 100 / 130%', ['Board', 'Driver', 'Target', 'P50', 'P80', 'On target'], cards.filter(a => a.run && num(a.probability)).map(a => [a.title, a.driver || 'Reference', a.target, a.p50, a.p80, (a.probability! * 100).toFixed(1) + '%']), 'No simulated canvas runs attached.'));
}
function shifts(c: PrintContext): PrintReportData {
  const p = c.project, crit = c.cpm.critical;
  const isCrit = (id: string): boolean => crit instanceof Set ? crit.has(id) : Boolean(crit && crit[id]);
  const eligible = p.activities.filter(a => isCrit(a.id) && a.dur >= 2 && a.actStart == null && a.status !== 'Complete');
  const skip = eligible.length > 100 || c.rows.length > 1500;
  const res = skip ? null : shiftAdvisor(p, { factor: 2, premium: .5, limit: 12 }) as { rows?: Array<{ id: string; name: string; dur: number; newDur: number; gainWd: number; extraCost: number; saving: number; net: number }> };
  const rows = res?.rows || [], rates = new Map((p.resources || []).map(r => [r.id, r.rate || 0])), acts = new Map(p.activities.map(a => [a.id, a]));
  const costs = rows.map(a => { const ids = Object.keys(acts.get(a.id)?.req || {}); return ids.length > 0 && ids.every(id => (rates.get(id) ?? 0) > 0); });
  return pack({ 'Productivity assumption': '2×', 'Shift premium': '50%', 'Options shown': rows.length, 'Largest gain (wd)': rows.length ? Math.max(...rows.map(a => a.gainWd)) : na },
    `Single-activity screens only. Durations round up. Savings reflect time and penalties; premiums require resource rates. Values in ${scope(c)}. Confirm crew availability and fatigue limits. Gains cannot be added together.`,
    table('Critical work · options that improve finish', ['ID', 'Activity', 'Current (wd)', 'Test (wd)', 'Gain (wd)', 'Premium', 'Saving', 'Net'], rows.map((a, i) => [a.id, a.name, a.dur, a.newDur, a.gainWd, costs[i] ? money(a.extraCost) : na, p.dayCost || p.penaltyPerDay ? money(a.saving) : na, costs[i] && (p.dayCost || p.penaltyPerDay) ? money(a.net) : na]), skip ? 'Use the shift advisor directly above 100 critical candidates or 1,500 activities.' : 'No eligible shift change improved the forecast.'));
}
function crews(c: PrintContext): PrintReportData {
  const p = c.project, plan = c.cpm, mob = mobilisation(p as Parameters<typeof mobilisation>[0], plan as Parameters<typeof mobilisation>[1], 5);
  const costs = computeCosts(p, plan) as unknown as { idleByRes: Record<string, { peak: number; idleUnitDays: number; cost: number }> };
  const rows = (p.resources || []).map(r => {
    const v = costs.idleByRes[r.id], cap = r.cap ?? 0, visits = mob.byRes[r.id] || 0;
    return [r.id, r.name || r.id, cap, v.peak, visits, v.idleUnitDays, (r.rate ?? 0) > 0 ? money(v.cost) : na, v.peak > cap ? 'Resolve overload' : visits > 1 ? 'Review return dates' : 'Monitor'] as [string, string, number, number, number, number, string, string];
  }).filter(a => a[3] > 0).sort((a, b) => b[4] - a[4] || b[5] - a[5]);
  return pack({ 'Resources in use': rows.length, Mobilisations: mob.events, 'Repeat visits': mob.events - rows.length, 'Above capacity': rows.filter(a => a[3] > a[2]).length },
    `CPM demand before levelling. Each return after more than five idle calendar days counts as another mobilisation. Idle unit-days compare working-day demand with peak deployment between first and last use. Values in ${scope(c)}.`,
    table('Deployment and continuity', ['Resource', 'Name', 'Capacity', 'Peak', 'Visits', 'Idle unit-days', 'Idle cost', 'Action'], rows, 'No assigned resource demand.'));
}
function comparisonPlot(id: string, report: PrintReportData): void {
  const rows = report.sections[0].rows;
  if (!rows.length) return;
  const specs: Record<string, [string, string, Array<[string, number]>]> = {
    'planlab-delay': ['Finish impact of waiting', 'working days', [['One day', 4], ['Five days', 5], ['Ten days', 6]]],
    'planlab-shift': ['Project finish improvement', 'working days', [['Gain', 4]]],
    'planlab-crews': ['Crew demand versus availability', 'units', [['Capacity', 2], ['Peak demand', 3]]],
    'planlab-rank': ['Finish movement by rank', 'calendar days', [['Change from reference', 3]]],
  };
  const spec = specs[id];
  if (!spec) return;
  const [title, unit, fields] = spec, shown = rows.slice(0, 16);
  const labels = shown.map(r => id === 'planlab-rank' ? 'Rank ' + r[0] : String(r[0]));
  if (labels.some(k => k.length > 14)) return;
  report.plot = { kind: 'bar', title: title + (rows.length > 16 ? ' · first 16' : ''), unit, labels,
    series: fields.map(([name, i]) => ({ name, values: shown.map(r => num(r[i]) ? r[i] : null) })) };
}
const cache = new WeakMap<PrintContext, Map<string, PrintReportData>>();
export const planlabTemplates: PrintReportTemplate[] = [
  template('brief', 'Skedy decision brief', 'Local planner recommendations, owner checks and canvas evidence.', brief),
  template('delay', 'Cost of waiting', 'Stress-test one, five and ten working days of delay.', delays),
  template('age', 'Progress freshness', 'Identify late reports and unconfirmed starts at the cutoff.', freshness),
  template('rank', 'Scenario decision matrix', 'Rank canvas alternatives by finish and comparable cost.', choices),
  template('shift', 'Extra-shift recovery', 'Compare individual critical activities and shift premiums.', shifts),
  template('crews', 'Crew continuity and idle cost', 'Review deployment interruptions, peak demand and idle exposure.', crews),
].map(t => ({ ...t, build: (c: PrintContext) => {
  if (!cache.has(c)) cache.set(c, new Map());
  const results = cache.get(c)!;
  if (!results.has(t.id)) {
    const result = t.build(c);
    comparisonPlot(t.id, result);
    results.set(t.id, result);
  }
  return results.get(t.id)!;
} }));
