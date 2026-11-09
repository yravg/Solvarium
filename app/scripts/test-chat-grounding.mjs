// WF-T05: server-model and Compare turns are grounded in the open schedule (docs/architecture/chat-contract.md v1.1 `context`).
// The digest (src/chat/digest.js) on a synthetic schedule computed by hand, the run layer (src/chat/runs.js) adding the same context to
// every column and to a Retry, the server's validation and 24 KB cap (server/chat/context.mjs), and the system prompt the upstream gets
// (fake provider SOLV_CHAT_FAKE=1, and a key-mode provider whose request body is read). No network, no key, synthetic data only.
// Usage: npm run test:chat-grounding
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { checkContext, contextSystem } from '../../server/chat/context.mjs';
import { CONTEXT } from '../../server/chat/limits.mjs';
import { buildDigest, namedIds, refsOf, capContext, contextBytes, chatContext, CONTEXT_CAP, REF_TEXT_MAX } from '../src/chat/digest.js';
import * as R from '../src/chat/runs.js';
import { streamTurn } from '../src/chat/api.js';
import * as E from '../src/engine/engine.js';
import { runHealth, dcmaHealthScore, dcmaSummary } from '../src/agent/dcma.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (c) passes++; else fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- a synthetic schedule, CPM by hand (day grid, day 0 = 2025-01-06):
//   A1 Site setup 3d          ES 0 EF 3   TF 0
//   A2 Bulk excavation 5d     ES 3 EF 8   TF 0    (A1 FS)
//   A3 Fence 2d               ES 3 EF 5   TF 4    (A1 FS); its successor A4 needs SS+1 only, so LS = 7
//   A4 Foundations 4d         ES 8 EF 12  TF 0    (A2 FS, A3 SS+1)   makespan 12, finish day 11 = 2025-01-17
const project = { name: 'Synthetic Depot', resources: [], activities: [
  { id: 'A1', name: 'Site setup', dur: 3, preds: [] },
  { id: 'A2', name: 'Bulk excavation', dur: 5, preds: [{ id: 'A1' }] },
  { id: 'A3', name: 'Fence', dur: 2, preds: [{ id: 'A1' }] },
  { id: 'A4', name: 'Foundations', dur: 4, preds: [{ id: 'A2', type: 'FS', lag: 0 }, { id: 'A3', type: 'SS', lag: 1 }] },
] };
const cpm = { ok: true, makespan: 12, ES: { A1: 0, A2: 3, A3: 3, A4: 8 }, EF: { A1: 3, A2: 8, A3: 5, A4: 12 }, TF: { A1: 0, A2: 0, A3: 4, A4: 0 }, critical: new Set(['A1', 'A2', 'A4']) };
// health findings as runHealth returns them (weights 1): pass + warn + fail -> score (1 + 0.5 + 0) / 3 = 50
const findings = [
  { no: 1, title: 'Missing logic', status: 'pass', message: '0 / 4 (0%)', weight: 1 },
  { no: 2, title: 'Leads', status: 'warn', message: '0 / 4', weight: 1 },
  { no: 4, title: 'Relationship types', status: 'fail', message: '1 / 4 (25%) non-FS', weight: 1 },
];
const Q = 'When does #A2 finish and what is the float of Foundations?';

console.log('digest: hand-computed synthetic schedule');
{
  const d = buildDigest({ project, cpm, startDate: '2025-01-06', dataDate: '2025-01-08', finish: '17 Jan 2025', finishNote: 'start 06 Jan 2025 · 12 elapsed d', findings, dcmaSet: 'DCMA 14', question: Q });
  const s = d.schedule;
  ok(s.name === 'Synthetic Depot' && s.activities === 4 && s.links === 4 && s.dataDate === '2025-01-08' && s.startDate === '2025-01-06', 'name, 4 activities, 4 links, data date and start');
  ok(s.finish === '17 Jan 2025' && s.finishNote === 'start 06 Jan 2025 · 12 elapsed d', 'the finish is the header text as given (never recomputed)');
  ok(eq(s.criticalPath, ['A1', 'A2', 'A4']) && s.criticalCount === 3, 'critical path A1, A2, A4 (the CPM on screen), in schedule order');
  ok(eq(s.dcma, { score: 50, pass: 1, warn: 1, fail: 1, set: 'DCMA 14', failing: [{ no: 4, title: 'Relationship types', text: '1 / 4 (25%) non-FS' }] }), 'DCMA: score 50, 1 / 1 / 1, the failing check with its own message');
  ok(eq(s.named.map(a => a.id), ['A2', 'A4']), 'the question names #A2 and Foundations (A4)');
  ok(eq(s.named[0], { id: 'A2', name: 'Bulk excavation', dur: 5, start: '2025-01-09', finish: '2025-01-13', totalFloat: 0, critical: true, preds: [{ id: 'A1', type: 'FS', lag: 0 }] }), 'A2: start day 3 = 2025-01-09, finish day 7 = 2025-01-13, float 0, critical, pred A1 FS');
  ok(eq(s.named[1].preds, [{ id: 'A2', type: 'FS', lag: 0 }, { id: 'A3', type: 'SS', lag: 1 }]) && s.named[1].finish === '2025-01-17' && s.named[1].totalFloat === 0, 'A4: finish 2025-01-17, preds A2 FS and A3 SS+1');
  ok(!('evm' in s) && !('refs' in d), 'no EVM and no refs when none are given');
  const d2 = buildDigest({ project, cpm, startDate: '2025-01-06', question: 'what is the finish date?' });
  ok(d2.schedule.finish === '2025-01-17' && eq(d2.schedule.named, []) && d2.schedule.dcma === null && d2.schedule.dataDate === null, 'no header text: the finish is day finishDayOf(12) = 11 = 2025-01-17; no name in the question: none named');
  ok(JSON.stringify(buildDigest({ project, cpm, startDate: '2025-01-06', findings, question: Q })) === JSON.stringify(buildDigest({ project, cpm, startDate: '2025-01-06', findings, question: Q })), 'deterministic: the same input gives the same context');
  ok(buildDigest({ project, cpm, dcmaBlocked: 'a loop A1 -> A2 -> A1' }).schedule.dcma.blocked === 'a loop A1 -> A2 -> A1', 'a logic loop: DCMA says it is blocked, not a score');
  ok(buildDigest({}) === null && buildDigest({ project: { activities: [] } }) === null, 'nothing open and no refs: no context');
  ok(eq(buildDigest({ project, cpm, evm: { spi: 0.92, cpi: null, note: 'CPI: no actual cost entered' } }).schedule.evm, { spi: 0.92, cpi: null, note: 'CPI: no actual cost entered' }), 'EVM as the Dashboard tiles give it');
  ok(eq(namedIds(project, 'A3 and #A1'), ['A3', 'A1']) || eq(namedIds(project, 'A3 and #A1'), ['A1', 'A3']), 'ids named plainly or with # are both picked');
  const str = JSON.stringify(d);
  ok(!/key|token|secret|password/i.test(Object.keys(JSON.parse(str)).join() + Object.keys(s).join()), 'the context has no key, token or secret field');
}

console.log('refs: the composer shape and the contract shape');
{
  const chatRef = { name: 'recon.csv', size: 120, sheets: [{ name: 'recon.csv', rows: [['Item', 'Qty'], ['Rebar', '12']] }] };
  const r = refsOf([chatRef, { name: 'note.txt', kind: 'text', text: 'Crane on site 2025-01-10' }]);
  ok(eq(r, [{ name: 'recon.csv', kind: 'table', text: '## recon.csv (2 rows)\nItem | Qty\nRebar | 12' }, { name: 'note.txt', kind: 'text', text: 'Crane on site 2025-01-10' }]), 'a chatRefs table becomes { name, kind: table, text }; a contract ref stays');
  const big = refsOf([{ name: 'big.txt', text: 'x'.repeat(REF_TEXT_MAX + 50) }])[0];
  ok(big.text.length < REF_TEXT_MAX + 60 && /\[cut: 50 more characters not sent\]$/.test(big.text), 'a long reference is cut and says so');
  ok(refsOf(Array.from({ length: 7 }, (_, i) => ({ name: 'r' + i, text: 't' }))).length === 5, 'at most 5 references');
  const onlyRefs = buildDigest({ refs: [chatRef] });
  ok(onlyRefs && !onlyRefs.schedule && onlyRefs.refs.length === 1, 'no schedule open: the refs still go');
}

console.log('cap: the context always fits 24 KB');
{
  const many = { name: 'Big', resources: [], activities: Array.from({ length: 900 }, (_, i) => ({ id: 'K' + i, name: 'Long activity name number ' + i + ' '.repeat(5) + 'with words', dur: 1, preds: i ? [{ id: 'K' + (i - 1) }] : [] })) };
  const c = { ok: true, makespan: 900, ES: {}, EF: {}, TF: {} };
  many.activities.forEach((a, i) => { c.ES[a.id] = i; c.EF[a.id] = i + 1; c.TF[a.id] = 0; });
  const refs = Array.from({ length: 5 }, (_, i) => ({ name: 'ref' + i, text: 'y'.repeat(REF_TEXT_MAX) }));
  const d = buildDigest({ project: many, cpm: c, startDate: '2025-01-06', question: many.activities.slice(0, 30).map(a => a.id).join(' '), refs });
  ok(d && contextBytes(d) <= CONTEXT_CAP && CONTEXT_CAP === CONTEXT.bytes, 'a 900-activity schedule with 5 full references fits the cap the server uses (' + contextBytes(d) + ' bytes)');
  ok(d.schedule.criticalCount === 900 && d.schedule.criticalPath.length <= 200, 'the critical count stays true when the list is cut');
  const small = { schedule: { name: 'x', named: [], criticalPath: [] } };
  ok(capContext(small) === small, 'a small context is not touched');
}

console.log('server: validation and the system prompt (pure)');
{
  ok(checkContext(undefined).ok && checkContext(null).context === null, 'no context is fine');
  ok(!checkContext('facts').ok && checkContext('facts').code === 'bad' && !checkContext([1]).ok && !checkContext({ refs: 'x' }).ok && !checkContext({ schedule: 3 }).ok, 'not an object, refs not a list, schedule not an object: refused as bad');
  ok(checkContext({ refs: [{ name: 'a', text: 'z'.repeat(CONTEXT.bytes) }] }).code === 'too_large', 'over 24 KB: too_large');
  const d = buildDigest({ project, cpm, startDate: '2025-01-06', dataDate: '2025-01-08', finish: '17 Jan 2025', findings, dcmaSet: 'DCMA 14', question: Q, evm: { spi: 0.92, cpi: null, note: 'CPI: no actual cost entered' }, refs: [{ name: 'note.txt', kind: 'text', text: 'Crane on site 2025-01-10' }] });
  const sys = contextSystem({ ...d, apiKey: 'sk-should-not-pass', schedule: { ...d.schedule, secret: 'nope' } });
  ok(/not in the schedule/.test(sys) && /cite the fact/i.test(sys) && /Never invent numbers/.test(sys), 'the prompt tells the model to cite the facts and say "not in the schedule" otherwise');
  ok(sys.includes('Name: Synthetic Depot') && sys.includes('Data date: 2025-01-08') && sys.includes('Activities: 4') && sys.includes('Links: 4') && sys.includes('Finish: 17 Jan 2025'), 'name, data date, counts and finish are in the prompt');
  ok(sys.includes('Critical path (total float 0): 3 activities: A1, A2, A4') && sys.includes('DCMA health: score 50/100 · 1 pass · 1 warn · 1 fail (metric set: DCMA 14)') && sys.includes('FAIL #4 Relationship types: 1 / 4 (25%) non-FS'), 'critical path and DCMA are in the prompt');
  ok(sys.includes('A2 Bulk excavation · 5 d · start 2025-01-09 · finish 2025-01-13 · total float 0 d (critical) · predecessors A1 FS') && sys.includes('predecessors A2 FS, A3 SS+1d'), 'the named activities with dates, float and predecessors');
  ok(sys.includes('Earned value: SPI 0.92 · CPI not available (CPI: no actual cost entered)') && sys.includes('### note.txt (text)\nCrane on site 2025-01-10'), 'EVM and the reference are in the prompt');
  ok(!/sk-should-not-pass|nope/.test(sys), 'fields outside the contract never reach the prompt');
  const wd = contextSystem({ schedule: { ...d.schedule, unit: 'wd' } });
  ok(d.schedule.unit === 'd' && wd.includes('A2 Bulk excavation · 5 wd ·') && wd.includes('total float 0 wd (critical)') && wd.includes('A3 SS+1wd'), 'a working-day calendar: durations, lags and floats say wd, as the chat does');
  ok(contextSystem(null) === '' && contextSystem({}) === '' && contextSystem({ refs: [{ name: 'e', text: '' }] }) === '', 'no facts: no system prompt');
}

console.log('runs: every column and a Retry carry the same context');
{
  let asked = 0;
  R.setContextSource(async (q) => { asked++; return { schedule: { name: 'S', question: q } }; });
  const bodies = [];
  const fake = async (body, { onEvent }) => { bodies.push(body); onEvent('start', { columns: [{ col: 0, model: 'm1' }, { col: 1, model: 'm2' }], hold: 0 }); onEvent('done', { col: 0 }); onEvent('done', { col: 1 }); onEvent('end', {}); return { ok: true }; };
  await R.startRun({ turnId: 'g-turn-1', body: { models: ['m1', 'm2'], messages: [{ role: 'user', content: 'refs here\nQuestion: when does #A2 finish?' }] }, stream: fake });
  ok(bodies[0].context && bodies[0].context.schedule.question === 'when does #A2 finish?' && asked === 1, 'the turn body gets the context, built from the question after the references');
  await R.retryRun({ turnId: 'g-turn-1', col: 1, body: { models: ['m2'], messages: [{ role: 'user', content: 'other words' }] }, stream: fake });
  ok(asked === 1 && eq(bodies[1].context, bodies[0].context), 'a Retry of one column reuses the context of its run');
  await R.startRun({ turnId: 'g-turn-2', body: { models: ['m1'], messages: [{ role: 'user', content: 'x' }], context: { refs: [] } }, stream: fake });
  ok(asked === 1 && eq(bodies[2].context, { refs: [] }), 'a body that has a context keeps it');
  R.setContextSource(() => { throw new Error('boom'); });
  await R.startRun({ turnId: 'g-turn-3', body: { models: ['m1'], messages: [{ role: 'user', content: 'x' }] }, stream: fake });
  ok(bodies[3] && !('context' in bodies[3]), 'a failing source: the turn still goes, without context');
  R.setContextSource(null);
  await R.startRun({ turnId: 'g-turn-4', body: { models: ['m1'], messages: [{ role: 'user', content: 'x' }] }, stream: fake });
  ok(bodies[4] && !('context' in bodies[4]), 'no source: no context');
  // the adapter on an App-shaped object: the same numbers the app shows (cpmForView, the header finish, projActive cutoff, the active set)
  // the engine agrees with the hand CPM above, and the adapter's DCMA equals runHealth on it
  const cal = E.makeCalendar('d7', 'Every day', [1, 1, 1, 1, 1, 1, 1], 0, 400);
  const ep = { ...project, calendars: { d7: cal }, defaultCal: 'd7' }, ec = E.solveCPM(ep);
  ok(ec.ok && ec.makespan === 12 && ['A1', 'A2', 'A3', 'A4'].every(id => ec.ES[id] === cpm.ES[id] && ec.EF[id] === cpm.EF[id] && ec.TF[id] === cpm.TF[id]), 'the engine gives the hand CPM (ES, EF, TF, makespan 12)');
  const rows = runHealth(ep, ec), sum = dcmaSummary(rows);
  const app = { project: ep, state: { homeRefs: [] }, cpmForView: () => ec, startUTC: () => Date.UTC(2025, 0, 6), projActive: () => ({ project: {}, cutoff: { cutoff_date: '2025-01-08' } }),
    _finishKpi: { value: '17 Jan 2025', sub: 'start 06 Jan 2025 · 12 elapsed d' }, activeScheme: () => undefined, healthOpts: () => ({}), indicatorInputs: () => null, unit: () => 'wd' };
  const c = await chatContext(app, Q);
  ok(c && c.schedule.unit === 'wd' && c.schedule.dataDate === '2025-01-08' && c.schedule.startDate === '2025-01-06' && c.schedule.finish === '17 Jan 2025' && eq(c.schedule.criticalPath, ['A1', 'A2', 'A4']) && eq(c.schedule.named.map(a => a.id), ['A2', 'A4']), 'chatContext reads the app: data date, start, header finish, critical path, named');
  ok(c.schedule.dcma && c.schedule.dcma.score === dcmaHealthScore(rows) && c.schedule.dcma.pass === sum.pass && c.schedule.dcma.fail === sum.fail && c.schedule.dcma.failing.length === Math.min(8, sum.fail), 'chatContext runs the health checks like runDcmaChecks (score ' + c.schedule.dcma.score + ', ' + sum.pass + ' pass, ' + sum.fail + ' fail)');
  ok(await chatContext({ project: { activities: [] }, state: {} }, 'x') === null && await chatContext({ get project() { throw new Error('x'); } }, 'q') === null, 'nothing open: null; a broken app: null, never a throw');
}

console.log('server: the turn takes the context into the system prompt');
const KEY = 'sk-test-0000-FAKE-wxyz';
let lastByok = null;
const aiFetch = async (url, init) => {
  if (/\/models$/.test(url)) return new Response(JSON.stringify({ data: [{ id: 'deepseek-chat' }] }), { status: 200 });
  lastByok = JSON.parse(init.body);
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'pong' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const env = { SOLV_CHAT_FAKE: '1' };
const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer, env, billing: { env }, appUrl: 'http://localhost:33033', ai: { secret: 'test-secret', fetchImpl: aiFetch, lookup: async () => [{ address: '93.184.216.34' }] } });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let j = null; try { j = JSON.parse(text); } catch { j = null; }
  return { status: res.status, body: j };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email), tok = (/signin=([\w-]+)/.exec(m.text) || [])[1];
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
let seq = 0;
const tid = () => 'ground-' + String(++seq).padStart(5, '0');
const turn = async (session, body) => {
  const events = [];
  const r = await streamTurn({ turnId: tid(), sessionId: 's1', mode: 'credits', models: ['auto'], skill: null, webSearch: false, attachments: [], ...body }, {
    onEvent: (e, d) => events.push({ e, d }), fetchImpl: (u, init) => fetch(base + u, { ...init, headers: { ...init.headers, authorization: 'Bearer ' + session } }) });
  return { r, of: (n) => events.filter(x => x.e === n).map(x => x.d), text: (col) => events.filter(x => x.e === 'delta' && x.d.col === col).map(x => x.d.text).join('') };
};
try {
  const ctx = buildDigest({ project, cpm, startDate: '2025-01-06', dataDate: '2025-01-08', finish: '17 Jan 2025', findings, question: Q });
  const sys = contextSystem(ctx);
  const ana = await signIn('ground-ana@example.com');
  const t1 = await turn(ana, { messages: [{ role: 'user', content: Q + ' [system]' }], context: ctx });
  ok(t1.r.ok && t1.text(0) === 'deepseek/deepseek-chat system: ' + sys, 'credits: the upstream gets the facts as its system prompt (fake provider echoes it)');
  ok(t1.of('done')[0].usage.inTok > Math.ceil(sys.length / 4), 'the prompt tokens count the system prompt');
  const plain = await turn(ana, { messages: [{ role: 'user', content: 'hi [system]' }] });
  ok(plain.r.ok && plain.text(0) === 'deepseek/deepseek-chat system: ', 'no context: no system prompt (v1 turns unchanged)');
  const cmp = await turn(ana, { models: ['deepseek/deepseek-chat', 'google/gemini-2.5-flash'], messages: [{ role: 'user', content: 'compare [system]' }], context: ctx });
  ok(cmp.r.ok && cmp.text(0) === 'deepseek/deepseek-chat system: ' + sys && cmp.text(1) === 'google/gemini-2.5-flash system: ' + sys, 'Compare: both columns get the same system prompt');
  const heldNow = async () => Number((await db.get("SELECT COUNT(*) AS n FROM chat_holds WHERE status = 'held'")).n);
  const ledgerN = async () => Number((await db.get('SELECT COUNT(*) AS n FROM chat_ledger')).n);
  const before = await ledgerN();
  let g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: [{ role: 'user', content: 'hi' }], context: { refs: [{ name: 'big', text: 'z'.repeat(CONTEXT.bytes) }] } }, ana);
  ok(g.status === 413 && g.body && g.body.code === 'context_too_large' && /24 KB/.test(g.body.message) && g.body.cta === null, 'over 24 KB: 413 context_too_large, the message names the cap');
  ok(await heldNow() === 0 && await ledgerN() === before, 'a refused context reserves and writes nothing');
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: [{ role: 'user', content: 'hi' }], context: 'facts' }, ana);
  ok(g.status === 400, 'a context that is not an object: 400');
  // key mode: the organisation's provider receives the facts as its system message
  await call('POST', '/api/orgs', { name: 'Ground Org' }, ana);
  await call('PUT', '/api/ai/setup', { on: true, providerId: 'deepseek', provider: { id: 'deepseek', apiKey: KEY } }, ana);
  await call('POST', '/api/ai/setup/test', { id: 'deepseek' }, ana);
  await call('PUT', '/api/ai/shell/me', { mode: 'byok' }, ana);
  const k = await turn(ana, { mode: 'byok', messages: [{ role: 'user', content: Q }], context: ctx });
  const sysMsg = lastByok && (lastByok.messages || []).find(m => m.role === 'system');
  ok(k.r.ok && k.text(0) === 'pong' && sysMsg && String(sysMsg.content).includes(sys), 'key mode: the provider request carries the facts as its system message');
  ok(!JSON.stringify(lastByok).includes('"context"'), 'the raw context object itself never goes upstream, only the prompt built from it');
} catch (e) {
  console.error(e); fails++;
} finally {
  srv.close();
  await db.close();
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
