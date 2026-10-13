// E-02 licence and activation: the device side (machine ID, key check, activate, remove, status line) and the server check route over real HTTP.
// Keys are generated in the test (Ed25519 in memory); no vendor key exists in the repo. Usage: node scripts/test-licence.mjs
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { generateLicenceKeys, signLicence } from '../src/workspace/logic/licenceKey.js';
import { machineId, checkLicence, readLicence, licenceState, activate, removeLicence, requestFile, statusLine, KEY, MACHINE_KEY } from '../src/workspace/logic/licenceStore.js';
import { readEdition, lockedFlags } from '../src/workspace/logic/editions.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  x ' + m); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };
globalThis.localStorage = mem(); // editions.js writes through the storage it is given; the default reader uses this one

const NOW = Date.UTC(2026, 9, 13);
const { publicKey, privateKey } = await generateLicenceKeys();
const tok = (p) => signLicence({ holder: 'Riverside Civil Pty', edition: 'standard', issued: '2026-10-01', expires: '2027-09-30', ...p }, privateKey);
const noNet = async () => { throw new Error('offline'); };

// machine ID: made once, kept, shaped SV-XXXX-XXXX
const st = mem();
const m1 = machineId(st), m2 = machineId(st);
ok(/^SV-[0-9A-F]{4}-[0-9A-F]{4}$/.test(m1) && m1 === m2 && st.getItem(MACHINE_KEY) === m1, 'machine id kept');
ok(machineId({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }).startsWith('SV-'), 'blocked storage still gives an id');

// check: every engine refusal passes through word for word, via the device when no server answers
const good = await checkLicence(await tok({}), { machine: m1, now: NOW, publicKey, fetchFn: noNet });
ok(good.ok && good.edition === 'standard' && good.via === 'device' && good.holder === 'Riverside Civil Pty', 'valid key');
const refuse = async (token, code, extra = {}) => { const r = await checkLicence(token, { machine: m1, now: NOW, publicKey, fetchFn: noNet, ...extra }); ok(!r.ok && r.code === code && typeof r.text === 'string' && r.text.length > 5, 'refused ' + code + ': ' + JSON.stringify(r).slice(0, 80)); return r; };
await refuse(await tok({ expires: '2026-09-30' }), 'expired');
await refuse(await tok({ issued: '2026-11-01', expires: '2027-11-01' }), 'not-yet');
await refuse(await tok({ machine: 'SV-0000-0000' }), 'machine');
await refuse((await tok({})).slice(0, -4) + 'AAAA', 'bad-signature');
await refuse('not a key', 'malformed');
await refuse(await tok({}), 'bad-signature', { publicKey: (await generateLicenceKeys()).publicKey });
await refuse(await tok({}), 'bad-key', { publicKey: '' });
await refuse(await tok({ edition: 'platinum' }), 'edition');
ok((await checkLicence('   ', { fetchFn: noNet })).code === 'malformed', 'blank key');
ok((await checkLicence(' ' + (await tok({})).replace(/(.{20})/g, '$1\n') + ' ', { machine: m1, now: NOW, publicKey, fetchFn: noNet })).ok, 'line breaks and spaces added by e-mail are tolerated');
const bound = await checkLicence(await tok({ machine: m1 }), { machine: m1, now: NOW, publicKey, fetchFn: noNet });
ok(bound.ok && bound.machine === m1, 'key bound to this machine');

// activate: only an ok verdict switches the edition; the key is kept per device
const s2 = mem();
ok(activate(s2, { ok: false, code: 'expired' }, 'x') === null && s2.getItem(KEY) === null && readEdition(s2).edition === 'open', 'refused verdict changes nothing');
const rec = activate(s2, good, await tok({}), NOW);
ok(rec && rec.edition === 'standard' && readEdition(s2).edition === 'standard' && readLicence(s2).holder === 'Riverside Civil Pty', 'activated');
ok(licenceState(rec, NOW).state === 'active' && licenceState(rec, NOW).daysLeft === 353, 'days left ' + licenceState(rec, NOW).daysLeft);
ok(licenceState(rec, Date.UTC(2027, 9, 2)).state === 'expired' && licenceState({ ...rec, expires: undefined }, NOW).daysLeft === null && licenceState(null).state === 'none', 'states');
ok(lockedFlags('standard').join() === 'optimisation,portfolio', 'standard keeps optimisation and portfolio locked');
const sl = statusLine(readEdition(s2), rec, NOW);
ok(sl.edition === 'standard' && sl.holder === 'Riverside Civil Pty' && sl.expires === '2027-09-30' && !sl.expired, 'status line');
ok(statusLine(readEdition(mem()), null) === null, 'open edition: nothing in the status bar');
ok(removeLicence(s2).edition === 'open' && readLicence(s2) === null, 'remove returns to the fallback');
ok(JSON.parse(requestFile(m1, NOW)).machine === m1, 'request file');
ok(readLicence({ getItem: () => '{broken' }) === null, 'damaged stored record is ignored');

// the server route: same verdicts from the server process, a stateless check with the operator's public key
const db = await openTestDb();
const srv = createServer(createApp({ db, now: () => NOW, env: { SCHEDMATE_LICENCE_PUBLIC_KEY: publicKey } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const post = async (body) => { const r = await fetch(base + '/api/licence/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
try {
  const status = await (await fetch(base + '/api/licence/status')).json();
  ok(status.configured === true, 'server knows the vendor key');
  const v = await post({ token: await tok({}), machine: m1 });
  ok(v.status === 200 && v.body.ok && v.body.edition === 'standard', 'server: valid');
  const via = await checkLicence(await tok({}), { machine: m1, now: NOW, publicKey: '', fetchFn: (u, o) => fetch(base + u, o) });
  ok(via.ok && via.via === 'server', 'client takes the server verdict when it answers (device key not needed)');
  const ex = await post({ token: await tok({ expires: '2026-09-30' }), machine: m1 });
  ok(ex.status === 200 && ex.body.ok === false && ex.body.code === 'expired', 'server: expired');
  ok((await post({ token: await tok({ machine: 'SV-0000-0000' }), machine: m1 })).body.code === 'machine', 'server: machine');
  ok((await post({ token: 'abc' })).body.code === 'malformed', 'server: malformed');
  ok((await post({})).status === 400 && (await post({ token: 'x'.repeat(5000) })).status === 400 && (await post({ token: 'x', machine: 7 })).status === 400, 'server: input validated');
  const t2 = createServer(createApp({ db, now: () => NOW, env: {} }));
  await new Promise(r => t2.listen(0, '127.0.0.1', r));
  const r2 = await (await fetch(`http://127.0.0.1:${t2.address().port}/api/licence/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: await tok({}) }) })).json();
  ok(r2.ok === false && r2.code === 'bad-key', 'server without a vendor key refuses, never passes');
  await new Promise(r => { t2.closeAllConnections(); t2.close(r); });
} finally { await new Promise(r => { srv.closeAllConnections(); srv.close(r); }); }
if (fails) { console.log('test-licence: ' + fails + ' FAILED of ' + n); process.exitCode = 1; } else console.log('test-licence: ' + n + ' checks passed');
