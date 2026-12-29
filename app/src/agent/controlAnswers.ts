// WF-T15 project controls answers in the chat: the route table and the answer texts (pure). The numbers come from
// analysis/reports/controlKpis.js and the calculations it reads; agent/controlChat.js is the app glue that gathers them. A draft wording
// (one-pager, meeting slides, steering deck) stays with the Drafts route of agent/answers.js.
//
// Contract
//   CONTROL_ROUTES [{ key, tool, test(msg) }]   first match wins; tool = the agent/tiers.js tool the turn gates on
//   routeControl(msg) -> key | null            wording only; "where / how do I / open ..." stays with the catalogue
//   kpiText / trendText / mtaText / sCurveText / manpowerText / portfolioText / rulesText / warnLines / controlFollow / parseWeights / progressByDiscipline and the follow-up texts -> markdown or a key. Earned share matches indicators.js earnedFraction: progressPct, else status.
import { draftIntent } from '../analysis/drafts/drafts.js';
import { sourceLine } from './answers.ts';
import { dmy } from '../analysis/forensics/rev.ts';
import { MEASURES, ruleText } from '../analysis/reports/controlKpis.ts';
import type { ThresholdRule } from '../analysis/reports/controlKpis.ts';
import { parseCreditRule } from '../analysis/progress/credit.ts';
import { progressPct } from '../analysis/gantt/progress.ts';
import { disciplineOf } from './progressChat.ts';

export interface ControlRouteSpec {
  key: 'warn' | 'mta' | 'trend' | 'scurve' | 'manpower' | 'portfolio' | 'kpi' | 'weights';
  tool: string;
  test: (m: string) => boolean;
}

export interface ParsedWeightsResult {
  ok: boolean;
  reason?: string;
  key?: string;
  steps?: Array<{ name: string; w: number }>;
}

export interface DisciplineProgressSummary {
  basis: 'cost' | 'duration';
  overall: number | null;
  rows: Array<{ discipline: string; weight: number; earned: number; pct: number }>;
}

const ASK_FOR = /^\s*(?:where|how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu)|open)\b/i;
const DASH_EDIT = /\b(?:add|put|place|insert|widget|tile|remove|move|resize)\b|\b(?:to|on|onto)\s+(?:the\s+|my\s+)?dashboard\b/i; // a dashboard edit stays a dashboard proposal (agent/dashChat.js)
const DASH_FORM = /\b(?:change|turn|switch|convert)\b[^.?!]*\b(?:to|into)\b|\b(?:tracker|tile|widget|chart|curve|pie|bars?)\b[^.?!]{0,20}\bas\s+an?\b/i; // 'change the pie to an S curve': a dashboard form change
const MAKE_DASH = /\b(?:make|create|build|set\s+up|new|generate)\b[^.?!]{0,30}\bdashboard\b/i;
const KPI = /\bkpis?\b|\b(?:management|weekly|monday)\s+(?:dashboard|scorecard|indicators)\b|\bdashboard\b[^.?!]{0,25}\b(?:this|the)\s+week\b/i;
const TREND = /\btrends?\b[^.?!]{0,40}\b(?:updates?|versions?|revisions?|months?|periods?|baseline)\b|\b(?:finish|bei|spi\s*\(\s*t\s*\)|float)\s+trends?\b|\btrend\s+(?:analysis|report|table)\b/i;
const MTA = /\bmilestone\s+trend\b|\bmta\b|\bmilestones?\b[^.?!]{0,30}\b(?:movement|slippage|drift)\b[^.?!]{0,20}\b(?:updates?|versions?|months?)\b/i;
const SCURVE = /\bs[- ]?curves?\b|\bplanned\s+(?:vs\.?|versus|against)\s+actual\b[^.?!]{0,30}\b(?:progress|curve|cost)\b/i;
const MANPOWER = /\b(?:manpower|man\s?power|headcount|head\s+count|labou?r|workforce|crews?|people|workers)\b[^.?!]{0,40}\bpeak\w*\b|\bpeak\w*\b[^.?!]{0,40}\b(?:manpower|headcount|labou?r|workforce|resources?|crews?|people|workers)\b/i;
const PORTFOLIO = /\bportfolio\b|\broll[- ]?up\b[^.?!]{0,30}\b(?:projects?|pmo)\b|\b(?:all|every)\s+(?:my\s+|the\s+|our\s+)?projects\b|\bpmo\s+(?:report|summary|status)\b/i;
const WARN = /\b(?:warn|alert|notify|tell|flag|remind)\s+(?:me|us|the\s+pm)\b[^.?!]{0,60}\b(?:cpi|spi|bei|float)\b|\b(?:set|add|store)\b[^.?!]{0,20}\b(?:thresholds?|warning\s+rules?|kpi\s+warnings?)\b|\b(?:my|the|kpi)\s+(?:thresholds?|warning\s+rules?|kpi\s+warnings?)\b/i;
const WEIGHTS = /\bweights?\b\s*[:=]/i;

export const CONTROL_ROUTES: readonly ControlRouteSpec[] = [
  { key: 'warn', tool: 'q', test: (m) => WARN.test(m) },
  { key: 'mta', tool: 'q', test: (m) => MTA.test(m) },
  { key: 'trend', tool: 'q', test: (m) => TREND.test(m) && !/\bprobabilit/i.test(m) },
  { key: 'scurve', tool: 'q', test: (m) => SCURVE.test(m) && !DASH_EDIT.test(m) },
  { key: 'manpower', tool: 'q', test: (m) => MANPOWER.test(m) && !DASH_EDIT.test(m) },
  { key: 'portfolio', tool: 'q', test: (m) => PORTFOLIO.test(m) },
  { key: 'kpi', tool: 'q', test: (m) => KPI.test(m) && !/\bas\s+(?:an?\s+)?kpi\b/i.test(m) && !MAKE_DASH.test(m) && !DASH_EDIT.test(m) && !/\b(?:red|amber|green)\b/i.test(m) },
  { key: 'weights', tool: 'q', test: (m) => WEIGHTS.test(m) },
];
export function routeControl(msg: string): ControlRouteSpec['key'] | null {
  const m = String(msg || '');
  if (ASK_FOR.test(m) || DASH_FORM.test(m) || draftIntent(m)) return null; // a draft (one-pager, slides, steering deck) is the Drafts route's
  return (CONTROL_ROUTES.find((r) => r.test(m)) || {} as Partial<ControlRouteSpec>).key || null;
}
export const controlRouteOf = (key: string): ControlRouteSpec | null => CONTROL_ROUTES.find((r) => r.key === key) || null;

// ---------------------------------------------------------------- formatting
const f2 = (v: unknown): string => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(2));
const sg = (n: number | null | undefined): string => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const cell = (v: unknown): string => String(v == null ? '' : v).replace(/\|/g, '/');
const table = (cols: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string[] => ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(cell).join(' | ') + ' |')];
const actualText = (b: Record<string, any>): string => (b.measure === 'floatLoss' ? `${b.actual} working days of float lost` : `${(MEASURES as Record<string, string>)[b.measure]} ${f2(b.actual)}`);

/** The warning lines of the rules crossed: "Warning: CPI 0.83 is below 0.95 (your rule)". */
export const warnLines = (breaches: ReadonlyArray<Record<string, any>> | null | undefined): string[] => (breaches || []).map((b) => `**Warning:** ${actualText(b)} ${b.measure === 'floatLoss' ? 'is more than ' + b.value : b.op === '<' ? 'is below ' + b.value : 'is above ' + b.value} (your warning rule on this project).`);

// ---------------------------------------------------------------- CONTROL-04 weekly KPI set
/** k = controlKpis.kpiOf; f = { rev, dataDate, prevLabel, versions, src: draftFacts src, dcmaLabel, breaches, unknown } */
export function kpiText(k: Record<string, any>, f: Record<string, any>): string {
  const fin = k.finish, L: string[] = [];
  L.push(`**KPIs at the data date ${f.dataDate}** · ${f.rev} · read-only, nothing was changed`);
  L.push(...warnLines(f.breaches));
  L.push(`- **Finish:** ${dmy(fin.iso)} (${fin.name})` + (fin.varCd != null ? `, ${fin.varCd === 0 ? 'on' : sg(fin.varCd) + ' calendar days against'} the baseline finish ${dmy(fin.blIso)}` : ', no baseline dates in the file') + (fin.movePrev != null ? `; ${fin.movePrev ? 'moved ' + sg(fin.movePrev) + ' working days' : 'unchanged'} since ${f.prevLabel}` : '') + '.');
  L.push(k.costLoaded ? `- **SPI** ${f2(k.spi)} · **CPI** ${f2(k.cpi)}` + (k.cpi == null ? ' (no actual cost loaded, so no CPI)' : '') + (k.spi == null ? ' (no progress earned yet, so no SPI)' : '') + '.' : '- **SPI / CPI:** not stated: the activities carry no cost.');
  L.push(k.bei ? `- **BEI** ${f2(k.bei.value)}` + (k.bei.from === 'baseline dates' ? ` (${k.bei.num} of ${k.bei.den} activities due by the baseline are done, ${f.dcmaLabel || 'DCMA'} #14)` : ' (against the first saved version, trend)') + '.' : '- **BEI:** not computable: no baseline dates and no earlier saved version.');
  if (k.spit != null) L.push(`- **SPI(t)** ${f2(k.spit)} (earned schedule ÷ actual time, over ${plural(f.versions, 'saved version')}).`);
  L.push(`- **Critical:** ${plural(k.critical, 'open activity', 'open activities')} with total float 0 or less; ${k.near} near-critical (1 to 5 working days).`);
  L.push(k.erosion ? `- **Float erosion since ${f.prevLabel}:** ` + (k.erosion.count ? `${plural(k.erosion.count, 'activity', 'activities')} lost float; most ${k.erosion.worst.name} ${k.erosion.worst.from} → ${k.erosion.worst.to} wd.` : 'no open activity lost float.')
    : '- **Float erosion:** needs last period\'s version: save this update as a version now ("save this as a new version") so next week\'s answer can compare.');
  L.push(`- **Look-ahead (${k.lookahead.weeks} weeks):** ${plural(k.lookahead.n, 'activity', 'activities')} in the window, ${k.lookahead.critical} critical.`);
  L.push('', 'Sources: ' + [f.src.cpm, fin.blIso ? f.src.bl : null, k.costLoaded ? f.src.evm : null, k.bei && k.bei.from === 'baseline dates' ? 'Validation ' + (f.dcmaLabel || 'DCMA') + ' #14 BEI (agent/dcma.js runHealth)' : null,
    k.erosion ? f.src.period : null, k.spit != null || (k.bei && k.bei.from !== 'baseline dates') ? 'Trend over the saved versions (analysis/forensics/trend.js trendSeries)' : null, f.src.la].filter(Boolean).join('; ') + '.');
  L.push(sourceLine('KPI set (analysis/reports/controlKpis.js kpiOf)', f));
  return L.join('\n');
}

// ---------------------------------------------------------------- UPDATE-13 trend over the updates
export function trendText(v: Record<string, any>, f: Record<string, any>): string {
  const R: Array<Record<string, any>> = v.rows, last = R[R.length - 1], L = [`**Trend over ${R.length} versions** in data-date order · baseline ${v.baseline} (the earliest)`];
  L.push(...warnLines(f.breaches));
  if (v.reordered) L.push('- The saved versions were not stored in data-date order; they are read by data date here, so the baseline is the earliest one.');
  if (v.skipped && v.skipped.length) L.push(`- Left out (does not calculate): ${v.skipped.join(', ')}.`);
  L.push('', ...table(['Version', 'Data date', 'Forecast finish', 'Δ previous (wd)', 'Δ baseline (wd)', 'BEI', 'SPI(t)', 'Critical', 'Float eroded'],
    R.map((r) => [r.label, dmy(r.dd), dmy(r.finish), sg(r.movePrev), sg(r.moveBase), f2(r.bei), f2(r.spit), r.critical, r.eroded == null ? '—' : r.eroded])), '');
  L.push(`- **Finish:** slipped in ${v.slipped} of ${R.length - 1} updates; now ${sg(last.moveBase)} working days against ${v.baseline}.`);
  L.push(`- **BEI** ${f2(last.bei)} · **SPI(t)** ${f2(last.spit)} at ${last.label}` + (last.spit != null && last.spit < 1 ? ': work is behind the baseline pace.' : '.'));
  L.push(last.eroded ? `- **Float erosion** in the last update: ${plural(last.eroded, 'activity', 'activities')}; most ${last.worst.name} ${last.worst.from} → ${last.worst.to} wd.` : '- **Float erosion** in the last update: none.');
  L.push('', 'Definitions: BEI = activities complete ÷ activities the baseline planned to finish by the data date; SPI(t) = earned schedule ÷ actual time; float in working days.');
  L.push(sourceLine('Trend (analysis/forensics/trend.js trendSeries) and period updates (agent/update/periodUpdate.js updateCycle) over ' + R.map((r) => r.label).join(', '), f));
  return L.join('\n');
}
export const tooFewText = (n: number, what: string): string => `${what} needs at least two saved versions of this project; ${n ? 'only one is saved' : 'this schedule is not saved as a version yet'}. To add one: save each update as a version (say "save this as a new version", or Projects, Save version), or import last period's file as a version (Projects, Import a version file); then ask again.`;

// ---------------------------------------------------------------- CONTROL-15 milestone trend
export function mtaText(v: Record<string, any>, f: Record<string, any>, max = 12, maxV = 6): string {
  const vs: Array<Record<string, any>> = v.versions.slice(-maxV), off = v.versions.length - vs.length, rows: Array<Record<string, any>> = v.rows.slice(0, max);
  const later = (v.rows as Array<Record<string, any>>).filter((r) => r.moveCd > 0), worst = [...later].sort((a, b) => b.moveCd - a.moveCd)[0];
  return [`**Milestone trend** over ${plural(v.versions.length, 'version')} (data-date order${v.reordered ? '; the stored order was not' : ''})`, '',
    ...table(['Milestone', ...vs.map((x) => x.label + ' (' + dmy(x.dd) + ')'), 'Move (cd)', 'Last period (cd)'], rows.map((r) => [r.id + ' ' + r.name, ...r.dates.slice(off).map((d: string | null) => (d ? dmy(d) : '—')), sg(r.moveCd), sg(r.lastCd)])),
    ...(v.rows.length > max ? [`… ${v.rows.length - max} more milestones in Trend and variance tables (F62).`] : []), '',
    `- ${later.length} of ${v.rows.length} milestones forecast later than in the first version${worst ? `; most ${worst.id} ${worst.name}, ${sg(worst.moveCd)} calendar days` : ''}.`,
    '', sourceLine('Milestone forecasts per saved version (engine CPM of each, analysis/reports/controlKpis.js milestoneTrend)', f)].join('\n');
}

// ---------------------------------------------------------------- CONTROL-03 S-curve
export function sCurveText(v: Record<string, any>, f: Record<string, any>, money: (x: number) => string = (x) => String(x), maxM = 18): string {
  const unit = v.basis === 'cost' ? (x: number) => money(x) : (x: number) => plural(x, 'activity', 'activities');
  const ms: Array<Record<string, any>> = v.months.length > maxM ? v.months.filter((_: unknown, i: number) => i % Math.ceil(v.months.length / maxM) === 0 || i === v.months.length - 1) : v.months;
  return [`**S-curve planned vs actual** · ${v.basis === 'cost' ? 'cost basis (activity budgets)' : 'activity-count basis (no cost loaded)'} · plan = ${v.baseline}`, '',
    '**Planned, cumulative by month end**', ...table(['Month', 'Planned', '%'], ms.map((x) => [x.month, unit(x.planned), x.pct + '%'])), ...(ms.length < v.months.length ? ['(every ' + Math.ceil(v.months.length / maxM) + ' months shown)'] : []), '',
    '**At each saved data date**', ...table(['Version', 'Data date', 'Planned', 'Earned (complete work)', 'Planned %', 'Earned %'], (v.points as Array<Record<string, any>>).map((p) => [p.label, dmy(p.dd), unit(p.planned), unit(p.earned), p.plannedPct + '%', p.earnedPct + '%'])), '',
    `- Earned counts complete activities only (the trend basis); the duration-weighted progress and the earned value in money are in Earned value (F46).${v.points.length < 2 ? ' One version: save each update as a version to see the actual curve grow.' : ''}`,
    '- For a dashboard tile, say "add an S-curve to the dashboard" (Accept).',
    '', sourceLine('Baseline plan curve and trend points (analysis/forensics/trend.js cumulativePlan, trendSeries)', f)].join('\n');
}

// ---------------------------------------------------------------- CONTROL-09 manpower peak
export function manpowerText(v: Record<string, any>, f: Record<string, any>, plan: string, max = 12): string {
  const c = v.combined, rows: Array<Record<string, any>> = v.rows.slice(0, max), n = (x: number) => (Math.round(x * 100) / 100).toString();
  return [`**Resource peaks** · ${plan} · from the resource assignments`, '',
    ...table(['Resource', 'Peak', 'On', 'Available', `Peak ${dmy(v.window.from)} to ${dmy(v.window.to)}`, 'On'], rows.map((r) => [r.name + (r.over ? ' (over)' : ''), n(r.peak), dmy(r.peakIso), r.cap == null ? '—' : n(r.cap), n(r.windowPeak), r.windowIso ? dmy(r.windowIso) : '—'])),
    ...(v.rows.length > max ? [`… ${v.rows.length - max} more resources in Resource loading (F14).`] : []), '',
    `- All resources together peak at ${n(c.peak)} units on ${dmy(c.iso)}; in the next ${Math.round(v.window.days / 30)} months ${n(c.windowPeak)}${c.windowIso ? ' on ' + dmy(c.windowIso) : ''}. Units are the resource units of the assignments (people for a labour resource).`,
    '- Actual headcount from a site report is not in the schedule: planned only.',
    '', sourceLine('Resource usage of the ' + plan + ' (workspace/logic/plan.js usageOf, the Resource loading window F14)', f)].join('\n');
}

// ---------------------------------------------------------------- CONTROL-10 portfolio
export function portfolioText(s: Record<string, any>): string {
  const c = s.counts, rows: Array<Record<string, any>> = s.rows;
  return [`**Portfolio roll-up** · ${plural(rows.length, 'project')} in your Projects store: ${c.red} red, ${c.amber} amber, ${c.green} green${c.error ? `, ${c.error} unreadable` : ''}`, '',
    ...table(['Project', 'Version', 'Data date', 'Health', 'Finish slip (wd)', 'Next milestone', 'RAG'], rows.map((r) => (r.error ? [r.code + ' ' + r.name, '—', '—', '—', '—', r.error, '—']
      : [r.code + ' ' + r.name, r.version ? r.version.label : '—', r.version ? dmy(r.version.dataDate) : '—', r.score == null ? '—' : r.score + '/100', sg(r.slipWd), r.next ? r.next.name + (r.next.date ? ' ' + dmy(r.next.date) : '') : '—', r.rag]))), '',
    '- Health = DCMA score of the latest version; slip = working days the finish moved since the first version in the trend; RAG red below 70 or over 10 wd slip.',
    '- SPI / CPI per project are not in the roll-up: open the project and ask "what is the CPI".',
    '', 'Source: Projects store portfolio snapshots (projects/store.ts portfolio, analysis/reports/portfolio.js portfolioRow), latest version of each project.'].join('\n');
}

// ---------------------------------------------------------------- CONTROL-18 warning rules
export function rulesText(rules: ReadonlyArray<ThresholdRule>, check: { breaches: ReadonlyArray<Record<string, any>>; unknown: ReadonlyArray<ThresholdRule> }, { proposal = false }: { proposal?: boolean } = {}): string {
  const st = (r: ThresholdRule) => { const b = check.breaches.find((x) => x.measure === r.measure && x.op === r.op), u = check.unknown.includes(r); return b ? 'crossed now: ' + actualText(b) : u ? 'cannot be checked yet (no value on this schedule)' : 'not crossed now'; };
  return [proposal ? '**Proposal: warning rules for this project**' : '**Warning rules on this project**',
    ...rules.map((r) => `- ${ruleText(r)}${(r as any).dflt ? ' (no number given: 5 working days is the near-critical band; say "more than 10 days of float" to change it)' : ''}: ${st(r)}.`),
    proposal ? '\nAccept stores them for this project. They are checked when you open the project on Home and in every KPI or trend answer; nothing runs in the background and nothing is sent.' : '\nChecked on Home and in the KPI and trend answers. Say "warn me when ..." to change a rule.'].join('\n');
}

const FOLLOW: ReadonlyArray<readonly [string, RegExp]> = [
  ['worst-kpi', /which\s+kpi\s+is\s+the\s+worst|\bworst\s+kpi\b/i],
  ['breach', /thresholds?\s+(?:are|were)\s+breached|which\s+of\s+those\s+thresholds/i],
  ['scurve-end', /actual\s+behind\s+the\s+planned|behind\s+the\s+planned\s+at\s+the\s+end/i],
  ['peak-when', /^\s*when\s+is\s+the\s+peak\b/i],
  ['worst-project', /which\s+project\s+is\s+the\s+worst/i],
  ['most-moved', /which\s+milestone\s+moved\s+the\s+most/i],
  ['decisions-slide', /decisions?\s+needed\s+slide|\badd\s+the\s+decisions\s+needed\b/i],
  ['by-discipline', /^\s*show\s+it\s+per\s+discipline\b/i],
];
export function controlFollow(msg: string): string | null {
  const hit = FOLLOW.find(([, re]) => re.test(String(msg || '')));
  return hit ? hit[0] : null;
}

export function parseWeights(msg: string): ParsedWeightsResult {
  const body = (/\bweights?\b\s*[:=]\s*([^?.!]+)/i.exec(String(msg || '')) || [])[1];
  if (!body) return { ok: false, reason: 'write the weights as piping: erect 60, weld 30, test 10' };
  const trimmed = body.trim(), direct = parseCreditRule(trimmed);
  if (direct.ok) return direct;
  const colon = trimmed.replace(/^([A-Za-z][\w-]*)\s+/, '$1: ');
  if (colon !== trimmed) { const keyed = parseCreditRule(colon); if (keyed.ok) return keyed; }
  const steps: Array<{ name: string; w: number }> = [];
  for (const part of trimmed.split(/[,;]|\band\b/i).map((s) => s.trim()).filter(Boolean)) {
    const s = /^([a-z][\w &/-]*?)\s+(\d+(?:\.\d+)?)\s*%?$/i.exec(part);
    if (!s) return { ok: false, reason: direct.reason };
    steps.push({ name: s[1].toLowerCase(), w: +s[2] });
  }
  if (steps.length < 2) return { ok: false, reason: 'a rule of credit needs at least two steps' };
  const sum = steps.reduce((t, s) => t + s.w, 0);
  if (Math.abs(sum - 100) > 0.01) return { ok: false, reason: 'the weights add up to ' + (Math.round(sum * 10) / 10) + ', not 100' };
  return { ok: true, key: '', steps };
}

const earnedShare = (a: Record<string, any>): number => {
  const pct = progressPct(a as any, 'phys', { bac: 1 });
  if (pct != null) return pct / 100;
  if (a.status === 'Complete') return 1;
  if (a.status === 'Active' && a.dur > 0) return Math.max(0, Math.min(1, 1 - (a.remain == null ? a.dur : a.remain) / a.dur));
  return 0;
};
const r1 = (v: number): number => Math.round(v * 10) / 10;
export function progressByDiscipline(project: Record<string, any> | null | undefined): DisciplineProgressSummary {
  const acts: Array<Record<string, any>> = ((project && project.activities) || []).filter((a: any) => a && a.kind !== 'LOE' && a.kind !== 'WBS');
  const cost = acts.some((a) => Number(a.cost) > 0), wOf = (a: Record<string, any>) => (cost ? Math.max(0, Number(a.cost) || 0) : Math.max(0, Number(a.dur) || 0));
  const by = new Map<string, { discipline: string; weight: number; earned: number }>();
  let wSum = 0, eSum = 0;
  for (const a of acts) {
    const w = wOf(a);
    if (!(w > 0)) continue;
    const e = w * earnedShare(a), d = disciplineOf(project, a), row = by.get(d) || { discipline: d, weight: 0, earned: 0 };
    row.weight += w; row.earned += e; by.set(d, row); wSum += w; eSum += e;
  }
  const rows = [...by.values()].map((row) => ({ discipline: row.discipline, weight: row.weight, earned: row.earned, pct: row.weight ? r1(row.earned / row.weight * 100) : 0 }))
    .sort((a, b) => a.pct - b.pct || a.discipline.localeCompare(b.discipline));
  return { basis: cost ? 'cost' : 'duration', overall: wSum ? r1(eSum / wSum * 100) : null, rows };
}
export function weightsText(rule: ParsedWeightsResult, prog: DisciplineProgressSummary, f?: Record<string, any>): string {
  const steps = (rule.steps || []).map((s) => s.name + ' ' + s.w).join(', ');
  const L = [`**Overall progress** with weights${rule.key ? ' for ' + rule.key : ''}: ${steps}.`];
  if (prog.overall == null) L.push('No activity carries a duration or a cost, so there is no progress percent yet.');
  else L.push(`Schedule progress is ${prog.overall}% (${prog.basis}-weighted earned). The step weights are the rule of credit; no activity reports those steps done, so they stay beside this percent.`);
  if (f) L.push(sourceLine('Rule of credit weights (analysis/progress/credit.js) and earned share (analysis/gantt/progress.js progressPct)', f));
  return L.join('\n');
}
export function disciplineText(prog: DisciplineProgressSummary, rule: ParsedWeightsResult | null, f?: Record<string, any>): string {
  const L = ['**Progress per discipline** (top-level WBS):'];
  if (!prog.rows.length) L.push('No discipline has a duration or a cost (0).');
  else for (const r of prog.rows) L.push(`- ${r.discipline}: ${r.pct}%`);
  if (prog.overall != null) L.push(`Overall ${prog.overall}%.`);
  if (rule && rule.steps) L.push(`Weights${rule.key ? ' for ' + rule.key : ''}: ${rule.steps.map((s) => s.name + ' ' + s.w).join(', ')}.`);
  if (f) L.push(sourceLine('Earned share by top-level WBS (analysis/gantt/progress.js progressPct)', f));
  return L.join('\n');
}
export function worstKpiText(k: Record<string, any>, f?: Record<string, any>): string {
  const rows: Array<{ name: string; value: number }> = [];
  if (k.cpi != null) rows.push({ name: 'CPI', value: +k.cpi });
  if (k.spi != null) rows.push({ name: 'SPI', value: +k.spi });
  if (k.spit != null) rows.push({ name: 'SPI(t)', value: +k.spit });
  if (k.bei && k.bei.value != null) rows.push({ name: 'BEI', value: +k.bei.value });
  const L: string[] = [];
  if (!rows.length) L.push(`**Worst KPI:** no index is on this schedule to rank. Critical open activities: ${k.critical}.`);
  else {
    rows.sort((a, b) => a.value - b.value || a.name.localeCompare(b.name));
    const w = rows[0], rest = rows.slice(1).map((r) => r.name + ' ' + f2(r.value)).join(', ');
    L.push(`**Worst KPI:** ${w.name} ${f2(w.value)} is the lowest${w.value < 1 ? ' and is red against 1.00' : ''}${rest ? ' (' + rest + ')' : ''}.`);
  }
  if (f) L.push(sourceLine('KPI set (analysis/reports/controlKpis.js kpiOf)', f));
  return L.join('\n');
}
export function breachText(rules: ReadonlyArray<ThresholdRule>, check: { breaches: ReadonlyArray<Record<string, any>>; unknown: ReadonlyArray<ThresholdRule> }, f?: Record<string, any>): string {
  const named = (r: { measure: string }) => (MEASURES as Record<string, string>)[r.measure] || r.measure, same = (a: { measure: string; op: string }, b: { measure: string; op: string }) => a.measure === b.measure && a.op === b.op;
  const L = ['**Thresholds breached now:**'];
  if (!rules.length) L.push('none: no threshold was set on this project.');
  else {
    if (!check.breaches.length) L.push('none are breached.');
    else for (const b of check.breaches) L.push(`- ${named(b as any)} breached: ${actualText(b)}.`);
    for (const r of rules) {
      if (check.breaches.some((b) => same(b as any, r))) continue;
      L.push(`- ${named(r)}: ${check.unknown.some((u) => same(u, r)) ? 'no value on this schedule, so not checked' : 'not breached'}.`);
    }
  }
  if (f) L.push(sourceLine('Warning rules checked on the KPI set (analysis/reports/controlKpis.js checkThresholds)', f));
  return L.join('\n');
}
export function scurveEndText(v: Record<string, any>, f?: Record<string, any>): string {
  const pts: Array<Record<string, any>> = (v && v.points) || [], p = pts[pts.length - 1], L: string[] = [];
  if (!p) L.push('**At the end:** no actual point and no planned point on this curve.');
  else L.push(`**At the end (${p.label}):** the actual earned ${p.earnedPct}% is ${p.earnedPct < p.plannedPct ? 'behind' : p.earnedPct > p.plannedPct ? 'ahead of' : 'not behind'} the planned ${p.plannedPct}% (${p.earned} actual earned against ${p.planned} planned).`);
  if (f) L.push(sourceLine('S-curve points (analysis/reports/controlKpis.js sCurve)', f));
  return L.join('\n');
}
export function peakWhenText(v: Record<string, any>, f?: Record<string, any>): string {
  const c = v.combined, top = (v.rows || [])[0], n = (x: number) => (Math.round(x * 100) / 100).toString();
  const L = [`**Peak:** ${n(c.peak)} on ${dmy(c.iso)}${top ? ', highest resource ' + top.name : ''}.`];
  if (f) L.push(sourceLine('Resource peaks (analysis/reports/controlKpis.js manpowerPeak)', f));
  return L.join('\n');
}
export function worstProjectText(s: Record<string, any>, f?: Record<string, any>): string {
  const row = ((s && s.rows) || []).find((r: any) => !r.error) || null, L: string[] = [];
  if (!row) L.push('**Worst project:** the portfolio has 0 projects, so none is the worst.');
  else L.push(`**Worst project:** ${[row.code, row.name].filter(Boolean).join(' ')} is the worst in the portfolio (${row.rag || 'unscored'}, finish slip ${row.slipWd == null ? 'no slip figure' : sg(row.slipWd) + ' working days'}).`);
  if (f) L.push(sourceLine('Portfolio roll-up (analysis/reports/controlKpis.js portfolioSummary)', f));
  return L.join('\n');
}
export function mostMovedText(v: Record<string, any>, f?: Record<string, any>): string {
  const rows: Array<Record<string, any>> = (v.rows || []).filter((r: any) => r.moveCd != null), L: string[] = [];
  if (!rows.length) L.push(`**Milestone:** no milestone has a forecast in more than one version (${(v.versions || []).length} versions).`);
  else {
    const worst = [...rows].sort((a, b) => Math.abs(b.moveCd) - Math.abs(a.moveCd) || String(a.id).localeCompare(String(b.id)))[0];
    L.push(`**Milestone:** ${worst.id} ${worst.name} moved the most, ${sg(worst.moveCd)} calendar days over ${v.versions.length} versions.`);
  }
  if (f) L.push(sourceLine('Milestone trend (analysis/reports/controlKpis.js milestoneTrend)', f));
  return L.join('\n');
}
export const mostMovedMissing = (n: number): string => `**Milestone:** ranking the move needs at least 2 saved versions; ${n ? n + ' is saved' : '0 are saved'}. Import the previous update as a version, then ask which milestone moved the most.`;
export const decisionsSlideText = (): string => '**Decisions needed slide:** it sits at the end of the committee topics, after Top risks. Fill the decisions the committee is asked to take; the schedule does not store them.';
