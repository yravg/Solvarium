// WF-T11 contract notices, key dates and claims from the chat (agent/claims.js, agent/claimsApp.js, analysis/drafts/claimPack.js). Synthetic
// files only, built here: contract conditions (text and PDF), a letter. Hand counts on the construction demo (day 0 = Mon 01/07/2024, Mon to Fri):
//   forecast: A14 Steel frame A 09/09/2024, A17 Roof covering 27/09/2024, A30 Handover 06/11/2024 (the closing milestone reads the day of
//   A29, util/finishDay.js; makespan 93 wd), all total float 0.
//   Key Date 1 Steel frame A by 30/08/2024 -> 2,3,4,5,6,9 Sep = +6 wd late; Milestone 2 Roof covering by 04/10/2024 -> 30 Sep..4 Oct = −5 wd;
//   Taking-Over by 30/10/2024 -> 31 Oct, 1, 4, 5, 6 Nov = +5 wd late (and the Data tab deadline 88 wd is 30/10/2024 too: 93 - 88 = 5).
//   Notices, 28 calendar days, detailed claim 42, time-barred; today 05/08/2024: EV-01 08/07 -> due 05/08 (today), claim 19/08;
//   EV-02 10/07 -> due 07/08 (in 2 days); EV-03 12/08 -> due 09/09 (35 days: later); N-01 01/07 -> due 29/07, not served: time-barred.
//   LDs GBP 15,000 per day capped at 500,000: 5 wd late = 75,000. Crash (Data tab, critical only, cheapest first): A24 1,500 x2, A4 1,800 x2,
//   A29 2,000 x1 -> after 5 steps 0 wd late, crash cost 3,000 + 3,600 + 2,000 = 8,600 < 75,000.
//   Prolongation at the Data tab time-related cost 8,500 per wd: EV-01 (A3 critical, 5 wd fragnet) 5 wd = 42,500; EV-03 (A5 float 4, 6 wd) 2 wd =
//   17,000; EV-02 contractor risk left out; total 7 wd, 59,500. Per calendar day: 5 wd from 06/11 (Wed) end 13/11 = 7 calendar days.
//   Concurrency: EV-01 employer 08/07..12/07 (5 wd) on A3, EV-02 contractor 10/07..12/07 (3 wd) on A14: overlap 10/07 to 12/07, 3 wd, both critical.
// Usage: node scripts/test-claims-chat.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { readContextFile, docFacts } from '../src/agent/contextRead.js';
import * as C from '../src/agent/claims.ts';
import { claimsReply, ctPatch, claimPackInputs } from '../src/agent/claimsApp.ts';
import { toEvent } from '../src/agent/delayEvents.ts';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { buildDraft } from '../src/agent/draftChat.ts';
import { periodsFor } from '../src/analysis/contract/notices.ts';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear() };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const enc = (s) => new TextEncoder().encode(s);
const START = '2024-07-01', P0 = E.datasets.construction();

const contract = ['Conditions of Contract (synthetic sample)', 'Date: 3 June 2024',
  'Clause 20.1 Notice of claims. The Contractor shall give notice to the Engineer within 28 days of becoming aware of the event.',
  'If the Contractor fails to give notice within 28 days, the Time for Completion shall not be extended and the Contractor shall not be entitled to additional payment.',
  'Within 42 days of becoming aware of the event the Contractor shall send a fully detailed claim.',
  'Clause 8.2 Key dates.', 'Key Date 1: Steel frame A complete by 30/08/2024.', 'Milestone 2: Roof covering complete by 4 October 2024.',
  'Taking-Over of the Works shall be achieved by 30/10/2024 (Clause 10.1).',
  'Clause 8.7 Delay damages for the Works: GBP 15,000 per day, capped at GBP 500,000.'].join('\n');
const rC = await readContextFile(enc(contract), 'conditions-sample.txt');
ok(rC.ok && rC.ref.kind === 'document', 'the synthetic contract reads as a document');

console.log('routes');
for (const [q, k] of [['Which notices are due or time-barred this week?', 'notices'], ['what notices are due this week?', 'notices'], ['Check the schedule against the contract key dates', 'keydates'],
  ['Build the chronology for EV-01', 'chronology'], ['Is there concurrency in window 2?', 'concurrency'], ['Should we accelerate or pay the LDs?', 'accelld'],
  ['What is the prolongation cost of EV-01..EV-03?', 'prolong'], ["Review the other side's EoT claim schedule", 'claimreview'], ['Open the notices', null], ['Show critical path', null],
  ['The PM forwarded a site instruction letter with the update. How many days can we claim and by when do we have to notify?', 'claimdays'],
  ['What is the notice deadline for that one?', 'claimdays'],
  ['Which activities become critical then?', 'critthen'],
  ["Keep the delay event log current: which new events are in this week's letters, site instructions and minutes?", 'weekevents'],
  ['Add the first one to the log.', 'weekevents'],
  ['What is the deadline for the first one?', 'notices'],
  ['Add the reservation of rights paragraph.', 'rights'],
  ['What is the net time entitlement?', 'concurrency'],
  ['What is the break-even?', 'accelld']]) ok(C.claimRoute(q) === k, `"${q}" -> ${k}`);

console.log('readers');
const per = C.periodsFromDoc(rC.ref);
ok(per.delayDays === 28 && per.claimDays === 42 && per.unit === 'calendar' && per.timeBar === true, 'notice 28 calendar days, detailed claim 42, time bar (the "shall not be entitled" sentence)');
ok(per.cites[0].clause === null && per.cites.some(c => c.what === 'time bar'), 'cites: the notice sentence and the time-bar sentence');
const said = C.periodsFromDoc({ name: 'msg', text: 'the notice period is 14 working days', facts: docFacts('the notice period is 14 working days') });
ok(said.delayDays === 14 && said.unit === 'working' && !said.timeBar, 'a message "the notice period is 14 working days" is read too');
ok(C.periodsFromDoc({ name: 'x', text: 'nothing', facts: docFacts('nothing') }) === null, 'no period stated: null');
const keys = C.keyDatesFromDoc(rC.ref);
ok(keys.map(k => k.name + '@' + k.iso).join(' | ') === 'Key Date 1: Steel frame A complete@2024-08-30 | Milestone 2: Roof covering complete@2024-10-04 | Taking-Over of the Works@2024-10-30', 'three key dates, the letter date line left out');
ok(keys[2].clause === '10.1', 'Taking-Over cites clause 10.1');
ok(C.matchKey(keys[0].name, P0).id === 'A14' && C.matchKey(keys[1].name, P0).id === 'A17' && C.matchKey(keys[2].name, P0) === null, 'matched: Steel frame A (not B) = A14, Roof covering = A17; Taking-Over names no activity');
const ld = C.rateIn(rC.ref.text, 'ld'), cap = C.capIn(rC.ref.text);
ok(ld.amount === 15000 && ld.cur === 'GBP' && ld.per === 'day' && cap.amount === 500000, 'LD GBP 15,000 per day, cap 500,000');
ok(C.rateIn('time-related cost £12,500/day', 'prolong').amount === 12500 && C.rateIn('time-related cost £12,500/day', 'prolong').cur === 'GBP', 'a message rate "£12,500/day"');
ok(C.rateIn('the LD rate is 15000 per day', 'prolong') === null, 'a rate without its kind word is not read as another kind');
ok(C.horizonOf('due this week') === 7 && C.horizonOf('in the next 14 days') === 14 && C.horizonOf('this month') === 30, 'horizons: week 7, next 14 days, month 30');

console.log('the app: delay events, contract record');
const P = { ...P0, ext: { F189: { agreement: { form: '' }, milestones: [], noticeEvents: [{ id: 'N-01', label: 'Instruction to resequence', date: '2024-07-01' }], noticeServed: {}, ld: {}, noticePeriods: {}, scheduleReq: {}, exhibits: [] } } };
const ev = (id, tag, title, days, before, date, extra = {}) => ({ ...toEvent({ source: 'typed', title, quote: title, quotes: [], page: null, date: { iso: date, text: date, from: 'text' }, acts: [{ id: before, name: '' }], dur: { n: days }, wd: days, uncertain: [] }, id, P0, START), tag, from: null, source: '', ...extra });
const events = [ev('EV-01', 'employer', 'Late access to zone B', 5, 'A3', '2024-07-08', { from: { file: 'letter-zone-b.pdf', page: 1, quote: 'Access to zone B was delayed by 5 working days.' }, attachments: [{ name: 'photo-zone-b.jpg', size: 1000 }] }),
  ev('EV-02', 'contractor', 'Late steel delivery', 3, 'A14', '2024-07-10'), ev('EV-03', 'neutral', 'Exceptional rainfall', 6, 'A5', '2024-08-12')];
ok(events[0].fragnet.acts[0].dur === 5 && events[0].fragnet.ties.map(t => t.to).includes('A3'), 'EV-01 fragnet 5 wd before A3');
const host = { E, project: P, state: { startDate: START } };
const said2 = [];
const app = { E, project: P, state: { startDate: START, datasetKey: 'construction', agent: { msgs: [] } }, schedule: () => scheduleApi(host),
  analysisCtx: () => ({ E, isDemo: true, meta: { name: 'Demo', rev: 'Demo rev' }, project: app.project, startDate: START }), renderVals: () => ({}),
  wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...this.project.ext, [id]: data } }; this.commits = [...(this.commits || []), label]; return { ok: true }; },
  setState(fn) { Object.assign(this.state, fn(this.state)); }, agentPush: (m) => said2.push(m) };
const { tiaStoreFor } = await import('../src/analysis/forensics/stores.ts');
ok(tiaStoreFor(app.analysisCtx()).saveEvents(events), 'three events in the demo log');
const today = '2024-08-05';

console.log('CLAIMS-04 notices due / time-barred');
const n0 = await claimsReply(app, 'notices', 'Which notices are due or time-barred this week?', { today });
ok(/No notice period is known/.test(n0.text) && !n0.proposal, 'no contract and no periods: says so, asks for them, no deadline invented');
const n1 = await claimsReply(app, 'notices', 'Which notices are due or time-barred this week?', { today, refs: [rC.ref] });
ok(/notice within \*\*28 calendar days\*\* of the event, detailed claim within 42 calendar days, \*\*time-barred\*\* if late/.test(n1.text) && /Source: notice: conditions-sample\.txt/.test(n1.text), 'basis: 28 / 42 calendar days, time bar, cited to the contract file');
ok(/\*\*Time-barred\*\* \(1\)\n- \*\*N-01 Instruction to resequence\*\*: event 01\/07\/2024 → notice due \*\*29\/07\/2024\*\*/.test(n1.text), 'N-01: due 29/07/2024, not served: time-barred');
ok(/\*\*Due within 7 days\*\* \(2\)\n- \*\*EV-01 Late access to zone B\*\*: event 08\/07\/2024 → notice due \*\*05\/08\/2024\*\*, detailed claim due 19\/08\/2024 \(today\)/.test(n1.text), 'EV-01 due today (05/08), claim 19/08');
ok(/EV-02 Late steel delivery\*\*: event 10\/07\/2024 → notice due \*\*07\/08\/2024\*\*[^\n]*\(in 2 calendar days\)/.test(n1.text), 'EV-02 due 07/08, in 2 days');
ok(/\*\*Later\*\* \(1\)\n- \*\*EV-03 Exceptional rainfall\*\*: event 12\/08\/2024 → notice due \*\*09\/09\/2024\*\*/.test(n1.text), 'EV-03 later (09/09)');
ok(/Event source: letter-zone-b\.pdf p\. 1: "Access to zone B/.test(n1.text), 'each event names its source (file, page, sentence)');
ok(n1.proposal && n1.proposal.action.kind === 'ct_patch' && n1.proposal.action.patch.noticePeriods.delayNoticeDays === 28 && n1.proposal.action.patch.noticePeriods.unit === 'calendar', 'proposal: record the periods read from the contract (Accept)');
const letter = ['Date: 29 July 2024', 'Subject: Late access to zone C', 'Access to zone C was delayed on 22/07/2024 by the Employer.'].join('\n');
const rL = await readContextFile(enc(letter), 'letter-zone-c.txt');
const n2 = await claimsReply(app, 'notices', 'which notices are due this week? we served notice for EV-02 on 06/08/2024', { today, refs: [rC.ref, rL.ref] });
const pt = n2.proposal.action.patch;
ok(pt.noticeEvents.length === 1 && pt.noticeEvents[0].id === 'N-02' && pt.noticeEvents[0].date === '2024-07-22' && pt.noticeServed['EV-02'] === '2024-08-06', 'letter event -> notice entry N-02 (22/07/2024); "served notice for EV-02 on 06/08/2024" -> served date');
ok(/\*\*Served in time\*\* \(1\)\n- \*\*EV-02/.test(n2.text) && /N-02 Late access to zone C \(not recorded yet\)\*\*: event 22\/07\/2024 → notice due \*\*19\/08\/2024\*\*/.test(n2.text), 'EV-02 served in time; N-02 shown with its due date 19/08/2024');
ok(n2.proposal.edits.length === 3 && /Record 3 changes in Contract · Notices/.test(n2.text), 'one card with the three changes');
console.log('Accept');
const set = (st) => { app._status = st; }, say = (t, w) => said2.push({ text: t, warn: w });
ctPatch(app, n2.proposal.action, set, say);
const ct = app.project.ext.F189;
ok(app._status === 'accepted' && ct.noticePeriods.delayNoticeDays === 28 && ct.noticeEvents.map(e => e.id).join() === 'N-01,N-02' && ct.noticeServed['EV-02'] === '2024-08-06' && app.commits.length === 1, 'Accept: one write of the Contract record (periods, N-02, served date)');
ok(periodsFor(null, ct.noticePeriods).unit === 'calendar' && periodsFor({ unit: 'week' }, { delayNoticeDays: 10, unit: 'working' }).unit === 'working', 'periodsFor: the unit read from the text wins over the form');
const n3 = await claimsReply(app, 'notices', 'what notices are due this week?', { today });
ok(/Source: Contract · Agreement, periods typed in Contract from conditions-sample\.txt/.test(n3.text) && !n3.proposal, 'after Accept: the periods come from the Contract record; nothing more to propose');

console.log('PLAN-17 key dates');
const k1 = await claimsReply(app, 'keydates', 'Check the schedule against the contract key dates', { refs: [rC.ref] });
ok(/\| Key Date 1: Steel frame A complete \| 30\/08\/2024 \| A14 Steel frame A \| 09\/09\/2024 \| \+6 \| 0 \| late \|/.test(k1.text), 'Key Date 1: A14 forecast 09/09/2024, +6 wd, late');
ok(/\| Milestone 2: Roof covering complete \| 04\/10\/2024 \| A17 Roof covering \| 27\/09\/2024 \| −5 \| 0 \| on time \|/.test(k1.text), 'Milestone 2: A17 27/09/2024, −5 wd, on time');
ok(/\| Taking-Over of the Works \| 30\/10\/2024 \| A30 Handover \| 06\/11\/2024 \| \+5 \| 0 \| late \| conditions-sample\.txt, clause 10\.1: [^|]*\(the whole works: matched to the finish activity\) \|/.test(k1.text), 'Taking-Over: the finish A30 06/11/2024, +5 wd late, clause 10.1');
ok(/3 key dates, 2 late, 0 not matched/.test(k1.text) && k1.matches[0].ids.join() === 'A14,A30', 'headline counts; late ids marked');
ok(k1.proposal.action.patch.milestones.map(m => m.id + ':' + m.type + ':' + m.activityId).join() === 'KD-01:key date:A14,KD-02:key date:A17,KD-03:completion:A30', 'proposal: record KD-01..KD-03 in Contract · Milestones');
ctPatch(app, k1.proposal.action, set, say);
const k2 = await claimsReply(app, 'keydates', 'are we meeting the contract milestones?', {});
ok(/Contract · Milestones \(F189\) KD-01/.test(k2.text) && !k2.proposal && /3 key dates, 2 late/.test(k2.text), 'after Accept: the key dates come from the Contract record, no new card');

const { contextChatTurn } = await import('../src/agent/contextAnswer.ts');
const g1 = await contextChatTurn(app, { msg: 'Check the schedule against the contract key dates', refs: [rC.ref] });
ok(g1 && g1.tool === 'q' && /\| Taking-Over of the Works \| 30\/10\/2024 \| A30 Handover \|/.test(g1.reply.text), 'chat with the contract attached (agent/contextAnswer.js): the key-date answer, read-only tool');
ok((await contextChatTurn(app, { msg: 'draft the claim chronology for EV-01', refs: [rC.ref] })) === null, 'a draft asked with the contract attached stays the draft route\'s');
console.log('CLAIMS-13 accelerate or pay LDs');
const a1 = await claimsReply(app, 'accelld', 'Should we accelerate or pay the LDs?', { refs: [rC.ref] });
ok(/Forecast completion \*\*06\/11\/2024\*\* \(engine CPM\) against the completion date \*\*30\/10\/2024\*\* \(conditions-sample\.txt/.test(a1.text) && /\*\*5 working days late\*\*/.test(a1.text), '5 wd late against Taking-Over 30/10/2024 from the contract');
ok(/LD rate GBP 15,000 per working day \(conditions-sample\.txt: "Clause 8\.7 Delay damages[^\n]*\), capped at GBP 500,000 \(conditions-sample\.txt[^\n]*: LD exposure \*\*GBP 75,000\*\* = 5 wd × GBP 15,000, under the cap\./.test(a1.text), 'LD exposure GBP 75,000 (5 x 15,000), cap from the contract');
ok(/\| 5 \| A29 Test & commissioning by 1 wd \| 0 \| GBP 8,600 \| GBP 0 \| GBP 8,600 \|/.test(a1.text) && /\| 1 \| A24 Plastering & linings by 1 wd \| 4 \| GBP 1,500 \| GBP 60,000 \| GBP 61,500 \|/.test(a1.text) && !/\| 6 \|/.test(a1.text), 'crash steps: A24 first (4 wd late, 61,500), step 5 at 0 wd late for 8,600, no step past on time');
ok(/\*\*Cheaper path: accelerate to step 5\*\* \(0 wd late\): crash GBP 8,600 \+ LDs GBP 0 = \*\*GBP 8,600\*\*, against \*\*GBP 75,000\*\*/.test(a1.text), 'cheaper path: accelerate, 8,600 against 75,000');
const a4 = await claimsReply(app, 'accelld', 'accelerate or pay LDs? the LD rate is GBP 15,000 per day, capped at GBP 50,000', { refs: [rC.ref] });
ok(/LD rate GBP 15,000 per working day \(your message\), capped at GBP 50,000 \(your message\): LD exposure \*\*GBP 50,000\*\* = 5 wd × GBP 15,000, held at the cap\./.test(a4.text), 'the message wins over the contract; a cap below 5 x 15,000 holds the exposure at 50,000');
const a2 = await claimsReply({ ...app, project: { ...app.project, penaltyPerDay: 0, deadlineWd: 88, ext: {} } }, 'accelld', 'accelerate or pay the LDs?', {});
ok(/Missing: the LD rate \(per day\)/.test(a2.text) && /\(Data tab: deadline 88 wd\): \*\*5 working days late\*\*/.test(a2.text) && !/LD exposure/.test(a2.text), 'no LD rate anywhere: asks for it, no exposure invented (deadline 88 wd from the Data tab: 93 - 88 = 5 wd late)');
const a3 = await claimsReply({ ...app, project: { ...app.project, ext: {} } }, 'accelld', 'accelerate or pay the LDs?', {});
ok(/\(Data tab: deadline 105 wd\): \*\*0 working days late\*\*/.test(a3.text) && /nothing to recover, no LDs/.test(a3.text), 'the demo as it is (93 wd against 105): on time, nothing to recover');

console.log('CLAIMS-08 prolongation');
const p1 = await claimsReply(app, 'prolong', 'What is the prolongation cost of EV-01..EV-03?', {});
ok(/\| EV-01 Late access to zone B \| 5 \| TIA MIP 3\.6 into open schedule \| £ 8,500 per working day \| \*\*£ 42,500\*\* \|/.test(p1.text), 'EV-01: 5 wd (TIA) x 8,500 = 42,500');
ok(/\| EV-03 Exceptional rainfall \| 2 \| TIA MIP 3\.6 into open schedule \| £ 8,500 per working day \| \*\*£ 17,000\*\* \|/.test(p1.text) && /\| \*\*Total\*\* \| 7 \|[^\n]*\*\*£ 59,500\*\* \|/.test(p1.text), 'EV-03: 2 wd (float 4 absorbs 4) = 17,000; total 7 wd, 59,500');
ok(/Left out: EV-02 \(contractor risk: no time-related cost\)/.test(p1.text) && /Data tab: time-related cost per working day/.test(p1.text), 'EV-02 left out with its reason; rate sourced to the Data tab');
const p2 = await claimsReply(app, 'prolong', 'prolongation cost of EV-01 at a time-related cost of GBP 12,000 per calendar day', {});
ok(/\| EV-01 Late access to zone B \| 5 \| [^|]+\| 7 \| GBP 12,000 per calendar day \| \*\*GBP 84,000\*\* \|/.test(p2.text), 'per calendar day: 5 wd from 06/11 ends 13/11 = 7 calendar days x 12,000 = 84,000');
const p3 = await claimsReply({ ...app, project: { ...app.project, dayCost: 0 } }, 'prolong', 'prolongation cost of the EoT days?', {});
ok(/the daily time-related cost is not/.test(p3.text) && /- EV-01 Late access to zone B: 5 wd/.test(p3.text), 'no rate: lists the days and asks for the daily rate');

console.log('CLAIMS-09 concurrency');
const c1 = await claimsReply(app, 'concurrency', 'Is there concurrency?', { revs: [] });
ok(/EV-01 Late access to zone B \(employer, 08\/07\/2024 to 12\/07\/2024, 5 wd, holds up A3 \(critical\)\) overlaps EV-02 Late steel delivery \(contractor, 10\/07\/2024 to 12\/07\/2024, 3 wd, holds up A14 \(critical\)\): \*\*10\/07\/2024 to 12\/07\/2024, 3 wd\*\*; both hold up critical activities/.test(c1.text), 'EV-01 x EV-02 overlap 10/07 to 12/07, 3 wd, both critical');
ok(/not a finding/.test(c1.text) && /untagged \(neutral\): 1/.test(c1.text), 'stated as a reading for review; the neutral event counted');

console.log('CLAIMS-20 chronology and evidence pack');
const h1 = await claimsReply(app, 'chronology', 'Build the chronology for EV-01', { revs: [] });
ok(/\| 08\/07\/2024 \| EV-01 Late access to zone B: the event \(employer risk\) \| letter-zone-b\.pdf \(p\. 1\): "Access to zone B/.test(h1.text), 'the event row cites its record');
ok(/\| 05\/08\/2024 \| EV-01: notice due \| Contract · Notices/.test(h1.text) && /\| 19\/08\/2024 \| EV-01: detailed claim due/.test(h1.text) && !/EV-02/.test(h1.text.split('**Evidence')[0]), 'notice and claim due dates; only EV-01 rows');
ok(/E2 letter-zone-b\.pdf \(p\. 1\) \(event record\) · EV-01/.test(h1.text) && /E3 photo-zone-b\.jpg \(name only: the file is not stored\)/.test(h1.text) && /E4 Time impact analysis of EV-01: completion \+5 wd/.test(h1.text), 'index: record, attachment (name only), TIA +5 wd');
ok(h1.opens[0].feature === 'F198' && h1.opens[0].props.kind === 'claim-pack' && h1.opens[0].props.eventId === 'EV-01', 'Open chip: Drafts, claim pack for EV-01');
const pack = await claimPackInputs(app, [{ label: 'Demo rev', project: app.project, startDate: START }]);
const d = buildDraft('claim-pack', { revisions: [{ label: 'Demo rev', project: app.project, startDate: START }], contract: [], events, pack }, { eventId: 'EV-01' });
ok(d.ok && /# [^\n]*claim chronology and evidence pack, EV-01/.test(d.value.text) && /\| 8 Jul 2024 \| EV-01 Late access to zone B: the event/.test(d.value.text) && /EV-01: completion \+5 working days into Demo rev \[\d\]/.test(d.value.text), 'the Drafts claim pack: chronology, TIA effect cited');
ok(d.value.eventId === 'EV-01' && d.value.formats.join() === 'docx,pdf', 'draft kind claim-pack, Word / PDF');

console.log('CLAIMS-11 their claim schedule');
const theirs = JSON.parse(JSON.stringify(P0)); // their claim: fragnet F1 before A3, plus edits beyond it
const at = (id) => theirs.activities.find(a => a.id === id);
theirs.activities.splice(2, 0, { id: 'F1', name: 'Late access fragnet', dur: 5, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {} });
at('A3').preds = [{ id: 'F1', type: 'FS', lag: 0 }];
at('A24').dur = 5; at('A16').preds = at('A16').preds.filter(l => l.id !== 'A15'); at('A28').preds.push({ id: 'A27', type: 'FS', lag: 0 });
const T = { ...theirs, calendars: P0.calendars };
const revs = [{ key: 'a', label: 'Rev 03 accepted', project: P0, startDate: START }, { key: 'b', label: 'Claim rev', project: T, startDate: START }];
const r1 = await claimsReply(app, 'claimreview', "Review the other side's EoT claim schedule", { revs });
ok(/Added activities \(the claimed fragnet, expected in a claim\): F1/.test(r1.text), 'the fragnet F1 is listed as expected');
ok(!/A2 → A3/.test(r1.text.split('**Questionable')[1] || ''), 'the A2 → A3 link the fragnet replaces is not questioned');
ok(/Link A15 → A16 \([^)]*\) is deleted/.test(r1.text) && /A24 Plastering & linings: original duration 7 d → 5 d/.test(r1.text) && /Link A27 → A28 [^\n]*new between existing activities/.test(r1.text), 'questioned: A15 → A16 deleted, A24 7 → 5 d, A27 → A28 added');
ok(/\*\*duration shortened\*\*/.test(r1.text) && /\*\*logic removed\*\*/.test(r1.text) && /Forensics · Compare \(analysis\/forensics\/diff\.ts diffRevisions, MIP 3\.3\) and the default DCMA checks/.test(r1.text), 'grouped by kind; Compare and DCMA cited');
const r0 = await claimsReply(app, 'claimreview', 'review their claim schedule', { revs: revs.slice(0, 1) });
ok(/needs two versions/.test(r0.text) && /Import their \.xer as a version/.test(r0.text), 'one version: says how to bring in their schedule');

console.log('open schedule, no letter (CLAIMS-01, 02, 03, 04, 05, 09, 13 follow-ups)');
function openApp(project = E.datasets.construction()) {
  const host = { E, project, state: { startDate: START } };
  return { E, project, state: { startDate: START, datasetKey: 'construction', agent: { msgs: [] } }, schedule: () => scheduleApi({ ...host, project }),
    analysisCtx: () => ({ E, isDemo: false, meta: { name: 'Open sample', rev: 'open schedule' }, project, startDate: START }), renderVals: () => ({}),
    wsSetExt() { return { ok: true }; }, setState(fn) { Object.assign(this.state, fn(this.state)); }, agentPush() {} };
}
const bare = openApp();
const noLetter = { revs: [] };
const q1 = await claimsReply(bare, 'claimdays', 'The PM forwarded a site instruction letter with the update. How many days can we claim and by when do we have to notify?', noLetter);
ok(/^\*\*EoT/.test(q1.text) && /0 working days/.test(q1.text) && /notice/i.test(q1.text) && /06\/11\/2024/.test(q1.text) && /93 working days/.test(q1.text) && /one missing piece/.test(q1.text) && !/I can query the schedule/.test(q1.text), 'CLAIMS-01: 0 wd from an empty log, finish 06/11/2024 (93 wd), letter is the missing piece');
const q1b = await claimsReply(bare, 'claimdays', 'What is the notice deadline for that one?', noLetter);
ok(/due by 06\/11\/2024/.test(q1b.text) && /one missing piece/.test(q1b.text) && !/I can query the schedule/.test(q1b.text), 'CLAIMS-01 follow-up: notice deadline not dated; schedule finish due by 06/11/2024');
const q2 = await claimsReply(bare, 'critthen', 'Which activities become critical then?', noLetter);
ok(/^\*\*/.test(q2.text) && /15 activities/.test(q2.text) && /float 0/.test(q2.text) && /critical/i.test(q2.text) && /activit/i.test(q2.text) && /one missing piece/.test(q2.text), 'CLAIMS-02 follow-up: 15 activities already critical (float 0); the held-up activity is the missing piece');
const q3 = await claimsReply(bare, 'weekevents', "Keep the delay event log current: which new events are in this week's letters, site instructions and minutes?", noLetter);
ok(/^\*\*/.test(q3.text) && /event/i.test(q3.text) && /0 new events/.test(q3.text) && /one missing piece/.test(q3.text), 'CLAIMS-03: 0 new events, letters are the missing piece');
const q3b = await claimsReply(bare, 'weekevents', 'Add the first one to the log.', noLetter);
ok(/^\*\*Add/.test(q3b.text) && /Accept/.test(q3b.text) && /log/i.test(q3b.text) && /event/i.test(q3b.text) && !q3b.proposal, 'CLAIMS-03 follow-up: no first event, Accept is not offered');
const q4 = await claimsReply(bare, 'notices', 'What is the deadline for the first one?', { ...noLetter, today });
ok(/^\*\*Deadline/.test(q4.text) && /notice/i.test(q4.text) && /due by 06\/11\/2024/.test(q4.text) && /one missing piece/.test(q4.text), 'CLAIMS-04 follow-up: no dated notice; finish due by 06/11/2024');
const q5 = await claimsReply(bare, 'rights', 'Add the reservation of rights paragraph.', noLetter);
ok(/^\*\*Draft/.test(q5.text) && /reserve our right/.test(q5.text) && /rights/.test(q5.text) && /06\/11\/2024/.test(q5.text) && /93 working days/.test(q5.text) && /Nothing is sent/.test(q5.text), 'CLAIMS-05 follow-up: the reservation of rights paragraph, finish 06/11/2024, nothing sent');
const knownNet = C.netTime({ tagged: [{ e: { id: 'EV-01', tag: 'employer' }, wd: 5 }, { e: { id: 'EV-02', tag: 'contractor' }, wd: 3 }], pairs: [{ a: { e: { id: 'EV-01' }, wd: 5 }, wd: 3 }] });
const q9 = await claimsReply(bare, 'concurrency', 'What is the net time entitlement?', noLetter);
ok(knownNet.employerWd === 5 && knownNet.overlapWd === 3 && knownNet.netWd === 2 && /^\*\*Net time entitlement/.test(q9.text) && /0 working days/.test(q9.text) && /one missing piece/.test(q9.text), 'CLAIMS-09: net time 5 − 3 = 2 on the known overlap; empty log answers 0');
const noLd = openApp({ ...E.datasets.construction(), deadlineWd: null, penaltyPerDay: 0 });
const q13 = await claimsReply(noLd, 'accelld', 'What is the break-even?', noLetter);
ok(/^\*\*Break-even/.test(q13.text) && /93 working days/.test(q13.text) && /06\/11\/2024/.test(q13.text) && /crash/i.test(q13.text) && /one missing piece/.test(q13.text), 'CLAIMS-13 follow-up: forecast 93 wd to 06/11/2024; LD rate is the missing piece, no crash priced');

console.log('contracts');
for (const f of ['../src/agent/claims.ts', '../src/agent/claimsApp.ts', '../src/analysis/drafts/claimPack.ts']) {
  const src = readFileSync(new URL(f, import.meta.url), 'utf8');
  ok(/\/\/ Contract/.test(src) && !/engine\/engine\.js/.test(src) && !/\bcatch\s*\{\s*\}/.test(src) && !/\.catch\(\(\)\s*=>\s*\{\s*\}\)/.test(src) && !/localStorage\.|document\.|from 'react'/.test(src), f + ': contract header, no engine import, no bare catch, no storage / DOM');
}
ok(!/Date\.now|new Date/.test(readFileSync(new URL('../src/agent/claims.ts', import.meta.url), 'utf8')), 'claims.js reads no clock');
console.log(`\n✓ claims-chat suite passed (${n} checks)`);
