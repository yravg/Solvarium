// PlanLab PRD wave 5 (pl5-collab), COL-001: two editors in one schedule. The API server over real HTTP on a throwaway in-memory database,
// driven through the editor's own save path (projects/remoteStorage.js) and merge (projects/merge3.js).
// Usage: npm run test:pl5-collab
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { mergeEdits as serverMergeEdits } from '../../server/collab.mjs';
import { openRemoteStorage } from '../src/projects/remoteStorage.js';
import { mergeEdits, merge3, mergeText } from '../src/projects/merge3.js';
import { blankProject, serializeProject } from '../src/projects/store.js';
import * as E from '../src/engine/engine.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const tick = () => new Promise(r => setTimeout(r, 5)); // the revision is a millisecond timestamp

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, collab: { pingMs: 60 } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const bearer = (session) => (session ? { authorization: 'Bearer ' + session } : {});
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...bearer(session) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  return (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] })).cookie) || [])[1];
};
const as = (session) => (u, init = {}) => fetch(base + u, { ...init, headers: { ...(init.headers || {}), ...bearer(session) } });

// a version payload as the project store writes it (store.js putPayload): the project is a JSON text inside the record
const payload = (edit) => { const p = blankProject(E); edit(p, (id) => p.activities.find(a => a.id === id)); return JSON.stringify({ schema: 3, project: serializeProject(p), startDate: '2024-07-15' }); };
const projectOf = (text) => JSON.parse(JSON.parse(text).project);
const actOf = (text, id) => projectOf(text).activities.find(a => a.id === id);

try {
  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, ed);
  const stored = async (kind, id) => (await call('GET', `/api/orgs/${A}/records/${kind}/${id}`, null, ana)).body.data;

  console.log('COL-001 the merge: field by field, three ways');
  {
    ok(serverMergeEdits === mergeEdits, 'the server and the editor share one mergeEdits');
    const b = { name: 'P', activities: [{ id: 'A1', name: 'Start', dur: 0 }, { id: 'A2', name: 'Work', dur: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }] }] };
    const cp = (f) => { const x = JSON.parse(JSON.stringify(b)); f(x); return x; };
    const r1 = merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities[0].name = 'Go'; x.name = 'Q'; }));
    eq([r1.value.activities[1].dur, r1.value.activities[0].name, r1.value.name, r1.conflicts], [8, 'Go', 'Q', []], 'two activities and a project field: both edits are in the result');
    eq([r1.mine, r1.theirs.sort()], [['activities/A2/dur'], ['activities/A1/name', 'name']], 'it says which fields came from whom');
    const r2 = merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities[1].name = 'Dig'; x.activities[1].preds[0].lag = 2; }));
    eq([r2.value.activities[1], r2.conflicts.length], [{ id: 'A2', name: 'Dig', dur: 8, preds: [{ id: 'A1', type: 'FS', lag: 2 }] }, 0], 'one activity, different fields (and a lag of one of its links): merged');
    const r3 = merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities[1].dur = 9; }));
    eq([r3.conflicts, r3.value.activities[1].dur], [[{ path: 'activities/A2/dur', base: 5, mine: 8, theirs: 9 }], 9], 'the same field with two values is a conflict; their value stays until the planner picks');
    eq([merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities[1].dur = 9; }), { 'activities/A2/dur': 'mine' }).value.activities[1].dur,
      merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities[1].dur = 9; }), { 'activities/A2/dur': 'theirs' }).conflicts.length], [8, 0], 'a pick settles it: keep mine, or take theirs');
    eq(merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities[1].dur = 8; })).conflicts, [], 'the same edit on both sides is no conflict');
    const r4 = merge3(b, cp(x => { x.activities.push({ id: 'A3', name: 'Mine', dur: 1 }); }), cp(x => { x.activities.push({ id: 'A4', name: 'Theirs', dur: 2 }); x.activities.shift(); }));
    eq([r4.value.activities.map(a => a.id), r4.conflicts.length], [['A2', 'A4', 'A3'], 0], 'an added activity on each side and a removed one: all three are kept');
    const r5 = merge3(b, cp(x => { x.activities[1].dur = 8; }), cp(x => { x.activities.pop(); }));
    eq([r5.conflicts.map(c => c.path), r5.value.activities.length], [['activities/A2'], 1], 'deleted by one, edited by the other: a conflict on the activity, never a silent delete or a silent return');
    const rows = { next: 3, rows: [{ id: 1, t: 'a' }, { id: 2, t: 'b' }] }, r6 = merge3(rows, { next: 4, rows: [...rows.rows, { id: 3, t: 'mine' }] }, { next: 5, rows: [...rows.rows, { id: 3, t: 'theirs' }, { id: 4, t: 'x' }] });
    eq([r6.conflicts.map(c => c.path), r6.value.next, r6.value.rows.map(r => r.t)], [['rows/3'], 5, ['a', 'b', 'theirs', 'x']], 'two new rows under the same counter number are one conflict for the whole row; the counter takes the higher');
    eq([merge3({ log: [1, 2] }, { log: [1, 2, 3] }, { log: [1, 2, 4] }).value.log, merge3({ log: [1, 2] }, { log: [2, 3] }, { log: [1, 2, 4] }).value.log], [[1, 2, 4, 3], [1, 2, 4, 3]], 'two logs that only grew at the end keep both tails (the audit list of the index)');
    eq(merge3({ week: [1, 1, 0] }, { week: [1, 0, 0] }, { week: [0, 1, 0] }).conflicts.map(c => c.path), ['week'], 'any other list changed on both sides is a conflict, never a guess');
    const t = mergeText('one', 'mine', 'theirs');
    eq([t.text, t.conflicts.map(c => c.path)], ['theirs', ['']], 'a record that is not JSON cannot be merged: the whole record is the conflict');
  }

  console.log('COL-001 two editors save over HTTP: different activities and fields merge, both edits are stored');
  const V = 'airl.projects.v1.p.7';
  const s1 = await openRemoteStorage({ org: A, fetchImpl: as(ana) });
  s1.setItem(V, payload(() => {})); await s1.flush();
  const s2 = await openRemoteStorage({ org: A, fetchImpl: as(ed) });
  {
    await tick(); s1.setItem(V, payload((p, a) => { a('A2').dur = 8; })); await s1.flush();
    await tick(); s2.setItem(V, payload((p, a) => { a('A3').name = 'Handover'; })); await s2.flush();
    const now = await stored('version', '7');
    eq([actOf(now, 'A2').dur, actOf(now, 'A3').name], [8, 'Handover'], 'the second editor saved on an old revision: the stored version has her duration and his name');
    eq([s2.takeRefusal(), s2.errors.length, s2.getItem(V) === now], [null, 0, true], 'nothing was refused, and his copy is the merged one');
    const note = s2.takeNotice();
    eq([note && note.key, note && note.mine, note && note.theirs], [V, ['project/activities/A3/name'], ['project/activities/A2/dur']], 'he is told what was merged: his field, and the field a colleague changed');
    eq(s2.takeNotice(), null, 'once');
    await tick(); s1.setItem(V, payload((p, a) => { a('A2').dur = 8; a('A2').name = 'Dig'; })); await s1.flush();
    const next = await stored('version', '7');
    eq([actOf(next, 'A2').name, actOf(next, 'A2').dur, actOf(next, 'A3').name, s1.takeRefusal()], ['Dig', 8, 'Handover', null], 'the first editor, now the stale one, changes another field of the same activity: merged again, his name is kept');
    eq((s1.takeNotice() || {}).theirs, ['project/activities/A3/name'], 'and she is told about his change');
  }

  console.log('COL-001 the same field on both sides: nothing is saved, the planner picks per field');
  {
    const s3 = await openRemoteStorage({ org: A, fetchImpl: as(ed) }), was = await stored('version', '7');
    await tick(); s1.setItem(V, payload((p, a) => { a('A2').dur = 10; a('A2').name = 'Dig'; a('A3').name = 'Handover'; p.name = 'Tower'; })); await s1.flush();
    const hers = await stored('version', '7');
    await tick(); s3.setItem(V, payload((p, a) => { a('A2').dur = 12; a('A2').name = 'Dig'; a('A3').name = 'Handover'; a('A1').name = 'Kick-off'; })); await s3.flush();
    const r = s3.takeRefusal();
    eq([r && r.code, r && r.key, r && r.conflicts], ['conflict', V, [{ path: 'project/activities/A2/dur', base: 8, mine: 12, theirs: 10 }]], 'the refusal lists the field with the three values');
    ok(r && /same field/i.test(r.message) && /Team/.test(r.message), 'and says where to choose: ' + (r && r.message));
    eq([await stored('version', '7') === hers, was !== hers, s3.getItem(V) === hers], [true, true, true], 'nothing was overwritten: the stored version is still hers, and his copy shows it');
    eq(s3.conflicts().map(c => [c.key, c.conflicts.map(x => x.path)]), [[V, ['project/activities/A2/dur']]], 'the open conflict is listed until it is settled');
    eq((await s3.resolve(V, {})).map(c => c.path), ['project/activities/A2/dur'], 'settling without a pick for the field changes nothing');
    eq(await stored('version', '7') === hers, true, 'still hers');
    eq(await s3.resolve(V, { 'project/activities/A2/dur': 'mine' }), [], 'keep mine for that field');
    const now = await stored('version', '7');
    eq([actOf(now, 'A2').dur, actOf(now, 'A1').name, projectOf(now).name, s3.conflicts(), s3.getItem(V) === now], [12, 'Kick-off', 'Tower', [], true], 'saved: his duration, his other edit, and her project name, none of them lost');
    // the other choice
    await tick(); s1.setItem(V, payload((p, a) => { a('A2').dur = 20; })); await s1.flush();
    eq((s1.takeRefusal() || {}).conflicts.map(c => c.path), ['project/activities/A2/dur'], 'she is told in turn, only about the field both changed');
    eq(await s1.resolve(V, { 'project/activities/A2/dur': 'theirs' }), [], 'take theirs');
    eq([actOf(await stored('version', '7'), 'A2').dur, actOf(s1.getItem(V), 'A2').dur, s1.conflicts()], [12, 12, []], 'his value stays, on the server and in her copy');
  }

  console.log('COL-001 a third save lands while the merge is on its way: merged again, never written over');
  {
    let puts = 0;
    const racing = async (u, init = {}) => {
      if (init.method === 'PUT' && /version\/7$/.test(u) && puts++ < 2) { // a colleague saves just before each of his first two requests
        const cur = (await call('GET', `/api/orgs/${A}/records/version/7`, null, ana)).body, p = JSON.parse(cur.data), q = JSON.parse(p.project);
        q.deadlineWd = (q.deadlineWd || 0) + 10; p.project = JSON.stringify(q);
        await tick(); await call('PUT', `/api/orgs/${A}/records/version/7`, { data: JSON.stringify(p), base: cur.updatedAt }, ana); await tick();
      }
      return as(ed)(u, init);
    };
    const s4 = await openRemoteStorage({ org: A, fetchImpl: racing }), mine = JSON.parse(s4.getItem(V)), q = JSON.parse(mine.project);
    q.penaltyPerDay = 500; mine.project = JSON.stringify(q);
    s4.setItem(V, JSON.stringify(mine)); await s4.flush();
    const now = projectOf(await stored('version', '7'));
    eq([now.deadlineWd, now.penaltyPerDay, s4.takeRefusal(), puts], [20, 500, null, 3], 'two saves by a colleague in between: both are in the stored version with his field, after three requests');
  }

  console.log('COL-001 the records of a version (tags, scenarios, set-up) merge the same way; what cannot be merged is refused as before');
  {
    const R = 'airl.projects.v1.r.7', blob = (f) => { const x = { tags: { carry: true, next: 2, rows: [{ id: 1, act: 'A2', tag: 'weather' }] }, setup: { carry: false, next: 1, rows: [] } }; f(x); return JSON.stringify(x); };
    s1.setItem(R, blob(() => {})); await s1.flush();
    const s5 = await openRemoteStorage({ org: A, fetchImpl: as(ed) });
    await tick(); s1.setItem(R, blob(x => { x.tags.rows[0].tag = 'access'; })); await s1.flush();
    await tick(); s5.setItem(R, blob(x => { x.setup.rows.push({ id: 1, crane: 2 }); x.setup.next = 2; })); await s5.flush();
    const now = JSON.parse(await stored('scenario', '7'));
    eq([now.tags.rows[0].tag, now.setup.rows, now.setup.next, s5.takeRefusal()], ['access', [{ id: 1, crane: 2 }], 2, null], 'her tag change and his set-up row are both stored');
    const N = 'airl.projects.v1.p.8';
    await tick(); s1.setItem(N, payload(() => {})); await s1.flush();
    await tick(); s5.setItem(N, payload((p) => { p.name = 'Another'; })); await s5.flush();
    const r = s5.takeRefusal();
    eq([r && r.code, r && r.conflicts, s5.getItem(N) === await stored('version', '8'), s5.conflicts()], ['conflict', undefined, true, []], 'two editors create a version under the same number: two different versions are never mixed, the second is refused whole');
    ok(r && /someone else/i.test(r.message), 'with the sentence the planner already knows: ' + (r && r.message));
    eq([s1.errors.length, s2.errors.length], [0, 0], 'a merged save is not an error');
  }
} catch (err) { console.error(err); fails++; }

srv.closeAllConnections(); srv.close();
console.log(fails ? `\n${fails} of ${n} checks FAILED` : `\npl5-collab: ${n} checks passed`);
process.exit(fails ? 1 : 0);
