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

console.log(`test-login-gate: ${n} checks passed`);
