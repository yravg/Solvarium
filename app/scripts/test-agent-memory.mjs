// Agent memory / best results (src/agent/memory/): the store the agent learns from, pure logic, no DOM, no network, no client data.
//   record = project class (type, size, calendar, engine airl | spider | none) + request signature (op + scope tokens) + the edit +
//   KPIs before / after + outcome (accepted | rejected | undone). Capped ring, inverted token index + 4-field class similarity.
// Covers: class signature, gain, recall ranking (similar project first, other engine lower, rejected / undone down-weighted), best results,
// cap + eviction, export / import (hostile input too), determinism, 10,000 records p95 timing, storage failures, lessons migration,
// the Jev rerank seam, no network, no client data in the seed pack.
//
// Usage: npm run test:agent-memory
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as ARCL from '../src/engine/arcl.ts';
import * as M from '../src/agent/memory/index.js';
import { tokenize, projectClass, classSim, gainOf, guessOp } from '../src/agent/memory/similarity.ts';
import { SEED } from '../src/agent/memory/seed.ts';

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined && !cond ? '  -> ' + JSON.stringify(got) : ''}`); };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m }; };
const T0 = Date.parse('2026-10-12T09:00:00Z'), DAY = 86400000;
const C = (type, size, cal, eng) => ({ type, size, cal, eng });
const ent = (o = {}) => ({
  cls: C('construction', 'm', '5d', 'airl'), message: 'crash the piling by 20 percent', scope: ['Piling'],
  edit: { op: 'multiply_duration', value: 0.8, scope: 'Piling', summary: 'Piling 20 % shorter' },
  kpi: { before: { finish: 100 }, after: { finish: 92 }, unit: 'd' }, outcome: 'accepted', source: 'chat', when: T0, ...o,
});
const fresh = (o = {}) => M.createMemory({ storage: mem(), now: () => T0 + DAY, seed: false, ...o });

// ---------------------------------------------------------------- tokens, class, gain
console.log('similarity');
{
  const t = tokenize('Delay the Piling works by 10 days, then crash #"Bulk excavation"!');
  check('tokenize: lower case, stop words and numbers dropped', t.includes('piling') && t.includes('delay') && !t.includes('the') && !t.includes('10') && !t.includes('days'), t);
  check('tokenize: light stemming makes plurals meet', tokenize('crews').join() === tokenize('crew').join() && tokenize('foundations').join() === tokenize('foundation').join());
  check('tokenize: Indonesian stop words dropped', !tokenize('percepat pekerjaan untuk dan yang').includes('dan') && tokenize('percepat pekerjaan').length === 2);
  check('guessOp reads the wording', guessOp('crash the piling') === 'multiply_duration' && guessOp('add a second crew') === 'set_resource' && guessOp('postpone the start by 3 days') === 'delay_start' && guessOp('split the excavation') === 'split_activity' && guessOp('hello') === '');

  const con = E.datasets.construction(), j30 = E.datasets.j30();
  const c1 = projectClass(con), c2 = projectClass(j30), c3 = projectClass(ARCL.buildSurgery()), c4 = projectClass(ARCL.buildManufacturing());
  check('class: construction demo', c1.type === 'construction' && c1.size === 'xs' && c1.cal === '5d' && c1.eng === 'airl', c1);
  check('class: PSPLIB j30 is generic, 7-day calendar', c2.type === 'generic' && c2.cal === '7d' && c2.size === 's', c2);
  check('class: surgery and manufacturing come from the ARCL domain', c3.type === 'surgery' && c4.type === 'manufacturing', [c3, c4]);
  const off = { name: 'x', defaultCal: 'wd5', calendars: con.calendars, resources: [{ id: 'V1', name: 'Heavy lift vessel', cap: 1 }], activities: ['Jacket installation', 'Topsides lift', 'Subsea pipeline lay', 'Mobilise vessel', 'Hook-up and commissioning'].map((name, i) => ({ id: 'A' + i, name, dur: 3, preds: [], wbs: 'Offshore campaign' })) };
  check('class: offshore wording', projectClass(off).type === 'offshore', projectClass(off));
  const sw = { ...off, activities: ['Sprint 1 backend API', 'Epic: login feature', 'Deploy release candidate', 'Fix bug backlog', 'Frontend QA test'].map((name, i) => ({ id: 'S' + i, name, dur: 3, preds: [] })) };
  check('class: software wording', projectClass(sw).type === 'software', projectClass(sw));
  check('class: Spider source selects the spider engine, an explicit engine wins', projectClass({ ...con, spiderSource: {} }).eng === 'spider' && projectClass(con, { engine: 'none' }).eng === 'none' && projectClass({ ...con, resources: [] }).eng === 'none');
  check('class: mixed calendars', projectClass({ ...con, activities: con.activities.map((a, i) => (i % 2 ? { ...a, cal: 'all7' } : a)) }).cal === 'mixed');
  const big = { ...con, activities: Array.from({ length: 2000 }, (_, i) => ({ id: 'B' + i, name: 'Concrete slab ' + i, dur: 2, preds: [] })) };
  const t0 = performance.now(); projectClass(big); check('class: a 2,000 activity project classifies in under 25 ms', performance.now() - t0 < 25, performance.now() - t0);

  const same = C('construction', 'm', '5d', 'airl');
  const s = (b) => classSim(same, b);
  check('classSim: identical = 1', s(same) === 1);
  check('classSim: other engine < identical, none sits between', s(C('construction', 'm', '5d', 'spider')) < 1 && s(C('construction', 'm', '5d', 'none')) > s(C('construction', 'm', '5d', 'spider')));
  check('classSim: related type > unrelated type', s(C('offshore', 'm', '5d', 'airl')) > s(C('software', 'm', '5d', 'airl')));
  check('classSim: size distance lowers it, symmetric', s(C('construction', 'xl', '5d', 'airl')) < s(C('construction', 'l', '5d', 'airl')) && classSim(same, C('offshore', 'l', '7d', 'spider')) === classSim(C('offshore', 'l', '7d', 'spider'), same));
  check('classSim: "any" fits everything a little less than an exact match', s(C('any', 'any', 'any', 'any')) > 0.7 && s(C('any', 'any', 'any', 'any')) < 1);

  check('gain: 10 % better finish = +0.10', Math.abs(gainOf({ finish: 100 }, { finish: 90 }) - 0.1) < 1e-9);
  check('gain: worse finish is negative, KPI missing on one side is ignored', gainOf({ finish: 100 }, { finish: 110 }) < 0 && Math.abs(gainOf({ finish: 100, cost: 5 }, { finish: 90 }) - 0.1) < 1e-9);
  check('gain: cost and over-capacity count, float higher is better', gainOf({ finish: 100, over: 10 }, { finish: 100, over: 0 }) > 0 && gainOf({ float: 5 }, { float: 9 }) > 0 && gainOf({ finish: 100, cost: 100 }, { finish: 100, cost: 80 }) > 0);
  check('gain: no KPI at all is null', gainOf(null, null) === null && gainOf({}, {}) === null);
}

// ---------------------------------------------------------------- recall ranking
console.log('recall');
{
  const m = fresh();
  const A = m.recordOutcome(ent());                                                                                                     // same project class, same wording
  const B = m.recordOutcome(ent({ cls: C('offshore', 'l', '7d', 'spider') }));                                                          // other type, size, calendar, engine
  const D = m.recordOutcome(ent({ outcome: 'rejected' }));                                                                              // same everything, planner said no
  const U = m.recordOutcome(ent({ outcome: 'undone' }));
  const X = m.recordOutcome(ent({ message: 'add a second crane for the facade', scope: ['Facade'], edit: { op: 'set_resource', value: 2, scope: 'Facade', summary: 'second crane' } }));
  const ctx = { cls: C('construction', 'm', '5d', 'airl') };
  const hits = m.recall(ctx, 'crash the piling works by 25 percent', 5);
  const ids = hits.map(h => h.id);
  check('recall: ids returned, best first', A && B && D && U && X && hits.length >= 4 && hits[0].id === A.id, ids);
  check('recall: the similar project ranks above the other type / size / calendar / engine', ids.indexOf(A.id) < ids.indexOf(B.id));
  check('recall: rejected and undone rank below the accepted twin', ids.indexOf(A.id) < ids.indexOf(D.id) && ids.indexOf(A.id) < ids.indexOf(U.id) && ids.indexOf(U.id) < ids.indexOf(D.id), ids);
  check('recall: a different topic ranks below the same topic', ids.indexOf(X.id) === -1 || ids.indexOf(X.id) > ids.indexOf(B.id) || ids.indexOf(X.id) > ids.indexOf(A.id));
  check('recall: hit carries what the agent prints', hits[0].outcome === 'accepted' && hits[0].edit.op === 'multiply_duration' && hits[0].cls.eng === 'airl' && hits[0].finish.before === 100 && hits[0].finish.after === 92 && Math.abs(hits[0].gain - 0.08) < 1e-9 && typeof hits[0].score === 'number', hits[0]);

  const e = fresh();
  const air = e.recordOutcome(ent({ cls: C('construction', 'm', '5d', 'airl') })), spi = e.recordOutcome(ent({ cls: C('construction', 'm', '5d', 'spider') }));
  check('recall: same fit, the same engine wins (AIRL context)', e.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash the piling', 2).map(h => h.id).join() === [air.id, spi.id].join());
  check('recall: same fit, the same engine wins (Spider context)', e.recall({ cls: C('construction', 'm', '5d', 'spider') }, 'crash the piling', 2).map(h => h.id).join() === [spi.id, air.id].join());
  check('recall: a project object is classified (ctx.project + ctx.engine)', e.recall({ project: E.datasets.construction(), engine: 'spider' }, 'crash the piling', 1)[0].id === spi.id);
  check('recall: no overlap and no op = nothing; k and empty message are safe', e.recall(ctx, 'zzz qqq', 3).length === 0 && e.recall(ctx, '', 3).length === 0 && e.recall(ctx, 'crash the piling', 0).length === 0 && e.recall(null, 'crash', 3).length === 0);
  check('recall: a lesson id can be excluded', (() => { const x = fresh(); const r = x.recordOutcome(ent({ lessonId: 'L1' })); return x.recall(ctx, 'crash the piling', 3).length === 1 && x.recall(ctx, 'crash the piling', 3, { exclude: ['L1'] }).length === 0 && r.lid === 'L1'; })());

  const u = fresh(); const r1 = u.recordOutcome(ent()), r2 = u.recordOutcome(ent({ edit: { op: 'multiply_duration', value: 0.7, scope: 'Piling', summary: 'Piling 30 % shorter' } }));
  const before = u.recall(ctx, 'crash the piling', 2).map(h => h.id);
  const upd = u.recordOutcome({ id: r1.id, outcome: 'undone' });
  const after = u.recall(ctx, 'crash the piling', 2).map(h => h.id);
  check('outcome update: an Undo turns an accepted record into undone and lowers it', upd && upd.id === r1.id && upd.outcome === 'undone' && before[0] === r1.id && after[0] === r2.id, [before, after]);
  check('outcome update: unknown id or bad outcome returns null, nothing is added', u.recordOutcome({ id: 'nope', outcome: 'undone' }) === null && u.recordOutcome({ id: r2.id, outcome: 'maybe' }) === null && u.memoryStats().learned === 2);
}

// ---------------------------------------------------------------- best results
console.log('best results');
{
  const m = fresh();
  const gainEntry = (finishAfter, o = {}) => ent({ kpi: { before: { finish: 100 }, after: { finish: finishAfter }, unit: 'd' }, ...o });
  const g5 = m.recordOutcome(gainEntry(95, { message: 'add crew on facade', scope: ['Facade'], edit: { op: 'set_resource', value: 2, scope: 'Facade', summary: 'crew 2' } }));
  const g20 = m.recordOutcome(gainEntry(80, { message: 'overlap formwork and rebar', scope: ['Formwork'], edit: { op: 'add_lag_after', value: -2, scope: 'Formwork', summary: 'lag -2' } }));
  const g12 = m.recordOutcome(gainEntry(88));
  const rej = m.recordOutcome(gainEntry(50, { outcome: 'rejected' }));
  const und = m.recordOutcome(gainEntry(55, { outcome: 'undone' }));
  const far = m.recordOutcome(gainEntry(40, { cls: C('software', 'xl', '7d', 'none'), message: 'cut the sprint' }));
  const worse = m.recordOutcome(gainEntry(120, { message: 'delay all MEP', edit: { op: 'delay_start', value: 5, scope: 'MEP', summary: 'delay' } }));
  const ctx = { cls: C('construction', 'm', '5d', 'airl') };
  const best = m.bestFor(ctx, 3);
  check('bestFor: largest gain first among similar projects', best[0].id === g20.id && best[1].id === g12.id && best[2].id === g5.id, best.map(b => b.id + ':' + b.gain));
  check('bestFor: rejected, undone, dissimilar and harmful edits are left out', ![rej, und, far, worse].some(x => best.some(b => b.id === x.id)) && m.bestFor(ctx, 10).every(b => b.gain > 0));
  check('bestFor: k limits, op filters', m.bestFor(ctx, 1).length === 1 && m.bestFor(ctx, 10, { op: 'set_resource' }).every(b => b.edit.op === 'set_resource') && m.bestFor(ctx, 10, { op: 'set_resource' }).length === 1);
  const dup = fresh(); dup.recordOutcome(gainEntry(90)); dup.recordOutcome(gainEntry(85)); dup.recordOutcome(gainEntry(92));
  check('bestFor: the same edit is listed once, with its best result', dup.bestFor(ctx, 5).length === 1 && Math.abs(dup.bestFor(ctx, 5)[0].gain - 0.15) < 1e-9, dup.bestFor(ctx, 5));
  const eng = fresh(); const ea = eng.recordOutcome(gainEntry(90)), es = eng.recordOutcome(gainEntry(90, { cls: C('construction', 'm', '5d', 'spider'), edit: { op: 'multiply_duration', value: 0.75, scope: 'Piling', summary: 'x' } }));
  check('bestFor: under AIRL the AIRL result leads, under Spider RSC the Spider one', eng.bestFor({ cls: C('construction', 'm', '5d', 'airl') }, 2)[0].id === ea.id && eng.bestFor({ cls: C('construction', 'm', '5d', 'spider') }, 2)[0].id === es.id);
  check('bestFor: empty store and bad ctx are safe', fresh().bestFor(ctx, 3).length === 0 && m.bestFor(null, 3).length === 0);
  const line = M.memoryLine(best[0]), refs = M.memoryRefs(best);
  check('memoryLine / memoryRefs: one readable line each, kind memory', /Earlier on similar projects/.test(line) && /AIRL/.test(line) && /8|20/.test(line) && refs.length === 3 && refs.every(r => r.kind === 'memory' && r.id && r.label), [line, refs[0]]);
}

// ---------------------------------------------------------------- seed pack
console.log('seed pack');
{
  const m = M.createMemory({ storage: mem(), now: () => T0 });
  const st = m.memoryStats();
  check('seed: at least 60 synthetic best-practice memories, none counted against the cap', SEED.length >= 60 && st.seed === SEED.length && st.learned === 0, st);
  check('seed: every one is source seed, accepted, with a gain and a reason', SEED.every(r => r.source === 'seed' && r.outcome === 'accepted' && r.kpi && r.kpi.unit === 'idx' && gainOf(r.kpi.before, r.kpi.after) > 0 && r.why && r.message && r.edit && r.edit.op));
  const txt = SEED.map(r => [r.message, r.why, (r.scope || []).join(' '), r.edit.summary].join(' ')).join(' ').toLowerCase();
  const topics = { 'crash the critical path': /crash/, resequence: /resequenc|re-sequenc|fast-track/, 'add crew': /crew/, 'split activities': /split/, 'weather buffer': /weather/, 'Spider RSC priority': /priority/ };
  for (const [name, re] of Object.entries(topics)) check('seed covers: ' + name, re.test(txt));
  check('seed covers both levelling engines and several project types', SEED.some(r => r.cls.eng === 'airl') && SEED.some(r => r.cls.eng === 'spider') && new Set(SEED.map(r => r.cls.type)).size >= 5);
  const hit = m.recall({ cls: C('construction', 'm', '5d', 'spider') }, 'change the priority of the critical activities in the resource levelling', 3);
  check('seed: a cold store already answers (Spider RSC priority)', hit.length > 0 && hit[0].source === 'seed' && /priority/i.test(hit[0].request + hit[0].why), hit[0]);
  check('seed: not persisted, not exported by default', m.exportMemory().includes('"records":[]') && JSON.parse(m.exportMemory({ seed: true })).records.length === SEED.length);
  let clientNames = [];
  try { const fx = JSON.parse(fs.readFileSync(new URL('./fixtures.local.json', import.meta.url), 'utf8')); clientNames = Object.values(fx).flat().map(v => String(v).replace(/\.[a-z0-9]+$/i, '')).filter(v => v.length > 3); } catch { /* no local fixtures here */ }
  check('seed: no client file name, e-mail, path or URL', !clientNames.some(n => txt.includes(n.toLowerCase())) && !/@|https?:|[a-z]:\\|\\\\|\.xer|\.sprj/i.test(txt), clientNames.length);
}

// ---------------------------------------------------------------- cap and eviction
console.log('cap and eviction');
{
  const store = mem();
  let t = T0;
  const m = M.createMemory({ storage: store, cap: 100, now: () => t, seed: true });
  const gold = [];
  for (let i = 0; i < 300; i++) {
    t = T0 + i * 1000;
    const good = i % 10 === 0;
    const r = m.recordOutcome(ent({ message: 'crash piling step ' + i + ' zone' + (i % 17), kpi: { before: { finish: 100 }, after: { finish: good ? 70 : 99 }, unit: 'd' }, outcome: i % 3 === 0 && !good ? 'rejected' : 'accepted' }));
    if (good) gold.push(r.id);
  }
  const st = m.memoryStats();
  check('cap: never above the cap (batch eviction keeps it at or below)', st.learned <= 100 && st.learned >= 90 && st.cap === 100, st.learned);
  const kept = new Set(JSON.parse(m.exportMemory()).records.map(r => r.id));
  check('eviction: rejected / low-gain go first, the strong results stay', gold.slice(-9).every(id => kept.has(id)) && JSON.parse(m.exportMemory()).records.filter(r => r.out === 'rejected').length < 40, [...kept].length);
  check('eviction: seeds are never evicted', m.memoryStats().seed === SEED.length && m.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash the critical path', 3).length > 0);
  const again = M.createMemory({ storage: store, cap: 100, now: () => t });
  check('persistence: a new memory on the same storage sees the same records', again.memoryStats().learned === st.learned && JSON.stringify(again.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash piling zone3', 5)) === JSON.stringify(m.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash piling zone3', 5)));
  check('persistence: the key is airl.agent.memory.v1', store._m.has('airl.agent.memory.v1') && JSON.parse(store.getItem('airl.agent.memory.v1')).v === 1);
  const small = M.createMemory({ storage: mem(), cap: 1, now: () => T0, seed: false });
  small.recordOutcome(ent()); small.recordOutcome(ent({ message: 'second piling note' }));
  check('cap: a cap of 1 still works', small.memoryStats().learned === 1);
  check('cap: a bad cap falls back to the default', M.createMemory({ storage: mem(), cap: -5, seed: false }).memoryStats().cap === 5000 && M.createMemory({ storage: mem(), cap: 'x', seed: false }).memoryStats().cap === 5000);
}

// ---------------------------------------------------------------- export / import
console.log('export and import');
{
  const a = fresh();
  for (let i = 0; i < 40; i++) a.recordOutcome(ent({ message: 'piling job ' + i, scope: ['Zone ' + (i % 5)], kpi: { before: { finish: 100, cost: 50 }, after: { finish: 100 - i % 13, cost: 50 - i % 7 }, unit: 'd' }, outcome: ['accepted', 'rejected', 'undone'][i % 3] }));
  const json = a.exportMemory();
  const b = fresh();
  const r = b.importMemory(json);
  const ctx = { cls: C('construction', 'm', '5d', 'airl') };
  check('export is JSON with a format tag and every record', JSON.parse(json).format === 'solvarium-agent-memory' && JSON.parse(json).records.length === 40);
  check('import: all records added, same recall afterwards', r.added === 40 && r.invalid === 0 && JSON.stringify(b.recall(ctx, 'piling job 7 zone', 5).map(h => [h.edit.op, h.request, h.outcome, h.gain])) === JSON.stringify(a.recall(ctx, 'piling job 7 zone', 5).map(h => [h.edit.op, h.request, h.outcome, h.gain])), r);
  check('import: round trip is lossless (export of the import = the export)', JSON.stringify(JSON.parse(b.exportMemory()).records.map(({ id, ...x }) => x)) === JSON.stringify(JSON.parse(json).records.map(({ id, ...x }) => x)));
  check('import: idempotent, importing it again adds nothing', b.importMemory(json).added === 0 && b.memoryStats().learned === 40);
  const bad = fresh();
  const hostile = [
    'not json', '{"format":"other","records":[]}', '[]', 'null', '{"format":"solvarium-agent-memory","records":"x"}', '"' + 'x'.repeat(100) + '"',
    JSON.stringify({ format: 'solvarium-agent-memory', v: 1, records: [
      { out: 'accepted', c: { type: 'construction', size: 'm', cal: '5d', eng: 'airl' }, ed: { op: 'multiply_duration', v: 0.8, s: 'Piling', m: 'ok' }, q: 'crash piling', t: T0 },        // valid
      { out: 'accepted', c: {}, ed: { op: 'x' }, q: 'no class' },                                                                                                                    // bad class
      { out: 'maybe', c: { type: 'construction', size: 'm', cal: '5d', eng: 'airl' }, ed: { op: 'multiply_duration' }, q: 'bad outcome' },
      { out: 'accepted', c: { type: 'construction', size: 'm', cal: '5d', eng: 'airl' }, ed: { op: 'multiply_duration', v: 'NaN' }, q: 'q'.repeat(100000) },                          // long text: cut, bad value: dropped
      { out: 'accepted', c: { type: 'construction', size: 'm', cal: '5d', eng: 'airl' }, ed: { op: 'a'.repeat(500) }, q: 'long op' },
      { out: 'accepted', __proto__: { polluted: 1 }, constructor: { prototype: { polluted: 2 } }, c: { type: 'construction', size: 'm', cal: '5d', eng: 'airl' }, ed: { op: 'set_duration', v: 3 }, q: 'proto', kb: { finish: 'a' } },
      42, null, 'x',
    ] }),
  ];
  let threw = false, tot = { added: 0, invalid: 0 };
  for (const h of hostile) { try { const x = bad.importMemory(h); tot.added += x.added; tot.invalid += x.invalid; } catch { threw = true; } }
  check('import: hostile and malformed input never throws', !threw);
  check('import: only the valid records get in; long text is cut; no prototype pollution', tot.added >= 1 && tot.added <= 3 && tot.invalid >= 4 && bad.memoryStats().learned === tot.added && ({}).polluted === undefined && JSON.parse(bad.exportMemory()).records.every(r => r.q.length <= 140 && r.ed.op.length <= 40), tot);
  const huge = JSON.stringify({ format: 'solvarium-agent-memory', v: 1, records: Array.from({ length: 60000 }, () => ({ out: 'accepted', c: { type: 'any', size: 'any', cal: 'any', eng: 'any' }, ed: { op: 'set_duration' }, q: 'x' })) });
  check('import: more than 50,000 records is refused', fresh().importMemory(huge).added === 0);
}

// ---------------------------------------------------------------- determinism, scale, timing
console.log('determinism and scale');
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const WORDS = Array.from({ length: 400 }, (_, i) => 'w' + i.toString(36) + 'x');
const TYPES = ['construction', 'offshore', 'surgery', 'manufacturing', 'software', 'generic'], SIZES = ['xs', 's', 'm', 'l', 'xl'], CALS = ['5d', '6d', '7d', 'mixed'], ENGS = ['airl', 'spider', 'none'];
const OPS = ['multiply_duration', 'add_duration_days', 'set_duration', 'delay_start', 'add_lag_after', 'set_resource', 'resequence', 'weather_downtime'];
const synth = (n, seed) => {
  const r = rng(seed), pick = (a) => a[Math.floor(r() ** 1.6 * a.length)];
  return Array.from({ length: n }, (_, i) => ent({
    cls: C(pick(TYPES), pick(SIZES), pick(CALS), pick(ENGS)),
    message: Array.from({ length: 5 }, () => pick(WORDS)).join(' ') + ' crash delay piling', scope: [pick(WORDS), pick(WORDS)],
    edit: { op: pick(OPS), value: Math.round(r() * 100) / 10, scope: pick(WORDS), summary: 's' + i },
    kpi: { before: { finish: 100, cost: 80 }, after: { finish: 100 - Math.round(r() * 30 - 5), cost: 80 - Math.round(r() * 10 - 2) }, unit: 'd' },
    outcome: r() < 0.7 ? 'accepted' : r() < 0.5 ? 'rejected' : 'undone', when: T0 - Math.floor(r() * 400) * DAY,
  }));
};
{
  const run = () => { const m = fresh({ cap: 500 }); for (const e of synth(900, 7)) m.recordOutcome(e); return m; };
  const a = run(), b = run(), ctx = { cls: C('construction', 'm', '5d', 'airl') };
  const qa = a.recall(ctx, 'w3x w9x crash delay', 8), qb = b.recall(ctx, 'w3x w9x crash delay', 8);
  check('determinism: same sequence, same store, same answers and ids', JSON.stringify(qa) === JSON.stringify(qb) && a.exportMemory() === b.exportMemory() && JSON.stringify(a.bestFor(ctx, 5)) === JSON.stringify(b.bestFor(ctx, 5)));
  check('determinism: asking twice gives the same answer', JSON.stringify(a.recall(ctx, 'w3x w9x crash delay', 8)) === JSON.stringify(qa));
}
{
  const N = 10000, store = mem();
  const m = M.createMemory({ storage: store, cap: N, now: () => T0, seed: true });
  const t0 = performance.now();
  const data = synth(N, 11);
  m.importMemory(JSON.stringify({ format: 'solvarium-agent-memory', v: 1, records: data.map(e => ({ out: e.outcome, src: 'chat', t: e.when, c: e.cls, q: e.message, sc: e.scope, ed: { op: e.edit.op, v: e.edit.value, s: e.edit.scope, m: e.edit.summary }, kb: e.kpi.before, ka: e.kpi.after, u: 'd' })) }));
  const built = performance.now() - t0;
  check('scale: 10,000 records loaded', m.memoryStats().learned === N, m.memoryStats().learned);
  const ctxs = [C('construction', 'm', '5d', 'airl'), C('offshore', 'l', '7d', 'spider'), C('surgery', 's', '5d', 'none'), C('software', 'xs', '6d', 'airl')];
  const r = rng(3), qs = Array.from({ length: 400 }, () => `${WORDS[Math.floor(r() ** 1.6 * 400)]} ${WORDS[Math.floor(r() ** 1.6 * 400)]} crash the piling delay`);
  for (let i = 0; i < 40; i++) m.recall({ cls: ctxs[i % 4] }, qs[i], 5);   // warm up the JIT
  const times = []; for (let i = 0; i < qs.length; i++) { const s = performance.now(); m.recall({ cls: ctxs[i % 4] }, qs[i], 5); times.push(performance.now() - s); }
  times.sort((x, y) => x - y);
  const p95 = times[Math.floor(times.length * 0.95)], p50 = times[Math.floor(times.length / 2)];
  console.log(`      recall @${N}: p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${times[times.length - 1].toFixed(3)} ms; build ${built.toFixed(0)} ms`);
  check('timing: recall p95 under 5 ms at 10,000 records', p95 < 5, p95);
  const bt = []; for (let i = 0; i < 100; i++) { const s = performance.now(); m.bestFor({ cls: ctxs[i % 4] }, 3); bt.push(performance.now() - s); }
  bt.sort((x, y) => x - y);
  console.log(`      bestFor @${N}: p50 ${bt[50].toFixed(3)} ms, p95 ${bt[95].toFixed(3)} ms`);
  check('timing: bestFor p95 under 5 ms at 10,000 records', bt[95] < 5, bt[95]);
  const l0 = performance.now(); const back = M.createMemory({ storage: store, cap: N, now: () => T0 }); const loadMs = performance.now() - l0;
  console.log(`      load from storage: ${loadMs.toFixed(0)} ms, stored ${(store.getItem('airl.agent.memory.v1').length / 1e6).toFixed(2)} MB`);
  check('timing: the stored ring reloads in under 1.5 s', back.memoryStats().learned === N && loadMs < 1500, loadMs);
  const w0 = performance.now(); for (let i = 0; i < 20; i++) m.recordOutcome(ent({ message: 'extra ' + i })); const per = (performance.now() - w0) / 20;
  console.log(`      recordOutcome with a 10,000 ring: ${per.toFixed(1)} ms each (whole ring rewritten)`);
  check('timing: one record into a full ring stays under 250 ms', per < 250, per);
  const ms = m.memoryStats();
  check('stats: counts by outcome, engine and type', ms.total === ms.learned + ms.seed && ms.byOutcome.accepted > 0 && ms.byEngine.airl > 0 && ms.byType.construction > 0 && ms.bytes > 0 && ms.cap === N, ms);
}

// ---------------------------------------------------------------- storage failures, lessons, rerank, default instance
console.log('robustness');
{
  const boom = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const m = M.createMemory({ storage: boom, now: () => T0, seed: false });
  let r; try { r = m.recordOutcome(ent()); } catch { r = 'threw'; }
  check('storage that throws: still records and recalls in memory', r && r !== 'threw' && m.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash piling', 1).length === 1);
  check('storage with junk in the key: starts empty', (() => { const s = mem(); s.setItem('airl.agent.memory.v1', '{{{'); return M.createMemory({ storage: s, seed: false }).memoryStats().learned === 0; })());
  let quota = 0; const tight = { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { if (v.length > 6000) { quota++; throw new Error('QuotaExceededError'); } this._m.set(k, v); } };
  const q = M.createMemory({ storage: tight, now: () => T0, seed: false });
  for (let i = 0; i < 60; i++) q.recordOutcome(ent({ message: 'quota ' + i }));
  check('quota: a full storage drops the worst records and keeps going', quota > 0 && q.memoryStats().learned > 0 && q.memoryStats().learned < 60 && (tight.getItem('airl.agent.memory.v1') || '').length <= 6000, [quota, q.memoryStats().learned]);
  check('input: bad entries are refused, not stored', (() => { const x = fresh(); return x.recordOutcome(null) === null && x.recordOutcome({}) === null && x.recordOutcome(ent({ outcome: 'maybe' })) === null && x.recordOutcome(ent({ edit: null })) === null && x.recordOutcome(ent({ cls: null, project: null })) === null && x.memoryStats().learned === 0; })());
  check('input: project + engine derive the class, KPIs optional', (() => { const x = fresh(); const rec = x.recordOutcome({ project: E.datasets.construction(), engine: 'spider', message: 'accelerate piling', edit: { op: 'multiply_duration', value: 0.9 }, outcome: 'rejected', source: 'template' }); return rec && rec.cls.eng === 'spider' && rec.cls.type === 'construction' && rec.source === 'template' && rec.gain === null; })());
}
{
  const m = fresh();
  const lessons = [
    { id: 'l1', when: T0, project: 'P', version: 'U1', request: 'Delay #Piling by 10 days', summary: 'Delay Piling', impact: '120d -> 130d (+10d)', nodes: ['n:piling'] },
    { id: 'l2', when: T0, project: 'P', request: 'Accelerate facade by 20 percent', summary: 'Facade 20 % shorter', impact: '130d → 124d (−6d)', nodes: ['n:facade'] },
    { id: 'l3', when: T0, project: 'P', kind: 'analysis', record: { key: 'risks' }, request: 'Identify risks', impact: '', nodes: [] },
    { id: 'l4', when: T0, request: '', impact: '' }, null,
  ];
  const n1 = m.migrateLessons(lessons), n2 = m.migrateLessons(lessons);
  const hit = m.recall({ cls: C('any', 'any', 'any', 'any') }, 'accelerate the facade', 3);
  check('lessons: edit lessons become accepted memories once; analysis and empty ones are skipped', n1 === 2 && n2 === 0 && m.memoryStats().learned === 2, [n1, n2]);
  check('lessons: impact text gives the KPIs, the lesson id is kept', hit[0] && hit[0].lid === 'l2' && hit[0].finish.before === 130 && hit[0].finish.after === 124 && hit[0].gain > 0, hit[0]);
  check('lessons: a recalled lid can be excluded to avoid showing it twice', m.recall({ cls: C('any', 'any', 'any', 'any') }, 'accelerate the facade', 3, { exclude: ['l2'] }).every(h => h.lid !== 'l2'));
}
{
  const hits = [{ id: 'a', score: 1.0 }, { id: 'b', score: 0.8 }, { id: 'c', score: 0.2 }];
  const r = M.applyRerank(hits, { c: 1, b: 0.1 }, 2, 0.5);
  check('rerank: Jev scores blend with the memory score, k limits', r.map(h => h.id).join() === 'a,c', r.map(h => h.id));
  check('rerank: with mix 0 or no scores the order is unchanged; missing scores keep the memory score; deterministic', M.applyRerank(hits, { c: 1 }, 3, 0).map(h => h.id).join() === 'a,b,c' && M.applyRerank(hits, {}, 3).map(h => h.id).join() === 'a,b,c' && M.applyRerank(hits, null, 2).length === 2 && M.applyRerank(hits, { a: 0, b: 1 }, 3, 1).map(h => h.id).join() === 'b,c,a');
}
{
  const store = mem(); Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true, writable: true });
  M.resetMemory();
  const r = M.recordOutcome(ent());
  check('default instance: the module functions use localStorage', r && store._m.has('airl.agent.memory.v1') && M.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash piling', 1).length === 1 && M.memoryStats().learned === 1 && M.bestFor({ cls: C('construction', 'm', '5d', 'airl') }, 1).length === 1 && JSON.parse(M.exportMemory()).records.length === 1 && M.importMemory(M.exportMemory()).added === 0);
  Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true }); M.resetMemory();
  check('default instance: without any storage it still works in memory', M.recordOutcome(ent()) !== null && M.memoryStats().learned === 1);
  M.resetMemory();
}
console.log('no network, no client data');
{
  const calls = [];
  const saved = { fetch: globalThis.fetch, XHR: globalThis.XMLHttpRequest, WS: globalThis.WebSocket, beacon: globalThis.navigator && globalThis.navigator.sendBeacon };
  globalThis.fetch = (...a) => { calls.push(['fetch', a[0]]); throw new Error('network is off'); };
  globalThis.XMLHttpRequest = function () { calls.push(['xhr']); throw new Error('network is off'); };
  globalThis.WebSocket = function () { calls.push(['ws']); throw new Error('network is off'); };
  const m = M.createMemory({ storage: mem(), now: () => T0 });
  m.recordOutcome(ent()); m.recall({ cls: C('construction', 'm', '5d', 'airl') }, 'crash piling', 3); m.bestFor({ cls: C('construction', 'm', '5d', 'airl') }, 3); m.importMemory(m.exportMemory()); m.migrateLessons([]); m.memoryStats();
  Object.assign(globalThis, { fetch: saved.fetch, XMLHttpRequest: saved.XHR, WebSocket: saved.WS });
  check('no network: no fetch / XHR / WebSocket during record, recall, best, import, export', calls.length === 0, calls);
  const dir = new URL('../src/agent/memory/', import.meta.url);
  const files = fs.readdirSync(dir).filter(f => /\.(js|ts)$/.test(f));
  const src = files.map(f => fs.readFileSync(new URL(f, dir), 'utf8').split(/\r?\n/).filter(l => !/^\s*\/\//.test(l)).join('\n')).join('\n');
  check('no network: the sources never name fetch / XMLHttpRequest / WebSocket / sendBeacon / import()', !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\b|\bimport\s*\(/.test(src));
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map(x => x[1]);
  check('layering: the memory modules import only each other (pure, light)', imports.every(i => /^\.\/[\w]+\.(js|ts)$/.test(i)), imports.filter(i => !/^\.\/[\w]+\.(js|ts)$/.test(i)));
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
