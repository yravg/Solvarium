// Intelligent Scheduling S6 (docs/roadmap/intelligent-scheduling.md; board IS18; PRD SOLIS-003, 064, 065): an IFC model as scope (levels and volumes
// through the ALICE IFC reader), periods, the zone x period status map with a baseline compare, and the task report per period. Hand-computed,
// synthetic IFC text. Run through scripts/test-gen.mjs; exports run() -> failures.
import { readIfc } from '../src/workspace/logic/ifcBind.js';
import { ifcClasses, scopeFromIfc, periods, periodMap, taskReport } from '../src/analysis/gen/period.js';
import { generate } from '../src/analysis/gen/generate.js';
import { writeGenerated } from '../src/analysis/gen/template.js';
import { solveCPM } from '../src/engine/engine.js';

export async function run() {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  console.log('S6: IFC model as scope (SOLIS-003)');
  const step = (rows) => "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + rows.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;';
  let n = 100;
  const box = (cls, name, [x, y, z], [dx, dy, dz]) => { const p = n++, b = n++, r = n++, s = n++, e = n++;
    return [`#${p}=IFCCARTESIANPOINT((${x},${y},${z}));`, `#${b}=IFCBOUNDINGBOX(#${p},${dx},${dy},${dz});`, `#${r}=IFCSHAPEREPRESENTATION($,'Body','BoundingBox',(#${b}));`,
      `#${s}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${r}));`, `#${e}=${cls}('g${e}',$,'${name}',$,$,#12,#${s},$);`]; };
  const read = readIfc(step(['#10=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCAXIS2PLACEMENT3D(#10,$,$);', '#12=IFCLOCALPLACEMENT($,#11);',
    ...box('IFCCOLUMN', 'Column C1', [0, 0, 0], [0.5, 0.5, 3]), ...box('IFCCOLUMN', 'Column C2', [8, 0, 0], [0.5, 0.5, 3]),
    ...box('IFCSLAB', 'Slab L1', [0, 0, 3], [10, 6, 0.3]), ...box('IFCCOLUMN', 'Column C3', [0, 0, 3.3], [0.5, 0.5, 3]), ...box('IFCWALL', 'Wall W1', [20, 0, 0], [4, 0.2, 3])]));
  { const cls = ifcClasses(read);
    ok(cls.map(c => c.cls + ':' + c.n).join() === 'IfcColumn:3,IfcSlab:1,IfcWall:1', 'IFC classes with geometry: 3 columns, 1 slab, 1 wall');
    const s = scopeFromIfc(read, { IfcColumn: 'COL', IfcSlab: 'SLB' }, { file: 'frame.ifc' });
    ok(s.scope.length === 4 && s.unmapped.join() === 'IfcWall' && s.boq.sheet === 'IFC', '4 scope items; the unmapped wall class is reported');
    const col = s.scope.filter(x => x.code === 'COL'), slab = s.scope.find(x => x.code === 'SLB');
    ok(col.every(x => x.qty === 0.75 && x.unit === 'm3') && slab.qty === 18 && slab.tags.level === 'L2' && col.map(x => x.tags.level).sort().join() === 'L1,L1,L3', 'qty = box volume (column 0.75 m3, slab 18 m3); level by base height: columns L1, L1, L3, slab L2');
    ok(s.zoneSets.length === 1 && s.zoneSets[0].items.map(z => z.name).join() === 'L1,L2,L3', 'one zone set Level in height order');
    const g = generate({ scope: s.scope, methodology: { items: [{ id: 'C', name: 'Columns', level: 2, codes: ['COL'] }, { id: 'S', name: 'Slab', level: 2, codes: ['SLB'] }], links: [{ pred: 'C', succ: 'S', type: 'FS', lag: 0 }] },
      zoneSets: s.zoneSets, template: { rules: [{ kind: 'zone', set: 'level' }, { kind: 'meth', level: 2 }] } });
    ok(g.ok && g.leaves.map(l => l.key + '=' + l.qty).join() === 'C|level:L1=1.5,S|level:L2=18,C|level:L3=0.75', 'the IFC scope generates like a BoQ: Columns L1 (1.5 m3), Slab L2, Columns L3');
  }

  console.log('S6: periods, the period map and the task report (IS18)');
  { const m = periods(0, 40, { by: 'month', startISO: '2024-07-29' });
    ok(m.map(p => p.key + ':' + p.from + '-' + p.to).join() === 'M1:0-3,M2:3-34,M3:34-64', 'months from Mon 29 Jul: M1 3 days, M2 August (31), M3 September');
    const w = periods(0, 19, { by: 'week' });
    ok(w.map(p => p.from + '-' + p.to).join() === '0-7,7-14,14-21', 'weeks of 7 days');
    const sec = { id: 'sec', name: 'Sections', items: [{ id: 'S1', name: 'Km 0+000', match: { sec: 'S1' } }, { id: 'S2', name: 'Km 0+200', match: { sec: 'S2' } }], links: [{ pred: 'S1', succ: 'S2', type: 'FS', lag: 0, copyToChildren: true }] };
    const scope = ['S1', 'S2'].flatMap(s => ['A', 'B'].map(c => ({ id: s + c, code: c, qty: 100, tags: { sec: s } })));
    const g = generate({ scope, costItems: { A: { unitCost: 10 }, B: { unitCost: 20 } }, zoneSets: [sec], template: { rules: [{ kind: 'zone', set: 'sec' }, { kind: 'meth', level: 2 }] },
      methodology: { items: [{ id: 'A', name: 'Subbase', level: 2, codes: ['A'] }, { id: 'B', name: 'Asphalt', level: 2, codes: ['B'] }], links: [{ pred: 'A', succ: 'B', type: 'FS', lag: 0 }] }, settings: { hoursPerDay: 8, defaultHours: 40 } });
    const p = writeGenerated(null, g).project, id = (k) => p.activities.find(a => a.gen.key === k).id;
    p.activities = p.activities.map(a => (a.gen.key === 'A|S1' ? { ...a, req: { crew: 2 } } : a));
    const cpm = solveCPM(p); // A S1 0-5, B S1 and A S2 7-12, B S2 14-19
    const map = periodMap(p, cpm, sec, w);
    ok(map.rows.map(r => r.name + ':' + r.cells.join('/')).join() === 'Km 0+000:progress/done/done,Km 0+200:not/progress/done', 'status at the end of each week: Km 0+000 in progress, done, done; Km 0+200 not started, in progress, done');
    const base = { ...cpm, S: { ...cpm.S, [id('B|S2')]: 7 }, F: { ...cpm.F, [id('B|S2')]: 12 } };
    const cmp = periodMap(p, cpm, sec, w, { base });
    ok(cmp.rows[1].cells[1] === 'progress late' && cmp.counts.late === 1, 'with a baseline that finished Km 0+200 in week 2, that cell is late (1)');
    const rep = taskReport(p, cpm, [id('A|S1'), id('B|S1')], { by: 'week' });
    ok(rep.map(r => r.key + ':' + Math.round(r.cost) + '/' + r.labour + '/' + Math.round(r.qty)).join() === 'W1:1000/10/100,W2:2000/0/100', 'task report per week: W1 cost 1,000, labour 2 crew x 5 days = 10, qty 100; W2 cost 2,000, qty 100');
    ok(taskReport(p, cpm, []).length === 0, 'no selection, no rows');
  }
  return fails;
}
