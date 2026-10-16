// Help wave E4, round 2 / Users list (Spider help: User list). Hand-computed. Usage: node scripts/test-help-e4-userlist.mjs
import * as U from '../src/workspace/logic/userList.js';
import * as AC from '../src/workspace/logic/access.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? '  ok   ' : '  FAIL ') + m + (ok ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`)); if (!ok) fails++; };

const org = AC.newOrg('X'); org.users = [{ id: 'u1', name: 'Me', email: 'me@a.com', role: 'admin' }, { id: 'u2', name: 'Ann', email: '', role: 'planner' }];
console.log('add selected users to the global list');
let g = U.toGlobal([], org.users);
eq([g.list.length, g.added], [2, 2], 'both users go to the global list');
g = U.toGlobal(g.list, [{ name: 'Me', email: 'ME@a.com', role: 'viewer' }, { name: 'Bob', email: 'b@a.com', role: 'planner' }]);
eq([g.list.length, g.added, g.list[0].role], [3, 1, 'viewer'], 'same e-mail is the same user (updated, not doubled); Bob is new');
eq(U.normalize([{ name: ' ', email: 'x@y.com' }, { name: 'Ann' }, { name: 'ann' }]).length, 1, 'blank names dropped, same name once');

console.log('add users from the global list');
let r = U.fromGlobal(org, g.list, 'u1', AC.ROLES);
eq([r.ok, r.added, r.org.users.map(u => u.id + ':' + u.name + ':' + u.role)], [true, 1, ['u1:Me:admin', 'u2:Ann:planner', 'u3:Bob:planner']], 'only Bob is new; ids continue; his role is kept when valid');
eq(r.org.audit.length, 1, 'one audit row');
r = U.fromGlobal(org, [{ name: 'Zed', role: 'boss' }], 'u1', AC.ROLES);
eq(r.org.users[2].role, 'viewer', 'an unknown role becomes viewer');
eq(U.fromGlobal(org, g.list, 'u2', AC.ROLES).status, 403, 'a planner cannot change the list');
eq(U.fromGlobal(org, [{ name: 'Ann' }], 'u1', AC.ROLES).org === org, true, 'nothing new: org unchanged');

console.log('persistence');
let kept = null; globalThis.localStorage = { getItem: () => kept, setItem: (k, v) => { kept = v; } };
U.save(g.list); eq(U.load().length, 3, 'save then load');
kept = '{bad'; eq(U.load(), [], 'broken storage: empty list');
console.log(fails ? `\n${fails} FAILED` : '\nall ok'); process.exit(fails ? 1 : 0);
