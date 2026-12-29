// PlanLab PRD wave 3, agent cluster (docs/prds/planlabai.prd.md): the chat agent end to end on the headless App (agent-harness.mjs).
//   - the accuracy benchmark through the WHOLE chat pipeline (agentSend), not only the rule parser
//   - AGT-010 / NFR-011: every number of a reply is traced to a value of the open schedule (agent/sources.js)
//   - AST-013 / NFR-012: the audit over every answer path; missing data is asked for or refused, never invented
//   - AGT-002: every chat tool has a tier (agent/tiers.js) and the gate runs before the tool
//   - NFR-007: the processing log is on screen before the first await; the first step shows well within 3 s
// Pure logic, no DOM, no client data.
import fs from 'fs';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { loadKit } from './agent-harness.mjs';
import * as Agent from '../src/agent/agent.js';
import { EVAL_CASES, scoreCase } from '../src/agent/evalset.js';
import { annotate, sourceReply } from '../src/agent/sources.ts';
import * as AT from '../src/agent/analysisTools.ts';
import * as SP from '../src/io/spider.js';
import * as T from '../src/agent/tiers.ts';
import * as R from '../src/workspace/logic/routines.js';
import { validateChangeSet } from '../src/workspace/logic/skillWorkerCore.js';
import { build, act, link } from './spider-synth.mjs';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

// agentReply no longer holds the processing log; the reply keeps the steps the turn really ran
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);

const { makeApp, E } = await loadKit();
const START = '2024-07-01';
// the analysis answers (QSRA, TIA, quality ...) need the screens' context, which the headless App does not have: test-pl2-agent covers them
const mk = () => { const app = makeApp(E.datasets.construction(), { startDate: START }); app.agentAnalysis = async () => null; return app; };
const ask = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };
const settle = () => new Promise(r => realTimeout(r, 30)); // the number sources land right after the reply (agentPush loads agent/sources.js)
const edits = (m) => (m.proposal ? m.proposal.edits || m.proposal.rows || [] : []);

section('The accuracy benchmark through the whole chat pipeline (query match, structural parser, edit intent)');
{
  const bad = [];
  for (const c of EVAL_CASES) {
    const [m] = await ask(mk(), c.q), P = m && m.proposal;
    const s = scoreCase(c, P ? { kind: P.kind, value: P.value, ids: [...new Set(edits(m).map(e => e.activityId))] } : null);
    if (!s.pass) bad.push(c.q + ' (' + s.why + ')');
  }
  ok(!bad.length, `all ${EVAL_CASES.length} benchmark requests give the expected proposal when typed in the chat`, bad.join(' | '));
}

// One probe per answer path. `type` = the query type the parser gives it; `min` = numbers the reply must carry with a source.
const QUERIES = [
  ['when', 'When is #Superstructure planned to start?', 2], ['when', 'When does #A14 finish?', 3], ['critical', 'Show critical path', 3], ['duration', 'What is the project duration?', 3],
  ['zerofloat', 'Which activities have zero float?', 2], ['float_of', 'What is the total float of #A5?', 2], ['float_of', 'What is the total float of #Piling?', 5], ['drag', 'Which activity has the most drag?', 10],
  ['overload_days', 'How many overloaded resource-days are there?', 3], ['rc_duration', 'What is the resource-constrained duration?', 1], ['dcma', 'Run DCMA checks', 4], ['assurance', 'Show schedule assurance', 10],
  ['fix_housekeeping', 'Fix open ends', 0], ['diagnose_late', 'Why is the start of Excavation starting so late?', 0], ['driving_path', 'Show the driving path', 4], ['list_month', 'Show me #Piling activities for next month', 5],
  ['compress_to', 'What activities do I need to accelerate to get #A16 2 weeks earlier?', 3], ['crash_advice', 'What should I crash?', 20], ['compare_critical', 'Compare critical path', 2], ['summary', 'Show schedule summary', 40],
  ['modes_sample', 'Apply modes sample', 1], ['resource', 'What is the capacity of the Steel crew?', 3], ['count', 'How many activities match #Piling?', 1], ['help', 'help', 0], ['pdf_sample', 'Export a sample PDF summary', 0],
  ['level', 'Level resources', 3], ['rc_duration', 'What is the resource-constrained duration?', 3], ['when', 'When does #A14 finish?', 3], ['overload_days', 'How many overloaded resource-days are there?', 0],
];
// These start the live search on the Simulate tab; the reply is one fixed sentence with no number, and the result is posted by workspace/logic/optRun.js.
const NOT_PROBED = { optimize: 'starts the live search', optimize_n: 'starts the live search' };
const EDITS = [
  ['multiply_duration', 'Add 50% to the duration of all #Piling activities'], ['add_duration_days', 'Add 2 days to #A13'], ['set_duration', 'Set the duration of #A20 to 4 days'],
  ['delay_start', 'Delay #Superstructure by 10 days'], ['add_lag_after', 'Add 3 days lag after every #Piling activity'], ['add_lag_before', 'Add 2 days lag before #A16'],
  ['set_resource', '#"Steel frame A" needs 3 Steel crew'], ['set_constraint', 'Set #Envelope to start no earlier than day 40'],
];
const STRUCT = [['add', 'Add a new activity "Inspection" of 5 days between #A9 and #A12'], ['remove', 'Remove activity #A12'], ['add_multi', 'Add inspection activity 5 days after #drainage activities']];
// Missing data: the reply must ask or refuse, carry no proposal and state no number of its own.
const MISSING = [
  ['an activity that does not exist (query)', 'When does #ZZ99 finish?', /Nothing matches|No activity|not find|clearer scope/i],
  ['an activity that does not exist (edit)', 'Extend #ZZ99 by 3 days', /clearer scope|zero activities|No activity/i],
  ['an edit with no scope', 'Delay it by 5 days', /clearer scope|Empty scope/i],
  ['removing an activity that does not exist', 'Remove activity #ZZ99', /No activity matches/i],
  ['a driving path with no activity named', 'Show the driving path', /Ask why an activity starts late first|No driving path/i],
  ['something the agent has no tool for', 'What will the weather be in March?', /I can query the schedule or propose edits/i],
];

const app = mk(), p = app.project;
const audit = (m, q) => { const r = sourceReply(app, m, q); return { r, bad: [...r.unsourced.map(x => 'number ' + x), ...r.unknownIds.map(x => 'ID ' + x)] }; };

section('AGT-010 / NFR-011 / AST-013 / NFR-012 every number of every query answer has a source in the open schedule');
{
  const seen = new Set();
  for (const [type, q, min] of QUERIES) {
    const parsed = Agent.matchQuery(p, q, { lastDiagnoseId: app.state.agent.lastDiagnoseId });
    seen.add(parsed && parsed.type);
    const [m] = await ask(app, q), { r, bad } = audit(m, q);
    ok(parsed && parsed.type === type && !bad.length && r.nums.length >= min && r.nums.every(n => n.v && n.tip && m.text.slice(n.at, n.at + n.len).length === n.len),
      `${type}: "${q}" · ${r.nums.length} number${r.nums.length === 1 ? '' : 's'} sourced`, (parsed && parsed.type) + ' · ' + bad.join(', ') + ' · ' + r.nums.length + ' sourced · ' + m.text.slice(0, 200));
  }
  // a new query type cannot be added without a probe here
  const src = read('../src/state/agent.ts') + read('../src/agent/spiderAnswers.ts');
  const handled = [...new Set([...src.matchAll(/q\.type === '([a-z_]+)'/g)].map(x => x[1]))];
  const missing = handled.filter(t => !seen.has(t) && !NOT_PROBED[t]);
  ok(handled.length >= 24 && !missing.length, `every query type the agent answers is audited (${handled.length} types, ${Object.keys(NOT_PROBED).length} listed as not probed)`, missing.join(', '));
}

section('AGT-010 the link says which value it is and where it opens');
{
  const fresh = mk(), [m] = await ask(fresh, 'When does #A14 finish?'), r = sourceReply(fresh, m, 'When does #A14 finish?');
  const fin = r.nums.find(n => m.text.slice(n.at, n.at + n.len) === fresh.fmtDate(fresh.baseline.F.A14 - 1));
  ok(fin && fin.id === 'A14' && /A14 Steel frame A · .*finish.*\(CPM\)/.test(fin.tip), 'the finish date of A14 links to A14, field "finish", engine CPM', fin && fin.tip);
  const [d] = await ask(fresh, 'What is the project duration?'), rd = sourceReply(fresh, d, 'What is the project duration?');
  const dur = rd.nums.find(n => d.text.slice(n.at, n.at + n.len) === String(fresh.span(fresh.baseline)));
  ok(dur && /project duration/.test(dur.tip) && dur.to && dur.to[0] === 'gantt', 'the project duration links to the project value and opens the Gantt', dur && dur.tip);
  await settle(); const stored = fresh.state.agent.msgs.find(x => x.t === d.t);
  ok(stored.nums && stored.nums.length === rd.nums.length && !stored.warn && annotate(fresh, d.t) === null, 'agentPush stores the links on the message in the thread, once');
  const bits = read('../src/views/AgentBits.jsx'), tab = read('../src/views/AgentTab.tsx'), chat = (read('../src/state/agentChat.ts') + read('../src/state/agentChatTurns.ts'));
  ok(/<Markdown text=\{m\.text\} nums=\{m\.nums\} onNum=\{v\.onAgNum\} \/>/.test(tab) && /nums: m\.nums \|\| null/.test(chat) && /out\.onAgNum = /.test(chat) && /<button key=\{n\.at\} type="button" className="num-src"[^>]*title=\{n\.tip\} aria-label=/.test(bits),
    'the thread renders each as a button with the source as tooltip and accessible name; a click opens the activity or the screen');
}

section('AST-013 / NFR-012 the audit catches an invented number, date or activity');
{
  const fresh = mk(), q = 'What is the project duration?', [m] = await ask(fresh, q), span = String(fresh.span(fresh.baseline));
  const tampered = (text) => sourceReply(fresh, { ...m, text }, q);
  ok(tampered(m.text.replace(span, '9417')).unsourced.includes('9417'), 'a duration the engine did not compute is reported as unsourced');
  ok(tampered(m.text.replace(/\d\d-[A-Za-z]{3}-\d\d/, '31-Dec-99')).unsourced.includes('31-Dec-99'), 'a date no activity or project value has is reported as unsourced');
  ok(tampered(m.text + ' A99 is late.').unknownIds.includes('A99'), 'an activity ID the project does not have is reported');
  ok(!tampered(m.text).unsourced.length, 'the untouched reply has none');
}

section('AGT-010 / AST-013 edit proposals, structural proposals, Accept and Reject');
{
  const kinds = new Set();
  for (const [kind, q] of EDITS) {
    const a2 = mk(), [m] = await ask(a2, q), r = sourceReply(a2, m, q), P = m.proposal;
    if (P) kinds.add(P.kind);
    ok(P && P.kind === kind && P.status === 'pending' && !r.unsourced.length && !r.unknownIds.length, `${kind}: "${q}" is a pending proposal, numbers sourced`, (P && P.kind) + ' · ' + r.unsourced.join(',') + ' · ' + m.text.slice(0, 160));
    const snap = JSON.stringify(a2.project);
    a2.agentDecide(a2.state.agent.msgs.find(x => x.proposal).t, true);
    const acc = a2.state.agent.msgs[a2.state.agent.msgs.length - 1], ra = sourceReply(a2, acc, q);
    ok(JSON.stringify(a2.project) !== snap && /Edits accepted/.test(acc.text) && !ra.unsourced.length && ra.nums.length >= 3, `  Accept: "${acc.text.replace(/\n/g, ' ')}" · numbers sourced`, ra.unsourced.join(','));
  }
  ok(Agent.EDIT_OPS.every(k => kinds.has(k)), 'every edit operation of agent.js is audited', Agent.EDIT_OPS.filter(k => !kinds.has(k)).join(', '));
  for (const [type, q] of STRUCT) {
    const a2 = mk(), [m] = await ask(a2, q), r = sourceReply(a2, m, q), P = m.proposal;
    ok(P && P.structural && (P.structural.type || 'add') === type && !r.unsourced.length && !r.unknownIds.length, `${type}: "${q}" is a pending structural proposal, numbers sourced`, JSON.stringify(P && P.structural && P.structural.type) + ' · ' + r.unsourced.join(',') + ' · ' + m.text.slice(0, 160));
  }
  const a3 = mk(), snap = JSON.stringify(a3.project); await ask(a3, EDITS[2][1]);
  a3.agentDecide(a3.state.agent.msgs.find(x => x.proposal).t, false);
  const rej = a3.state.agent.msgs[a3.state.agent.msgs.length - 1];
  ok(JSON.stringify(a3.project) === snap && /rejected/.test(rej.text) && !sourceReply(a3, rej, '').total, 'Reject: the schedule is unchanged and the reply states no number');
}

section('AGT-010 / AST-013 a Spider project: the numbers are traced to the Spider plan the Gantt shows (dates with the time, floats in hours)');
{
  const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' }), asg = (op, rc) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });
  // the project of test-agent-spider.mjs: S -> A 16 h -> C 8 h -> E 8 h ; S -> B 8 h -> D 8 h -> E ; F 8 h alone
  const spj = build({
    acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' }), act('D', 8, { Name: 'Drainage trenching' }), act('E', 8, { Name: 'Handover' }), act('F', 8, { Name: 'Fencing' })],
    links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
    over: { resources: [res('R1', 1), res('R2', 2)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('F', 'R2')] },
  });
  const sp = makeApp(SP.spiderToProject(spj).project, { custom: true }); sp.agentAnalysis = async () => null;
  ok(sp.spiderOn(), 'the project runs on the Spider profile');
  for (const [q, min] of [['When does #A finish?', 2], ['What is the total float of #B?', 1], ['What is the project duration?', 2], ['Show critical path', 2], ['Which activities have zero float?', 1], ['Which activity has the most drag?', 1]]) {
    const [m] = await ask(sp, q), r = sourceReply(sp, m, q);
    ok(!r.unsourced.length && !r.unknownIds.length && r.nums.length >= min, `"${q}" · ${r.nums.length} sourced: ${m.text.split('\n')[0].slice(0, 110)}`, r.unsourced.join(', ') + ' · ' + r.nums.length + ' · ' + m.text.slice(0, 300));
  }
  const [m] = await ask(sp, 'When does #A finish?'), r = sourceReply(sp, m, 'When does #A finish?');
  ok(r.nums.some(n => m.text.slice(n.at, n.at + n.len) === '02/01/24 17:00' && n.id === 'A' && /Spider CPM/.test(n.tip)), 'the finish of A (02/01/24 17:00) links to A on the Spider CPM', JSON.stringify(r.nums));
}

section('AST-013 missing data: the agent asks or refuses, proposes nothing and states no number');
for (const [what, q, re] of MISSING) {
  const a2 = mk(), snap = JSON.stringify(a2.project), [m] = await ask(a2, q), r = sourceReply(a2, m, q);
  ok(re.test(m.text) && !m.proposal && !r.total && JSON.stringify(a2.project) === snap, `${what}: "${m.text.split('\n')[0]}"`, m.text.slice(0, 200) + ' · numbers ' + r.total);
}
{
  const a2 = mk(); for (const a of a2.project.activities) a.crash = null;
  const [m] = await ask(a2, 'What should I crash?');
  ok(/No activity has crash data/.test(m.text) && !m.proposal, 'crash advice without crash data says so instead of estimating a cost');
}

section('AST-013 / AGT-010 analysis answers on an open project with nothing saved: never the demo tables, never an unknown activity, every number cited');
{
  const p2 = E.datasets.construction(), env = { schedule: scheduleApi({ E, project: p2 }), project: p2, meta: { name: 'Tower', rev: 'rev 01', dataDate: '01/07/2024', startDate: START }, parity: null, isDemo: false, F: null, sim: null, monthly: null, crash: [] };
  const md = (parts) => (parts || []).map(x => (typeof x === 'string' ? x : '**' + x.b + '**')).join(''), ids = new Set(p2.activities.map(a => a.id)), bad = [];
  let cited = 0;
  for (const pr of AT.ANALYSIS_PRESETS) {
    const q = AT.presetQuestion(pr, p2), a = AT.answerAnalysis(q, env);
    if (!a || !a.record) { bad.push(pr.key + ': no answer'); continue; }
    // the message agentChat builds from it: text, record, the screen it opens
    const m = { role: 'agent', text: md(a.text) + (a.meta ? '\n\n' + a.meta : ''), record: a.record, refs: a.ref ? [{ kind: 'screen', label: a.ref.label, to: a.ref.to }] : [] };
    const r = sourceReply(app, m, q);
    if (a.record.demo !== false) bad.push(pr.key + ': demo record');
    if ((a.record.ids || []).some(id => !ids.has(id))) bad.push(pr.key + ': unknown activity');
    if (r.unsourced.length || r.nums.some(n => !n.tip)) bad.push(pr.key + ': ' + r.unsourced.join(','));
    cited += r.nums.length;
  }
  ok(!bad.length && cited > 0, `${AT.ANALYSIS_PRESETS.length} analysis questions: record.demo is false, every activity exists, ${cited} numbers carry the module, version and data date`, bad.join(' | '));
}

section('AST-013 / AGT-010 a model reply: numbers and IDs that are not in the schedule are flagged on the message');
{
  const model = (reply) => { const a2 = mk(); a2.state.agent.model = { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test' } } }; a2.refreshAiUsage = () => {}; a2.modelStore = { chat: async () => reply }; return a2; };
  const q = 'Tell me about the roof sequence';
  const good = model({ text: `A16 Roof structure takes ${p.activities.find(a => a.id === 'A16').dur} days and has 0 days of float.` }), [g] = await ask(good, q);
  await settle(); const gs = good.state.agent.msgs.find(x => x.t === g.t);
  ok(/^llm:/.test(gs.mode) && gs.nums.length === 2 && !gs.warn && !(gs.refs || []).some(x => x.kind === 'untraced'), 'a model reply that states the engine values: two links, no warning', JSON.stringify(gs.nums));
  const bad = model({ text: 'A16 Roof structure takes 250 days and A99 is late.' }), [b] = await ask(bad, q);
  await settle(); const bs = bad.state.agent.msgs.find(x => x.t === b.t);
  const srcCheck = sourceReply(bad, { role: 'agent', mode: 'llm:test', text: 'A16 Roof structure takes 250 days and A99 is late.' }, q);
  ok(bs.warn && /could not verify/i.test(bs.text) && !/250/.test(bs.text) && srcCheck.unsourced.includes('250') && srcCheck.unknownIds.includes('A99'), 'a model reply with an invented duration and an unknown activity is held and flagged as untraced', bs.text);
  // the model can never edit directly: a tool call goes through normalizeArgs and resolveEditIntent, an invalid one proposes nothing
  const tool = model({ toolArgs: { op: 'set_duration', value: 4, activities: ['A20'] } }), snapT = JSON.stringify(tool.project), [t] = await ask(tool, 'Please sort out the windows');
  ok(JSON.stringify(tool.project) === snapT && (!t.proposal || t.proposal.status === 'pending'), 'a model tool call changes nothing: at most a pending proposal', t.text.slice(0, 120));
  const junk = model({ toolArgs: { op: 'delete_everything', value: 'x', activities: ['A99'] } }), snapJ = JSON.stringify(junk.project), [j] = await ask(junk, 'Please sort out the windows');
  ok(JSON.stringify(junk.project) === snapJ && !j.proposal, 'a tool call the rules cannot resolve gives no proposal', j.text.slice(0, 120));
}

section('AGT-002 every chat tool has a tier T0-T3; the gate runs before the tool');
{
  const rank = T.tierRank, chat = (read('../src/state/agentChat.ts') + read('../src/state/agentChatTurns.ts'));
  const named = [...new Set([...chat.matchAll(/gate\('([a-z_:]+)'/g)].map(x => x[1]))].filter(t => t !== 'q:');
  ok(named.length >= 7 && named.every(t => T.TOOL_TIER[t]) && T.tierOf('accept') === 'T2' && T.tierOf('reject') === 'T0', `every tool agentSend names is in the tier table (${named.join(', ')}); Accept is T2`, named.filter(t => !T.TOOL_TIER[t]).join(', '));
  ok(R.TOOL_TIER === T.TOOL_TIER && R.tierOf('export_xer') === 'T3' && T.tierOf('mystery_tool') === 'T3' && !T.toolGate('mystery_tool', 'model').ok && T.toolGate('mystery_tool').ok,
    'routines and the chat share one table; an unknown tool counts as T3 and only the planner may run it');
  // what a turn really did, measured: a download is T3, a replanned or edited schedule is T2, a proposal card is T1, anything else T0
  let downloads = 0; const realUrl = URL.createObjectURL; URL.createObjectURL = () => { downloads++; return 'blob:test'; };
  const run = async (q, by) => {
    const a = mk(), snap = JSON.stringify(a.project); let opt = 0; a.runOptimize = () => { opt++; }; downloads = 0;
    const n = a.state.agent.msgs.length; await a.agentSend(q, by); const [m] = a.state.agent.msgs.slice(n).filter(x => x.role === 'agent');
    const did = downloads ? 'T3' : (a.leveled || opt || JSON.stringify(a.project) !== snap) ? 'T2' : m.proposal ? 'T1' : 'T0';
    return { a, m, did };
  };
  const low = [], seen = {};
  for (const [type, q] of QUERIES) {
    const { m, did } = await run(q), want = T.tierOf('q:' + type);
    seen[want] = (seen[want] || 0) + 1;
    if (m.tool !== 'q:' + type || m.tier !== want || rank(did) > rank(want) || (m.proposal && m.proposal.status !== 'pending')) low.push(`${type}: table ${want}, reply ${m.tool} ${m.tier}, did ${did}`);
  }
  ok(!low.length && seen.T0 >= 15 && seen.T1 >= 4 && seen.T2 === 1 && seen.T3 === 1, `every query type runs at or below its tier: no read (T0) proposes, replans or downloads (${JSON.stringify(seen)})`, low.join(' | '));
  const prop = [];
  for (const [kind, q] of [...EDITS, ...STRUCT]) { const { m, did } = await run(q); if (m.tier !== 'T1' || did !== 'T1' || m.proposal.status !== 'pending') prop.push(kind + ' ' + m.tool + ' ' + m.tier + ' ' + did); }
  ok(!prop.length, 'every edit and structural request is T1: a pending proposal, the schedule unchanged', prop.join(' | '));
  // a caller that is not the planner: the model stops at a proposal, anything else may only read
  const blocked = [];
  for (const [by, q, tier] of [['model', 'Level resources', 'T2'], ['model', 'Optimize', 'T2'], ['model', 'Export a sample PDF summary', 'T3'], ['routine', 'Add 2 days to #A13', 'T1'], ['routine', 'Remove activity #A12', 'T1'], ['routine', 'Fix open ends', 'T1'], ['routine', 'Compare add 5 days to #A13 vs add 10 days to #A13', 'T1']]) {
    const { m, did } = await run(q, by);
    if (did !== 'T0' || m.tier !== tier || !m.warn || !/Nothing was run/.test(m.text)) blocked.push(`${by} "${q}": ${m.tier} did ${did} · ${m.text.slice(0, 60)}`);
  }
  ok(!blocked.length, 'a tool above the caller\'s tier does not run: no levelling, search, download or proposal; the reply says so', blocked.join(' | '));
  URL.createObjectURL = realUrl;
  const rd = await run('When does #A14 finish?', 'routine'), mp = await run('Add 2 days to #A13', 'model');
  ok(rd.m.tier === 'T0' && !rd.m.warn && /A14/.test(rd.m.text) && mp.did === 'T1' && mp.m.proposal.status === 'pending', 'below the boundary the tool runs: a read for any caller, a proposal for the model');
  const snap = JSON.stringify(mp.a.project), st = () => mp.a.state.agent.msgs.find(x => x.t === mp.m.t).proposal.status;
  mp.a.agentDecide(mp.m.t, true, false, 'model');
  const held = st() === 'pending' && JSON.stringify(mp.a.project) === snap;
  mp.a.agentDecide(mp.m.t, true);
  ok(held && st() === 'accepted' && JSON.stringify(mp.a.project) !== snap, 'Accept (T2) is the planner\'s: the model cannot accept its own proposal, the planner\'s Accept applies it', st());
}

section('AGT-001 the chat agent keeps the contract of the typed schedule API: it reads, it proposes a change set, only Accept commits');
{
  const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o) && !ArrayBuffer.isView(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
  const wrote = [], notSet = []; let n = 0;
  for (const [kind, q] of [...QUERIES, ...EDITS, ...STRUCT, ...MISSING.map(x => ['missing', x[1]])]) {
    const a = mk(); freeze(a.project); // a write to the open schedule throws (modules are strict)
    try {
      const [m] = await ask(a, q), P = m.proposal; n++;
      if (P) { const e = validateChangeSet({ label: P.summary, edits: edits(m) }); if (e || P.status !== 'pending') notSet.push(kind + ': ' + (e || P.status)); }
    } catch (e) { wrote.push(kind + ' "' + q + '": ' + e.message); }
  }
  ok(n >= 40 && !wrote.length, `${n} chat turns (every query type, edit operation and structural request) on a frozen schedule: none writes to it`, wrote.join(' | '));
  ok(!notSet.length, 'every proposal of the chat is a valid change set of the schedule API (label + edits), pending until Accept', notSet.join(' | '));
}

section('NFR-007 the first step is on screen well within 3 s, however slow the model is');
{
  // a model that never answers: the turn must already show its processing log
  const a = mk(); a.state.agent.model = { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test' } } }; a.refreshAiUsage = () => {}; a.modelStore = { chat: () => new Promise(() => {}) };
  const t0 = performance.now(); a.agentSend('Tell me about the roof sequence'); // not awaited: it never settles
  const ag = a.state.agent, last = ag.msgs[ag.msgs.length - 1];
  ok(ag.busy && ag.busySteps.length >= 1 && ag.busySteps[0].label && last.role === 'user' && performance.now() - t0 < 100,
    `the question and the processing log (${ag.busySteps.length} steps) are in the state before the first await, with the model still silent`, Math.round(performance.now() - t0) + ' ms');
  await new Promise(r => realTimeout(r, 50));
  ok(a.state.agent.busy && a.state.agent.msgs[a.state.agent.msgs.length - 1].role === 'user', 'while the model is silent the turn stays busy: no reply is made up');
  // the log is the turn's live trace: the thread shows every step as it lands, with no timed reveal (views/AgentBits.jsx ProcessingSteps)
  const bits = read('../src/views/AgentBits.jsx'), tab = read('../src/views/AgentTab.tsx');
  ok(!/setVisible|setTimeout/.test(bits.slice(bits.indexOf('export function ProcessingSteps'), bits.indexOf('export function StepsFold'))) && /<ProcessingSteps steps=\{v\.agBusySteps\} active/.test(tab),
    'the thread shows each step the moment the turn records it (no reveal timer)');
  // a rule answer with the real clock: no hold, the reply keeps the steps it really ran
  globalThis.setTimeout = realTimeout;
  const b = mk(), t1 = performance.now(); await b.agentSend('When does #A14 finish?');
  const ms = performance.now() - t1, rep = b.state.agent.msgs.filter(m => m.role === 'agent').pop();
  ok(ms < 3000 && rep && rep.elapsedMs < 3000 && (rep.steps || []).length >= 2 && rep.steps[0].id === 'read', `a rule answer is complete in ${Math.round(ms)} ms and keeps its processing log (${(rep && rep.steps || []).map(s => s.id).join(',')})`);
}

console.log(fails ? `\n${fails} check(s) failed` : '\nAll PlanLab wave 3 agent checks passed');
process.exit(fails ? 1 : 0);
