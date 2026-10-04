// AI schedule builder (T-61-12..15): question flow, detail levels, engine validation, refusal of bad
// model output, opening as a project or version with Undo. No network: a scripted mock model.
// Usage: node scripts/test-schedule-builder.mjs
import fs from 'node:fs';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import crypto from 'node:crypto';
import * as E from '../src/engine/engine.js';
import { STEPS, SCOPE, DETAILS, startBuilder, stepKey, atSummary, answerStep, skipStep, editStep, summaryRows, columnsFor, detectLang, generate, problemText, mockSpec, openBuilt } from '../src/agent/scheduleBuilder.js';
import { createStore } from '../src/projects/store.js';
import en from '../src/i18n/en.js';
import id from '../src/i18n/id.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const TODAY = '2026-10-05';
const engineHash = () => crypto.createHash('sha256').update(fs.readFileSync(new URL('../src/engine/engine.js', import.meta.url))).digest('hex');
const hash0 = engineHash();

console.log('question flow');
let st = startBuilder();
ok(st.lang === 'en' && stepKey(st) === 'describe', 'starts in English with the description');
ok(skipStep(st) === st && answerStep(st, '  ') === st, 'the description cannot be skipped or left empty');
st = answerStep(st, 'A two-storey office building with a car park');
const seen = [];
while (!atSummary(st)) {
  const k = stepKey(st); seen.push(k);
  if (k === 'location') st = skipStep(st);
  else if (k === 'detail') st = answerStep(st, 'resources');
  else if (k === 'start') st = answerStep(st, '2026-11-02');
  else st = answerStep(st, k + ' answer');
}
ok(seen.join() === [...SCOPE, 'detail'].join(), 'order: ' + seen.join(' → '));
ok(SCOPE.length <= 6, 'at most six scope questions');
let rows = summaryRows(st);
const loc = rows.find(r => r.key === 'location');
ok(loc.value === 'not given' && !loc.given, 'a skipped question shows "not given" in the summary');
ok(rows.map(r => r.key).join() === STEPS.join() && rows.every(r => r.edit === r.key), 'summary lists every answer with an Edit link to its question');
ok(rows.find(r => r.key === 'detail').value === 'Plus resources', 'the detail level shows in the summary');
st = editStep(st, 'location');
ok(stepKey(st) === 'location', 'Edit jumps back to that question');
st = answerStep(st, 'Surabaya');
ok(atSummary(st) && summaryRows(st).find(r => r.key === 'location').value === 'Surabaya', 'after the edit the chat returns to the summary with the new answer');
ok(answerStep(editStep(st, 'detail'), 'everything').step === STEPS.indexOf('detail'), 'an unknown detail level is refused');

console.log('language');
ok(detectLang('Saya ingin membangun rumah dua lantai di Bandung') === 'id' && detectLang('Build a warehouse in Leeds') === 'en', 'the description sets the language (id / en)');
const sid = answerStep(startBuilder(), 'Pembangunan gedung sekolah tiga lantai');
ok(sid.lang === 'id' && summaryRows(sid).find(r => r.key === 'type').value === 'tidak diisi', 'Indonesian description → Indonesian chat');
const bk = Object.keys(en).filter(k => k.startsWith('builder.'));
ok(bk.length > 40 && bk.every(k => typeof id[k] === 'string' && id[k]), 'every builder string exists in en and id (' + bk.length + ')');
const sampleId = mockSpec({ describe: 'x', detail: 'activities' }, 'id');
ok(sampleId.activities[1].name === 'Mobilisasi lapangan', 'sample activity names follow the language');

console.log('detail levels (sample data)');
const base = { describe: 'Warehouse', type: 'building', start: '2026-11-02', calendar: '5' };
for (const d of DETAILS) {
  const r = await generate({ schedule: scheduleApi({ E }), answers: { ...base, detail: d }, lang: 'en', today: TODAY });
  const cols = columnsFor(d), extra = ['resources', 'materials', 'cost'];
  const want = extra.slice(0, DETAILS.indexOf(d));
  const has = extra.filter(k => r.spec.activities.some(a => k in a));
  ok(r.problems.length === 0 && has.join() === want.join() && cols.join() === ['id', 'name', 'dur', 'preds', ...want].join(),
    d + ': columns ' + cols.join(', ') + '; others absent');
}
{
  const r = await generate({ schedule: scheduleApi({ E }), answers: { ...base, detail: 'cost' }, lang: 'en', today: TODAY });
  ok(r.source === 'sample' && r.finish && r.finish > '2026-11-02' && r.spec.wbs.length === 5, 'sample preview: WBS, planned finish ' + r.finish);
  const cpm = E.solveCPM(r.project);
  ok(cpm.ok && r.project.calendars.main.day0 === 0 && r.project.activities.every(a => a.cal === 'main'), 'engine solves the sample on its calendar (start on a Monday)');
}

console.log('model reply (scripted mock model)');
const reply = (spec) => async () => ({ text: typeof spec === 'string' ? spec : JSON.stringify(spec) });
const good = { name: 'Depot', workdays: 6, wbs: ['W1'], activities: [
  { id: 'S', name: 'Start', wbs: 'W1', dur: 0, preds: [], resources: [{ name: 'Crew', qty: 2 }], cost: 5 },
  { id: 'B', name: 'Build', wbs: 'W1', dur: 4, preds: ['S'], resources: [{ name: 'Crew', qty: 3 }], materials: [{ name: 'Steel', qty: 1, unit: 't' }], cost: 900 },
  { id: 'F', name: 'Finish', wbs: 'W1', dur: 0, preds: ['B'] },
] };
{
  let prompt = null;
  const chat = async (system, messages) => { prompt = { system, messages }; return { text: 'Here you go:\n```json\n' + JSON.stringify(good) + '\n```' }; };
  const r = await generate({ schedule: scheduleApi({ E }), answers: { ...base, detail: 'resources' }, lang: 'en', chat, modelId: 'mock', today: TODAY });
  ok(r.source === 'model' && !r.problems.length && r.spec.activities.length === 3, 'a valid reply is accepted (JSON inside prose is read)');
  ok(r.spec.activities.every(a => !('materials' in a) && !('cost' in a)) && r.project.resources[0].cap === 3, 'fields beyond the detail level are dropped; resources become engine resources');
  ok(/Write every name in English/.test(prompt.system) && /"seed":1/.test(prompt.messages[0].content), 'the prompt carries the language and the seed');
  let calls = 0;
  const counting = async () => { calls++; return { text: JSON.stringify(good) }; };
  const a1 = await generate({ schedule: scheduleApi({ E }), answers: { ...base, detail: 'cost', x: 1 }, lang: 'en', chat: counting, modelId: 'm', seed: 7, today: TODAY });
  const a2 = await generate({ schedule: scheduleApi({ E }), answers: { ...base, detail: 'cost', x: 1 }, lang: 'en', chat: counting, modelId: 'm', seed: 7, today: TODAY });
  ok(JSON.stringify(a1.spec.activities) === JSON.stringify(a2.spec.activities) && calls === 1, 'same answers, model and seed give the same activity list');
}
const bad = async (spec, kind, m) => {
  const r = await generate({ schedule: scheduleApi({ E }), answers: { ...base, detail: 'activities' }, lang: 'en', chat: reply(spec), modelId: 'bad' + Math.random(), today: TODAY });
  ok(r.problems.some(p => p.kind === kind) && r.problems.every(p => problemText('en', p) && !/\{/.test(problemText('en', p))), m + ' → ' + r.problems.map(p => problemText('en', p)).join(' | '));
  return r;
};
const loopSpec = { activities: [{ id: 'S', dur: 0, preds: [] }, { id: 'X', dur: 2, preds: ['S', 'Y'] }, { id: 'Y', dur: 2, preds: ['X'] }, { id: 'F', dur: 0, preds: ['Y'] }] };
const rl = await bad(loopSpec, 'loop', 'a loop is refused');
ok(rl.problems.filter(p => p.kind === 'loop').map(p => p.id).sort().join() === 'X,Y', 'the loop names X and Y');
const rm = await bad({ activities: [{ id: 'S', dur: 0, preds: [] }, { id: 'B', dur: 2, preds: ['S', 'Q9'] }, { id: 'F', dur: 0, preds: ['B'] }] }, 'missing_pred', 'a missing predecessor is refused');
await bad({ activities: [{ id: 'S', dur: 0, preds: [] }, { id: 'B', dur: 2, preds: ['S'] }, { id: 'L', dur: 3, preds: [] }, { id: 'F', dur: 0, preds: ['B'] }] }, 'no_logic', 'an activity without logic is refused');
await bad({ activities: [{ id: 'S', dur: 0, preds: [] }, { id: 'B', dur: 2.5, preds: ['S'] }, { id: 'F', dur: 0, preds: ['B'] }] }, 'bad_duration', 'a fractional duration is refused');
const rj = await bad('Sorry, I cannot {do} that', 'invalid_json', 'invalid JSON is refused');
ok(rj.project === null && rj.spec === null, 'invalid JSON leaves nothing to open');
ok(problemText('id', { kind: 'loop', id: 'X' }) === 'X: bagian dari loop logika', 'problems read in Indonesian too');

console.log('open as project / version, Undo');
{
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const r = await generate({ schedule: scheduleApi({ E }), answers: { ...base, describe: 'Gudang logistik untuk proyek di Medan', detail: 'cost' }, lang: 'id', today: TODAY });
  const n = await openBuilt(store, r, 'new', { today: TODAY });
  let rows = await store.projects();
  const p = rows.find(x => x.id === n.projectId);
  ok(rows.length === 1 && p.ai_built === TODAY && p.cutoffs.length === 1, 'open as new project: listed with the "Built with AI" date ' + p.ai_built);
  const loaded = (await store.loadVersion(n.cutoffId)).project;
  ok(E.solveCPM(loaded).ok && loaded.activities[1].name === 'Mobilisasi lapangan' && (await store.loadVersion(n.cutoffId)).startDate === '2026-11-02', 'the stored schedule solves, keeps the planner\'s language and the start date');
  const v = await openBuilt(store, r, 'version', { cutoffId: n.cutoffId, today: TODAY });
  ok(v.projectId === p.id && (await store.projects())[0].cutoffs.length === 2, 'add as a new version of the open project');
  await v.undo();
  ok((await store.projects())[0].cutoffs.map(c => c.id).join() === String(n.cutoffId), 'Undo removes only the new version');
  await n.undo();
  ok((await store.projects()).length === 0, 'Undo removes the new project (even the only one)');
  let refused = 0;
  for (const x of [rl, rm, rj]) { try { await openBuilt(store, x, 'new', { today: TODAY }); } catch { refused++; } }
  ok(refused === 3 && (await store.projects()).length === 0, 'a loop, a missing predecessor or invalid JSON never opens');
}

ok(engineHash() === hash0, 'engine.js is unchanged by the builder');
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
