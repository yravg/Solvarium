// Reports area: F46 plan limits in the projects store, F41 demo inputs, F34–F36 portfolio,
// F37 report pack, F38 narrative + trace. Usage: node scripts/test-analysis-reports.mjs
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { weekStart, nextReset, planStatus } from '../src/analysis/reports/plan.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = async (fn, re, m) => { try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' → ' + e.message); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const T = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

console.log('F46 week');
ok(weekStart(T(2024, 10, 15, 10, 20)) === T(2024, 10, 14), 'Tue 15/10/2024 → week of Mon 14/10 00:00');
ok(weekStart(T(2024, 10, 20, 23, 59)) === T(2024, 10, 14), 'Sun 20/10 23:59 still week of 14/10');
ok(weekStart(T(2024, 10, 21, 0, 0)) === T(2024, 10, 21), 'Mon 21/10 00:00 starts a new week');
ok(nextReset(T(2024, 10, 15, 10)) === T(2024, 10, 21), 'next reset Mon 21/10 00:00');

console.log('F46 store');
let clock = T(2024, 10, 14, 9, 0);
const api = createStore({ E, storage: mem(), plan: 'free', clock: () => clock, user: 'planner' });
const proj = () => E.datasets.construction();
const riv = await api.createProject({ project: proj(), code: 'RIV30', name: 'Riverside · 30', identity: { short: 'RIV30', db: 'demo-p6-db' } });
const hbw = await api.createProject({ project: proj(), code: 'HBW12', name: 'Harbour Works · 12', identity: { short: 'HBW12', db: 'demo-p6-db' } });
ok(api.planStatus().used === 2 && api.planStatus().free === 0, 'two active projects fill the free plan');
await throws(() => api.createProject({ project: proj(), code: 'QWL40', name: 'Quay Wall · 40', identity: { short: 'QWL40', db: 'demo-p6-db' } }),
  /Free plan: 2 active projects\. Archive one \(2 archives left this week\) or upgrade/, 'third import refused, message offers archive or upgrade');
ok((await api.projects()).length === 2, 'refused import stored nothing');
const rev = await api.createProject({ project: proj(), name: 'Riverside · 30', identity: { short: 'riv30', db: 'DEMO-P6-DB' }, cutoff_date: '2024-10-15' });
ok(rev.id === riv.id && rev.cutoffs.length === 2 && (await api.projects()).length === 2, 'new revision of an existing identity imports with two active projects, no slot used');
await throws(() => api.createProject({ from_template: 'blank' }), /Free plan/, 'a blank new project also needs a slot');

console.log('F46 archive limit');
await api.archiveProject(hbw.id);
ok(api.planStatus().free === 1 && api.planStatus().archivesLeft === 1, 'archive frees a slot · 1 archive left');
await throws(() => api.saveVersion(hbw.cutoffs[0].id, {}), /archived and read-only/, 'archived project is read-only');
await throws(() => api.createProject({ project: proj(), name: 'Harbour', identity: { short: 'HBW12', db: 'demo-p6-db' } }), /archived/, 'revision of an archived project is refused');
// two imports at the same moment with one free slot → exactly one new project
const race = await Promise.allSettled([
  api.createProject({ project: proj(), code: 'AAA', identity: { short: 'AAA', db: 'x' } }),
  api.createProject({ project: proj(), code: 'BBB', identity: { short: 'BBB', db: 'x' } }),
]);
ok(race.filter(r => r.status === 'fulfilled').length === 1 && (await api.projects()).filter(p => !p.archived_at).length === 2, 'two simultaneous imports, one slot → exactly one new project');
const won = (await api.projects()).find(p => p.code === 'AAA' || p.code === 'BBB');
await throws(() => api.unarchiveProject(hbw.id), /no free slot/, 'un-archive needs a free slot');
await api.archiveProject(won.id);
ok(api.planStatus().archivesLeft === 0, 'second archive this week uses the last one');
await throws(() => api.archiveProject(riv.id), /Archive limit: 2 per calendar week\. Resets Mon 21\/10\/2024 00:00/, 'third archive in one week refused with the reset time');
clock = T(2024, 10, 21, 0, 0);
ok(api.planStatus().archivesLeft === 2, 'Monday 00:00 resets the counter');
await api.archiveProject(riv.id);
ok(api.planStatus().used === 0, 'archive allowed again after the reset');

console.log('F46 audit + downgrade');
const aud = api.audit().filter(a => a.result);
ok(aud.some(a => a.action === 'import' && a.result === 'refuse' && a.user === 'planner' && a.at), 'refusals are audited with user and time');
ok(aud.some(a => a.action === 'archive' && a.result === 'allow') && aud.some(a => a.action === 'unarchive' && a.result === 'refuse'), 'archive allow and un-archive refuse audited');
const st = planStatus([{ id: 1, kind: 'my' }, { id: 2, kind: 'my' }, { id: 3, kind: 'my' }], [], clock);
ok(st.readOnlyIds.length === 1 && st.readOnlyIds[0] === 3, 'after a downgrade the project beyond the limit is read-only, not deleted');
const local = createStore({ E, storage: mem() });
for (let i = 0; i < 3; i++) await local.createProject({ from_template: 'blank' });
ok((await local.projects()).length === 3 && local.planStatus().enforced === false, 'local / offline store has no limits');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
