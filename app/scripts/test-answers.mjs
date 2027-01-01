// WF-T03 "answer, do not point": the plain-question answers of the chat (agent/answers.js routes and texts, agent/answersApp.js glue) on a
// hand-built 7-day network, through the same App mixins the chat runs (scripts/agent-harness.mjs). Usage: node scripts/test-answers.mjs
//
// The network (calendar all7, start Mon 2024-07-01, so working days = calendar days):
//   A Excavate 3 d (complete, cost 300, actual 330) -> B Pour 2 d (active, 1 d left, cost 200, actual 120) -> M Handover (milestone)
//   D Order steel 1 d (cost 100, not started) -> M          data date day 4 (05/07/2024)
//   Progressed CPM: A done 0-3, B 3-5 (1 d left from the data date), D 4-5 (cannot start before the data date), M 5. Critical B, D, M = 3
//   (A is complete). Finish = exclusive day 5 -> day 4 = 05/07/2024, 0 calendar days after the data date.
//   B 4 d (3 left): B 3-7, D 4-5 TF 2, M 7.   D 6 d: D 4-10, B TF 5, M 10.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';

const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: `export * as PA from ${here('agent/answersApp.ts')};\nexport * as AN from ${here('agent/answers.ts')};\nexport * as AG from ${here('agent/agent.ts')};\nexport * as FU from ${here('agent/followUp.ts')};\n` });
const { E, PA, AN, AG, FU } = kit;
let n = 0; const ok = (c, m, extra = '') => { assert.ok(c, m + (extra ? ' :: ' + extra : '')); n++; };

const base = E.datasets.construction();
const mk = (over = {}) => ({
  key: 'custom', name: 'SYN answers', unit: 'd', horizon: 60, defaultCal: 'all7', calendars: base.calendars, resources: [], currency: '', dataDate: 4,
  activities: [
    { id: 'A', name: 'Excavate', dur: 3, preds: [], req: {}, cal: 'all7', wbs: 'Civil', cost: 300, actCost: 330, status: 'Complete', actStart: 0, actFinish: 3 },
    { id: 'B', name: 'Pour', dur: over.B || 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'all7', wbs: 'Civil', cost: 200, actCost: 120, status: 'Active', actStart: 3, remain: (over.B || 2) - 1 },
    { id: 'D', name: 'Order steel', dur: over.D || 1, preds: [], req: {}, cal: 'all7', wbs: 'Supply', cost: 100 },
    { id: 'M', name: 'Handover', dur: 0, preds: [{ id: 'B', type: 'FS', lag: 0 }, { id: 'D', type: 'FS', lag: 0 }], req: {}, cal: 'all7', wbs: 'Civil' },
  ],
});
const app = (p = mk()) => kit.makeApp(p, { custom: true, startDate: '2024-07-01' });
const ask = async (a, q, deps) => { const r = await PA.answerTurn(a, q, deps); return r && r.reply; };
const rev = (label, p) => ({ key: label, label, project: p, startDate: '2024-07-01' });

// --- routing table: one row per route, every route has a handler and a tier tool
ok(AN.ANSWER_ROUTES.every(r => r.key && r.tool && typeof r.test === 'function'), 'every route has key, tool and test');
ok(new Set(AN.ANSWER_ROUTES.map(r => r.key)).size === AN.ANSWER_ROUTES.length, 'route keys are unique');

// --- help examples use the open project's ids, never #J5 / #J14
const ex = AN.examplesFor(mk(), E.solveCPM(mk()));
ok(ex.some(x => x.includes('#B')) && ex.some(x => x.includes('#M')) && !ex.join(' ').match(/#J\d/), 'examples name B (open critical work; A is complete) and M (last milestone)', ex.join(' | '));

// --- critical count: A, B, M critical (D has 4 d of float); the chat's own critical answer plus its source
{ const a = app(), r = await ask(a, 'How many activities are critical?');
  ok(/^3 critical activities/.test(r.text) && /Source: CPM, critical = total float 0 · open schedule · data date 05\/07\/2024/.test(r.text), 'critcount: 3, with source and data date', r.text);
  const both = await ask(app(), 'What is our finish now, and how many activities are critical?');
  ok(/^\*\*/.test(both.text) && /[Ff]inish/.test(both.text) && /critical/i.test(both.text), 'finish and critical count in one answer', both.text);
  const fl = await ask(app(), 'And what is the float of the first one of those?');
  ok(/^\*\*Float/.test(fl.text) && /total float \d+/.test(fl.text), 'float of the first critical activity', fl.text); }

// --- finish: day 4 exclusive finish 5 -> 05/07/2024; data date day 4 = 05/07/2024 -> 0 calendar days after it
{ const r = await ask(app(), 'What is the project finish date?');
  ok(/finishing 05\/07\/2024|05\/07\/2024/.test(r.text) && /the finish is 0 calendar days after it/.test(r.text) && /Source: CPM of the open schedule/.test(r.text), 'finish: date, data date gap, source', r.text); }

// --- an XER data date carries its time ('2024-07-05T08:00', io/xer.js meta.dataDate): the gap is still 0 calendar days, never NaN
{ const a = app(); a._custom = { ...(a._custom || {}), meta: { ...((a._custom || {}).meta || {}), dataDate: '2024-07-05T08:00' } };
  const r = await ask(a, 'What is the project finish date?');
  ok(/the finish is 0 calendar days after it/.test(r.text) && !/NaN/.test(r.text) && /data date 05\/07\/2024/.test(r.text), 'finish: an XER data date with a time reads as its day', r.text); }

// --- WF-T07: the version chip under a reply (agent/brain.ts refsFor 'dd') carries the file's data date, never the project start
{ const a = app(); ok(a.agentDataDate() === '2024-07-01', 'agentDataDate: no file data date and no Projects store -> day 0 (the harness has no projOpenDataIso)', a.agentDataDate());
  a._custom = { ...(a._custom || {}), meta: { dataDate: '2024-07-05T08:00', day0: '2024-07-01' } }; a.projOpenDataIso = () => '2024-07-05';
  ok(a.agentDataDate() === '2024-07-05', 'agentDataDate: the file data date (its day), not day 0 2024-07-01', a.agentDataDate());
  a._custom.meta = {}; ok(a.agentDataDate() === '2024-07-05', 'agentDataDate: a saved version (no file meta) reads the open data day', a.agentDataDate()); }

// --- a named activity / milestone and "float of X" keep the chat's own query answers (q:when, q:float_of): the router steps aside
ok(await PA.answerTurn(app(), 'When does #B finish?') === null && await PA.answerTurn(app(), 'What is the forecast finish of milestone Handover?') === null
  && await PA.answerTurn(app(), 'What is the total float of #D?') === null, 'named activity finish / float: left to the query answers');

// --- EVM by hand against the unprogressed first version (A 0-3, B 3-5, D 0-1, M 5): PV at day 4 = A 300 + B 200 x 1/2 + D 100 = 500; EV = 300 + 200 x 50 % = 400;
//     AC = 330 + 120 = 450; CPI = 400 / 450 = 0.889; SPI = 400 / 500 = 0.800; BAC = 600; EAC = 450 + (600 - 400) / 0.889 = 675; ETC = 225
const plan = () => { const p = mk(); delete p.dataDate; p.activities.forEach(x => { delete x.status; delete x.actStart; delete x.actFinish; delete x.remain; delete x.actCost; }); return p; };
{ const revs0 = [rev('Plan', plan()), rev('Update 1', mk())], r = await ask(app(), 'CPI, SPI, EAC?', { revs: revs0 });
  ok(/CPI \*\*0\.889\*\*/.test(r.text) && /SPI \*\*0\.800\*\*/.test(r.text) && /EAC \*\*675\.00\*\*/.test(r.text) && /BAC 600\.00/.test(r.text) && /ETC 225\.00/.test(r.text), 'evm: hand-computed CPI / SPI / EAC / BAC / ETC', r.text);
  ok(/Basis: baseline Plan \(first saved version\)/.test(r.text) && (r.opens || [])[0].feature === 'F46', 'evm: names its basis and opens Earned value', r.text);
  ok(/Largest cost overruns \(CV\):\*\* A Excavate -30\.00 \(CPI 0\.909\)/.test(r.text), 'evm: A carries the cost overrun (300 - 330 = -30)', r.text);
  const nc = mk(); nc.activities.forEach(x => { delete x.cost; delete x.actCost; });
  const z = await ask(app(nc), 'What is the CPI?', { revs: [] });
  ok(/cannot be computed/.test(z.text) && /no activity carries a budget/.test(z.text), 'evm: says so when there is no cost', z.text); }

// --- what changed: v1 -> v2 (B 2 -> 4 d): finish moves 2 working days later; fewer than two versions says so
{ const a = app(mk({ B: 4 })), revs = [rev('Update 1', mk()), rev('Update 2', mk({ B: 4 }))];
  const r = await ask(a, 'What changed since last update?', { revs });
  ok(/What changed: Update 1 → Update 2\*\* \(older → newer\)/.test(r.text) && /moved 2 working days later/.test(r.text) && /Source: Period update/.test(r.text), 'changed: older -> newer, +2 wd', r.text);
  const one = await ask(app(), 'What changed since last month?', { revs: [rev('Update 1', mk())] });
  ok(/nothing to compare/.test(one.text) && one.refs.some(x => x.kind === 'screen') && !one.proposal, 'changed: one version says so and points to Import (no store, no Accept offer)', one.text);
  const s = app(); let saved = 0; s.projSaveOpen = async () => { saved++; return { id: 9 }; };
  const two = await ask(s, 'What changed since last month?', { revs: [rev('Update 1', mk())] });
  ok(/Accept below to save the open schedule/.test(two.text) && two.proposal && two.proposal.action.kind === 'save_version' && saved === 0, 'changed: with a store it offers Save version as an Accept proposal', two.text);
  s.state.agent.msgs = [{ role: 'agent', t: 5, proposal: two.proposal }];
  PA.actionDecide(s, 5, true, two.proposal, 'planner'); await new Promise(r => setTimeout(r, 0));
  ok(saved === 1 && s.state.agent.msgs[0].proposal.status === 'accepted', 'save version: Accept calls projSaveOpen once');
  const sv = await ask(s, 'Save version');
  ok(sv.proposal && sv.proposal.action.kind === 'save_version' && /Nothing is written until you Accept/.test(sv.text), 'save version: the wording itself is an Accept proposal', sv.text); }

// --- critical path change: Update 1 has B 4 d (B, M critical, D float 2); Update 2 has D 6 d (D, M critical, B float 5): D joins, B leaves
{ const revs = [rev('Update 1', mk({ B: 4 })), rev('Update 2', mk({ D: 6 }))];
  const r = await ask(app(mk({ D: 6 })), 'Did the critical path change?', { revs });
  ok(/Joined the critical path: Order steel/.test(r.text) && /Left the critical path \(done or float gained\): Pour/.test(r.text), 'cpchange: D joined, B left', r.text); }

// --- variance vs baseline (first saved version): B 2 -> 4 d finishes +2 wd, M +2 wd
{ const revs = [rev('Update 1', mk()), rev('Update 2', mk({ B: 4 }))];
  const r = await ask(app(mk({ B: 4 })), 'Which activities slipped against the baseline?', { revs });
  ok(/Variance against the baseline Update 1 \(first saved version\)/.test(r.text) && /B Pour: finish .* \+2 wd/.test(r.text) && /Completion .*: \+2 working days/.test(r.text), 'variance: B +2 wd, completion +2', r.text); }

// --- milestone table with baseline variance
{ const revs = [rev('Update 1', mk()), rev('Update 2', mk({ B: 4 }))];
  const r = await ask(app(mk({ B: 4 })), 'Milestone forecast vs baseline for the monthly report', { revs });
  ok(/M Handover: forecast .* baseline .*\(\+2 wd\)/.test(r.text), 'milestone: M forecast with +2 wd against the baseline', r.text); }

// --- WF-T21: the closing milestone M (index 5, the morning after B ends on day 4) prints 05/07/2024, the status-bar finish, in the
// "when does M finish" answer and the milestone table (it said 06/07/2024 before)
{ const a = app(), q = 'When does #M finish?', w = (await ask(a, q)) || await a.agentAnswerQuery(AG.matchQuery(a.project, q, {}));
  ok(/M Handover finishes on 05-Jul-24/.test(w.text) && a.fmtDate(E.finishDayOf(a.curSchedule().makespan)) === "05-Jul-24", 'when: M finishes on the status-bar finish 05/07/2024', w.text);
  const t = await ask(app(), 'Milestone forecast for the monthly report');
  ok(/M Handover: forecast 05-Jul-24/.test(t.text), 'milestone table: M forecast 05/07/2024', t.text); }

// --- look-ahead through agent/lookaheadChat.js
{ const r = await ask(app(), 'Show the 3-week look-ahead');
  ok(/3-week look-ahead/.test(r.text) && r.matches[0].ids.includes('B'), 'lookahead: the window table, B in it', r.text); }

// --- TIA: an event described runs the fragnet engine (+3 wd on B's path); none described asks for the missing pieces in one line
{ const r = await ask(app(), 'Pour B is held up 3 working days by late steel, what EoT do we get?');
  ok(/\(\+3 wd\)/.test(r.text) && /Entitlement\*\* 3 wd by prospective TIA/.test(r.text), 'tia: fragnet before B gives +3 wd entitlement', r.text);
  const q = await ask(app(), 'What extension of time do we get?');
  ok(/needs \*\*the delay in working days and the activity it holds up\*\*/.test(q.text) && q.text.split('\n')[0].length < 260, 'tia: no event asks in one line', q.text); }

// --- review: size, DCMA, critical path, finish vs data date, top issues, next steps
{ const r = await ask(app(), 'Analyze this schedule');
  ok(/First review of synthetic/.test(r.text) && /4 activities \(1 milestone\), 3 relationships/.test(r.text) && /score \d+\/100/.test(r.text)
    && /Critical path:\*\* 3 activities \(B → D → M\); length 5 d/.test(r.text) && /Finish vs data date/.test(r.text) && /Next steps/.test(r.text), 'review: the first-review note', r.text); }
ok(AN.routeAnswer('A P6 file just landed in the inbox. Analyze this schedule: what is the finish, the critical path and the DCMA flags?') === 'review', 'WORK-01: a first look after a sentence is still the review');
ok(AN.routeAnswer('The contractor sent their P6 schedule. Analyze this schedule so I have a first look by this afternoon.') === 'review', 'PLAN-01: analyze this schedule mid-sentence is the review');
ok(AN.routeAnswer('Check the DCMA on this schedule') !== 'review' && AN.routeAnswer('Analyze the logic of this schedule') !== 'review', 'a question whose object is the DCMA or the logic stays off the first review');
{ const r = await ask(app(), 'A P6 file just landed in the inbox. Analyze this schedule: what is the finish, the critical path and the DCMA flags?');
  ok(r && /activities/.test(r.text) && /DCMA/.test(r.text) && /Critical/.test(r.text) && /Finish/.test(r.text), 'WORK-01 answer: size, DCMA, critical path, finish', r && r.text); }
ok(FU.carryRoute('review', 'Which of those flags is the worst?') === 'review' && FU.carryRoute('review', 'What are the top five issues I should send back to them?') === 'review', 'a which/top follow-up stays on the review');
ok(FU.carryRoute('review', 'What is the float of the first one of those?') === null && FU.carryRoute(null, 'Which of those flags is the worst?') === null && FU.carryRoute('evm', 'What do I send back to them?') === null, 'a new metric, no previous answer, or a new request is not carried');
ok(AN.routeAnswer('What did it cost us so far, in actual terms?') === 'evm', 'actual cost so far is the earned-value answer');
ok(FU.answerKey([{ role: 'agent', record: { key: 'review' } }], 'Which of those flags is the worst?', AN.routeAnswer, (k) => !!AN.routeOf(k)) === 'review', 'answerKey reads the last answer record');
ok(FU.answerKey([{ role: 'agent', record: { key: 'kpi' } }], 'Which of those flags is the worst?', AN.routeAnswer, (k) => !!AN.routeOf(k)) === null, 'a follow-up is not forced onto a key this table does not answer');
ok(FU.answerKey([], 'Analyze this schedule', AN.routeAnswer) === 'review', 'answerKey prefers the message own route');
{ const a = app(); a.state.agent.msgs = [{ role: 'agent', record: { key: 'review' }, text: 'review' }];
  const f = await PA.answerTurn(a, 'Which of those flags is the worst?');
  ok(f && f.key === 'review' && /DCMA/.test(f.reply.text) && /Top issues|FAIL|fail|pass/.test(f.reply.text), 'follow-up with no own route re-reads the review', f && f.reply.text); }

// --- an edit stays an edit; a non-question returns null
ok(await PA.answerTurn(app(), 'Double the duration of #B') === null && await PA.answerTurn(app(), 'Tell me about the roof sequence') === null, 'edits and unknown wording are not taken');

// --- save as baseline and export: Accept proposals; the action runs only on the planner's Accept
{ const a = app(); const r = await ask(a, 'Save this as the baseline');
  ok(/not saved as a project version yet/.test(r.text) && !r.proposal, 'baseline: an unsaved schedule says so, no proposal', r.text);
  a.projActive = () => ({ project: { id: 1, code: 'SYN', cutoffs: [] }, cutoff: { id: 7, ver: 2, label: 'Update 2' } });
  let committed = null; a.wsCommit = (p, label) => { committed = { p, label }; return { ok: true }; };
  const b = await ask(a, 'Save this as the baseline');
  ok(b.proposal && b.proposal.status === 'pending' && b.proposal.action.kind === 'baseline' && b.proposal.editCount === 1 && committed === null, 'baseline: a pending proposal, nothing applied', JSON.stringify(b.proposal));
  a.state.agent.msgs = [{ role: 'agent', t: 1, proposal: b.proposal }];
  PA.actionDecide(a, 1, true, b.proposal, 'auto');
  ok(committed === null && a.state.agent.msgs[0].proposal.status === 'pending', 'baseline: an automatic accept is held');
  PA.actionDecide(a, 1, true, b.proposal, 'planner');
  ok(committed && committed.p.ext.F23.baseline.code === 'SYN' && committed.p.ext.F23.baseline.version === '2' && a.state.agent.msgs[0].proposal.status === 'accepted', 'baseline: Accept commits ext.F23.baseline = SYN v2');
  const x = await ask(a, 'Export to XER'); let opened = 0; a.openXerDialog = () => { opened++; };
  a.state.agent.msgs = [{ role: 'agent', t: 2, proposal: x.proposal }];
  PA.actionDecide(a, 2, false, x.proposal, 'planner');
  ok(opened === 0 && a.state.agent.msgs[0].proposal.status === 'rejected', 'export: Reject opens nothing');
  a.state.agent.msgs = [{ role: 'agent', t: 3, proposal: { ...x.proposal, status: 'pending' } }];
  PA.actionDecide(a, 3, true, x.proposal, 'planner');
  ok(opened === 1 && a.state.agent.msgs[0].proposal.status === 'accepted', 'export: Accept opens the Export to P6 dialog'); }

// --- the chat turn itself (state/agentChat.js agentSend, once the WF-T03 hook is in): with a model connected the answer still comes from the rules,
//     the model is never asked, and the help examples name the open project's ids
import { readFileSync } from 'node:fs';
if ((readFileSync(new URL('../src/state/agentChat.ts', import.meta.url), 'utf8') + readFileSync(new URL('../src/state/agentChatTurns.ts', import.meta.url), 'utf8')).includes("import('../agent/answersApp.ts')")) {
  const a = app(); let calls = 0;
  a.agentAnalysis = async () => null; a.refreshAiUsage = () => {};
  a.state.agent.model = { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test' } } };
  a.modelStore = { chat: async () => { calls++; return { text: 'MODEL SAID 99' }; } };
  for (const q of ['How many activities are critical?', 'What is the project finish date?', 'Analyze this schedule']) {
    await a.agentSend(q);
    const r = a.state.agent.msgs.filter(m => m.role === 'agent').pop();
    ok(calls === 0 && r.mode === 'rules' && /Source: /.test(r.text), 'with a model connected, "' + q + '" is answered from the rules with its source', r.mode + ' ' + calls);
  }
  ok(a.agentExamples().join(' ').includes('#B') && !/#J\d/.test(a.agentExamples().join(' ')), 'agentExamples names the open project ids');
} else console.log('answers: agentChat.js hook not in yet (WF-T03 diff), chat-turn checks skipped');

// NULLG-01: reviewText never prints a raw null score; an unscored set gets plain wording.
const rvt = (dcma) => AN.reviewText({ name: 'Syn', rev: 'Update 1', dataDate: '05/07/2024', startDate: '2024-07-01', versions: 2,
  size: { acts: 4, milestones: 1, rels: 3, resources: 0, complete: 1, active: 1 },
  critical: { ids: ['B'], span: 3, unit: 'd' }, finish: '05/07/2024', finishCd: 0, dcma, openEnds: [] });
ok(/score 87\.5\/100/.test(rvt({ label: 'DCMA 14', score: 87.5, pass: 7, warn: 1, fail: 0, top: [] })), 'a scored set still renders its number unchanged');
const rNull = rvt({ label: 'DCMA 14', score: null, pass: 0, warn: 0, fail: 0, top: [] });
ok(/not scored: no check produced a result/.test(rNull) && !/\bnull\b/.test(rNull), 'a null score renders "not scored", never the raw token', rNull.split('\n')[2]);
const rUndef = rvt({ label: 'DCMA 14', pass: 0, warn: 0, fail: 0, top: [] });
ok(/not scored: no check produced a result/.test(rUndef) && !/undefined/.test(rUndef), 'an undefined score renders the same plain wording');
console.log(`answers: ${n} checks passed`);
