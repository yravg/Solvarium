// WF-T10 (CLAIMS-01, CLAIMS-03): delay events read from site paperwork attached to the chat (a letter, minutes, a daily report, an e-mail) become
// entries of the delay event log (the TIA event library, analysis/forensics/tia.js tiaStore) through one Accept, and "what EoT do we get?" runs
// the fragnet engine (agent/analysisLive.js fragnetAnswer, AACE MIP 3.6) on the event the paperwork states. Pure: no React, no storage; the
// glue (reading the log, the open App) is agent/contextAnswer.js contextChatTurn, the Accept is agent/answersApp.js actionDecide 'log_events'.
//
// Contract
//   namedActs(text, project) -> [activity]                 activities whose id (as a word) or full name (over 5 characters) the text names; at most 12
//   delayCandidates(ref, project) -> [cand]                 ref: a document chat reference (contextRead.js: { name, text, facts })
//     cand: { source, title, quote (the sentence that names the activity: the event's record), quotes: [{ quote, page }], page, date: { iso, text, from: 'text' | 'letter' } | null, acts: [{ id, name }],
//             dur: { n, unit: 'working days' | 'calendar days' | 'days' | 'weeks' | 'range', text } | null, wd: integer | null, uncertain: [text] }
//     The event sentences are docFacts.events (sentences with a delay word). A sentence that names activities of the open schedule anchors one
//     event; a sentence that names none joins the anchor before it (else the first); with no anchor the whole paperwork is one event.
//     wd: the working days the fragnet uses: as stated in working days; days with no unit, calendar days and weeks are kept as stated
//     (weeks x 5) and marked uncertain; a range "from 20/01/2025 to 31/01/2025" counts Monday to Friday after the first date up to the second.
//   isLogged(cand, events) -> event | null                  the log entry made from the same file and sentence
//   toEvent(cand, id, project, startDate) -> TIA event      fragnet by draftFragnet ("before <activity>": between it and its predecessors) when
//                                                            the activity and the duration are known, else no fragnet activities (finish it in TIA)
//   logProposal(cands, events, project, startDate, now) -> proposal | null   an action proposal ({ action: { kind: 'log_events', events } }),
//     one row per event not logged yet; null when every one is already in the log
//   eotPick(cands, msg) -> cand | null                      the event an activity id in the message names, else the first with activity and duration
//   eotNeed(cand) -> [what is missing]                      'the activity it holds up', 'the delay in working days'
//   eotAnswer(cands, { msg, events, env, facts, srcLine, now }) -> Promise<{ text, proposal, ids, visual }>   see below
// Every date and number comes from the text, or from two dates the text gives (the rule is said), or from the fragnet engine.
import { draftFragnet, fragnetAnswer } from './analysisLive.ts';
import { dmy } from '../analysis/forensics/rev.ts';
import { addDays, weekday } from '../analysis/xlg/fieldUtil.ts';

import { namedActs, esc } from './namedActs.ts';
export { namedActs };

export interface DelayCandidateDuration {
  n: number;
  unit: 'working days' | 'calendar days' | 'days' | 'weeks' | 'range';
  text: string;
}

export interface DelayCandidateDate {
  iso: string;
  text: string;
  from: 'text' | 'letter';
}

export interface DelayCandidate {
  source: string;
  title: string;
  quote: string;
  quotes: Array<{ quote: string; page: number | null }>;
  page: number | null;
  date: DelayCandidateDate | null;
  acts: Array<{ id: string; name: string }>;
  dur: DelayCandidateDuration | null;
  wd: number | null;
  uncertain: string[];
}

export interface DelayLogProposal {
  id: string;
  status: 'pending';
  summary: string;
  action: { kind: 'log_events'; events: Array<Record<string, any>> };
  editCount: number;
  matches: unknown[];
  chips: unknown[];
  edits: Array<Record<string, any>>;
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30 };
const DUR_RE = new RegExp('\\b(\\d{1,3}|' + Object.keys(WORDS).join('|') + ')(?:\\s*\\((\\d{1,3})\\))?\\s*(calendar\\s+|working\\s+|business\\s+)?(days?|weeks?|wd)\\b', 'gi');
const LIMIT_BEFORE = /(?:within|no later than|not later than|not more than|before the expiry of|in|every|per)\s*$/i; // a time limit, not a delay
const LIMIT_AFTER = /^\s*(?:of|from|after|following)\b/i;
const workingDaysBetween = (a: string, b: string): number => { let n = 0; for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) { const w = weekday(d); if (w !== 0 && w !== 6) n++; } return n; };

function durationIn(quote: string, dates: ReadonlyArray<{ text: string; iso: string }>): DelayCandidateDuration | null {
  let s = String(quote);
  for (const d of dates) s = s.split(d.text).join(' '.repeat(d.text.length)); // a date's digits are never a duration
  for (const m of s.matchAll(DUR_RE)) {
    const idx = m.index ?? 0;
    if (LIMIT_BEFORE.test(s.slice(0, idx)) || LIMIT_AFTER.test(s.slice(idx + m[0].length))) continue;
    const n = m[2] ? +m[2] : /^\d+$/.test(m[1]) ? +m[1] : WORDS[m[1].toLowerCase()];
    if (!n) continue;
    const unit: DelayCandidateDuration['unit'] = /^week/i.test(m[4]) ? 'weeks' : /working|business/i.test(m[3] || '') || /^wd$/i.test(m[4]) ? 'working days' : /calendar/i.test(m[3] || '') ? 'calendar days' : 'days';
    return { n, unit, text: m[0].trim() };
  }
  return null;
}
// "from 20/01/2025 to 31/01/2025": two dates of the sentence with "from / between" before the first and "to / until / and" between them
function rangeIn(quote: string, dates: ReadonlyArray<{ text: string; iso: string }>): { a: { text: string; iso: string }; b: { text: string; iso: string } } | null {
  for (let i = 0; i + 1 < dates.length; i++) {
    const a = dates[i], b = dates[i + 1], at = quote.indexOf(a.text), bt = quote.indexOf(b.text, at + a.text.length);
    if (at < 0 || bt < 0 || b.iso <= a.iso) continue;
    if (/(?:from|between)\s*$/i.test(quote.slice(0, at)) && /^\s*(?:to|until|till|and)\s*$/i.test(quote.slice(at + a.text.length, bt))) return { a, b };
  }
  return null;
}

// a PDF text layer runs the subject line into the body ("Late delivery of structural steel The structural steel delivery ..."): the title stops
// where a sentence starter follows a lower-case word, and at 60 characters on a word boundary
const shortTitle = (t: string): string => {
  const s = String(t).split(/(?<=[a-z0-9)])\s+(?=(?:The|This|These|We|Our|Please|Further|Following|Due|Dear|Under|Pursuant|With)\b)/)[0].replace(/[.;:,]+$/, '').trim();
  return s.length > 60 ? s.slice(0, 60).replace(/\s+\S*$/, '') + '…' : s;
};
export function delayCandidates(ref: Record<string, any> | null | undefined, project: Record<string, any>): DelayCandidate[] {
  const f = (ref && ref.facts) || {}, evs: Array<Record<string, any>> = f.events || [];
  if (!evs.length) return [];
  const rows = evs.map((e) => ({ ...e, quote: String(e.quote || ''), page: (e.page ?? null) as number | null, acts: namedActs(e.quote, project as any), dates: ((f.dates || []) as Array<{ text: string; iso: string }>).filter((d) => String(e.quote || '').includes(d.text)) }));
  const anchors = rows.filter((r) => r.acts.length);
  const groups = anchors.length ? anchors.map((a) => ({ anchor: a, rows: [] as typeof rows })) : [{ anchor: rows[0], rows: [] as typeof rows }];
  for (const r of rows) {
    let g = groups.find((x) => x.anchor === r);
    if (!g) { const before = anchors.filter((a) => rows.indexOf(a) < rows.indexOf(r)).pop(); g = groups.find((x) => x.anchor === before) || groups[0]; }
    g.rows.push(r);
  }
  // anchors naming the same activities are one event
  const merged: Array<{ anchor: (typeof rows)[number]; rows: typeof rows; k: string }> = [];
  for (const g of groups) { const k = g.anchor.acts.map((a) => a.id).join('|'), m = k && merged.find((x) => x.k === k); if (m) m.rows.push(...g.rows); else merged.push({ ...g, k }); }
  return merged.map((g) => {
    const rs = g.rows.slice().sort((x, y) => rows.indexOf(x) - rows.indexOf(y)), uncertain: string[] = [];
    const acts = g.anchor.acts.map((a) => ({ id: String(a.id ?? ''), name: a.name || '' }));
    if (!acts.length) uncertain.push('activity: the paperwork names no activity of the open schedule');
    else if (acts.length > 1) uncertain.push(`activity: it names ${acts.map((a) => a.id).join(', ')}; the fragnet holds up ${acts[0].id}`);
    let dur: DelayCandidateDuration | null = null, range: { a: { text: string; iso: string }; b: { text: string; iso: string } } | null = null;
    for (const r of rs) { dur = dur || durationIn(r.quote, r.dates); range = range || rangeIn(r.quote, r.dates); }
    let wd: number | null = null;
    if (dur) {
      wd = dur.unit === 'weeks' ? dur.n * 5 : dur.n;
      if (dur.unit === 'weeks') uncertain.push(`duration: stated as "${dur.text}", logged as ${wd} working days (5 a week)`);
      else if (dur.unit === 'calendar days') uncertain.push(`duration: stated as "${dur.text}", logged as ${wd} working days: check the calendar`);
      else if (dur.unit === 'days') uncertain.push(`duration: "${dur.text}" has no unit, read as working days`);
    } else if (range) {
      wd = workingDaysBetween(range.a.iso, range.b.iso);
      dur = { n: wd, unit: 'range', text: `${range.a.text} to ${range.b.text}` };
      uncertain.push(`duration: counted from ${dmy(range.a.iso)} to ${dmy(range.b.iso)}, ${wd} working days Monday to Friday, holidays not counted`);
    } else uncertain.push('duration: not stated');
    const d0 = range ? range.a : rs.flatMap((r) => r.dates)[0];
    const date: DelayCandidateDate | null = d0 ? { iso: d0.iso, text: d0.text, from: 'text' } : f.dated ? { iso: f.dated.iso, text: f.dated.text, from: 'letter' } : null;
    if (!date) uncertain.push('date: not stated');
    else if (date.from === 'letter') uncertain.push(`date: the text gives no event date; the letter date ${dmy(date.iso)} is used`);
    const title = shortTitle(merged.length === 1 && f.subject ? f.subject : g.anchor.quote.replace(/^(?:subject|re)\s*:\s*/i, ''));
    return { source: ref!.name, title, quote: g.anchor.quote, quotes: rs.map((r) => ({ quote: r.quote, page: r.page })), page: g.anchor.page, date, acts, dur, wd, uncertain };
  });
}

export const isLogged = (c: DelayCandidate, events: ReadonlyArray<Record<string, any>> | null | undefined): Record<string, any> | null => (events || []).find((e) => e.from && e.from.file === c.source && e.from.quote === c.quote) || null;

const cleanTitle = (t: string): string => String(t).replace(/\b\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ').replace(/\b\d+\s*(?:wd|working|days?|d)\b/gi, ' ').replace(/\b(?:before|after)\b/gi, ' ').replace(/[,;:]/g, ' ').replace(/\s+/g, ' ').trim() || 'Delay event';
export function toEvent(c: DelayCandidate, id: string, project: Record<string, any>, startDate: string): Record<string, any> {
  const page = c.page ? ` · p. ${c.page}` : '', from = { file: c.source, page: c.page || null, quote: c.quote };
  const base = { id, title: c.title, tag: 'neutral', via: '', source: `${c.source}${page} · "${c.quote}"`, from, uncertain: c.uncertain.slice() };
  if (c.acts.length && c.wd && c.wd > 0) {
    const dr = draftFragnet(`fragnet: ${cleanTitle(c.title)}, ${c.wd} days before ${c.acts[0].id}${c.date ? ' on ' + dmy(c.date.iso) : ''}`, project, startDate);
    if (dr.ev) return { ...dr.ev, ...base, date: dr.ev.date };
  }
  return { ...base, date: c.date ? c.date.iso : null, fragnet: { acts: [], links: [], ties: [] } };
}

const mark = (c: DelayCandidate, k: string): string => (c.uncertain.some((u) => u.startsWith(k + ':')) ? ' (?)' : '');
export function logProposal(cands: ReadonlyArray<DelayCandidate> | null | undefined, events: ReadonlyArray<Record<string, any>> | null | undefined, project: Record<string, any>, startDate: string, now = 0): DelayLogProposal | null {
  const have = (events || []).slice(), add: Array<Record<string, any>> = [];
  const nextId = (): string => { const used = new Set([...have, ...add].map((e) => e.id)); let n = 1; while (used.has('EV-' + String(n).padStart(2, '0'))) n++; return 'EV-' + String(n).padStart(2, '0'); };
  const fresh = (cands || []).filter((c) => !isLogged(c, have));
  for (const c of fresh) add.push(toEvent(c, nextId(), project, startDate));
  if (!add.length) return null;
  const summary = `Add ${add.length} delay event${add.length === 1 ? '' : 's'} to the log`;
  const edits = fresh.map((c, i) => ({ raw: true, activityId: c.acts.length ? c.acts.map((a) => a.id).join(', ') : '—', activityName: add[i].id + ' ' + c.title, field: 'delay event', before: '—',
    after: `${c.date ? dmy(c.date.iso) : 'no date'}${mark(c, 'date')} · ${c.wd != null ? c.wd + ' wd' : 'no duration'}${mark(c, 'duration')} · ${c.acts.length ? 'holds up ' + c.acts[0].id : 'no activity'}${mark(c, 'activity')} · ${c.source}${c.page ? ' p. ' + c.page : ''}` }));
  return { id: 'dl' + now, status: 'pending', summary, action: { kind: 'log_events', events: add }, editCount: add.length, matches: [], chips: [], edits };
}

export function eotPick(cands: ReadonlyArray<DelayCandidate> | null | undefined, msg = ''): DelayCandidate | null {
  const lo = String(msg).toLowerCase(), list = cands || [];
  return list.find((c) => c.acts.some((a) => new RegExp('(^|[^a-z0-9_-])' + esc(String(a.id).toLowerCase()) + '($|[^a-z0-9_-])').test(lo)))
    || list.find((c) => c.acts.length && c.wd && c.wd > 0) || list[0] || null;
}
export const eotNeed = (c: DelayCandidate | null | undefined): string[] => [...(c && c.acts.length ? [] : ['the activity it holds up']), ...(c && c.wd && c.wd > 0 ? [] : ['the delay in working days'])];

// ------------------------------------------------------------------ "what EoT do we get?" with the paperwork attached
const md = (parts: ReadonlyArray<string | { b: string }> | null | undefined): string => (parts || []).map((x) => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
const pg = (p: number | null | undefined): string => (p ? ` (p. ${p})` : '');
/** cands: delayCandidates of the attached documents; events: the log; env: { project, meta: { rev, startDate }, ... } as fragnetAnswer takes it;
 *  facts: { [file name]: docFacts } for the notice limits; srcLine: the "Source: ... · version · data date" line of the open schedule.
 *  -> Promise<{ text, proposal, ids, visual }>; asks for the missing piece (nothing assumed) when the paperwork lacks the activity or the duration */
export async function eotAnswer(
  cands: ReadonlyArray<DelayCandidate>,
  { msg = '', events = [], env, facts = {}, srcLine = '', now = 0 }: { msg?: string; events?: Array<Record<string, any>>; env: Record<string, any>; facts?: Record<string, any>; srcLine?: string; now?: number },
): Promise<{ text: string; proposal: DelayLogProposal | null; ids: string[]; visual: unknown }> {
  const c = eotPick(cands, msg)!, p = env.project, startDate = env.meta.startDate;
  const proposal = logProposal(cands, events, p, startDate, now), logged = isLogged(c, events);
  const head = [`**Read from ${c.source}**${pg(c.page)}:`, ...c.quotes.slice(0, 3).map((q) => `> ${q.quote}${pg(q.page)}`),
    `- Event: ${c.title}`, `- Date: ${c.date ? dmy(c.date.iso) + (c.date.from === 'letter' ? ' (the letter date)' : '') : 'not stated'}`,
    `- Activity held up: ${c.acts.length ? c.acts.map((a) => a.id + ' ' + a.name).join(', ') : 'not named'}`,
    `- Duration: ${c.wd != null ? c.wd + ' working days' + (c.dur ? ` ("${c.dur.text}")` : '') : 'not stated'}`,
    ...(c.uncertain.length ? ['- To check: ' + c.uncertain.join('; ') + '.'] : [])];
  const lim = ((facts[c.source] || {}).periods || []).filter((x: any) => x.due).map((x: any) => `- "${x.text}"${pg(x.page)} → due **${dmy(x.due.iso)}** (${x.due.rule.replace(/\d{4}-\d{2}-\d{2}/g, dmy)})`);
  if (lim.length) head.push('\n**Time limits in the paperwork**', ...lim);
  const need = eotNeed(c);
  if (need.length) {
    const eg = c.acts[0] ? c.acts[0].id : ((p.activities.find((a: any) => a.dur > 0) || {}).id || 'A1');
    return { proposal, ids: c.acts.map((a) => a.id), visual: null,
      text: head.join('\n') + `\n\nThe paperwork does not state **${need.join(' and ')}**, so the fragnet cannot run yet. Say it in one line, for example "fragnet: ${cleanTitle(c.title)}, ${c.wd || 5} days before ${eg}${c.date ? ' on ' + dmy(c.date.iso) : ''}" (with your own figures). Nothing is assumed.` };
  }
  const ev = (logged || (proposal && proposal.action.events.find((e) => e.from && e.from.quote === c.quote)))!;
  const a = await fragnetAnswer(ev.id, env, { events: [ev], offPage: true });
  const state = logged ? `This event is ${ev.id} of the delay event log (Forensics · TIA).` : `Not logged yet: Accept below adds it to the delay event log as ${ev.id}; "draft the EoT notice letter" then cites it.`;
  return { proposal, ids: a.ids || [], visual: a.visual || null,
    text: head.join('\n') + '\n\n' + md(a.text) + (a.meta ? '\n\n' + a.meta : '') + '\n\n' + state + `\n\nSource: ${c.source}${pg(c.page)} for the event, its date, the activity and the duration (quoted above).` + (srcLine ? '\n' + srcLine : '') };
}
