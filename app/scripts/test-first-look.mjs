// Skedy's first look (agent/firstLook.js, agent/firstLookOn.js): on by default; once per project version; offline the shown answers ARE the rule
// answers (buildInsights); online the model only rewrites them and falls back on failure, timeout, a tool call or an ungrounded number; the learning
// rank on hand-made usage; read-only (no proposal, the schedule untouched, a model tool call never reaches the plan). No model, no browser.
//
// Usage: node scripts/test-first-look.mjs
import * as Agent from '../src/agent/agent.js';
import * as F from '../src/agent/firstLook.js';
import * as On from '../src/agent/firstLookOn.js';
import { buildInsights, readInsightsOn } from '../src/agent/insights.js';
import { createSessions } from '../src/agent/sessions.js';
import { bus } from '../src/workspace/logic/viewBus.js';
import { buildCommands } from '../src/workspace/logic/commands.js';
import { loadKit } from './agent-harness.mjs';

const { makeApp, E } = await loadKit();
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const reset = () => { bus.set(On.ON_BUS, undefined); bus.set(On.LOOK_BUS, undefined); globalThis.localStorage = mem(); };

// an app with an open Projects-store version (projActive), sessions, and an optional model (app.modelChatOf)
const openApp = ({ version = 'c1', model = null } = {}) => {
  const app = makeApp(E.buildConstruction());
  app.sessions = createSessions(mem());
  app.agentProjectTag = () => ({ project: 'P1', version });
  app.projActive = () => ({ project: { id: 'p1' }, cutoff: { id: version } });
  app.modelChatOf = () => model;
  return app;
};
const answerOf = (app) => (q) => app.agentAnswerQuery(q);

await t('the setting: on by default, one shared value, a blocked or corrupt store reads on', () => {
  reset();
  ok(On.readFirstLookOn(mem()) === true && readInsightsOn(mem()) === true, 'nothing stored: on (and the dock name readInsightsOn is the same reader)');
  const st = mem();
  On.writeFirstLookOn(st, false);
  ok(On.readFirstLookOn(st) === false && st.getItem('airl.agent.insights.v1') === '{"on":false}', 'off is stored under airl.agent.insights.v1');
  ok(On.readFirstLookOn({ getItem() { throw new Error('blocked'); } }) === true && On.readFirstLookOn({ getItem: () => '{nope' }) === true, 'blocked or corrupt: on');
  ok(On.writeFirstLookOn({ setItem() { throw new Error('blocked'); } }, true) === false, 'a refused write reports false');
  const app = openApp();
  On.setFirstLookOn(app, false);
  ok(On.firstLookOn() === false && globalThis.localStorage.getItem('airl.agent.insights.v1') === '{"on":false}', 'setFirstLookOn writes the store and the bus');
  const cmd = buildCommands({ app: {}, features: [], views: [], role: 'planner', projects: [] }).find(c => c.id === 'first-look-toggle');
  ok(!!cmd && typeof cmd.run === 'function', 'the palette / Home menu command first-look-toggle exists');
  cmd.run({ state: { ready: false } });
  ok(On.firstLookOn() === true, 'running it flips the setting back on');
});

await t('offline: once per project version, and what shows is the rule answers', async () => {
  reset();
  const app = openApp();
  const r = await F.firstLookOnOpen(app);
  const rules = await buildInsights({ project: app.project, answer: answerOf(app) });
  const msgs = app.state.agent.msgs;
  ok(r.ran && r.posted && r.source === 'rules', 'ran, posted, from the rules');
  ok(msgs.length === 1 && msgs[0].text === rules.markdown && msgs[0].generated === 'insights' && msgs[0].mode === 'rules', 'the Assist message is exactly the rule answers (buildInsights markdown)');
  const look = bus.get(On.LOOK_BUS);
  eq(look.items.map(i => i.id), ['critical', 'health', 'drag', 'resources'], 'Home shows the four default questions');
  ok(look.key === 'p1|c1' && look.source === 'rules' && look.items[0].line === rules.items[0].lines[0].slice(2), 'Home line 1 is the chat\'s critical-path answer: ' + look.items[0].line);
  const again = await F.firstLookOnOpen(app);
  ok(!again.ran && again.skipped === 'seen' && app.state.agent.msgs.length === 1, 'the same version again: nothing re-runs, nothing is posted twice');
  app.projActive = () => ({ project: { id: 'p1' }, cutoff: { id: 'c2' } }); app.agentProjectTag = () => ({ project: 'P1', version: 'c2' });
  app.state.agent.msgs = [];
  const v2 = await F.firstLookOnOpen(app);
  ok(v2.ran && bus.get(On.LOOK_BUS).key === 'p1|c2', 'a new version runs once more');
});

await t('firstLookCheck (the didUpdate hook): runs on a key change only, never with the setting off or no open schedule', async () => {
  reset();
  const app = openApp();
  On.firstLookCheck(app);
  ok(app._firstLookKey === 'p1|c1', 'the open key is recorded');
  await new Promise(r => setTimeout(r, 300)); for (let i = 0; i < 50 && bus.get(On.LOOK_BUS, {}).status !== 'ready'; i++) await new Promise(r => setTimeout(r, 50));
  ok(bus.get(On.LOOK_BUS).status === 'ready' && app.state.agent.msgs.length === 1, 'a schedule opened: the first look ran (Home + Assist)');
  On.firstLookCheck(app);
  ok(app.state.agent.msgs.length === 1, 'an update with the same key does nothing');
  reset();
  const off = openApp(); On.writeFirstLookOn(globalThis.localStorage, false);
  On.firstLookCheck(off); await new Promise(r => setTimeout(r, 300));
  ok(off.state.agent.msgs.length === 0 && bus.get(On.LOOK_BUS, null) === null, 'setting off: nothing runs, nothing shows');
  const none = openApp(); none.projActive = () => null;
  ok(On.openKey(none) === '' && (await F.firstLookOnOpen(none)).skipped === 'off', 'no open schedule (projActive empty): nothing');
});

await t('online sync: the model rewrites the same facts; failure, timeout, a tool call or a new number keep the rule answers', async () => {
  reset();
  const app0 = openApp();
  const offline = await buildInsights({ project: app0.project, answer: answerOf(app0) });
  const firstNums = (offline.items[0].lines[0].match(/\d+/g) || []).slice(0, 2).join(' and ');
  const good = async () => ({ toolArgs: null, text: 'The plan has critical work; see ' + firstNums + '.' });
  let seen = null;
  const s = await F.syncFirstLook({ offline, chat: async (sys, msgs) => { seen = { sys, msgs }; return good(); }, model: 'Test · m1', name: 'Demo' });
  ok(s.source === 'model' && /synced with Test · m1/.test(s.text) && /nothing was changed/.test(s.text), 'a grounded reply is used and marked synced with the model');
  ok(seen.msgs.length === 1 && seen.msgs[0].content === offline.markdown && /do not call any tool/i.test(seen.sys), 'the model is given only the rule answers and told not to edit');
  ok((await F.syncFirstLook({ offline, chat: async () => { throw new Error('HTTP 500'); } })).source === 'rules', 'a failing model: the rule answers stay');
  const slow = await F.syncFirstLook({ offline, chat: () => new Promise(() => {}), timeoutMs: 50 });
  ok(slow.source === 'rules' && /longer than/.test(slow.reason) && slow.text === offline.markdown, 'a slow model times out: the rule answers stay (' + slow.reason + ')');
  const edit = await F.syncFirstLook({ offline, chat: async () => ({ toolArgs: { op: 'set_duration', id: 'A', days: 1 }, text: 'done' }) });
  ok(edit.source === 'rules' && /never edits/.test(edit.reason), 'a reply that calls propose_edits is dropped: ' + edit.reason);
  const made = await F.syncFirstLook({ offline, chat: async () => ({ toolArgs: null, text: 'Finish moves by 987654 days.' }) });
  ok(made.source === 'rules' && /number/.test(made.reason), 'a number the rule answers do not hold is refused');
  ok((await F.syncFirstLook({ offline, chat: null })).reason === 'offline', 'no model: offline');

  // the whole path: rules first, then the synced text replaces the posted message; the schedule never changes
  const app = openApp({ model: { name: 'Test · m1', chat: good } });
  const before = JSON.stringify(app.project) + '|' + app.baseline.makespan;
  const r = await F.firstLookOnOpen(app);
  const m = app.state.agent.msgs;
  ok(r.source === 'model' && m.length === 1 && /synced with Test · m1/.test(m[0].text) && m[0].mode === 'llm:Test · m1' && m[0].firstLook === 'model', 'Assist: the posted message now carries the synced summary');
  ok(bus.get(On.LOOK_BUS).source === 'model' && bus.get(On.LOOK_BUS).model === 'Test · m1', 'Home: marked synced with the model');
  const bad = openApp({ version: 'c9', model: { name: 'X', chat: async () => ({ toolArgs: { op: 'delete', id: 'A' }, text: '' }) } });
  const rb = await F.firstLookOnOpen(bad);
  ok(rb.source === 'rules' && !bad.state.agent.msgs.some(x => x.proposal) && bad.state.agent.msgs[0].mode === 'rules', 'read-only: a model that answers with an edit leaves the rule answers and no proposal');
  ok(before === JSON.stringify(app.project) + '|' + app.baseline.makespan && JSON.stringify(bad.project) === JSON.stringify(openApp().project), 'the schedule and its CPM are untouched');
});

await t('learning from use: classify, count, merge, rank (hand-made usage)', async () => {
  reset();
  eq(['Show critical path', 'Show DCMA schedule health', 'Which activity has the most drag?', 'How many overloaded resource-days are there?', 'Which activities have zero float?', 'Which activities are worth crashing?', 'hello'].map(F.classifyQuestion),
    ['critical', 'health', 'drag', 'resources', 'float', 'crash', null], 'the rule parser classifies each question');
  eq(F.rankQuestions({}), ['critical', 'health', 'drag', 'resources'], 'no usage: the four defaults in order');
  eq(F.rankQuestions({ float: 3, drag: 1 }), ['float', 'drag', 'critical', 'health'], 'float asked 3x and drag 1x: float leads, drag second, ties keep catalogue order (resources drops)');
  eq(F.rankQuestions({ crash: 2, float: 2 }), ['float', 'crash', 'critical', 'health'], 'a tie between extras: catalogue order (float before crash)');
  const S = createSessions(mem());
  const a = S.create({ project: 'A' }); S.save(a.id, [{ role: 'user', text: 'Which activities have zero float?' }, { role: 'agent', text: 'Show critical path' }, { role: 'user', text: 'which activities have zero float' }]);
  const b = S.create({ project: 'B' }); S.save(b.id, [{ role: 'user', text: 'Show critical path' }]);
  eq(F.countUsage(S.list()), { critical: 1, float: 2 }, 'counts user turns only, across projects');
  eq(F.mergeUsage({ float: 5, drag: 1, bogus: 9, critical: -3 }, { float: 2, critical: 1 }), { critical: 1, drag: 1, float: 5 }, 'merge: per id the larger, unknown ids and bad values dropped');
  eq(F.mergeUsage({ health: 10 ** 9 }, {}), { health: F.MAX_COUNT }, 'counts are capped (small in storage)');
  const st = mem();
  ok(F.writeUsage(st, { float: 2 }) && JSON.stringify(F.readUsage(st)) === '{"float":2}', 'stored under ' + F.USAGE_KEY);
  ok(JSON.stringify(F.readUsage({ getItem() { throw new Error('x'); } })) === '{}' && F.writeUsage({ setItem() { throw new Error('x'); } }, {}) === false, 'a blocked store reads {} and refuses the write');
  const ex = openApp(), extra = await buildInsights({ project: ex.project, answer: answerOf(ex), pick: ['float', 'crash'] });
  const chatSays = async (q) => (await ex.agentAnswerQuery(Agent.matchQuery(ex.project, q, {}))).text.split('\n')[0];
  ok(extra.items[0].lines[0].slice(2) === await chatSays('Which activities have zero float?') && extra.items[1].lines[0].slice(2) === await chatSays('Which activities are worth crashing?'),
    'the two extra questions are the chat answers too: ' + extra.items.map(i => i.lines[0]).join(' | ').slice(0, 160));
  // end to end: a user who asks about float gets a float answer in the first look
  const app = openApp();
  const s = app.sessions.create({ project: 'Z' });
  app.sessions.save(s.id, [{ role: 'user', text: 'Which activities have zero float?' }, { role: 'user', text: 'Which activities have zero float?' }]);
  await F.firstLookOnOpen(app);
  const ids = bus.get(On.LOOK_BUS).items.map(i => i.id);
  eq(ids, ['float', 'critical', 'health', 'drag'], 'the learned pick leads the first look');
  ok(JSON.parse(globalThis.localStorage.getItem(F.USAGE_KEY)).float === 2, 'and the learned counts are kept');
  const r1 = await buildInsights({ project: app.project, answer: answerOf(app), pick: ids }), r2 = await buildInsights({ project: app.project, answer: answerOf(app), pick: ids });
  ok(r1.markdown === r2.markdown && !r1.items.some(i => i.proposal), 'the same usage gives the same answer, with no proposal');
});

// the Home panel line: a first line that only announces a list takes the next line, so the fact (the activity with the most drag) is not cut off
eq(F.firstLine(['- **Highest removal-based drag (Spider CPM):**', '- A12 Piling: 4 d']), 'Highest removal-based drag (Spider CPM): A12 Piling: 4 d', 'panel line: a heading ending in ":" joins the next line');
eq(F.firstLine(['- 8 critical activities.', '- more']), '8 critical activities.', 'panel line: a full first line stays alone');
eq(F.firstLine(['- Header:']), 'Header:', 'panel line: a heading with nothing after it stays as it is');
eq(F.firstLine([]), '', 'panel line: no lines gives an empty line');

console.log(fails ? `\n✗ first-look: ${fails} check(s) failed (${passes} passed)` : `\n✓ first-look suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
