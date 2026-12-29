// PlanLab PRD wave 4, agent cluster (docs/prds/planlabai.prd.md).
//   - AGT-001: the chat agent's turn code solves and writes the plan only through the typed schedule API (agent/scheduleApi.ts):
//     a scan of its source, the API object itself, and live turns with every write of the plan and every engine solve counted.
//   - NFR-007: the text of a model reply arrives piece by piece. A fake provider started here streams the three wire formats
//     (OpenAI-compatible server-sent events, Anthropic events, Ollama JSON lines); the reply is read through callModel, the
//     chat (agentSend), the dev server (/api/llm/chat) and the hosted server (/api/ai/chat). No real provider, no real key.
//   - SEC-007: the sandbox process closes its own network before agent code runs. A probe started with the sandbox's flags plays code that
//     got out of the vm context and tries TCP, HTTP, fetch, UDP, DNS, listen and the raw binding against listeners opened here; the
//     same probe without the runner is the control (it does get through on Node 24).
// Usage: npm run test:pl4-agent
import fs from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import dgram from 'node:dgram';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import { callModel, providerFor, browserStore, openModelStore } from '../src/agent/models.js';
import { modelSetupMiddleware } from '../modelsetup.mjs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// agentReply keeps the processing log on screen for up to 1.8 s; the tests do not wait for it
const realTimeout = globalThis.setTimeout, realFetch = globalThis.fetch;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);
const tick = (ms = 5) => new Promise(r => realTimeout(r, ms));
const until = async (f, ms = 3000) => { for (const t0 = Date.now(); !f() && Date.now() - t0 < ms;) await tick(); return f(); };
const listen = (srv) => new Promise(r => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const thrown = async (f) => { try { await f(); return null; } catch (e) { return e; } };

// ---------------------------------------------------------------- the fake provider
// The model name of the request picks the reply: text | tool | junk | blob (the tool call as JSON text) | whole (ignores `stream`)
// | deny (401 before anything) | cut (the connection drops after the first piece).
const KEY = 'sk-test-0000-FAKE-wxyz';
const TEXT = ['Roof structure ', 'follows the ', 'steel frame.'], FULL = TEXT.join('');
const ARGS = { op: 'set_duration', value: 4, activity_ids: ['A20'] }, JUNK = { op: 'delete_everything', value: 'x', activity_ids: ['A99'] };
const halves = (s) => [s.slice(0, s.length >> 1), s.slice(s.length >> 1)];
const data = (o, ev) => (ev ? 'event: ' + ev + '\n' : '') + 'data: ' + JSON.stringify(o) + '\n\n';
const FRAMES = {
  openai: (pieces, args) => (args
    ? [data({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'propose_edits', arguments: '' } }] } }] }),
      ...halves(JSON.stringify(args)).map(a => data({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: a } }] } }] }))]
    : pieces.map(t => data({ choices: [{ delta: { content: t } }] }))).concat('data: [DONE]\n\n'),
  anthropic: (pieces, args) => (args
    ? [data({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't1', name: 'propose_edits', input: {} } }, 'content_block_start'),
      ...halves(JSON.stringify(args)).map(a => data({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: a } }, 'content_block_delta'))]
    : pieces.map((t, i) => (i ? '' : data({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, 'content_block_start'))
      + data({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }, 'content_block_delta')))
    .concat(data({ type: 'message_delta', delta: { stop_reason: args ? 'tool_use' : 'end_turn' } }, 'message_delta') + data({ type: 'message_stop' }, 'message_stop')),
  ollama: (pieces, args) => (args
    ? [{ message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'propose_edits', arguments: args } }] }, done: false }]
    : pieces.map(t => ({ message: { role: 'assistant', content: t }, done: false }))).concat({ message: { content: '' }, done: true }).map(o => JSON.stringify(o) + '\n'),
};
const WHOLE = { openai: { choices: [{ message: { content: FULL } }] }, ollama: { message: { content: FULL } }, anthropic: { content: [{ type: 'text', text: FULL }] } };
const seen = [];
let hold = null; // when set, the provider waits for it after the first piece
const provider = createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const body = JSON.parse(raw || '{}'), mode = body.model, kind = /\/messages$/.test(req.url) ? 'anthropic' : /\/api\/chat$/.test(req.url) ? 'ollama' : 'openai';
  seen.push({ kind, mode, stream: !!body.stream, auth: req.headers.authorization || req.headers['x-api-key'] || '' });
  const json = { 'content-type': 'application/json' };
  if (mode === 'deny') { res.writeHead(401, json); return res.end(JSON.stringify({ error: { message: 'bad key' } })); }
  if (mode === 'whole' || !body.stream) { res.writeHead(200, json); return res.end(JSON.stringify(WHOLE[kind])); }
  res.writeHead(200, { 'content-type': kind === 'ollama' ? 'application/x-ndjson' : 'text/event-stream' });
  const frames = FRAMES[kind](mode === 'blob' ? halves(JSON.stringify(ARGS)) : TEXT, mode === 'tool' ? ARGS : mode === 'junk' ? JUNK : null);
  res.write(frames[0]);
  if (mode === 'cut') { await tick(30); return res.destroy(); }
  if (hold) await hold;
  for (const f of frames.slice(1)) { res.write(f.slice(0, 9)); await tick(2); res.write(f.slice(9)); } // a line split over two network chunks
  res.end();
});
const PROV = await listen(provider);
const P = (id, model) => ({ ...providerFor({ providers: { [id]: { baseUrl: id === 'ollama' ? PROV : PROV + '/v1', apiKey: id === 'ollama' ? '' : KEY } } }, id), model });
/** Runs f(onDelta) with the provider held after its first piece. Gives what was on hand at that moment, then the end. */
async function gated(f) {
  let release; hold = new Promise(r => { release = r; });
  const got = [], t0 = performance.now(); let end = null, firstMs = null;
  const run = f((t) => { if (firstMs == null) firstMs = performance.now() - t0; got.push(t); }).then(o => { end = o; return o; });
  run.catch(() => {});
  await until(() => got.length);
  const early = { pieces: got.slice(), ended: end !== null };
  release(); hold = null;
  return { early, firstMs, out: await run, got };
}

section('AGT-001 the chat agent reaches the engine and the open plan only through the typed schedule API (agent/scheduleApi.ts)');
{
  const { makeApp, E } = await loadKit();
  const SA = await import('../src/agent/scheduleApi.ts'), AT = await import('../src/agent/analysisTools.ts'), SK = await import('../src/workspace/logic/skillWorkerCore.js');
  const mk = () => { const app = makeApp(E.datasets.construction(), { startDate: '2024-07-01' }); app.agentAnalysis = async () => null; return app; };
  const send = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };
  const throws = (f) => { try { f(); return false; } catch (e) { return e instanceof TypeError; } };

  // the source of the agent's turn code: no engine solve and no write of the plan outside the API
  const CODE = ['state/agent.ts', 'state/agentChat.ts', 'agent/agent.js', 'agent/analysisTools.ts', 'agent/analysisLive.ts', 'agent/sources.ts', 'agent/spiderAnswers.ts', 'agent/kbChat.ts', 'workspace/logic/chatWire.js', 'workspace/logic/editStream.js'];
  const SOLVE = /\.(solveCPM|airl|makeOrder|crashWhatIf|computeCosts)\(|\blevelPlan\(/, WRITE = /\b(this|app)\.(project|baseline|leveled|levelEvents|order|orderRule)\s*=(?!=)/;
  const own = (ln) => ln.replace(/\b(S|schedule\(\)|schedule)\.\w+\(/g, ''); // a call of the API itself
  const bad = [];
  for (const f of CODE) read('../src/' + f).split('\n').forEach((ln, i) => { if (!/^\s*(\/\/|\*)/.test(ln) && (SOLVE.test(own(ln)) || WRITE.test(ln))) bad.push(f + ':' + (i + 1)); });
  ok(!bad.length, `${CODE.length} files of the chat agent: no direct engine solve, no direct write of the plan`, bad.join(' '));
  const impact = /attachProposalImpact\([^)]*proposal[^)]*\)[^{]*\{[\s\S]*?\n  \},/.exec(read('../src/state/scenarios.ts'))[0];
  ok(/this\.schedule\(\)\.cpm\(proj\)/.test(impact) && !SOLVE.test(own(impact)), 'the impact of a proposal is solved through the API too');
  ok(SK.validateChangeSet === SA.validateChangeSet && same(Object.keys(SK.SCHEDULE_API).filter(k => !(k in SA.CHAT_SCHEDULE_API)), ['airl']),
    'one change-set rule for the chat and the skills sandbox; the chat API has read, cpm, propose and commit like the sandbox (level replaces airl)');

  // the object: typed, frozen, equal to the engine, the planner alone commits
  const a = mk(), S = a.schedule(), p = a.project;
  ok(Object.isFrozen(S) && same(Object.keys(S).sort(), Object.keys(SA.CHAT_SCHEDULE_API).sort()) && a.schedule() === S, 'the API object is frozen and has exactly the documented members', Object.keys(S).join());
  const c = S.cpm(), d = E.solveCPM(p), lv = S.level(), ld = a.levelPlan();
  ok(same(S.read().activities, p.activities) && Object.isFrozen(S.read().activities[0]) && c.makespan === d.makespan && same(c.TF, d.TF) && lv.makespan === ld.makespan && same(lv.S, ld.S) && same(S.order(), E.makeOrder(p, 'LST')), 'read, cpm, level and order give what the engine gives');
  ok(throws(() => S.cpm({})) && throws(() => S.level('x')) && throws(() => S.crashWhatIf(null, 1)) && throws(() => S.costs(p)) && throws(() => S.propose({ edits: [] })) && throws(() => S.propose(null)), 'a wrong argument is a TypeError');
  const before = { project: a.project, baseline: a.baseline, leveled: a.leveled };
  ok(throws(() => S.commit({ label: 'x', edits: [] }, { leveled: lv }, 'model')) && throws(() => S.commit({ label: 'x', edits: [] }, { leveled: lv }, 'routine')) && throws(() => S.commit({ label: '', edits: [] }, { leveled: lv }))
    && throws(() => S.commit({ label: 'x', edits: [] }, { state: {} })) && throws(() => S.commit({ label: 'x', edits: [] }, { project: {} })) && a.project === before.project && a.baseline === before.baseline && a.leveled === before.leveled,
    'commit refuses a model or a routine, a change set without a label, a key that is not the plan, a project that is not one; nothing is written');
  S.commit({ label: 'Level resources', edits: [] }, { leveled: lv, levelEvents: lv.events });
  ok(a.leveled === lv && a.project === before.project, 'the planner\'s commit writes exactly the keys it names');

  // live: every write of the plan during chat turns happens inside commit, and every solve inside the API
  const b = mk(), real = b.schedule(), calls = {}, outside = []; let inCommit = 0;
  b._schedule = Object.freeze(Object.fromEntries(Object.entries(real).map(([k, f]) => [k, (...x) => { calls[k] = (calls[k] || 0) + 1; if (k !== 'commit') return f(...x); inCommit++; try { return f(...x); } finally { inCommit--; } }])));
  for (const k of ['project', 'baseline', 'leveled', 'levelEvents', 'order', 'orderRule']) { let v = b[k]; Object.defineProperty(b, k, { get: () => v, set: (n) => { if (!inCommit) outside.push(k); v = n; }, enumerable: true, configurable: true }); }
  const direct = []; b.E = new Proxy(b.E, { get: (t, k) => (typeof t[k] === 'function' && /^(solveCPM|makeOrder|crashWhatIf|computeCosts)$/.test(k) ? (...x) => { direct.push(k); return t[k](...x); } : t[k]) });
  real.cpm(); const viaApi = direct.splice(0).length; // the API itself calls host.E: those calls are counted apart, below
  const p0 = b.project, [e1] = await send(b, 'Add 2 days to #A13');
  const n1 = calls.cpm || 0; direct.length = 0;
  b.agentDecide(e1.t, true);
  ok(b.project !== p0 && b.project.activities.find(x => x.id === 'A13').dur === p0.activities.find(x => x.id === 'A13').dur + 2 && calls.commit >= 1 && !outside.length, 'Accept of an edit writes the plan through commit only', outside.join());
  ok(viaApi === 1 && calls.cpm > n1 && direct.length === calls.cpm - n1, 'and every CPM of that Accept is one call of the API', `${direct.length} engine calls, ${calls.cpm - n1} API calls`);
  await send(b, 'Level resources');
  const [e2] = await send(b, 'Remove activity #A12'); b.agentDecide(e2.t, true);
  await send(b, 'What should I crash?'); await send(b, 'Fix open ends'); await send(b, 'Show critical path');
  ok(b.leveled && b.leveled.ok && !b.project.activities.some(x => x.id === 'A12') && calls.level >= 2 && calls.order >= 1 && calls.propose >= 3 && !outside.length,
    'levelling from the chat, a structural Accept on a levelled plan, crash advice and housekeeping: the same', JSON.stringify(calls) + ' ' + outside.join());

  // the analysis answers of the chat get the API and no engine: a direct engine call would throw here
  const proj = E.datasets.construction(), meta = { name: 'Tower', rev: 'rev 01', dataDate: '01/07/2024', startDate: '2024-07-01' }; let n = 0;
  const env = { schedule: { cpm: (q = proj) => { n++; return E.solveCPM(q); } }, project: proj, meta, parity: null, isDemo: false, F: null, sim: null, monthly: null, crash: proj.activities.slice(2, 6).map(x => ({ id: x.id, maxCutWd: 2, slope: 100 })) };
  const keys = [];
  for (const q of ['Fix open ends', 'Cleanse the schedule', 'Apply the uncertainty template', 'Crash to least cost', 'Show the time-cost curve', 'Identify risks']) { const r = AT.answerAnalysis(q, env); keys.push(r ? r.key : 'none'); }
  ok(n >= 5 && AT.proposalExpired({ basis: { rev: 'rev 01', makespan: -1 } }, env) && !keys.includes('none'), `analysis answers (${keys.join(', ')}) solve through env.schedule (${n} calls), with no engine in the env`);
}

let tmp = null, dev = null, hosted = null;
try {
  section('NFR-007 callModel reads a streamed reply of every provider kind');
  for (const [id, kind] of [['deepseek', 'openai'], ['claude', 'anthropic'], ['ollama', 'ollama']]) {
    const g = await gated((d) => callModel(P(id, 'text'), 's', [{ role: 'user', content: 'q' }], realFetch, d));
    ok(same(g.early.pieces, [TEXT[0]]) && !g.early.ended && g.firstMs < 3000, `${kind}: the first piece is handed over while the model is still writing (${Math.round(g.firstMs)} ms)`, JSON.stringify(g.early));
    ok(same(g.got, TEXT) && g.out.text === FULL.trim() && g.out.toolArgs === null, `${kind}: every piece arrives once, in order, and the reply is the whole text`, JSON.stringify(g.got));
    const whole = await callModel(P(id, 'text'), 's', [{ role: 'user', content: 'q' }], realFetch);
    ok(same(whole, g.out) && seen[seen.length - 1].stream === false && seen[seen.length - 2].stream === true, `${kind}: without a listener the request is not streamed and the reply is the same`);
    const got = [], tool = await callModel(P(id, 'tool'), 's', [{ role: 'user', content: 'q' }], realFetch, (t) => got.push(t));
    ok(same(tool.toolArgs, ARGS) && !got.length, `${kind}: a streamed tool call is assembled into its arguments and never shown as text`, JSON.stringify(tool));
    const ign = [], w = await callModel(P(id, 'whole'), 's', [{ role: 'user', content: 'q' }], realFetch, (t) => ign.push(t));
    ok(w.text === FULL.trim() && !ign.length, `${kind}: an endpoint that ignores "stream" still answers`);
    const deny = await thrown(() => callModel(P(id, 'deny'), 's', [{ role: 'user', content: 'q' }], realFetch, () => {}));
    ok(deny && /HTTP 401: bad key/.test(deny.message), `${kind}: a refusal before the first piece is the usual error`, deny && deny.message);
    const part = [], cut = await thrown(() => callModel(P(id, 'cut'), 's', [{ role: 'user', content: 'q' }], realFetch, (t) => part.push(t)));
    ok(cut && same(part, [TEXT[0]]), `${kind}: a connection that drops mid-reply is an error, not a short answer`, cut ? cut.message : 'no error');
  }

  section('NFR-007 the chat shows the text while it is written; the model still cannot edit the plan');
  {
    const { makeApp, E } = await loadKit();
    const mem = { v: null, getItem() { return this.v; }, setItem(_k, v) { this.v = v; } };
    const store = browserStore(mem, realFetch);
    const mk = async (model) => {
      const app = makeApp(E.datasets.construction(), { startDate: '2024-07-01' });
      app.agentAnalysis = async () => null; app.refreshAiUsage = () => {}; app.modelStore = store;
      app.state.agent.model = await store.save({ on: true, providerId: 'ollama', provider: { id: 'ollama', baseUrl: PROV, model, connected: true } });
      return app;
    };
    const Q = 'Tell me about the roof sequence';
    const send = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };

    const a = await mk('text'); let release; hold = new Promise(r => { release = r; });
    const t0 = performance.now(), turn = a.agentSend(Q);
    await until(() => a.state.agent.stream);
    const ag = a.state.agent, ms = performance.now() - t0;
    ok(ag.busy && ag.stream === TEXT[0] && ag.msgs[ag.msgs.length - 1].role === 'user' && ms < 3000, `the first words are in the busy bubble after ${Math.round(ms)} ms, before the reply exists`, JSON.stringify(ag.stream));
    release(); hold = null; await turn;
    const last = a.state.agent.msgs[a.state.agent.msgs.length - 1];
    ok(!a.state.agent.busy && a.state.agent.stream === '' && last.role === 'agent' && last.text === FULL && /^llm:ollama\/text$/.test(last.mode), 'at the end the bubble is cleared and the reply is the whole text', last.text);

    const tool = await mk('tool'), snapT = JSON.stringify(tool.project), [t] = await send(tool, 'Please sort out the windows');
    const rows = t && t.proposal ? t.proposal.edits || t.proposal.rows || [] : [];
    ok(JSON.stringify(tool.project) === snapT && t.proposal && t.proposal.status === 'pending' && rows.length && rows.every(r => r.activityId === 'A20'),
      'a streamed tool call goes through normalizeArgs and resolveEditIntent: one pending proposal, the plan is unchanged', t && t.text.slice(0, 120));
    const junk = await mk('junk'), snapJ = JSON.stringify(junk.project), [j] = await send(junk, 'Please sort out the windows');
    ok(JSON.stringify(junk.project) === snapJ && !j.proposal, 'a streamed tool call the rules cannot resolve gives no proposal', j.text.slice(0, 120));

    const blob = await mk('blob'); hold = new Promise(r => { release = r; });
    const n0 = seen.length, bt = blob.agentSend('Please sort out the windows');
    await until(() => seen.length > n0); await tick(60);
    ok(blob.state.agent.busy && !blob.state.agent.stream, 'a tool call that arrives as JSON text is not shown as prose');
    release(); hold = null; await bt;
    ok(same(JSON.parse(JSON.stringify(blob.project)), JSON.parse(snapT)), 'and it changes nothing either');

    const cut = await mk('cut'), [c] = await send(cut, Q);
    ok(c.warn && c.mode === 'rules' && /unavailable/.test(c.text) && cut.state.agent.stream === '', 'a reply that drops mid-way is reported and the half text is cleared', c.text);

    const tab = read('../src/views/AgentTab.tsx'), chat = (read('../src/state/agentChat.ts') + read('../src/state/agentChatTurns.ts'));
    ok(/v\.agStream \? <div data-testid="agent-stream" aria-live="polite"/.test(tab) && /out\.agStream = ag\.stream \|\| ''/.test(chat), 'the busy bubble of the thread renders the streamed text (announced politely to a screen reader)');
  }

  // the page side of both servers: openModelStore with `fetch` pointed at the server; every byte the page receives is kept
  const wire = [];
  const pageFetch = (base, headers = {}) => async (u, init = {}) => {
    const r = await realFetch(typeof u === 'string' && u.startsWith('/') ? base + u : u, { ...init, headers: { ...init.headers, ...headers } });
    wire.push(r.clone().text().catch(() => ''));
    return r;
  };
  const mem = { getItem: () => null, setItem() {} };
  const overServer = async (store, name) => {
    const n0 = seen.length;
    const g = await gated((d) => store.chat('deepseek', 'text', 's', [{ role: 'user', content: 'q' }], d));
    ok(same(g.early.pieces, [TEXT[0]]) && !g.early.ended && g.firstMs < 3000, `${name}: the page has the first piece while the model is still writing (${Math.round(g.firstMs)} ms)`, JSON.stringify(g.early));
    ok(g.got.join('') === FULL && g.out.text === FULL.trim() && g.out.toolArgs === null, `${name}: the pieces add up to the reply`, JSON.stringify(g.got));
    const tool = await store.chat('deepseek', 'tool', 's', [{ role: 'user', content: 'q' }], () => {});
    ok(same(tool.toolArgs, ARGS), `${name}: a tool call comes back as its arguments`, JSON.stringify(tool));
    const whole = await store.chat('deepseek', 'text', 's', [{ role: 'user', content: 'q' }]);
    ok(same(whole, g.out), `${name}: the same request without a listener gives the same reply in one piece`);
    const mine = seen.slice(n0);
    ok(mine.length === 3 && mine.every(s => s.auth === 'Bearer ' + KEY) && mine[0].stream && !mine[2].stream, `${name}: the server calls the provider with the stored key`);
  };
  const noKeyOnWire = async (name) => {
    const bytes = (await Promise.all(wire.splice(0))).join('\n');
    ok(/data: \{"delta":/.test(bytes) && /data: \{"done":/.test(bytes) && !bytes.includes(KEY) && !bytes.includes('sk-test'), `${name}: the page receives text events and the reply, never the key (${bytes.length} bytes checked)`);
  };

  section('NFR-007 the dev / preview server streams /api/llm/chat');
  {
    tmp = fs.mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '../node_modules/.pl4-agent-'));
    const mw = modelSetupMiddleware(join(tmp, 'model-setup.local.json'), realFetch);
    dev = createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('{}'); }));
    globalThis.fetch = pageFetch(await listen(dev));
    await fetch('/api/model-setup', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: true, providerId: 'deepseek', provider: { id: 'deepseek', baseUrl: PROV + '/v1', apiKey: KEY } }) });
    const store = await openModelStore(mem);
    ok(store.mode === 'server' && store.initial.providers.deepseek.keySet && !JSON.stringify(store.initial).includes(KEY), 'the page talks to the dev server and holds no key');
    await overServer(store, 'dev server');
    const deny = await thrown(() => store.chat('deepseek', 'deny', 's', [], () => {}));
    ok(deny && deny.status === 502 && /HTTP 401: bad key/.test(deny.message), 'dev server: a refusal before the first piece keeps its error status', deny && deny.status + ' ' + deny.message);
    await fetch('/api/model-setup/allow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'deepseek' }) }); // the 401 paused it (model health)
    const part = [], cut = await thrown(() => store.chat('deepseek', 'cut', 's', [], (t) => part.push(t)));
    ok(cut && same(part, [TEXT[0]]) && !cut.status, 'dev server: a reply that drops mid-way reaches the page as an error event', cut ? cut.message : 'no error');
    await noKeyOnWire('dev server');
  }

  section('NFR-007 the hosted server streams /api/ai/chat (key encrypted at rest, request limit kept)');
  {
    const mailer = memoryMailer(), db = await openTestDb();
    hosted = createServer(createApp({ db, mailer, ai: { secret: 'test-secret', limit: { requests: 5, windowMin: 60 }, fetchImpl: realFetch, allowPrivate: true } })); // allowPrivate: the fake provider is on 127.0.0.1 (the self-host opt-in)
    const base = await listen(hosted), post = (path, body, session) => realFetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: JSON.stringify(body) });
    await post('/api/auth/link', { email: 'ana@example.com' });
    const token = /signin=([\w-]+)/.exec([...mailer.outbox].reverse().find(x => x.to === 'ana@example.com').text)[1];
    const session = /sm_session=([^;]+)/.exec((await post('/api/auth/signin', { token })).headers.get('set-cookie'))[1];
    await post('/api/orgs', { name: 'Riverside Builders' }, session);
    ok((await post('/api/ai/chat', { id: 'deepseek', stream: true, messages: [] })).status === 401, 'a streamed chat needs a signed-in user like any other');
    globalThis.fetch = pageFetch(base, { authorization: 'Bearer ' + session });
    await fetch('/api/ai/setup', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: true, providerId: 'deepseek', provider: { id: 'deepseek', baseUrl: PROV + '/v1', apiKey: KEY } }) });
    const store = await openModelStore(mem);
    ok(store.mode === 'hosted' && store.initial.providers.deepseek.keySet && !JSON.stringify(store.initial).includes(KEY), 'the page talks to the hosted server and holds no key');
    await overServer(store, 'hosted');
    const deny = await thrown(() => store.chat('deepseek', 'deny', 's', [], () => {}));
    ok(deny && deny.status === 502 && /HTTP 401: bad key/.test(deny.message), 'hosted: a refusal before the first piece keeps its error status', deny && deny.status + ' ' + deny.message);
    const part = [], cut = await thrown(() => store.chat('deepseek', 'cut', 's', [], (t) => part.push(t)));
    ok(cut && same(part, [TEXT[0]]), 'hosted: a reply that drops mid-way reaches the page as an error event', cut ? cut.message : 'no error');
    const over = await thrown(() => store.chat('deepseek', 'text', 's', [], () => {}));
    ok(over && over.status === 429 && !!over.resetsAt && (await store.usage()).used === 5, 'hosted: streamed calls count against the limit; over it the call is refused with the reset time', over && over.status + ' ' + over.message);
    await noKeyOnWire('hosted');
  }
} finally {
  globalThis.fetch = realFetch;
  for (const s of [provider, dev, hosted]) if (s) { s.closeAllConnections(); s.close(); }
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
}

section('SEC-007: the sandbox process has no network of its own');
{
  const RUNNER = fileURLToPath(new URL('../../server/sandboxRunner.mjs', import.meta.url));
  let tcp = 0, udp = 0;
  const srv = net.createServer((c) => { tcp++; c.destroy(); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const usock = dgram.createSocket('udp4').on('message', () => udp++);
  await new Promise(r => usock.bind(0, '127.0.0.1', r));
  const PORT = srv.address().port, UPORT = usock.address().port;
  // what code outside the vm context could reach: the process object, hence every built-in module
  const probe = (locked) => `
    const out = {}, B = (n) => process.getBuiltinModule('node:' + n);
    process.on('uncaughtException', (e) => { out.uncaught = String(e.message); });
    const t = async (name, f) => { try { out[name] = await Promise.race([f(), new Promise(r => setTimeout(() => r('no answer'), 1500))]); } catch (e) { out[name] = 'refused: ' + e.message; } };
    ${locked ? 'await import(' + JSON.stringify(new URL('../../server/sandboxRunner.mjs', import.meta.url).href) + ');' : ''}
    await t('tcp', () => new Promise((res, rej) => { const s = B('net').connect(${PORT}, '127.0.0.1', () => res('open')); s.on('error', rej); }));
    await t('http', () => new Promise((res) => B('http').get('http://127.0.0.1:${PORT}/').on('error', () => res('sent'))));
    await t('fetch', () => fetch('http://127.0.0.1:${PORT}/').then(() => 'sent', () => 'sent'));
    await t('udp', () => new Promise((res, rej) => { const u = B('dgram').createSocket('udp4'); u.send('x', ${UPORT}, '127.0.0.1', (e) => { u.close(); e ? rej(e) : res('sent'); }); }));
    await t('dns', () => new Promise((res) => { const r = new (B('dns').Resolver)({ timeout: 200, tries: 1 }); r.setServers(['127.0.0.1:${UPORT}']); r.resolve4('probe.invalid', () => res('sent')); }));
    await t('lookup', () => B('dns').promises.lookup('localhost').then(() => 'open'));
    await t('listen', () => new Promise((res, rej) => { const s = B('net').createServer().on('error', rej); s.listen(0, '127.0.0.1', () => s.close(() => res('open'))); }));
    await t('binding', () => typeof process.binding('tcp_wrap').TCP);
    process.send({ probe: out }); process.exit(0);`;
  const run = (locked) => new Promise((resolve) => {
    const c = spawn(process.execPath, ['--permission', '--allow-fs-read=' + RUNNER, '--no-warnings', '--input-type=module', '-e', probe(locked)], { env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    let out = null;
    c.on('message', (m) => { if (m.probe) out = m.probe; });
    c.on('exit', () => resolve(out));
    realTimeout(() => c.kill('SIGKILL'), 20000);
  });
  try {
    const open = await run(false);
    await until(() => tcp >= 3 && udp >= 2, 1500);
    const node25 = +process.versions.node.split('.')[0] >= 25;
    ok(!!open && (node25 || (tcp >= 3 && udp >= 2 && open.listen === 'open' && open.lookup === 'open')), 'control: with the sandbox flags alone (Node ' + process.versions.node + ') the probe reaches the listeners: ' + tcp + ' TCP, ' + udp + ' UDP', JSON.stringify(open));
    tcp = 0; udp = 0;
    const shut = await run(true);
    await tick(300);
    ok(!!shut && tcp === 0 && udp === 0, 'with the sandbox runner loaded nothing reaches the listeners (TCP ' + tcp + ', UDP ' + udp + ')', JSON.stringify(shut));
    const names = ['tcp', 'http', 'fetch', 'udp', 'dns', 'lookup', 'listen', 'binding'];
    ok(!!shut && !shut.uncaught && names.every(n => /^refused: The sandbox has no network/.test(shut[n])), 'connect, HTTP, fetch, UDP, a DNS query, a name lookup, listen and the raw TCP binding are each refused with a plain reason', JSON.stringify(shut));
    const users = fs.readdirSync(new URL('../../server/', import.meta.url)).filter(f => f.endsWith('.mjs') && !/^(sandbox(Runner)?|connectors)\.mjs$/.test(f) && /runSandboxed|sandbox\.mjs/.test(read('../../server/' + f)));
    ok(!users.length, 'the server runs agent code only through the PLG-063 connector runner (no other server module imports the sandbox)', users.join(', '));
  } finally { srv.close(); usock.close(); }
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
