// E-05 login gate (logic/loginGate.js + setUserPass in logic/access.js). Every expected value is worked out by hand. Run from app/: node scripts/test-login-gate.mjs
import assert from 'node:assert/strict';
import { demoOrg, setUserPass, newOrg, ROLES } from '../src/workspace/logic/access.js';
import * as LG from '../src/workspace/logic/loginGate.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const NOW = Date.parse('2024-08-12T09:00:00Z');

// ---- the stored record: salted PBKDF2, never the passphrase
const rec = await LG.makePass('correct horse');
ok(typeof rec.s === 'string' && typeof rec.h === 'string' && rec.i === LG.ITER, 'record shape { s, i, h }');
ok(!JSON.stringify(rec).includes('correct horse'), 'the passphrase is not in the record');
ok(await LG.checkPass(rec, 'correct horse'), 'the right passphrase matches');
ok(!(await LG.checkPass(rec, 'correct horsf')), 'a wrong passphrase does not');
ok(!(await LG.checkPass(rec, '')), 'an empty passphrase does not');
ok(!(await LG.checkPass(null, 'x')) && !(await LG.checkPass({ s: 1, h: 2 }, 'x')) && !(await LG.checkPass({ s: '!!', h: 'AA', i: 5 }, 'x')), 'a missing or broken record never matches and never throws');
const rec2 = await LG.makePass('correct horse');
ok(rec2.s !== rec.s && rec2.h !== rec.h, 'a new salt per record: the same passphrase gives another hash');
ok(!(await LG.checkPass({ ...rec, h: rec2.h }, 'correct horse')), 'a hash from another salt does not match');
await assert.rejects(() => LG.makePass('short'), /at least 8/); n++;

// ---- admin action: set / clear, one audit row, no secret in it
const org = demoOrg(NOW);
const bad = setUserPass(org, 'u3', rec, 'u2', NOW);
eq([bad.ok, bad.status], [false, 403]); // a planner cannot
eq(setUserPass(org, 'zz', rec, 'u1', NOW).status, 404);
eq(setUserPass(org, 'u2', { s: 'a', h: 'b' }, 'u1', NOW).status, 400);
eq(setUserPass(org, 'u2', { s: 'a', h: 'b', i: 0 }, 'u1', NOW).status, 400);
const set = setUserPass(org, 'u2', rec, 'u1', NOW);
ok(set.ok && set.org.users.find(u => u.id === 'u2').pass === rec, 'an admin sets the record');
eq(set.org.audit.length, org.audit.length + 1);
const row = set.org.audit.at(-1);
eq([row.user, row.action, row.target, row.detail], ['u1', 'passphrase-set', 'u2', '']);
ok(!JSON.stringify(set.org.audit).includes(rec.h) && !JSON.stringify(set.org.audit).includes(rec.s), 'the audit holds no secret');
ok(!org.users.find(u => u.id === 'u2').pass, 'the input organisation is not touched');
const clr = setUserPass(set.org, 'u2', null, 'u1', NOW);
ok(clr.ok && !('pass' in clr.org.users.find(u => u.id === 'u2')) && clr.org.audit.at(-1).action === 'passphrase-clear', 'clearing removes the key');
eq(set.org.users.filter(u => u.pass).map(u => u.id), ['u2']);

// ---- who the gate asks, and who may sign in
ok(!LG.gateNeeded(null) && !LG.gateNeeded(newOrg('x')) && LG.gateNeeded(org), 'the gate needs an organisation with at least one user');
const open = ['Envelope', 'Externals & handover'], shut = ['Internals & MEP'];
eq(LG.choices(set.org, open).map(c => [c.id, c.secret, c.access]), [['u1', false, true], ['u2', true, true], ['u3', false, true], ['u4', false, true], ['u5', false, true]]);
eq(LG.choices(set.org, shut).map(c => [c.id, c.access]), [['u1', true], ['u2', true], ['u3', false], ['u4', true], ['u5', false]]); // u3 and u5 are shut out of the one node
eq(LG.choices(set.org, []).every(c => c.access), true); // no nodes at all: nobody is shut out by rights
eq(LG.levels(set.org, 'u3', ['Internals & MEP', 'Envelope']), { schedule: 'read', cost: 'none', progress: 'read', notes: 'read' });
eq(LG.levels(set.org, 'u2', open), { schedule: 'write', cost: 'write', progress: 'write', notes: 'write' });
eq(LG.levels(set.org, 'u1', []), { schedule: 'write', cost: 'write', progress: 'write', notes: 'write' }); // no nodes: the whole-project level

eq(await LG.signIn(set.org, 'u2', 'correct horse', open), { ok: true, user: set.org.users[1] });
eq((await LG.signIn(set.org, 'u2', 'nope nope', open)).code, 'pass');
eq((await LG.signIn(set.org, 'u2', '', open)).code, 'empty');
eq((await LG.signIn(set.org, 'u1', '', open)).ok, true); // no passphrase set: picked by name
eq(await LG.signIn(set.org, 'u5', '', shut), { ok: false, code: 'noaccess', name: 'Eko Prasetyo' });
eq((await LG.signIn(set.org, 'u9', '', open)).code, 'nouser');
eq((await LG.signIn(set.org, 'u2', 'correct horse', shut)).ok, true); // u2 has rights on the shut node: the passphrase decides

// ---- the app role follows the user's role, and every organisation role is mapped
eq(LG.APP_ROLE, { admin: 'owner', planner: 'editor', approver: 'approver', viewer: 'viewer' });
ok(ROLES.every(r => LG.APP_ROLE[r]), 'every organisation role has an app role');
eq(LG.nodesOf({ activities: [{ wbs: 'A' }, { wbs: 'B' }, { wbs: 'A' }, {}] }), ['A', 'B', '']);
eq(LG.nodesOf(null), []);

// ---- the session: memory only, subscribers hear start and end
let pings = 0; const off = LG.subscribe(() => pings++);
eq(LG.getSession(), null);
eq(LG.startSession('P1', { id: 'u2', name: 'Ben Okoro', role: 'planner' }), { key: 'P1', userId: 'u2', name: 'Ben Okoro', role: 'planner' });
eq(LG.startSession('P1', null), { key: 'P1', userId: null, name: '', role: 'viewer' }); // Open as viewer
LG.endSession(); LG.endSession(); // the second one is a no-op
eq([LG.getSession(), pings], [null, 3]);
off(); LG.startSession('P1', null); eq(pings, 3); LG.endSession();
// the viewer banner names a signed-in viewer (E-05 state "Viewer signs in"); a planner, "Open as viewer" and no session get none
eq(LG.viewerWho({ key: 'P1', userId: 'u3', name: 'Chen Wei', role: 'viewer' }), 'Chen Wei');
eq([LG.viewerWho({ key: 'P1', userId: 'u2', name: 'Ben Okoro', role: 'planner' }), LG.viewerWho({ key: 'P1', userId: null, name: '', role: 'viewer' }), LG.viewerWho(null)], [null, null, null]);

// ---- server accounts (the switch next to the device gate): the server checks the password, the organisation's users decide the rights
const calls = [];
const fakeServer = (accepts, down) => async (url, o = {}) => {
  calls.push(url + (o.body ? ' ' + o.body : ''));
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  if (down) throw new TypeError('fetch failed');
  if (url === '/api/auth/me') return reply(401, { error: 'Sign in first.' });
  if (url === '/api/auth/login') { const b = JSON.parse(o.body); return b.password === accepts ? reply(200, { user: { email: b.email } }) : reply(401, { error: 'Wrong email or password.' }); }
  if (url === '/api/auth/signout') return reply(200, { signedOut: true });
  return reply(404, { error: 'Not found.' });
};
const sorg = { ...org, users: org.users.map(u => (u.id === 'u2' ? { ...u, email: 'Ben@Example.com' } : u)) };
eq([LG.GATE_MODES, LG.cleanMode('server'), LG.cleanMode('x'), LG.cleanMode(undefined)], [['device', 'server'], 'server', 'device', 'device']); // default = the device gate
eq(await LG.serverAvailable(fakeServer('pw')), true); // 401 with a JSON body = a server with accounts
eq(await LG.serverAvailable(async () => ({ ok: true, status: 200, json: async () => { throw new Error('html'); } })), false); // a static host answers with HTML
eq(await LG.serverAvailable(async () => { throw new TypeError('offline'); }), false);
eq(await LG.serverAvailable(null), false);
const fx = fakeServer('s3cret-pass');
eq(await LG.signInServer(sorg, ' ben@example.COM ', 's3cret-pass', open, fx), { ok: true, user: sorg.users[1] }); // e-mail matched without case or spaces
ok(calls.includes('/api/auth/login {"email":"ben@example.com","password":"s3cret-pass"}'), 'the server gets the normalised e-mail');
eq((await LG.signInServer(sorg, 'ben@example.com', 'nope', open, fx)).code, 'spass');
eq((await LG.signInServer(sorg, '', 'x', open, fx)).code, 'sempty'); eq((await LG.signInServer(sorg, 'ben@example.com', '', open, fx)).code, 'sempty');
const down = await LG.signInServer(sorg, 'ben@example.com', 'x', open, fakeServer('x', true));
eq([down.ok, down.code], [false, 'sdown']); ok(/fetch failed/.test(down.text), 'a server that cannot be reached says why');
calls.length = 0;
eq((await LG.signInServer(sorg, 'stranger@example.com', 's3cret-pass', open, fx)).code, 'snot'); // a real account that is not a user of this project
ok(calls.some(c => c.startsWith('/api/auth/signout')), 'a refused account is signed out of the server again');
calls.length = 0;
eq(await LG.signInServer({ ...sorg, users: sorg.users.map(u => (u.id === 'u3' ? { ...u, email: 'chen@example.com' } : u)) }, 'chen@example.com', 's3cret-pass', shut, fx), { ok: false, code: 'noaccess', name: 'Chen Wei' }); // rights still decide
ok(calls.some(c => c.startsWith('/api/auth/signout')), 'no access: signed out of the server too');
eq((await LG.signIn(set.org, 'u2', 'correct horse', open)).ok, true); // the device gate is untouched

// ---- W8: the gate asks only where a login requirement is declared
import { setLoginRequired } from '../src/workspace/logic/access.js';
const bare = { ...newOrg('Spider'), users: [{ id: 'Admin', name: 'Admin', role: 'admin' }] }; // what a Spider export gives: users, no passphrase, no grants
ok(!LG.loginRequired(bare) && !LG.gateNeeded(bare), 'a bare user list (Spider export) opens with no prompt');
ok(LG.gateNeeded(demoOrg(NOW)), 'a per-node grant always asks');
ok(LG.gateNeeded({ ...bare, users: [{ ...bare.users[0], pass: rec }] }), 'a user with a passphrase always asks');
const req = setLoginRequired(bare, true, 'Admin', NOW);
ok(req.ok && LG.gateNeeded(req.org) && req.org.audit.at(-1).action === 'login-required-on', 'an admin declares the requirement: audit row, the gate asks');
ok(!LG.gateNeeded(setLoginRequired(req.org, false, 'Admin', NOW).org), 'and switches it off again');
eq(setLoginRequired({ ...bare, users: [{ id: 'v', name: 'V', role: 'viewer' }] }, true, 'v', NOW).status, 403); // not an admin
ok(LG.gateNeeded({ ...demoOrg(NOW), security: { ...demoOrg(NOW).security, loginRequired: false } }), 'switching it off never lifts a grant or passphrase rule');
ok(!LG.gateNeeded(null) && !LG.gateNeeded({ ...bare, users: [] }), 'no organisation or no users: no gate');

console.log(`test-login-gate: ${n} checks passed`);
