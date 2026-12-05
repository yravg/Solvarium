// F206 Skills, the Node reference (server/skills.mjs) on its own: prefs, own skills, who sees what. The Rust twin
// (engine-rs/crates/solvarium-server/src/routes/skills.rs) gets the same steps in app/scripts/server-rs/15-skills.mjs.
// Runs on SQLite in memory, or on DATABASE_URL=postgres://... (scratch schema).
import { openTestDb } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { createSkills, skillsRoutes, cleanPrefs as serverClean, BUILTIN_IDS, slugId } from '../../server/skills.mjs';
import * as S from '../src/workspace/logic/skillGroups.js';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const refused = async (p) => { try { await p; return null; } catch (e) { return [e.status, e.message]; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// the server copies equal the client rules
ok(same(BUILTIN_IDS, S.BUILTIN_IDS), 'server BUILTIN_IDS equal the agent presets');
ok(same(S.STARTER_GROUPS.map(g => g.key), ['health', 'whatif', 'paths', 'plan']), 'starter template keys the server accepts');
const messy = { mode: 'manual', off: ['dcma', 'dcma', 'BAD', 7], groups: [{ name: '  A ', ids: ['x', 'Y'], template: 'health' }, { name: 'a', ids: ['z'] }, { name: 'B', ids: [] }, 'x'],
  used: [{ id: 'dcma', at: '2026-12-01T00:00:00.000Z' }, { id: 'dcma', at: '2026-12-02T00:00:00.000Z' }, { id: 'x', at: 'yesterday' }], junk: 1 };
ok(same(serverClean(messy), S.cleanPrefs(messy)), 'server cleanPrefs equals the client cleanPrefs');
ok(same(serverClean(null), { mode: 'auto', off: [], groups: [], used: [] }), 'empty prefs: Auto mode');
ok(slugId('Crane check!') === S.slugId('Crane check!'), 'slugId twin');
ok(same(skillsRoutes({}).map(([m, re]) => m + ' ' + re.source), ['GET ^\\/api\\/skills$', 'PUT ^\\/api\\/skills$', 'POST ^\\/api\\/skills\\/own$',
  'PUT ^\\/api\\/skills\\/own\\/([a-z0-9][a-z0-9-]{0,59})$', 'DELETE ^\\/api\\/skills\\/own\\/([a-z0-9][a-z0-9-]{0,59})$']), 'route rows equal engine-rs routes.rs');

const db = await openTestDb();
await migrate(db);
const T0 = Date.parse('2026-12-05T00:00:00.000Z');
const sk = createSkills({ db, now: () => T0 });
const user = async (id) => { await db.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)', id, id + '@skills.test', id, '2026-01-01T00:00:00.000Z'); return { id }; };
const a = await user('ua'), b = await user('ub');

ok(same(await refused(sk.get(null)), [401, 'Sign in first.']), 'signed out: 401');
ok(same(await sk.get(a), { prefs: { mode: 'auto', off: [], groups: [], used: [] }, own: [] }), 'a new user: Auto, nothing switched off, no own skills');
ok(same(await refused(sk.putPrefs(a, [1])), [400, 'Send the settings as an object.']), 'prefs must be an object');
ok(same((await sk.putPrefs(a, { mode: 'manual', off: ['delay'] })).prefs, { mode: 'manual', off: ['delay'], groups: [], used: [] }), 'prefs saved');
ok((await sk.putPrefs(a, { mode: 'auto', off: [] })).prefs.mode === 'auto' && (await sk.get(a)).prefs.mode === 'auto', 'prefs replaced (upsert)');
ok(same(await refused(sk.putPrefs(a, { groups: Array.from({ length: 30 }, (_, i) => ({ name: 'g' + i + 'x'.repeat(55), ids: Array.from({ length: 60 }, (_, j) => 'skill-' + j + '-' + 'y'.repeat(40)) })) })), [400, 'The settings are too large.']), 'prefs over 32000 bytes: 400');
ok((await sk.get(b)).prefs.off.length === 0, 'prefs are per user');

ok(same(await refused(sk.create(a, { name: '***', description: 'x' })), [400, 'Name the skill: 1 to 60 characters with a letter or digit.']), 'a name without letters: 400');
ok(same(await refused(sk.create(a, { name: 'Crane', description: ' ' })), [400, 'Say what the skill does: 1 to 300 characters.']), 'no description: 400');
ok(same(await refused(sk.create(a, { name: 'Crane', description: 'x', body: 'y'.repeat(8001) })), [400, 'The instructions may have at most 8000 characters.']), 'body too long: 400');
ok(same(await refused(sk.create(a, { name: 'DCMA', description: 'x' })), [409, 'A built-in skill already has this name.']), 'a built-in id: 409');
const made = await sk.create(a, { name: ' Crane check ', description: 'Check crane lifts', body: 'List crane lifts' });
ok(same(made, { id: 'crane-check', name: 'Crane check', description: 'Check crane lifts', body: 'List crane lifts', createdAt: '2026-12-05T00:00:00.000Z', updatedAt: '2026-12-05T00:00:00.000Z' }), 'create: the stored skill');
ok(same(await refused(sk.create(a, { name: 'crane CHECK', description: 'again' })), [409, 'You already have a skill with this name.']), 'the same id twice: 409');
ok((await sk.create(b, { name: 'Crane check', description: 'b own' })).id === 'crane-check', 'another user may use the same name');
ok((await sk.get(a)).own.length === 1 && (await sk.get(a)).own[0].description === 'Check crane lifts', 'own skills are per user');
ok(same(await refused(sk.update(a, 'nope', { name: 'x', description: 'y' })), [404, 'Not found.']), 'update an unknown id: 404');
const up = await sk.update(a, 'crane-check', { name: 'Crane lift check', description: 'Check lifts and wind', body: '' });
ok(up.id === 'crane-check' && up.name === 'Crane lift check' && up.body === '', 'update keeps the id');
ok(same(await refused(sk.remove(a, 'nope')), [404, 'Not found.']), 'delete an unknown id: 404');
ok(same(await sk.remove(a, 'crane-check'), { ok: true }) && (await sk.get(a)).own.length === 0 && (await sk.get(b)).own.length === 1, 'delete only your own');
for (let i = 0; i < 50; i++) await sk.create(a, { name: 'skill ' + i, description: 'd' });
ok(same(await refused(sk.create(a, { name: 'one more', description: 'd' })), [400, 'At most 50 own skills.']), 'at most 50 own skills');

const { contextSystem, checkContext } = await import('../../server/chat/context.mjs');
const sys = contextSystem({ skills: [{ name: 'Crane check', text: 'List every crane lift.' }, { name: 'Two', text: 'two' }, { name: 'Three', text: 'three' }] });
ok(sys.includes("--- PLANNER SKILLS (the planner's own instructions") && sys.includes('### Skill: Crane check\nList every crane lift.') && sys.includes('Two') && !sys.includes('Three'), 'context.skills: a hidden system block, at most 2 skills');
ok(!checkContext({ skills: 'x' }).ok && checkContext({ skills: 'x' }).message === 'context.skills must be a list.' && contextSystem({ skills: [{ name: 'E', text: '  ' }] }) === '', 'context.skills: not a list is refused; empty text adds nothing');
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
