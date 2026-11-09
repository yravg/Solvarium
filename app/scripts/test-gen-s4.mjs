// Intelligent Scheduling S4 (docs/roadmap/intelligent-scheduling.md; PRD rev B 8.5, acceptance 5; board IS09): regeneration keeps ids, progress,
// hand edits, manual tasks and their links; started work is never deleted; % DUR lags are recomputed. Hand-computed, synthetic.
// Run through scripts/test-gen.mjs (npm run test:gen); exports run() -> failures.
import { generate } from '../src/analysis/gen/generate.js';
import { writeGenerated } from '../src/analysis/gen/template.js';
import { regenerate, diffRows, started } from '../src/analysis/gen/regen.js';
import { solveCPM } from '../src/engine/engine.js';

export async function run() {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  const B = ['B1', 'B2'], L = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'], M = [['C', 'Columns'], ['Bm', 'Beams'], ['S', 'Slabs'], ['W', 'Walls']];
  const scope1 = B.flatMap(b => L.flatMap(l => M.map(([c]) => ({ id: b + l + c, code: c, qty: c === 'S' ? 62 : 10, tags: { bld: b, lvl: l } }))));
  const input = (scope) => ({ scope, costItems: { S: { unitCost: 140 } },
    methodology: { items: M.map(([c, n]) => ({ id: c, name: n, level: 2, codes: [c], ...(c === 'S' ? { dailyOutput: 10 } : {}) })), links: [['C', 'Bm'], ['Bm', 'S'], ['S', 'W']].map(([p, s]) => ({ pred: p, succ: s, type: 'FS', lag: 0 })) },
    zoneSets: [{ id: 'bld', name: 'Buildings', items: B.map(b => ({ id: b, name: b, match: { bld: b } })), links: [] },
      { id: 'lvl', name: 'Levels', items: L.map(l => ({ id: l, name: l, match: { lvl: l } })), links: L.slice(1).map((l, i) => ({ pred: L[i], succ: l, type: 'FS', lag: 30, lagType: 'pct', copyToChildren: true })) }],
    template: { rules: [{ kind: 'zone', set: 'bld' }, { kind: 'zone', set: 'lvl' }, { kind: 'meth', level: 2 }] }, settings: { hoursPerDay: 8, defaultHours: 40 } });

  console.log('S4: acceptance 5, regeneration after a scope change (IS09)');
  const g1 = generate(input(scope1));
  const w = writeGenerated(null, g1);
  const p1 = w.project, idOf = (k) => p1.activities.find(a => a.gen.key === k).id;
  ok(g1.ok && p1.activities.length === 48, 'generation 1: 48 tasks (2 buildings x 6 levels x 4 items)');
  // hand work on version 1: progress, a duration typed by hand, a manual crane with an SS link, a manual task linked to a task that will go
  const walls5 = idOf('W|B2|L5'), cols2 = idOf('C|B2|L2'), beams2 = idOf('Bm|B2|L2'), slab3 = idOf('S|B1|L3');
  p1.activities = p1.activities.map(a => (a.id === walls5 ? { ...a, status: 'Active', actStart: 2, remain: 3 } : a.id === cols2 ? { ...a, dur: 7 } : a));
  p1.activities.push({ id: 'CR', name: 'Tower crane', dur: 30, preds: [{ id: idOf('C|B1|L1'), type: 'SS', lag: 0 }], req: {}, cal: 'wd5' });
  p1.activities.push({ id: 'INS', name: 'Inspection', dur: 1, preds: [{ id: beams2, type: 'FS', lag: 0 }], req: {}, cal: 'wd5' });
  ok(solveCPM(p1).ok && started(p1.activities.find(a => a.id === walls5)), 'version 1 with hand edits solves; Walls B2 L5 is started');
  // BoQ rev 2: 10 rows gone (Beams and Walls of Building 2, levels 1-5) and Slabs B1 L3 62 -> 90 m3
  const gone = new Set(['L1', 'L2', 'L3', 'L4', 'L5'].flatMap(l => ['B2' + l + 'Bm', 'B2' + l + 'W']));
  const scope2 = scope1.filter(s => !gone.has(s.id)).map(s => (s.id === 'B1L3S' ? { ...s, qty: 90 } : s));
  const g2 = generate(input(scope2));
  const r = regenerate(p1, g2);
  const row = (id) => r.rows.find(x => x.id === id), act = (id) => r.project.activities.find(a => a.id === id);
  ok(r.ok && r.counts.removed + r.counts.flagged === 10 && r.counts.removed === 9 && r.counts.flagged === 1 && r.counts.added === 0, '10 rows removed = 10 changes: 9 tasks removed, 1 started task kept and flagged (' + JSON.stringify(r.counts) + ')');
  ok(act(walls5) && act(walls5).gen.removed && act(walls5).actStart === 2 && act(walls5).status === 'Active' && row(walls5).kind === 'flagged', 'started work is never deleted: Walls B2 L5 stays with its progress, flagged "scope removed"');
  const cr = act('CR');
  ok(cr && cr.preds.length === 1 && cr.preds[0].type === 'SS' && cr.preds[0].id === idOf('C|B1|L1') && row('CR').kind === 'manual', 'the manual crane task and its SS link are kept untouched');
  ok(act('INS') && act('INS').preds.length === 0 && r.counts.linksRemoved >= 1 && !act(beams2), 'a manual link into a removed task goes with it (counted); the manual task stays');
  ok(act(cols2).dur === 7 && row(cols2).kind === 'kept' && act(idOf('C|B1|L2')).dur === 5, 'a duration typed by hand (Columns B2 L2, 7 d) is kept; untouched durations stay generated');
  const s3 = act(slab3);
  ok(s3.volume === 90 && s3.gen.qty === 90 && s3.dur === 9 && s3.id === slab3 && row(slab3).what.some(x => x === 'qty 62 → 90') && row(slab3).what.some(x => x === 'duration 7 → 9 d'), 'Slabs B1 L3: same id, qty 62 → 90, duration 7 → 9 d (90 m3 at 10 a day, 72 h)');
  // % DUR lag: Slabs L3 -> Slabs L4 (zone link, 30 % of the predecessor): 30 % of 49.6 h = 14.88 h (2 d) -> 30 % of 72 h = 21.6 h (3 d)
  const s4 = act(idOf('S|B1|L4')), lagIn = s4.preds.find(p => p.id === slab3);
  ok(lagIn && Math.abs(lagIn.gen.lagH - 21.6) < 1e-9 && lagIn.lag === 3 && lagIn.gen.lagPct === 30 && row(s4.id).what.some(x => /lag 14\.88 h → 21\.6 h \(30 % of the predecessor\)/.test(x)), '% DUR lag recomputed: 14.88 h → 21.6 h (3 d), 30 % of the new predecessor hours');
  const relinks = r.project.activities.flatMap(a => a.preds.filter(p => p.gen && p.gen.origin === 'relink'));
  ok(relinks.length === 5 && act(idOf('S|B2|L1')).preds.some(p => p.id === idOf('C|B2|L1') && p.gen.origin === 'relink'), 'Building 2 without Beams: Columns -> Slabs relinked on 5 levels');
  ok(new Set(r.project.activities.map(a => a.id)).size === r.project.activities.length && r.project.activities.length === 48 - 9 + 2 && solveCPM(r.project).ok, 'ids unique; 41 tasks (48 - 9 + 2 manual); the result solves');
  ok(p1.activities.find(a => a.id === beams2) && p1.activities.length === 50, 'the input project is not changed (Cancel changes nothing)');
  const keepAll = regenerate(p1, g2, { removeUnstarted: false });
  ok(keepAll.counts.removed === 0 && keepAll.counts.flagged === 10 && keepAll.project.activities.length === 50, 'with the tick off, every task of removed scope stays, flagged (10)');
  const add = regenerate(writeGenerated(null, g2).project, g1);
  ok(add.ok && add.counts.added === 10 && add.rows.filter(x => x.kind === 'added').every(x => /^G\d+$/.test(x.id)) && solveCPM(add.project).ok, 'scope added back: 10 tasks added with fresh ids; solves');
  const d = diffRows(r.rows);
  ok(d[0].join() === 'Kind,Id,Task,What changes,Why' && d.length === r.rows.length + 1, 'the diff exports as sheet rows (header + one per task)');
  ok(!regenerate({ activities: [{ id: 'A', preds: [] }] }, g2).ok && !regenerate(p1, { ok: false }).ok, 'a schedule not generated, or a generation with a cycle, is refused');
  return fails;
}
