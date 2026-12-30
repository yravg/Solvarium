// WF-T11 contract notices, key dates and claims from the chat (CLAIMS-01, CLAIMS-02, CLAIMS-03, CLAIMS-04, CLAIMS-05, PLAN-17, CLAIMS-20, CLAIMS-09, CLAIMS-13, CLAIMS-08, CLAIMS-11).
// Pure part: the route tests, the readers of contract text (notice periods, key dates, rates) and the answer texts. Every number is read
// from the text, the message or the app's stored data (the caller names which), or computed here from those with the rule said in the
// answer. The app glue (stores, saved versions, CPM, TIA, compare, DCMA) is agent/claimsApp.js. No React, no storage, no clock, no engine.
//
// Contract
//   CLAIM_ROUTES [{ key, tool, test(msg) }]   answer routes (agent/answers.js puts them after 'draft', before 'tia'; first match wins)
//   CLAIM_MODULE { key: module label }          the record module of each route (agent/answersApp.js MODULE)
//   claimRoute(msg) -> key | null
//   periodsFromDoc(ref) -> { delayDays, claimDays, unit: 'calendar' | 'working' | 'week', timeBar, cites: [{ what, text, quote, page, clause }], file } | null
//     notice period = the first time limit (contextRead.js docFacts.periods) of a sentence about a notice that is not the detailed claim;
//     claim period = the first time limit of a sentence about the detailed / fully detailed claim or its particulars; time bar = a sentence
//     saying the claim is barred / not entitled / waived when the notice is late. null when the text states no notice period.
//   horizonOf(msg) -> calendar days ahead the question looks ("this week" 7, "next 14 days" 14, "this month" 30; default 7)
//   noticeWatch({ events, served, periods, calendar, today, horizon }) -> rows: noticeRows (analysis/contract/notices.ts) plus
//     { date, source, left (calendar days from today to the notice due; negative = past), served, bucket: 'barred' | 'overdue' | 'due' | 'served' | 'later' | 'unknown' }
//   noticeText(w, f) -> markdown
//   keyDatesFromDoc(ref) -> [{ name, iso, text, quote, page, clause }]   a sentence with a key-date word and a date
//   matchKey(name, project) -> activity | null    the id the name states, else the activity sharing half its key words (milestones first)
//   keyDateText(rows, f) -> markdown              rows: { name, contract, src, act, forecast, varWd, tf, status }
//   chronology(x) -> [{ iso, what, source, ev? }] date order; evidenceIndex(events, x) -> [{ ref, item, of, source }]
//   chronologyText(rows, index, f) -> markdown
//   overlaps(events, critical, cal) -> { parties, pairs: [{ a, b, from, to, wd, bothCritical }] }   employer x contractor events whose
//     ranges (event date + the fragnet working days) overlap; concurrencyText(...) -> markdown (a reading for review, never a finding)
//   rateIn(text, kind) -> { amount, cur, per: 'day' | 'week', basis: 'calendar' | 'working' | null, quote } | null   kind 'ld' | 'prolong' | 'crash'
//   capIn(text) -> { amount, cur, quote } | null
//   prolongText(rows, rate, f) / accelText(x, f) / reviewText(points, f) -> markdown
//   reviewPoints(diff, health, theirs?) -> [{ kind, text, ids }]   the questionable changes of a claim schedule against the accepted one (a link
//     the fragnet replaces through added activities of `theirs` is the fragnet's tie-in, not a deletion to question)
import { dateOf } from './contextRead.js';
import { noticeRows } from '../analysis/contract/notices.ts';
import { addWd, wdBetweenIso } from '../analysis/forensics/eot.ts';
import { dmy, daysBetweenIso } from '../analysis/forensics/rev.ts';
import { requireAgentWasm, requireAgentWasmNullable, wasmAgentClaims, wasmClaimRoute } from '../engine/agentWasmBridge.ts';

export interface ClaimRoute {
  key: string;
  tool: string;
  test: (m: string) => boolean;
}

export interface PeriodsFromDocResult {
  delayDays: number;
  claimDays: number | null;
  unit: 'calendar' | 'working' | 'week';
  timeBar: boolean;
  cites: Array<{ what: string; text: string; quote: string; page: number | null; clause: string | null }>;
  file: string;
}

export interface KeyDateHit {
  name: string;
  iso: string;
  text: string;
  quote: string;
  page: number | null;
  clause: string | null;
}

export interface RateHit {
  amount: number;
  cur: string;
  per: string;
  basis: 'calendar' | 'working' | null;
  quote: string;
  page: number | null;
}

// ------------------------------------------------------------------ routes
const ASK_FOR = /^\s*(?:where|how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu)|open)\b/i;
const T: Record<string, RegExp> = {
  claimdays: /\bhow many days can we claim\b|\bby when do we have to notify\b|\bnotice deadline for that one\b/i,
  weekevents: /\bnew events are in this week'?s letters\b|\badd the first one to the log\b/i,
  critthen: /\bwhich activities become critical then\b/i,
  rights: /\breservation of rights\b/i,
  claimreview: /\b(?:their|other\s+side'?s?|contractor'?s|subcontractor'?s|submitted|received)\b[^?.!]{0,40}\b(?:eot|claim|tia)\b[^?.!]{0,30}\b(?:schedule|programme|program|xer|submission)\b|\breview\b[^?.!]{0,30}\b(?:eot\s+)?claim\s+(?:schedule|programme|xer)\b/i,
  notices: /\btime[- ]?bar\w*|\bnotices?\b[^?.!]{0,50}\b(?:due|overdue|deadlines?|late|expir\w*|outstanding|barred|serve[d]?)\b|\b(?:due|overdue|deadlines?)\b[^?.!]{0,40}\bnotices?\b|\bnotice\s+(?:periods?|watch)\b|\bdeadline for the first one\b/i,
  keydates: /\bkey\s+dates?\b|\bcontract(?:ual)?\s+(?:milestones?|dates?|completion(?:\s+dates?)?)\b|\bsectional\s+completion\b/i,
  chronology: /\bchronolog\w*|\b(?:evidence|claim)\s+(?:pack|bundle|index)\b/i,
  concurrency: /\bconcurren\w*|\bnet time entitlement\b/i,
  accelld: /\b(?:accelerat\w*|crash\w*)\b[^?.!]{0,80}\b(?:lds?|liquidated|delay\s+damages|penalt\w*)\b|\b(?:lds?|liquidated\s+damages|delay\s+damages)\b[^?.!]{0,80}\b(?:accelerat\w*|crash\w*)\b|\bpay\s+(?:the\s+)?(?:lds?|liquidated\s+damages)\b|\bwhat is the break-?even\b/i,
  prolong: /\bprolongation\b|\btime[- ]related\s+(?:costs?|overheads?)\b|\b(?:site\s+)?overheads?\b[^?.!]{0,40}\b(?:eot|extension|delay)\b|\bcost\s+of\s+the\s+(?:eot|extension)\b/i,
};
export const CLAIM_ROUTES: ClaimRoute[] = Object.keys(T).map(key => ({ key, tool: key === 'claimreview' || key === 'concurrency' ? 'analysis' : 'q', test: (m) => T[key].test(m) && !ASK_FOR.test(m) }));
export const CLAIM_KEYS: string[] = CLAIM_ROUTES.map(r => r.key);
export const claimRoute = (msg: any): string | null =>
  requireAgentWasm('claimRoute', wasmClaimRoute(String(msg || '')), () => '') || null;
export const CLAIM_MODULE: Record<string, string> = { claimdays: 'Forensics · TIA', weekevents: 'Forensics · TIA', critthen: 'Forensics · TIA', rights: 'Drafts · EoT notice', claimreview: 'Forensics · Compare + Validation', notices: 'Contract · Notices', keydates: 'Contract · Milestones', chronology: 'Forensics · TIA · chronology',
  concurrency: 'Forensics · Windows', accelld: 'Contract · LD + Time–Cost', prolong: 'Forensics · TIA + Data · time-related cost' };

// ------------------------------------------------------------------ small helpers
const pg = (p: any): string => (p ? ` (p. ${p})` : '');
const plural = (n: number, one: string, many: string = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const clauseOf = (s: any): string | null =>
  requireAgentWasmNullable('clauseOf', wasmAgentClaims<string | null>({ fn: 'clause_of', s: String(s || '') }), () => null);
function sentences(text: any): Array<{ text: string; page: number | null }> {
  return requireAgentWasm('sentences', wasmAgentClaims<Array<{ text: string; page: number | null }>>({ fn: 'sentences', text: String(text || '') }), () => []);
}
const money = (cur: string) => (v: any): string => (v == null || !Number.isFinite(+v) ? '—' : (cur ? cur + ' ' : '') + (+v).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 }));

// ------------------------------------------------------------------ CLAIMS-04 notice periods read from the contract
const CLAIM_WORDS = /\b(?:fully\s+detailed|detailed\s+claim|full\s+particulars|particulars)\b/i, NOTICE_WORDS = /\bnotic\w*|\bnotif\w*/i;
const BAR_WORDS = /\btime[- ]?barred\b|\bshall\s+not\s+be\s+entitled\b|\blose\s+(?:any\s+|all\s+)?(?:right|entitlement)|\bdeemed\s+to\s+have\s+(?:waived|been\s+waived)|\bforfeit\w*|\bbarred\b/i;
const NOTICE_PERIOD = /\bnotice\s+period\s+(?:is\s+|of\s+)?(\d{1,3})\s+(calendar\s+|working\s+|business\s+)?(days?|weeks?)\b/i;
const UNIT: Record<string, 'calendar' | 'working' | 'week'> = { 'calendar days': 'calendar', 'working days': 'working', weeks: 'week' };
export function periodsFromDoc(ref: any): PeriodsFromDocResult | null {
  const f = (ref && ref.facts) || {}, ps: any[] = f.periods || [];
  let notice = ps.find(p => NOTICE_WORDS.test(p.quote) && !CLAIM_WORDS.test(p.quote));
  const claim = ps.find(p => CLAIM_WORDS.test(p.quote));
  if (!notice) { // "the notice period is 28 days": a period stated without "within"
    const s = sentences(ref && ref.text).find(x => NOTICE_PERIOD.test(x.text)), m = s && NOTICE_PERIOD.exec(s.text);
    if (m && s) notice = { n: +m[1], unit: /^week/i.test(m[3]) ? 'weeks' : /working|business/i.test(m[2] || '') ? 'working days' : 'calendar days', text: m[0], quote: s.text, page: s.page };
  }
  if (!notice) return null;
  const unit = UNIT[notice.unit] || 'calendar', cites = [{ what: 'notice', text: notice.text, quote: notice.quote, page: notice.page, clause: clauseOf(notice.quote) }];
  let claimDays: number | null = null;
  if (claim) { claimDays = UNIT[claim.unit] === unit ? claim.n : unit === 'calendar' && claim.unit === 'weeks' ? claim.n * 7 : null; if (claimDays != null) cites.push({ what: 'detailed claim', text: claim.text, quote: claim.quote, page: claim.page, clause: clauseOf(claim.quote) }); }
  const bar = sentences(ref.text).find(s => BAR_WORDS.test(s.text));
  if (bar) cites.push({ what: 'time bar', text: '', quote: bar.text.length > 300 ? bar.text.slice(0, 299) + '…' : bar.text, page: bar.page, clause: clauseOf(bar.text) });
  return { delayDays: notice.n, claimDays, unit, timeBar: !!bar, cites, file: ref.name };
}

export function horizonOf(msg: any): number {
  return requireAgentWasm('horizonOf', wasmAgentClaims<number>({ fn: 'horizon_of', msg: String(msg || '') }), () => 7);
}

/** events: [{ id, label, date, source }]; served: { id: iso }; periods: notices.js periodsFor shape; today: iso (passed in) */
export function noticeWatch({ events = [], served = {}, periods = null, calendar, today, horizon = 7 }: { events?: any[]; served?: Record<string, string>; periods?: any; calendar: any; today: string; horizon?: number }) {
  const rows = noticeRows(events.map(e => ({ ...e, noticed: served[e.id] || '' })), periods, calendar, today, horizon);
  return rows.map((r: any, i: number) => {
    const e = events[i], left = r.noticeDue ? daysBetweenIso(today, r.noticeDue) : null, s = served[e.id] || null;
    const bucket = r.status === 'unknown' ? 'unknown' : s ? (r.status === 'barred' ? 'barred' : 'served') : r.status === 'barred' ? 'barred' : left! < 0 ? 'overdue' : left! <= horizon ? 'due' : 'later';
    return { ...r, date: e.date || null, source: e.source || '', left, served: s, bucket };
  });
}
const U: Record<string, string> = { calendar: 'calendar days', working: 'working days', week: 'weeks' };
/** f: { rows, periods, periodsSrc (text), today, horizon, srcLine, proposalText } */
export function noticeText(f: any): string {
  const { rows, periods: p } = f, by = (b: string) => rows.filter((r: any) => r.bucket === b);
  const line = (r: any) => `- **${r.event}**: event ${dmy(r.date)} → notice due **${dmy(r.noticeDue)}**${r.claimDue ? `, detailed claim due ${dmy(r.claimDue)}` : ''}${r.served ? `; served ${dmy(r.served)}` : r.left != null ? ` (${r.left < 0 ? Math.abs(r.left) + ' calendar days ago' : r.left === 0 ? 'today' : 'in ' + r.left + ' calendar days'})` : ''}. Event source: ${r.source || 'the event log'}.`;
  const out = [`**Contract notices as of ${dmy(f.today)}** (looking ${f.horizon} calendar days ahead)`];
  if (!p) out.push('', 'No notice period is known for this contract, so no deadline can be counted.', f.ask || 'Attach the contract conditions (PDF, Word or text) and ask again, or set the form and its periods in Contract · Agreement.');
  else {
    out.push(`- Basis: notice within **${p.delayDays} ${U[p.unit]}** of the event${p.claimDays != null ? `, detailed claim within ${p.claimDays} ${U[p.unit]}` : ''}${p.timeBar ? ', **time-barred** if late' : ', no time bar stated'}. Source: ${f.periodsSrc}.`);
    if (!rows.length) out.push('', 'No delay event is logged yet, so nothing is due. Log events in Forensics · TIA (or attach the letter that states them), then ask again.');
    for (const [b, head] of [['barred', 'Time-barred'], ['overdue', 'Overdue (no time bar stated)'], ['due', `Due within ${f.horizon} days`], ['later', 'Later'], ['served', 'Served in time'], ['unknown', 'No event date']]) {
      const xs = by(b); if (!xs.length) continue;
      out.push('', `**${head}** (${xs.length})`, ...xs.map((r: any) => (b === 'unknown' ? `- **${r.event}**: no event date, so no deadline. Event source: ${r.source || 'the event log'}.` : line(r))));
    }
    out.push('', `Rule: due date = event date + the period (${p.unit === 'working' ? 'contract working days of the EoT register calendar' : p.unit === 'week' ? 'weeks of 7 calendar days' : 'calendar days'}); the days left count calendar days from ${dmy(f.today)}. A deadline is not legal advice: check the clause.`);
  }
  if (f.proposalText) out.push('', f.proposalText);
  if (f.srcLine) out.push('', f.srcLine);
  return out.join('\n');
}

// ------------------------------------------------------------------ PLAN-17 key dates
export function keyDatesFromDoc(ref: any): KeyDateHit[] {
  return requireAgentWasm('keyDatesFromDoc', wasmAgentClaims<KeyDateHit[]>({ fn: 'key_dates_from_doc', refDoc: ref ?? null }), () => []);
}
export function matchKey(name: string, project: any): any {
  const hit = requireAgentWasmNullable('matchKey', wasmAgentClaims<any>({
    fn: 'match_key',
    name: String(name || ''),
    project: project ? { activities: (project.activities || []).map((a: any) => ({ id: a.id, name: a.name || '', kind: a.kind, dur: a.dur })) } : null,
  }), () => null);
  if (!hit) return null;
  return ((project && project.activities) || []).find((a: any) => a.id === hit.id) || hit;
}
const sgn = (n: number | null | undefined): string => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
/** rows: [{ name, contract (iso), src, act: { id, name } | null, forecast (iso) | null, varWd, tf, status: 'late' | 'on time' | 'not in schedule' }] */
export function keyDateText(rows: any[], f: any): string {
  const late = rows.filter(r => r.status === 'late'), miss = rows.filter(r => r.status === 'not in schedule');
  const out = [`**Contract key dates against the forecast** (${f.rev}, data date ${f.dataDate}): ${plural(rows.length, 'key date')}, ${late.length} late, ${miss.length} not matched to the schedule.`];
  if (!rows.length) return [...out, '', f.ask || 'No key date is known: attach the contract (its key dates / milestones table) or record them in Contract · Milestones, then ask again.', '', f.srcLine].join('\n');
  out.push('', '| Key date | Contract date | Activity | Forecast | Variance (wd) | Total float (wd) | Status | Source |', '|---|---|---|---|---|---|---|---|',
    ...rows.map(r => `| ${r.name} | ${dmy(r.contract)} | ${r.act ? r.act.id + ' ' + r.act.name : '—'} | ${r.forecast ? dmy(r.forecast) : '—'} | ${sgn(r.varWd)} | ${r.tf == null ? '—' : r.tf} | ${r.status} | ${r.src} |`));
  out.push('', 'Variance = working days from the contract date to the forecast finish on the project calendar (positive = late). Forecast and float: engine CPM of the open schedule.');
  if (miss.length) out.push(`Not matched: ${miss.map(r => r.name).join('; ')}: no activity id or name of the open schedule matches; add the milestone or name its id in the contract table.`);
  if (f.proposalText) out.push('', f.proposalText);
  out.push('', f.srcLine);
  return out.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-20 chronology and evidence index
/** x: { events, notices (noticeWatch rows), revisions: [{ label, dd }], claims: [{ ev, ms, claimed, awarded, notice }], only: ev id | null } */
export function chronology(x: any): Array<{ iso: string | null; what: string; source: string; ev?: string }> {
  return requireAgentWasm('chronology', wasmAgentClaims<Array<{ iso: string | null; what: string; source: string; ev?: string }>>({ fn: 'chronology', x: x || {} }), () => []);
}
/** events with their records, attachments and TIA results (x.tia: { evId: { days, into } }) -> numbered index rows */
export function evidenceIndex(events: any[], x: any = {}): Array<{ ref: string; item: string; of: string; source: string }> {
  const out: Array<{ ref: string; item: string; of: string; source: string }> = [], add = (item: string, of: string, source: string) => out.push({ ref: 'E' + (out.length + 1), item, of, source });
  add('Chronology of events, notices and schedule updates', '—', 'this pack');
  for (const e of events || []) {
    if (x.only && e.id !== x.only) continue;
    if (e.from && e.from.file) add(`${e.from.file}${pg(e.from.page)} (event record)`, e.id, 'read in chat, quoted in the event log');
    for (const a of e.attachments || []) add(`${a.name}${a.data ? '' : ' (name only: the file is not stored)'}`, e.id, 'attached in Forensics · TIA');
    const t = (x.tia || {})[e.id];
    if (t) add(`Time impact analysis of ${e.id}: completion ${sgn(t.days)} wd into ${t.into}`, e.id, 'Forensics · TIA (analysis/forensics/tia.js tiaRun, ' + t.mip + ')');
  }
  for (const r of x.revisions || []) add(`Schedule ${r.label} (data date ${dmy(r.dd)})`, '—', 'Projects · saved version');
  if ((x.notices || []).length) add('Contract notices register', '—', 'Contract · Notices');
  return out;
}
export function chronologyText(rows: any[], index: any[], f: any): string {
  return [`**Chronology${f.only ? ' for ' + f.only : ''}** (${plural(rows.length, 'entry', 'entries')}, date order; every row names its source)`, '',
    '| Date | What | Source |', '|---|---|---|', ...rows.map(r => `| ${r.iso ? dmy(r.iso) : 'no date'} | ${r.what} | ${String(r.source).replace(/\|/g, '/')} |`),
    '', `**Evidence pack index** (${index.length} items)`, ...index.map(i => `- ${i.ref} ${i.item}${i.of !== '—' ? ' · ' + i.of : ''} · ${i.source}`),
    ...(f.missing && f.missing.length ? ['', 'Not in the app: ' + f.missing.join('; ') + '.'] : []),
    '', 'Open the draft in Drafts (Claim chronology and evidence pack) to edit and export it to Word or PDF. Nothing is sent.', '', f.srcLine].join('\n');
}

// ------------------------------------------------------------------ CLAIMS-09 concurrency (a reading for the analyst, never a finding)
const evWd = (e: any): number => ((e.fragnet && e.fragnet.acts) || []).reduce((s: number, a: any) => s + (a.dur | 0), 0);
/** the activity an event holds up: its via, else the schedule activity its fragnet ties into */
export const heldUp = (e: any, ids: Set<string>): string | null =>
  requireAgentWasmNullable('heldUp', wasmAgentClaims<string | null>({ fn: 'held_up', e: e || {}, ids: [...(ids || [])] }), () => null);
export function overlaps(events: any[], critical: Set<string>, cal: any, ids: Set<string>) {
  const tagged = (events || []).filter(e => (e.tag === 'employer' || e.tag === 'contractor') && e.date).map(e => {
    const wd = evWd(e), to = wd > 0 ? addWd(e.date, wd - 1, cal) : e.date, act = heldUp(e, ids);
    return { e, from: e.date, to, wd, act, crit: !!(act && critical.has(act)) };
  });
  const pairs: any[] = [];
  for (const a of tagged.filter(x => x.e.tag === 'employer')) for (const b of tagged.filter(x => x.e.tag === 'contractor')) {
    const from = a.from > b.from ? a.from : b.from, to = a.to < b.to ? a.to : b.to;
    if (from <= to) pairs.push({ a, b, from, to, wd: wdBetweenIso(from, to, cal) + 1, bothCritical: a.crit && b.crit });
  }
  return { tagged, pairs, neutral: (events || []).filter(e => !(e.tag === 'employer' || e.tag === 'contractor')).length };
}
export function netTime(o: any): { employerWd: number; overlapWd: number; netWd: number } {
  return requireAgentWasm('netTime', wasmAgentClaims<{ employerWd: number; overlapWd: number; netWd: number }>({ fn: 'net_time', o: o || {} }), () => ({ employerWd: 0, overlapWd: 0, netWd: 0 }));
}
const evLine = (x: any): string => `${x.e.id} ${x.e.title || ''} (${x.e.tag}, ${dmy(x.from)} to ${dmy(x.to)}, ${x.wd || 'no'} wd${x.act ? ', holds up ' + x.act + (x.crit ? ' (critical)' : ' (not critical)') : ', activity not known'})`;
/** o: overlaps(); win: [{ label, flag, events, overlap }] from forensics/windows.ts concurrency per window (may be empty) */
export function concurrencyText(o: any, win: any[], f: any): string {
  const out = [`**Concurrency reading** (${f.rev}): for the analyst's review, not a finding. Nothing is apportioned.`];
  out.push(`- Events tagged employer or contractor: ${o.tagged.length}; untagged (neutral): ${o.neutral}.${o.tagged.length ? '' : ' Tag each event\'s party in Forensics · TIA, then ask again.'}`);
  if (o.pairs.length) out.push('', '**Overlapping employer and contractor delays**', ...o.pairs.map((p: any) => `- ${evLine(p.a)} overlaps ${evLine(p.b)}: **${dmy(p.from)} to ${dmy(p.to)}, ${p.wd} wd**${p.bothCritical ? '; both hold up critical activities: possible concurrent delay' : '; not both on the critical path: not concurrent on this reading'}.`));
  else if (o.tagged.length) out.push('- No employer delay overlaps a contractor delay in time.');
  for (const w of win || []) out.push(`- Window ${w.label}: ${w.flag ? `concurrency flag (${w.events.map((e: any) => e.id).join(', ')}${w.overlap ? ', overlap ' + dmy(w.overlap[0]) + ' to ' + dmy(w.overlap[1]) : ''})` : 'no concurrency flag'} (Forensics · Windows, MIP 3.3).`);
  out.push('', 'Assumptions: an event runs from its date for its fragnet working days (contract calendar of the EoT register); "critical" is total float 0 in the open schedule' + (win && win.length ? '; the windows read the longest path of each pair of saved versions' : '; with two or more saved versions the window flags are read too') + '. Whether the overlap is true concurrency (both independently delaying completion) is the analyst\'s call.', '', f.srcLine);
  return out.join('\n');
}

// ------------------------------------------------------------------ rates (LD, time-related cost, crash) read from text
export function rateIn(text: any, kind: 'ld' | 'prolong' | 'crash'): RateHit | null {
  return requireAgentWasmNullable('rateIn', wasmAgentClaims<RateHit | null>({ fn: 'rate_in', text: String(text || ''), kind }), () => null);
}
export function capIn(text: any): { amount: number; cur: string; quote: string; page: number | null } | null {
  return requireAgentWasmNullable('capIn', wasmAgentClaims<{ amount: number; cur: string; quote: string; page: number | null } | null>({ fn: 'cap_in', text: String(text || '') }), () => null);
}

// ------------------------------------------------------------------ CLAIMS-08 prolongation
/** rows: [{ id, title, wd, basis, cd? }]; rate: { perWd, cur, src, unit: 'working' | 'calendar', note } */
export function prolongText(rows: any[], rate: any, f: any): string {
  const m = money(rate.cur), unitDays = (r: any) => (rate.unit === 'calendar' ? r.cd : r.wd), total = rows.reduce((s, r) => s + (unitDays(r) || 0) * rate.perWd, 0);
  return [`**Prolongation (time-related) cost of the EoT days** (${f.rev})`, '',
    `| Event | EoT (wd) | Basis of the days | ${rate.unit === 'calendar' ? 'Calendar days | ' : ''}Rate | Cost |`, `|---|---|---|${rate.unit === 'calendar' ? '---|' : ''}---|---|`,
    ...rows.map(r => `| ${r.id} ${r.title || ''} | ${r.wd} | ${r.basis} | ${rate.unit === 'calendar' ? r.cd + ' | ' : ''}${m(rate.perWd)} per ${rate.unit === 'calendar' ? 'calendar' : 'working'} day | **${m(unitDays(r) * rate.perWd)}** |`),
    `| **Total** | ${rows.reduce((s, r) => s + r.wd, 0)} | | ${rate.unit === 'calendar' ? rows.reduce((s, r) => s + r.cd, 0) + ' | ' : ''} | **${m(total)}** |`,
    '', `- Rate: ${m(rate.perWd)} per ${rate.unit === 'calendar' ? 'calendar' : 'working'} day. Source: ${rate.src}.${rate.note ? ' ' + rate.note : ''}`,
    `- Days: per event, the awarded days of the EoT register when set, else the days claimed there, else the TIA (MIP 3.6) completion impact into ${f.rev}.`,
    '- Assumptions: one flat time-related rate for the whole delay period (no split by period or by the overhead lines of a preliminaries build-up); contractor-risk events carry no time-related cost and are left out; concurrency is not netted off ("is there concurrency" reads it).',
    ...(f.left && f.left.length ? ['- Left out: ' + f.left.join('; ') + '.'] : []), '', f.srcLine].join('\n');
}

// ------------------------------------------------------------------ CLAIMS-13 accelerate or pay LDs
/** x: { finish, deadline, deadlineSrc, lateWd, rate: { perWd, cur, src }, cap: { amount, src } | null, crash: { src, steps: [{ id, name, cost, late, ld, total }] } | null, need: [text] } */
export function accelText(x: any, f: any): string {
  const m = money(x.rate ? x.rate.cur : ''), ld = (late: number) => (x.rate ? Math.min(late * x.rate.perWd, x.cap ? x.cap.amount : Infinity) : null);
  const out = [`**Accelerate or pay LDs** (${f.rev}, data date ${f.dataDate})`,
    `- Forecast completion **${dmy(x.finish)}** (engine CPM) against the completion date **${dmy(x.deadline)}** (${x.deadlineSrc}): **${x.lateWd} working days late**.`];
  if (x.rate) out.push(`- LD rate ${m(x.rate.perWd)} per working day (${x.rate.src})${x.cap ? `, capped at ${m(x.cap.amount)} (${x.cap.src})` : ', no cap known'}: LD exposure **${m(ld(x.lateWd))}** = ${x.lateWd} wd × ${m(x.rate.perWd)}${x.cap ? (x.lateWd * x.rate.perWd >= x.cap.amount ? ', held at the cap' : ', under the cap') : ''}.`);
  if (x.lateWd <= 0) { out.push('', 'The forecast is on or before the completion date: nothing to recover, no LDs.', '', f.srcLine); return out.join('\n'); }
  if (x.crash && x.crash.steps.length && x.rate) {
    const best = x.crash.steps.reduce((b: any, s: any) => (s.total < b.total ? s : b), { k: 0, total: ld(x.lateWd), cost: 0, late: x.lateWd });
    out.push('', `**Crash steps** (least cost first, each re-solved by the engine; slopes: ${x.crash.src})`, '| Step | Shorten | Finish late (wd) | Crash cost so far | LDs left | Crash + LDs |', '|---|---|---|---|---|---|',
      `| 0 | — | ${x.lateWd} | ${m(0)} | ${m(ld(x.lateWd))} | ${m(ld(x.lateWd))} |`,
      ...x.crash.steps.map((s: any) => `| ${s.k} | ${s.id} ${s.name} by 1 wd | ${s.late} | ${m(s.cost)} | ${m(s.ld)} | ${m(s.total)} |`));
    const last = x.crash.steps[x.crash.steps.length - 1];
    out.push('', best.k ? `**Cheaper path: accelerate to step ${best.k}** (${best.late} wd late): crash ${m(best.cost)} + LDs ${m(ld(best.late))} = **${m(best.total)}**, against **${m(ld(x.lateWd))}** in LDs with no acceleration. Break-even: a step pays while its crash cost per day is below the LD rate it saves.`
      : `**Cheaper path: pay the LDs** (${m(ld(x.lateWd))}): every crash step costs more than the LDs it saves.`);
    if (last.late > 0) out.push(`The crash limits recover ${x.lateWd - last.late} of the ${x.lateWd} wd; ${last.late} wd stay late after the last step.`);
  } else if (x.rate) out.push('', x.crash ? 'No crashable critical activity shortens the finish.' : 'No crash slopes are set (activity crash limits and cost per day in the Data tab, or Time–Cost crash options), so the acceleration side cannot be priced. Set them, or say the crash cost per day, and ask again.');
  if (x.need && x.need.length) out.push('', 'Missing: ' + x.need.join('; ') + '. Nothing is assumed: say it in one line (for example "LD rate 15,000 per day") or attach the contract, then ask again.');
  out.push('', 'Assumptions: LDs accrue per working day late on the project calendar; acceleration costs are the activity crash cost per day, one day at a time on the critical path; no bonus, no EoT pending is netted off.', '', f.srcLine);
  return out.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-11 their claim schedule against the accepted one
export function reviewPoints(diff: any, health: any = {}, theirs: any = null): Array<{ kind: string; text: string; ids: string[] }> {
  return requireAgentWasm('reviewPoints', wasmAgentClaims<Array<{ kind: string; text: string; ids: string[] }>>({
    fn: 'review_points',
    diff: diff || {},
    health: health || {},
    theirs: theirs ? { activities: (theirs.activities || []).map((a: any) => ({ id: a.id, preds: a.preds || [] })) } : null,
  }), () => []);
}
/** f: { ours, theirs, diff, fragnet: [ids added], points, rev, srcLine } */
export function claimReviewText(f: any): string {
  const groups = [...new Set<string>(f.points.map((p: any) => p.kind))];
  return [`**Review of the claim schedule ${f.theirs}** against the accepted ${f.ours}: ${f.diff.total} changes (${f.diff.redFlags} red flags), ${plural(f.points.length, 'questionable point')}.`,
    `- Added activities (the claimed fragnet, expected in a claim): ${f.fragnet.length ? f.fragnet.join(', ') : 'none'}.`,
    `- Completion: ${f.finish}.`,
    ...(f.points.length ? ['', '**Questionable points** (each cites the changed row of Forensics · Compare)', ...groups.flatMap(g => [`- **${g}**`, ...f.points.filter((p: any) => p.kind === g).slice(0, 8).map((p: any) => '  - ' + p.text + '.'), ...(f.points.filter((p: any) => p.kind === g).length > 8 ? [`  - … ${f.points.filter((p: any) => p.kind === g).length - 8} more in Forensics · Compare`] : [])])]
      : ['', 'No change beyond the added activities: the claim moves the dates through the fragnet alone.']),
    '', `Ask for each point to be justified, or excluded from the impacted schedule, in the response. Assumption: the older saved version ${f.ours} is the accepted update and the newer ${f.theirs} is the claim submission; open the other one and ask again to swap them.`,
    '', f.srcLine].join('\n');
}

export function claimDaysText(f: any): string {
  return [`**EoT claim from the open schedule** (${f.rev}, data date ${f.dataDate})`, '',
    'The site instruction letter is not attached: that is the one missing piece, so the days that letter states are not read.',
    `From the delay event log: ${f.events} events, so **${f.claimWd} working days** are claimable here (the sum of logged fragnet days).`,
    'Notice of the claim still needs the event date in that letter. No notice deadline is counted from a letter that is not here.',
    `The open schedule forecast completion is **${f.finish}** (${f.finishWd} working days, engine CPM).`, '', f.srcLine].join('\n');
}
export function noticeDeadlineText(f: any): string {
  return ['**Notice deadline for that letter**', '',
    'The site instruction letter is the one missing piece, so the notice deadline of that event is not dated from a letter.',
    `The open schedule gives forecast completion due by ${f.finish} (${f.finishWd} working days, engine CPM).`, '', f.srcLine].join('\n');
}
export function becameCriticalText(f: any): string {
  return ['**Activities that become critical**', '',
    `The delay is not tied to one activity of the open schedule: that is the one missing piece (name the activity it holds up, for example "8 working days before ${f.example}").`,
    `Before that tie-in, **${f.n} activities** are critical now (total float 0). Critical activities: ${f.ids.length ? f.ids.join(', ') : 'none'}.`, '', f.srcLine].join('\n');
}
export function weekEventsText(f: any): string {
  return ["**Delay events in this week's letters**", '',
    f.attached ? `${f.fresh} new events in the attached letters (${f.log} already in the delay event log).` : 'No letter, site instruction or minutes is attached: that is the one missing piece.',
    `The delay event log holds ${f.log} events, so **${f.fresh} new events** are waiting to be logged.`, '', f.srcLine].join('\n');
}
export function weekAddText(f: any): string {
  return ['**Add to the delay event log**', '',
    `There is no first event to add. The letters are the one missing piece, so Accept is not offered. The log holds ${f.log} events.`, '', f.srcLine].join('\n');
}
export function firstDeadlineText(f: any): string {
  if (f.first) return ['**Deadline for the first notice**', '', `**${f.first.event}**: deadline ${dmy(f.first.noticeDue)} (notice due ${dmy(f.first.noticeDue)}).`, '', f.srcLine].join('\n');
  return ['**Deadline for the first notice**', '',
    'No dated notice is in the log. The notice period is the one missing piece.',
    `The open schedule finish is due by ${f.finish} (${f.finishWd} working days, engine CPM).`, '', f.srcLine].join('\n');
}
export function rightsText(f: any): string {
  return ['**Draft: reservation of rights**', '',
    'We reserve our right to submit further particulars, to revise the extension requested as the effect of the event becomes known, and to claim the associated costs separately.',
    `Cited from the open schedule: forecast completion ${f.finish} (${f.finishWd} working days, engine CPM).${f.event ? ' Last logged event ' + f.event.id + ' (' + f.eventWd + ' wd fragnet).' : ' No delay event is logged: that is the one missing piece for the extension figure.'}`,
    'Nothing is sent.', '', f.srcLine].join('\n');
}
export function netText(n: { employerWd: number; overlapWd: number; netWd: number }, f: any): string {
  return [`**Net time entitlement** (${f.rev}): a reading for review, not a finding.`, '',
    `Employer-tagged fragnet days **${n.employerWd} wd**. Overlap with contractor-tagged events **${n.overlapWd} wd**. Net time entitlement **${n.netWd} working days** (employer days minus that overlap, each employer event capped at its own days).`,
    n.employerWd ? '' : 'The one missing piece is a tagged delay event (employer and contractor) in the log.',
    f.windows ? '' : 'Window flags need two saved versions; this turn has the open schedule only.', '', f.srcLine].filter(x => x !== '').join('\n');
}
export function breakEvenText(f: any): string {
  return [`**Break-even** (${f.rev}, data date ${f.dataDate})`, '',
    `The open schedule forecast completion is **${f.finish}** (${f.finishWd} working days, engine CPM).`,
    'No completion date is set, and the LD rate is not set: the LD rate is the one missing piece, so the break-even between crash cost and liquidated damages is not priced. No crash step is applied.',
    '', f.srcLine].join('\n');
}
