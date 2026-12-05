// Chat shell backend (docs/architecture/chat-contract.md, /api/ai/shell/*): ledger invariants (append-only, starter once per email and
// device, monthly before purchased, holds settle / release, never negative, concurrency), every gate code with its HTTP status, the
// event stream parsed by the client's parseFrames / streamTurn, idempotent turnId and top-up callback, compare column failure, abort
// release, key mode (no limits, no credits fallback, key never returned), usage, runs and CSV. Fake providers only: no network, no key.
// Usage: npm run test:server-chat
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createTopup } from '../../server/chat/topup.mjs';
import { MODELS, AUTO, creditsFor, holdFor, modelById } from '../../server/chat/catalogue.mjs';
import { createUpstream } from '../../server/chat/upstream.mjs';
import { parseFrames, streamTurn } from '../src/chat/api.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (c) passes++; else fails++; };
const KEY = 'sk-test-0000-FAKE-wxyz';
const pause = (ms) => new Promise(r => setTimeout(r, ms));

let clock = Date.parse('2026-11-09T08:00:00.000Z');
const now = () => clock;
const env = { SOLV_CHAT_FAKE: '1', XENDIT_SECRET_KEY: 'xnd_development_test', XENDIT_WEBHOOK_TOKEN: 'cb-token-test' };
const xenditCalls = [];
let invoiceSeq = 0;
const transport = async (url, init) => { const body = JSON.parse(init.body); xenditCalls.push({ url, body, headers: init.headers }); invoiceSeq++; return { status: 200, json: { id: 'inv_' + invoiceSeq, invoice_url: 'https://checkout.xendit.co/inv_' + invoiceSeq, status: 'PENDING' } }; };
let byokFault = 0;
const aiFetch = async (url, init) => {
  if (/\/models$/.test(url)) return new Response(JSON.stringify({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }), { status: 200 });
  if (byokFault) return new Response(JSON.stringify({ error: { message: 'fault ' + byokFault } }), { status: byokFault });
  const req = JSON.parse(init.body);
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'pong from ' + req.model } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
};

const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer, now, env, billing: { env, transport }, appUrl: 'http://localhost:33033',
  ai: { secret: 'test-secret', fetchImpl: aiFetch, lookup: async () => [{ address: '93.184.216.34' }] } });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let j = null; try { j = JSON.parse(text); } catch { /* CSV or SSE */ }
  return { status: res.status, body: j, text, headers: res.headers };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin') }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
let seq = 0;
const tid = () => 'turn-' + String(++seq).padStart(5, '0');
const msg = (content) => [{ role: 'user', content }];
/** POST turn through the client's own streamTurn (parseFrames inside). */
const turn = async (session, body, { signal, onEvent } = {}) => {
  const events = [];
  const r = await streamTurn({ turnId: tid(), sessionId: 's1', mode: 'credits', models: ['auto'], skill: null, webSearch: false, attachments: [], ...body }, {
    signal, onEvent: (e, d) => { events.push({ e, d }); if (onEvent) onEvent(e, d); },
    fetchImpl: (u, init) => fetch(base + u, { ...init, headers: { ...init.headers, authorization: 'Bearer ' + session } }) });
  return { r, events, of: (n) => events.filter(x => x.e === n).map(x => x.d), text: (col) => events.filter(x => x.e === 'delta' && x.d.col === col).map(x => x.d.text).join('') };
};
const isGate = (b, code, status, res) => res.status === status && b && b.code === code && typeof b.message === 'string' && b.message.length > 0 && (b.cta === null || (typeof b.cta.label === 'string' && typeof b.cta.action === 'string'));
const me = async (s, headers) => (await call('GET', '/api/ai/shell/me', null, s, headers)).body;
const ledgerRows = (wallet) => db.all('SELECT * FROM chat_ledger WHERE wallet = ? ORDER BY id', wallet);
const userId = async (email) => (await db.get('SELECT id FROM users WHERE email = ?', email)).id;
const held = async () => Number((await db.get("SELECT COUNT(*) AS n FROM chat_holds WHERE status = 'held'")).n);
const until = async (fn, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await pause(20); } return false; };

try {
  console.log('catalogue and numbers');
  {
    ok(MODELS.length >= 6 && MODELS.every(m => m.price[0] > 0 && m.price[1] > 0) && MODELS.some(m => m.tier === 'premium') && MODELS.some(m => m.tier === 'standard'), 'every model has an input and output token price and a tier');
    const ds = modelById('deepseek/deepseek-chat');
    // 1M output tokens of DeepSeek: 1.10 USD x 16000 x 1.35 / 100 = 237.6 -> 238 credits
    ok(creditsFor(ds, 0, 1e6) === 238 && creditsFor(ds, 0, 0) === 0 && creditsFor(ds, 1, 0) === 1, 'credits = token cost x Rp16.000 x 1.35 / Rp100, rounded up; nothing used costs nothing');
    ok(holdFor(ds, msg('hi')) >= creditsFor(ds, 3, 2048), 'a hold covers the prompt and the longest reply');
    ok(AUTO.free === 'deepseek/deepseek-chat' && AUTO.plus === 'anthropic/claude-sonnet-5.5' && AUTO.pro === 'anthropic/claude-sonnet-5.5', 'Auto is Claude Sonnet 5.5 on Plus and Pro, DeepSeek on Free');
    ok(!!modelById('anthropic/claude-opus-5.5') && !!modelById('anthropic/claude-sonnet-5.5'), 'Claude Opus 5.5 stays selectable in the catalogue');
  }
  console.log('house key on the Anthropic API maps the catalogue id');
  {
    const seen = [];
    const anthropicFetch = async (url, init) => { seen.push({ url, body: JSON.parse(init.body), key: (init.headers || {})['x-api-key'] }); return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'hi' }] }), { status: 200, headers: { 'content-type': 'application/json' } }); };
    const msgs = [{ role: 'user', content: 'hello' }];
    const claudeUp = createUpstream({ env: { SOLV_CHAT_UPSTREAM_KEY: KEY, SOLV_CHAT_UPSTREAM_PROVIDER: 'claude' }, fetchImpl: anthropicFetch });
    const a = await claudeUp.credits('anthropic/claude-sonnet-5.5', msgs);
    ok(seen.length === 1 && /api\.anthropic\.com\/v1\/messages$/.test(seen[0].url) && seen[0].body.model === 'claude-sonnet-5-5' && seen[0].key === KEY && a.text === 'hi', 'the Anthropic wire call uses claude-sonnet-5-5 with the house key');
    const orUp = createUpstream({ env: { SOLV_CHAT_UPSTREAM_KEY: KEY }, fetchImpl: anthropicFetch });
    const orSeen = seen.length;
    await orUp.credits('anthropic/claude-sonnet-5.5', msgs);
    ok(seen.length === orSeen + 1 && /openrouter\.ai/.test(seen[orSeen].url) && seen[orSeen].body.model === 'anthropic/claude-sonnet-5.5', 'OpenRouter stays the default upstream and takes the catalogue id');
  }

  console.log('me, starter, wallets');
  ok((await call('GET', '/api/ai/shell/me')).status === 401, 'the chat shell needs a signed-in user');
  const ana = await signIn('ana@example.com');
  const m0 = await me(ana, { 'x-solv-device': 'device-ana' });
  ok(m0.plan === 'free' && m0.mode === 'credits' && m0.wallet === 'personal' && m0.balance.org === null, 'a new user without an organisation: free plan, credits mode, personal wallet');
  ok(m0.balance.personal.balance === 50 && m0.balance.personal.starter === 50 && m0.balance.personal.purchased === 0 && m0.balance.personal.monthly === 0 && /^2026-11-23T/.test(m0.balance.personal.starterExpiresAt), 'starter: 50 credits, expiring after 14 days');
  ok(m0.limits.dailyCreditMessages === 20 && m0.limits.compareMax === 2 && m0.limits.compareRunsPerDay === 3 && m0.limits.models === 'standard' && m0.limits.fairUse === null && m0.limits.usedToday === 0, 'free limits: 20 credit messages a day, compare 2 models and 3 runs a day, Standard models');
  ok(m0.byok.status === 'unset' && m0.byok.provider === null && m0.byok.hint === null, 'no key: byok unset');
  await me(ana, { 'x-solv-device': 'device-ana' });
  const anaId = await userId('ana@example.com');
  ok((await ledgerRows('u:' + anaId)).filter(r => r.kind === 'starter').length === 1 && (await me(ana)).balance.personal.balance === 50, 'starter is granted once, however often the wallet is read');
  const bo = await signIn('bo@example.com');
  ok((await me(bo, { 'x-solv-device': 'device-ana' })).balance.personal.balance === 0, 'a second account on the same device gets no starter');
  const cy = await signIn('cy@example.com');
  ok((await me(cy, { 'x-solv-device': 'device-cy' })).balance.personal.balance === 50, 'a new email on a new device gets its starter');
  ok((await call('GET', '/api/ai/shell/wallet?scope=org', null, ana)).status === 404, 'no organisation: no organisation wallet');

  console.log('models');
  const free = (await call('GET', '/api/ai/shell/models?mode=credits', null, ana)).body;
  ok(Array.isArray(free) && free.length === MODELS.length && !free.some(m => m.id === 'auto'), 'the credits list has every model and no auto row');
  ok(free.every(m => ['id', 'name', 'vendor', 'tier', 'vision', 'cost', 'locked'].every(k => k in m) && [1, 2, 3].includes(m.cost)), 'each model has id, name, vendor, tier, vision, cost 1..3 and locked');
  ok(free.filter(m => m.tier === 'premium').every(m => m.locked) && free.filter(m => m.tier === 'standard').every(m => !m.locked), 'Free: Premium models are locked, Standard open');

  console.log('turn: stream, settle, idempotent');
  const t1 = await turn(ana, { messages: msg('hello'), source: 'home' });
  const start = t1.of('start')[0], done = t1.of('done')[0], end = t1.of('end')[0];
  ok(t1.r.ok && start && start.columns.length === 1 && start.columns[0].model === 'deepseek/deepseek-chat' && start.hold > 0, 'start names the column (auto = a Standard model on Free) and the hold');
  ok(t1.text(0) === 'deepseek/deepseek-chat says: hello' && t1.of('delta').length > 1, 'the reply streams as several delta frames');
  ok(done && done.col === 0 && done.usage.inTok > 0 && done.usage.outTok > 0 && done.usage.credits >= 1 && done.usage.credits <= start.hold, 'done carries tokens and the credits charged');
  ok(end && end.turnId === start.turnId && end.balance.balance === 50 - done.usage.credits && end.balance.starter === 50 - done.usage.credits, 'end carries the wallet after the turn; starter is spent first');
  const kinds = (await ledgerRows('u:' + anaId)).map(r => r.kind);
  ok(kinds.join(',') === 'starter,hold,settle', 'ledger: starter, hold, settle');
  ok(await held() === 0, 'no hold stays reserved');
  const w1 = (await call('GET', '/api/ai/shell/wallet?scope=personal', null, ana)).body;
  ok(w1.balance === end.balance.balance && w1.rows.length === 3 && w1.rows[0].kind === 'settle' && w1.rows[2].kind === 'starter' && w1.rows.every(r => 'at' in r && 'credits' in r && 'balance' in r && 'model' in r && 'note' in r), 'wallet: balance and rows newest first');
  // the same turnId again: the stored result, nothing charged twice; parsed from raw bytes cut into small pieces
  const again = await fetch(base + '/api/ai/shell/turn', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ana }, body: JSON.stringify({ turnId: start.turnId, mode: 'credits', models: ['auto'], messages: msg('hello') }) });
  const raw = await again.text();
  let buf = '', frames = [];
  for (let i = 0; i < raw.length; i += 7) { const p = parseFrames(buf + raw.slice(i, i + 7)); buf = p.rest; frames = frames.concat(p.frames); }
  ok(again.status === 200 && /text\/event-stream/.test(again.headers.get('content-type')) && buf === '', 'the event stream is text/event-stream and parseFrames reads it whole, even cut in 7-byte pieces');
  ok(frames.map(f => f.event).join(',') === 'start,delta,done,end' && frames[1].data.text === 'deepseek/deepseek-chat says: hello' && frames[2].data.usage.credits === done.usage.credits, 'a repeated turnId replays the stored answer');
  ok((await ledgerRows('u:' + anaId)).length === 3 && (await me(ana)).balance.personal.balance === end.balance.balance && (await me(ana)).limits.usedToday === 1, 'a repeated turnId charges nothing and counts once');
  ok((await call('POST', '/api/ai/shell/turn', { turnId: start.turnId, models: ['auto'], messages: msg('x') }, bo)).status === 409, "another user's turnId is refused");
  ok((await call('POST', '/api/ai/shell/turn', { turnId: 'x', models: ['auto'], messages: msg('x') }, ana)).status === 400, 'a malformed turnId is a 400');

  console.log('gates (status + code + message + cta)');
  let g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['anthropic/claude-opus-5.5'], messages: msg('hi') }, ana);
  ok(isGate(g.body, 'feature_locked', 403, g) && g.body.cta.action === 'plans', 'feature_locked 403: a Premium model on Free');
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['deepseek/deepseek-chat', 'google/gemini-2.5-flash', 'openai/gpt-4.1-mini'], messages: msg('hi') }, ana);
  ok(isGate(g.body, 'compare_limit', 429, g) && g.body.cta.action === 'plans', 'compare_limit 429: 3 models on Free');
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('hi'), attachments: Array.from({ length: 6 }, (_, i) => ({ name: 'f' + i, type: 'image/png', size: 10 })) }, ana);
  ok(isGate(g.body, 'attachment_limit', 413, g), 'attachment_limit 413: too many files');
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('hi') }, bo);
  ok(isGate(g.body, 'insufficient_credits', 402, g) && g.body.cta.action === 'topup', 'insufficient_credits 402: an empty wallet');
  const gs = await streamTurn({ turnId: tid(), mode: 'credits', models: ['auto'], messages: msg('hi') }, { fetchImpl: (u, init) => fetch(base + u, { ...init, headers: { ...init.headers, authorization: 'Bearer ' + bo } }) });
  ok(!gs.ok && gs.gate && gs.gate.code === 'insufficient_credits' && gs.status === 402, 'streamTurn hands the gate to the UI');
  ok(await held() === 0 && (await ledgerRows('u:' + (await userId('bo@example.com')))).length === 0, 'a refused turn reserves and writes nothing');

  console.log('compare: columns stream on their own, one failure releases only its hold');
  const before = (await me(ana)).balance.personal.balance;
  const c1 = await turn(ana, { models: ['deepseek/deepseek-chat', 'google/gemini-2.5-flash'], messages: msg('compare [fail:google/gemini-2.5-flash]') });
  const err = c1.of('error')[0], cdone = c1.of('done');
  ok(c1.of('start')[0].columns.length === 2 && cdone.length === 1 && cdone[0].col === 0 && c1.text(0).startsWith('deepseek/deepseek-chat says'), 'the healthy column streams and settles');
  ok(err && err.col === 1 && err.code === 'upstream_error' && err.cta && err.cta.action === 'retry', 'the failing column gets error { col, code, message, cta: retry }');
  const crows = (await ledgerRows('u:' + anaId)).slice(-4).map(r => r.kind).sort().join(',');
  ok(crows === 'hold,hold,release,settle' && (await me(ana)).balance.personal.balance === before - cdone[0].usage.credits && c1.of('end')[0].balance.balance === before - cdone[0].usage.credits, 'only the failed column is released; the wallet pays for the healthy one');
  await turn(ana, { models: ['deepseek/deepseek-chat', 'google/gemini-2.5-flash'], messages: msg('two') });
  const c3 = await turn(ana, { models: ['deepseek/deepseek-chat', 'openai/gpt-4.1-mini'], messages: msg('three') });
  ok(c3.r.ok && c3.of('done').length === 2, 'the third compare run of the day works');
  ok((await me(ana)).limits.compareRunsUsed === 3, 'compare runs are counted');
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['deepseek/deepseek-chat', 'openai/gpt-4.1-mini'], messages: msg('four') }, ana);
  ok(isGate(g.body, 'compare_limit', 429, g) && /3 compare runs a day/.test(g.body.message), 'the fourth compare run on Free: compare_limit');

  console.log('abort and concurrency');
  {
    const bal0 = (await me(cy)).balance.personal.balance;
    const ac = new AbortController();
    const long = 'slow [slow] ' + 'word '.repeat(60);
    let firstDelta;
    const seen = new Promise(r => { firstDelta = r; });
    const p = turn(cy, { messages: msg(long) }, { signal: ac.signal, onEvent: (e) => { if (e === 'delta') firstDelta(); } });
    await seen;
    ok(await held() === 1, 'a running column holds its credits');
    g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('meanwhile') }, cy);
    ok(isGate(g.body, 'concurrent_turn', 409, g), 'concurrent_turn 409: a second message while one is answered');
    ac.abort();
    const r = await p;
    ok(r.r.aborted === true, 'Stop aborts the stream on the client');
    ok(await until(async () => (await held()) === 0 && (await db.get("SELECT status FROM chat_turns WHERE user_id = ? ORDER BY created_at DESC, id DESC", await userId('cy@example.com'))).status === 'done'), 'the server sees the abort and finishes the turn');
    const cyRows = await ledgerRows('u:' + (await userId('cy@example.com')));
    ok((await me(cy)).balance.personal.balance === bal0 && cyRows[cyRows.length - 1].kind === 'release' && cyRows[cyRows.length - 1].note === 'Stopped', 'abort releases the hold: the balance is back where it was');
    const after = await turn(cy, { messages: msg('next') });
    ok(after.r.ok && after.of('done').length === 1, 'the next message runs after a stop');
  }
  {
    // parallel holds on one wallet: exactly as many as the balance covers, never below zero
    const L = app.chat.ledger, wid = 'u:parallel';
    await db.tx(async (t) => { await L.open(t, wid); await L.purchase(t, wid, 50, 'seed', 'seed'); });
    const tries = await Promise.all(Array.from({ length: 10 }, (_, i) => db.tx(async (t) => !!(await L.hold(t, await L.open(t, wid), 'par:' + i, 7, 'm')))));
    const w = await db.get('SELECT * FROM chat_wallets WHERE id = ?', wid);
    ok(tries.filter(Boolean).length === 7 && Number(w.purchased) === 1, '10 parallel holds of 7 on 50 credits: 7 pass, 1 credit left');
    // which 7 win the race is not fixed: the steps below use holds that won, and one that lost
    const won = tries.map((x, i) => (x ? 'par:' + i : null)).filter(Boolean), lost = tries.map((x, i) => (x ? null : 'par:' + i)).filter(Boolean);
    const s1 = await L.settle(won[0], 3, 'm'), s1b = await L.settle(won[0], 3, 'm');
    ok(s1.charged === 3 && s1.wallet.purchased === 5 && s1b === null, 'settle below the hold refunds the rest, once');
    const s2 = await L.settle(won[1], 40, 'm');
    ok(s2.charged === 12 && s2.wallet.purchased === 0, 'a cost above the hold takes only what is left: the balance never goes negative');
    ok(await L.release(won[1]) === null && await L.release(lost[0]) === null && (await L.release(won[2])).purchased === 7, 'release runs once and only on a hold still reserved (never on a settled or a refused hold)');
    let threw = false; try { await db.run('UPDATE chat_wallets SET purchased = -1 WHERE id = ?', wid); } catch { threw = true; }
    ok(threw, 'the database refuses a negative bucket');
    for (const id of won.slice(3)) await L.release(id);
  }

  console.log('daily limit (Free)');
  {
    const dee = await signIn('dee@example.com');
    await me(dee, { 'x-solv-device': 'device-dee' });
    let okCount = 0;
    for (let i = 0; i < 20; i++) if ((await turn(dee, { messages: msg('n' + i) })).r.ok) okCount++;
    g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('21st') }, dee);
    ok(okCount === 20 && isGate(g.body, 'daily_limit_reached', 429, g), 'daily_limit_reached 429: the 21st credit message of the day on Free');
    ok((await me(dee)).limits.usedToday === 20 && (await me(dee)).balance.personal.balance >= 0, 'usedToday counts the 20; the balance stays at or above zero');
  }

  console.log('plans: Plus monthly credits, organisation wallet, fair use');
  const eve = await signIn('eve@example.com');
  const org = (await call('POST', '/api/orgs', { name: 'Riverside Builders' }, eve)).body;
  await db.run("UPDATE accounts SET plan_tier = 'plus' WHERE id = ?", org.id);
  const em = await me(eve, { 'x-solv-device': 'device-eve' });
  ok(em.plan === 'plus' && em.wallet === 'org' && em.balance.org.monthly === 1000 && em.balance.org.balance === 1000 && em.balance.personal.starter === 50, 'Plus: 1.000 monthly credits in the organisation wallet, which is the default wallet');
  ok(em.limits.dailyCreditMessages === null && em.limits.compareMax === 3 && em.limits.compareRunsPerDay === null && em.limits.models === 'all' && em.limits.fairUse.messages === 60 && em.limits.fairUse.minutes === 10, 'Plus limits: no daily cap, compare 3, all models, fair use 60 in 10 minutes');
  ok((await call('GET', '/api/ai/shell/models?mode=credits', null, eve)).body.every(m => !m.locked), 'Plus: no model is locked');
  ok((await me(eve)).balance.org.monthly === 1000 && (await ledgerRows('o:' + org.id)).filter(r => r.kind === 'monthly').length === 1, 'monthly credits are granted once a month');
  // top up the organisation wallet, then spend: monthly goes first, purchased stays
  const ot = await call('POST', '/api/ai/shell/topup', { pack: 'p50', scope: 'org', method: 'qris' }, eve);
  const ocb = await call('POST', '/api/webhooks/billing/xendit', { id: 'inv_' + invoiceSeq, external_id: ot.body.orderId, status: 'PAID', amount: 50000, paid_amount: 50000, currency: 'IDR' }, null, { 'x-callback-token': 'cb-token-test' });
  ok(ocb.status === 200 && ocb.body.result === 'applied' && (await me(eve)).balance.org.purchased === 525, 'the verified callback adds 525 purchased credits to the organisation wallet');
  const pt = await turn(eve, { models: ['anthropic/claude-opus-5.5', 'google/gemini-2.5-pro', 'openai/gpt-5'], messages: msg('premium compare') });
  const spent = pt.of('done').reduce((s, d) => s + d.usage.credits, 0);
  const eo = (await me(eve)).balance.org;
  ok(pt.of('done').length === 3 && eo.purchased === 525 && eo.monthly === 1000 - spent && spent > 0, 'Plus compares 3 Premium models; monthly credits are spent before purchased ones');
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto', 'auto', 'auto', 'auto'], messages: msg('4') }, eve);
  ok(isGate(g.body, 'compare_limit', 429, g), 'Plus compares at most 3 models');
  ok((await call('POST', '/api/ai/shell/topup', { pack: 'p25', scope: 'org', method: 'qris' }, cy)).status === 404, 'a non-member cannot top up an organisation wallet');
  for (let i = 0; i < 60; i++) await db.run("INSERT INTO chat_turns (id, user_id, account_id, mode, wallet, cols, source, status, created_at) VALUES (?, ?, ?, 'credits', ?, 1, 'home', 'done', ?)", 'fair-' + i, await userId('eve@example.com'), org.id, 'o:' + org.id, new Date(clock - 60000).toISOString());
  g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('61st') }, eve);
  ok(isGate(g.body, 'rate_limited', 429, g), 'rate_limited 429: fair use, 60 messages in 10 minutes on a paid plan');
  {
    // a new month: last month's monthly credits expire (no roll-over), the new grant arrives, purchased credits stay
    const L = app.chat.ledger, keep = clock;
    clock = Date.parse('2026-12-01T00:10:00.000Z');
    const w = await db.tx(async (t) => L.view(await L.open(t, 'o:' + org.id, { plan: 'plus' })));
    const tail = (await ledgerRows('o:' + org.id)).slice(-2);
    ok(w.monthly === 1000 && w.purchased === 525 && tail[0].kind === 'expire' && tail[0].credits === -(1000 - spent) && tail[1].kind === 'monthly', 'monthly credits do not roll over; purchased credits stay');
    const down = await db.tx(async (t) => L.view(await L.open(t, 'o:' + org.id, { plan: 'free' })));
    ok(down.monthly === 0 && down.purchased === 525, 'back on Free the monthly credits end, purchased stay');
    clock = keep;
  }

  console.log('top-up: Xendit invoice, verified callback only, once per order');
  {
    const bal0 = (await me(ana)).balance.personal;
    g = await call('POST', '/api/ai/shell/topup', { pack: 'p25', scope: 'personal', method: 'va' }, ana);
    ok(g.status === 400 && /Rp100\.000/.test(g.body.error), 'virtual account only from the Rp100.000 pack');
    ok((await call('POST', '/api/ai/shell/topup', { pack: 'p999', scope: 'personal', method: 'qris' }, ana)).status === 400, 'an unknown pack is refused');
    const t = await call('POST', '/api/ai/shell/topup', { pack: 'p100', scope: 'personal', method: 'va' }, ana);
    const x = xenditCalls[xenditCalls.length - 1];
    ok(t.status === 200 && t.body.status === 'pending' && /^solv-credits-/.test(t.body.orderId) && t.body.invoiceUrl === 'https://checkout.xendit.co/inv_' + invoiceSeq, 'POST topup answers { orderId, invoiceUrl, status: pending }');
    ok(/\/v2\/invoices$/.test(x.url) && x.body.amount === 100000 && x.body.currency === 'IDR' && x.body.external_id === t.body.orderId && x.body.payment_methods.includes('BCA') && /^Basic /.test(x.headers.authorization), 'an IDR invoice of Rp100.000 for the virtual account methods');
    const st = await call('GET', '/api/ai/shell/topup/' + t.body.orderId, null, ana);
    ok(st.body.status === 'pending' && st.body.credits === 1100 && (await me(ana)).balance.personal.balance === bal0.balance, 'pending: the browser return grants nothing');
    ok((await call('GET', '/api/ai/shell/topup/' + t.body.orderId, null, bo)).status === 404, "another user cannot read the order");
    const cb = (body, token = 'cb-token-test') => call('POST', '/api/webhooks/billing/xendit', body, null, token ? { 'x-callback-token': token } : {});
    const paid = { id: 'inv_' + invoiceSeq, external_id: t.body.orderId, status: 'PAID', amount: 100000, paid_amount: 100000, currency: 'IDR' };
    ok((await cb(paid, 'wrong')).status === 401 && (await cb(paid, null)).status === 401, 'a callback without the verification token is refused');
    ok((await cb({ ...paid, amount: 1000, paid_amount: 1000 })).status === 400, 'a callback whose amount does not match the order is refused');
    ok((await cb({ ...paid, id: 'inv_other' })).status === 400, 'a callback for another invoice id is refused');
    ok((await me(ana)).balance.personal.balance === bal0.balance, 'nothing was granted by the refused callbacks');
    const r1 = await cb(paid), r2 = await cb(paid);
    const after = (await me(ana)).balance.personal;
    ok(r1.body.result === 'applied' && r2.body.result === 'duplicate' && after.purchased === 1100 && after.balance === bal0.balance + 1100, 'the verified PAID callback grants 1.100 credits once; a repeat is a duplicate');
    ok((await call('GET', '/api/ai/shell/topup/' + t.body.orderId, null, ana)).body.status === 'paid', 'the order reads paid');
    await cb({ ...paid, status: 'EXPIRED' });
    ok((await call('GET', '/api/ai/shell/topup/' + t.body.orderId, null, ana)).body.status === 'paid' && (await me(ana)).balance.personal.purchased === 1100, 'a late EXPIRED never takes a paid order back');
    const f = await call('POST', '/api/ai/shell/topup', { pack: 'p25', scope: 'personal', method: 'ewallet' }, ana);
    await cb({ id: 'inv_' + invoiceSeq, external_id: f.body.orderId, status: 'EXPIRED', amount: 25000, currency: 'IDR' });
    ok((await call('GET', '/api/ai/shell/topup/' + f.body.orderId, null, ana)).body.status === 'expired' && (await me(ana)).balance.personal.purchased === 1100, 'an expired invoice grants nothing');
    // starter is still spent first, then purchased
    const s0 = (await me(ana)).balance.personal;
    const st2 = await turn(ana, { messages: msg('after top-up') });
    const s1 = (await me(ana)).balance.personal;
    ok(s1.purchased === 1100 && s1.starter === s0.starter - st2.of('done')[0].usage.credits, 'starter credits are used before purchased ones');
    let gate502 = null;
    try { await createTopup(db, { user: { id: anaId, email: 'ana@example.com' }, walletId: 'u:' + anaId, pack: 'p25', method: 'qris' }, { env: {} }); } catch (e) { gate502 = e; }
    ok(gate502 && gate502.status === 502 && gate502.extra.code === 'upstream_error', 'no Xendit keys: the top-up answers upstream_error');
    ok((await db.get("SELECT COUNT(*) AS n FROM chat_orders WHERE status = 'paid'")).n == 2, 'exactly the two verified orders are paid');
    // a top-up paid before the wallet was ever read still leaves the starter decision to the first read
    const fay = await signIn('fay@example.com');
    const ft = await call('POST', '/api/ai/shell/topup', { pack: 'p25', scope: 'personal', method: 'card' }, fay);
    await cb({ id: 'inv_' + invoiceSeq, external_id: ft.body.orderId, status: 'SETTLED', amount: 25000, currency: 'IDR' });
    const fw = (await me(fay, { 'x-solv-device': 'device-fay' })).balance.personal;
    ok(fw.purchased === 250 && fw.starter === 50 && fw.balance === 300, 'a top-up before the first read: 250 purchased and the 50 starter');
  }

  console.log('key mode (BYOK)');
  {
    const put = await call('PUT', '/api/ai/setup', { on: true, providerId: 'deepseek', provider: { id: 'deepseek', apiKey: KEY } }, eve);
    ok(put.status === 200, 'the owner stores a key (existing /api/ai/setup)');
    let b = (await me(eve)).byok;
    ok(b.status === 'invalid' && b.provider === 'deepseek', 'a stored key that was never tested reads invalid');
    await call('POST', '/api/ai/setup/test', { id: 'deepseek' }, eve);
    b = (await me(eve)).byok;
    ok(b.status === 'connected' && b.provider === 'deepseek' && /wxyz$/.test(b.hint) && b.models.includes('deepseek-chat'), 'after Test: connected, the last characters as a hint, the key models');
    await call('PUT', '/api/ai/shell/me', { mode: 'byok' }, eve);
    const km = await me(eve);
    ok(km.mode === 'byok' && km.limits.dailyCreditMessages === null && km.limits.compareMax === 4 && km.limits.compareRunsPerDay === null && km.limits.fairUse === null, 'key mode: no Solvarium limits, up to 4 columns');
    const ml = (await call('GET', '/api/ai/shell/models?mode=byok', null, eve)).body;
    ok(ml.length === 2 && ml.every(m => !m.locked) && ml[0].id === 'deepseek-chat', 'models?mode=byok lists the key models');
    const orgBefore = (await me(eve)).balance.org.balance;
    const k1 = await turn(eve, { mode: 'byok', models: ['deepseek-chat', 'deepseek-reasoner', 'auto', 'deepseek-chat'], messages: msg('key') });
    ok(k1.r.ok && k1.of('start')[0].hold === 0 && k1.of('done').length === 4 && k1.of('done').every(d => d.usage.credits === 0 && d.usage.outTok > 0) && k1.text(1) === 'pong from deepseek-reasoner', 'key mode on Free-like limits: 4 columns over the fair-use count, hold 0, credits 0, tokens counted');
    ok(k1.of('end')[0].balance === null && (await me(eve)).balance.org.balance === orgBefore, 'key mode never touches the wallet');
    g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), mode: 'byok', models: ['gpt-9'], messages: msg('x') }, eve);
    ok(isGate(g.body, 'model_not_in_provider', 409, g), 'model_not_in_provider 409: a model the key does not offer');
    byokFault = 429;
    const k2 = await turn(eve, { mode: 'byok', messages: msg('busy') });
    const e2 = k2.of('error')[0];
    ok(e2 && e2.code === 'rate_limited' && e2.cta.action === 'credits-once' && k2.of('done').length === 0, 'a provider 429 in key mode: rate_limited with the explicit "Use credits for this message" offer');
    byokFault = 0;
    await call('PUT', '/api/ai/setup', { egress: { allowedProviders: ['openai'] } }, eve);
    const ke = await turn(eve, { mode: 'byok', messages: msg('egress') });
    const ee = ke.of('error')[0];
    ok(ee && ee.code === 'provider_not_allowed' && ee.cta === null && (await me(eve)).byok.status === 'connected', 'a provider outside the allow-list: provider_not_allowed, not byok_key_invalid; the key stays connected');
    await call('PUT', '/api/ai/setup', { egress: { allowedProviders: null } }, eve);
    byokFault = 401;
    const k3 = await turn(eve, { mode: 'byok', messages: msg('bad') });
    const e3 = k3.of('error')[0];
    ok(e3 && e3.code === 'byok_key_invalid' && e3.cta.action === 'fixkey' && /rejected by DeepSeek/.test(e3.message), 'a provider 401: byok_key_invalid with Fix key');
    ok((await me(eve)).byok.status === 'invalid' && (await me(eve)).balance.org.balance === orgBefore, 'the key now reads invalid; nothing fell back to credits');
    byokFault = 0;
    g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), mode: 'byok', models: ['auto'], messages: msg('again') }, eve);
    ok(isGate(g.body, 'byok_key_invalid', 401, g), 'byok_key_invalid 401 before the stream once the key is known bad');
    g = await call('POST', '/api/ai/shell/turn', { turnId: tid(), mode: 'byok', models: ['auto'], messages: msg('none') }, ana);
    ok(isGate(g.body, 'byok_key_invalid', 401, g) && g.body.cta.action === 'fixkey', 'no key at all: byok_key_invalid with Fix key');
    const everything = JSON.stringify([await me(eve), ml, (await call('GET', '/api/ai/shell/wallet?scope=org', null, eve)).body, (await call('GET', '/api/ai/shell/usage/runs?period=all', null, eve)).body]);
    ok(!everything.includes(KEY) && !everything.includes('sk-test-0000'), 'the key never appears in any chat shell answer');
    await call('PUT', '/api/ai/shell/me', { mode: 'credits', wallet: 'personal' }, eve);
    const back = await me(eve);
    ok(back.mode === 'credits' && back.wallet === 'personal', 'PUT me switches mode and wallet');
    ok((await call('PUT', '/api/ai/shell/me', { mode: 'cash' }, eve)).status === 400 && (await call('PUT', '/api/ai/shell/me', { wallet: 'org' }, ana)).status === 400, 'PUT me refuses an unknown mode and an org wallet without an organisation');
  }

  console.log('usage, runs, CSV');
  {
    const u = (await call('GET', '/api/ai/shell/usage?period=7', null, ana)).body;
    const spentAna = (await ledgerRows('u:' + anaId)).filter(r => r.kind === 'hold' || r.kind === 'settle' || r.kind === 'release').reduce((s, r) => s - Number(r.credits), 0);
    ok(u.tiles.credits === spentAna && u.tiles.messages === 5 && u.tiles.compares === 3, 'tiles: credits equal what the ledger spent, messages and compares counted');
    ok(u.perDay.length === 1 && u.perDay[0].day === '2026-11-09' && u.perDay[0].credits === spentAna, 'per day');
    ok(u.byModel.reduce((s, r) => s + r.credits, 0) === spentAna && u.byModel.some(r => r.model === 'deepseek/deepseek-chat'), 'by model');
    ok(u.byMember.length === 1 && u.byMember[0].member === 'ana@example.com' && u.bySource.length === 1 && u.bySource[0].source === 'home', 'by member and by source');
    const ou = (await call('GET', '/api/ai/shell/usage?period=30&scope=org', null, eve)).body;
    ok(ou.tiles.credits === spent && ou.byMember[0].member === 'eve@example.com', 'scope=org: the turns paid from the organisation wallet');
    const runs = (await call('GET', '/api/ai/shell/usage/runs?period=all', null, ana)).body;
    ok(runs.length === 5 && runs[0].steps.length >= 1 && runs.every(r => 'at' in r && 'sessionId' in r && 'model' in r && 'inTok' in r && 'outTok' in r && 'credits' in r) && runs.find(r => r.steps.length === 2).steps.every(s => 'name' in s && 'model' in s && 'tokens' in s && 'credits' in s), 'runs: one row per message with a step per column');
    const csv = await call('GET', '/api/ai/shell/usage.csv?period=all', null, ana);
    const lines = csv.text.trim().split('\r\n');
    ok(csv.status === 200 && /text\/csv/.test(csv.headers.get('content-type')) && /attachment; filename="solvarium-chat-usage-all\.csv"/.test(csv.headers.get('content-disposition')) && lines[0] === 'at,session,model,in_tok,out_tok,credits' && lines.length === 6, 'usage.csv: a header and one line per run');
  }

  console.log('starter expiry and append-only');
  {
    clock += 15 * 86400000;
    const w = (await me(cy)).balance.personal;
    const rows = await ledgerRows('u:' + (await userId('cy@example.com')));
    ok(w.starter === 0 && w.starterExpiresAt === null && rows[rows.length - 1].kind === 'expire', 'starter credits expire after 14 days');
    let threw = 0;
    try { await db.run('UPDATE chat_ledger SET credits = 0'); } catch { threw++; }
    try { await db.run('DELETE FROM chat_ledger'); } catch { threw++; }
    ok(threw === 2, 'the ledger is append-only');
  }

  console.log('credits mode without an upstream');
  {
    const db2 = await openTestDb(), mail2 = memoryMailer();
    const srv2 = createServer(createApp({ db: db2, mailer: mail2, env: {} }));
    await new Promise(r => srv2.listen(0, '127.0.0.1', r));
    const b2 = `http://127.0.0.1:${srv2.address().port}`;
    await fetch(b2 + '/api/auth/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'zed@example.com' }) });
    const tok = (/signin=([\w-]+)/.exec(mail2.outbox[mail2.outbox.length - 1].text) || [])[1];
    const sres = await fetch(b2 + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok }) });
    const s2 = (/sm_session=([^;]+)/.exec(sres.headers.get('set-cookie') || '') || [])[1];
    const r = await fetch(b2 + '/api/ai/shell/turn', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s2 }, body: JSON.stringify({ turnId: 'turn-up-0001', models: ['auto'], messages: msg('hi') }) });
    const j = await r.json();
    ok(r.status === 502 && j.code === 'upstream_error' && j.message === 'Credits mode is not set up on this server', 'upstream_error 502 with the contract text when no house key is set');
    ok(Number((await db2.get("SELECT COUNT(*) AS n FROM chat_holds")).n) === 0, 'and nothing was reserved');
    srv2.close(); await db2.close();
  }
  // ---- dev-only setups: the house key from an organisation and sandbox payments (a separate server per environment)
  const boot = async (envX, aiFetchX) => {
    const dbX = await openTestDb(), mailX = memoryMailer(), warns = [];
    const keep = console.warn; console.warn = (...a) => warns.push(a.join(' '));
    let h;
    try { h = createApp({ db: dbX, mailer: mailX, env: envX, billing: { env: envX }, ai: { secret: 'test-secret', fetchImpl: aiFetchX, lookup: async () => [{ address: '93.184.216.34' }] } }); } finally { console.warn = keep; }
    const s = createServer(h);
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const b = `http://127.0.0.1:${s.address().port}`;
    const c = async (method, path, body, session, headers = {}) => {
      const res = await fetch(b + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      const text = await res.text(); let j = null; if (/json/.test(res.headers.get('content-type') || '')) j = JSON.parse(text);
      return { status: res.status, body: j, text, headers: res.headers };
    };
    const si = async (email) => {
      await c('POST', '/api/auth/link', { email });
      const m = [...mailX.outbox].reverse().find(x => x.to === email), tok = (/signin=([\w-]+)/.exec(m.text) || [])[1];
      const res = await fetch(b + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok }) });
      return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
    };
    const tn = async (session, body) => {
      const events = [];
      const r = await streamTurn({ turnId: tid(), mode: 'credits', models: ['auto'], messages: msg('hello house'), ...body }, { onEvent: (e, d) => events.push({ e, d }),
        fetchImpl: (u, init) => fetch(b + u, { ...init, headers: { ...init.headers, authorization: 'Bearer ' + session } }) });
      return { r, events, of: (n) => events.filter(x => x.e === n).map(x => x.d) };
    };
    return { db: dbX, warns, base: b, call: c, signIn: si, turn: tn, close: async () => { s.close(); await dbX.close(); } };
  };

  console.log('house key from an organisation (dev only)');
  {
    const seen = [];
    const houseFetch = async (url, init) => {
      if (/\/models$/.test(url)) return new Response(JSON.stringify({ data: [{ id: 'deepseek/deepseek-chat' }, { id: 'deepseek-chat' }] }), { status: 200 });
      const req = JSON.parse(init.body); seen.push({ url, model: req.model, auth: String((init.headers || {}).authorization || (init.headers || {}).Authorization || '') });
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'pong from ' + req.model } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const H = await boot({ SOLV_CHAT_UPSTREAM_ORG: '1' }, houseFetch);
    const errs = [], keepErr = console.error, keepWarn = console.warn;
    const capture = (...a) => errs.push(a.map(String).join(' '));
    try {
      const hank = await H.signIn('hank@example.com');
      const horg = (await H.call('POST', '/api/orgs', { name: 'House Org' }, hank)).body;
      ok(horg.id === 1, 'the organisation named in SOLV_CHAT_UPSTREAM_ORG exists');
      const ivy = await H.signIn('ivy@example.com');
      let g = await H.call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('hi') }, ivy);
      ok(isGate(g.body, 'upstream_error', 502, g) && g.body.message === 'Credits mode is not set up on this server', 'until that organisation has a connected key, credits mode is not set up');
      await H.call('PUT', '/api/ai/setup', { on: true, providerId: 'openrouter', provider: { id: 'openrouter', apiKey: KEY } }, hank);
      await H.call('POST', '/api/ai/setup/test', { id: 'openrouter' }, hank);
      console.error = capture; console.warn = capture; // nothing the server logs during a house-key turn may hold the key
      const t = await H.turn(ivy, {});
      console.error = keepErr; console.warn = keepWarn;
      const d = t.of('done')[0], e = t.of('end')[0];
      ok(t.r.ok && d && d.usage.credits >= 1 && e.balance.balance === 50 - d.usage.credits, "another user's credits turn runs on the organisation's key and is charged as usual");
      ok(seen.length === 1 && /openrouter\.ai/.test(seen[0].url) && seen[0].model === 'deepseek/deepseek-chat' && seen[0].auth.includes(KEY), 'OpenRouter takes the catalogue model id; the stored key is used on the server');
      const all = JSON.stringify([t.events, (await H.call('GET', '/api/ai/shell/me', null, ivy)).body, (await H.call('GET', '/api/ai/shell/models?mode=credits', null, ivy)).body, (await H.call('GET', '/api/ai/shell/usage/runs?period=all', null, ivy)).body, (await H.call('GET', '/api/ai/shell/wallet', null, ivy)).body, errs]);
      ok(!all.includes(KEY) && !all.includes('sk-test-0000'), 'the house key never appears in an answer, a frame or the log');
      await H.call('PUT', '/api/ai/setup', { providerId: 'deepseek', provider: { id: 'deepseek', apiKey: KEY } }, hank);
      await H.call('POST', '/api/ai/setup/test', { id: 'deepseek' }, hank);
      const t2 = await H.turn(ivy, { models: ['openai/gpt-4.1-mini'] });
      ok(t2.r.ok && t2.of('done').length === 1 && seen[seen.length - 1].model === 'deepseek-chat' && /api\.deepseek\.com/.test(seen[seen.length - 1].url), "another provider answers with the organisation's configured model");
    } finally { console.error = keepErr; console.warn = keepWarn; await H.close(); }
  }

  console.log('sandbox payments: top-up (dev only)');
  const P = await boot({ SOLV_PAY_SANDBOX: '1', SOLV_CHAT_FAKE: '1' }, aiFetch);
  try {
    const jo = await P.signIn('jo@example.com'), kim = await P.signIn('kim@example.com');
    const asCookie = (s, extra = {}) => ({ cookie: 'sm_session=' + s, origin: P.base, 'sec-fetch-site': 'same-origin', ...extra });
    const bal = async (s) => (await P.call('GET', '/api/ai/shell/me', null, s)).body.balance.personal;
    const b0 = await bal(jo);
    const t = await P.call('POST', '/api/ai/shell/topup', { pack: 'p50', scope: 'personal', method: 'qris' }, jo);
    const id = t.body.orderId;
    ok(t.status === 200 && t.body.status === 'pending' && t.body.invoiceUrl === '/api/ai/shell/sandbox-pay/' + id, 'no Xendit keys: the top-up answers the sandbox page as its invoice URL');
    const pg = await P.call('GET', t.body.invoiceUrl, null, jo);
    const csp = pg.headers.get('content-security-policy') || '', nonce = (/'nonce-([^']+)'/.exec(csp) || [])[1];
    ok(pg.status === 200 && /text\/html/.test(pg.headers.get('content-type')) && pg.text.includes('Test payment - no money moves') && pg.text.includes('Rp50.000') && pg.text.includes('525 credits') && pg.text.includes('qris'), 'the page shows the banner, the amount in Rp, the pack credits and the method');
    ok(['>Pay<', '>Fail<', '>Let it expire<', 'href="/"'].every(x => pg.text.includes(x)) && nonce && pg.text.includes(`<script nonce="${nonce}">`) && /default-src 'none'/.test(csp), 'Pay, Fail, Let it expire, a link back, and only its own nonce script may run');
    ok((await P.call('GET', t.body.invoiceUrl)).status === 401 && (await P.call('GET', t.body.invoiceUrl, null, kim)).status === 404, 'the page needs the signed-in user who started the order');
    ok((await P.call('POST', t.body.invoiceUrl, { outcome: 'paid' }, kim)).status === 404 && (await bal(jo)).purchased === 0, 'another user cannot pay it');
    let r = await P.call('POST', t.body.invoiceUrl, { outcome: 'paid' }, null, asCookie(jo, { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }));
    ok(r.status === 403 && (await bal(jo)).purchased === 0, 'a cross-site Pay is refused');
    r = await P.call('POST', t.body.invoiceUrl, { outcome: 'paid' }, null, asCookie(jo, { 'sec-fetch-site': undefined, origin: 'https://evil.example' }));
    ok(r.status === 403, 'a foreign Origin is refused too');
    ok((await P.call('POST', t.body.invoiceUrl, { outcome: 'free money' }, jo)).status === 400, 'an unknown outcome is a 400');
    r = await P.call('POST', t.body.invoiceUrl, { outcome: 'paid' }, null, asCookie(jo));
    const b1 = await bal(jo);
    ok(r.status === 200 && r.body.status === 'paid' && r.body.result === 'applied' && b1.purchased === 525 && b1.balance === b0.balance + 525, 'Pay from the page (same origin) grants 525 purchased credits');
    const poll = await P.call('GET', '/api/ai/shell/topup/' + id, null, jo);
    ok(poll.body.status === 'paid' && poll.body.credits === 525, "the app's polling (getTopup) reads paid and the credits");
    const r2 = await P.call('POST', t.body.invoiceUrl, { outcome: 'paid' }, jo), r3 = await P.call('POST', t.body.invoiceUrl, { outcome: 'failed' }, jo);
    ok(r2.body.result === 'duplicate' && r3.body.status === 'paid' && (await bal(jo)).purchased === 525, 'a second Pay does nothing, and a paid order cannot fail any more');
    const rows = await P.db.all("SELECT kind FROM chat_ledger WHERE wallet = ? AND kind = 'purchase'", 'u:' + (await P.db.get('SELECT id FROM users WHERE email = ?', 'jo@example.com')).id);
    ok(rows.length === 1, 'one purchase row in the ledger');
    const t2 = await P.call('POST', '/api/ai/shell/topup', { pack: 'p25', scope: 'personal', method: 'card' }, jo);
    const par = await Promise.all(Array.from({ length: 6 }, () => P.call('POST', t2.body.invoiceUrl, { outcome: 'paid' }, jo)));
    ok(par.filter(x => x.body.result === 'applied').length === 1 && (await bal(jo)).purchased === 775, '6 Pays at once: granted exactly once');
    for (const outcome of ['failed', 'expired']) {
      const tx = await P.call('POST', '/api/ai/shell/topup', { pack: 'p100', scope: 'personal', method: 'va' }, jo);
      const rr = await P.call('POST', tx.body.invoiceUrl, { outcome }, jo), late = await P.call('POST', tx.body.invoiceUrl, { outcome: outcome === 'failed' ? 'expired' : 'failed' }, jo);
      ok(rr.body.status === outcome && late.body.status === outcome && (await P.call('GET', '/api/ai/shell/topup/' + tx.body.orderId, null, jo)).body.status === outcome && (await bal(jo)).purchased === 775, outcome + ': the order ends ' + outcome + ' and grants nothing');
    }
    ok((await P.call('GET', '/api/ai/shell/sandbox-pay/' + id, null, jo)).text.includes('disabled'), 'a settled order shows its buttons disabled');

    console.log('sandbox payments: plan upgrade (dev only)');
    const lee = await P.signIn('lee@example.com');
    const lorg = (await P.call('POST', '/api/orgs', { name: 'Lee Works' }, lee)).body;
    await P.call('POST', `/api/orgs/${lorg.id}/invites`, { email: 'kim@example.com', role: 'editor' }, lee);
    const co = await P.call('POST', `/api/orgs/${lorg.id}/billing/checkout`, { tier: 'plus', email: 'lee@example.com', country: 'ID', termsVersion: 'v1' }, lee);
    ok(co.status === 200 && co.body.provider === 'sandbox' && /^\/api\/ai\/shell\/sandbox-pay\/solv-plan-/.test(co.body.checkoutUrl) && co.body.currency === 'IDR' && co.body.amountCents === 14900000, 'the plan checkout answers the sandbox page (the Plans screen navigates to checkoutUrl)');
    const pp = await P.call('GET', co.body.checkoutUrl, null, lee);
    ok(pp.text.includes('Rp149.000') && pp.text.includes('Plus plan, 1 month'), 'the page shows the plan and its price');
    ok((await P.call('POST', co.body.checkoutUrl, { outcome: 'paid' }, kim)).status === 404, 'only the owner who checked out pays the plan');
    const before = (await P.call('GET', '/api/ai/shell/me', null, lee)).body;
    ok(before.plan === 'free' && before.balance.org.monthly === 0, 'before paying: Free, no monthly credits');
    const pay = await P.call('POST', co.body.checkoutUrl, { outcome: 'paid' }, null, asCookie(lee));
    const after = (await P.call('GET', '/api/ai/shell/me', null, lee)).body;
    const sub = await P.db.get('SELECT * FROM subscriptions WHERE account_id = ?', lorg.id);
    ok(pay.status === 200 && pay.body.status === 'paid' && after.plan === 'plus' && after.wallet === 'org' && after.balance.org.monthly === 1000, 'Pay activates Plus and its 1.000 monthly credits');
    ok(sub && sub.tier === 'plus' && sub.status === 'active' && sub.provider === 'sandbox' && (await P.call('GET', `/api/orgs/${lorg.id}/billing`, null, lee)).body.tier === 'plus', 'through the billing webhook handler: subscription active, Billing reads Plus');
    const audits = async () => Number((await P.db.get("SELECT COUNT(*) AS n FROM plan_audit WHERE account_id = ? AND action = 'plan'", lorg.id)).n);
    const a0 = await audits();
    const again = await P.call('POST', co.body.checkoutUrl, { outcome: 'paid' }, lee);
    ok(again.body.result === 'duplicate' && await audits() === a0 && Number((await P.db.get("SELECT COUNT(*) AS n FROM invoices WHERE account_id = ?", lorg.id)).n) === 1, 'a second Pay changes nothing (one plan change, one invoice)');
    const co2 = await P.call('POST', `/api/orgs/${lorg.id}/billing/checkout`, { tier: 'pro', email: 'lee@example.com', country: 'ID', termsVersion: 'v1' }, lee);
    const fl = await P.call('POST', co2.body.checkoutUrl, { outcome: 'failed' }, lee);
    ok(fl.body.status === 'failed' && (await P.call('GET', '/api/ai/shell/me', null, lee)).body.plan === 'plus', 'a failed plan payment leaves the plan as it was');
  } finally { await P.close(); }
  ok((await call('GET', '/api/ai/shell/sandbox-pay/solv-credits-x', null, ana)).status === 404, 'without SOLV_PAY_SANDBOX the sandbox routes do not exist');

  console.log('production refuses both dev settings');
  {
    const Q = await boot({ NODE_ENV: 'production', SOLV_PAY_SANDBOX: '1', SOLV_CHAT_UPSTREAM_ORG: '1' }, aiFetch);
    try {
      ok(Q.warns.filter(w => /SOLV_PAY_SANDBOX is ignored/.test(w)).length === 1 && Q.warns.filter(w => /SOLV_CHAT_UPSTREAM_ORG is ignored/.test(w)).length === 1, 'one boot line for each ignored setting');
      const q = await Q.signIn('quinn@example.com');
      await Q.call('POST', '/api/orgs', { name: 'Prod Org' }, q);
      await Q.call('PUT', '/api/ai/setup', { on: true, providerId: 'deepseek', provider: { id: 'deepseek', apiKey: KEY } }, q);
      await Q.call('POST', '/api/ai/setup/test', { id: 'deepseek' }, q);
      const g = await Q.call('POST', '/api/ai/shell/turn', { turnId: tid(), models: ['auto'], messages: msg('hi') }, q);
      ok(isGate(g.body, 'upstream_error', 502, g), 'production: an organisation key is never the house key');
      const tp = await Q.call('POST', '/api/ai/shell/topup', { pack: 'p25', scope: 'personal', method: 'qris' }, q);
      ok(tp.status === 502 && tp.body.code === 'upstream_error' && (await Q.call('GET', '/api/ai/shell/sandbox-pay/solv-credits-x', null, q)).status === 404 && (await Q.call('POST', '/api/ai/shell/sandbox-pay/solv-credits-x', { outcome: 'paid' }, q)).status === 404, 'production: no sandbox top-up, and the sandbox routes answer 404');
    } finally { await Q.close(); }
  }
} catch (e) {
  console.error(e); fails++;
} finally {
  srv.close();
  await db.close();
}
// The client sends one stable device id per browser (x-solv-device) on every call, so starter credits stay once per device
{
  const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const seen = [];
  const fetchImpl = async (u, init) => { seen.push((init.headers || {})['x-solv-device']); return new Response('{}', { status: 200 }); };
  const api = await import('../src/chat/api.js');
  await api.getMe({ fetchImpl }); await api.getWallet('personal', { fetchImpl }); await api.streamTurn({ turnId: 't' }, { fetchImpl });
  ok(seen.length === 3 && /^[0-9a-f-]{16,}$/.test(seen[0]) && seen.every(d => d === seen[0]), 'the client sends the same x-solv-device id on every call');
  delete globalThis.localStorage;
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
