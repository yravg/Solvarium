// WF-T20 "first days, hand-over and review rounds": the people workflows of the chat (agent/peopleChat.js wording and texts, agent/peopleApp.js
// glue, the hand-over note analysis/drafts/handover.js) on a hand-built 7-day network, through the same App mixins the chat runs
// (scripts/agent-harness.mjs), plus the pins of three wave-1 workflows (WORK-05 letter as context, WORK-06 a second file compared, UPDATE-07
// critical path change). Synthetic data only. Usage: node scripts/test-wf-people.mjs
//
// The network (as test-answers.mjs; calendar all7, start Mon 2024-07-01, so working days = calendar days):
//   A Excavate 3 d (complete 0-3) -> B Pour 2 d (active, 1 d left) -> M Handover (milestone);  D Order steel 1 d -> M;  data date day 4 (05/07/2024)
//   Rev 1 (B 2 d): B 3-5 (1 d left from the data date 4: 4-5), D 4-5, M 5 -> finish day 4 = 5 Jul 2024.
//   Rev 2 (B 4 d, 3 left): B 4-7, D 4-5 (TF 2), M 7 -> finish day 6 = 7 Jul 2024: the finish moved 2 working days later, B 2 -> 4 d.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import * as EV from '../src/agent/evalset.js';
import { MENUS, CLASH } from '../src/workspace/p6mode/menu.js';
import { TERMS } from '../src/workspace/logic/glossary.js';

const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: `export * as PP from ${here('agent/peopleApp.js')};\nexport * as PC from ${here('agent/peopleChat.js')};\nexport * as PA from ${here('agent/answersApp.js')};\nexport * as AN from ${here('agent/answers.js')};\nexport * as DC from ${here('agent/draftChat.js')};\nexport * as HO from ${here('analysis/drafts/handover.js')};\nexport * as DR from ${here('analysis/drafts/drafts.js')};\nexport * as CA from ${here('agent/contextAnswer.js')};\nexport * as CR from ${here('agent/contextRead.js')};\nexport * as CD from ${here('agent/compareDrop.js')};\nexport * as CC from ${here('agent/controlChat.js')};\n` });
const { E, PP, PC, PA, AN, DC, HO, DR, CA, CR, CD, CC } = kit;
let n = 0; const ok = (c, m, extra = '') => { assert.ok(c, m + (extra ? ' :: ' + extra : '')); n++; };

const base = E.datasets.construction();
const mk = (over = {}) => ({
  key: 'custom', name: 'SYN people', unit: 'd', horizon: 60, defaultCal: 'all7', calendars: base.calendars, resources: [], currency: '', dataDate: 4,
  activities: [
    { id: 'A', name: 'Excavate', dur: 3, preds: [], req: {}, cal: 'all7', wbs: 'Civil', status: 'Complete', actStart: 0, actFinish: 3 },
    { id: 'B', name: 'Pour', dur: over.B || 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'all7', wbs: 'Civil', status: 'Active', actStart: 3, remain: (over.B || 2) - 1 },
    { id: 'D', name: 'Order steel', dur: over.D || 1, preds: [], req: {}, cal: 'all7', wbs: 'Supply' },
    { id: 'M', name: 'Handover', dur: 0, preds: [{ id: 'B', type: 'FS', lag: 0 }, { id: 'D', type: 'FS', lag: 0 }], req: {}, cal: 'all7', wbs: 'Civil' },
  ],
  ...(over.ext ? { ext: over.ext } : {}),
});
const app = (p = mk()) => kit.makeApp(p, { custom: true, startDate: '2024-07-01' });
const turn = async (a, q, deps) => { const r = await PP.peopleTurn(a, q, deps); return r && r.reply; };

// ------------------------------------------------------------------ the route table: every case routes, no other case set is taken
const CASES = [
  ['where is Schedule F9', 'vocab'], ['in P6 I would do Tools > Level; where is it here?', 'vocab'], ['what is TF?', 'vocab'], ['what does WBS mean?', 'vocab'],
  ['what is volume lag?', 'vocab'], ['In Spider what is a Phase?', 'vocab'], ['What is the P6 term for reserve?', 'vocab'],
  ['does it match Spider?', 'spider'], ['what did not carry over from Spider?', 'spider'],
  ['show the approval queue', 'queue'], ['which proposals are pending?', 'queue'], ['who accepted the changes?', 'queue'], ['send these for approval', 'queue'],
  ['summarise the review notes', 'notes'], ['the client notes came back', 'notes'],
  ['what comments are still open on Civil?', 'comments'], ["apply Ahmad's duration comment", 'comments'],
  ['share rev 08 with the client for review', 'share'], ['can I send something they can open without a licence?', 'share'], ['make a read-only view for the PM', 'share'],
];
for (const [q, k] of CASES) ok(PC.routePeople(q) === k, `route "${q}" -> ${k}`, String(PC.routePeople(q)));
ok(PC.PEOPLE_ROUTES.every(r => r.key && r.tool && typeof r.test === 'function') && PC.PEOPLE_ROUTES.every(r => CASES.some(c => c[1] === r.key)), 'every route has key, tool, test and a case');
for (const c of [...EV.ANSWER_CASES, ...EV.CATALOGUE_CASES, ...EV.EVAL_CASES, ...EV.CONTROL_CASES, ...(EV.DASH_CASES || [])]) ok(PC.routePeople(c.q) === null, `not taken by the people routes: "${c.q}"`, String(PC.routePeople(c.q)));
for (const [q] of CASES) ok(AN.routeAnswer(q) === null, `the answer routes leave "${q}" alone`, String(AN.routeAnswer(q)));
for (const q of ['what is the total float of Pour?', 'What is the TF of #B?', 'How do I export to P6?', 'export to P6', 'where is F12', 'When is the handover?', 'Where do I set calendars?'])
  ok(PC.routePeople(q) === null, `not a people question: "${q}"`, String(PC.routePeople(q)));

// the chat's door: state/agentChat.js agentSend asks controlTurn (agent/controlChat.js) before the answer routes; the people routes answer through it
{ const c = await CC.controlTurn(app(), 'show the approval queue'); ok(c && c.key === 'queue' && c.tool === 'q' && /No proposal is waiting/.test(c.reply.text), 'controlTurn hands a people question to peopleTurn', c && c.key);
  ok((await CC.controlTurn(app(), 'What is the project finish date?')) === null, 'controlTurn: a plain question still goes on to the answer routes'); }

// ------------------------------------------------------------------ WORK-20: data first, then how-to (the catalogue must lose to a schedule-data question)
ok(AN.routeAnswer('What is the project finish date?') === 'finish' && AN.routeAnswer('How many activities are critical?') === 'critcount', 'WORK-20: finish date and critical count are answers, not feature cards');
ok(AN.routeAnswer('How do I set a baseline?') === null && AN.routeAnswer('Where are calendars?') === null, 'WORK-20: a how-to / where-is wording is the catalogue\'s (agentChat), never an answer route');

// ------------------------------------------------------------------ WORK-20 / 17 vocabulary on the P6 menu map
{ const r = await turn(app(), 'where is Schedule F9');
  ok(/\*\*P6 Tools > Schedule \(F9\)\*\*: here\. CPM run and F19 options\./.test(r.text) && r.opens.some(o => o.feature === 'F19'), 'P6 Schedule (F9): here, CPM run and F19 options, Open F19', r.text);
  ok(/Mode > Classic Layout puts the classic menu bar/.test(r.text) && /Source: the P6 25\.12 menu map/.test(r.text), 'names Classic Layout and the source', r.text); }
{ const r = await turn(app(), 'in P6 I would do Tools > Level; where is it here?');
  ok(/\*\*P6 Tools > Level Resources \(Shift\+F9\)\*\*: partly here\. Same levelling, different shortcut; Shift\+F9 is unbound\./.test(r.text), 'Tools > Level Resources: partly, the shortcut gap said', r.text); }
{ const r = await turn(app(), 'In P6 what does Edit > Fill Down do here?');
  ok(/Edit > Fill Down \(Ctrl\+E\)/.test(r.text) && /The P6 shortcut Ctrl\+E does something else here: Quick pin: Export report \(F47\)/.test(r.text), 'a clashing shortcut is said (Ctrl+E is Export report here)', r.text); }
{ const r = await turn(app(), 'what is TF?');
  ok(/\*\*Spider "Reserve", P6 "Total Float", MS Project "Total slack"\*\*: Total float \(TF\): late start minus early start/.test(r.text) && /Solvarium has it\./.test(r.text), 'TF: the three names and the Solvarium place', r.text); }
{ const r = await turn(app(), 'what is volume lag?');
  ok(/Spider "Volume lag"/.test(r.text) && /scales with its current duration/.test(r.text) && /Solvarium has part of it/.test(r.text) && r.opens[0].feature === 'F27', 'volume lag: kept on the Spider engine, partial; opens the glossary', r.text); }
{ const r = await turn(app(), 'In Spider what is a Phase?');
  ok(/Spider "Phase", P6 "WBS node \/ summary", MS Project "Summary task"\*\*: WBS node \(phase row\) \(field activity\.wbs\)\. Solvarium has part of it\./.test(r.text) && /Mode > SPDM Layout/.test(r.text), 'Spider Phase from the glossary F27', r.text); }
ok(PC.p6Lookup('where is Schedule F9', MENUS)[0].path === 'Tools > Schedule ...', 'p6Lookup: the F9 row first');
ok(PC.termLookup('what is volume lag', TERMS)[0].id === 'volume_lag' && PC.termLookup('what is volume', TERMS)[0].id === 'volume', 'termLookup: the longest term wins');
ok(PC.vocabText('what is it?', { rows: [], terms: [], clash: CLASH }) === null, 'vocabText: nothing found gives null (the turn goes on)');

// ------------------------------------------------------------------ WORK-14 approvals: the queue of the chat's pending cards and who decided
{ const a = app(), S = a.schedule();
  const prop = (id, dur) => S.propose({ id: 'p' + id + dur, status: 'pending', summary: 'Set duration of ' + id + ' to ' + dur + ' d', editCount: 1, edits: [{ activityId: id, activityName: id, field: 'duration', before: 1, after: dur }] });
  const p1 = prop('D', 3), p2 = prop('D', 6);
  ok(p1.impact && p1.impact.delta === 2 && p2.impact && p2.impact.delta === 5, 'impact by the engine: D 3 d -> D 4-7, M 5 -> 7 (+2); D 6 d -> D 4-10, M 10 (+5)', JSON.stringify([p1.impact, p2.impact]));
  a.state.agent.msgs = [{ role: 'agent', t: Date.UTC(2024, 6, 5, 9, 30), mode: 'rules', proposal: p1, text: '' }, { role: 'agent', t: Date.UTC(2024, 6, 5, 10, 0), mode: 'llm:openai/gpt', proposal: p2, text: '' },
    { role: 'agent', t: Date.UTC(2024, 6, 5, 11, 0), proposal: { ...p1, status: 'accepted' } }, { role: 'agent', t: Date.UTC(2024, 6, 5, 11, 5), proposal: { ...p1, status: 'pending', planOnly: true } }];
  const P = PC.pendingProposals(a.state.agent.msgs);
  ok(P.length === 2 && P[0].at === '2024-07-05 09:30' && P[1].mode === 'llm:openai/gpt' && P[0].ids.join() === 'D', 'pending: two cards (accepted and Plan cards left out), time stamp in UTC, activity ids', JSON.stringify(P));
  const auditRows = [{ seq: 1, at: Date.UTC(2024, 6, 4, 8, 0), user: 'dewi@example.test', action: 'accept', project: 'SYN', text: 'Add 1 d to A', before: '5d', after: '6d' }];
  a.auditLog = { list: () => auditRows };
  const r = await turn(a, 'show the approval queue');
  ok(/\*\*2 proposals\*\* wait for a decision/.test(r.text) && /1\. Set duration of D to 3 d · 1 edit · finish \+2 d if accepted alone · proposed 2024-07-05 09:30 UTC by Skedy \(rules\)/.test(r.text), 'queue: card 1 with impact, time and who', r.text);
  ok(/by Skedy \(openai\/gpt\)/.test(r.text) && /together they are not the sum/.test(r.text), 'queue: a model card names its model; impacts not summed', r.text);
  ok(/2024-07-04 08:00 dewi@example\.test: Add 1 d to A/.test(r.text) && /Sending a card to another person's queue is not built yet/.test(r.text), 'queue: the last decision from the log with who and when; the missing two-person step said', r.text);
  ok(r.matches[0].ids.join() === 'D' && r.opens[0].feature === 'F160', 'queue: the activities marked, the activity log opens'); }
{ const r = await turn(app(), 'which proposals are pending?');
  ok(/^No proposal is waiting for a decision in this chat\./.test(r.text), 'queue: an empty chat says so', r.text); }
{ const a = app(); a.state.agent.msgs = [{ role: 'agent', t: Date.UTC(2024, 6, 5, 9, 30), proposal: a.schedule().propose({ id: 'pz', status: 'pending', summary: 'I will add 100% to the duration of #A.', edits: [{ activityId: 'A', activityName: 'A', field: 'duration', before: 3, after: 6 }] }) }];
  const r = await turn(a, 'which proposals are pending?');
  ok(/^\*\*1 proposal\*\* waits for a decision/.test(r.text) && /1\. I will add 100% to the duration of #A · 1 edit · finish unchanged if accepted alone/.test(r.text), 'queue: one card waits; a complete activity edit moves nothing (said as unchanged)', r.text); }

// ------------------------------------------------------------------ WORK-16 the hand-over note (a draft from the open schedule, the chat and the log)
const revs = [{ label: 'Rev 1', project: mk(), startDate: '2024-07-01' }, { label: 'Rev 2', project: mk({ B: 4 }), startDate: '2024-07-01' }];
const pending = [{ summary: 'Set duration of D to 6 d', edits: 1, at: '2024-07-05 10:00', delta: 3, unit: 'd' }];
const log = [{ at: '2024-07-04T08:00:00.000Z', user: 'dewi@example.test', message: 'Set duration of B to 4 d', before: '5d', after: '7d' }];
{ const d = DC.buildDraft('handover', { revisions: revs, contract: [], pending, log }, { msg: 'write my handover for Sandra' });
  ok(d.ok, 'handover: built', d.error); const t = d.ok ? d.value.text : '';
  ok(/^# Hand-over note: SYN people\n\nFor Sandra, from \[to fill: your name\]\. Schedule Rev 2, data date 5 Jul 2024 \[1\]\./.test(t), 'handover: to Sandra, version and data date cited', t.slice(0, 200));
  ok(/- Forecast finish 7 Jul 2024 \(Handover, M\) \[2\]\./.test(t), 'handover: finish day 6 = 7 Jul 2024 (M at 7, finishDayOf)', t);
  ok(/- 4 activities: 1 complete, 1 in progress, 2 not started \[\d\]\./.test(t), 'handover: counts', t);
  ok(/Since Rev 1 \[\d\]: 1 activity with a new duration \(Pour \(B\)\)\./.test(t) && /The forecast finish moved 2 working days later since Rev 1 \[\d\]\./.test(t), 'handover: last changes B 2 -> 4 d, finish +2 wd', t);
  ok(/2024-07-04 dewi@example\.test: Set duration of B to 4 d \(5d to 7d\)/.test(t), 'handover: the accepted edit from the log with who and when', t);
  ok(/1 proposal still pending in the chat, not applied \[\d\]:\n  - Set duration of D to 6 d \(1 edit, finish \+3 d if accepted alone, proposed 2024-07-05 10:00\)/.test(t), 'handover: the pending proposal', t);
  ok(/- Handover \(M\): forecast 7 Jul 2024 \[\d\]\./.test(t) && /## Conventions in this schedule/.test(t) && /working days a week, 4 activities/.test(t), 'handover: next milestone and the calendar convention', t);
  const cites = [...new Set((t.match(/\[(\d+)\]/g) || []).map(x => +x.slice(1, -1)))], srcN = (t.split('## Sources')[1] || '').split('\n').filter(l => /^- \[\d+\]/.test(l)).length;
  ok(cites.length === srcN && cites.every(i => i >= 1 && i <= srcN), 'handover: every citation has its source line', cites + ' / ' + srcN);
  ok(/To fill: agreements, open questions, who to call\./.test(t) && /No contract dates/.test(t) && !/undefined|NaN/.test(t), 'handover: what the app cannot know is to fill; missing contract named', t); }
{ const d = DC.buildDraft('handover', { revisions: [revs[1]], contract: [], pending: [], log: [] }, { msg: 'write a hand-over note' });
  ok(d.ok && /For \[to fill: colleague taking over\]/.test(d.value.text) && /No earlier saved version/.test(d.value.text) && /No proposal is pending/.test(d.value.text) && /holds no accepted edit/.test(d.value.text), 'handover: one version, no name, nothing pending: each said plainly', d.ok ? d.value.text : d.error); }
ok(HO.handoverIntent('write my handover for Sandra') === 'handover' && DR.draftIntent('Prepare the hand-over note for Budi') === 'handover' && AN.routeAnswer('write my handover for Sandra') === 'draft', 'handover: draftIntent and the draft route take it');
ok(HO.handoverIntent('When is the handover?') === null && HO.handoverIntent('what is the handover milestone date') === null && AN.routeAnswer('When is the handover?') !== 'draft', 'handover: the Handover milestone date stays a date question');
ok(HO.handoverTo('write my handover for Sandra') === 'Sandra' && HO.handoverTo('write my handover for the client') === '' && HO.handoverTo('handover note') === '', 'handoverTo: a name, never "the"');
ok(HO.handoverDraft(null).code === 'no-facts', 'handover: no facts refused with a code');
{ const stub = { project: revs[1].project, renderVals: () => ({}), analysisCtx: () => ({ E, project: revs[1].project, meta: { name: 'SYN people', rev: 'Rev 2' }, startDate: '2024-07-01', isDemo: false }), state: { agent: { msgs: [] } } };
  const rep = await DC.draftReply(stub, 'write my handover for Sandra');
  ok(rep && rep.template === 'draft' && /^Draft: Hand-over note\./.test(rep.text) && /For Sandra/.test(rep.text) && Array.isArray(rep.opens), 'handover: the chat reply carries the note', rep && rep.text.slice(0, 120));
  ok(rep.opens.length ? /Open it in Drafts/.test(rep.text) && rep.opens[0].props.kind === 'handover' : /Copy it from this reply \(Copy, Copy MD\)/.test(rep.text) && !/Open it in Drafts/.test(rep.text), 'handover: Drafts is named only when the window lists the kind', rep.text.slice(0, 200)); }

// ------------------------------------------------------------------ WORK-13 review round: open comments (team server) and "apply Ahmad's comment"
const rows = [
  { id: 1, target: 'activity:B', author: 'Ahmad Rahman', body: 'Duration too short: extend duration by 2 days for curing', at: '2024-07-03T09:00', parentId: null },
  { id: 2, target: 'activity:D', author: 'Dewi', body: 'Check the supplier date', at: '2024-07-03T10:00', parentId: null },
  { id: 3, target: 'activity:D', author: 'Planner', body: 'Done, confirmed', at: '2024-07-03T11:00', parentId: 2 },
  { id: 4, target: 'schedule', author: 'Budi', body: 'Add the permit milestone', at: '2024-07-04T08:00', parentId: null },
];
{ const r = await turn(app(), 'what comments are still open on Civil?', { comments: async () => ({ ok: true, rows }) });
  ok(/^\*\*1 open comment\*\* on Civil \(no reply yet\), of 3 in all:\n- Ahmad Rahman, 2024-07-03, on Pour \(B\): Duration too short: extend duration by 2 days/.test(r.text), 'comments: on Civil only B (D is Supply and answered; the schedule comment is not on Civil)', r.text);
  ok(r.matches[0].ids.join() === 'B' && r.opens[0].feature === 'F74', 'comments: B marked, Team opens'); }
{ const r = await turn(app(), "apply Ahmad's duration comment", { comments: async () => ({ ok: true, rows }) });
  ok(r.proposal && r.proposal.edits.length === 1 && r.proposal.edits[0].activityId === 'B' && /The comment of Ahmad Rahman on B: /.test(r.text), 'apply: Ahmad\'s comment on B becomes one proposal on B (Accept applies it)', r.text);
  ok(r.proposal.status === 'pending' && r.proposal.edits[0].after === 4 && r.proposal.impact && r.proposal.impact.delta === 0, 'apply: pending, B 2 -> 4 d; impact 0: B is in progress and the engine schedules its remaining 1 d (original duration only)', JSON.stringify(r.proposal.impact)); }
{ const r = await turn(app(), 'what comments are still open?', { comments: async () => ({ ok: false, status: 0, error: 'Failed to fetch' }) });
  ok(/did not answer: Failed to fetch\. Nothing is listed, so nothing is claimed to be open\./.test(r.text) && /answer these comments/.test(r.text), 'comments: no server -> the reason and the offline path, no fake list', r.text); }

// ------------------------------------------------------------------ WORK-12 share a read-only view; notes back as proposals
{ const r = await turn(app(), 'share rev 08 with the client for review');
  ok(/\*\*Publish \(F65\)\*\* makes a read-only copy/.test(r.text) && /Without one, there is no link: send the file\./.test(r.text) && r.opens[0].feature === 'F65', 'share: the Publish path, a link only with a hosting target (said), opens F65', r.text); }
{ const notes = { D: [{ text: 'Extend duration by 2 days, the supplier needs longer', by: 'Client QS', at: '2024-07-03' }], M: [{ text: 'Fine', by: 'Client QS', at: '2024-07-03' }], Z9: [{ text: 'old id', by: 'Client QS', at: '2024-07-02' }] };
  const r = await turn(app(mk({ ext: { F65: { notes } } })), 'summarise the review notes');
  ok(/^\*\*3 review notes\*\* on 2 activities from Client QS:/.test(r.text) && /- Order steel \(D\), Client QS, 2024-07-03: Extend duration by 2 days/.test(r.text), 'notes: counted, by reviewer, per activity', r.text);
  ok(r.proposal && r.proposal.edits[0].activityId === 'D' && /1 note states a change the rules can apply\. The note of Client QS on D/.test(r.text), 'notes: the duration note on D is a proposal', r.text);
  const a = app(mk({ ext: { F65: { notes } } })), r2 = await turn(a, 'summarise the review notes'), t = a.agentPush(r2);
  ok(a.project.activities.find(x => x.id === 'D').dur === 1, 'notes: nothing changes before Accept');
  await a.agentDecide(t, true);
  ok(a.project.activities.find(x => x.id === 'D').dur === 3 && a.state.agent.msgs.find(m => m.t === t).proposal.status === 'accepted', 'notes: Accept (the usual agentDecide path) sets D to 3 d', JSON.stringify(a.project.activities.find(x => x.id === 'D')));
  const q = await turn(a, 'show the approval queue');
  ok(/^No proposal is waiting for a decision in this chat\./.test(q.text), 'queue: the accepted card left the queue', q.text); }
{ const r = await turn(app(), 'summarise the review notes');
  ok(/^No review notes are on this schedule yet\. Notes come back through Publish \(F65\), Notes back/.test(r.text) && !r.proposal, 'notes: none yet -> the path that brings them back', r.text); }

// ------------------------------------------------------------------ WORK-18 a Spider file: does it match Spider?
{ const r = await turn(app(), 'does it match Spider?');
  ok(/^The open schedule has no Spider source/.test(r.text) && /Projects, Open file/.test(r.text) && r.opens[0].feature === 'F45', 'spider: a day-grid schedule says there is nothing Spider calculated', r.text); }
{ const t = PC.spiderText({ name: 'SYN road', cpm: { state: 'failed', tolH: 0.5, rows: [{ code: 'A1', ok: true, misses: [] }, { code: 'A2', ok: false, misses: [{ f: 'EF', d: 8, kind: 'date' }] }], activities: [1, 2], pct: 50,
    project: [{ f: 'finish', ok: false, live: Date.UTC(2025, 0, 10, 17), exp: Date.UTC(2025, 0, 11, 1), d: 8 }], warnings: ['link A1->A2: volume lag but A1 has no VolPlan/DurPlan, lag=0'] },
    rsc: { state: 'passed', activities: [2, 2], project: [{ f: 'finish', live: Date.UTC(2025, 0, 11, 1), exp: Date.UTC(2025, 0, 11, 1) }], options: { field: 'alapFinish', direction: 'asc' } }, only: { list: [{ label: 'Switch / trigger', count: 2 }] }, warnings: ['link A1->A2: volume lag but A1 has no VolPlan/DurPlan, lag=0'] });
  ok(/Without levelling: does not match; 1 of 2 activities within the tolerance \(50 %\)\./.test(t) && /Project finish: Solvarium 2025-01-10 17:00, Spider 2025-01-11 01:00 \(8 h apart\)\./.test(t), 'spiderText: CPM verdict and the finish against the stored one', t);
  ok(/With resource levelling \(RCS\): matches; 2 of 2 activities, finish Solvarium 2025-01-11 01:00 against Spider 2025-01-11 01:00 \(priority alapFinish asc\)\./.test(t) && /First differences: A2 EF 8 h\./.test(t), 'spiderText: the RCS finish against the stored one, first differences', t);
  ok(/Carried, not scheduled \(kept and written back on export\): Switch \/ trigger\./.test(t) && /Import notes \(1\): link A1->A2: volume lag/.test(t), 'spiderText: what did not carry into the schedule, import notes', t); }

// ------------------------------------------------------------------ pins of wave-1 workflows
// UPDATE-07 (WF-T03): the critical path change between two updates (as test-answers.mjs: D joins, B leaves)
{ const rv = [{ key: 'u1', label: 'Update 1', project: mk({ B: 4 }), startDate: '2024-07-01' }, { key: 'u2', label: 'Update 2', project: mk({ D: 6 }), startDate: '2024-07-01' }];
  const r = await PA.answerTurn(app(mk({ D: 6 })), 'Did the critical path change since the last update?', { revs: rv });
  ok(r && r.key === 'cpchange' && /Joined the critical path: Order steel/.test(r.reply.text) && /Left the critical path \(done or float gained\): Pour/.test(r.reply.text), 'UPDATE-07 pinned: D joined, B left the critical path', r && r.reply.text); }
// WORK-05 (WF-T02): a letter read as context: its date, the 14-day time limit counted from it, the clause and the activity it names
{ const letter = new TextEncoder().encode('Date: 3 July 2024\nSubject: Late steel\nUnder Clause 20.1 you shall submit the impacted programme within fourteen (14) days of this letter. The Order steel delivery is late.\n');
  const ref = (await CR.readContextFile(letter, 'letter.txt')).ref;
  const r = await CA.contextChatTurn(app(), { msg: 'what does this letter ask?', refs: [ref], events: [] });
  ok(ref.kind === 'document' && r && /3 Jul|2024-07-03|03\/07\/2024/.test(r.reply.text) && /17\/07\/2024|2024-07-17|17 Jul/.test(r.reply.text) && /20\.1/.test(r.reply.text), 'WORK-05 pinned: letter date, due date 14 days later (17 Jul 2024), clause 20.1', ref.kind + ' / ' + (r && r.reply.text)); }
// WORK-06 (WF-T01): a second schedule someone sent is compared, older data date first, as a later update of the same project when the ids overlap
ok(CD.compareRoute({ active: { project: { id: 7 } }, match: { projectId: 7 } }) === 'update' && CD.compareRoute({ active: null, match: null }) === 'apart', 'WORK-06 pinned: same project -> saved as its update, else compared apart');
ok(CD.byDataDate({ name: 'b', dataDate: '2024-08-01' }, { name: 'a', dataDate: '2024-07-01' }).map(x => x.name).join() === 'a,b' && CD.DEFAULT_Q === 'What changed since last update?', 'WORK-06 pinned: older data date first; the default question is the period update');
{ const rv = [{ key: 'r1', label: 'Rev 1', project: mk(), startDate: '2024-07-01' }, { key: 'r2', label: 'Rev 2', project: mk({ B: 4 }), startDate: '2024-07-01' }];
  const r = await PA.answerTurn(app(mk({ B: 4 })), CD.DEFAULT_Q, { revs: rv });
  ok(r && r.key === 'changed' && /Rev 1/.test(r.reply.text) && /Rev 2/.test(r.reply.text) && /\b2\b/.test(r.reply.text), 'WORK-06 pinned: the compare answer is the period update Rev 1 -> Rev 2', r && r.reply.text); }

console.log('wf-people: ' + n + ' checks passed');
