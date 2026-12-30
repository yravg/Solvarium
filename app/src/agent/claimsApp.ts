// WF-T11 app glue of the contract and claim answers (agent/claims.js holds the readers and the texts). Reads what the app already keeps:
// the delay event log (Forensics · TIA store), the contract record (project.ext.F189, Contract tab), the EoT register (F18), the saved
// versions (Projects), the Time–Cost setup (non-demo projects), the Data tab cost fields (dayCost, penaltyPerDay, deadlineWd, activity crash),
// and the files attached to the turn (agent/contextRead.js document references). Runs the app's own calculations: CPM (analysis/forensics/
// rev.js prep), TIA (tia.js tiaRun), Windows (windows.js), Compare (diff.js diffRevisions), DCMA (dcma.js runHealth), crash to least cost
// (analysis/reports/pack.js crashLeastCost through the typed schedule API). Nothing here edits the schedule: a contract record change is an
// action proposal ({ kind: 'ct_patch' }) applied only by the planner's Accept (ctPatch: one undoable write of project.ext.F189).
//
// Contract
//   claimsReply(app, key, msg, { refs = [], today, revs, f } = {}) -> Promise<agent reply | null>   key: agent/claims.js CLAIM_KEYS
//     refs: document chat references of the turn; today: 'YYYY-MM-DD' (default: the clock); revs: saved versions, oldest first (tests)
//   ctPatch(app, action, set, say) -> void   Accept of a { kind: 'ct_patch', patch } proposal (by the planner: answersApp.js actionDecide checks)
//   claimPackInputs(app, revisions) -> { events, notices, claims, tia, revisions } for the Drafts claim pack (draftChat.js draftInputs)
// Refusals: a missing input is said with the way to supply it; nothing is assumed. Every number names its source in the reply.
import * as C from './claims.ts';
import { factsOf } from './answersApp.ts';
import { sourceLine } from './answers.ts';
import { delayCandidates, isLogged, logProposal } from './delayEvents.ts';
import { docFacts, dateOf } from './contextRead.js';
import { periodsFor } from '../analysis/contract/notices.ts';
import { formFor } from '../analysis/contract/forms.ts';
import { blankCT01 } from '../analysis/contract/model.ts';
import { loadRegister, calOf, contractCalendar, withCalendar } from '../analysis/forensics/eot.ts';
import { tiaStoreFor, projectKey } from '../analysis/forensics/stores.ts';
import { prep, finishActivity, tfWd, wdDiff, dataDateIso, dayIso, dmy, daysBetweenIso, isDone } from '../analysis/forensics/rev.ts';
import { canEditNow, cannotEditReason } from '../workspace/logic/appOps.js';
import { bestEffort } from '../util/safe.ts';
import { finishDayOf } from '../util/finishDay.js';

export interface ClaimsReplyDeps {
  refs?: any[];
  today?: string;
  revs?: any[];
  f?: any;
}

interface ClaimsCtx {
  f: any;
  ctx: any;
  reg: any;
  cal: any;
  ct01: any;
  docs: any[];
  deps: ClaimsReplyDeps;
  today: string;
  open: () => any;
  timecost?: any;
}

const EXT = 'F189';
// the forecast finish date of an activity on the one convention every screen prints (util/finishDay.js): a closing milestone reads the day of
// the work before it, so the project finish here is the engine's own makespan (the day-grid LD count, makespanWd)
const fcIso = (r: any, id: string): string | null => (r.cpm.F[id] == null ? null : dayIso(r, finishDayOf(r.cpm.F[id])));
const WHOLE = /\b(?:taking[- ]over|completion)\b(?![^.]*\bsection)|\bhandover\s+of\s+the\s+works\b/i; // the whole works, not a section
const pg = (p: any): string => (p ? ` p. ${p}` : '');
const reply = (text: string, extra: Record<string, any> = {}): any => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const group = (label: string, ids: string[]) => (ids.length ? [{ label, count: ids.length, ids }] : []);
const screen = (label: string, to: string[]) => ({ kind: 'screen', label, to });
const srcRefs = (label: string, f: any, more: any[] = []) => [...more, { kind: 'source', label: `${label} · ${f.rev} · DD ${f.dataDate}` }];
const docsOf = (refs?: any[]): any[] => (refs || []).filter(r => r && r.kind === 'document' && r.text);
const quoteSrc = (file: string, page: any, quote: string, clause?: string | null): string => `${file}${pg(page)}${clause ? ', clause ' + clause : ''}: "${quote}"`;

function ctxOf(app: any): any { try { return app.analysisCtx(app.renderVals()); } catch (e) { bestEffort('chat claims: no analysis context')(e); return null; } }
function eventsOf(ctx: any): any[] { try { return ctx ? tiaStoreFor(ctx).events() || [] : []; } catch (e) { bestEffort('chat claims: the delay event log is not readable')(e); return []; } }
function registerOf(ctx: any, f: any): any { try { return ctx ? withCalendar(loadRegister(projectKey(ctx), f.p, f.startDate), f.p, f.startDate) : null; } catch (e) { bestEffort('chat claims: no EoT register')(e); return null; } }
async function revisionsOf(ctx: any, deps: ClaimsReplyDeps): Promise<any[]> {
  if (deps.revs) return deps.revs;
  if (!ctx) return [];
  try { return ((await (await import('../analysis/forensics/revisions.ts')).loadRevisions(ctx)) || []).filter((r: any) => !r.tia); } catch (e) { bestEffort('chat claims: saved versions')(e); return []; }
}
const ct01Of = (p: any): any => (p && p.ext && p.ext[EXT]) || null;
const calFor = (reg: any, f: any) => (reg ? calOf(reg) : contractCalendar(f.p, f.startDate));

// the notice periods: the message, an attached contract, else the Contract tab record (form row + typed overrides)
function noticePeriods(msg: string, docs: any[], ct01: any): { periods: any; src: string; fromText?: any } {
  const said = C.periodsFromDoc({ name: 'your message', text: msg, facts: docFacts(msg) });
  if (said) return { periods: said, src: `your message ("${said.cites[0].text}")`, fromText: said };
  for (const d of docs) { const p = C.periodsFromDoc(d); if (p) return { periods: p, src: p.cites.map((c: any) => `${c.what}: ${quoteSrc(d.name, c.page, c.quote, c.clause)}`).join('; '), fromText: p }; }
  const form = ct01 && ct01.agreement && ct01.agreement.form, fr = formFor(form), p = periodsFor(fr && fr.notice, ct01 && ct01.noticePeriods);
  if (!p) return { periods: null, src: '' };
  const np = (ct01 && ct01.noticePeriods) || {};
  return { periods: p, src: `Contract · Agreement${form ? ' (' + form + (fr && fr.notice && fr.notice.note ? '; ' + fr.notice.note.split(':')[0] : '') + ')' : ''}${p.overridden ? ', periods typed in Contract' + (np.source ? ' from ' + np.source : '') : ''}` };
}
const SERVED = /\b(?:served|sent|issued|gave|given)\b[^.?!]{0,40}?\bnotice\b[^.?!]{0,30}?\b(EV-\d+|N-\d+)\b[^.?!]{0,20}?\bon\s+([^,.;?!]{6,24})|\bnotice\b[^.?!]{0,20}?\b(EV-\d+|N-\d+)\b[^.?!]{0,30}?\b(?:served|sent|issued)\b[^.?!]{0,10}?\bon\s+([^,.;?!]{6,24})/i;

function actionProposal(summary: string, patch: Record<string, any>, edits: any[]) {
  return { id: 'ct' + Date.now(), status: 'pending', summary, action: { kind: 'ct_patch', patch, label: summary }, editCount: edits.length, matches: [], chips: [], edits: edits.map(e => ({ raw: true, activityId: '—', ...e })) };
}

function finishOf(x: ClaimsCtx) {
  const r = x.open(), id = finishActivity(r), iso = fcIso(r, id);
  const crit = x.f.p.activities.filter((a: any) => { const tf = tfWd(r, a.id); return a.kind !== 'LOE' && a.kind !== 'WBS' && tf != null && tf <= 0; });
  return { iso, wd: r.cpm.makespanWd, crit };
}
const HANDLERS: Record<string, (app: any, msg: string, x: ClaimsCtx) => Promise<any>> = {
  async claimdays(_app, msg, x) {
    const { f } = x, fin = finishOf(x), log = eventsOf(x.ctx);
    const claimWd = log.reduce((s, e) => s + ((e.fragnet && e.fragnet.acts) || []).reduce((t: number, a: any) => t + (a.dur | 0), 0), 0);
    const facts = { rev: f.rev, dataDate: f.dataDate, events: log.length, claimWd, finish: dmy(fin.iso!), finishWd: fin.wd, srcLine: sourceLine('CPM of the open schedule and the delay event log', f) };
    const text = /\bnotice deadline for that one\b/i.test(msg) ? C.noticeDeadlineText(facts) : C.claimDaysText(facts);
    return reply(text, { refs: srcRefs('EoT claim', f, [screen('Forensics · TIA', ['forensics', 'tia'])]) });
  },
  async weekevents(_app, msg, x) {
    const { f } = x, log = eventsOf(x.ctx), cands = x.docs.flatMap(d => delayCandidates(d, f.p)), fresh = cands.filter(c => !isLogged(c, log));
    const src = sourceLine('Delay event log (Forensics · TIA)', f), refs = srcRefs('Delay event log', f, [screen('Forensics · TIA', ['forensics', 'tia'])]);
    if (/\badd the first one to the log\b/i.test(msg)) {
      if (!fresh.length) return reply(C.weekAddText({ log: log.length, srcLine: src }), { refs });
      const prop = logProposal([fresh[0]], log, f.p, f.startDate, 0);
      return reply(`**Add the first event to the log**\n\n${prop!.summary}: ${fresh[0].title}. Accept adds it; nothing is written before.\n\n` + src, { proposal: prop, refs });
    }
    return reply(C.weekEventsText({ attached: x.docs.length > 0, fresh: fresh.length, log: log.length, srcLine: src }), { refs });
  },
  async critthen(app, _msg, x) {
    const { f } = x, msgs = ((app.state || {}).agent || {}).msgs || [], users = msgs.filter((m: any) => m && m.role === 'user').map((m: any) => String(m.text || ''));
    const prior = users.length >= 2 ? users[users.length - 2] : '';
    if (prior) {
      const L = await import('./analysisLive.ts'), events = eventsOf(x.ctx);
      const env = { schedule: app.schedule(), project: f.p, meta: { rev: f.rev, name: f.name, startDate: f.startDate, dataDate: f.dataDate } };
      const a = await L.fragnetAnswer(prior, env, { events, offPage: true });
      const body = Array.isArray(a.text) ? a.text.map((t: any) => (typeof t === 'string' ? t : (t && t.b) || '')).join('') : String(a.text || '');
      if (a.state !== 'unavailable' && /critical|float|activit/i.test(body)) return reply('**Activities that become critical**\n\n' + body.trim() + '\n\n' + sourceLine('TIA fragnet engine (analysis/forensics/tia.js)', f), { matches: group('Now critical', a.ids || []), refs: srcRefs('Forensics · TIA', f, [screen('Forensics · TIA', ['forensics', 'tia'])]) });
    }
    const fin = finishOf(x), example = (f.p.activities.find((a: any) => a.dur > 0) || {}).id || 'A1';
    return reply(C.becameCriticalText({ n: fin.crit.length, ids: fin.crit.slice(0, 12).map((a: any) => a.id), example, srcLine: sourceLine('CPM of the open schedule (total float 0)', f) }), { matches: group('Critical now', fin.crit.slice(0, 12).map((a: any) => a.id)), refs: srcRefs('CPM', f) });
  },
  async rights(_app, _msg, x) {
    const { f } = x, fin = finishOf(x), log = eventsOf(x.ctx), last = [...log].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;
    const eventWd = last ? ((last.fragnet && last.fragnet.acts) || []).reduce((s: number, a: any) => s + (a.dur | 0), 0) : 0;
    return reply(C.rightsText({ finish: dmy(fin.iso), finishWd: fin.wd, event: last, eventWd, srcLine: sourceLine('EoT notice draft and the CPM of the open schedule', f) }), { refs: srcRefs('EoT notice', f) });
  },
  // ------------------------------------------------------------ CLAIMS-04
  async notices(_app, msg, x) {
    const { f, ct01, docs } = x, np = noticePeriods(msg, docs, ct01), log = eventsOf(x.ctx), noted = (ct01 && ct01.noticeEvents) || [];
    const events = [...log.map(e => ({ id: e.id, label: e.id + (e.title ? ' ' + e.title : ''), date: e.date || '', source: e.from && e.from.file ? quoteSrc(e.from.file, e.from.page, e.from.quote) : 'the delay event log (Forensics · TIA)' })),
      ...noted.map((e: any) => ({ id: e.id, label: e.id + ' ' + (e.label || ''), date: e.date || '', source: 'typed in Contract · Notices' }))];
    // events an attached letter states, dated in its own text, that neither the log nor the notice list holds: new notice entries (Accept);
    // a sentence dated only by the letter date (a contract clause on "delay damages") is no event
    const fresh = docs.flatMap(d => delayCandidates(d, f.p)).filter(c => c.date && c.date.from === 'text' && !isLogged(c, log) && !noted.some((n: any) => n.label === c.title && n.date === c.date!.iso));
    const used = new Set(noted.map((e: any) => e.id)), adds: any[] = [];
    for (const c of fresh) { let n = noted.length + adds.length + 1; while (used.has('N-' + String(n).padStart(2, '0'))) n++; const id = 'N-' + String(n).padStart(2, '0'); used.add(id); adds.push({ id, label: c.title, date: c.date!.iso, c }); }
    const all = [...events, ...adds.map(a => ({ id: a.id, label: a.id + ' ' + a.label + ' (not recorded yet)', date: a.date, source: quoteSrc(a.c.source, a.c.page, a.c.quote) }))];
    const served: Record<string, string> = { ...((ct01 && ct01.noticeServed) || {}) }, sm = SERVED.exec(msg), patch: Record<string, any> = {}, edits: any[] = [];
    if (sm) { const id = (sm[1] || sm[3]).toUpperCase(), iso = dateOf((sm[2] || sm[4]).trim()); if (iso && all.some(e => e.id === id)) { served[id] = iso; patch.noticeServed = { [id]: iso }; edits.push({ activityName: id, field: 'notice served', before: (ct01 && ct01.noticeServed && ct01.noticeServed[id]) ? dmy(ct01.noticeServed[id]) : '—', after: dmy(iso) + ' (your message)' }); } }
    const t = np.fromText, cur = (ct01 && ct01.noticePeriods) || {};
    if (t && (cur.delayNoticeDays !== t.delayDays || (cur.unit || 'calendar') !== t.unit || (t.claimDays != null && cur.detailedClaimDays !== t.claimDays) || !!cur.timeBar !== t.timeBar)) {
      const clause = (t.cites.find((c: any) => c.clause) || {}).clause;
      patch.noticePeriods = { ...cur, delayNoticeDays: t.delayDays, ...(t.claimDays != null ? { detailedClaimDays: t.claimDays } : {}), timeBar: t.timeBar, unit: t.unit, source: t.file + (clause ? ' clause ' + clause : '') };
      edits.push({ activityName: 'Notice periods', field: 'Contract · Notices', before: cur.delayNoticeDays != null ? `${cur.delayNoticeDays} ${cur.unit || 'calendar'} days` : 'not set', after: `notice ${t.delayDays} ${t.unit === 'week' ? 'weeks' : t.unit + ' days'}${t.claimDays != null ? ', claim ' + t.claimDays : ''}${t.timeBar ? ', time-barred' : ''} (${t.file}${clause ? ', clause ' + clause : ''})` });
    }
    if (adds.length) { patch.noticeEvents = adds.map(({ id, label, date }) => ({ id, label, date })); edits.push(...adds.map(a => ({ activityName: a.id + ' ' + a.label, field: 'notice entry', before: '—', after: `event ${dmy(a.date)} · ${a.c.source}${pg(a.c.page)}` }))); }
    const proposal = edits.length ? actionProposal(edits.length === 1 && adds.length === 1 ? 'Add 1 notice entry to Contract · Notices' : `Record ${edits.length} change${edits.length === 1 ? '' : 's'} in Contract · Notices`, patch, edits) : null;
    const horizon = C.horizonOf(msg), rows = C.noticeWatch({ events: all, served, periods: np.periods, calendar: x.cal, today: x.today, horizon });
    const srcLine = sourceLine('Contract · Notices (analysis/contract/notices.ts noticeRows)', f);
    let text = C.noticeText({ rows, periods: np.periods, periodsSrc: np.src, today: x.today, horizon, srcLine,
      ask: 'Say the period in one line (for example "the notice period is 28 days, time-barred"), attach the contract conditions, or set the form in Contract · Agreement.',
      proposalText: proposal ? `**${proposal.summary}** (below): Accept writes ${edits.length === 1 ? 'it' : 'them'} to the Contract tab record as one step; Undo takes ${edits.length === 1 ? 'it' : 'them'} back. Nothing in the schedule changes.` : '' });
    if (/\bdeadline for the first one\b/i.test(msg)) {
      const order = ['barred', 'overdue', 'due', 'later', 'served', 'unknown'], first = order.flatMap(b => rows.filter((r0: any) => r0.bucket === b)).find((r0: any) => r0.noticeDue) || null, fin = finishOf(x);
      text = C.firstDeadlineText({ first, finish: fin.iso ? dmy(fin.iso) : '—', finishWd: fin.wd, srcLine });
    }
    return reply(text, { ...(proposal && !/\bdeadline for the first one\b/i.test(msg) ? { proposal } : {}), refs: srcRefs('Contract · Notices', f, [screen('Contract · Notices', ['contract', 'notices'])]) });
  },

  // ------------------------------------------------------------ PLAN-17
  async keydates(_app, _msg, x) {
    const { f, ct01, docs, reg } = x, r = x.open(), keys: any[] = [], seen = new Set<string>();
    const add = (k: any) => { const id = k.act ? k.act.id : 'n:' + k.name.toLowerCase(); if (seen.has(id)) return; seen.add(id); keys.push(k); };
    const fromDoc = docs.flatMap(d => C.keyDatesFromDoc(d).map((k: any) => ({ ...k, file: d.name })));
    const finAct = r.byId.get(finishActivity(r));
    for (const k of fromDoc) { const m = C.matchKey(k.name, f.p), whole = !m && WHOLE.test(k.name); add({ name: k.name, contract: k.iso, src: quoteSrc(k.file, k.page, k.quote, k.clause) + (whole ? ' (the whole works: matched to the finish activity)' : ''), act: m || (whole ? finAct : null), doc: k }); }
    for (const m of (ct01 && ct01.milestones) || []) if (m.contractDate) add({ name: m.name || m.id, contract: m.contractDate, src: 'Contract · Milestones (F189) ' + m.id, act: m.activityId ? r.byId.get(m.activityId) || null : C.matchKey(m.name || '', f.p) });
    for (const m of (reg && reg.milestones) || []) if (m.contract) add({ name: m.name || m.id, contract: m.contract, src: 'EoT register (F18) ' + m.id, act: m.act ? r.byId.get(m.act) || null : null });
    for (const a of f.p.activities) if (a.contract && a.contractDate) add({ name: a.name, contract: a.contractDate, src: `Data tab: contract date on ${a.id}`, act: a });
    for (const a of f.p.activities) for (const c of [a.cstr, a.cstr2]) if (a.dur === 0 && c && ['FNLT', 'FO', 'MFO', 'SNLT', 'MSO'].includes(c.type)) add({ name: a.name, contract: dayIso(r, c.day), src: `${c.type} constraint on ${a.id} (Data tab)`, act: a });
    if (f.p.deadlineWd != null && r.project.calendars) { const fin = r.byId.get(finishActivity(r)), iso = deadlineIso(r, f.p.deadlineWd); if (iso) add({ name: 'Completion (LD deadline)', contract: iso, src: `Data tab: deadline ${f.p.deadlineWd} wd`, act: fin }); }
    const rows = keys.map(k => {
      const fc = k.act ? fcIso(r, k.act.id) : null, v = fc ? wdDiff(r, k.contract, fc) : null, done = k.act && isDone(k.act);
      return { name: k.name, contract: k.contract, src: k.src, act: k.act ? { id: k.act.id, name: k.act.name } : null, forecast: fc, varWd: v, tf: k.act ? tfWd(r, k.act.id) : null,
        status: !k.act ? 'not in schedule' : done ? (v! > 0 ? 'achieved late' : 'achieved') : v! > 0 ? 'late' : 'on time', doc: k.doc };
    });
    // key dates read from the contract that the Contract tab does not hold yet: one Accept records them in Contract · Milestones
    const have = new Set(((ct01 && ct01.milestones) || []).map((m: any) => String(m.name || '').toLowerCase())), fresh = rows.filter(x => x.doc && !have.has(x.name.toLowerCase()));
    const ids = new Set(((ct01 && ct01.milestones) || []).map((m: any) => m.id)), next = () => { let n = 1; while (ids.has('KD-' + String(n).padStart(2, '0'))) n++; const id = 'KD-' + String(n).padStart(2, '0'); ids.add(id); return id; };
    const ms = fresh.map(x => ({ id: next(), name: x.name, type: /completion|taking[- ]over|handover/i.test(x.name) && !/section/i.test(x.name) ? 'completion' : /section/i.test(x.name) ? 'section' : 'key date', contractDate: x.contract, activityId: x.act ? x.act.id : '' }));
    const proposal = ms.length ? actionProposal(`Record ${ms.length} key date${ms.length === 1 ? '' : 's'} in Contract · Milestones`, { milestones: ms },
      ms.map((m, i) => ({ activityId: m.activityId || '—', activityName: m.id + ' ' + m.name, field: 'contract key date', before: '—', after: `${dmy(m.contractDate)} · ${fresh[i].doc.file}${pg(fresh[i].doc.page)}${fresh[i].doc.clause ? ', clause ' + fresh[i].doc.clause : ''}` }))) : null;
    const text = C.keyDateText(rows, { ...f, srcLine: sourceLine('CPM of the open schedule (analysis/forensics/rev.ts) against the contract key dates', f),
      proposalText: proposal ? `**${proposal.summary}** (below): Accept writes them to the Contract tab record (Undo takes them back); the schedule itself is not changed. A missing milestone is added in the schedule by you ("add milestone ... "), never by this card.` : '' });
    const lateIds = rows.filter(x => x.act && /late/.test(x.status)).map(x => x.act!.id);
    return reply(text, { ...(proposal ? { proposal } : {}), matches: group('Late key dates', lateIds), refs: srcRefs('Contract key dates', f, [screen('Contract · Milestones', ['contract', 'milestones'])]) });
  },

  // ------------------------------------------------------------ CLAIMS-20
  async chronology(app, msg, x) {
    const { f } = x, id = (/\bEV-\d+\b/i.exec(msg) || [])[0], only = id ? id.toUpperCase() : null;
    const pack = await claimPackInputs(app, await revisionsOf(x.ctx, x.deps), x);
    if (!pack.events.length) return reply('The delay event log is empty, so there is no chronology to build. Log the events first: attach the letter or site instruction that states them ("what does this letter say?" offers the log entries), or add them in Forensics · TIA.\n\n' + sourceLine('Delay event log (Forensics · TIA)', f), { refs: srcRefs('Forensics · TIA', f, [screen('Forensics · TIA', ['forensics', 'tia'])]) });
    if (only && !pack.events.some((e: any) => e.id === only)) return reply(`${only} is not in the delay event log (it holds ${pack.events.map((e: any) => e.id).join(', ')}).\n\n` + sourceLine('Delay event log (Forensics · TIA)', f));
    const rows = C.chronology({ ...pack, only }), index = C.evidenceIndex(pack.events, { ...pack, only });
    const missing = ['correspondence not attached to an event', ...pack.events.filter((e: any) => (!only || e.id === only) && (e.attachments || []).some((a: any) => !a.data)).map((e: any) => `${e.id}: attachments kept by name only`)];
    const text = C.chronologyText(rows, index, { only, missing, srcLine: sourceLine('Delay event log, Contract · Notices, EoT register and saved versions', f) });
    return reply(text, { opens: [{ feature: 'F198', props: { kind: 'claim-pack', eventId: only } }], refs: srcRefs('Chronology', f, [screen('Forensics · TIA', ['forensics', 'tia'])]) });
  },

  // ------------------------------------------------------------ CLAIMS-09
  async concurrency(_app, msg, x) {
    const { f } = x, r = x.open(), events = eventsOf(x.ctx), ids = new Set<string>(f.p.activities.map((a: any) => a.id));
    const crit = new Set<string>(f.p.activities.filter((a: any) => { const tf = tfWd(r, a.id); return r.cpm.TF && r.cpm.TF[a.id] != null && tf != null && tf <= 0; }).map((a: any) => a.id));
    const o = C.overlaps(events, crit, x.cal, ids), revs = await revisionsOf(x.ctx, x.deps), win: any[] = [];
    if (/\bnet time entitlement\b/i.test(msg)) return reply(C.netText(C.netTime(o), { rev: f.rev, windows: revs.length >= 2, srcLine: sourceLine('Delay event log (party tags) and the CPM of the open schedule', f) }), { refs: srcRefs('Net time', f, [screen('Forensics · Windows', ['forensics', 'windows'])]) });
    if (revs.length >= 2) {
      const W = await import('../analysis/forensics/windows.ts'), want = (/\bwindow\s+(?:w)?(\d+)\b/i.exec(msg) || [])[1];
      for (const w of W.windowList(revs)) { if (want && String(w.n) !== want) continue; try { const c = W.concurrency(w.A, w.B, events.map(e => ({ ...e, via: heldVia(e, ids) }))); win.push({ label: w.label, flag: c.flag, events: c.events, overlap: c.overlap || null }); } catch (e) { bestEffort('chat claims: window concurrency')(e); } }
    }
    const text = C.concurrencyText(o, win, { ...f, srcLine: sourceLine('Delay event log (party tags) and the CPM of the open schedule' + (win.length ? ', Forensics · Windows' : ''), f) });
    return reply(text, { matches: group('Held up by tagged events', [...new Set<string>(o.tagged.map((t: any) => t.act).filter(Boolean))]), refs: srcRefs('Concurrency', f, [screen('Forensics · Windows', ['forensics', 'windows'])]) });
  },

  // ------------------------------------------------------------ CLAIMS-13
  async accelld(app, msg, x) {
    const { f, ct01, docs, reg } = x, r = x.open(), finId = finishActivity(r), finish = fcIso(r, finId), need: string[] = [];
    const dl = completionDate(r, f, docs, ct01, reg);
    if (!dl && /\bwhat is the break-?even\b/i.test(msg)) {
      const fin = finishOf(x);
      return reply(C.breakEvenText({ rev: f.rev, dataDate: f.dataDate, finish: fin.iso ? dmy(fin.iso) : '—', finishWd: fin.wd, srcLine: sourceLine('CPM of the open schedule', f) }), { refs: srcRefs('Break-even', f, [screen('Time–Cost · Crash', ['timecost', 'crash'])]) });
    }
    if (!dl) return reply('No completion date is known, so the days late cannot be counted. Attach the contract (its completion date), record it in Contract · Milestones, or set the deadline in the Data tab, then ask again.\n\n' + sourceLine('CPM of the open schedule', f));
    const lateWd = Math.max(0, wdDiff(r, dl.iso, finish!) ?? 0);
    const rate = ldRate(msg, docs, x), cap = capOf(msg, docs, x);
    if (!rate) need.push('the LD rate (per day)');
    const crash = rate && lateWd > 0 ? await crashSteps(app, f.p, r, lateWd, rate, cap, x) : null;
    const text = C.accelText({ finish, deadline: dl.iso, deadlineSrc: dl.src, lateWd, rate, cap, crash, need }, { ...f, srcLine: sourceLine('CPM of the open schedule, crash to least cost (analysis/reports/pack.js crashLeastCost)', f) });
    return reply(text, { matches: group('Crashed', crash ? [...new Set(crash.steps.map(s => s.id))] : []), refs: srcRefs('Accelerate or pay LDs', f, [screen('Time–Cost · Crash', ['timecost', 'crash'])]) });
  },

  // ------------------------------------------------------------ CLAIMS-08
  async prolong(_app, msg, x) {
    const { f, docs, reg } = x, r = x.open(), events = eventsOf(x.ctx);
    if (!events.length) return reply('The delay event log is empty, so there are no EoT days to price. Log the events (Forensics · TIA, or attach the letter that states them), then ask again.\n\n' + sourceLine('Delay event log (Forensics · TIA)', f));
    const pick = idsIn(msg), left: string[] = [], rows: any[] = [];
    const claims = ((reg && reg.milestones) || []).flatMap((m: any) => (m.claims || []).map((c: any) => ({ ...c, ms: m.id })));
    const { tiaRun } = await import('../analysis/forensics/tia.ts'), open = { label: f.rev, project: f.p, startDate: f.startDate };
    for (const e of events) {
      if (pick.length && !pick.includes(e.id)) continue;
      if (e.tag === 'contractor') { left.push(`${e.id} (contractor risk: no time-related cost)`); continue; }
      const cs = claims.filter((c: any) => c.ev === e.id), aw = cs.filter((c: any) => c.awarded != null), cl = cs.filter((c: any) => c.claimed != null);
      let wd: number | null = null, basis = '';
      if (aw.length) { wd = aw.reduce((s: number, c: any) => s + c.awarded, 0); basis = 'awarded, EoT register (F18)'; }
      else if (cl.length) { wd = cl.reduce((s: number, c: any) => s + c.claimed, 0); basis = 'claimed, EoT register (F18)'; }
      else { try { const run = tiaRun([open], [e], [], 'single', 0), row: any = run.rows[0]; if (row && row.finish && !row.error) { wd = row.finish.days; basis = 'TIA ' + run.mip + ' into ' + f.rev; } } catch (err) { bestEffort('chat claims: TIA of ' + e.id)(err); } }
      if (wd == null) { left.push(`${e.id} (no EoT days: no register entry and no fragnet impact)`); continue; }
      if (wd <= 0) { left.push(`${e.id} (0 wd: absorbed by float)`); continue; }
      rows.push({ id: e.id, title: e.title || '', wd, basis });
    }
    for (const id of pick) if (!events.some(e => e.id === id)) left.push(`${id} (not in the delay event log)`);
    const rate = dayRate(msg, docs, x);
    if (!rate) {
      const days = rows.map(r0 => `- ${r0.id} ${r0.title}: ${r0.wd} wd (${r0.basis})`).join('\n');
      return reply(`**Prolongation cost**: the EoT days are known, the daily time-related cost is not.\n${days || '- no event with EoT days'}\n\nThe files and the project hold no time-related cost per day (Data tab indirect rate is 0, no Time–Cost indirect rate). Say it in one line, for example "time-related cost 12,500 per day", or attach the preliminaries / overheads build-up that states it, and ask again. Nothing is assumed.\n\n` + sourceLine('TIA (analysis/forensics/tia.js) and the EoT register', f), { refs: srcRefs('Prolongation', f) });
    }
    const F = fcIso(r, finishActivity(r)), { addWd } = await import('../analysis/forensics/eot.ts');
    for (const row of rows) row.cd = daysBetweenIso(F, addWd(F, row.wd, x.cal));
    const text = C.prolongText(rows, rate, { ...f, left, srcLine: sourceLine('TIA (analysis/forensics/tia.js tiaRun) and the EoT register (F18) on the open schedule', f) });
    return reply(text, { refs: srcRefs('Prolongation', f, [screen('Forensics · TIA', ['forensics', 'tia'])]) });
  },

  // ------------------------------------------------------------ CLAIMS-11
  async claimreview(_app, _msg, x) {
    const { f } = x, revs = await revisionsOf(x.ctx, x.deps);
    if (revs.length < 2) return reply('Reviewing a claim schedule needs two versions of this project: the accepted update and their claim schedule. Import their .xer as a version (Projects, Import a version file), keep the accepted update as the version before it, open the claim version and ask again. Their narrative PDF can be attached to the chat and read ("what does this letter say?").\n\n' + sourceLine('Projects · saved versions', f), { refs: [screen('Projects · Import a version file', ['projects', 'home'])] });
    const ours = revs[revs.length - 2], theirs = revs[revs.length - 1];
    const [{ diffRevisions }, { runHealth }] = await Promise.all([import('../analysis/forensics/diff.ts'), import('./dcma.js')]);
    let d: any; try { d = diffRevisions(ours, theirs); } catch (e: any) { return reply(`Compare of ${ours.label} and ${theirs.label} could not run: ${(e && e.message) || e}.`, { warn: true }); }
    const health: Record<string, any> = {};
    for (const [k, v] of [['ours', ours], ['theirs', theirs]] as [string, any][]) { try { const p0 = prep(v); health[k] = runHealth(p0.project, p0.cpm); } catch (e) { bestEffort('chat claims: DCMA of ' + v.label)(e); health[k] = []; } }
    const points = C.reviewPoints(d, health, theirs.project), fin = d.changes.find((c: any) => c.cat === 'rollup' && c.field === 'Finish');
    const text = C.claimReviewText({ ours: ours.label, theirs: theirs.label, diff: d, fragnet: d.changes.filter((c: any) => c.cat === 'activities' && c.field === 'Added').map((c: any) => c.id), points,
      finish: fin ? `${fin.a} → ${fin.b} (${fin.note})` : 'unchanged', srcLine: sourceLine(`Forensics · Compare (analysis/forensics/diff.ts diffRevisions, ${d.mip}) and the default DCMA checks (agent/dcma.js runHealth) on ${ours.label} and ${theirs.label}`, f) });
    return reply(text, { matches: group('Questionable changes', [...new Set<string>(points.flatMap((p: any) => p.ids || []))].filter(id => theirs.project.activities.some((a: any) => a.id === id)).slice(0, 20)), refs: srcRefs('Claim review', f, [screen('Forensics · Compare', ['forensics', 'compare'])]) });
  },
};

// ------------------------------------------------------------------ shared readers
const heldVia = (e: any, ids: Set<string>): string => C.heldUp(e, ids) || '';
const idsIn = (msg: string): string[] => {
  const out: string[] = [], s = String(msg || '');
  for (const m of s.matchAll(/\bEV-(\d+)\s*(?:\.\.|to|-|–)\s*EV-(\d+)\b/gi)) for (let n = +m[1]; n <= +m[2] && n - +m[1] < 50; n++) out.push('EV-' + String(n).padStart(2, '0'));
  for (const m of s.matchAll(/\bEV-\d+\b/gi)) out.push(m[0].toUpperCase());
  return [...new Set(out)];
};
// the day-grid deadline (working days from the start) as the date of its last working day
function deadlineIso(r: any, wd: number): string | null {
  const cal = r.project.calendars[r.project.defaultCal];
  if (!cal || !cal.idxBefore) return null;
  for (let t = 1; t < cal.idxBefore.length; t++) if (cal.idxBefore[t] >= wd) return dayIso(r, t - 1);
  return null;
}
function completionDate(r: any, f: any, docs: any[], ct01: any, reg: any): { iso: string; src: string } | null {
  for (const d of docs) { const k = C.keyDatesFromDoc(d).find((x: any) => /completion|taking[- ]over|handover/i.test(x.name) && !/section/i.test(x.name)); if (k) return { iso: k.iso, src: quoteSrc(d.name, k.page, k.quote, k.clause) }; }
  const m = ((ct01 && ct01.milestones) || []).find((x: any) => x.type === 'completion' && x.contractDate);
  if (m) return { iso: m.revisedDate || m.contractDate, src: `Contract · Milestones ${m.id}${m.revisedDate ? ' (revised date)' : ''}` };
  const g = ((reg && reg.milestones) || []).find((x: any) => x.contract && (!x.act || x.act === finishActivity(r)));
  if (g) return { iso: g.contract, src: `EoT register (F18) ${g.id}` };
  if (f.p.deadlineWd != null) { const iso = deadlineIso(r, f.p.deadlineWd); if (iso) return { iso, src: `Data tab: deadline ${f.p.deadlineWd} wd` }; }
  return null;
}
const perWd = (x: any, src: string) => ({ perWd: x.per === 'week' ? x.amount / (x.basis === 'calendar' ? 7 : 5) : x.amount, cur: x.cur, src: src + (x.per === 'week' ? ` (${x.amount} per week ÷ ${x.basis === 'calendar' ? 7 : 5} days)` : ''), unit: x.basis === 'calendar' ? 'calendar' : 'working',
  note: x.basis === 'calendar' ? 'Per calendar day: each extension counted in calendar days from the forecast completion on the contract calendar.' : x.basis ? '' : 'The text does not say calendar or working day: applied per working day of extension.' });
function timecostMoney(x: ClaimsCtx): any {
  if (!x.ctx || x.ctx.isDemo) return null; // the demo's Time–Cost setup belongs to its own sample project
  try { return x.timecost ? x.timecost.money : null; } catch (e) { bestEffort('chat claims: Time–Cost setup')(e); return null; }
}
function ldRate(msg: string, docs: any[], x: ClaimsCtx): any {
  const m = C.rateIn(msg, 'ld'); if (m) return perWd(m, 'your message');
  for (const d of docs) { const r = C.rateIn(d.text, 'ld'); if (r) return perWd(r, quoteSrc(d.name, r.page, r.quote)); }
  const tc = timecostMoney(x); if (tc && tc.ldRate != null) return { perWd: tc.ldRate, cur: x.f.p.currency || '', src: 'Time–Cost · Project setup LD rate' };
  if (x.f.p.penaltyPerDay > 0) return { perWd: x.f.p.penaltyPerDay, cur: x.f.p.currency || '', src: 'Data tab: LDs per working day' };
  return null;
}
function capOf(msg: string, docs: any[], x: ClaimsCtx): { amount: number; src: string } | null {
  const m = C.capIn(msg); if (m) return { amount: m.amount, src: 'your message' };
  for (const d of docs) { const c = C.capIn(d.text); if (c) return { amount: c.amount, src: quoteSrc(d.name, c.page, c.quote) }; }
  const tc = timecostMoney(x); if (tc && tc.ldCap != null) return { amount: tc.ldCap, src: 'Time–Cost · Project setup LD cap' };
  return null;
}
function dayRate(msg: string, docs: any[], x: ClaimsCtx): any {
  const m = C.rateIn(msg, 'prolong'); if (m) return { ...perWd(m, 'your message'), cur: m.cur || x.f.p.currency || '' };
  for (const d of docs) { const r = C.rateIn(d.text, 'prolong'); if (r) return { ...perWd(r, quoteSrc(d.name, r.page, r.quote)), cur: r.cur || x.f.p.currency || '' }; }
  if (x.f.p.dayCost > 0) return { perWd: x.f.p.dayCost, cur: x.f.p.currency || '', src: 'Data tab: time-related cost per working day (indirect rate)', unit: 'working' };
  const tc = timecostMoney(x); if (tc && tc.indirectRateWeek != null) return { perWd: tc.indirectRateWeek / 5, cur: x.f.p.currency || '', src: `Time–Cost · Project setup indirect rate ${tc.indirectRateWeek} per week ÷ 5 working days`, unit: 'working' };
  return null;
}
async function crashSteps(app: any, project: any, r: any, lateWd: number, rate: any, cap: any, x: ClaimsCtx): Promise<{ src: string; steps: any[] } | null> {
  let slopes = project.activities.filter((a: any) => a.crash && a.crash.maxCut > 0 && a.crash.costPerDay != null).map((a: any) => ({ id: a.id, maxCutWd: a.crash.maxCut, slope: a.crash.costPerDay })), src = 'Data tab: crash limit and cost per day on the activities';
  if (!slopes.length && x.ctx && !x.ctx.isDemo) { try { slopes = (await import('../analysis/timecost/model.ts')).crashSlopes(x.ctx).filter((c: any) => c.slope != null && c.maxCutWd > 0); src = 'Time–Cost · crash options'; } catch (e) { bestEffort('chat claims: crash slopes')(e); slopes = []; } }
  if (!slopes.length) return null;
  const { crashLeastCost } = await import('../analysis/reports/pack.ts'), S = app.schedule();
  const res: any = crashLeastCost({ solveCPM: (q: any) => S.cpm(q) }, project, slopes, lateWd * 3);
  if (!res.ok) return { src, steps: [] };
  const ld = (late: number) => Math.min(late * rate.perWd, cap ? cap.amount : Infinity), byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), out: any[] = [];
  const cal = r.project.calendars[r.project.defaultCal], wdAt = (t: number) => cal.idxBefore[Math.max(0, Math.min(t, cal.idxBefore.length - 1))];
  for (const s of res.steps) { // late after the step = late now less the working days the step's finish moved (same day convention as the base)
    const late = Math.max(0, lateWd - (wdAt(res.before) - wdAt(s.finish)));
    out.push({ k: out.length + 1, id: s.id, name: (byId.get(s.id) || {}).name || '', cost: s.cost, late, ld: ld(late), total: s.cost + ld(late) });
    if (late === 0) break;
  }
  return { src, steps: out };
}

export async function claimPackInputs(app: any, revisions: any[], x0: ClaimsCtx | null = null) {
  const ctx = x0 ? x0.ctx : ctxOf(app), f = x0 ? x0.f : ctx ? { p: ctx.project, startDate: ctx.startDate, rev: (ctx.meta && ctx.meta.rev) || 'open schedule' } : factsOf(app), ct01 = ct01Of(f.p), reg = x0 ? x0.reg : registerOf(ctx, f), cal = calFor(reg, f), events = eventsOf(ctx);
  const np = noticePeriods('', [], ct01), served = (ct01 && ct01.noticeServed) || {};
  const notices = np.periods ? C.noticeWatch({ events: events.map(e => ({ id: e.id, label: e.id, date: e.date || '' })), served, periods: np.periods, calendar: cal, today: '0000-01-01', horizon: 0 }) : [];
  const claims = ((reg && reg.milestones) || []).flatMap((m: any) => (m.claims || []).map((c: any) => ({ ...c, ms: m.id })));
  const revs = (revisions || []).map(v => { try { return { label: v.label, dd: dataDateIso(prep(v)) }; } catch (e) { bestEffort('chat claims: data date of ' + v.label)(e); return { label: v.label, dd: null }; } });
  const tia: Record<string, any> = {}, open = (revisions || []).find(v => v.project === f.p) || { label: f.rev, project: f.p, startDate: f.startDate };
  if (events.length) {
    const { tiaRun } = await import('../analysis/forensics/tia.ts');
    for (const e of events) { if (!((e.fragnet && e.fragnet.acts) || []).length) continue; try { const run = tiaRun([open], [e], [], 'single', 0), row: any = run.rows[0]; if (row && row.finish && !row.error) tia[e.id] = { days: row.finish.days, into: open.label, mip: run.mip }; } catch (err) { bestEffort('chat claims: TIA of ' + e.id)(err); } }
  }
  return { events, notices, claims, tia, revisions: revs };
}

export async function claimsReply(app: any, key: string, msg: string, deps: ClaimsReplyDeps = {}): Promise<any> {
  if (!HANDLERS[key] || !app.project || !(app.project.activities || []).length) return null;
  const f = deps.f || factsOf(app), ctx = ctxOf(app), reg = registerOf(ctx, f);
  let solved: any = null;
  const x: ClaimsCtx = { f, ctx, reg, cal: calFor(reg, f), ct01: ct01Of(f.p), docs: docsOf(deps.refs), deps, today: deps.today || new Date().toISOString().slice(0, 10),
    open: () => solved || (solved = prep({ label: f.rev, project: f.p, startDate: f.startDate })) };
  if (key === 'accelld' || key === 'prolong') { try { if (ctx && !ctx.isDemo) { const M = await import('../analysis/timecost/model.ts'); x.timecost = M.inputsFor(M.baseOf(ctx)); } } catch (e) { bestEffort('chat claims: Time–Cost setup')(e); } }
  return HANDLERS[key](app, msg, x);
}

// the planner's Accept of a contract record change: merged into project.ext.F189 in one write (wsSetExt keeps one undo step)
export function ctPatch(app: any, a: any, set: (status: string) => void, say: (msg: string, warn?: boolean) => void): void {
  if (!canEditNow(app)) { say(`Not recorded: ${cannotEditReason()}. Nothing changed.`, true); return; }
  const cur = JSON.parse(JSON.stringify(ct01Of(app.project) || blankCT01())), p = a.patch || {};
  if (p.noticePeriods) cur.noticePeriods = { ...p.noticePeriods };
  if (p.noticeServed) cur.noticeServed = { ...(cur.noticeServed || {}), ...p.noticeServed };
  if (p.noticeEvents) { const ids = new Set((cur.noticeEvents || []).map((e: any) => e.id)); cur.noticeEvents = [...(cur.noticeEvents || []), ...p.noticeEvents.filter((e: any) => !ids.has(e.id))]; }
  if (p.milestones) { const ids = new Set((cur.milestones || []).map((m: any) => m.id)); cur.milestones = [...(cur.milestones || []), ...p.milestones.filter((m: any) => !ids.has(m.id))]; }
  const r = app.wsSetExt ? app.wsSetExt(EXT, cur, 'Accept: ' + (a.label || 'contract record')) : { ok: false, error: 'the contract record cannot be written here' };
  if (!r || !r.ok) { say(`Not recorded: ${(r && r.error) || 'the contract record could not be written'}. Nothing changed.`, true); return; }
  set('accepted');
  say(`Recorded in the Contract tab (Contract · ${p.milestones ? 'Milestones' : 'Notices'}): ${a.label || 'the change'}. Undo takes it back as one step.`);
}
