// WF-T15 project controls answers in the chat: the route table and the answer texts (pure). The numbers come from
// analysis/reports/controlKpis.js and the calculations it reads; agent/controlChat.js is the app glue that gathers them. A draft wording
// (one-pager, meeting slides, steering deck) stays with the Drafts route of agent/answers.js.
//
// Contract
//   CONTROL_ROUTES [{ key, tool, test(msg) }]   first match wins; tool = the agent/tiers.js tool the turn gates on
//   routeControl(msg) -> key | null            wording only; "where / how do I / open ..." stays with the catalogue
//   kpiText / trendText / mtaText / sCurveText / manpowerText / portfolioText / rulesText / warnLines -> markdown (numbers only formatted here)
import { draftIntent } from '../analysis/drafts/drafts.js';
import { sourceLine } from './answers.js';
import { dmy } from '../analysis/forensics/rev.js';
import { MEASURES, ruleText } from '../analysis/reports/controlKpis.js';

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

export const CONTROL_ROUTES = [
  { key: 'warn', tool: 'q', test: (m) => WARN.test(m) },
  { key: 'mta', tool: 'q', test: (m) => MTA.test(m) },
  { key: 'trend', tool: 'q', test: (m) => TREND.test(m) && !/\bprobabilit/i.test(m) },
  { key: 'scurve', tool: 'q', test: (m) => SCURVE.test(m) && !DASH_EDIT.test(m) },
  { key: 'manpower', tool: 'q', test: (m) => MANPOWER.test(m) && !DASH_EDIT.test(m) },
  { key: 'portfolio', tool: 'q', test: (m) => PORTFOLIO.test(m) },
  { key: 'kpi', tool: 'q', test: (m) => KPI.test(m) && !/\bas\s+(?:an?\s+)?kpi\b/i.test(m) && !MAKE_DASH.test(m) && !DASH_EDIT.test(m) && !/\b(?:red|amber|green)\b/i.test(m) },
];
export function routeControl(msg) {
  const m = String(msg || '');
  if (ASK_FOR.test(m) || DASH_FORM.test(m) || draftIntent(m)) return null; // a draft (one-pager, slides, steering deck) is the Drafts route's
  return (CONTROL_ROUTES.find(r => r.test(m)) || {}).key || null;
}
export const controlRouteOf = (key) => CONTROL_ROUTES.find(r => r.key === key) || null;

// ---------------------------------------------------------------- formatting
const f2 = (v) => (v == null || !Number.isFinite(+v) ? '—' : (+v).toFixed(2));
const sg = (n) => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const cell = (v) => String(v == null ? '' : v).replace(/\|/g, '/');
const table = (cols, rows) => ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.map(cell).join(' | ') + ' |')];
const wd = (n) => plural(Math.abs(n), 'working day');
const actualText = (b) => (b.measure === 'floatLoss' ? `${b.actual} working days of float lost` : `${MEASURES[b.measure]} ${f2(b.actual)}`);

/** The warning lines of the rules crossed: "Warning: CPI 0.83 is below 0.95 (your rule)". */
export const warnLines = (breaches) => (breaches || []).map(b => `**Warning:** ${actualText(b)} ${b.measure === 'floatLoss' ? 'is more than ' + b.value : b.op === '<' ? 'is below ' + b.value : 'is above ' + b.value} (your warning rule on this project).`);

// ---------------------------------------------------------------- CONTROL-04 weekly KPI set
/** k = controlKpis.kpiOf; f = { rev, dataDate, prevLabel, versions, src: draftFacts src, dcmaLabel, breaches, unknown } */
export function kpiText(k, f) {
  const fin = k.finish, L = [];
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
export function trendText(v, f) {
  const R = v.rows, last = R[R.length - 1], L = [`**Trend over ${R.length} versions** in data-date order · baseline ${v.baseline} (the earliest)`];
  L.push(...warnLines(f.breaches));
  if (v.reordered) L.push('- The saved versions were not stored in data-date order; they are read by data date here, so the baseline is the earliest one.');
  if (v.skipped && v.skipped.length) L.push(`- Left out (does not calculate): ${v.skipped.join(', ')}.`);
  L.push('', ...table(['Version', 'Data date', 'Forecast finish', 'Δ previous (wd)', 'Δ baseline (wd)', 'BEI', 'SPI(t)', 'Critical', 'Float eroded'],
    R.map(r => [r.label, dmy(r.dd), dmy(r.finish), sg(r.movePrev), sg(r.moveBase), f2(r.bei), f2(r.spit), r.critical, r.eroded == null ? '—' : r.eroded])), '');
  L.push(`- **Finish:** slipped in ${v.slipped} of ${R.length - 1} updates; now ${sg(last.moveBase)} working days against ${v.baseline}.`);
  L.push(`- **BEI** ${f2(last.bei)} · **SPI(t)** ${f2(last.spit)} at ${last.label}` + (last.spit != null && last.spit < 1 ? ': work is behind the baseline pace.' : '.'));
  L.push(last.eroded ? `- **Float erosion** in the last update: ${plural(last.eroded, 'activity', 'activities')}; most ${last.worst.name} ${last.worst.from} → ${last.worst.to} wd.` : '- **Float erosion** in the last update: none.');
  L.push('', 'Definitions: BEI = activities complete ÷ activities the baseline planned to finish by the data date; SPI(t) = earned schedule ÷ actual time; float in working days.');
  L.push(sourceLine('Trend (analysis/forensics/trend.js trendSeries) and period updates (agent/update/periodUpdate.js updateCycle) over ' + R.map(r => r.label).join(', '), f));
  return L.join('\n');
}
export const tooFewText = (n, what) => `${what} needs at least two saved versions of this project; ${n ? 'only one is saved' : 'this schedule is not saved as a version yet'}. To add one: save each update as a version (say "save this as a new version", or Projects, Save version), or import last period's file as a version (Projects, Import a version file); then ask again.`;

// ---------------------------------------------------------------- CONTROL-15 milestone trend
export function mtaText(v, f, max = 12, maxV = 6) {
  const vs = v.versions.slice(-maxV), off = v.versions.length - vs.length, rows = v.rows.slice(0, max);
  const later = v.rows.filter(r => r.moveCd > 0), worst = [...later].sort((a, b) => b.moveCd - a.moveCd)[0];
  return [`**Milestone trend** over ${plural(v.versions.length, 'version')} (data-date order${v.reordered ? '; the stored order was not' : ''})`, '',
    ...table(['Milestone', ...vs.map(x => x.label + ' (' + dmy(x.dd) + ')'), 'Move (cd)', 'Last period (cd)'], rows.map(r => [r.id + ' ' + r.name, ...r.dates.slice(off).map(d => (d ? dmy(d) : '—')), sg(r.moveCd), sg(r.lastCd)])),
    ...(v.rows.length > max ? [`… ${v.rows.length - max} more milestones in Trend and variance tables (F62).`] : []), '',
    `- ${later.length} of ${v.rows.length} milestones forecast later than in the first version${worst ? `; most ${worst.id} ${worst.name}, ${sg(worst.moveCd)} calendar days` : ''}.`,
    '', sourceLine('Milestone forecasts per saved version (engine CPM of each, analysis/reports/controlKpis.js milestoneTrend)', f)].join('\n');
}

// ---------------------------------------------------------------- CONTROL-03 S-curve
export function sCurveText(v, f, money = (x) => String(x), maxM = 18) {
  const unit = v.basis === 'cost' ? (x) => money(x) : (x) => plural(x, 'activity', 'activities');
  const ms = v.months.length > maxM ? v.months.filter((_, i) => i % Math.ceil(v.months.length / maxM) === 0 || i === v.months.length - 1) : v.months;
  return [`**S-curve planned vs actual** · ${v.basis === 'cost' ? 'cost basis (activity budgets)' : 'activity-count basis (no cost loaded)'} · plan = ${v.baseline}`, '',
    '**Planned, cumulative by month end**', ...table(['Month', 'Planned', '%'], ms.map(x => [x.month, unit(x.planned), x.pct + '%'])), ...(ms.length < v.months.length ? ['(every ' + Math.ceil(v.months.length / maxM) + ' months shown)'] : []), '',
    '**At each saved data date**', ...table(['Version', 'Data date', 'Planned', 'Earned (complete work)', 'Planned %', 'Earned %'], v.points.map(p => [p.label, dmy(p.dd), unit(p.planned), unit(p.earned), p.plannedPct + '%', p.earnedPct + '%'])), '',
    `- Earned counts complete activities only (the trend basis); the duration-weighted progress and the earned value in money are in Earned value (F46).${v.points.length < 2 ? ' One version: save each update as a version to see the actual curve grow.' : ''}`,
    '- For a dashboard tile, say "add an S-curve to the dashboard" (Accept).',
    '', sourceLine('Baseline plan curve and trend points (analysis/forensics/trend.js cumulativePlan, trendSeries)', f)].join('\n');
}

// ---------------------------------------------------------------- CONTROL-09 manpower peak
export function manpowerText(v, f, plan, max = 12) {
  const c = v.combined, rows = v.rows.slice(0, max), n = (x) => (Math.round(x * 100) / 100).toString();
  return [`**Resource peaks** · ${plan} · from the resource assignments`, '',
    ...table(['Resource', 'Peak', 'On', 'Available', `Peak ${dmy(v.window.from)} to ${dmy(v.window.to)}`, 'On'], rows.map(r => [r.name + (r.over ? ' (over)' : ''), n(r.peak), dmy(r.peakIso), r.cap == null ? '—' : n(r.cap), n(r.windowPeak), r.windowIso ? dmy(r.windowIso) : '—'])),
    ...(v.rows.length > max ? [`… ${v.rows.length - max} more resources in Resource loading (F14).`] : []), '',
    `- All resources together peak at ${n(c.peak)} units on ${dmy(c.iso)}; in the next ${Math.round(v.window.days / 30)} months ${n(c.windowPeak)}${c.windowIso ? ' on ' + dmy(c.windowIso) : ''}. Units are the resource units of the assignments (people for a labour resource).`,
    '- Actual headcount from a site report is not in the schedule: planned only.',
    '', sourceLine('Resource usage of the ' + plan + ' (workspace/logic/plan.js usageOf, the Resource loading window F14)', f)].join('\n');
}

// ---------------------------------------------------------------- CONTROL-10 portfolio
export function portfolioText(s) {
  const c = s.counts, rows = s.rows;
  return [`**Portfolio roll-up** · ${plural(rows.length, 'project')} in your Projects store: ${c.red} red, ${c.amber} amber, ${c.green} green${c.error ? `, ${c.error} unreadable` : ''}`, '',
    ...table(['Project', 'Version', 'Data date', 'Health', 'Finish slip (wd)', 'Next milestone', 'RAG'], rows.map(r => (r.error ? [r.code + ' ' + r.name, '—', '—', '—', '—', r.error, '—']
      : [r.code + ' ' + r.name, r.version ? r.version.label : '—', r.version ? dmy(r.version.dataDate) : '—', r.score == null ? '—' : r.score + '/100', sg(r.slipWd), r.next ? r.next.name + (r.next.date ? ' ' + dmy(r.next.date) : '') : '—', r.rag]))), '',
    '- Health = DCMA score of the latest version; slip = working days the finish moved since the first version in the trend; RAG red below 70 or over 10 wd slip.',
    '- SPI / CPI per project are not in the roll-up: open the project and ask "what is the CPI".',
    '', 'Source: Projects store portfolio snapshots (projects/store.js portfolio, analysis/reports/portfolio.js portfolioRow), latest version of each project.'].join('\n');
}

// ---------------------------------------------------------------- CONTROL-18 warning rules
export function rulesText(rules, check, { proposal = false } = {}) {
  const st = (r) => { const b = check.breaches.find(x => x.measure === r.measure && x.op === r.op), u = check.unknown.includes(r); return b ? 'crossed now: ' + actualText(b) : u ? 'cannot be checked yet (no value on this schedule)' : 'not crossed now'; };
  return [proposal ? '**Proposal: warning rules for this project**' : '**Warning rules on this project**',
    ...rules.map(r => `- ${ruleText(r)}${r.dflt ? ' (no number given: 5 working days is the near-critical band; say "more than 10 days of float" to change it)' : ''}: ${st(r)}.`),
    proposal ? '\nAccept stores them for this project. They are checked when you open the project on Home and in every KPI or trend answer; nothing runs in the background and nothing is sent.' : '\nChecked on Home and in the KPI and trend answers. Say "warn me when ..." to change a rule.'].join('\n');
}
