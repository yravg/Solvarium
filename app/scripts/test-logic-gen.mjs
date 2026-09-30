// test:logic-gen — AI logic repair, deterministic candidate engine (Hub T-logic-gen).
// A schedule with no real logic (BUN4-style: only resource links) gets P6/Spider-style FS logic, a continuous
// longest path and zero open ends. Real links are never touched; loops are never created.
import * as E from '../src/engine/engine.js';
import { detectNoLogic, generateLogic, applyLogic, scoreLogic } from '../src/analysis/logic/generate.js';
import { reviewPrompt, applyReview, runRepair } from '../src/analysis/logic/review.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const cal = { C: E.makeCalendar('C', 'C', [1, 1, 1, 1, 1, 1, 1], 0, 400) };
// [id, dur, start, req, wbs, preds]
const mk = (rows) => ({ key: 't', name: 't', unit: 'd', horizon: 400, defaultCal: 'C', dataDate: 0, calendars: cal,
  resources: [{ id: 'CRANE', cap: 1 }, { id: 'CREW', cap: 1 }, { id: 'DIVE', cap: 1 }],
  activities: rows.map(([id, dur, , req, wbs, preds]) => ({ id, name: id, dur, cal: 'C', req: req || {}, wbs: wbs || '', preds: (preds || []).map(p => ({ id: p, type: 'FS', lag: 0 })) })) });
const dates = (rows) => Object.fromEntries(rows.map(([id, dur, s]) => [id, { start: s, finish: s + dur }]));

const rows = [
  ['A', 3, 0, { CRANE: 1 }, 'W1'], ['B', 4, 3, { CRANE: 1, CREW: 1 }, 'W1'], ['C', 2, 7, { CREW: 1 }, 'W2'],
  ['D', 5, 0, { DIVE: 1 }, 'W2'], ['E', 2, 5, { DIVE: 1, CRANE: 1 }, 'W2'], ['F', 2, 9, { CREW: 1 }, 'W3'],
];

console.log('detection');
{
  const p = mk(rows);
  const d = detectNoLogic(p);
  ok(d.needed === true && d.openEnds >= 5, `no logic at all is flagged (${d.openEnds} open ends)`);
  const chain = mk([['A', 1, 0, {}, '', []], ['B', 1, 1, {}, '', ['A']], ['C', 1, 2, {}, '', ['B']]]);
  ok(detectNoLogic(chain).needed === false, 'a clean chain is not flagged');
}

console.log('depth 1: resource chain + open-end closure');
{
  const p = mk(rows), r = generateLogic(p, { depth: 1, dates: dates(rows) });
  ok(r.links.length > 0 && r.links.every(l => l.type && l.rule && l.from !== l.to), 'links carry a type and the rule that made them');
  ok(r.links.some(l => l.from === 'A' && l.to === 'B' && l.rule === 'resource'), 'CRANE: A (day 0) comes before B (day 3)');
  ok(!r.links.some(l => l.from === 'B' && l.to === 'A'), 'never the reverse of the date order');
  const q = applyLogic(p, r.links);
  ok(E.solveCPM(q).ok === true, 'the result is loop-free (CPM solves)');
  const s = scoreLogic(q);
  ok(s.openStarts === 0 && s.openEnds === 0, `zero open ends after closure (start ${s.openStarts}, end ${s.openEnds})`);
  ok(s.continuousLongestPath === true && s.longestPath.length >= 3, `one continuous longest path start→finish (${s.longestPath.join('>')})`);
  ok(p.activities.every(a => a.preds.length === 0), 'the input project is not mutated');
}

console.log('real links are preserved and loops rejected');
{
  const withReal = mk([['A', 3, 0, { CRANE: 1 }, '', []], ['B', 4, 3, { CRANE: 1 }, '', ['A']], ['C', 2, 7, { CRANE: 1 }, '', ['B']]]);
  const r = generateLogic(withReal, { depth: 1, dates: dates([['A', 3, 0], ['B', 4, 3], ['C', 2, 7]]) });
  ok(!r.links.some(l => (l.from === 'A' && l.to === 'B') || (l.from === 'B' && l.to === 'C')), 'already linked pairs are not duplicated');
  ok(!r.links.some(l => l.from === 'A' && l.to === 'C' && l.rule === 'resource'), 'no redundant A→C when A→B→C already exists');
  const q = applyLogic(withReal, r.links);
  ok(q.activities.find(a => a.id === 'B').preds.some(x => x.id === 'A'), 'existing predecessor kept');
  // conflicting dates (later activity listed first) must not create a loop with real logic
  const tricky = mk([['A', 2, 0, { CRANE: 1 }, '', ['B']], ['B', 2, 5, { CRANE: 1 }, '', []]]);
  const t = generateLogic(tricky, { depth: 1, dates: dates([['A', 2, 0], ['B', 2, 5]]) });
  ok(E.solveCPM(applyLogic(tricky, t.links)).ok, 'a date-ordered link that would close a loop is dropped');
}

console.log('depth and passes');
{
  const p = mk(rows), dt = dates(rows);
  const d1 = generateLogic(p, { depth: 1, dates: dt }), d2 = generateLogic(p, { depth: 2, dates: dt }), d3 = generateLogic(p, { depth: 3, dates: dt });
  ok(d2.links.some(l => l.rule === 'wbs') && !d1.links.some(l => l.rule === 'wbs'), 'depth 2 adds WBS sequencing, depth 1 does not');
  ok(d3.checks && d3.checks.loops === 0 && Array.isArray(d3.checks.dateConflicts), 'depth 3 reports loop and date-conflict checks');
  const a = JSON.stringify(generateLogic(p, { depth: 2, dates: dt, pass: 0 }).links);
  ok(a === JSON.stringify(generateLogic(p, { depth: 2, dates: dt, pass: 0 }).links), 'same inputs and pass → identical result');
  const passes = [0, 1, 2].map(k => JSON.stringify(generateLogic(p, { depth: 2, dates: dt, pass: k }).links));
  ok(new Set(passes).size > 1, 'a different pass tries a different ordering');
  ok([0, 1, 2].every(k => scoreLogic(applyLogic(p, generateLogic(p, { depth: 2, dates: dt, pass: k }).links)).openEnds === 0), 'every pass still closes all open ends');
}

console.log('baseline preserved');
{
  const p = mk(rows), dt = dates(rows);
  const base = E.solveCPM(mk([['A', 3, 0, { CRANE: 1 }, '', []], ['B', 4, 3, { CRANE: 1 }, '', ['A']]]));
  const r = generateLogic(mk([['A', 3, 0, { CRANE: 1 }, '', []], ['B', 4, 3, { CRANE: 1 }, '', ['A']], ['X', 1, 8, {}, '', []]]), { depth: 3, dates: { A: { start: 0, finish: 3 }, B: { start: 3, finish: 7 }, X: { start: 8, finish: 9 } } });
  ok(r.links.every(l => !(l.to === 'B')) || r.links.filter(l => l.to === 'B').every(l => l.from !== 'A'), 'depth 3 does not rewire an activity that already has real predecessors');
  ok(base.ok, 'baseline CPM unaffected');
}

console.log('AI review layer (validated, never trusted)');
{
  const p = mk(rows), dt = dates(rows);
  const base = generateLogic(p, { depth: 2, dates: dt });
  const pr = reviewPrompt(p, base.links);
  ok(/resource/.test(pr.user) && pr.system.includes('JSON'), 'the prompt lists candidate links with their rule and asks for JSON');
  const rm = base.links.find(l => l.rule === 'resource');
  const bad = { remove: [rm.from + '>' + rm.to, 'ZZ>YY'], add: [{ from: 'A', to: 'NOPE', type: 'FS' }, { from: 'C', to: 'A', type: 'FS', reason: 'x' }, { from: 'A', to: 'A', type: 'FS' }] };
  const rev = applyReview(p, base.links, '```json ' + JSON.stringify(bad) + ' ```');
  ok(!rev.links.some(l => l.from === rm.from && l.to === rm.to), 'a removal the model asked for is honoured');
  ok(!rev.links.some(l => l.to === 'NOPE' || l.from === l.to), 'unknown ids and self links are ignored');
  ok(rev.rejected >= 2, `bad suggestions are counted (${rev.rejected})`);
  ok(applyReview(p, base.links, 'not json at all').links.length === base.links.length, 'unparseable reply → candidates unchanged');
  ok(scoreLogic(applyLogic(p, rev.links)).ok, 'the reviewed network still solves');
  const out = await runRepair(p, { depth: 2, passes: 3, dates: dt, chat: async () => JSON.stringify({ remove: [], add: [] }) });
  ok(out.passes.length === 3 && out.best >= 0 && out.passes.every(x => x.score && x.reviewed), '3 passes, each scored and reviewed');
  ok(out.passes[out.best].score.score === Math.min(...out.passes.map(x => x.score.score)), 'the best pass has the lowest score');
  const none = await runRepair(p, { depth: 1, passes: 1, dates: dt, chat: null });
  ok(none.passes.length === 1 && !none.passes[0].reviewed, 'no model connected → rules only');
  const boom = await runRepair(p, { depth: 1, passes: 1, dates: dt, chat: async () => { throw new Error('offline'); } });
  ok(boom.passes.length === 1 && boom.passes[0].note, 'a model error falls back to the rules result and says so');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
