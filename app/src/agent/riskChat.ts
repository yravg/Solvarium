// WF-T16 schedule risk from the chat (CLAIMS-15, CLAIMS-14, CLAIMS-16, CLAIMS-18). Pure part: the route tests and the answer texts. The
// numbers come from the caller (agent/forensicApp.js): the register mapping (analysis/risk/registerMap.js), the uncertainty template
// (analysis/risk/uncertainty.js expandTemplate), the seeded Monte Carlo of the Risk screens (the chat's own qsra answer, agent/analysisLive.js),
// the schedule's risk findings (analysis/risk/register.js proposeRisks) and the weather walk (analysis/xlg/weather.js weatherDowntime).
// No React, no storage, no engine.
//
// Contract
//   RISK_ROUTES [{ key, tool, test(msg, refs) }]   checked in order by forensicApp.js forensicTurn (after a pure "where / how" check)
//     riskimport   a register workbook attached + "load / import / bring in these risks"     -> proposal (Accept enters the rows)
//     qsra         "P50 / P80 / P90", "QSRA", "confidence in the finish"                       -> only when nothing is set to simulate: the template proposal
//     riskworkshop "risks for the workshop", "candidate risk list"                             -> a draft (Drafts F198, kind 'risk-workshop')
//     weather      "weather downtime / risk / windows", "metocean", "sea state" (no % in it: a downtime % is the Monte Carlo what-if's), or a sheet
//                  attached with an Hs / wind limit in the question
//   importText(m, file, have) -> markdown   m = registerMap.js mapRegister ok result; have: ids already in the register
//   templateText(t, f) -> markdown           t = { n, lo, hi, minDur, finish, rev }
//   weatherNeeds(f) -> markdown              what a weather answer needs, and the wordings that work now
//   weatherText(w, f) -> markdown            w = { file, limits, rows: weatherDowntime acts + names, from, to, days, scope, outside: [ids not covered] }
//   limitsIn(msg) -> { hs, wind } | null     "Hs 1.5 m", "wind 12 m/s" read from the question
import { WORKSHOP } from '../analysis/drafts/reviewDrafts.js'; // one wording for the route and the Drafts intent

export type RiskRouteKey = 'riskimport' | 'riskworkshop' | 'weather' | 'qsra';

export interface RiskRefAttachment {
  sheets?: ReadonlyArray<unknown> | null;
  [key: string]: unknown;
}

export interface RiskRouteRule {
  key: RiskRouteKey;
  tool: 'propose' | 'q' | 'analysis';
  test: (msg: string, refs?: ReadonlyArray<RiskRefAttachment | null | undefined>) => boolean;
}

export interface RiskImportRow {
  id: string;
  title?: string;
  line?: number;
  prob?: number;
  o?: number;
  ml?: number;
  p?: number;
  acts: string[];
  problems: string[];
  fixedImpact?: boolean;
  matched: Array<{ by: string; text: string; id: string }>;
}

export interface RiskImportMappingResult {
  sheet: string;
  headerRow: number;
  scale?: string;
  mapping: Array<{ header: string; field: string }>;
  rows: RiskImportRow[];
}

export interface UncertaintyTemplateSummary {
  n: number;
  lo: number;
  hi: number;
  minDur: number;
  finish: string;
  rev: string;
}

export interface ForensicSourceFoot {
  rev: string;
  dataDate: string;
}

export interface WeatherLimits {
  hs: number | null;
  wind: number | null;
}

export interface WeatherDowntimeRow {
  id: string;
  name: string;
  lost: number;
  delay: number;
  planned: number;
  workable: number;
}

export interface WeatherSummaryPayload {
  file: string;
  limits: WeatherLimits;
  rows: WeatherDowntimeRow[];
  from: string;
  to: string;
  days: number;
  scope?: string;
  outside?: string[];
}

const ASK_FOR = /^\s*(?:where|how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu)|open)\b/i;
const LOAD = /\b(?:load|import|bring|use|add|map|read|take|enter|put)\b[^.?!]{0,50}\b(?:risks?|register)\b|\brisk\s+register\b[^.?!]{0,40}\b(?:in|into)\b/i;
const QSRA = /\bp\s?(?:50|80|90)\b|\bqsra\b|\bschedule\s+risk\s+analysis\b|\bconfiden\w*\b[^.?!]{0,30}\b(?:finish|date|completion|handover)\b|\b(?:finish|date|completion)\b[^.?!]{0,30}\bconfiden\w*/i;
const WEATHER = /\bweather\b[^.?!]{0,50}\b(?:downtime|risk|windows?|lost|lose|losses|delay\w*|allowance)\b|\b(?:downtime|windows?|lost|lose)\b[^.?!]{0,40}\bweather\b|\bmetocean\b|\bsea[- ]state\b|\bwave\s+height\b|\bhs\s+limit/i;
const hasSheet = (refs?: ReadonlyArray<RiskRefAttachment | null | undefined>): boolean => (refs || []).some(r => Boolean(r && (r.sheets || []).length));

export const RISK_ROUTES: ReadonlyArray<RiskRouteRule> = [
  { key: 'riskimport', tool: 'propose', test: (m, refs) => LOAD.test(m) && hasSheet(refs) },
  { key: 'riskworkshop', tool: 'q', test: (m) => WORKSHOP.test(m) },
  { key: 'weather', tool: 'q', test: (m, refs) => (WEATHER.test(m) && !/\d+(?:\.\d+)?\s*%/.test(m)) || (hasSheet(refs) && !!limitsIn(m)) }, // a metocean sheet + "Hs 1.5 m"
  { key: 'qsra', tool: 'analysis', test: (m) => QSRA.test(m) && !/#|\d\s*%|^\s*what\s+if\b/i.test(m) }, // "P80 of #A30" and "10% downtime ... P80" keep the chat's own Monte Carlo paths
];

export const riskRoute = (msg: unknown, refs: ReadonlyArray<RiskRefAttachment | null | undefined> = []): RiskRouteKey | null => {
  const m = String(msg || '');
  if (ASK_FOR.test(m)) return null;
  return RISK_ROUTES.find(r => r.test(m, refs))?.key || null;
};

const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const FIELD: Record<string, string> = { id: 'risk id', title: 'title', description: 'description', prob: 'probability (%)', o: 'impact min (wd)', ml: 'impact most likely (wd)', p: 'impact max (wd)', acts: 'affected activities', owner: 'owner', category: 'category', mitigation: 'mitigation' };

// ------------------------------------------------------------------ CLAIMS-15 register import
export function importText(m: RiskImportMappingResult, file: string, have: ReadonlySet<string> = new Set()): string {
  const good = m.rows.filter(r => !r.problems.length), bad = m.rows.filter(r => r.problems.length);
  const upd = good.filter(r => have.has(r.id));
  const lines = [`**Risk register: ${file}** · sheet ${m.sheet}, header on row ${m.headerRow} · ${plural(m.rows.length, 'risk row')}.`,
    `- **Columns read:** ${m.mapping.map(x => `${x.header} → ${FIELD[x.field] || x.field}`).join('; ')}.`];
  if (m.scale === 'fraction') lines.push('- Probabilities are written as fractions (0 to 1) in this file, so they are read as percent x 100.');
  if (m.rows.some(r => r.fixedImpact)) lines.push('- The file has one impact column, no min / max: each impact is read as a fixed delay (min = most likely = max), no range.');
  if (m.rows.some(r => r.matched.some(x => x.by === 'name'))) lines.push(`- Activities matched by name: ${m.rows.flatMap(r => r.matched.filter(x => x.by === 'name').map(x => `"${x.text}" → ${x.id}`)).slice(0, 8).join(', ')}.`);
  if (good.length) lines.push('', `**Ready to enter** (${good.length}${upd.length ? `, ${upd.length} already in the register and updated` : ''}):`,
    ...good.slice(0, 15).map(r => `- ${r.id} ${r.title}: ${r.prob}% · ${r.o} / ${r.ml} / ${r.p} wd · ${r.acts.join(', ')}${have.has(r.id) ? ' (updates the register row)' : ''}`),
    ...(good.length > 15 ? [`- … ${good.length - 15} more`] : []));
  if (bad.length) lines.push('', `**Questions** (${bad.length} row${bad.length === 1 ? '' : 's'} not entered until answered):`, ...bad.slice(0, 10).map(r => `- row ${r.line} ${r.id}${r.title ? ' ' + r.title : ''}: ${r.problems.join('; ')}.`),
    ...(bad.length > 10 ? [`- … ${bad.length - 10} more`] : []), 'Fix them in the file and attach it again, or enter them in Risk · Register.');
  lines.push('', good.length ? `Accept enters the ${plural(good.length, 'risk')} in Risk · Register as accepted risks, so the next Monte Carlo samples them ("what is the P80 finish?"). Undo takes them back. Nothing changes before Accept.`
    : 'No row can enter the register as it is, so nothing is proposed.');
  lines.push('', `Source: ${file} (sheet ${m.sheet}), columns mapped by their names (analysis/risk/registerMap.js); activities checked against the open schedule.`);
  return lines.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-14 nothing to simulate: the uncertainty template as one proposal
export function templateText(t: UncertaintyTemplateSummary, f: ForensicSourceFoot): string {
  return [`No duration ranges and no accepted risk are set on **${t.rev}**, so a P-date would be the deterministic finish (${t.finish}) and say nothing about confidence.`,
    `Proposal: apply the **uncertainty template** to the ${plural(t.n, 'open activity', 'open activities')} of ${t.minDur} working days or more: optimistic ${Math.round(t.lo * 100)}% and pessimistic ${Math.round(t.hi * 100)}% of the remaining duration, most likely = the planned duration (the Risk · Inputs template).`,
    'Accept writes these ranges to Risk · Inputs (one undo step) and runs the seeded Monte Carlo of the Risk screen right away: the answer gives P50, P80 and P90 with the iterations and the seed. Your own ranges or a risk register ("load these risks" with the workbook attached) replace the template.',
    '', `Source: uncertainty template (analysis/risk/uncertainty.js expandTemplate) on ${f.rev} · data date ${f.dataDate}.`].join('\n');
}

// ------------------------------------------------------------------ CLAIMS-18 weather
const LIM = { hs: /\b(?:hs|wave\s+height|significant\s+wave\s+height)\s*(?:limit\s*)?(?:of\s+|=\s*|<=?\s*|below\s+|under\s+|up\s+to\s+)?(\d+(?:\.\d+)?)\s*m\b/i, wind: /\bwind\s*(?:speed\s*)?(?:limit\s*)?(?:of\s+|=\s*|<=?\s*|below\s+|under\s+|up\s+to\s+)?(\d+(?:\.\d+)?)\s*(?:m\/s|ms|mps)\b/i };
export function limitsIn(msg: unknown): WeatherLimits | null {
  const hs = LIM.hs.exec(String(msg || '')), wind = LIM.wind.exec(String(msg || ''));
  return hs || wind ? { hs: hs ? +hs[1] : null, wind: wind ? +wind[1] : null } : null;
}
export function weatherNeeds(f: ForensicSourceFoot, { series = false, configured = null }: { series?: boolean; configured?: { n: number; source?: string } | null } = {}): string {
  const lines: string[] = [];
  if (configured) lines.push(`Weather limits are set for ${plural(configured.n, 'activity', 'activities')} in Risk · Weather windows (${configured.source || 'hindcast'}). They enter the Monte Carlo: ask "what is the P80 finish?" to get the weather-adjusted P-dates, or open Weather windows (F155) to see the days lost per window and apply them as a scenario.`);
  else lines.push('No weather data is set on this schedule, so the days lost to weather cannot be computed yet. Any of these works now:');
  if (!configured) lines.push(
    '- a downtime share as a risk: "weather risk with about 10% downtime on the overall schedule, give P50/P80/P90" runs the seeded Monte Carlo now;',
    `- a metocean series: attach the CSV (date, Hs in m, wind in m/s) and ask with the limit, for example "what do the lifts lose with Hs 1.5 m?"${series ? ' (the attached file holds no date and Hs / wind columns, or the question names no limit)' : ''};`,
    '- Risk · Weather windows (F155): paste the series and set the Hs / wind limit per operation, then Apply as a scenario.');
  lines.push('', `Source: the weather records of ${f.rev} (Risk · Weather windows) · data date ${f.dataDate}.`);
  return lines.join('\n');
}
export function weatherText(w: WeatherSummaryPayload, f: ForensicSourceFoot): string {
  const lim = [w.limits.hs != null ? `Hs <= ${w.limits.hs} m` : null, w.limits.wind != null ? `wind <= ${w.limits.wind} m/s` : null].filter(Boolean).join(' and ');
  const hit = w.rows.filter(r => r.lost > 0).sort((a, b) => b.lost - a.lost || String(a.id).localeCompare(String(b.id)));
  return [`**Weather downtime from ${w.file}** · ${plural(w.days, 'day')} of data (${w.from} to ${w.to}) · a day is workable when ${lim}; a day with no data counts as workable.`,
    `- ${plural(w.rows.length, 'activity', 'activities')} checked${w.scope ? ' (' + w.scope + ')' : ''}; ${!w.rows.length ? 'no planned dates fall inside the data.' : hit.length ? plural(hit.length, 'activity loses', 'activities lose') + ' days:' : 'none loses a day inside its planned dates.'}`,
    ...((w.outside || []).length ? [`- Outside the data, not checked: ${w.outside!.slice(0, 8).join(', ')}${w.outside!.length > 8 ? ` and ${w.outside!.length - 8} more` : ''} (their planned dates are not covered by ${w.from} to ${w.to}; attach a series that covers them).`] : []),
    ...hit.slice(0, 12).map(r => `  - ${r.id} ${r.name}: ${plural(r.lost, 'unworkable day')} on the way, finishes ${r.delay > 0 ? `${r.delay} day${r.delay === 1 ? '' : 's'} later` : 'on time'} (planned ${r.planned} days, ${r.workable} of them workable as planned).`),
    ...(hit.length > 12 ? [`  - … ${hit.length - 12} more`] : []),
    `- Each activity is walked alone from its CPM start (no carry between activities); the ripple through the logic is the scenario of Risk · Weather windows (F155, Apply as a scenario).`,
    '', `Source: ${w.file}, weather walk (analysis/xlg/weather.js weatherDowntime) on the CPM dates of ${f.rev} · data date ${f.dataDate}.`].join('\n');
}
