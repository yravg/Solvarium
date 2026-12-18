// SchedMate /api/ai proxy (T-12-01): an organisation's model key is stored encrypted, only its last 4
// characters come back, every model call goes through the server with the stored key, and a per-organisation
// request limit refuses calls with the reset time. The provider is a fake fetch; no real key or network.
// Usage: npm run test:server-ai
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createAi, keyFrom, seal, open } from '../../server/ai.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const KEY = 'sk-test-0000-FAKE-wxyz';

console.log('encryption');
{
  const k = keyFrom('test-secret'), box = seal(k, { apiKey: KEY });
  ok(!box.includes(KEY) && open(k, box).apiKey === KEY, 'a sealed setup hides the key and opens with the same secret');
  let threw = false; try { open(keyFrom('other'), box); } catch { threw = true; }
  ok(threw, 'another secret cannot open it');
}

const calls = [];
const fakeFetch = async (url, init) => {
  calls.push({ url, auth: (init && init.headers && (init.headers.authorization || init.headers.Authorization)) || '' });
  if (/\/models$/.test(url)) return new Response(JSON.stringify({ data: [{ id: 'deepseek-chat' }] }), { status: 200 });
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'pong' } }] }), { status: 200 });
};
const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, ai: { secret: 'test-secret', limit: { requests: 2, windowMin: 60 }, fetchImpl: fakeFetch, lookup: async () => [{ address: '93.184.216.34' }] } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin') }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};

try {
  const owner = await signIn('ana@example.com');
  const org = (await call('POST', '/api/orgs', { name: 'Riverside Builders' }, owner)).body;
  await call('POST', `/api/orgs/${org.id}/invites`, { email: 'bo@example.com', role: 'viewer' }, owner);
  const inviteToken = linkFrom('bo@example.com', 'invite');
  const viewer = await signIn('bo@example.com');
  await call('POST', '/api/invites/accept', { token: inviteToken }, viewer);

  console.log('setup');
  ok((await call('GET', '/api/ai/setup')).status === 401, 'the setup needs a signed-in user');
  const put = await call('PUT', '/api/ai/setup', { on: true, providerId: 'deepseek', provider: { id: 'deepseek', apiKey: KEY } }, owner);
  const pub = put.body.providers && put.body.providers.deepseek;
  ok(put.status === 200 && pub && pub.keySet && !JSON.stringify(put.body).includes(KEY) && /wxyz/.test(pub.keyHint || ''), 'the owner saves a key; the reply shows only "key set" and the last 4 characters');
  const row = await db.get('SELECT cfg_enc FROM ai_setup WHERE account_id = ?', org.id);
  ok(row && !row.cfg_enc.includes(KEY) && !row.cfg_enc.includes('sk-test'), 'the database holds the key only in encrypted form');
  const got = await call('GET', '/api/ai/setup', null, viewer);
  ok(got.status === 200 && got.body.providers.deepseek.keySet && !JSON.stringify(got.body).includes(KEY), 'a member reads the setup without the key');
  ok((await call('PUT', '/api/ai/setup', { provider: { id: 'deepseek', apiKey: 'sk-evil' } }, viewer)).status === 403, 'a viewer cannot change the setup');
  ok((await call('PUT', '/api/ai/setup', { provider: { id: 'nope' } }, owner)).status === 400, 'an unknown provider is refused');

  console.log('chat through the server');
  const u0 = (await call('GET', '/api/ai/usage', null, owner)).body;
  ok(u0.used === 0 && u0.limit === 2 && !!u0.resetsAt, 'usage starts at 0 of the limit with a reset time');
  const denied = await call('POST', '/api/ai/chat', { id: 'deepseek', system: 's', messages: [{ role: 'user', content: 'ping' }] }, viewer);
  ok(denied.status === 403 && denied.body.code === 'ai_role_denied', 'a viewer cannot chat: 403 ai_role_denied, not counted');
  const chat = await call('POST', '/api/ai/chat', { id: 'deepseek', system: 's', messages: [{ role: 'user', content: 'ping' }] }, owner);
  ok(chat.status === 200 && JSON.stringify(chat.body).includes('pong'), 'an owner chats; the reply comes back from the provider');
  ok(calls.some(c => /api\.deepseek\.com/.test(c.url) && String(c.auth).includes(KEY)), 'the server calls the provider with the stored key');
  ok((await call('POST', '/api/ai/chat', { id: 'deepseek', messages: [] }, owner)).status === 200, 'a second call inside the limit works');
  const over = await call('POST', '/api/ai/chat', { id: 'deepseek', messages: [] }, owner);
  ok(over.status === 429 && /AI limit reached, resets at \d\d:\d\d UTC/.test(over.body.error) && over.body.resetsAt === u0.resetsAt, 'over the limit the call is refused with the reset time');
  ok((await call('GET', '/api/ai/usage', null, owner)).body.used === 2, 'usage counts the calls made');

  console.log('no secret');
  const bareDb = await openTestDb();
  await bareDb.run("INSERT INTO accounts (id, name, created_at) VALUES (1, 'Bare', '2026-01-01T00:00:00.000Z')");
  const bare = createAi({ db: bareDb, secret: '', fetchImpl: fakeFetch });
  let status = 0; try { await bare.save(1, { provider: { id: 'deepseek', apiKey: KEY } }); } catch (e) { status = e.status; }
  const plainSaved = await bare.save(1, { on: true });
  const plainRead = await bare.setup(1);
  await bareDb.close();
  ok(status === 503, 'without SCHEDMATE_AI_SECRET the server refuses to store a key');
  ok(plainSaved.on === true && plainRead.on === true, 'without SCHEDMATE_AI_SECRET non-secret AI setup persists cleanly');

  console.log('replacing a key: keepOld (chat shell key sheet, CHS-061)');
  const BAD = 'sk-bad-0000-FAKE-zzzz';
  const keyFetch = async (url, init) => {
    const auth = String((init && init.headers && (init.headers.authorization || init.headers.Authorization)) || '');
    if (auth.includes(BAD)) return new Response('{"error":"invalid key"}', { status: 401 });
    return fakeFetch(url, init);
  };
  const kai = createAi({ db, secret: 'test-secret', fetchImpl: keyFetch, lookup: async () => [{ address: '93.184.216.34' }] });
  ok((await kai.test(org.id, 'deepseek', { apiKey: KEY })).ok, 'a good first key passes and is stored');
  const failed = await kai.test(org.id, 'deepseek', { apiKey: BAD }, { keepOld: true });
  const after = await kai.byok(org.id);
  ok(!failed.ok && after.hint && after.hint.endsWith(KEY.slice(-4)), 'with keepOld a failing replacement key leaves the old key stored');
  ok((await kai.setup(org.id)).providers.deepseek.connected === true, 'with keepOld the old key stays connected');
  await kai.test(org.id, 'deepseek', { apiKey: BAD });
  ok((await kai.setup(org.id)).providers.deepseek.connected === false, 'without keepOld a failed test still stores the tried key (Models tab Save & test, unchanged)');
} finally {
  await new Promise(r => srv.close(r));
  await db.close();
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
