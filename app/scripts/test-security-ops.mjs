// Track 5 security hardening, repo side (SEC-001, SEC-006, SEC-007, ENG-004, HCK-007): rate limits, headers, posture report, encrypted backups and the PITR
// status, the sandbox container kit (seccomp profile, compose, no-network), trigger events, report share. Over real HTTP on a throwaway in-memory database.
// Nothing here proves a certification or a live host: the kernel-level egress check (deploy/sandbox/verify.mjs) needs Docker and says SKIP without it.
// Usage: node --no-warnings scripts/test-security-ops.mjs
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { openTestDb, openDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createLimiter, ruleFor, securityHeaders, posture, clientKey } from '../../server/hardening.mjs';
import { encryptFile, decryptFile } from '../../server/backupCrypt.mjs';
import { backup, restoreTest, listBackups, pitrStatus } from '../../server/backup.mjs';
import { profile, ALLOW } from '../../deploy/sandbox/make-seccomp.mjs';
import { ROUTES, shapeOf } from '../src/workspace/logic/hostedApi.js';

let fails = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && extra ? ' ' + extra : '')); if (!c) fails++; };
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'schedmate-sec-'));

try {
  console.log('rate limits');
  let t = 0; const lim = createLimiter({ now: () => t });
  const rule = ruleFor('POST', '/api/auth/login');
  ok(rule && rule[0] === 'auth' && rule[3] === 10, 'sign-in is the strictest rule (10 a minute)');
  const res = Array.from({ length: 12 }, () => lim.check('1.2.3.4', rule));
  ok(res.slice(0, 10).every(r => r.ok) && !res[10].ok && !res[11].ok && res[10].retryAfter >= 1, 'the 11th sign-in attempt in a minute is refused with a retry time');
  ok(lim.check('5.6.7.8', rule).ok, 'another address is counted on its own');
  t += 61000; ok(lim.check('1.2.3.4', rule).ok, 'the window passes and the address may try again');
  ok(ruleFor('GET', '/health') === null && ruleFor('GET', '/api/orgs/1/records/project')[0] === 'write', 'health is never limited; every other API route has the generous ceiling');
  ok(clientKey({ headers: { 'x-forwarded-for': '9.9.9.9, 1.1.1.1' }, socket: { remoteAddress: '10.0.0.1' } }) === '10.0.0.1' && clientKey({ headers: { 'x-forwarded-for': '9.9.9.9, 1.1.1.1' }, socket: {} }, true) === '1.1.1.1', 'X-Forwarded-For counts only when the operator says a proxy is in front, and then its right-most entry, the one the proxy saw (cannot be spoofed to dodge the limit)');

  console.log('security headers and posture');
  ok(!('strict-transport-security' in securityHeaders({})) && /max-age=31536000/.test(securityHeaders({ NODE_ENV: 'production' })['strict-transport-security']), 'HSTS is sent in production only');
  const p0 = posture({}, null), by = (id, p = p0) => p.find(x => x.id === id);
  ok(['tls-1.3-only', 'disk-encrypted', 'pitr-archiving', 'sandbox-kernel-egress-block'].every(id => by(id).kind === 'attested' && by(id).ok === false), 'what only the host can show is "attested" and false until an operator says so');
  const p1 = posture({ SCHEDMATE_DISK_ENCRYPTED: 'yes', SCHEDMATE_AI_SECRET: 'x', NODE_ENV: 'production' }, { headers: { 'x-forwarded-proto': 'https' }, socket: {} });
  ok(by('disk-encrypted', p1).ok && by('ai-keys-sealed', p1).ok && by('request-over-tls', p1).kind === 'verified' && by('request-over-tls', p1).ok, 'attested and configured lines follow the environment; TLS of the request is read from the proxy header');

  console.log('over HTTP: limits, headers, operator page, triggers, share');
  const mailer = memoryMailer(), db = await openTestDb();
  const app = createApp({ db, mailer, operators: ['ana@example.com'], limiter: createLimiter(), triggerSecret: 'trig-secret-1', env: { SCHEDMATE_DISK_ENCRYPTED: 'yes' }, inbound: { secret: 'in-secret', domain: 'mail.example.com' } });
  const srv = createServer(app); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, session, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
  };
  const signIn = async (email) => {
    await call('POST', '/api/auth/link', { email });
    const m = [...mailer.outbox].reverse().find(x => x.to === email);
    const r = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] }) });
    return (/sm_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1];
  };
  try {
    const h = await call('GET', '/health');
    ok(h.headers.get('x-content-type-options') === 'nosniff' && h.headers.get('x-frame-options') === 'DENY' && h.headers.get('referrer-policy') === 'no-referrer', 'API answers carry the security headers');
    const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), ed = await signIn('ed@example.com');
    const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
    await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
    await call('POST', `/api/orgs/${A}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
    for (const [who, s] of [['vi@example.com', vi], ['ed@example.com', ed]]) {
      const inv = [...mailer.outbox].reverse().find(x => x.to === who && /invite=/.test(x.text));
      await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, s);
    }
    // operator security page
    const sec = await call('GET', '/api/ops/security', null, ana);
    ok(sec.status === 200 && sec.body.posture.find(x => x.id === 'disk-encrypted').ok === true, 'an operator reads the posture page (GET /api/ops/security)');
    ok((await call('GET', '/api/ops/security', null, vi)).status === 404, 'anyone else gets 404');

    // ENG-004 triggers
    ok((await call('POST', '/api/triggers/cadence', {})).status === 401, 'a trigger without the secret is refused (401)');
    ok((await call('POST', '/api/triggers/cadence', {}, null, { 'x-trigger-secret': 'wrong' })).status === 401, 'a wrong secret is refused');
    const hdr = { 'x-trigger-secret': 'trig-secret-1' };
    const c1 = await call('POST', '/api/triggers/cadence', {}, null, hdr), c2 = await call('POST', '/api/triggers/cadence', {}, null, hdr);
    ok(c1.status === 200 && c1.body.added >= 1 && c2.body.added === 0, 'cron fires one cadence event per organisation per hour (a second call in the hour adds none)');
    const w = await call('GET', `/api/orgs/${A}/triggers`, null, vi);
    ok(w.status === 200 && w.body.events.some(e => e.kind === 'cadence'), 'a member sees the waiting events');
    ok((await call('GET', `/api/orgs/${A}/triggers`, null, await signIn('out@example.com'))).status === 404, 'a stranger gets 404');
    ok((await call('POST', `/api/orgs/${A}/triggers/take`, { ids: w.body.events.map(e => e.id) }, vi)).status === 403, 'a viewer cannot take events');
    const taken = await call('POST', `/api/orgs/${A}/triggers/take`, { ids: w.body.events.map(e => e.id) }, ed);
    ok(taken.body.taken === w.body.events.length && (await call('GET', `/api/orgs/${A}/triggers`, null, ed)).body.events.length === 0, 'an editor takes them; none are left waiting');
    // schedule-update from a saved version, email from the inbound webhook
    const put = await call('PUT', `/api/orgs/${A}/records/version/v1`, { project: 'p1', data: { activities: [] } }, ed);
    const after = (await call('GET', `/api/orgs/${A}/triggers`, null, ed)).body.events;
    ok(put.status === 200 && after.some(e => e.kind === 'schedule-update' && e.ref.startsWith('v1@')), 'saving a schedule version fires a schedule-update event by itself');
    const mail = await call('POST', '/api/alerts/inbound', { from: 'x@y.com', to: `alert+${A}@mail.example.com`, subject: 'Crane down', text: 'The crane is out for 3 days.' }, null, { 'x-inbound-secret': 'in-secret' });
    const after2 = (await call('GET', `/api/orgs/${A}/triggers`, null, ed)).body.events;
    ok(mail.status === 200 && after2.some(e => e.kind === 'email'), 'an inbound alert mail fires an email event by itself');
    const ext = await call('POST', '/api/triggers/email', { org: A, ref: 'm9' }, null, hdr), dup = await call('POST', '/api/triggers/email', { org: A, ref: 'm9' }, null, hdr);
    ok(ext.status === 200 && !ext.body.duplicate && dup.body.duplicate, 'a host that fires the same event twice stores it once');
    ok((await call('POST', '/api/triggers/nonsense', {}, null, hdr)).status === 404 && (await call('POST', '/api/triggers/email', { org: 99999 }, null, hdr)).status === 404, 'an unknown kind or workspace is 404');

    // HCK-007 share
    const sh = (who, b) => call('POST', `/api/orgs/${A}/reports/share`, b, who);
    const before = mailer.outbox.length;
    const s1 = await sh(ed, { title: 'Assurance report · Demo', summary: '<b>3</b> findings', to: ['ana@example.com', 'vi@example.com'] });
    ok(s1.status === 200 && s1.body.sent === 2 && mailer.outbox.length === before + 2 && /Assurance report/.test(mailer.outbox.at(-1).subject) && !/<b>/.test(mailer.outbox.at(-1).text), 'a report is shared with members by mail; the summary is plain text');
    ok(s1.body.delivered === false, 'the answer says delivered:false while no real mail provider is configured (the memory mailer has no name)', JSON.stringify(s1.body));
    ok((await sh(ed, { title: 'x', to: ['nobody@elsewhere.com'] })).status === 400, 'a recipient outside the organisation is refused');
    ok((await sh(vi, { title: 'x', to: ['ana@example.com'] })).status === 403, 'a viewer cannot share');
    ok((await sh(ed, { title: '', to: ['ana@example.com'] })).status === 400 && (await sh(ed, { title: 'x', to: [] })).status === 400, 'a title and a recipient are required');
    const au = await call('GET', `/api/orgs/${A}/audit?action=export`, null, ana);
    ok(au.body && JSON.stringify(au.body).includes('shared with 2 member'), 'the share is in the audit trail (and so in the public API reports list)');

    // rate limit over HTTP
    const hot = createApp({ db, mailer, limiter: createLimiter() });
    const s2 = createServer(hot); await new Promise(r => s2.listen(0, '127.0.0.1', r));
    const b2 = `http://127.0.0.1:${s2.address().port}`;
    const codes = []; for (let i = 0; i < 12; i++) codes.push((await fetch(b2 + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'wrong-pass' }) })).status);
    const r429 = await fetch(b2 + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    ok(codes.slice(0, 10).every(c => c !== 429) && r429.status === 429 && Number(r429.headers.get('retry-after')) >= 1, 'over HTTP the 11th login try in a minute answers 429 with Retry-After', codes.join(','));
    s2.closeAllConnections(); s2.close();
    // route list
    const live = app.routes.map(([m, re]) => m + ' ' + shapeOf(re.source)).sort(), listed = ROUTES.map(r => r.method + ' ' + shapeOf(r.path)).sort();
    ok(['POST /api/triggers/:p', 'GET /api/orgs/:p/triggers', 'POST /api/orgs/:p/triggers/take', 'POST /api/orgs/:p/reports/share', 'GET /api/ops/security'].every(x => live.includes(x) && listed.includes(x)), 'the five new routes are registered and listed in ROUTES');
  } finally { srv.closeAllConnections(); srv.close(); await db.close(); }

  console.log('encrypted backups (SEC-001, SEC-006)');
  const src = join(tmp, 'plain.bin'), enc = join(tmp, 'plain.bin.enc'), dec = join(tmp, 'dec.bin');
  const big = Buffer.alloc((1 << 20) * 2 + 12345); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + 7) & 255;
  writeFileSync(src, big); encryptFile(src, enc, 'a long secret');
  const raw = readFileSync(enc);
  ok(raw.subarray(0, 4).toString() === 'SMB1' && raw.indexOf(big.subarray(1000, 1064)) === -1, 'the file is not readable (no plaintext run of the original in it)');
  decryptFile(enc, dec, 'a long secret'); ok(readFileSync(dec).equals(big), 'the right key restores 2 MiB + the tail byte for byte');
  const bad = (f, key = 'a long secret') => { try { decryptFile(f, dec, key); return null; } catch (e) { return e.message; } };
  ok(/wrong key/.test(bad(enc, 'another')), 'a wrong key is refused');
  const flip = Buffer.from(raw); flip[200] ^= 1; writeFileSync(join(tmp, 'flip.enc'), flip); ok(/changed/.test(bad(join(tmp, 'flip.enc'))), 'one flipped bit is detected');
  writeFileSync(join(tmp, 'cut.enc'), raw.subarray(0, raw.length - 40)); ok(bad(join(tmp, 'cut.enc')) !== null, 'a truncated file is refused');
  const f1 = 20 + 32 + (1 << 20); writeFileSync(join(tmp, 'drop.enc'), Buffer.concat([raw.subarray(0, 20), raw.subarray(f1)])); ok(bad(join(tmp, 'drop.enc')) !== null, 'a dropped frame is refused (frames are bound to their position)');
  const dir = join(tmp, 'bk'), dbFile = join(tmp, 'live.db'), live = await openDb(dbFile);
  await live.run("INSERT INTO accounts (name, created_at) VALUES ('Org A', '2026-09-01')");
  const T0 = Date.UTC(2026, 8, 1, 2, 0);
  const b = await backup(dbFile, dir, T0, { key: 'k1' });
  ok(b.encrypted && b.file.endsWith('.db.enc') && !existsSync(b.file.replace(/\.enc$/, '')) && listBackups(dir)[0].encrypted, 'a backup with a key is stored as .db.enc and the plain snapshot is removed');
  const rt = await restoreTest(dir, T0 + 3600e3, { key: 'k1' });
  ok(rt.pass && rt.encrypted && rt.checks.rows.accounts === 1, 'the restore test decrypts, restores and checks the newest encrypted backup');
  ok(readdirSync(tmpdir()).every(f => !f.startsWith('schedmate-decrypt-' + process.pid)), 'the decrypted scratch file is removed afterwards');
  const rtBad = await restoreTest(dir, T0 + 7200e3, { key: 'wrong' });
  ok(!rtBad.pass && /wrong key/.test(rtBad.error), 'with the wrong key the restore test fails and says why');
  await live.close();

  console.log('PITR status (SEC-006)');
  const arch = join(tmp, 'pitr'); mkdirSync(join(arch, 'wal'), { recursive: true }); mkdirSync(join(arch, 'base', '2026-10-05T00-00-00-000Z'), { recursive: true });
  ok(pitrStatus(join(tmp, 'none')).archiving === false && pitrStatus(join(tmp, 'none')).walSegments === 0, 'no archive: archiving is false');
  writeFileSync(join(arch, 'wal', '000000010000000000000001'), 'x'); writeFileSync(join(arch, 'wal', '000000010000000000000002.00000028.backup'), 'x');
  const ps = pitrStatus(arch);
  ok(ps.walSegments === 2 && ps.baseBackups === 1 && ps.archiving === true, 'segments and base backups are counted, a fresh segment means archiving');
  ok(pitrStatus(arch, Date.now() + 3 * 86400000).archiving === false, 'an archive that stopped three days ago is not archiving (the alert)');

  console.log('F85 share wiring (HCK-007) and the hosted client');
  const f85 = readFileSync(new URL('../src/workspace/windows/F85Window.jsx', import.meta.url), 'utf8');
  ok(f85.includes('client.shareReport(') && f85.includes('ws.pl2s.h_share_logged') && f85.includes('{client ? (') && f85.includes('.split(/[' + String.fromCharCode(92) + 's,;]+/)'), 'F85 offers Share with members only when an organisation server is there, and says when nothing was really sent');
  const { collabClient } = await import('../src/workspace/logic/collab.js'); const seen = [];
  const cc = collabClient(async (m, p, b) => { seen.push([m, p, b]); return { status: 200, body: { sent: 1, delivered: false } }; }, 7);
  const sr = await cc.shareReport('T', 'S', ['a@b.co']);
  ok(seen[0][0] === 'POST' && seen[0][1] === '/api/orgs/7/reports/share' && sr.ok && sr.delivered === false, 'collabClient.shareReport posts to the share route and passes delivered through');

  console.log('routines started by trigger events (ENG-004)');
  const RT = await import('../src/workspace/logic/routines.js');
  const mk = (id, trigger, extra = {}) => RT.makeRoutine({ id, name: id, trigger, cadence: trigger === 'cadence' ? 'weekly' : null, steps: [{ tool: 'health_check' }], ...extra });
  const rs = [mk('wk', 'cadence'), mk('upd', 'schedule-update'), mk('mail', 'email'), mk('off', 'email', { enabled: false })];
  const nowMs = Date.UTC(2026, 9, 5, 10);
  const ev = (kind, id) => ({ id, kind, ref: 'r' + id });
  let out = RT.routinesForEvents(rs, [ev('schedule-update', 1), ev('schedule-update', 2), ev('email', 3), ev('email', 4), ev('email', 5)], {}, nowMs);
  ok(out.run.map(r => r.id).join() === 'upd,mail' && out.ids.length === 5, 'three mails and two saves make one run each; a disabled routine never runs; every event is taken');
  out = RT.routinesForEvents(rs, [ev('cadence', 1)], { wk: nowMs - 3600e3 }, nowMs);
  ok(out.run.length === 0, 'an hourly cadence event does not start a weekly routine that ran an hour ago');
  out = RT.routinesForEvents(rs, [ev('cadence', 1)], { wk: nowMs - 8 * 86400e3 }, nowMs);
  ok(out.run.map(r => r.id).join() === 'wk', 'it starts it once the week has passed');
  const f86 = readFileSync(new URL('../src/workspace/windows/F86Window.jsx', import.meta.url), 'utf8');
  ok(f86.includes('client.triggers()') && f86.includes('R.routinesForEvents(') && f86.includes('await runRt(x)') && f86.includes('client.takeTriggers(ids)') && f86.includes('R.TRIGGERS.map'), 'F86 reads the waiting events, runs the matching routines through runRt (approval tiers still apply), takes the events, and can create schedule-update and email routines');

  console.log('sandbox container kit (SEC-007)');
  const sc = JSON.parse(read('deploy/sandbox/seccomp-sandbox.json')), pr = profile();
  ok(JSON.stringify(sc) === JSON.stringify(pr), 'seccomp-sandbox.json is exactly what make-seccomp.mjs generates');
  ok(sc.defaultAction === 'SCMP_ACT_ERRNO' && !ALLOW.includes('socket'), 'default deny, and socket is not in the plain allow list');
  const sock = sc.syscalls.find(s => s.names.length === 1 && s.names[0] === 'socket');
  ok(sock && sock.args.length === 1 && sock.args[0].index === 0 && sock.args[0].value === 1 && sock.args[0].op === 'SCMP_CMP_EQ', 'socket() is allowed only for domain 1 (AF_UNIX): AF_INET / AF_INET6 / netlink fail');
  ok(['ptrace', 'mount', 'bpf', 'keyctl', 'unshare', 'setns', 'reboot', 'init_module'].every(n => !ALLOW.includes(n)), 'ptrace, mount, bpf, keyctl, unshare, setns, reboot and module loading are denied');
  const comp = read('deploy/docker-compose.sandbox.yml');
  ok(/network_mode: none/.test(comp) && /read_only: true/.test(comp) && /cap_drop:\s*\n\s*- ALL/.test(comp) && /no-new-privileges/.test(comp) && /seccomp=\.\/sandbox\/seccomp-sandbox\.json/.test(comp) && /pids_limit/.test(comp) && /mem_limit/.test(comp), 'the compose service has no network, a read-only root, no capabilities, the seccomp profile and limits');
  ok(!/docker\.sock/.test(comp) && !/ports:/.test(comp), 'it mounts no docker socket and publishes no port');
  const df = read('deploy/sandbox/Dockerfile');
  ok(/USER node/.test(df) && /--permission/.test(df) && !/COPY\s+app\//.test(df), 'the image runs as node under --permission and holds none of the app');
  ok(/archive_mode=on/.test(read('deploy/docker-compose.pitr.yml')) && /test ! -f/.test(read('deploy/docker-compose.pitr.yml')) && /protocols tls1\.3/.test(read('deploy/caddy/Caddyfile.on.tls13')), 'the PITR and TLS 1.3 add-ons say what they claim');
  const users = readdirSync(new URL('../../server/', import.meta.url)).filter(f => f.endsWith('.mjs') && !/^(sandbox(Runner)?|connectors)\.mjs$/.test(f) && /runSandboxed|sandbox\.mjs/.test(read('server/' + f)));
  ok(!users.length, 'no server module runs agent code except PLG-063 connectors.mjs (owner-deployed T3 commands, the connector its only network)', users.join(','));
  const v = spawnSync(process.execPath, [new URL('../../deploy/sandbox/verify.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')], { encoding: 'utf8', timeout: 400000 });
  const vo = (v.stdout || '').trim().split('\n').pop();
  ok(v.status === 0 && /^(SKIP|PASS)/.test(vo), 'verify.mjs: ' + vo.slice(0, 120));
} finally { rmSync(tmp, { recursive: true, force: true }); }

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
