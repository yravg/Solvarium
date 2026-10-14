// I-05 / E-06 upload client (src/io/transportClient.js) against the server's file-transfer routes (server/transport.mjs), over real HTTP on a throwaway
// database, with fake FTP servers written here (passive and active), a fake ssh2 for the SFTP logic (the package is optional and not installed here),
// and no real server anywhere: 127.0.0.1 only. Covers: status states, FTP upload passive / active, test-only sign-in, SFTP host key probe / pin / change,
// error mapping, and that a password or key never appears in an error, a reply or a log line.   Usage: node --no-warnings scripts/test-transport-client.mjs
import { createServer } from 'node:http';
import { createServer as tcpServer, connect } from 'node:net';
import { EventEmitter } from 'node:events';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { ftpUpload, sftpUpload } from '../../server/transport.mjs';
import * as X from '../src/io/transportClient.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const PW = 'S3cret-Pw-77', KEY = '-----BEGIN KEY-----\nAAAA-private-material\n-----END KEY-----';
const logs = [];
// the server and the client write warnings and errors to stderr, never a secret: capture them
for (const k of ['warn', 'error']) { const o = console[k]; console[k] = (...a) => { logs.push(a.join(' ')); o(...a); }; }

// ---- a fake FTP server: records commands and data; passive (PASV) and active (PORT, the server connects back to us)
const fakeFtp = async ({ pass = PW, folders = ['/in', '/'] } = {}) => {
  const got = { cmds: [], data: Buffer.alloc(0), done: () => {}, stor: 0 };
  const dataSrv = tcpServer((s) => { const parts = []; s.on('data', d => parts.push(d)); s.on('end', () => { got.data = Buffer.concat(parts); got.done(); }); });
  await new Promise(r => dataSrv.listen(0, '127.0.0.1', r));
  const dport = dataSrv.address().port;
  const ctl = tcpServer((s) => {
    s.write('220 hi\r\n');
    let buf = '', active = null;
    s.on('data', (c) => {
      buf += c; const lines = buf.split('\r\n'); buf = lines.pop();
      for (const l of lines) {
        got.cmds.push(l.startsWith('PASS') ? 'PASS ***' : l);
        const v = l.split(' ')[0], arg = l.slice(v.length + 1);
        if (v === 'USER') s.write('331 pass\r\n');
        else if (v === 'PASS') s.write(arg === pass ? '230 in\r\n' : '530 login incorrect\r\n');
        else if (v === 'TYPE') s.write('200 ok\r\n');
        else if (v === 'CWD') s.write(folders.includes(arg) ? '250 ok\r\n' : '550 no such folder\r\n');
        else if (v === 'PASV') s.write(`227 Entering Passive Mode (127,0,0,1,${dport >> 8},${dport & 255})\r\n`);
        else if (v === 'PORT') { const n = arg.split(',').map(Number); active = { host: n.slice(0, 4).join('.'), port: n[4] * 256 + n[5] }; s.write('200 PORT ok\r\n'); }
        else if (v === 'STOR') {
          got.stor++; s.write('150 go\r\n');
          if (active) { const d = connect(active.port, active.host), parts = []; d.on('data', x => parts.push(x)); d.on('end', () => { got.data = Buffer.concat(parts); s.write('226 done\r\n'); }); }
          else got.done = () => s.write('226 done\r\n');
        } else if (v === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
      }
    });
  });
  await new Promise(r => ctl.listen(0, '127.0.0.1', r));
  return { got, port: ctl.address().port, close: () => { ctl.close(); dataSrv.close(); } };
};

// ---- a fake ssh2 Client: the host key, the sign-in and one folder are scripted
const FP = 'ab'.repeat(32), FP2 = 'cd'.repeat(32);
const fakeSsh2 = (key = FP, seen = []) => ({ Client: class extends EventEmitter {
  connect(c) {
    seen.push({ cfg: { ...c, password: c.password ? '***' : undefined, privateKey: c.privateKey ? '***' : undefined }, hadPassword: !!c.password });
    setImmediate(() => {
      const accepted = c.hostVerifier ? c.hostVerifier(key) : true;
      if (accepted === false) return this.emit('error', new Error('Handshake failed'));
      if (c.password !== PW && !c.privateKey) return this.emit('error', new Error('All configured authentication methods failed'));
      this.emit('ready');
    });
  }
  sftp(cb) {
    cb(null, {
      stat: (p, f) => f(['/in', '/'].includes(p) ? null : new Error('no such file'), {}),
      createWriteStream: (p) => { const e = new EventEmitter(); e.end = (d) => { seen.push({ wrote: p, bytes: Buffer.from(d).toString() }); setImmediate(() => e.emit('close')); }; return e; },
    });
  }
  end() {}
} });

const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer, env: { ...process.env, SCHEDMATE_TRANSPORT_ALLOW_PRIVATE: '1' } });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const raw = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const signIn = async (email) => {
  await raw('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: /signin=([\w-]+)/.exec(m.text)[1], name: 'ana' }) });
  return (/sm_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1];
};
// the client's fetch, with the session as a bearer token (the page uses its cookie)
const withSession = (session) => (url, init = {}) => fetch(base + url, { ...init, headers: { ...(init.headers || {}), ...(session ? { authorization: 'Bearer ' + session } : {}) } });

try {
  console.log('pure helpers');
  eq(X.fpHex(FP), FP, 'a 64-digit hex fingerprint is kept');
  eq(X.fpHex(FP.match(/../g).join(':').toUpperCase()), FP, 'colons and capitals are normalised');
  const label = X.fpLabel(FP);
  ok(/^SHA256:[A-Za-z0-9+/]{43}$/.test(label), 'the OpenSSH style label SHA256:<43 base64 chars>: ' + label);
  eq(X.fpHex(label), FP, 'the label reads back to the same hex');
  eq([X.fpHex(''), X.fpHex('SHA256:short'), X.fpHex('zz'.repeat(32))], ['', '', ''], 'anything else is not a fingerprint');
  eq(X.toBase64(new TextEncoder().encode('hi there')), Buffer.from('hi there').toString('base64'), 'bytes to base64');
  eq(X.toBase64('héllo'), Buffer.from('héllo').toString('base64'), 'a string is sent as UTF-8');

  console.log('server: FTP passive, active, test only');
  const ftp = await fakeFtp();
  const good = { host: '127.0.0.1', port: ftp.port, user: 'u', password: PW, remotePath: '/in', fileName: 'a.txt', bytes: Buffer.from('hello').toString('base64') };
  try {
    eq(await ftpUpload(good, { allowPrivate: true }), { ok: true, fileName: 'a.txt' }, 'passive upload is unchanged');
    ok(ftp.got.cmds.includes('PASV') && !ftp.got.cmds.some(c => c.startsWith('PORT')) && ftp.got.data.toString() === 'hello', 'passive: PASV, no PORT, the bytes arrived');
    ftp.got.cmds.length = 0; ftp.got.data = Buffer.alloc(0);
    eq(await ftpUpload({ ...good, mode: 'active', fileName: 'b.txt', bytes: Buffer.from('active data').toString('base64') }, { allowPrivate: true }), { ok: true, fileName: 'b.txt' }, 'active upload goes through');
    ok(ftp.got.cmds.some(c => /^PORT 127,0,0,1,\d+,\d+$/.test(c)) && !ftp.got.cmds.includes('PASV') && ftp.got.data.toString() === 'active data', 'active: PORT with the control address, no PASV, the bytes arrived');
    ftp.got.cmds.length = 0; ftp.got.stor = 0;
    eq(await ftpUpload({ host: '127.0.0.1', port: ftp.port, user: 'u', password: PW, remotePath: '/in', testOnly: true }, { allowPrivate: true }), { ok: true, tested: true }, 'test only: signs in and opens the folder');
    ok(ftp.got.stor === 0 && ftp.got.cmds.includes('CWD /in') && ftp.got.cmds.includes('QUIT'), 'test only sends no STOR');
    await ftpUpload({ host: '127.0.0.1', port: ftp.port, user: 'u', password: PW, remotePath: '/nowhere', testOnly: true }, { allowPrivate: true }).then(() => ok(false, 'a missing folder fails'), e => eq(e.status, 502, 'test only: a missing folder is a 502'));
    await ftpUpload({ ...good, mode: 'sideways' }, { allowPrivate: true }).then(() => ok(false, 'bad mode refused'), e => eq(e.status, 400, 'an unknown mode is a 400'));
    await ftpUpload({ ...good, password: 'wrong' }, { allowPrivate: true }).then(() => ok(false, 'bad password fails'), e => ok(e.status === 502 && !String(e.message).includes('wrong'), 'a refused sign-in is a 502 without the password'));
  } finally { ftp.close(); }

  console.log('server: SFTP probe, pin, test only (fake ssh2)');
  const seen = [];
  const S = { ssh2: fakeSsh2(FP, seen), allowPrivate: true };
  const sbase = { host: '127.0.0.1', port: 2222, user: 'u', password: PW, remotePath: '/in', fileName: 's.txt', bytes: Buffer.from('sftp').toString('base64') };
  eq(await sftpUpload({ host: '127.0.0.1', port: 2222, probe: true }, S), { ok: true, hostKeySha256: FP }, 'probe returns the host key fingerprint');
  ok(seen.length === 1 && !seen[0].hadPassword, 'probe sends no credential');
  eq(await sftpUpload({ ...sbase, hostKeySha256: FP }, S), { ok: true, fileName: 's.txt', hostKeySha256: FP }, 'a pinned upload returns the fingerprint it checked');
  ok(seen.some(s => s.wrote === '/in/s.txt' && s.bytes === 'sftp'), 'the bytes were written to the remote folder');
  await sftpUpload({ ...sbase, hostKeySha256: FP2 }, S).then(() => ok(false, 'wrong pin refused'), e => eq(e.status, 502, 'a host key that differs from the pin is refused'));
  eq(await sftpUpload({ host: '127.0.0.1', port: 2222, user: 'u', password: PW, remotePath: '/in', testOnly: true, hostKeySha256: FP }, S), { ok: true, tested: true, hostKeySha256: FP }, 'test only: signs in and finds the folder');
  await sftpUpload({ host: '127.0.0.1', port: 2222, user: 'u', password: PW, remotePath: '/nowhere', testOnly: true }, S).then(() => ok(false, 'missing folder'), e => eq(e.status, 502, 'test only: a missing folder is a 502'));
  await sftpUpload({ ...sbase, password: 'nope' }, S).then(() => ok(false, 'bad password'), e => ok(e.status === 502 && !String(e.message).includes('nope'), 'a refused sign-in is a 502 without the password'));
  await sftpUpload({ ...sbase, hostKeySha256: 'xyz' }, S).then(() => ok(false, 'bad pin'), e => eq(e.status, 400, 'a pin that is not a fingerprint is a 400'));
  await sftpUpload(sbase, { ssh2: null, allowPrivate: true }).then(() => ok(false, '501'), e => eq(e.status, 501, 'without ssh2: 501'));

  console.log('client: status states');
  const ana = await signIn('ana@example.com');
  const orgA = (await raw('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  eq(await X.transportStatus(orgA, { fetchImpl: withSession(ana) }), { state: 'ok', ftp: true, sftp: false }, 'signed in: connectors ok (SFTP off without ssh2)');
  eq((await X.transportStatus(orgA, { fetchImpl: withSession(null) })).state, 'signed-out', 'no session: signed-out');
  eq((await X.transportStatus('9999', { fetchImpl: withSession(ana) })).state, 'denied', 'not a member of that organisation: denied');
  eq((await X.transportStatus(orgA, { fetchImpl: async () => new Response('<html>spa</html>', { status: 200 }) })).state, 'no-server', 'a static host answers with a page: no-server');
  eq((await X.transportStatus(orgA, { fetchImpl: async () => { throw new TypeError('fetch failed'); } })).state, 'no-server', 'unreachable: no-server');
  eq((await X.transportStatus(null, {})).state, 'no-org', 'no organisation: no-org');

  console.log('client: FTP over the real routes');
  const f2 = await fakeFtp();
  const fetchImpl = withSession(ana);
  const tgt = { type: 'ftp', host: '127.0.0.1', port: f2.port, user: 'u', folder: '/in', mode: 'passive' };
  try {
    eq(await X.send(orgA, tgt, { secret: { password: PW }, fileName: 'plan.json', bytes: new TextEncoder().encode('{"a":1}') }, { fetchImpl }), { ok: true, fileName: 'plan.json' }, 'upload (passive target)');
    eq(f2.got.data.toString(), '{"a":1}', 'the bytes arrived intact');
    f2.got.data = Buffer.alloc(0);
    await X.send(orgA, { ...tgt, mode: 'active' }, { secret: { password: PW }, fileName: 'plan2.json', bytes: 'text body' }, { fetchImpl });
    ok(f2.got.cmds.some(c => c.startsWith('PORT')) && f2.got.data.toString() === 'text body', 'an active target sends PORT and delivers');
    eq(await X.send(orgA, tgt, { secret: { password: PW }, test: true }, { fetchImpl }), { ok: true, tested: true }, 'test sign-in');
    for (const [name, t, secret, want] of [['wrong password', tgt, { password: 'wrong-pw-1' }, 'remote'], ['missing folder', { ...tgt, folder: '/nowhere' }, { password: PW }, 'remote'],
      ['bad file name', tgt, { password: PW, fileName: '../x' }, 'bad']]) {
      const e = await X.send(orgA, t, { secret, fileName: secret.fileName || 'x.txt', bytes: 'x', test: false }, { fetchImpl }).then(() => null, err => err);
      ok(e && e.code === want && !String(e.message).includes('wrong-pw-1') && !String(e.message).includes(PW), `${name}: code ${want}, no secret in the message (${e && e.message})`);
    }
    const noSess = await X.send(orgA, tgt, { secret: { password: PW }, fileName: 'x.txt', bytes: 'x' }, { fetchImpl: withSession(null) }).then(() => null, e => e);
    eq(noSess && noSess.code, 'signin', 'no session: signin');
    const big = await X.send(orgA, tgt, { secret: { password: PW }, fileName: 'big.bin', bytes: new Uint8Array(X.MAX_BYTES + 1) }, { fetchImpl }).then(() => null, e => e);
    eq(big && big.code, 'size', 'over 5 MB is refused before it is sent');
    const sf = await X.send(orgA, { type: 'sftp', host: '127.0.0.1', port: 22, user: 'u', folder: '/in', hostKey: X.fpLabel(FP) }, { secret: { password: PW }, fileName: 'x.txt', bytes: 'x' }, { fetchImpl }).then(() => null, e => e);
    eq(sf && sf.code, 'noSftp', 'SFTP on a server without ssh2: noSftp');
    const nonet = await X.send(orgA, tgt, { secret: { password: PW }, fileName: 'x.txt', bytes: 'x' }, { fetchImpl: async () => { throw new TypeError('fetch failed'); } }).then(() => null, e => e);
    eq(nonet && nonet.code, 'network', 'unreachable: network');
  } finally { f2.close(); }

  console.log('client: SFTP host key flow (the route replaced by the real handler with the fake ssh2)');
  const calls = [];
  const sftpRoute = async (url, init) => {
    const b = JSON.parse(init.body); calls.push(b);
    try { const r = await sftpUpload(b, S); return new Response(JSON.stringify(r), { status: 200 }); }
    catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: e.status || 502 }); }
  };
  const t = { type: 'sftp', host: '127.0.0.1', port: 2222, user: 'u', folder: '/in', auth: 'password', hostKey: '' };
  eq(await X.hostKey(orgA, t, { fetchImpl: sftpRoute }), { hex: FP, label: X.fpLabel(FP) }, 'hostKey: probes and returns both forms');
  ok(!('password' in calls[0]) && calls[0].probe === true, 'the probe body carries no password');
  eq(await X.send(orgA, { ...t, hostKey: X.fpLabel(FP) }, { secret: { password: PW }, fileName: 'p.txt', bytes: 'data' }, { fetchImpl: sftpRoute }), { ok: true, fileName: 'p.txt', hostKeySha256: FP }, 'upload with a pinned key');
  eq(calls[calls.length - 1].hostKeySha256, FP, 'the pin goes to the server as hex');
  const unpinned = await X.send(orgA, t, { secret: { password: PW }, fileName: 'p.txt', bytes: 'data' }, { fetchImpl: sftpRoute }).then(() => null, e => e);
  eq(unpinned && unpinned.code, 'nopin', 'an SFTP upload without a pinned host key is refused by the client (pin on first use)');
  const S2 = { ssh2: fakeSsh2(FP2), allowPrivate: true };
  const changed = await X.send(orgA, { ...t, hostKey: X.fpLabel(FP) }, { secret: { password: PW }, fileName: 'p.txt', bytes: 'd' }, { fetchImpl: async (u, i) => { const b = JSON.parse(i.body); try { return new Response(JSON.stringify(await sftpUpload(b, S2)), { status: 200 }); } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: e.status || 502 }); } } }).then(() => null, e => e);
  ok(changed && changed.code === 'hostkey' && changed.seen === X.fpLabel(FP2), 'a changed host key is reported as hostkey with the new fingerprint: ' + (changed && changed.code));
  const withKey = [];
  await X.send(orgA, { ...t, auth: 'key', hostKey: X.fpLabel(FP) }, { secret: { privateKey: KEY }, fileName: 'k.txt', bytes: 'd' }, { fetchImpl: async (u, i) => { withKey.push(JSON.parse(i.body)); return new Response(JSON.stringify({ ok: true, fileName: 'k.txt' }), { status: 200 }); } });
  eq(Buffer.from(withKey[0].privateKey, 'base64').toString(), KEY, 'a private key goes as base64 of its text');

  console.log('no secret anywhere');
  ok(!logs.join('\n').includes(PW), 'nothing was logged with the password');
} finally { srv.close(); await db.close(); }
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
