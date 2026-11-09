// Intelligent Scheduling S5 (docs/roadmap/intelligent-scheduling.md; boards IS11, IS12, IS14, IS19; PRD acceptance 6): line of balance by zone,
// look-ahead grouped by fields with pro-rated quantities, bulk set of a user field, zone / methodology as P6 activity codes through an XER round
// trip, BI tables. Hand-computed on a Mon-Fri grid (day 0 = Monday). Run through scripts/test-gen.mjs; exports run() -> failures.
import { generate } from '../src/analysis/gen/generate.js';
import { writeGenerated } from '../src/analysis/gen/template.js';
import { genNames, lobByZone, lookahead, lookaheadRows, bulkSet, withGenCodes, biTables } from '../src/analysis/gen/views.js';
import { extOf } from '../src/workspace/logic/userFields.js';
import { solveCPM } from '../src/engine/engine.js';
import { projectToXER, parseXER, xerToProject } from '../src/io/xer.js';
import { addUserFields } from '../src/io/xerUdf.js';
import { xerUserData } from '../src/workspace/logic/importWizard.js';

export async function run() {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  const sec = { id: 'sec', name: 'Sections', items: [{ id: 'S1', name: 'Km 0+000', match: { sec: 'S1' } }, { id: 'S2', name: 'Km 0+200', match: { sec: 'S2' } }], links: [{ pred: 'S1', succ: 'S2', type: 'FS', lag: 0, copyToChildren: true }] };
  const meth = { id: 'm', name: 'Road', items: [{ id: 'A', name: 'Subbase', level: 2, codes: ['A'] }, { id: 'B', name: 'Asphalt', level: 2, codes: ['B'] }], links: [{ pred: 'A', succ: 'B', type: 'FS', lag: 0 }] };
  const lib = { zoneSets: [sec], methodologies: [meth] };
  const scope = ['S1', 'S2'].flatMap(s => ['A', 'B'].map(c => ({ id: s + c, code: c, qty: 100, tags: { sec: s } })));
  const g = generate({ scope, costItems: { A: { unitCost: 10 }, B: { unitCost: 20 } }, methodology: meth, zoneSets: [sec], template: { rules: [{ kind: 'zone', set: 'sec' }, { kind: 'meth', level: 2 }] }, settings: { hoursPerDay: 8, defaultHours: 40 } });
  const p = writeGenerated(null, g).project, cpm = solveCPM(p), id = (k) => p.activities.find(a => a.gen.key === k).id;
  // A S1 days 0-5 (Mon-Fri, EF exclusive); B S1 and A S2 7-12; B S2 14-19
  const at = (k) => [cpm.S[id(k)], cpm.F[id(k)]].join('-'); // S = start snapped to a working day
  ok(cpm.ok && at('A|S1') === '0-5' && at('B|S1') === '7-12' && at('A|S2') === '7-12' && at('B|S2') === '14-19', 'the road solves: Subbase S1 0-5, Asphalt S1 and Subbase S2 7-12, Asphalt S2 14-19');

  console.log('S5: line of balance by zone set (IS11)');
  { const lob = lobByZone(p, cpm, sec);
    ok(lob.axis.map(z => z.name).join() === 'Km 0+000,Km 0+200' && lob.lines.length === 2, 'axis = the zone items in set order; one line per methodology item');
    const a = lob.lines.find(l => l.meth === 'A'), b = lob.lines.find(l => l.meth === 'B');
    ok(a.pts.map(x => x.i + ':' + x.start + '-' + x.finish).join() === '0:0-5,1:7-12' && b.pts.map(x => x.i + ':' + x.start + '-' + x.finish).join() === '0:7-12,1:14-19' && a.colour !== b.colour, 'Subbase climbs 0-5 then 7-12, Asphalt 7-12 then 14-19, each its own colour');
    ok(lobByZone(p, cpm, sec, { where: ['S9'] }).lines.length === 0, 'a filter on another zone path keeps only the tasks in it');
  }

  console.log('S5: look-ahead grouped by fields, quantities pro-rated (IS12)');
  { const w = lookahead(p, cpm, { from: 3, to: 10, groupBy: ['meth'], lib });
    // overlap in working days: Subbase S1 days 3-5 = 2 of 5 (40 of 100); Asphalt S1 and Subbase S2 days 7-10 = 3 of 5 (60)
    const sub = w.groups.find(x => x.key === 'Subbase'), asp = w.groups.find(x => x.key === 'Asphalt');
    ok(w.n === 3 && sub.tasks.length === 2 && asp.tasks.length === 1, 'Thu of week 1 to Wed of week 2: 3 tasks, grouped Subbase (2) and Asphalt (1)');
    ok(sub.tasks.map(t => Math.round(t.qty)).sort().join() === '40,60' && Math.round(asp.tasks[0].qty) === 60 && !asp.tasks[0].full, 'qty pro-rated by overlap: 40 of 100 and 60 of 100; 60 of 100');
    ok(Math.round(sub.cost) === 400 + 600 && Math.round(asp.cost) === 1200 && Math.round(w.total) === 2200, 'cost in period: Subbase 1,000, Asphalt 1,200, total 2,200');
    const m = lookahead(p, cpm, { from: 0, to: 5, groupBy: ['month', 'zone:0'], startISO: '2024-07-29', lib });
    ok(m.groups.map(x => x.key + ':' + Math.round(x.cost)).join() === '2024-07:600,2024-08:400' && m.groups[0].groups[0].key === 'Km 0+000', 'by month then zone: Mon 29 Jul to Fri 2 Aug splits 3 / 2 working days: July 600, August 400');
    const rows = lookaheadRows(w);
    ok(rows[0][4] === 'Qty in period' && rows.length === 1 + 2 + 3, 'the xlsx rows: header, 2 groups, 3 tasks');
  }

  console.log('S5: custom task fields, bulk set on a selection; generated read-only fields (IS14)');
  { const ids = [id('A|S1'), id('A|S2')], q = bulkSet(p, ids, 'SUB', 'Concrete Co', { name: 'Subcontractor', type: 'enum' });
    const e = extOf(q);
    ok(e.fields.some(f => f.code === 'SUB' && f.type === 'enum' && f.options[0].value === 'Concrete Co') && ids.every(i => e.values[i].SUB === 'Concrete Co') && !e.values[id('B|S1')], 'Set on 2 selected tasks: the Subcontractor list field is made, both get Concrete Co, the rest stay empty');
    const q2 = bulkSet(q, [id('B|S1')], 'SUB', 'Asphalt Ltd');
    ok(extOf(q2).fields.find(f => f.code === 'SUB').options.length === 2 && extOf(p).fields.length === 0, 'a new value joins the list; the input project is not changed');
    const by = lookahead(q2, cpm, { from: 0, to: 20, groupBy: ['uf:SUB'], lib });
    ok(by.groups.map(x => x.key + ':' + (x.tasks || []).length).join() === '(none):1,Asphalt Ltd:1,Concrete Co:2', 'look-ahead groups by the user field');
    const n = genNames(p, lib).get(id('B|S2'));
    ok(n.zone === 'Km 0+200' && n.meth === 'Asphalt', 'generated fields: Zone path "Km 0+200", Methodology item "Asphalt"');
  }

  console.log('S5: zone and methodology as P6 activity codes, gen_key as a UDF; acceptance 6 (XER round trip)');
  { const c = withGenCodes(p, lib), cc = solveCPM(c);
    const text = addUserFields(projectToXER(c, cc, { cpm: cc, start: '2024-07-29' }), c), px = parseXER(text);
    ok(px.tables.ACTVTYPE.rows.map(r => r.actv_code_type).sort().join() === 'METH,ZONE' && px.tables.TASKACTV.rows.length === 8 && px.tables.UDFTYPE.rows.some(r => r.udf_type_name === 'GENKEY'), 'the XER carries ZONE and METH codes (8 assignments) and a GENKEY user field');
    const back = xerToProject(text), ud = xerUserData(parseXER(text), back.meta.taskIdMap || {});
    const links = (q) => q.activities.reduce((t, a) => t + (a.preds || []).length, 0);
    ok(back.project.activities.length === 4 && links(back.project) === links(p) && links(p) === 4, 're-import: the same 4 activities and 4 links');
    const codes = ud && ud.codes, sample = codes && Object.values(codes).find(v => v.METH === 'Asphalt' && v.ZONE === 'Km 0+200');
    ok(codes && Object.keys(codes).length === 4 && sample && Object.values(ud.values).every(v => /\|S[12]$/.test(v.GENKEY)), 're-import: every activity has its ZONE and METH codes and its gen_key back');
  }

  console.log('S5: BI tables (IS19)');
  { const t = biTables(p, cpm, lib, { startISO: '2024-07-29' });
    ok(t.map(s => s.name).join() === 'Tasks,Cost by zone,Planned value by month' && t[0].rows.length === 5 && t[0].rows[1][2] === 'Km 0+000', 'three flat sheets; Tasks has 4 rows with the zone path');
    ok(t[1].rows.slice(1).map(r => r.join(':')).join() === 'Km 0+000:3000,Km 0+200:3000', 'cost by zone: 1,000 + 2,000 in each section');
    // A S1 600 July + 400 Aug; B S1 (Aug 7-9 -> days 7-12 = 5-9 Aug) 2,000; A S2 1,000; B S2 (12-16 Aug) 2,000: July 600, August 5,400
    ok(t[2].rows.slice(1).map(r => r.join(':')).join() === '2024-07:600:600,2024-08:5400:6000', 'planned value by month: July 600, August 5,400, cumulative 6,000');
  }
  return fails;
}
