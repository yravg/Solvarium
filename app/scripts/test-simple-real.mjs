// Simple mode stage 2: the real-data board dataset (workspace/logic/simpleData.js) and the staged Run (simpleRun.js).
// Demo data (the built-in construction project) and synthetic projects only; no client file.
import * as E from '../src/engine/engine.js';
import { runHealth } from '../src/agent/dcma.js';
import { tr, addStrings } from '../src/i18n/index.js';
import simpleStrings from '../src/i18n/ws/simple.json' with { type: 'json' };
import plStrings from '../src/i18n/ws/pipeline.json' with { type: 'json' };
import { boardData, realGraph, realFacts, baselineOf, runChanges, fingerprint } from '../src/workspace/logic/simpleData.js';
import { createRun } from '../src/workspace/logic/simpleRun.js';
import { finishDayOf } from '../src/util/finishDay.js';

addStrings(simpleStrings); addStrings(plStrings);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const ids = (d) => d.nodes.map(n => n.id);

// 1. demo: resources with rates and demand -> Cost, S-curve, resource cards exist; every wire joins two drawn cards
const demo = E.buildConstruction(), cpm = E.solveCPM(demo), health = runHealth(demo, cpm);
const d = boardData({ project: demo, cpm, health, startISO: '2024-07-15', name: 'Demo' }, tr);
ok(cpm.ok, 'demo CPM solves');
for (const id of ['SRC', 'CAL', 'LOGIC', 'CPM', 'LEV', 'RES', 'DCMA', 'GANTT', 'REP']) ok(ids(d).includes(id), 'demo has ' + id);
ok(ids(d).includes('COST') && ids(d).includes('SC') === (d.tabs[2] !== ''), 'demo: cost card and S-curve tab agree');
ok(!ids(d).includes('MC') && !ids(d).includes('SNAP'), 'no Monte Carlo or snapshot card (Run does not build them)');
const set = new Set(ids(d));
ok(d.edges.every(e => set.has(e[0]) && set.has(e[1])), 'every wire joins two drawn cards');
ok(d.todo.includes('LEV'), 'LEV is "not built" until a Run levels it');
ok(!d.notes.some(n => /cost rates/.test(n.t)), 'demo has costs: no "no cost rates" note');
ok(/Data date/.test(d.chip) && d.tabs[0] === d.title, 'chip and first tab from the project');
ok(d.report.secs.every(s => s[2].every(id => set.has(id))), 'report sections trace only to drawn cards');
ok(d.nodes.find(n => n.id === 'CPM').s.includes(String(cpm.makespanWd)), 'CPM card shows the real duration');

// 2. a file with no costs, no progress, no resources, no baseline -> those cards are absent and named on the note
const bare = { ...demo, resources: [], activities: demo.activities.map(a => ({ ...a, req: {}, status: undefined, pct: 0 })) };
const c2 = E.solveCPM(bare), d2 = boardData({ project: bare, cpm: c2, health: runHealth(bare, c2), startISO: '2024-07-15', name: 'Bare' }, tr);
for (const id of ['UPD', 'RES', 'LEV', 'COST', 'SC', 'RH', 'BL']) ok(!ids(d2).includes(id), 'bare: no ' + id);
const note = (d2.notes[0] || {}).t || '';
ok(/cost rates/.test(note) && /baseline/.test(note) && /actuals/.test(note) && /resources/.test(note), 'bare: the note names every missing source');
ok(d2.tabs[2] === '', 'bare: no S-curve tab');
ok(!d2.todo.length, 'bare: nothing to level');

// 3. baseline card only when the import says the file holds one
ok(baselineOf({ baseline: { source: 'none' } }) === null && baselineOf(null) === null, 'no baseline source -> none');
const f3 = realFacts({ project: demo, cpm, health, startISO: '2024-07-15' });
const g3 = realGraph(f3, tr, {}, { baseline: baselineOf({ baseline: { source: 'sum_base_proj_id', matched: 28 } }) });
ok(g3.nodes.some(n => n.id === 'BL' && /28/.test(n.s)) && g3.edges.some(e => e[0] === 'BL'), 'baseline card and wire when present');
ok(!g3.missing.some(m => /baseline/.test(m)), 'baseline present: not on the note');

// 4. changes of a run: levelled demo vs the CPM
const lv = E.airl(demo, E.makeOrder(demo, 'LST', 1, cpm));
const fmt = (mk) => 'day ' + finishDayOf(mk);
const ch = runChanges({ now: cpm, after: lv, project: demo, fmtFinish: fmt, unit: 'wd' });
ok(lv.ok && ch && ch.any && ch.moved > 0 && ch.overAfter <= ch.overBefore, 'levelling the demo moves activities and lowers overloads');
const same = runChanges({ now: cpm, after: cpm, project: demo, fmtFinish: fmt, unit: 'wd' });
ok(same && !same.any && same.moved === 0, 'same schedule: nothing to apply');
ok(runChanges({ now: cpm, after: { ok: false } }) === null, 'failed result: no changes');
ok(fingerprint(cpm) === fingerprint(E.solveCPM(demo)) && fingerprint(null) === '—', 'fingerprint is stable');

// 5. the staged run: steps in order, Take over pauses between steps, Stop drops what comes after
const tick = () => Promise.resolve();
const steps = (log) => ['A', 'B', 'C'].map(id => ({ id, label: id, run: async (out) => { log.push(id); return id === 'B' ? { ok: false, error: 'no fit' } : { ok: true, sum: id + Object.keys(out).length }; } }));
{
  const log = [], seen = [];
  const r = createRun(steps(log), { tick, onChange: s => seen.push(s.status + ':' + s.steps.map(x => x.state).join('')) });
  const end = await r.start();
  ok(end.status === 'done' && log.join('') === 'ABC', 'runs every step in order');
  ok(end.steps.map(s => s.state).join('') === 'dxd' && end.steps[1].error === 'no fit' && end.steps[2].sum === 'C2', 'a failed step is marked, later steps still run and see earlier outputs');
  ok(seen.some(s => /w/.test(s)), 'a working step is reported while it runs');
}
{
  const log = [];
  let r;
  const st = [{ id: 'A', label: 'A', run: async () => { log.push('A'); r.pause(); return { ok: true }; } }, { id: 'B', label: 'B', run: async () => { log.push('B'); return { ok: true }; } }];
  r = createRun(st, { tick });
  const p = r.start();
  await new Promise(res => setTimeout(res, 5));
  ok(r.state().status === 'paused' && log.join('') === 'A' && r.state().steps[0].state === 'd', 'Take over: the step in progress ends, the next waits');
  r.resume();
  const end = await p;
  ok(end.status === 'done' && log.join('') === 'AB', 'Hand back: the run goes on');
}
{
  const log = [];
  let r;
  const st = [{ id: 'A', label: 'A', run: async () => { log.push('A'); r.stop(); return { ok: true, sum: 'late' }; } }, { id: 'B', label: 'B', run: async () => { log.push('B'); return { ok: true }; } }];
  r = createRun(st, { tick });
  const end = await r.start();
  ok(end.status === 'stopped' && log.join('') === 'A' && !end.out.A && end.steps[0].state === 't', 'Stop: the result of the step in progress is dropped, no later step runs');
  r.resume(); r.pause();
  ok(r.state().status === 'stopped', 'a stopped run stays stopped');
}
{
  let r;
  const st = [{ id: 'A', label: 'A', run: async () => { r.pause(); return { ok: true }; } }, { id: 'B', label: 'B', run: async () => ({ ok: true }) }];
  r = createRun(st, { tick });
  const p = r.start();
  await new Promise(res => setTimeout(res, 5));
  r.stop();
  const end = await p;
  ok(end.status === 'stopped' && end.steps[1].state === 't', 'Stop while you have control: nothing more runs');
}

console.log(`test-simple-real: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
