// Spider dispatch, Spider instance manager and file-transfer (FTP / SFTP) routes over real HTTP on a throwaway database:
// sign-in required (401), a stranger gets 404, a viewer cannot write (403), host / path / size checks of the transport,
// no password in any reply, FTP upload against a fake in-process FTP server, SFTP 501 without ssh2.
// Usage: node --no-warnings scripts/test-spider-server.mjs
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { ftpUpload, isLocalAddress, transportStatus, MAX_BYTES } from '../../server/transport.mjs';
import { build, act } from './spider-synth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, text: await res.clone().text(), body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};

// a fake FTP server that records what it is sent
const fakeFtp = async () => {
  const got = { cmds: [], data: Buffer.alloc(0), done: () => {} };
  const dataSrv = tcpServer((s) => { const parts = []; s.on('data', d => parts.push(d)); s.on('end', () => { got.data = Buffer.concat(parts); got.done(); }); });
  await new Promise(r => dataSrv.listen(0, '127.0.0.1', r));
  const dport = dataSrv.address().port;
  const ctl = tcpServer((s) => {
    s.write('220 hi\r\n');
    let buf = '';
    s.on('data', (c) => {
      buf += c; const lines = buf.split('\r\n'); buf = lines.pop();
      for (const l of lines) {
        got.cmds.push(l);
        const v = l.split(' ')[0];
        if (v === 'USER') s.write('331 pass\r\n');
        else if (v === 'PASS') s.write('230 in\r\n');
        else if (v === 'TYPE') s.write('200 ok\r\n');
        else if (v === 'CWD') s.write('250 ok\r\n');
        else if (v === 'PASV') s.write(`227 Entering Passive Mode (127,0,0,1,${dport >> 8},${dport & 255})\r\n`);
        else if (v === 'STOR') { s.write('150 go\r\n'); got.done = () => s.write('226 done\r\n'); }
        else if (v === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
      }
    });
  });
  await new Promise(r => ctl.listen(0, '127.0.0.1', r));
  return { got, port: ctl.address().port, close: () => { ctl.close(); dataSrv.close(); } };
};

try {
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com'), ed = await signIn('ed@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  for (const [email, role, who] of [['vi@example.com', 'viewer', vi], ['ed@example.com', 'editor', ed]]) {
    await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    const inv = [...mailer.outbox].reverse().find(x => x.to === email);
    await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, who);
  }
  const src = build({ acts: [act('A', 8)] });

  console.log('sign-in required: every route answers 401 without a session');
  for (const [m, p] of [['POST', 'spider/run'], ['GET', 'spider/instances'], ['POST', 'spider/instances'], ['POST', 'spider/instances/x/run'], ['POST', 'spider/instances/x/switch'], ['DELETE', 'spider/instances/x'],
    ['GET', 'transport/status'], ['POST', 'transport/ftp'], ['POST', 'transport/sftp']]) eq((await call(m, `/api/orgs/${A}/${p}`, m === 'GET' ? null : {})).status, 401, `${m} ${p}: 401`);

  console.log('a stranger (member of another organisation) gets 404');
  for (const [m, p] of [['POST', 'spider/run'], ['GET', 'spider/instances'], ['POST', 'spider/instances'], ['GET', 'transport/status'], ['POST', 'transport/ftp']]) eq((await call(m, `/api/orgs/${A}/${p}`, m === 'GET' ? null : { op: 'cpm' }, bo)).status, 404, `${m} ${p}: 404`);

  console.log('Spider dispatch');
  const cpm = await call('POST', `/api/orgs/${A}/spider/run`, { op: 'cpm', source: src }, vi);
  ok(cpm.status === 200 && cpm.body.ok === true && cpm.body.op === 'cpm', 'a viewer runs a read op (cpm)');
  eq((await call('POST', `/api/orgs/${A}/spider/run`, { op: 'nope', source: src }, vi)).body.ok, false, 'an unknown op is refused in the body');
  eq((await call('POST', `/api/orgs/${A}/spider/run`, { op: 'rsc-drag', source: src }, vi)).status, 403, 'rsc-drag is for an owner or editor: viewer 403');
  eq((await call('POST', `/api/orgs/${A}/spider/run`, { op: 'optimise', source: src }, vi)).status, 403, 'optimise: viewer 403');
  ok((await call('POST', `/api/orgs/${A}/spider/run`, { op: 'rsc-drag', source: src }, ed)).status !== 403, 'an editor is let through to rsc-drag');

  console.log('Spider instances');
  const proj = { name: 'P', spiderSource: src };
  eq((await call('POST', `/api/orgs/${A}/spider/instances`, { project: proj }, vi)).status, 403, 'a viewer cannot open an instance');
  const mk = await call('POST', `/api/orgs/${A}/spider/instances`, { project: proj }, ed);
  ok(mk.status === 200 && /^spider-/.test(mk.body.id), 'an editor opens an instance');
  eq((await call('POST', `/api/orgs/${A}/spider/instances`, { project: 'x' }, ed)).status, 400, 'a project that is not an object: 400');
  const lst = await call('GET', `/api/orgs/${A}/spider/instances`, null, vi);
  eq([lst.status, lst.body.instances.length, lst.body.current], [200, 1, mk.body.id], 'a viewer lists them');
  eq((await call('GET', `/api/orgs/${B}/spider/instances`, null, bo)).body.instances.length, 0, 'another organisation sees none of them');
  const rn = await call('POST', `/api/orgs/${A}/spider/instances/${mk.body.id}/run`, { op: 'cpm' }, ed);
  ok(rn.status === 200 && rn.body.ok === true, 'run an op on the instance');
  eq((await call('POST', `/api/orgs/${A}/spider/instances/${mk.body.id}/run`, { op: 'cpm' }, vi)).status, 403, 'a viewer cannot run on an instance');
  eq((await call('POST', `/api/orgs/${B}/spider/instances/${mk.body.id}/run`, { op: 'cpm' }, bo)).body.ok, false, 'the id of another organisation is not found');
  eq((await call('POST', `/api/orgs/${A}/spider/instances/${mk.body.id}/switch`, null, vi)).status, 403, 'switch: viewer 403');
  eq((await call('DELETE', `/api/orgs/${A}/spider/instances/${mk.body.id}`, null, vi)).status, 403, 'close: viewer 403');
  eq((await call('DELETE', `/api/orgs/${A}/spider/instances/${mk.body.id}`, null, ed)).body, { ok: true }, 'an editor closes it');

  console.log('transport routes');
  const st = await call('GET', `/api/orgs/${A}/transport/status`, null, vi);
  eq([st.status, st.body.ftp, typeof st.body.sftp], [200, true, 'boolean'], 'a viewer reads the status');
  const good = { host: 'example.com', user: 'u', password: 'S3cretPw', remotePath: '/in', fileName: 'a.txt', bytes: Buffer.from('hi').toString('base64') };
  const tr = (over, who = ed, kind = 'ftp') => call('POST', `/api/orgs/${A}/transport/${kind}`, { ...good, ...over }, who);
  eq((await tr({}, vi)).status, 403, 'a viewer cannot send a file: 403');
  for (const [name, over] of [['loopback host', { host: '127.0.0.1' }], ['localhost', { host: 'localhost' }], ['private 10.x', { host: '10.0.0.5' }], ['link-local metadata', { host: '169.254.169.254' }], ['IPv6 loopback', { host: '::1' }],
    ['host with a space', { host: 'a b' }], ['path traversal', { remotePath: '/in/../etc' }], ['backslash path', { remotePath: '\\x' }], ['newline in user', { user: 'u\r\nDELE x' }], ['newline in path', { remotePath: '/a\nb' }],
    ['file name with a slash', { fileName: '../x.txt' }], ['port 0', { port: 0 }], ['port 70000', { port: 70000 }], ['bytes not base64', { bytes: '***' }], ['no bytes', { bytes: '' }]]) {
    const r = await tr(over);
    ok(r.status === 400 && !r.text.includes('S3cretPw'), `${name}: 400, password not echoed`);
  }
  eq((await tr({ bytes: Buffer.alloc(MAX_BYTES + 1).toString('base64') })).status, 413, 'over the size limit: 413');
  const sf = await tr({}, ed, 'sftp');
  if (!transportStatus().sftp) eq(sf.status, 501, 'SFTP without ssh2 answers 501');
  ok(!sf.text.includes('S3cretPw'), 'SFTP reply carries no password');

  console.log('the transport functions');
  ok(isLocalAddress('192.168.1.2') && isLocalAddress('::ffff:127.0.0.1') && isLocalAddress('fe80::1') && isLocalAddress('fd00::1') && !isLocalAddress('93.184.216.34') && !isLocalAddress('2606:2800::1'), 'isLocalAddress');
  const ftp = await fakeFtp();
  try {
    await ftpUpload({ ...good, host: '127.0.0.1', port: ftp.port }, { allowPrivate: false }).then(() => ok(false, 'loopback refused'), e => eq(e.status, 400, 'loopback FTP is refused unless the allow flag is set'));
    const r = await ftpUpload({ ...good, host: '127.0.0.1', port: ftp.port }, { allowPrivate: true });
    eq(r, { ok: true, fileName: 'a.txt' }, 'with the allow flag the upload goes through');
    eq(ftp.got.data.toString(), 'hi', 'the bytes arrived');
    ok(ftp.got.cmds.includes('CWD /in') && ftp.got.cmds.includes('STOR a.txt'), 'CWD and STOR sent');
  } finally { ftp.close(); }
} finally { srv.close(); await db.close(); }
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
