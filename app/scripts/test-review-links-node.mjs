import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { openDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { DEMO_EMAILS, seedDemoUsers } from '../../server/demoUsers.mjs';
import { demoLogin } from './lib/demo-login.mjs';

const serve = process.argv[2] === '--serve';
const db = await openDb(':memory:');
const mailer = memoryMailer();
const seed = await seedDemoUsers(db, { ...process.env, SOLV_DEMO_USERS: '1' });
assert.equal(seed.refused, undefined);
let time = Date.now();
const create = () => createServer(createApp({ db, mailer, now: serve ? Date.now : () => time, signup: 'open',
  appUrl: 'http://127.0.0.1:33033', googleClientId: '', googleClientSecret: '', env: {} }));
let server = create();
let base;
async function start(port) {
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
}
await start(serve ? Number(process.argv[3] || 33994) : 0);
let checks = 0;
async function http(method, path, cookie, body, expected = 200) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const data = await res.json();
  assert.equal(res.status, expected, `${method} ${path.split('/').slice(0, 3).join('/')} expected ${expected}, got ${res.status}`);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  checks++;
  return { data, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
async function verified(email, code = false) {
  await http('POST', '/api/auth/link', null, { email });
  const text = mailer.outbox.at(-1).text;
  const payload = code ? { email, code: /code: (\d+)/.exec(text)[1] } : { token: /signin=([\w-]+)/.exec(text)[1] };
  return (await http('POST', '/api/auth/' + (code ? 'code' : 'signin'), null, payload)).cookie;
}
async function test() {
  const { cookie: a, me } = await demoLogin(base);
  const { cookie: b, me: other } = await demoLogin(base, 1);
  const org = me.orgs[0].id;
  const links = `/api/orgs/${org}/review-links`;
  const published = id => `/api/review-links/${id}`;
  const payload = { title: 'Snapshot', pages: [{ html: '<script>throw 1</script>', notes: ['test'] }], domain: '' };
  const post = async (overrides, status = 200, cookie = a) => (await http('POST', links, cookie, { ...payload, ...overrides }, status)).data;
  const get = async (url, cookie, status) => (await http('GET', url, cookie, undefined, status)).data;
  await http('POST', links, null, payload, 401);
  await get(links, null, 401);
  await post({}, 404, b);
  await db.run('INSERT INTO members (account_id,user_id,role,created_at) VALUES (?,?,?,?)', org, other.user.id, 'viewer', new Date(time).toISOString());
  await post({}, 403, b);
  await db.run("UPDATE members SET role = 'editor' WHERE account_id = ? AND user_id = ?", org, other.user.id);
  await db.run('UPDATE members SET deactivated_at = ? WHERE account_id = ? AND user_id = ?', new Date(time).toISOString(), org, other.user.id);
  await post({}, 404, b);
  await db.run('UPDATE members SET deactivated_at = NULL WHERE account_id = ? AND user_id = ?', org, other.user.id);
  for (const domain of [null, undefined, ' ', 'foo', '.org', 'a..b', '-ab.org', 'ab-.org', '@ab.org', '*.org', 'a'.repeat(64)+'.org', 'ü.org', 'K.org']) await post({ domain }, 400);
  for (const pages of [[], {}, Array(101).fill({}), ['é'.repeat(1024 * 1024)]]) await post({ pages }, 400);
  for (const title of [null, ' ', 'a'.repeat(201)]) await post({ title }, 400);
  const pub = await post({ id: '0'.repeat(64), expires: '2100-01-01' }, 200, b);
  assert.match(pub.id, /^[a-f0-9]{64}$/);
  assert.notEqual(pub.id, '0'.repeat(64));
  assert.equal(pub.expires, new Date(time + 7 * 86400000).toISOString());
  assert.deepEqual(await get(published(pub.id)), { title: payload.title, pages: payload.pages });
  assert.deepEqual(await get(links, a), { links: [] });
  assert.deepEqual(await get(links, b), { links: [{ ...pub, title: payload.title, domain: '' }] });
  await http('DELETE', links + '/' + pub.id, a, undefined, 404);
  await http('DELETE', `/api/orgs/${other.orgs[0].id}/review-links/${pub.id}`, b, undefined, 404);
  assert.deepEqual((await http('DELETE', links + '/' + pub.id, b)).data, { ok: true });
  await get(published(pub.id), null, 404);
  const work = await post({ domain: ' Solvarium.TEST ' });
  const url = published(work.id);
  await get(url, null, 401);
  await get(url, a, 403);
  await get(url, await verified('wrong@sub.solvarium.test'), 403);
  await get(url, await verified('wrong@solvarium.test.invalid'), 403);
  const approved = await verified(DEMO_EMAILS[0]);
  const viaCode = await verified('reader@solvarium.test', true);
  await new Promise(resolve => server.close(resolve));
  server = create();
  await start(0);
  assert.deepEqual(await get(url, approved), { pages: payload.pages, title: payload.title });
  await get(url, viaCode);
  await get(url, a, 403);
  await http('POST', '/api/auth/signout', viaCode, {});
  await get(url, viaCode, 401);
  for (let i = 1; i < 50; i++) await post({});
  await post({}, 429);
  time += 7 * 86400000;
  await get(url, approved, 404);
  assert.deepEqual(await get(links, a), { links: [] });
  const newLink = await post({ domain: 'solvarium.test' });
  await get(published(newLink.id), approved, 403);
  console.log(`PASS: ${checks} HTTP checks, isolated SQLite, app restart, expiry and quota`);
}
if (serve) {
  console.log(`Disposable review fixture: ${base} (memory only, demo users and open signup)`);
} else {
  try { await test(); } finally { server.close(); await db.close(); }
}
