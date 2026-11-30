// Agent insights (agent/insights.js): the dock's "Suggestions / sync" posts several insights on a project that has no agent history. They are the chat's OWN
// answers to four questions (critical path and finish, DCMA health, highest drag, overloaded resources) plus a start-here line, so every number equals what the
// chat says for the same question, on the day grid and on a Spider project. Deterministic, never edits the schedule, never needs a model.
//
// Usage: node scripts/test-agent-insights.mjs
import * as Agent from '../src/agent/agent.js';
import * as SP from '../src/io/spider.js';
import { createSessions } from '../src/agent/sessions.js';
import { buildInsights, hasAgentHistory, runInsights, readInsightsOn, writeInsightsOn, INSIGHT_QUESTIONS as Q } from '../src/agent/insights.js';
import { loadKit } from './agent-harness.mjs';
import { build, act, link } from './spider-synth.mjs';

const { makeApp, E } = await loadKit();
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const ask = (app, msg) => app.agentAnswerQuery(Agent.matchQuery(app.project, msg, {}));
const answerOf = (app) => (q) => app.agentAnswerQuery(q);
const bullets = (item) => item.lines.filter(l => l.startsWith('- ')).map(l => l.slice(2));

// S (milestone) -> A 16 h (R1) -> C 8 h -> E 8 h ; S -> B 8 h (R1) -> D 8 h -> E ; F 8 h alone (R2)   (the project of test-agent-spider.mjs)
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc, number = 1) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100' });
const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' }), act('D', 8, { Name: 'Drainage trenching' }), act('E', 8, { Name: 'Handover' }), act('F', 8, { Name: 'Fencing' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
  over: { resources: [res('R1', 1), res('R2', 2)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('F', 'R2')] },
});
const openSpider = () => { const { project } = SP.spiderToProject(spiderFile()); return makeApp(project, { custom: true }); };

await t('construction demo: every insight is the chat answer to its question', async () => {
  const app = makeApp(E.buildConstruction());
  const r = await buildInsights({ project: app.project, answer: answerOf(app) });
  ok(r.items.map(i => i.id).join() === 'critical,health,drag,resources', 'four insights in order: ' + r.items.map(i => i.id).join());
  const crit = r.items[0], chat = ask(app, Q.critical).text.split('\n');
  ok(crit.q === Q.critical && bullets(crit)[0] === chat[0], 'critical path + finish line equals the chat: ' + bullets(crit)[0]);
  ok(/finish/i.test(chat[0]) && /critical activities/.test(chat[0]), 'and it states the finish date');
  const health = r.items[1], hchat = ask(app, Q.health).text.split('\n');
  ok(bullets(health)[0] === hchat[0] && /score \d+\/100/.test(hchat[0]), 'health headline (score) equals the chat: ' + bullets(health)[0]);
  const bad = hchat.filter(l => /^(FAIL|WARN) — /.test(l)), rank = (l) => (l.startsWith('FAIL') ? 0 : 1);
  const want = [...bad].sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  ok(JSON.stringify(bullets(health).slice(1)) === JSON.stringify(want), 'worst checks: FAIL before WARN, at most 3, same text as the chat (' + want.length + ')');
  const drag = r.items[2], dchat = ask(app, Q.drag).text.split('\n');
  ok(bullets(drag)[0] === dchat[0] && bullets(drag).slice(1).join('|') === dchat.slice(1, 4).join('|'), 'top 3 drag rows equal the chat: ' + bullets(drag).slice(1).join(' | '));
  ok(bullets(drag).length <= 4, 'at most 3 rows under the heading');
  const ov = r.items[3], ochat = ask(app, Q.overload).text.split('\n');
  ok(bullets(ov)[0] === ochat[0], 'overload line equals the chat: ' + bullets(ov)[0]);
  ok(/^\*\*Start here/.test(r.startHere) || /^Start here/.test(r.startHere), 'a start-here line: ' + r.startHere);
  ok(r.markdown.includes(bullets(crit)[0]) && r.markdown.includes(r.startHere) && /nothing was changed/i.test(r.markdown), 'the markdown carries the lines, the start-here line and says nothing was changed');
});

await t('deterministic and read-only: the same text twice, the schedule untouched', async () => {
  const app = makeApp(E.buildConstruction());
  const before = JSON.stringify(app.project) + '|' + app.baseline.makespan + '|' + app.state.agent.msgs.length;
  const a = await buildInsights({ project: app.project, answer: answerOf(app) }), b = await buildInsights({ project: app.project, answer: answerOf(app) });
  ok(a.markdown === b.markdown, 'two runs give the same markdown (' + a.markdown.length + ' chars)');
  ok(before === JSON.stringify(app.project) + '|' + app.baseline.makespan + '|' + app.state.agent.msgs.length, 'project, CPM and chat are untouched');
  ok(!a.items.some(i => i.proposal), 'no proposal anywhere');
});

await t('Spider project: the insights are the Spider answers the Gantt shows', async () => {
  const app = openSpider();
  ok(app.spiderOn(), 'runs on the Spider profile');
  const r = await buildInsights({ project: app.project, answer: answerOf(app) });
  const crit = ask(app, Q.critical).text.split('\n')[0];
  ok(bullets(r.items[0])[0] === crit && /Spider CPM/.test(crit) && /wd/.test(crit), 'critical + finish in working days, from the Spider CPM: ' + crit);
  const d = ask(app, Q.drag).text.split('\n');
  ok(/Spider CPM/.test(d[0]) && bullets(r.items[2])[1] === d[1] && /A Bulk excavation/.test(d[1]), 'drag rows equal the chat (and the Gantt column): ' + d[1]);
  ok(!bullets(r.items[2]).some(l => /Gantt drag column/.test(l)), 'the footer sentence of the chat answer is not a row');
  ok(r.items[3].lines.some(l => /resource-days|Zero overloaded/.test(l)), 'resources line present: ' + bullets(r.items[3])[0]);
});

await t('overloaded resources add their peak demand (the chat answer to the resource question)', async () => {
  const p = E.buildConstruction();
  const r0 = p.resources[0];
  const app = makeApp(p);
  app.leveled = null;
  const fake = async (q) => (q.type === 'overload_days' ? { text: `5 overloaded resource-days across 1 resource:\n${r0.name}: 5 over-capacity days\nThe plan is not executable. Run "Level resources" to resolve.` }
    : q.type === 'dcma' ? { text: 'Schedule health (metric set: test, score 100/100): 13 pass · 0 warn · 0 fail.\nAll checks clean.' } : app.agentAnswerQuery(q));
  const r = await buildInsights({ project: p, answer: fake });
  const peak = (await app.agentAnswerQuery({ type: 'resource', resource: r0 })).text;
  ok(bullets(r.items[3]).includes(peak) && /peak demand/.test(peak) && bullets(r.items[3]).includes(`${r0.name}: 5 over-capacity days`), 'overloaded days and peak demand of ' + r0.name + ' (the chat resource answer): ' + peak);
  ok(/Level resources/.test(r.startHere), 'overload with healthy checks: start here levels the resources: ' + r.startHere);
  const f = await buildInsights({ project: p, answer: async (q) => (q.type === 'dcma' ? { text: 'Schedule health (metric set: test, score 40/100): 5 pass · 0 warn · 2 fail.\nFAIL — Missing logic: 3 open ends\nFAIL — Leads: 1 lead\nWARN — High float: 9' } : fake(q)) });
  ok(/fix "Missing logic"/.test(f.startHere), 'a failing health check leads before the overload: ' + f.startHere);
});

await t('a project with no activities: one insight, the chat is never asked', async () => {
  const app = makeApp(E.buildConstruction());
  let asked = 0;
  const r = await buildInsights({ project: { ...app.project, activities: [] }, answer: async () => { asked++; return { text: 'x' }; } });
  ok(asked === 0 && r.items.length === 1 && r.items[0].id === 'empty', 'one "empty" insight, no question asked');
  ok(/no activities/i.test(r.markdown) && /^\*\*Start here/.test(r.startHere), 'says so and gives a start-here line: ' + r.startHere);
});

await t('one failing answer is shown as an error line; the others still appear', async () => {
  const app = makeApp(E.buildConstruction());
  const r = await buildInsights({ project: app.project, answer: async (q) => { if (q.type === 'dcma') throw new Error('checks exploded'); return app.agentAnswerQuery(q); } });
  ok(r.items.length === 4 && /Could not compute: checks exploded/.test(bullets(r.items[1])[0]), 'health shows the error: ' + bullets(r.items[1])[0]);
  ok(/finish/i.test(bullets(r.items[0])[0]), 'the critical-path insight is still there');
  let threw = false;
  try { await buildInsights({ project: app.project, answer: async () => { throw new Error('all down'); } }); } catch (e) { threw = /all down/.test(e.message); }
  ok(threw, 'when every answer fails the build throws, so the dock can show the error');
});

await t('hasAgentHistory: a session with an agent message for this project and version', () => {
  const S = createSessions(mem());
  const tag = { project: 'SYN', version: 'Update 1' };
  ok(!hasAgentHistory(S.list(), tag), 'no sessions: no history');
  const s1 = S.create({ project: 'SYN', version: 'Update 1' }); // created, nothing said yet
  ok(!hasAgentHistory(S.list(), tag), 'an empty session is not history');
  S.save(s1.id, [{ t: 1, role: 'user', text: 'hi' }]);
  ok(!hasAgentHistory(S.list(), tag), 'a user message alone is not agent work');
  S.save(s1.id, [{ t: 1, role: 'user', text: 'hi' }, { t: 2, role: 'agent', text: 'hello' }]);
  ok(hasAgentHistory(S.list(), tag), 'user + agent message: history');
  ok(!hasAgentHistory(S.list(), { project: 'SYN', version: 'Update 2' }) && !hasAgentHistory(S.list(), { project: 'OTHER', version: 'Update 1' }), 'another version or another project has none');
});

await t('runInsights: posts one generated message; the session is titled Insights', async () => {
  const app = makeApp(E.buildConstruction());
  const S = createSessions(mem());
  app.sessions = S;
  const out = await runInsights(app);
  const msgs = app.state.agent.msgs;
  ok(out.posted && msgs.length === 1 && msgs[0].role === 'agent' && msgs[0].generated === 'insights', 'one agent message tagged generated=insights');
  ok(/critical activities/.test(msgs[0].text) && /Start here/.test(msgs[0].text), 'it carries the insight text');
  const s = S.create({ project: 'SYN', version: '' });
  S.save(s.id, msgs);
  ok(S.get(s.id).title === 'Insights', 'a chat that starts with an insight is titled Insights: ' + S.get(s.id).title);
  const again = await runInsights(app, { auto: true });
  ok(!again.posted && again.skipped === 'history' && app.state.agent.msgs.length === 1, 'auto run on a project that now has history does nothing');
  const manual = await runInsights(app);
  ok(manual.posted && app.state.agent.msgs.length === 2 && app.state.agent.msgs[1].generated === 'insights', 'a manual run appends a fresh insights message');
  app.state.agent.busy = true;
  const busy = await runInsights(app);
  ok(!busy.posted && busy.skipped === 'busy' && app.state.agent.msgs.length === 2, 'a busy chat is left alone');
});

await t('the on / off choice (shared with Skedy\'s first look): localStorage, default on, a blocked store does not throw', () => {
  const st = mem();
  ok(readInsightsOn(st) === true, 'default on');
  writeInsightsOn(st, true);
  ok(readInsightsOn(st) === true && st.getItem('airl.agent.insights.v1') === '{"on":true}', 'on is stored under airl.agent.insights.v1');
  writeInsightsOn(st, false);
  ok(readInsightsOn(st) === false, 'off again');
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  ok(readInsightsOn(bad) === true && writeInsightsOn(bad, true) === false, 'a blocked store reads the default (on) and reports the failed write');
  ok(readInsightsOn({ getItem: () => '{nope' }) === true, 'a corrupt value reads the default (on)');
});

// "Analyze this schedule": the last rules step answers with the insights, not the help text (state/agentChat.js)
{
  const { wantsOverview, OVERVIEW_PICK } = await import('../src/agent/insights.js');
  for (const m of ['Analyze this schedule', 'analyse the programme', 'Please analyze this sched', 'Review this project', 'give me an overview of the plan', 'Summarize this XER', 'check it', 'Tolong analisa jadwal ini'])
    ok(wantsOverview(m), 'overview wording: ' + m);
  for (const m of ['Add 2 days to #Piling', 'hello', 'analyze #A100', 'What is the P80 finish?'])
    ok(!wantsOverview(m), 'not an overview: ' + m);
  ok(JSON.stringify(OVERVIEW_PICK) === '["critical","health","drag","resources","float"]', 'overview sections: critical, health, drag, resources, float');
  const ag = ((await import('node:fs')).readFileSync(new URL('../src/state/agentChat.js', import.meta.url), 'utf8') + (await import('node:fs')).readFileSync(new URL('../src/state/agentChatTurns.js', import.meta.url), 'utf8'));
  const iOv = ag.indexOf('IN.wantsOverview(msg)'), iHelp = ag.indexOf("text: 'I can query the schedule or propose edits.");
  ok(iOv > 0 && iHelp > iOv && ag.indexOf("if (cat) { gate('kb_answer'); await reply(cat.reply); return; }") < iOv, 'the overview sits after every other rules answer and before the help text');
}

console.log(fails ? `\n✗ agent-insights: ${fails} check(s) failed (${passes} passed)` : `\n✓ agent-insights suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
