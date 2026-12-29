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
import { requireAgentWasm, requireAgentWasmNullable, wasmAgentDelayEvents } from '../engine/agentWasmBridge.ts';

import { namedActs } from './namedActs.ts';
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

export function delayCandidates(ref: Record<string, any> | null | undefined, project: Record<string, any>): DelayCandidate[] {
  return requireAgentWasm(
    'delayCandidates',
    wasmAgentDelayEvents<DelayCandidate[]>({
      fn: 'delay_candidates',
      docRef: ref ?? null,
      project: project ? { activities: (project.activities || []).map((a: any) => ({ id: a.id, name: a.name || '' })) } : null,
    }),
    () => [],
  );
}

export const isLogged = (c: DelayCandidate, events: ReadonlyArray<Record<string, any>> | null | undefined): Record<string, any> | null => {
  const res = requireAgentWasmNullable('isLogged', wasmAgentDelayEvents<Record<string, any> | null>({ fn: 'is_logged', cand: c, events: events || [] }), () => null);
  if (!res) return null;
  return (events || []).find((e) => (res.id && e.id === res.id) || (e.from && e.from.file === c.source && e.from.quote === c.quote)) || res;
};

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
  const res = requireAgentWasmNullable('eotPick', wasmAgentDelayEvents<DelayCandidate | null>({ fn: 'eot_pick', cands: cands || [], msg: String(msg || '') }), () => null);
  if (!res) return null;
  return (cands || []).find((c) => c.source === res.source && c.quote === res.quote) || res;
}
export const eotNeed = (c: DelayCandidate | null | undefined): string[] =>
  requireAgentWasm('eotNeed', wasmAgentDelayEvents<string[]>({ fn: 'eot_need', cand: c ?? null }), () => []);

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
