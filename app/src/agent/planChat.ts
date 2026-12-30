// WF-T17 "building and checking a schedule from words and documents": the pure part of the planning turns of the chat. The routes (wording
// only), the readers of a sentence (work week, holidays, template parameters, crews) and the texts; agent/planApp.js is the glue that reads
// the open schedule and builds the proposals. Every change to the open schedule is a proposal applied only by the planner's Accept:
//   - an edit the rule parser can say (crew on activities, a duration) goes through agent.resolveEditIntent, as the chat's own edits do;
//   - a cleanse fix (lags, hard constraints, open ends) is a cleanse proposal (analysis/quality/cleanse.js, the "Fix open ends" Accept path);
//   - a calendar or an activity code is a fix { op: 'plan:calendar' | 'plan:codes' } applied by applyPlanOp below on Accept
//     (agent/answersApp.js actionDecide 'plan_fix' commits it through app.wsCommit: re-solved, one undo step).
// A new schedule is never written by a turn: it is a preview, and Accept opens it as a new project (the builder's openBuilt, or the Import
// check for a PDF Gantt).
//
// Contract (pure: no React, no DOM, no storage, no clock; `solve` is the caller's CPM)
//   PLAN_ROUTES [{ key, tool, test(msg) }], PLAN_KEYS   spread at the end of agent/answers.js ANSWER_ROUTES (agent/planApp.js answers them;
//       routeAnswer keeps a "where / how do I / open" wording for the catalogue)
//   datesIn(text) -> [{ from, to, quote }]   ISO / dd/mm/yyyy / "1 May 2027" / "May 1, 2027"; "from X to Y", "X - Y" make one range
//   calendarAsk(msg) -> null | { week: [7] | null, days: string (what the week says), cal: string | null }   week Mon first
//   calendarPlan(project, { startDate, msg, lines, solve }) -> { text } | { text, fix, project, edits, ids }
//       lines: [{ text, src }] of an attached holiday list (each date keeps its line); the message's own dates count too
//   applyPlanOp(project, fix) -> project   'plan:calendar' { cal, week, days } rebuilds that calendar (engine makeCalendar);
//       'plan:codes' { type, set: { id: value } } writes project.ext.F16.codes (what the P6 export writes back); other ops: unchanged
//   pathReview(project, cpm) -> { path: [ids], findings: [{ id, kind, text }], fixIds: Set }   the driving path (critical, not complete,
//       by early start) and what on it a reviewer questions: lags, leads, non-FS links between two path activities, constraints, durations
//       over 44 wd, submittal / approval / procurement work driving the finish
//   uncoded(project, type) -> { types: [string], type, ids }   activities (work, not milestones) with no value for the code type
//   codeMatch(project, dict, type) -> { rows: [{ id, name, value, conf, why }], low: [...] }   dict [{ value, text }]; conf = the share of
//       the activity name's words found in the dictionary text (+0.25 when a WBS word is), halved on a tie; conf < 0.5 goes to `low`
//       (listed for review, not proposed)
//   boqRows(sheets) -> null | { rows: [{ row, ref, text, qty, unit, norm, crews }] , sheet }   a BoQ sheet: quantity + productivity columns
//   boqPlan(project, boq, { crews }) -> { rows: [{ id, name, qty, unit, norm, crews, dur, before, line }], noNorm, unmatched }
//       dur = ceil(qty / (norm x crews)) working days; an activity is matched by its id in the row, else by the row text in its name
//   templateAsk(msg, templates) -> null | { template, params, start, why }   a template named by its words (floors / storeys, km)
//   crewAsk(msg) -> null | string   "load 4 welders on all Install activities" -> "Assign 4 welders to all Install activities" (the
//       wording agent.resolveEditIntent reads as set_resource)
// Refusals: nothing throws; a sentence with nothing to read returns null and the turn goes on as before.
import { detachedSchedule } from './scheduleApi.ts';
import { newScheduleIntent } from '../analysis/newschedule/intent.ts';
import { schedgenIntent } from '../schedgen/intent.ts';
import { applyEnrichment } from '../schedgen/enrich/apply.ts';

export interface PlanRoute {
  key: string;
  tool: string;
  test: (m: string) => boolean;
}

export interface DateRangeHit {
  from: string;
  to: string;
  quote: string;
}

export interface CalendarAskResult {
  week: number[] | null;
  days: string;
  sat: boolean;
  cal: string | null;
}

export interface CalendarPlanResult {
  text: string;
  fix?: { op: 'plan:calendar'; cal: string; week: number[]; days: number[] };
  project?: any;
  ids?: string[];
  edits?: Array<{ raw: true; activityId: string; activityName: string; field: string; before: string; after: string }>;
}

export interface PathReviewFinding {
  id: string;
  kind: 'lag' | 'lead' | 'soft' | 'hard' | 'constraint' | 'long' | 'admin' | 'open';
  text: string;
}

export interface PathReviewResult {
  path: string[];
  findings: PathReviewFinding[];
  fixIds: Set<string>;
}

export interface BoqRow {
  row: number;
  ref: string;
  text: string;
  qty: number | null;
  unit: string;
  norm: number | null;
  crews: number | null;
}

// ------------------------------------------------------------------ the routes (wording only)
const SUBQA = /\bdcma[- ]?(?:14[- ])?(?:clean|compliant|complian\w*|ready)\b|\b(?:pre[- ]?submission|before\s+(?:the\s+|our\s+)?submission)\b|\bready\s+(?:for|to)\s+(?:the\s+)?(?:submission|submit|issue)\b|\bsubmission\s+(?:qa|check|review)\b|\b(?:make|get)\b[^?.!]{0,40}\bdcma\b|\bdcma[- ]14\b|\bbefore\s+we\s+submit\b|\bhousekeeping\s+fixes\b/i;
const FIXOPEN = /\bfix\s+the\s+open\s+ends\b/i;
const LINKSQ = /\bwhich\s+links?\b[^?.!]{0,40}\bquestionable\b/i;
const CONVERT = /\bconvert\b[^?.!]{0,50}\bdurations?\b[^?.!]{0,40}\bcalendar\b/i;
const STILLUNC = /\b(?:how\s+many|still)\b[^?.!]{0,40}\buncoded\b/i;
const LOADHIST = /\bload\b[^?.!]{0,30}\bresources?\b[^?.!]{0,80}\bhistogram\b/i;
const FINLEV = /\bfinish\b[^?.!]{0,40}\b(?:move|moved|after)\b[^?.!]{0,20}\blevell/i;
const OFFICE = /\blevel\s*[1-4]\b[^?.!]{0,60}\b(?:programme|program)\b/i;
const LISTQ = /\b(?:excel|csv|xlsx|activity\s+list)\b/i;
const LISTDO = /\b(?:build|make|create|turn)\b[^?.!]{0,40}\b(?:schedule|programme)\b/i;
const LISTROWS = /\bwhich\s+rows?\b[^?.!]{0,40}\b(?:could\s+not|refus|read)\b/i;
const BOQQ = /\bboq\b|\bbill\s+of\s+quantit/i;
const BASIS = /\bbasis\s+for\s+each\s+activit/i;
const COMMISSION = /\b(?:add|insert)\b[^?.!]{0,40}\bcommission/i;
export const newschedWording = (msg: any): 'rows' | 'list' | 'basis' | 'boq' | 'commission' | 'office' | null => {
  const m = String(msg || '');
  if (LISTROWS.test(m)) return 'rows';
  if (LISTQ.test(m) && LISTDO.test(m)) return 'list';
  if (BASIS.test(m)) return 'basis';
  if (BOQQ.test(m)) return 'boq';
  if (COMMISSION.test(m)) return 'commission';
  if (OFFICE.test(m)) return 'office';
  return null;
};
const FIXLAGS = /\b(?:fix|convert|replace|clean\s+up|remove)\b[^?.!#]{0,20}\b(?:the\s+|all\s+)?(?:positive\s+)?lags?\b/i;
const FIXHARD = /\b(?:fix|convert|relax|soften|replace|remove)\b[^?.!#]{0,20}\b(?:the\s+|all\s+)?(?:hard|mandatory)\s+constraints?\b/i;
const CPREV = /\b(?:critical|driving|longest)\s+path\b[^?.!]{0,40}\b(?:credible|make\s+sense|makes\s+sense|sensible|realistic|sound|valid|reasonable)\b|\b(?:review|check|walk)\b[^?.!]{0,30}\b(?:logic|driving\s+path|critical\s+path)\b[^?.!]{0,30}\b(?:before|prior\s+to|for)\s+(?:issue|issuing|submission|submit\w*)\b|\blogic\s+review\b/i;
const CAL = /\b(?:[4-7]|four|five|six|seven)[- ]day\s+(?:work(?:ing)?\s+)?week\b|\b(?:public\s+)?holidays?\b[^?.!]{0,60}\bcalendar\b|\bcalendar\b[^?.!]{0,60}\bholidays?\b|\b(?:set|make|change|create|use)\b[^?.!]{0,30}\b(?:calendar|work(?:ing)?\s+week)\b|\b(?:shutdown|non[- ]working)\b[^?.!]{0,40}\bfrom\b/i;
const UNCODED = /\b(?:no|without|missing|lack(?:s|ing)?)\s+(?:an?\s+)?(?:[a-z][\w-]*\s+)?(?:activity\s+)?codes?\b|\buncoded\b/i;
const TEMPL = /\btemplates?\b/i, TEMPL_DO = /\b(?:start|use|new|from|which|list|what|our|company|show|available|have)\b/i, TEMPL_NOT = /\buncertainty|three[- ]point|dashboard|letter|email|report\b/i;
export const PLAN_ROUTES: PlanRoute[] = [
  { key: 'subqa', tool: 'q', test: (m) => SUBQA.test(m) || FIXOPEN.test(m) },
  { key: 'fixlags', tool: 'propose', test: (m) => FIXLAGS.test(m) },
  { key: 'fixhard', tool: 'propose', test: (m) => FIXHARD.test(m) },
  { key: 'cpreview', tool: 'q', test: (m) => CPREV.test(m) || LINKSQ.test(m) },
  { key: 'calendar', tool: 'propose', test: (m) => (CAL.test(m) || CONVERT.test(m)) && !/^\s*(?:which|what)\b/i.test(m) },
  { key: 'uncoded', tool: 'q', test: (m) => (UNCODED.test(m) && /\bactivit|tasks?\b/i.test(m)) || STILLUNC.test(m) },
  { key: 'resload', tool: 'propose', test: (m) => !!crewAsk(m) || LOADHIST.test(m) || FINLEV.test(m) }, // a crew sentence is an edit proposal; a histogram or "did the finish move" is read from the CPM and does not level
  { key: 'schedgen', tool: 'propose', test: (m) => !!schedgenIntent(m) }, // T-GEN-01: "generate a realistic ... schedule" / "make this schedule realistic" -> SchedGen proposal (schedgen/)
  { key: 'newsched', tool: 'propose', test: (m) => !!newScheduleIntent(m) || !!newschedWording(m) }, // PLAN-06: a template the sentence names -> preview + Accept, else the New schedule wizard prefilled (NS-09); also an activity list, a BoQ and a commissioning follow-up when no file is attached
  { key: 'template', tool: 'propose', test: (m) => TEMPL.test(m) && TEMPL_DO.test(m) && !TEMPL_NOT.test(m) },
];
export const PLAN_KEYS: Set<string> = new Set(PLAN_ROUTES.map(r => r.key));

const plural = (n: number, one: string, many: string = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[], n = 8): string => xs.slice(0, n).join(', ') + (xs.length > n ? ` and ${xs.length - n} more` : '');
const isWork = (a: any): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';
const DAY = 86400000;
const msOf = (iso: string): number => Date.parse(iso + 'T00:00:00Z');
const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const dmy = (iso: string | null | undefined): string => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—');

// ------------------------------------------------------------------ dates and the work week
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ONE = '(?:(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})/(\\d{1,2})/(\\d{4})|(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MON + '\\.?,?\\s+(\\d{4})|' + MON + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4}))';
const iso3 = (y: number, m: number, d: number): string | null => { const s = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); return m >= 1 && m <= 12 && isoOf(msOf(s)) === s ? s : null; };
const mo = (w: string): number => MONTHS.indexOf(String(w).slice(0, 3).toLowerCase()) + 1;
function oneDate(m: RegExpMatchArray): string | null { return m[1] ? iso3(+m[1], +m[2], +m[3]) : m[4] ? iso3(+m[6], +m[5], +m[4]) : m[7] ? iso3(+m[9], mo(m[8]), +m[7]) : iso3(+m[12], mo(m[10]), +m[11]); }
const ONE_G = new RegExp(ONE, 'gi');
export function datesIn(text: any): DateRangeHit[] {
  const t = String(text || ''), hits = [...t.matchAll(ONE_G)].map(m => ({ iso: oneDate(m), at: m.index ?? 0, end: (m.index ?? 0) + m[0].length })).filter((h): h is { iso: string; at: number; end: number } => !!h.iso), out: DateRangeHit[] = [];
  for (let i = 0; i < hits.length; i++) {
    const a = hits[i], b = hits[i + 1], join = b ? t.slice(a.end, b.at) : '';
    const range = !!(b && /^\s*(?:to|until|till|through|thru|-|–)\s*$/i.test(join) && b.iso >= a.iso && msOf(b.iso) - msOf(a.iso) <= 366 * DAY); // forwards, within a year
    const from = Math.max(0, t.lastIndexOf('\n', a.at) + 1), quote = t.slice(a.at, range ? b.end : a.end).trim();
    out.push({ from: a.iso, to: range ? b.iso : a.iso, quote: quote || t.slice(from, a.end).trim() });
    if (range) i++;
  }
  return out;
}
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DNAME = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const NUMW: Record<string, number> = { four: 4, five: 5, six: 6, seven: 7 };
const FLOORN: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const weekText = (w: number[]): string => { const on = w.map((x, i) => (x ? DNAME[i] : null)).filter(Boolean); return on.length === 7 ? 'every day' : on.join(', '); };
export function calendarAsk(msg: any): CalendarAskResult | null {
  const s = String(msg || '');
  let week: number[] | null = null, days = '';
  const n = /\b([4-7]|four|five|six|seven)[- ]day\s+(?:work(?:ing)?\s+)?week\b/i.exec(s);
  if (n) { const k = NUMW[n[1].toLowerCase()] || +n[1]; week = DAYS.map((_, i) => (i < k ? 1 : 0)); days = `${k}-day week`; }
  const r = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s+(?:to|through|thru|until|-|–)\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i.exec(s);
  if (r) { const a = DAYS.indexOf(r[1].toLowerCase()), b = DAYS.indexOf(r[2].toLowerCase()); week = DAYS.map(() => 0); for (let i = a; ; i = (i + 1) % 7) { week[i] = 1; if (i === b) break; } days = `${DNAME[a]} to ${DNAME[b]}`; }
  const sat = /\bsaturdays?\s+(?:are\s+|is\s+|as\s+)?(?:a\s+)?(?:working|work\s+days?|on)\b/i.test(s);
  if (sat && week) week[5] = 1;
  const cal = /\bcalendar\s+([A-Za-z0-9_-]{2,20})\b/.exec(s);
  return week || datesIn(s).length || sat ? { week, days: days || (sat ? 'Saturdays working' : ''), sat, cal: cal ? cal[1] : null } : null;
}

// ------------------------------------------------------------------ PLAN-10 the calendar proposal
const edit = (activityId: string, activityName: string, field: string, before: string, after: string) => ({ raw: true as const, activityId, activityName, field, before, after });
const near = (text: string, q: string): string => { const t = String(text).replace(/\[page \d+\]\s*/g, ''), i = t.indexOf(q); if (i < 0) return q; const a = Math.max(0, i - 40); return (a ? '…' + t.slice(a, i).replace(/^\S*\s/, '') : t.slice(0, i)) + q; }; // the words just before a date in a long line
export function calendarPlan(project: any, { startDate, msg = '', lines = [], solve }: { startDate: string; msg?: string; lines?: Array<{ text: string; src: string }>; solve: (p: any) => any }): CalendarPlanResult {
  const ask = calendarAsk(msg) || { week: null, days: '', sat: false, cal: null };
  const cals = project.calendars || {}, calId: string = ask.cal && cals[ask.cal] ? ask.cal : project.defaultCal, c = cals[calId];
  if (!c || !Array.isArray(c.week)) return { text: 'The open schedule has no day-grid calendar to change.' };
  if (project.spiderSource || (project.ext && project.ext.F03)) return { text: `This schedule keeps its calendars in the Calendars book (weeks and exceptions with hours), so a change from the chat could disagree with it. Open **Calendars** (F03) to set the week and the holidays there; the day grid follows.` };
  const week: number[] = ask.week ? ask.week.slice() : c.week.slice();
  if (ask.sat && !ask.week) week[5] = 1;
  const srcs = [...datesIn(msg).map(d => ({ ...d, src: 'your message' })), ...lines.flatMap(l => datesIn(l.text).map(d => ({ ...d, src: l.src, quote: near(l.text, d.quote) })))];
  const seen = new Set<string>(), hol: Array<{ iso: string; quote: string; src: string }> = [];
  for (const d of srcs) for (let t = msOf(d.from); t <= msOf(d.to); t += DAY) { const iso = isoOf(t); if (seen.has(iso)) continue; seen.add(iso); hol.push({ iso, quote: d.quote, src: d.src }); }
  hol.sort((a, b) => (a.iso < b.iso ? -1 : 1));
  const dayOf = (iso: string) => Math.round((msOf(iso) - msOf(startDate)) / DAY), H = c.horizon || project.horizon;
  const inSpan = hol.filter(h => dayOf(h.iso) >= 0 && dayOf(h.iso) <= H), out = hol.filter(h => !inSpan.includes(h));
  const weekSame = week.every((x, i) => !!x === !!c.week[i]);
  const had = new Set<number>(c.exceptions || []), add = inSpan.filter(h => !had.has(dayOf(h.iso)));
  if (weekSame && !add.length) return { text: `Nothing to change on calendar **${c.name || calId}**: ${hol.length ? 'every date given is already a holiday on it or falls outside the schedule (' + list(out.map(h => dmy(h.iso)), 4) + ')' : 'the week is already ' + weekText(c.week) + ' and no holiday date was given (write it as 1 May 2027 or 2027-05-01)'}.` };
  const days = [...new Set<number>([...(c.exceptions || []), ...add.map(h => dayOf(h.iso))])].sort((a, b) => a - b);
  const fix = { op: 'plan:calendar' as const, cal: calId, week, days };
  const next = applyPlanOp(project, fix);
  const b = solve(project), a = solve(next);
  if (!a || a.ok === false) return { text: `The calendar change does not solve: ${(a && a.error) || 'the engine refused it'}. Nothing changed.` };
  const F = (x: any) => Math.max(0, ...project.activities.map((y: any) => x.F[y.id] || 0)), fin = (t: number) => isoOf(msOf(startDate) + Math.max(0, t - 1) * DAY); // F is exclusive
  const moved = project.activities.filter(isWork).map((y: any) => ({ id: y.id as string, name: y.name as string, d: (a.S[y.id] || 0) - (b.S[y.id] || 0) })).filter((x: any) => x.d).sort((x: any, y: any) => Math.abs(y.d) - Math.abs(x.d));
  const onWork = add.filter(h => c.isWork && c.isWork[dayOf(h.iso)]);
  const lines2 = [`Proposal: calendar **${c.name || calId}** (${plural(project.activities.filter((y: any) => (y.cal || project.defaultCal) === calId).length, 'activity', 'activities')} use it)`,
    `- Work week: ${weekText(c.week)} → **${weekText(week)}**${weekSame ? ' (unchanged)' : ''}.`,
    `- Holidays added: ${add.length ? add.map(h => `${dmy(h.iso)} (${h.src}: "${h.quote}")`).slice(0, 12).join('; ') + (add.length > 12 ? `; and ${add.length - 12} more` : '') : 'none'}${add.length && onWork.length < add.length ? `; ${add.length - onWork.length} of them already off on the old week` : ''}.`,
    ...(out.length ? [`- Outside the schedule (before day 0 or after the calendar horizon), not added: ${list(out.map(h => dmy(h.iso)), 6)}.`] : []),
    `- Finish: ${dmy(fin(F(b)))} → **${dmy(fin(F(a)))}** (${F(a) - F(b) >= 0 ? '+' : '−'}${Math.abs(F(a) - F(b))} calendar days).`,
    `- Activities that move: ${moved.length ? moved.slice(0, 8).map((x: any) => `${x.id} ${x.d > 0 ? '+' : '−'}${Math.abs(x.d)} d`).join(', ') + (moved.length > 8 ? ` and ${moved.length - 8} more` : '') : 'none'}.`,
    'Durations stay in working days; only the dates move. Nothing changes until you Accept; Undo takes it back.'];
  return { text: lines2.join('\n'), fix, project: next, ids: moved.map((x: any) => x.id), edits: [edit(calId, c.name || calId, 'work week', weekText(c.week), weekText(week)), ...add.slice(0, 40).map(h => edit(calId, c.name || calId, 'holiday', 'working', dmy(h.iso)))] };
}

export function applyPlanOp(project: any, fix: any): any {
  const f = fix || {};
  if (f.op === 'plan:calendar') {
    const c = (project.calendars || {})[f.cal];
    if (!c || !Array.isArray(f.week) || f.week.length !== 7 || !Array.isArray(f.days)) return project;
    const H = c.horizon || project.horizon, work = (c.workExceptions || []).filter((t: number) => !f.days.includes(t));
    const n = detachedSchedule.calendar(c.id || f.cal, c.name, f.week.map((x: any) => (x ? 1 : 0)), c.day0, H, { nonWorkDays: f.days.filter((t: any) => Number.isInteger(t) && t >= 0 && t <= H + 1), workDays: work });
    return { ...project, calendars: { ...project.calendars, [f.cal]: { ...c, ...n } } };
  }
  if (f.op === 'plan:schedgen' && f.proposal && Array.isArray(f.proposal.rows)) return applyEnrichment(project, f.proposal, { links: f.links || [] }); // T-GEN-01: never overwrites a given field
  if (f.op === 'plan:codes' && f.type && f.set && typeof f.set === 'object') {
    const ext = project.ext || {}, F16 = ext.F16 || {}, codes: Record<string, any> = { ...(F16.codes || {}) };
    for (const [id, v] of Object.entries(f.set)) codes[id] = { ...(codes[id] || {}), [f.type]: String(v) };
    return { ...project, ext: { ...ext, F16: { ...F16, codes } } };
  }
  return project;
}

// ------------------------------------------------------------------ PLAN-12 the driving path review
const ADMIN = /\b(?:submit\w*|submittals?|approv\w*|review\w*|permits?|consents?|procure\w*|purchase|tender\w*|deliver\w*|design|drawings?)\b/i;
const HARD = new Set(['MSO', 'MFO', 'SO', 'FO']);
export function pathReview(project: any, cpm: any): PathReviewResult {
  const acts = project.activities.filter((a: any) => isWork(a) && a.status !== 'Complete'), by = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const crit: Set<string> = cpm && cpm.critical instanceof Set ? cpm.critical : new Set(), S = (cpm && (cpm.ES || cpm.S)) || {};
  const path: string[] = acts.filter((a: any) => crit.has(a.id)).sort((x: any, y: any) => (S[x.id] || 0) - (S[y.id] || 0)).map((a: any) => a.id), on = new Set(path), findings: PathReviewFinding[] = [], fixIds = new Set<string>();
  for (const id of path) {
    const a = by.get(id);
    for (const l of a.preds || []) {
      if (!on.has(l.id)) continue;
      const t = l.type || 'FS', lag = l.lag || 0, lk = `${l.id} → ${id} ${t}${lag ? (lag > 0 ? '+' : '') + lag : ''}`;
      if (lag > 0) { findings.push({ id, kind: 'lag', text: `${lk}: a lag of ${lag} wd drives the path; time with no activity behind it` }); fixIds.add(id); }
      if (lag < 0) findings.push({ id, kind: 'lead', text: `${lk}: a lead (negative lag) on the path` });
      if (t !== 'FS') findings.push({ id, kind: 'soft', text: `${lk}: ${t} logic drives the path; check it is a real overlap, not preferential` });
    }
    for (const k of ['cstr', 'cstr2']) if (a[k] && a[k].type) { const h = HARD.has(a[k].type); findings.push({ id, kind: h ? 'hard' : 'constraint', text: `${id} ${a.name}: ${a[k].type} constraint on the path${h ? ' (hard: it overrides the logic)' : ''}` }); if (h) fixIds.add(id); }
    if (a.dur > 44) findings.push({ id, kind: 'long', text: `${id} ${a.name}: ${a.dur} wd on the path (over 44 wd: split it so progress can be measured)` });
    if (ADMIN.test(a.name || '')) findings.push({ id, kind: 'admin', text: `${id} ${a.name}: submittal, approval or procurement work drives the finish; confirm it should` });
  }
  const first = path[0] && by.get(path[0]);
  if (first && !(first.preds || []).length && path.length > 1 && first.dur > 0) findings.push({ id: first.id, kind: 'open', text: `${first.id} ${first.name}: the path starts at an activity with no predecessor (an open start)` });
  return { path, findings, fixIds };
}
export function pathReviewText(r: PathReviewResult, { span, unit, finish }: { span: any; unit: string; finish: string }): string {
  const chain = r.path.length > 8 ? `${r.path.slice(0, 4).join(' → ')} → … → ${r.path.slice(-3).join(' → ')}` : r.path.join(' → ');
  const by: Record<string, number> = {}; for (const f of r.findings) by[f.kind] = (by[f.kind] || 0) + 1;
  const NAMES: Record<string, [string, string]> = { lag: ['lag', 'lags'], lead: ['lead', 'leads'], soft: ['non-FS link', 'non-FS links'], hard: ['hard constraint', 'hard constraints'], constraint: ['other constraint', 'other constraints'], long: ['long duration', 'long durations'], admin: ['submittal / approval activity', 'submittal / approval activities'], open: ['open start', 'open starts'] };
  return [`**Driving path review** · read-only, nothing was changed`,
    `- Path: ${plural(r.path.length, 'activity', 'activities')} (${chain || 'none'}); length ${span} ${unit}, finish ${finish}.`,
    r.findings.length ? `- Questions for the reviewer (${Object.entries(by).map(([k, n]) => plural(n, ...NAMES[k])).join(', ')}):\n${r.findings.slice(0, 12).map((f, i) => `  ${i + 1}. ${f.text}`).join('\n')}${r.findings.length > 12 ? `\n  … ${r.findings.length - 12} more` : ''}`
      : '- Nothing on the path to question: every driving link is FS with no lag, no constraint drives it, no activity is over 44 wd.',
    ''].join('\n');
}

// ------------------------------------------------------------------ PLAN-11 activity codes
const codesOf = (p: any): Record<string, Record<string, any>> => (p && p.ext && p.ext.F16 && p.ext.F16.codes) || {};
export function uncoded(project: any, type?: string | null): { types: string[]; type: string | null; ids: string[]; total: number } {
  const codes = codesOf(project), types = [...new Set(Object.values(codes).flatMap(o => Object.keys(o || {})))].sort();
  const t = type ? types.find(x => x.toLowerCase() === type.toLowerCase()) || types.find(x => x.toLowerCase().includes(type.toLowerCase())) || type : null;
  const work = project.activities.filter((a: any) => isWork(a) && a.dur > 0);
  const ids: string[] = t ? work.filter((a: any) => !String((codes[a.id] || {})[t] ?? '').trim()).map((a: any) => a.id) : work.filter((a: any) => !Object.values(codes[a.id] || {}).some(v => String(v ?? '').trim())).map((a: any) => a.id);
  return { types, type: t, ids, total: work.length };
}
const STOP = new Set(['the', 'and', 'of', 'to', 'for', 'in', 'on', 'a', 'an', 'with', 'all', 'works', 'work']);
const words = (s: any): string[] => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(?:ing|es|s)$/, ''));
export function codeMatch(project: any, dict: Array<{ value: string; text: string }>, type: string) {
  const rows: any[] = [], low: any[] = [], D = (dict || []).map(d => ({ ...d, w: new Set(words(d.text + ' ' + d.value)) })).filter(d => d.w.size);
  for (const a of project.activities.filter((x: any) => isWork(x) && x.dur > 0)) {
    const aw = words(a.name), ww = words(a.wbs || ''); if (!aw.length) continue;
    const sc = D.map(d => { const hit = aw.filter(w => d.w.has(w)), wh = ww.filter(w => d.w.has(w)); return { d, hit: [...hit, ...wh], s: Math.min(1, hit.length / aw.length + (wh.length ? 0.25 : 0)) }; }).sort((x, y) => y.s - x.s); // the name decides; a WBS word adds a quarter
    const best = sc[0]; if (!best || !best.hit.length) { low.push({ id: a.id, name: a.name, value: null, conf: 0, why: 'no dictionary word in its name' }); continue; }
    const tie = sc[1] && sc[1].s === best.s && sc[1].d.value !== best.d.value, conf = tie ? best.s / 2 : best.s;
    const r = { id: a.id, name: a.name, value: best.d.value, conf: Math.round(conf * 100) / 100, why: `name words ${best.hit.join(', ')} match "${best.d.text}"${tie ? ' (tied with ' + sc[1].d.value + ')' : ''}` };
    (conf >= 0.5 ? rows : low).push(r);
  }
  return { rows, low, type };
}

// ------------------------------------------------------------------ PLAN-08 BoQ quantities and productivity norms
const norm = (h: any): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();
const QTY = /^(?:qty|quantity|quantities|boq qty|amount)$/, NORM = /\b(?:norm|productivity|output|rate)\b(?!.*\b(?:cost|price|amount)\b)|per\s+day|\/\s*day/, UNITH = /^(?:unit|uom|units)$/, REF = /^(?:activity(?: id)?|activity code|act id|task id|schedule id|id)$/, TEXT = /^(?:description|item|item description|scope|work|name|activity name)$/, CREWS = /^(?:crews?|gangs?|teams?|no of crews)$/;
const num = (v: any): number | null => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
export function boqRows(sheets: any[]): { rows: BoqRow[]; sheet: string } | null {
  for (const s of sheets || []) {
    const g = s.rows || [];
    for (let i = 0; i < Math.min(g.length, 30); i++) {
      const h = (g[i] || []).map(norm), at = (re: RegExp) => h.findIndex((x: string) => re.test(x));
      const c = { qty: at(QTY), norm: at(NORM), unit: at(UNITH), ref: at(REF), text: at(TEXT), crews: at(CREWS) };
      if (c.qty < 0 || c.norm < 0 || (c.ref < 0 && c.text < 0)) continue;
      const rows: BoqRow[] = g.slice(i + 1).map((r: any[], j: number) => ({ row: i + 2 + j, ref: c.ref >= 0 ? String(r[c.ref] || '').trim() : '', text: c.text >= 0 ? String(r[c.text] || '').trim() : '', qty: num(r[c.qty]), unit: c.unit >= 0 ? String(r[c.unit] || '').trim() : '', norm: num(r[c.norm]), crews: c.crews >= 0 ? num(r[c.crews]) : null }))
        .filter((r: BoqRow) => (r.ref || r.text) && r.qty != null);
      if (rows.length) return { rows, sheet: s.name };
    }
  }
  return null;
}
export function boqPlan(project: any, boq: { rows: BoqRow[]; sheet: string }, { crews = null }: { crews?: number | null } = {}) {
  const work = project.activities.filter((a: any) => isWork(a) && a.status !== 'Complete'), byId = new Map<string, any>(work.map((a: any) => [a.id.toLowerCase(), a]));
  const out: any[] = [], noNorm: any[] = [], unmatched: any[] = [];
  for (const r of boq.rows) {
    const a = (r.ref && byId.get(r.ref.toLowerCase())) || (r.text && work.find((x: any) => norm(x.name) === norm(r.text))) || (r.text && work.find((x: any) => norm(x.name).includes(norm(r.text)) && norm(r.text).length >= 5));
    if (!a) { unmatched.push(r); continue; }
    if (!(r.norm != null && r.norm > 0)) { noNorm.push({ ...r, id: a.id }); continue; }
    const k = crews || (r.crews != null && r.crews > 0 ? r.crews : 1), dur = Math.max(1, Math.ceil((r.qty ?? 0) / (r.norm * k)));
    out.push({ id: a.id, name: a.name, qty: r.qty, unit: r.unit, norm: r.norm, crews: k, dur, before: a.dur, line: `${boq.sheet} row ${r.row}` });
  }
  return { rows: out, noNorm, unmatched };
}

// ------------------------------------------------------------------ PLAN-06 / PLAN-07 templates from a sentence
export function templateAsk(msg: any, templates: any[]) {
  const s = String(msg || ''), low = s.toLowerCase();
  const floors = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[- ]?(?:storey|story|stories|storeys|floors?|levels?)\b/i.exec(s), km = /(\d+(?:\.\d+)?)\s*(?:km|kilomet\w*)\b/i.exec(s);
  const pick = (templates || []).map(t => {
    const keys = (t.params || []).map((p: any) => p.key), name = String(t.name || '').toLowerCase();
    let score = words(name.replace(/\{[^}]*\}/g, '')).filter(w => low.includes(w)).length;
    if (floors && keys.includes('floors')) score += 2;
    if (km && keys.includes('km')) score += 2;
    if (/\b(?:office|building|tower|block|hotel|residential|apartment)\b/.test(low) && keys.includes('floors')) score += 1;
    if (/\bpipeline|pipe\b/.test(low) && keys.includes('km')) score += 1;
    return { t, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score)[0];
  if (!pick) return null;
  const params: Record<string, any> = {};
  for (const p of pick.t.params || []) {
    if (p.key === 'floors' && floors) { const n = +floors[1] || FLOORN[floors[1].toLowerCase()] || 0; params.floors = Math.min(p.max || 99, Math.max(p.min || 1, n)); }
    else if (p.key === 'km' && km) params.km = Math.min(p.max || 999, Math.max(p.min || 1, Math.round(+km[1])));
    else params[p.key] = p.default;
  }
  const d = datesIn(s)[0];
  return { template: pick.t, params, start: d ? d.from : null, why: [floors && `${floors[1]} floors`, km && `${km[1]} km`, d && `start ${dmy(d.from)}`].filter(Boolean) as string[] };
}
export const templateName = (t: any, params: Record<string, any>): string => String(t.name || '').replace(/\{(\w+)\}/g, (_, k) => (params[k] != null ? params[k] : k));

// ------------------------------------------------------------------ PLAN-13 crews on activities from plain words
export function crewAsk(msg: any): string | null {
  const m = /\bload\s+(?:the\s+)?(?:resources?|manpower|labou?r|crews?)?\s*:?\s*(\d+)\s+([a-z][\w -]{1,30}?)\s+(?:on|to|for|onto)\s+(.+)$/i.exec(String(msg || '').trim().replace(/[.!]+$/, ''));
  return m ? `Assign ${m[1]} ${m[2].trim()} to ${m[3].trim()}` : null;
}
