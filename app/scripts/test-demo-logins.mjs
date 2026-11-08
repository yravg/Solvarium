// Demo accounts: boots the real server on a temporary SQLite file. Seeds twice, signs in as both users, proves every production gate refuses.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { openDb } from '../../server/db/index.mjs';
import { seedDemoUsers } from '../../server/demoUsers.mjs';
import { demoLogin, demoCredentials } from './lib/demo-login.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const dir = mkdtempSync(join(tmpdir(), 'demo-logins-'));
const script = fileURLToPath(new URL('../../server/index.mjs', import.meta.url));
const freePort = () => new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

async function boot(file, extra) {
  const port = await freePort();
  const { DATABASE_URL, APP_URL, NODE_ENV, ...env } = process.env;
  const child = spawn(process.execPath, ['--no-warnings', script, join(dir, file)], { env: { ...env, PORT: String(port), ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100 && !/ on :\d+/.test(log); i++) await new Promise(r => setTimeout(r, 100));
  return { base, log: () => log, stop: () => new Promise(r => { child.once('exit', r); child.kill(); }) };
}
const refusedLogin = (base) => demoLogin(base).then(() => false, e => /demo login 401/.test(e.message));

try {
  console.log('flag on, SQLite');
  for (const round of ['first', 'second']) {
    const s = await boot('on.db', { SOLV_DEMO_USERS: '1' });
    const [a, b] = [await demoLogin(s.base, 0), await demoLogin(s.base, 1)];
    ok(a.me.user.email === 'demo1@solvarium.test' && !!a.session, `${round} boot: demo1 gets 200 and a session`);
    ok(b.me.user.email === 'demo2@solvarium.test' && !!b.session, `${round} boot: demo2 gets 200 and a session`);
    const me = await fetch(s.base + '/api/auth/me', { headers: { authorization: 'Bearer ' + a.session } });
    ok(me.status === 200, `${round} boot: the session opens /api/auth/me`);
    ok(a.me.orgs.length === 1 && a.me.orgs[0].role === 'owner' && a.me.orgs[0].id !== b.me.orgs[0].id, `${round} boot: one owned organisation each, not shared`);
    await s.stop();
  }
  const db = await openDb(join(dir, 'on.db'));
  ok((await db.get("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'demo%'")).n === 2 && (await db.get('SELECT COUNT(*) AS n FROM accounts')).n === 2, 'seeding twice leaves 2 users and 2 organisations');
  await db.close();

  console.log('named accounts');
  {
    const list = join(dir, 'a.json'), one = { email: 'named@solvarium.test', password: 'First-password1', orgName: 'Named' };
    const tool = fileURLToPath(new URL('../../server/createAccounts.mjs', import.meta.url)), file = join(dir, 'named.db');
    const run = (password) => { writeFileSync(list, JSON.stringify([{ ...one, password }])); return spawnSync(process.execPath, ['--no-warnings', tool, list, file], { encoding: 'utf8' }).stdout; };
    const loginAt = (base, password) => fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: one.email, password }) });
    ok(/created/.test(run('First-password1')), 'the tool creates the account');
    const before = await boot('named.db', {});
    const old = /sm_session=([^;]+)/.exec((await loginAt(before.base, 'First-password1')).headers.get('set-cookie'))[1];
    await before.stop();
    ok(/password set/.test(run('Second-password2')), 'a second run sets the password');
    const s = await boot('named.db', { SCHEDMATE_SIGNUP: 'invite' });
    ok((await fetch(s.base + '/api/auth/me', { headers: { authorization: 'Bearer ' + old } })).status === 401, 'setting a password ends the old sessions');
    const login = (password) => loginAt(s.base, password).then(r => r.status);
    ok(await login('Second-password2') === 200 && await login('First-password1') === 401, 'the new password works on an invite-only server, the old one stops');
    await s.stop();
  }

  console.log('invite-only server');
  { const s = await boot('invite.db', { SOLV_DEMO_USERS: '1', SCHEDMATE_SIGNUP: 'invite' }); ok(!!(await demoLogin(s.base)).session, 'the seed works with SCHEDMATE_SIGNUP=invite'); await s.stop(); }

  console.log('refusals');
  for (const [file, env, why] of [
    ['noflag.db', {}, 'no flag'],
    ['prod.db', { SOLV_DEMO_USERS: '1', NODE_ENV: 'production' }, 'NODE_ENV=production'],
    ['vps.db', { SOLV_DEMO_USERS: '1', APP_URL: 'https://solvarium.yraveragehub.io' }, 'public APP_URL on SQLite'],
  ]) {
    const s = await boot(file, env);
    ok(await refusedLogin(s.base), `${why}: no account, login 401`);
    if (env.SOLV_DEMO_USERS) ok(/demo users refused/.test(s.log()), `${why}: the server log says refused`);
    await s.stop();
  }
  const mem = await openDb(':memory:');
  ok((await seedDemoUsers(mem, { SOLV_DEMO_USERS: '1', DATABASE_URL: 'postgres://x/y' })).refused === 'database is not SQLite', 'a postgres DATABASE_URL refuses');
  ok((await seedDemoUsers({ dialect: 'postgres' }, { SOLV_DEMO_USERS: '1' })).refused === 'database is not SQLite', 'a postgres database refuses');
  await mem.close();
  ok(demoCredentials(1).email === 'demo2@solvarium.test', 'helper returns the credentials');
} finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
