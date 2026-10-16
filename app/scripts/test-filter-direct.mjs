// Filter "Activities linked with selected only" (Spider help, activity pop-up): the beam with direct neighbours only. Hand-computed chain A -> B -> C -> D.
import { beam, evalFilter } from '../src/workspace/logic/filterBuilder.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? '  ok  ' : '  FAIL ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };
const act = (id, preds = []) => ({ id, name: id, dur: 2, wbs: 'P', preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {} });
const P = { name: 'T', activities: [act('A'), act('B', ['A']), act('C', ['B']), act('D', ['C'])], resources: [], calendars: [] };
eq([...beam(P, 'B')].sort(), ['A', 'B', 'C', 'D'], 'the whole chain through B');
eq([...beam(P, 'B', {}, false, true)].sort(), ['A', 'B', 'C'], 'direct neighbours of B: A, B, C');
eq([...beam(P, 'A', {}, false, true)].sort(), ['A', 'B'], 'direct neighbours of A: A, B');
const r = evalFilter(P, { beam: { id: 'C', direct: true } }, {});
eq([...(r.ids || r.keep || [])].sort(), ['B', 'C', 'D'], 'the filter keeps the direct neighbours of C');
if (fails) { console.log(fails + ' failed'); process.exit(1); } console.log('all passed');
