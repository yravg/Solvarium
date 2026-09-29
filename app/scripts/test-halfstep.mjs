// test:halfstep — half-step analysis (F15, MIP 3.4; Hub T-33-08/T-33-10): progress-only and revision-only pairs,
// invalid pairs, the store create/list/get/delete calls with a storage-full error, and a reload round trip.
import * as E from '../src/engine/engine.js';
import { ok, done, riverside, rev, edit, mem } from './forensics-fixture.mjs';
import { createStore, serializeProject } from '../src/projects/store.js';
import * as HS from '../src/analysis/forensics/halfStep.js';

const b0 = riverside();
const first = b0.activities[0];
const prog = (q, A) => { q.dataDate = 25; Object.assign(A(first.id), { status: 'Complete', actStart: 0, actFinish: first.dur + 4 }); };
const U1 = rev('Update 1', edit(b0, (q) => { q.dataDate = 10; }));
const onlyProgress = rev('Update 2', edit(b0, prog));
const withPlan = rev('Update 2', edit(b0, (q, A) => { prog(q, A); A('A1200').dur += 3; A('A1270').preds.push({ id: 'A1220', type: 'FS', lag: 2 }); }));

console.log('progress-only pair');
{
  const h = HS.halfStep(U1, onlyProgress), pc = HS.planChanges(U1, onlyProgress, h.S);
  ok(h.rows.length > 0 && h.rows.every(r => r.revision === 0 && r.progress === r.total), 'revision effect 0, progress effect = total at every milestone');
  ok(pc.changes.length === 0, 'no plan changes');
}

console.log('revision-only pair');
{
  const A = rev('Update 1', edit(b0, prog)), B = rev('Update 2', edit(b0, (q, X) => { prog(q, X); X('A1250').dur += 3; }));
  const h = HS.halfStep(A, B), pc = HS.planChanges(A, B, h.S);
  ok(h.rows.every(r => r.progress === 0 && r.revision === r.total) && h.finish.revision > 0, `progress effect 0, revision effect = total (finish +${h.finish.revision} wd)`);
  ok(pc.changes.length === 1 && pc.changes[0].kind === 'duration' && pc.changes[0].id === 'A1250', 'one plan change: the A1250 duration');
}

console.log('mixed pair and repeatability');
{
  const h = HS.halfStep(U1, withPlan), again = HS.halfStep(U1, withPlan);
  ok(h.rows.every(r => r.progress + r.revision === r.total), 'progress + revision = total, to the day');
  ok(JSON.stringify(h.rows) === JSON.stringify(again.rows), 'running the same pair twice gives identical dates and figures');
  ok(serializeProject(U1.project) === serializeProject(rev('Update 1', edit(b0, (q) => { q.dataDate = 10; })).project), 'the Baseline update is unchanged');
}

console.log('invalid pairs');
{
  const codes = (a, b) => HS.validatePair(a, b).errors.map(e => e.code).join();
  ok(codes(onlyProgress, U1) === 'reversed' && HS.validatePair(onlyProgress, U1).errors[0].msg === 'Current data date (25 Jul 2024) is earlier than Baseline (9 Aug 2024)', 'reversed dates: exact message');
  ok(codes(U1, rev('Update 1b', edit(b0, (q) => { q.dataDate = 10; }))) === 'same-date', 'same data date');
  ok(codes({ ...U1, projectId: 1 }, { ...onlyProgress, projectId: 2 }) === 'project', 'different projects');
  ok(codes(U1, rev('X', edit(b0, (q) => { q.dataDate = 25; for (const a of q.activities) { a.id = 'X' + a.id; for (const p of a.preds) p.id = 'X' + p.id; } }))) === 'no-shared', 'no shared activity IDs');
  ok(HS.validatePair(U1, onlyProgress).ok, 'a valid pair passes');
}

console.log('store create / list / get / delete and reload');
{
  const st = mem(), S1 = createStore({ E, storage: st, fetchText: async () => '' });
  const p = await S1.createProject({ project: b0, cutoff_date: '2024-07-15', startDate: '2024-07-15' }), cid = p.cutoffs[0].id;
  const h = HS.halfStep(U1, withPlan), pc = HS.planChanges(U1, withPlan, h.S);
  const a = HS.saveHalfStep(S1, cid, HS.halfStepRecord(h, pc, { currentCid: cid, at: '2026-09-29T10:00:00Z' }));
  const b = HS.saveHalfStep(S1, cid, HS.halfStepRecord(h, pc, { currentCid: cid, at: '2026-09-29T11:00:00Z' }));
  ok(a.id !== b.id && HS.loadHalfSteps(S1, cid).map(r => r.id).join() === [b.id, a.id].join(), 'create returns a new id; list is newest first');
  const S2 = createStore({ E, storage: st, fetchText: async () => '' }); // a page reload: a new store on the same storage
  const back = HS.getHalfStep(S2, cid, a.id);
  ok(back && HS.halfStepRecordMd(back) === HS.halfStepMd(h, pc), 'reload round trip: get reopens the same results and report');
  ok(HS.getHalfStep(S2, cid, 999) === null, 'get of an unknown id is null');
  ok(HS.deleteHalfStep(S2, cid, a.id) === true && HS.loadHalfSteps(S2, cid).length === 1 && HS.deleteHalfStep(S2, cid, a.id) === false, 'delete removes one row; a second delete returns false');
  const full = { ...st, setItem(k, v) { if (k.includes('.r.')) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } st.setItem(k, v); } };
  const S3 = createStore({ E, storage: full, fetchText: async () => '' });
  let msg = '';
  try { HS.saveHalfStep(S3, cid, HS.halfStepRecord(h, pc, { currentCid: cid })); } catch (e) { msg = e.message; }
  ok(/^Storage is full/.test(msg) && HS.loadHalfSteps(S2, cid).length === 1, 'storage full: "' + msg.slice(0, 60) + '…", nothing changed');
}

{ // T-33-11: the page's red line reads the validator's dates; Run is gated by it
  const r = HS.validatePair(onlyProgress, U1).errors[0], s = HS.validatePair(U1, U1).errors[0];
  ok(r.cur === '25 Jul 2024' && r.base === '9 Aug 2024' && s.code === 'same-date' && s.date, 'validator errors carry the dates for the localized red line');
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/forensics/HalfStep.jsx', import.meta.url), 'utf8');
  ok(/disabled=\{!check \|\| !check\.ok\}/.test(src) && /validatePair\(revs\[dr\[0\]\], revs\[dr\[1\]\]\)/.test(src) && /baselineCid: shown\.w\.A\.cid/.test(src), 'Half-step page: Baseline/Current pickers, Run gated by validatePair, saved analysis names both versions');
}
done('test:halfstep');
