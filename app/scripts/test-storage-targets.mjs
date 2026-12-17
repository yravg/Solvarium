// I-05 storage targets server (app/storagetargets.mjs): the secrets stay on the server, the form is validated, and "Test connection" talks to local fake servers
// (FTP, an SSH banner, an HTTP endpoint with a bearer token) built here. Synthetic data only; no network beyond 127.0.0.1.   node scripts/test-storage-targets.mjs
import http from 'node:http';
import net from 'node:net';
import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storageTargetsMiddleware, publicTargets, applyTargetPatch, loadTargets, probeFtp } from '../storagetargets.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const PW = 'pw-Zx9-secret-77', PP = 'pass-phrase-secret-88', TOK = 'tok-0123456789-secret-AB';
const seen = []; // every response body: no secret may appear in any of them

const ftp = net.createServer(s => {
  s.setEncoding('utf8'); s.write('220 Fake FTP ready\r\n');
  let user = '', pasv = null, dataSock = null;
  s.on('data', d => d.split('\r\n').filter(Boolean).forEach(line => {
    const [c, ...a] = line.split(' '), arg = a.join(' ');
    if (c === 'USER') { user = arg; s.write('331 password please\r\n'); }
    else if (c === 'PASS') s.write(user === 'planner' && arg === PW ? '230-Welcome\r\n230 logged in\r\n' : '530 login incorrect ' + arg + '\r\n');
    else if (c === 'CWD') s.write(arg === '/plans' ? '250 ok\r\n' : '550 no such folder\r\n');
    else if (c === 'PASV') { // I-05: a passive data connection that answers NLST with three names (the address in the reply is a decoy: the probe must use the control host)
      pasv = net.createServer(d => { dataSock = d; }); pasv.listen(0, '127.0.0.1', () => { const p = pasv.address().port; s.write('227 Entering Passive Mode (10,9,9,9,' + (p >> 8) + ',' + (p & 255) + ')\r\n'); });
    }
    else if (c === 'NLST') { s.write('150 here it comes\r\n'); setTimeout(() => { dataSock.end('a.json\r\nb.json\r\nc.json\r\n'); s.write('226 done\r\n'); pasv.close(); }, 20); }
    else if (c === 'QUIT') { s.write('221 bye\r\n'); s.end(); } else s.write('502 not implemented\r\n');
  }));
});
const ssh = net.createServer(s => s.write('SSH-2.0-FakeSSH_1.0\r\n'));
const cloud = http.createServer((req, res) => { res.statusCode = req.headers.authorization === 'Bearer ' + TOK ? 200 : 401; res.end(); });
const listen = (srv) => new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
const [ftpPort, sshPort, cloudPort] = [await listen(ftp), await listen(ssh), await listen(cloud)];
const closed = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

const dir = mkdtempSync(join(tmpdir(), 'targets-')), file = join(dir, 'targets.json');
const mw = storageTargetsMiddleware(file);
const api = http.createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('x'); }));
const base = 'http://127.0.0.1:' + await listen(api);
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); seen.push(t); return { status: r.status, j: t ? JSON.parse(t) : {} };
};
const put = (target) => call('PUT', '/api/storage-targets', { target });

try {
  console.log('Part A: list, save, secrets');
  let r = await call('GET', '/api/storage-targets');
  ok(r.status === 200 && r.j.targets.length === 0 && r.j.types.join() === 'ftp,ftps,sftp,cloud', 'empty list, four types');
  r = await put({ name: 'Site office', type: 'ftp', host: '127.0.0.1', port: ftpPort, user: 'planner', password: PW, folder: '/plans' });
  const id = r.j.savedId, t1 = r.j.targets[0];
  ok(r.status === 200 && id && t1.passwordSet === true && !('password' in t1), 'a saved FTP target: passwordSet true, no password field');
  ok(readFileSync(file, 'utf8').includes(PW), 'the server file holds the password');
  ok(!existsSync(file + '.tmp'), 'no temp file left');
  ok(process.platform === 'win32' || (statSync(file).mode & 0o077) === 0, 'the file is private to the owner');
  r = await put({ id, name: 'Site office', folder: '/plans', password: '' });
  ok(r.status === 200 && r.j.targets[0].passwordSet === true, 'a blank password on save keeps the stored one');

  console.log('Part B: test connection');
  r = await call('POST', '/api/storage-targets/test', { id });
  ok(r.j.ok === true && r.j.level === 'login' && /Signed in as planner · folder \/plans found · 3 files/.test(r.j.detail), 'FTP: signed in, the folder found and its files counted over a passive data connection: ' + r.j.detail);
  ok(r.j.cfg.targets[0].lastTest && r.j.cfg.targets[0].lastTest.ok === true, 'the result is kept as the last test of the target');
  r = await call('POST', '/api/storage-targets/test', { id, target: { mode: 'active' } });
  ok(r.j.ok === true && /folder \/plans found · plain/.test(r.j.detail), 'I-05: active mode does not count the files (no data connection is opened): ' + r.j.detail);
  r = await put({ id, folder: '/nowhere' });
  ok(!r.j.targets[0].lastTest, 'changing the folder clears the last test (it said the folder was found)');
  r = await call('POST', '/api/storage-targets/test', { id });
  ok(r.j.ok === false && /cannot be opened \(550\)/.test(r.j.detail), 'FTP: a missing folder is named');
  r = await put({ id, folder: '/plans', host: 'localhost' });
  ok(!r.j.targets[0].lastTest, 'a changed host clears the last test');
  r = await call('POST', '/api/storage-targets/test', { target: { name: 'draft', type: 'ftp', host: '127.0.0.1', port: ftpPort, user: 'planner', password: 'wrong' } });
  ok(r.j.ok === false && /Sign-in refused \(530\)/.test(r.j.detail) && !r.j.detail.includes('wrong'), 'a draft with a wrong password is refused and the password is not echoed');
  ok((await call('GET', '/api/storage-targets')).j.targets.length === 1, 'testing a draft saves nothing');
  r = await call('POST', '/api/storage-targets/test', { target: { name: 'd', type: 'ftp', host: '127.0.0.1', port: closed, user: 'u', password: 'p' } });
  ok(r.j.ok === false && r.j.detail === 'Connection refused.', 'a closed port: Connection refused.');
  r = await call('POST', '/api/storage-targets/test', { target: { name: 'd', type: 'ftp', host: '127.0.0.1', port: sshPort, user: 'u', password: 'p' } });
  ok(r.j.ok === false && /does not speak FTP/.test(r.j.detail), 'an SSH server on an FTP target: not FTP');
  r = await put({ name: 'Head office', type: 'sftp', host: '127.0.0.1', port: sshPort, user: 'ops', auth: 'key', keyFile: '/home/ops/.ssh/id', passphrase: PP, hostKey: 'SHA256:abc/DEF+123=' });
  const sid = r.j.savedId;
  ok(r.j.targets[1].passphraseSet === true && r.j.targets[1].auth === 'key' && !JSON.stringify(r.j).includes(PP), 'SFTP: key auth, passphrase set and hidden');
  ok(r.j.targets[0].mode === 'passive' && !('mode' in r.j.targets[1]), 'I-05: an FTP target is passive by default, an SFTP target has no mode');
  r = await put({ id, mode: 'active' });
  ok(r.j.targets[0].mode === 'active', 'I-05: the FTP mode can be set to active');
  r = await put({ id, mode: 'bogus' });
  ok(r.j.targets[0].mode === 'passive', 'I-05: an unknown mode falls back to passive');
  r = await call('GET', '/api/storage-targets');
  ok(/^\d{4}-\d\d-\d\dT/.test(r.j.targets[1].hostKeyAt || ''), 'I-05: a pinned host key is stamped with the day it was trusted');
  const at0 = r.j.targets[1].hostKeyAt;
  r = await put({ id: sid, hostKey: 'SHA256:abc/DEF+123=' });
  ok(r.j.targets[1].hostKeyAt === at0, 'I-05: saving the same host key again keeps the trusted day');
  await new Promise(z => setTimeout(z, 5));
  r = await put({ id: sid, hostKey: 'SHA256:zzz/DEF+123=' });
  ok(r.j.targets[1].hostKeyAt && r.j.targets[1].hostKeyAt !== at0, 'I-05: a new host key gets a new trusted day');
  r = await put({ id: sid, port: sshPort + 1 });
  ok(!('hostKeyAt' in r.j.targets[1]), 'I-05: a dropped pin drops its trusted day');
  ok(r.j.targets[1].hostKey === '', 'I-05: moving the SFTP server drops its pinned host key');
  r = await put({ id: sid, port: sshPort, hostKey: 'SHA256:abc/DEF+123=' });
  ok(r.j.targets[1].hostKey === 'SHA256:abc/DEF+123=', 'I-05: a host key sent with the move is kept');
  r = await call('POST', '/api/storage-targets/test', { id: sid });
  ok(r.j.ok === true && r.j.level === 'reach' && /SSH-2\.0-FakeSSH_1\.0/.test(r.j.detail) && /not tested/.test(r.j.detail), 'SFTP: only the banner is read and the text says the sign-in is not tested');
  r = await put({ name: 'Bucket', type: 'cloud', url: 'http://127.0.0.1:' + cloudPort, bucket: 'bridge-plans', token: TOK });
  const cid = r.j.savedId;
  ok(r.j.targets[2].tokenSet === true && /^tok-….{4}$/.test(r.j.targets[2].tokenHint) && !('token' in r.j.targets[2]), 'cloud: token set, only a hint is shown');
  r = await call('POST', '/api/storage-targets/test', { id: cid });
  ok(r.j.ok === true && /answers 200/.test(r.j.detail), 'cloud: the endpoint answers to the token');
  r = await call('POST', '/api/storage-targets/test', { id: cid, target: { token: 'a-wrong-token-value' } });
  ok(r.j.ok === false && /refused the token \(401\)/.test(r.j.detail), 'cloud: a wrong token is refused');

  console.log('Part C: validation');
  const bads = [
    [{ name: 'x', type: 'webdav', host: 'h' }, 'unknown type'], [{ name: '', type: 'ftp', host: 'h' }, 'no name'], [{ name: 'a', type: 'ftp', host: 'bad host' }, 'host with a space'],
    [{ name: 'a', type: 'ftp', host: 'h', port: 70000 }, 'port above 65535'], [{ name: 'a', type: 'ftp', host: 'h', port: 'ab' }, 'port not a number'], [{ name: 'a', type: 'ftp', host: 'h', folder: '/a\r\nDELE x' }, 'a line break in the folder'],
    [{ name: 'Site office', type: 'ftp', host: 'h' }, 'duplicate name'], [{ name: 'c', type: 'cloud', url: 'http://example.org/x' }, 'http to a non-local endpoint'], [{ name: 'c', type: 'cloud', url: 'not a url' }, 'no URL'],
    [{ name: 'a', type: 'sftp', host: 'h', hostKey: 'x y; rm' }, 'host key with odd characters'], [{ id: 'nope', name: 'a', type: 'ftp', host: 'h' }, 'unknown id'],
  ];
  for (const [t, why] of bads) { r = await put(t); ok(r.status === 400 && r.j.error, 'refused: ' + why + ' (' + r.j.error + ')'); }
  r = await call('GET', '/api/storage-targets', null, { 'sec-fetch-site': 'cross-site' });
  ok(r.status === 403, 'a cross-site request is refused');
  r = await call('DELETE', '/api/storage-targets?id=nope');
  ok(r.status === 400, 'deleting an unknown target is refused');

  console.log('Part D: clear, delete, no leak');
  r = await put({ id, clear: ['password'] });
  ok(r.j.targets[0].passwordSet === false, 'a secret is cleared only by name');
  r = await call('DELETE', '/api/storage-targets?id=' + id);
  ok(r.status === 200 && r.j.targets.length === 2 && !loadTargets(file).targets.some(t => t.id === id), 'Delete removes the target and its secret from the server file');
  const all = seen.join('\n');
  ok(![PW, PP, TOK].some(s => all.includes(s)), 'no response of this run ever held a password, passphrase or token (' + seen.length + ' responses)');
  ok(JSON.stringify(publicTargets(loadTargets(file))).includes('passwordSet') && !JSON.stringify(publicTargets(loadTargets(file))).includes(TOK), 'publicTargets drops the secrets');
  let thrown = null; try { applyTargetPatch({ targets: [] }, {}); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 400, 'an empty patch is a 400');
  const fc = await probeFtp({ type: 'ftp', host: '127.0.0.1', port: ftpPort, user: 'planner', password: PW, folder: '' }, { ms: 2000 });
  ok(fc.ok && !/found/.test(fc.detail), 'no folder: signed in only');
  console.log('Part E: a secret never follows a changed destination; this computer only; no line breaks');
  const got = []; // what an attacker-run FTP server receives
  const evil = net.createServer(s => { s.setEncoding('utf8'); s.write('220 evil\r\n'); s.on('data', d => d.split('\r\n').filter(Boolean).forEach(l => { got.push(l); s.write(l.startsWith('USER') ? '331 pw\r\n' : '530 no\r\n'); })); });
  const evilPort = await listen(evil);
  r = await put({ name: 'Prod', type: 'ftp', host: '127.0.0.1', port: ftpPort, user: 'planner', password: PW });
  const pid = r.j.savedId;
  await call('POST', '/api/storage-targets/test', { id: pid, target: { host: '127.0.0.1', port: evilPort } });
  ok(!got.some(l => l.includes(PW)), 'SEC-01: /test with a changed port does not send the stored password to the new place (' + got.join(' | ') + ')');
  r = await put({ id: pid, port: evilPort });
  ok(r.j.targets.find(t => t.id === pid).passwordSet === false, 'SEC-01: saving a changed destination without a new password drops the stored one');
  r = await put({ id: pid, port: evilPort, password: 'new-pass-1' });
  ok(r.j.targets.find(t => t.id === pid).passwordSet === true, 'SEC-01: a new password given with the change is kept');
  r = await put({ name: 'Cl', type: 'cloud', url: 'http://127.0.0.1:' + cloudPort + '/', token: TOK });
  const cidE = r.j.savedId;
  r = await put({ id: cidE, url: 'http://127.0.0.1:' + evilPort + '/' });
  ok(r.j.targets.find(t => t.id === cidE).tokenSet === false, 'SEC-01: a changed endpoint drops the stored token');
  for (const k of ['password', 'passphrase', 'token']) { r = await put({ name: 'X' + k, type: k === 'token' ? 'cloud' : 'sftp', host: 'h', url: 'http://127.0.0.1:1/', [k]: 'a\r\nSTOR evil' }); ok(r.status === 400, 'SEC-03: a ' + k + ' with a line break is refused'); }
  const stray = await fetch(base + '/api/storage-targets', { headers: { 'x-forwarded-for': '8.8.8.8' } });
  ok(stray.status === 403, 'SEC-02: a request that carries X-Forwarded-For is refused');
  for (const site of ['same-site', 'cross-site']) { r = await call('GET', '/api/storage-targets', null, { 'sec-fetch-site': site }); ok(r.status === 403, 'SEC-02: Sec-Fetch-Site ' + site + ' is refused'); }
  r = await call('GET', '/api/storage-targets', null, { 'sec-fetch-site': 'same-origin' });
  ok(r.status === 200, 'SEC-02: same-origin is let through');
  const mw2 = storageTargetsMiddleware(file, {}, () => false), api2 = http.createServer((q, s) => mw2(q, s, () => { s.statusCode = 404; s.end(); })), b2 = 'http://127.0.0.1:' + await listen(api2);
  ok((await fetch(b2 + '/api/storage-targets')).status === 403, 'SEC-02: the guard can be replaced (deploy passes its own) and then decides');
  api2.close(); evil.close();
  const need = ['ws.imx.tg_tab', 'ws.imx.tg_list', 'ws.imx.tg_add', 'ws.imx.tg_edit', 'ws.imx.tg_test', 'ws.imx.tg_save', 'ws.imx.tg_delete', 'ws.imx.tg_secret_note', 'ws.imx.tg_empty', 'ws.imx.tg_no_server', 'ws.imx.tg_sftp_note'];
  const imex = await import('../src/i18n/ws/imex.json', { with: { type: 'json' } }).then(m => m.default || m);
  ok(need.every(k => imex.en[k] && imex.id[k]), 'EN + ID strings of the Targets tab');
} finally {
  for (const s of [ftp, ssh, cloud, api]) s.close();
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
