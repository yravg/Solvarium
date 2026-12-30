// PlanLab PRD wave 5 (pl5-collab), COL-001: two editors in one schedule. The API server over real HTTP on a throwaway in-memory database,
// driven through the editor's own save path (projects/remoteStorage.js) and merge (projects/merge3.js).
// Usage: npm run test:pl5-collab
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { mergeEdits as serverMergeEdits } from '../../server/collab.mjs';
import { openRemoteStorage } from '../src/projects/remoteStorage.ts';
import { mergeEdits, merge3, mergeText } from '../src/projects/merge3.ts';
import { blankProject, serializeProject } from '../src/projects/store.ts';
import { startLive } from '../src/projects/live.ts';
import { liveChannel, LIVE_EVENTS } from '../src/workspace/logic/collab.ts';
import * as E from '../src/engine/engine.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const tick = () => new Promise(r => setTimeout(r, 5)); // the revision is a millisecond timestamp
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(5)) { const v = await fn(); if (v) return v; } return (await fn()) || null; };
const quiet = () => sleep(150); // long enough for a change that should NOT come to have come

const mailer = memoryMailer();
const db = await openTestDb();
let fixedNow;
const srv = createServer(createApp({ db, mailer, now: () => fixedNow ?? Date.now(), collab: { pingMs: 60 } }));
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
// EventSource as the browser gives it (onopen, onerror, addEventListener, close, reconnect), for one session: the stand-in of test-pl4-io-server.mjs
const eventSourceOf = (session) => class {
  constructor(url) { this.readyState = 0; this.on = {}; this.ac = new AbortController(); this.run(url); }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  close() { this.readyState = 2; this.ac.abort(); }
  async run(url) {
    while (this.readyState !== 2) {
      try {
        const res = await fetch(base + url, { headers: bearer(session), signal: this.ac.signal });
        if (res.status !== 200) { this.readyState = 2; if (this.onerror) this.onerror({}); return; }
        this.readyState = 1; if (this.onopen) this.onopen({});
        const dec = new TextDecoder(); let buf = '';
        for await (const chunk of res.body) {
          buf += dec.decode(chunk, { stream: true });
          for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) { const b = buf.slice(0, i), ev = /^event: (.*)$/m.exec(b), d = /^data: (.*)$/m.exec(b); if (ev && d) (this.on[ev[1]] || []).forEach(f => f({ data: d[1] })); }
        }
      } catch { /* dropped */ }
      if (this.readyState === 2) return;
      this.readyState = 0; if (this.onerror) this.onerror({});
      await sleep(30);
    }
  }
};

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
    const live = (...r) => ({ rows: r });
    eq(merge3(live(), live({ id: 'A2', gone: true }), live({ id: 'A2', name: 'Dig', dur: 9 })).conflicts.map(c => [c.path, c.mine.gone, c.theirs.dur]), [['rows/A2', true, 9]], 'a row marked gone on one side and changed on the other is one conflict for the row');
    eq(merge3(live(), live({ id: 'A9', added: true, name: 'Mine' }), live({ id: 'A9', added: true, name: 'Theirs' })).conflicts.map(c => c.path), ['rows/A9'], 'so are two new rows that took the same code');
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

  // ---------------------------------------------------------------- live apply (projects/live.js)
  // The App is a stand-in with the members live.js uses: the open project, the open version, wsCommit (the one way a schedule changes: an
  // undo step, then componentDidUpdate -> sync) and the toast. Storage, stream and server are the real ones.
  const stub = () => {
    const app = { E, project: blankProject(E), _custom: { proj: { id: 1, cutoffId: 21, code: 'RIV-1', label: 'Update 1' } }, state: { editRev: 0, draft: null, datasetKey: 'custom' }, undo: [], toasts: [],
      wsCommit(next, label) { const cpm = E.solveCPM(next); if (!cpm.ok) return { ok: false, error: cpm.error }; app.undo.push({ label, project: app.project }); app.project = next; app.state.editRev++; queueMicrotask(() => app._live.sync()); return { ok: true, cpm }; },
      toastUndo(t) { app.toasts.push(t); } };
    return app;
  };
  const join = async (session, opts = {}) => {
    const app = stub(); app.st = await openRemoteStorage({ org: A, fetchImpl: as(session) });
    app._live = startLive(app, app.st, { fetchImpl: as(session), EventSourceImpl: eventSourceOf(session), ...opts }); app._live.sync();
    return app;
  };
  const edit = (app, f) => { const p = { ...app.project, activities: app.project.activities.map(x => ({ ...x })) }; f((id) => p.activities.find(x => x.id === id), p); app.project = p; app.state.editRev++; app._live.sync(); };
  const act = (app, id) => app.project.activities.find(x => x.id === id);
  const shape = (app) => JSON.stringify([...app.project.activities].sort((x, y) => (x.id < y.id ? -1 : 1)));
  const L = 'airl.projects.v1.l.21', here = async () => ((await call('GET', `/api/orgs/${A}/presence?project=RIV-1`, null, ana)).body.present || []).map(x => x.name).sort();

  console.log('COL-001 live: an edit reaches the colleague who has the same version open, with no reload');
  const a = await join(ana), b = await join(ed);
  {
    eq(await until(async () => { const h = await here(); return h.length === 2 && h; }), ['ana', 'ed'], 'presence: both are listed on the schedule while they have it open, with no Team panel and no heartbeat');
    edit(a, g => { g('A2').dur = 8; });
    ok(await until(() => act(b, 'A2').dur === 8), 'she changes a duration: his open schedule has it');
    eq([b.undo.length, /ana/.test(b.undo[0].label), a.undo.length, b.st.errors, a.st.errors], [1, true, 0, [], []], 'on his side it is one undo step named after her; her own edit is not applied to her twice');
    eq(JSON.parse(await stored('scenario', 'live.21')).rows.map(r => [r.id, r.dur]), [['A2', 8]], 'what travels is the changed activity, kept on the server beside the stored version (which is not rewritten)');
    edit(a, g => { g('A2').name = 'Dig'; }); edit(b, g => { g('A3').name = 'Handover'; });
    ok(await until(() => shape(a) === shape(b) && act(a, 'A3').name === 'Handover' && act(b, 'A2').name === 'Dig'), 'both type at once, in different activities: each sees the other\'s change and keeps their own');
    const readRevision = async () => (await call('GET', `/api/orgs/${A}/records/scenario/live.21`, null, ana)).body.updatedAt;
    const revision = await readRevision();
    fixedNow = Date.parse(revision);
    try {
      edit(a, g => { g('A2').name = 'Excavate'; }); edit(b, g => { g('A2').dur = 9; });
      ok(await until(() => shape(a) === shape(b) && act(a, 'A2').dur === 9 && act(b, 'A2').name === 'Excavate'), 'at once in one activity, different fields: merged on both sides');
      ok(Date.parse(await readRevision()) >= fixedNow + 2, 'the two saves advance the same record revision even when the clock is frozen');
    } finally {
      fixedNow = undefined;
    }
    eq([a._live.conflicts(), b._live.conflicts(), a.toasts.length + b.toasts.length], [[], [], 0], 'no conflict and no warning for any of that');
  }

  console.log('COL-001 live: the same field at once is a conflict for the one who came second; nothing is overwritten on either side');
  {
    const clash = async (fa, fb) => { edit(a, fa); edit(b, fb); await until(() => a._live.conflicts().length + b._live.conflicts().length === 1); await quiet(); return a._live.conflicts().length ? [a, b] : [b, a]; };
    let [second, first] = await clash(g => { g('A2').dur = 10; }, g => { g('A2').dur = 12; });
    const mine = act(second, 'A2').dur, theirs = act(first, 'A2').dur;
    eq([[mine, theirs].sort(), second._live.conflicts().map(c => [c.key, c.conflicts.map(x => [x.path, x.base, x.mine, x.theirs])])], [[10, 12], [[L, [['rows/A2/dur', 9, mine, theirs]]]]], 'the second one keeps their value on screen and has the field listed with the three values');
    eq([JSON.parse(await stored('scenario', 'live.21')).rows.find(r => r.id === 'A2').dur, act(first, 'A2').dur, second.toasts.length, /Team/.test(second.toasts[0])], [theirs, theirs, 1, true], 'the first one\'s value is the shared one and stays; the second is told once where to choose');
    edit(second, g => { g('A1').name = 'Kick-off'; }); await quiet();
    eq([act(first, 'A1').name, second._live.conflicts().length, second.toasts.length], ['Start', 1, 1], 'while it is open the second one\'s further edits wait with it (not shared, not lost, no second warning)');
    eq(await second._live.resolve(L, { 'rows/A2/dur': 'mine' }), [], 'keep mine');
    ok(await until(() => act(first, 'A2').dur === mine && act(first, 'A1').name === 'Kick-off'), 'the colleague gets the kept value and the edits that waited');
    eq([second._live.conflicts(), act(second, 'A2').dur, shape(a) === shape(b)], [[], mine, true], 'and the two schedules are the same again');
    [second, first] = await clash(g => { g('A2').dur = 20; }, g => { g('A2').dur = 30; });
    const kept = act(first, 'A2').dur, n = second.undo.length;
    eq(await second._live.resolve(L, { 'rows/A2/dur': 'theirs' }), [], 'take theirs');
    ok(await until(() => act(second, 'A2').dur === kept), 'the second one\'s schedule takes the colleague\'s value');
    eq([second.undo.length, act(first, 'A2').dur, shape(a) === shape(b)], [n + 1, kept, true], 'as one undo step; the colleague\'s schedule did not move');
  }

  console.log('COL-001 live: added and removed activities, undo, an open edit form, a new joiner, Save version, no event stream');
  {
    edit(a, (g, p) => { p.activities.push({ id: 'A4', name: 'Extra', dur: 2, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {}, crash: null, cal: 'wd5' }); });
    edit(b, (g, p) => { p.activities = p.activities.filter(x => x.id !== 'A3'); });
    ok(await until(() => shape(a) === shape(b) && !!act(b, 'A4') && !act(a, 'A3')), 'she adds an activity while he removes another: both schedules have the new one and not the removed one');
    edit(a, g => { g('A4').name = 'Extra shift'; }); edit(b, (g, p) => { p.activities = p.activities.filter(x => x.id !== 'A4'); });
    const second = await until(() => [a, b].find(x => x._live.conflicts().length));
    eq(second && second._live.conflicts()[0].conflicts.map(c => c.path), ['rows/A4'], 'removed by one and edited by the other at once: one conflict for the activity, it is neither removed nor brought back silently');
    await second._live.resolve(L, { 'rows/A4': 'theirs' });
    ok(await until(() => shape(a) === shape(b) && !a._live.conflicts().length && !b._live.conflicts().length), 'settled: the two schedules agree');

    const before = a.project;
    edit(a, g => { g('A2').dur = 15; }); ok(await until(() => act(b, 'A2').dur === 15), 'she edits');
    a.project = before; a.state.editRev++; a._live.sync(); // Undo in the app: the earlier project comes back and editRev moves
    ok(await until(() => shape(a) === shape(b) && act(b, 'A2').dur !== 15), 'and undoes: the colleague follows the undo');

    b.state.draft = { open: true }; const steps = b.undo.length;
    edit(a, g => { g('A2').name = 'Held'; }); await quiet();
    eq([act(b, 'A2').name === 'Held', b.undo.length], [false, steps], 'he has an edit form open: her change waits (applying it would discard his form)');
    b.state.draft = null; b.state.editRev++; b._live.sync();
    ok(await until(() => act(b, 'A2').name === 'Held'), 'the form closes: the change is applied');

    const c = await join(ana);
    ok(await until(() => shape(c) === shape(a)), 'someone opens the version later (or reloads): the shared edits since it was saved are applied on top of it');
    eq([c.undo.length, c.st.errors], [1, []], 'as one undo step');

    const d = await join(ed, { EventSourceImpl: null, pollMs: 30 });
    ok(await until(async () => (await here()).includes('ed')), 'a browser without the event stream says it is here with a heartbeat');
    await until(() => shape(d) === shape(b));
    edit(b, g => { g('A2').name = 'Polled'; });
    ok(await until(() => act(d, 'A2').name === 'Polled' && act(c, 'A2').name === 'Polled'), 'a browser without the event stream gets the change by polling; the one with the stream gets it pushed');

    const frozen = shape(b), told = b.toasts.length, old = async () => JSON.parse(await stored('scenario', 'live.21'));
    a._custom.proj.cutoffId = 22; a._live.sync(); // Save version: her working schedule is now version 22
    ok(await until(async () => (await old()).moved === 22 && !(await old()).rows.length), 'Save version: the shared edits are in the new version now, so the old version\'s are emptied and marked as moved');
    edit(a, g => { g('A2').dur = 99; }); await until(async () => (await call('GET', `/api/orgs/${A}/records/scenario/live.22`, null, ana)).status === 200); await quiet();
    eq([shape(b) === frozen, JSON.parse(await stored('scenario', 'live.22')).rows.map(r => [r.id, r.dur])], [true, [['A2', 99]]], 'her edits now belong to the new version: the screen of the colleague still on the old one stays as it was');
    eq([b.toasts.length - told, /new version/.test(b.toasts[told])], [1, true], 'and he is told once that she saved a new version');
    edit(b, g => { g('A2').name = 'Late'; }); await quiet();
    eq((await old()).rows, [], 'what he edits on the old version after that stays on his screen and is not shared');
    const e = await join(ana); await quiet();
    eq([e.undo.length, shape(e) === shape(stub())], [0, true], 'the old version opens as it was stored: a saved version is not changed by the edits that went into the next one');
    e._live.stop();
    for (const x of [a, b, c, d]) x._live.stop();
    ok(await until(async () => !(await here()).includes('ana')), 'closing the schedule closes the stream: she is not listed any more');
  }

  console.log('COL-001 stream: a change of the organisation that is not a record save is announced too (server/index.mjs, one place)');
  {
    const got = [], ch = liveChannel({ url: `/api/orgs/${A}/stream`, EventSourceImpl: eventSourceOf(ed), poll: () => {}, pollMs: 60000, on: (t, d) => got.push([t, d]) });
    await until(() => got.some(g => g[0] === 'hello'));
    const areas = () => got.filter(g => g[0] === 'change').map(g => g[1].area + ' by ' + g[1].by);
    const bo = await signIn('bo@example.com');
    await call('POST', `/api/orgs/${A}/access-requests`, { role: 'viewer', note: 'please' }, bo);
    ok(await until(() => areas().includes('access-requests by bo')), 'someone asks for access: the members\' streams say so (the owner\'s request list reloads itself)');
    const edId = (await call('GET', `/api/orgs/${A}/members`, null, ana)).body.find(m => /^ed@/.test(m.email)).id;
    await call('PUT', `/api/orgs/${A}/members/${edId}`, { role: 'editor' }, ana);
    ok(await until(() => areas().includes('members by ana')), 'an owner sets a role: announced');
    const plan = await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'LIVE-9' }, name: 'Live nine' }, ana);
    ok(await until(() => areas().includes('plan by ana')), 'a project takes a plan slot (import, archive, un-archive): announced (HTTP ' + plan.status + ')');
    const n0 = got.length;
    await call('PUT', `/api/orgs/${A}/members/${edId}`, { role: 'emperor' }, ana); await call('POST', `/api/orgs/${A}/engine/run`, {}, ana);
    await call('PUT', `/api/orgs/${A}/records/setting/x`, { data: '1' }, ana);
    await until(() => got.length > n0); await quiet();
    eq(got.slice(n0).map(g => g[0]), ['record'], 'a refused write and a calculation announce nothing; a record save keeps its own event and gets no second one');
    eq(LIVE_EVENTS.includes('change'), true, 'the page listens for it');
    ch.close();
  }
} catch (err) { console.error(err); fails++; }

srv.closeAllConnections(); srv.close();
console.log(fails ? `\n${fails} of ${n} checks FAILED` : `\npl5-collab: ${n} checks passed`);
process.exit(fails ? 1 : 0);
