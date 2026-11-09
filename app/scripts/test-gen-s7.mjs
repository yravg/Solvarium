// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; boards IS10, IS13, IS15, IS16, IS17): task activities with daily output Sum / Max
// and time-based cost, range levelling (delay, stretch, subsets), library packages, scope update and cost versions with snapshots. Hand-computed,
// synthetic. Run through scripts/test-gen.mjs; exports run() -> failures.
import { actDays, taskDuration, taskCost, applyActivities, rowsBehind } from '../src/analysis/gen/taskActs.js';
import { usage, levelRange } from '../src/analysis/gen/levelRange.js';
import { exportPackage, checkPackage, importPlan, applyImport, matchScope, updateScope, KIND } from '../src/analysis/gen/library.js';
import { costVersion, bindCost, compareCost, snapshot } from '../src/analysis/gen/costVersions.js';
import { generate } from '../src/analysis/gen/generate.js';
import { writeGenerated } from '../src/analysis/gen/template.js';
import { solveCPM, makeCalendar } from '../src/engine/engine.js';

export async function run() {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

  console.log('S7: task activities, daily output Sum / Max, time-based cost (IS10)');
  { const rows = [{ name: 'Formwork', qty: 420, dailyOutput: 60, crew: 2, unitCost: 18 }, { name: 'Rebar', qty: 8.4, dailyOutput: 2, crew: 1, unitCost: 950 }, { name: 'Pour', qty: 70, dailyOutput: 35, crew: 1, unitCost: 140 }, { name: 'Pump', timeBased: true, unitCost: 1000 }];
    ok(actDays(rows[0]) === 3.5 && Math.abs(actDays(rows[1]) - 4.2) < 1e-9 && actDays(rows[2]) === 2 && actDays(rows[3]) === null, 'd = qty / daily output / crew: formwork 3.5, rebar 4.2, pour 2; the pump is time-based');
    const mx = taskDuration(rows, 'max'), sm = taskDuration(rows, 'sum');
    ok(Math.abs(mx.raw - 4.2) < 1e-9 && mx.days === 5 && Math.abs(sm.raw - 9.7) < 1e-9 && sm.days === 10 && taskDuration(rows, 'off') === null, 'Max = 4.2 d, rounded up to 5 d; Sum = 9.7 d -> 10 d; Off computes nothing');
    const c = taskCost(rows, 5);
    ok(c.timeCost === 5000 && Math.round(c.qtyCost) === 420 * 18 + 8.4 * 950 + 70 * 140 && c.total === c.qtyCost + 5000, 'time-based cost: 5 d x 1,000 = 5,000; quantity cost 7,560 + 7,980 + 9,800');
    const p = { activities: [{ id: 'A', dur: 3, genActs: { rows } }, { id: 'B', dur: 3 }] };
    const r = applyActivities(p, ['A', 'B'], 'max');
    ok(r.changed.length === 1 && r.changed[0].to === 5 && r.project.activities[0].dur === 5 && r.project.activities[0].genActs.mode === 'max' && p.activities[0].dur === 3, 'Update duration of selected leaf tasks: A 3 -> 5 d; B has no activities; input unchanged');
    const proj = { activities: [{ id: 'G1', gen: { rows: ['R1', 'R2'] } }] }, boq = { scope: [{ id: 'R1', code: 'SLB', qty: 62 }, { id: 'R2', code: 'SLB', qty: 8 }, { id: 'R3', code: 'X', qty: 1 }], costItems: { SLB: { unitCost: 140 } } };
    const b = rowsBehind(proj, boq, 'G1');
    ok(b.rows.length === 2 && b.qty === 70 && b.cost === 9800, 'Scope and quantities: the 2 BoQ rows behind the task, 70 m3, 9,800');
  }

  console.log('S7: level a range, resource and task subsets, delay or stretch (IS13)');
  { const H = 60, cal = makeCalendar('c', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H);
    const base = (acts) => ({ key: 'x', name: 'x', unit: 'wd', horizon: H, defaultCal: 'c', calendars: { c: cal }, resources: [{ id: 'crew', name: 'Crew', cap: 99 }], activities: acts, dayCost: 0 });
    const three = base(['A', 'B', 'C'].map(id => ({ id, name: id, dur: 2, preds: [], req: { crew: 1 }, cal: 'c' })));
    const c0 = solveCPM(three);
    ok(usage(three, c0, 'crew', 0) === 3 && usage(three, c0, 'crew', 2) === 0, '3 parallel tasks of 1 crew on days 0-1: usage 3 on day 0');
    const d = levelRange(three, { from: 0, to: 20, limits: { crew: 2 }, mode: 'delay' });
    ok(d.ok && d.before.crew === 3 && d.after.crew === 2 && d.delayed.length === 1 && d.delayed[0].id === 'C' && d.delayed[0].to === 2 && d.cpm.S.C === 2, 'delay: limit 2, C (last of the ties) starts on day 2; peak 3 -> 2');
    const sub = levelRange(three, { from: 0, to: 20, limits: { crew: 2 }, ids: ['A'], mode: 'delay' });
    ok(sub.delayed.map(x => x.id).join() === 'A' && sub.cpm.S.A === 2 && sub.cpm.S.C === 0, 'task subset {A}: only A moves');
    const out = levelRange(three, { from: 5, to: 20, limits: { crew: 2 } });
    ok(out.delayed.length === 0 && out.after.crew === 0 && out.cpm.S.C === 0, 'a range after the overload: nothing moves (tasks outside the range are frozen)');
    const two = base(['A', 'B'].map(id => ({ id, name: id, dur: 2, preds: [], req: { crew: 2 }, cal: 'c' })));
    const s = levelRange(two, { from: 0, to: 20, limits: { crew: 3 }, mode: 'stretch' });
    ok(s.stretched.length === 1 && s.stretched[0].id === 'B' && s.stretched[0].units2 === 1 && s.stretched[0].dur2 === 4 && s.after.crew === 3 && s.delayed.length === 0, 'stretch: B goes from 2 crews x 2 d to 1 crew x 4 d (work 4 kept), peak 4 -> 3, nothing delayed');
    const lnk = base([{ id: 'A', name: 'A', dur: 2, preds: [], req: { crew: 1 }, cal: 'c' }, { id: 'B', name: 'B', dur: 2, preds: [], req: { crew: 1 }, cal: 'c' }, { id: 'D', name: 'D', dur: 1, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'c' }]);
    const l = levelRange(lnk, { from: 0, to: 20, limits: { crew: 1 } });
    ok(l.cpm.S.D >= l.cpm.F.B && l.after.crew === 1 && solveCPM(l.project).ok, 'links hold: D still follows B after levelling');
  }

  console.log('S7: library export / import packages (IS15)');
  { const m = { id: 'frame', name: 'Concrete frame', items: [{ id: 'C', name: 'Columns', level: 2, codes: ['COL'], dailyOutput: 5 }, { id: 'S', name: 'Slabs', level: 2, codes: ['SLB'] }], links: [{ pred: 'C', succ: 'S', type: 'FS', lag: 0 }] };
    const lib = { methodologies: [m], zoneSets: [{ id: 'lvl', name: 'Levels', items: [], links: [] }, { id: 'sec', name: 'Section', fromBoq: true, items: [], links: [] }], templates: [{ id: 't', name: 'Frame by level', methodology: 'frame', rules: [{ kind: 'zone', set: 'lvl' }, { kind: 'meth', level: 2 }] }] };
    const pkg = exportPackage(lib, { methodologies: ['frame'], zoneSets: ['lvl'], templates: ['t'] });
    ok(pkg.kind === KIND && pkg.methodologies.length === 1 && pkg.zoneSets.length === 1 && pkg.templates.length === 1 && checkPackage(pkg).ok, 'export: one package with the picked objects; it checks clean');
    const bare = exportPackage(lib, { methodologies: ['frame'] }, { withCodes: false });
    ok(bare.methodologies[0].items.every(i => !i.codes.length && i.dailyOutput === undefined), 'without cost item codes and daily outputs');
    ok(!checkPackage({ kind: 'x' }).ok && /neither/.test(checkPackage({ ...pkg, methodologies: [] }).errors.join()) && /loop/.test(checkPackage({ ...pkg, methodologies: [{ ...m, links: [...m.links, { pred: 'S', succ: 'C', type: 'FS', lag: 0 }] }] }).errors.join()), 'a wrong kind, a template without its methodology, a loop: refused with a message');
    const plan = importPlan(lib, pkg, ['COL']);
    ok(plan.rows.every(r => r.exists && r.action === 'skip') && plan.missingCodes.join() === 'SLB', 'into the same project: everything exists (default Skip); cost item SLB is missing and listed, not created');
    const both = applyImport(lib, pkg, { 'methodologies:frame': 'both', 'templates:t': 'both' });
    const copyT = both.templates.find(t => t.id === 't-2');
    ok(both.methodologies.map(x => x.name).join() === 'Concrete frame,Concrete frame 2' && copyT && copyT.methodology === 'frame-2' && copyT.name === 'Frame by level 2', 'Keep both: "Concrete frame 2" and its template copy points at it');
    const rep = applyImport(lib, { ...pkg, methodologies: [{ ...m, name: 'Frame v2' }] }, { 'methodologies:frame': 'replace' });
    ok(rep.methodologies.length === 1 && rep.methodologies[0].name === 'Frame v2' && lib.methodologies[0].name === 'Concrete frame', 'Replace swaps the object; the library given is not changed');
  }

  console.log('S7: scope update, old to new source (IS16)');
  { const old = [{ id: 'R1', code: 'SLB', qty: 62, tags: { level: 'L3' } }, { id: 'R2', code: 'WAL', qty: 10, tags: { level: 'L6' } }, { id: 'R3', code: 'COL', qty: 5, tags: { level: 'L1' } }];
    const neu = [{ id: 'R1', code: 'SLB', qty: 70, desc: 'renamed', tags: { level: 'L3' } }, { id: 'R2', code: 'COL', qty: 5, tags: { level: 'L1' } }, { id: 'R3', code: 'PAR', qty: 3, tags: { level: 'L6' } }];
    const m = matchScope(old, neu);
    ok(m.pairs.length === 2 && m.changed.length === 1 && m.changed[0][1].qty === 70 && m.added.map(s => s.code).join() === 'PAR' && m.missing.map(s => s.code).join() === 'WAL', 'match by code and zone tags: 2 matched (1 qty change), 1 new (PAR), 1 missing (WAL); row numbers and descriptions do not matter');
    ok(updateScope(old, neu, 'delete').length === 3 && updateScope(old, neu, 'keep').some(s => s.code === 'WAL'), 'missing rows: Delete drops WAL; Keep keeps it');
    const tagged = updateScope(old, neu, 'tag'), w = tagged.find(s => s.code === 'WAL');
    ok(w && w.tags.status === 'removed' && w.id === 'R2-old' && new Set(tagged.map(s => s.id)).size === tagged.length, 'Keep and tag: WAL kept with status "removed" and a fresh id');
  }

  console.log('S7: cost versions, binding, compare, monthly snapshot (IS17)');
  { const scope = [{ id: 'R1', code: 'SLB', qty: 60, tags: { l: 'L1' } }, { id: 'R2', code: 'WAL', qty: 10, tags: { l: 'L1' } }];
    const rev1 = { scope, costItems: { SLB: { unitCost: 100 }, WAL: { unitCost: 50 } }, boq: { file: 'rev1.xlsx' } };
    const rev2 = { scope: [...scope, { id: 'R3', code: 'PAR', qty: 2, tags: { l: 'L1' } }], costItems: { SLB: { unitCost: 110 }, PAR: { unitCost: 200 } }, boq: { file: 'rev2.xlsx' } };
    const v1 = costVersion(rev1, { id: 'tender', name: 'Tender' }), v2 = costVersion(rev2, { id: 'd2', name: 'Design rev 2' });
    ok(v1.total === 6500 && v1.source === 'rev1.xlsx' && v2.total === 6600 + 0 + 400 && v2.items.WAL.unitCost === 0, 'Tender 6,500 (60 x 100 + 10 x 50); Design rev 2 7,000 (WAL has no rate there)');
    const cmp = compareCost(v1, v2), row = (c) => cmp.rows.find(r => r.code === c);
    ok(cmp.delta === 500 && row('SLB').change === 600 && row('SLB').state === 'changed' && row('PAR').state === 'new' && row('PAR').change === 400 && row('WAL').change === -500, 'compare: +500; SLB +600, WAL −500, PAR new +400');
    const g = generate({ scope, costItems: rev1.costItems, methodology: { items: [{ id: 'S', name: 'Slab', level: 2, codes: ['SLB'] }, { id: 'W', name: 'Walls', level: 2, codes: ['WAL'] }], links: [] }, zoneSets: [], template: { rules: [{ kind: 'meth', level: 2 }] } });
    const p = writeGenerated(null, g).project, b = bindCost(p, rev2, v2), slab = b.project.activities.find(a => a.gen.meth === 'S');
    ok(slab.gen.cost === 6600 && b.changed.length === 2 && b.project.gen.costVersion === 'd2' && p.activities.find(a => a.gen.meth === 'S').gen.cost === 6000, 'Bind to Design rev 2: Slab 6,000 -> 6,600, Walls 500 -> 0; the schedule records its cost version');
    const snap = snapshot(p, solveCPM(p), rev1, { id: 's10', name: 'Snapshot Oct 2026', at: '2026-10-31' });
    ok(snap.frozen && snap.total === 6500 && Object.keys(snap.dates.S).length === 2, 'monthly snapshot: frozen, its total and the dates of every task');
  }
  return fails;
}
