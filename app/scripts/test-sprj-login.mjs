// Spider's Login window for a .sprj with users: checkSprjLogin (login / name, plain password, hash only, no password), sprjAccess on non-Spider bytes,
// and optionally a real access-restricted file: SPRJ_LOGIN_FILE=<path to .sprj> SPRJ_LOGIN=<login> SPRJ_PASSWORD=<password> (skips without it; client files stay in their folder).
// Usage: node scripts/test-sprj-login.mjs
import { readFileSync } from 'node:fs';
import { sprjAccess, checkSprjLogin, sprjToSpiderJSON } from '../src/io/sprj.js';

let fails = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg + (ok ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };

const A = { code: 'P', version: '1', name: 'Demo', users: [
  { login: 'USER00', name: 'Director', password: '1234', hash: '1 2' },
  { login: 'USER02', name: 'TeamUser', password: '', hash: '' },
  { login: 'User_Dir', name: 'Diretor', password: '', hash: '3 4' },
] };
const who = (r) => (r.error ? r : { login: r.user.login, checked: r.checked });
eq(who(checkSprjLogin(A, { value: 'user00', password: '1234' })), { login: 'USER00', checked: true }, 'login matches without case, right password');
eq(who(checkSprjLogin(A, { value: 'USER00', password: '9999' })), { error: 'password' }, 'wrong password refused');
eq(who(checkSprjLogin(A, { by: 'name', value: ' Director ', password: '1234' })), { login: 'USER00', checked: true }, 'by name');
eq(who(checkSprjLogin(A, { by: 'name', value: 'USER00', password: '1234' })), { error: 'user' }, 'a login is not a name');
eq(who(checkSprjLogin(A, { value: 'nobody' })), { error: 'user' }, 'unknown user');
eq(who(checkSprjLogin(A, { value: 'USER02', password: '' })), { login: 'USER02', checked: true }, 'user without a password: empty password');
eq(who(checkSprjLogin(A, { value: 'USER02', password: 'x' })), { error: 'password' }, 'user without a password: a typed one is wrong');
eq(who(checkSprjLogin(A, { value: 'User_Dir', password: 'anything' })), { login: 'User_Dir', checked: false }, 'hash only: not checked, said so');
eq(sprjAccess(new Uint8Array(100)), null, 'not a .sprj: no access table');

const f = process.env.SPRJ_LOGIN_FILE;
if (!f) console.log('skip real file (SPRJ_LOGIN_FILE not set)');
else {
  const by = new Uint8Array(readFileSync(f)), acc = sprjAccess(by);
  eq(!!(acc && acc.users.length), true, 'real file has users');
  if (process.env.SPRJ_LOGIN) eq(who(checkSprjLogin(acc, { value: process.env.SPRJ_LOGIN, password: process.env.SPRJ_PASSWORD || '' })).checked, true, 'real login accepted');
  const j = sprjToSpiderJSON(by);
  eq(j._decoder.status !== 'ERROR' && j.activities.length > 0, true, 'real file reads (access table count is a warning): ' + j.activities.length + ' activities');
  if (process.env.SPRJ_PASSWORD) eq(JSON.stringify(j).includes('"' + process.env.SPRJ_PASSWORD + '"'), false, 'the plain password is no value of the Spider JSON');
}

console.log(fails ? fails + ' failed' : 'all ok');
process.exit(fails ? 1 : 0);
