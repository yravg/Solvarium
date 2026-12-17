// Chat shell agent run (CH18-CH20, rows CHS-500..521): the pure run model (views/chat/agent/runModel.js) and the steering / approval
// transitions (views/chat/agent/steering.js). Inputs are the shapes state/agentChat.js agentVals really gives (agMsgs, agBusy,
// agBusySteps, agStream); every expected value is worked out by hand in the comment beside it.
//   node scripts/test-agent-run.mjs
import { runFromAgentState, headerOf, fmtSec, scopeOf, traceOf, axisTicks, citationsOf, toolOf, approvalRows, impactLevel, changeSummary, dialRows, DIAL_GROUPS } from '../src/views/chat/agent/runModel.js';
import { queueNote, removeNote, markNow, markSent, nextNote, pending, decide, keyCommand, agentRunProps, NOTE_MAX } from '../src/views/chat/agent/steering.js';
import { TOOL_TIER } from '../src/agent/tiers.js';
import { AUTO_APPLY_MAX } from '../src/agent/autoApply.js';
import strings from '../src/i18n/ws/agentrun.json' with { type: 'json' };

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' (got ' + JSON.stringify(a) + ')'));

// ---- a thread as agentVals builds it: user question, a reply with a pending proposal (agentReply puts tool / tier on the raw message)
const user = { key: 1000, role: 'user', text: 'Add 20% to the duration of all #Piling activities' };
const edits = [
  { key: 'e0', activityId: 'A14', name: 'A14 Piling', field: 'duration', before: '10d', after: '12d' },
  { key: 'e1', activityId: 'A15', name: 'A15 Piling 2', field: 'duration', before: '5d', after: '6d' },
];
const impact = { before: 120, after: 122, delta: 2, finishLabel: '31-Mar-25', makespanAfter: 170, unit: 'd', kpi: { before: { cost: 1000, over: 3 }, after: { cost: 1250.4, over: 3 } } };
const reply = {
  key: 2000, role: 'agent', text: 'Proposed 2 edits.', mode: 'rules', elapsedMs: 900, feedback: null,
  steps: [{ id: 'read', label: 'Reading your message', elapsedMs: 100 }, { id: 'rules', label: 'Reading the request as an edit', elapsedMs: 600 }, { id: 'gen', label: 'Generating edits', elapsedMs: 900 }],
  nums: [{ at: 9, len: 1, tip: 'A14 Piling · duration', id: 'A14' }, { at: 20, len: 2, tip: 'Project · activities', to: ['gantt'] }, { at: 30, len: 1, tip: 'A14 Piling · proposed value', id: 'A14' }],
  refs: [{ key: 'say0', kind: 'say', label: 'Show the 3 activities' }, { key: 'u1', kind: 'undo', label: 'Undo' }],
  raw: { t: 2000, tool: 'edit', tier: 'T1' },
  proposal: { t: 2000, status: 'pending', summary: '+20% Piling', impact, planOnly: false, expired: false, held: null, auto: false, editCount: 2, edits },
};
const calls = [];
const v = {
  agMsgs: [user, reply], agBusy: false, agBusySteps: [], agStream: '', agChat: { apply: 'accept', onApply: (x) => calls.push(['apply', x]) },
  onAgentDecide: (t, a) => calls.push(['decide', t, a]), onAgentStop: () => calls.push(['stop']), onAgentSend: (x) => calls.push(['send', x]),
  onAgentFeedback: (k, vote) => calls.push(['feedback', k, vote]), onAgNum: (num) => calls.push(['num', num.tip]),
};

console.log('adapter: a finished reply with a pending proposal');
const r = runFromAgentState(v, reply);
eq([r.id, r.phase, headerOf(r), r.question], ['2000', 'waiting', 'waiting', user.text], 'phase waiting, header "waiting for you", question = the user message before it');
// steps end at 100, 600, 900 -> start 0/100/600, durations 100/500/300
eq(r.steps.map(s => [s.startMs, s.ms, s.state]), [[0, 100, 'done'], [100, 500, 'done'], [600, 300, 'done']], 'step start = previous end, ms = end - start, all done');
eq(r.elapsedMs, 900, 'elapsed = the reply elapsedMs');
eq(r.tool, { name: 'edit', tier: 'T1', max: 'T1', modelOk: true }, 'tool edit is T1; a model may go to T1, so the gate allows it');
eq(r.answer.followUps, ['Show the 3 activities'], 'follow-ups = the say refs only');
eq(r.sources.map(s => [s.n, s.key, s.label]), [[1, 'a:A14', 'A14 Piling'], [2, 's:gantt', 'Project']], 'two sources: A14 (twice) and the gantt screen');
eq(citationsOf(reply.nums).byNum, [1, 2, 1], 'each number maps to its source number');
eq(r.proposal.t, 2000, 'the proposal keeps the message key it is decided by');

console.log('adapter: every header state');
eq(headerOf(runFromAgentState({ ...v, agMsgs: [] }, null, { plan: 'Level resources' })), 'plan', 'Ask first: a held request is "plan ready"');
const planRun = runFromAgentState({ agMsgs: [] }, null, { plan: 'Level resources' });
ok(planRun.steps.length >= 6 && planRun.steps.every(s => s.state === 'pending'), 'plan steps come from agent/steps.js buildProcessingSteps, all pending (' + planRun.steps.length + ')');
const live = runFromAgentState({ ...v, agMsgs: [user], agBusy: true, agBusySteps: [{ id: 'read', label: 'Reading your message', at: 0 }, { id: 'q', label: 'Answering from the schedule', detail: 'when', at: 250 }], agStream: 'Super' }, null, { nowMs: 1000 });
eq([live.id, live.phase, headerOf(live), live.stream, live.can.stop], ['live', 'running', 'working', 'Super', true], 'busy: the live run is "working", carries the stream, Stop is offered');
// busy steps start at 0 and 250; now 1000 -> [0,250 done] [250,750 running]
eq(live.steps.map(s => [s.startMs, s.ms, s.state]), [[0, 250, 'done'], [250, 750, 'running']], 'live steps: the last one runs until now');
const doneMsg = { ...reply, key: 2001, proposal: { ...reply.proposal, status: 'accepted' } };
eq(headerOf(runFromAgentState(v, doneMsg)), 'done', 'accepted proposal: done');
eq(headerOf(runFromAgentState(v, { ...reply, key: 2002, proposal: { ...reply.proposal, expired: true } })), 'done', 'a proposal of another project is not waiting');
const stopMsg = { key: 3000, role: 'agent', text: 'Stopped.', steps: [], raw: { stopped: true } };
const stopped = runFromAgentState({ ...v, agMsgs: [user, stopMsg] }, stopMsg, { prev: live });
eq([stopped.phase, headerOf(stopped)], ['stopped', 'stopped'], 'Stop reply: stopped');
eq(stopped.steps.map(s => s.state), ['done', 'stopped'], 'CHS-502: the finished step stays, the running one is marked stopped');
eq(stopped.answer, null, 'a stopped run has no answer');
eq(runFromAgentState({ ...v, agMsgs: [user, stopMsg] }, stopMsg, { prev: stopped }).steps.map(s => s.state), ['done', 'stopped'], 'CHS-502: the kept steps survive the next render (prev is the stopped run itself)');
eq(runFromAgentState({ ...v, agMsgs: [user, stopMsg] }, stopMsg, { prev: { ...stopped, id: 'other' } }).steps, [], 'a stopped run of another message does not lend its steps');
eq([r.who, r.at], [null, null], 'who / at: the reply label and time when the message has them');
eq(runFromAgentState(v, { ...reply, agentLabel: 'Reporter', t: 5 }).who, 'Reporter', 'a roster reply keeps its agent label');
const warn = { key: 4000, role: 'agent', text: 'Not applied: loop', warn: true, steps: [{ id: 'read', label: 'r', elapsedMs: 50 }, { id: 'rules', label: 'x', elapsedMs: 80 }], raw: {} };
const failed = runFromAgentState({ ...v, agMsgs: [user, warn] }, warn);
eq([failed.phase, headerOf(failed), failed.steps.map(s => s.state)], ['failed', 'stopped', ['done', 'failed']], 'a warning reply without a proposal: failed at its last step');
{ // a model answer with a number the schedule does not hold (agent/sources.js annotate) is an answer with a caution, not a failed run
  const caut = { key: 4001, role: 'agent', text: 'Load-out starts 12 May', warn: true, mode: 'llm:openrouter/x', steps: [{ id: 'read', label: 'r', elapsedMs: 50 }, { id: 'write', label: 'w', elapsedMs: 80 }], refs: [{ kind: 'untraced', label: 'Not in the schedule: 12' }], raw: { refs: [{ kind: 'untraced', label: 'Not in the schedule: 12' }] } };
  const r = runFromAgentState({ ...v, agMsgs: [user, caut] }, caut);
  eq([r.phase, r.steps.map(s => s.state)], ['done', ['done', 'done']], 'an untraced-number warning on a model answer: done, not failed');
}
eq(runFromAgentState({ ...v, agMsgs: [user] }), null, 'no agent message and not busy: no run');
eq(runFromAgentState(v).id, '2000', 'no message given: the latest agent reply');

console.log('scope and times (CHS-515)');
eq(runFromAgentState({ ...v, agProject: { name: 'Demo', activities: [1, 2, 3] } }, reply).scope, [{ key: 'schedule', label: 'Demo', count: 3 }, { key: 'tool', label: 'edit', count: 'T1' }, { key: 'steps', label: 'Generating edits', count: 3 }], 'scope: schedule (3 activities), tool edit T1, 3 steps');
eq(scopeOf(null, null, []), [], 'nothing known: no scope cards');
eq(live.scope, [{ key: 'steps', label: 'Answering from the schedule', count: 2 }], 'live run: the step it is on');
eq([fmtSec(1234), fmtSec(50), fmtSec(-5), fmtSec(null)], ['1.2', '0.1', '0.0', '0.0'], 'seconds with one decimal');

console.log('trace (CHS-507)');
const tr = traceOf(r);
eq(tr.spans.map(s => [s.kind, s.depth, s.startMs, s.ms, s.slow]), [['agent', 0, 0, 900, false], ['tool', 1, 0, 100, false], ['tool', 1, 100, 500, true], ['tool', 1, 600, 300, false]], 'run span then one per step; the 500 ms step is the slowest');
eq(axisTicks(900), [0, 500, 1000], '900 ms: 500 ms steps (900/200 = 4.5 > 4), ticks 0, 500, 1000');
eq(axisTicks(7000), [0, 2000, 4000, 6000, 8000], '7 s: 2 s steps as on CH18 (0 to 8 s)');
eq(traceOf({ steps: [{ id: 'llm', label: 'm', startMs: 0, ms: 10 }], elapsedMs: 10 }).spans[1].kind, 'llm', 'the model step is an llm span');

console.log('approval rows, level, change summary (CHS-511, 518)');
eq(approvalRows(r.proposal).map(x => [x.label, x.before, x.after, x.delta, x.dir]), [['A14 Piling', '10d', '12d', '+2', 'up'], ['A15 Piling 2', '5d', '6d', '+1', 'up']], 'one row per edit: from, to, the move');
eq(approvalRows({ edits: [{ name: 'A1', field: 'pred ← A0', before: '—', after: 'A0' }] })[0].delta, null, 'no number on both sides: no move shown');
eq(impactLevel(r.proposal), 'medium', 'finish moves later (+2): medium');
eq(impactLevel({ edits: [], impact: { delta: -1 } }), 'low', 'finish earlier: low');
eq(impactLevel({ edits: Array.from({ length: AUTO_APPLY_MAX + 1 }, (_, i) => ({ activityId: 'X' + i })) }), 'high', 'more activities than auto-apply takes (' + AUTO_APPLY_MAX + '): high');
const cs = changeSummary(r.proposal);
eq(cs.map(x => x.key), ['dur', 'fin', 'cost', 'over', 'size'], 'rows: duration, finish, cost, overload, size (no AIRL plan: no CPM row)');
eq([cs[0].before, cs[0].after, cs[0].delta, cs[0].dir], ['120d', '122d', '+2d', 'up'], 'duration 120d -> 122d, +2d, worse');
eq([cs[2].after, cs[2].delta], [1250, '+250'], 'cost rounded: 1250, +250');
eq([cs[3].delta, cs[3].dir], ['±0', 'flat'], 'overload unchanged: ±0, flat');
eq([cs[4].changes, cs[4].activities], [2, 2], '2 changes in 2 activities');
eq(changeSummary({ edits: [{ activityId: 'A' }], editCount: 1 }).map(x => x.key), ['size'], 'no impact estimate: only the size row, nothing guessed');

console.log('autonomy dial (CHS-514)');
for (const g of DIAL_GROUPS) for (const t of g.tools) ok(TOOL_TIER[t] != null, 'dial tool ' + t + ' is in tiers.js TOOL_TIER (' + TOOL_TIER[t] + ')');
eq(dialRows('accept').map(x => [x.tier, x.rule]), [['T0', 'allowed'], ['T1', 'allowed'], ['T2', 'asks'], ['T3', 'always'], ['T3', 'blocked']], 'accept mode: T0/T1 allowed for a model, T2 asks, T3 always asks, delete_version blocked');
eq(dialRows('auto')[2].rule, 'auto', 'auto mode: T2 is applied automatically up to the cap');

console.log('notes (CHS-509)');
let q = queueNote([], '  Keep A14 where it is  ', 'a');
q = queueNote(q, '   ');
q = queueNote(q, 'Also the weekend calendar', 'b');
eq(q.map(x => [x.id, x.text, x.state]), [['a', 'Keep A14 where it is', 'queued'], ['b', 'Also the weekend calendar', 'queued']], 'trimmed, blank refused, in order');
eq(queueNote([], 'x'.repeat(NOTE_MAX + 5))[0].text.length, NOTE_MAX, 'a note is cut at ' + NOTE_MAX + ' characters');
eq(nextNote(q, 'running'), null, 'nothing is sent while the run runs');
eq(nextNote(q, 'done').id, 'a', 'after the run: the oldest queued');
eq(nextNote(markNow(q, 'b'), 'stopped').id, 'b', 'Apply now jumps the queue');
eq(pending(markSent(q, 'a')).map(x => x.id), ['b'], 'a sent note is no longer pending');
eq(removeNote(markSent(q, 'a'), 'a').length, 2, 'a sent note stays in the thread');
eq(removeNote(q, 'a').map(x => x.id), ['b'], 'x removes a queued note');

console.log('approval transitions (CHS-511, 512, 521)');
eq(decide(r, 'accept'), { kind: 'accept', t: 2000 }, 'pending: Accept');
eq(decide(r, 'reject'), { kind: 'reject', t: 2000 }, 'pending: Reject');
eq(decide(r, 'undo'), null, 'pending: no Undo');
eq(decide({ ...r, proposal: { ...r.proposal, planOnly: true } }, 'accept'), null, 'Plan mode proposal: no Accept');
eq(decide({ ...r, proposal: { ...r.proposal, planOnly: true } }, 'reject'), { kind: 'reject', t: 2000 }, 'Plan mode proposal: Reject still allowed');
eq(decide({ ...r, proposal: { ...r.proposal, expired: true } }, 'accept'), null, 'proposal of another project: no Accept');
const acc = runFromAgentState(v, doneMsg, { can: { undo: true } });
eq([decide(acc, 'accept'), decide(acc, 'undo')], [null, { kind: 'undo', t: 2000 }], 'accepted: no second Accept; Undo when a handler exists');
eq(decide(runFromAgentState(v, doneMsg), 'undo'), null, 'accepted without an undo handler: no Undo button');
eq(keyCommand(r, 'Enter'), { kind: 'accept', t: 2000 }, 'Enter on a waiting card accepts');
eq(keyCommand(r, 'Escape'), { kind: 'reject', t: 2000 }, 'Escape rejects');
eq(keyCommand(planRun, 'Enter'), { kind: 'run', text: 'Level resources' }, 'Enter on a plan runs it');
eq(keyCommand(live, 'Enter'), null, 'Enter while running does nothing');
eq(keyCommand(acc, 'Enter'), null, 'Enter on a decided proposal does nothing');

console.log('wiring: Accept only through the existing agentDecide');
calls.length = 0;
let P = agentRunProps(v, reply);
P.onApprove({ kind: 'accept', t: 9999 });
eq(calls, [], 'Accept for another proposal id: nothing');
P.onApprove({ kind: 'accept', t: 2000 });
eq(calls, [['decide', 2000, true]], 'Accept = onAgentDecide(t, true), once');
calls.length = 0; P.onReject({ kind: 'reject', t: 2000 });
eq(calls, [['decide', 2000, false]], 'Reject = onAgentDecide(t, false)');
calls.length = 0; agentRunProps(v, doneMsg).onApprove({ kind: 'accept', t: 2000 });
eq(calls, [], 'an accepted proposal cannot be accepted again');
calls.length = 0;
for (const c of [{ kind: 'stop' }, { kind: 'retry', text: user.text }, { kind: 'followUp', text: 'Show the 3 activities' }, { kind: 'feedback', vote: 'up' }, { kind: 'source', num: reply.nums[0] }, { kind: 'undo' }, { kind: 'edit' }, { kind: 'run', text: 'x' }, { kind: 'autonomy', value: 'auto' }, { kind: 'autonomy', value: 'ask' }, { kind: 'accept', t: 2000 }, { kind: 'nonsense' }]) P.onSteer(c);
eq(calls, [['stop'], ['send', user.text], ['send', 'Show the 3 activities'], ['feedback', 2000, 'up'], ['num', 'A14 Piling · duration'], ['apply', 'auto']],
  'steering maps to stop / send / feedback / source / apply mode; undo, edit, run and Ask first need a host handler; an "accept" steer never applies');
ok(!calls.some(c => c[0] === 'decide'), 'no steering command reaches agentDecide');
eq([P.run.can.undo, P.run.can.edit, P.run.can.askFirst, P.run.can.stop], [false, false, false, true], 'buttons follow the handlers that exist');
calls.length = 0;
const undone = [];
P = agentRunProps(v, doneMsg, { onUndo: () => undone.push('undo'), onEdit: (t) => undone.push('edit:' + t), onRunPlan: (t) => undone.push('run:' + t) });
P.onSteer({ kind: 'undo' }); P.onSteer({ kind: 'edit' }); P.onSteer({ kind: 'run', text: 'Level' });
eq(undone, ['undo', 'edit:' + user.text, 'run:Level'], 'host handlers: Undo, Edit (the question back), Run plan');
const P2 = agentRunProps(v, reply, { onUndo: () => undone.push('bad') }); undone.length = 0; P2.onSteer({ kind: 'undo' });
eq(undone, [], 'Undo on a pending proposal does nothing');

console.log('strings');
const en = Object.keys(strings.en), id = Object.keys(strings.id);
eq(en.length === id.length && en.every(k => strings.id[k]), true, 'every English string has its Indonesian (' + en.length + ')');
ok(en.every(k => k.startsWith('ws.agr.')), 'keys are ws.agr.*');
const slots = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
ok(en.every(k => slots(strings.en[k]) === slots(strings.id[k])), 'the slots match in both languages');

console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
