// Help wave E1 (cost centres, help idh_dlgcostcentprop, audit 124-126): "All materials" puts every material of the project into the centre; a material that is a
// named member of another centre stays there (the more specific membership wins); other lines are untouched.
// Usage: node scripts/test-help-e1-centres.mjs   (npm run test:help-e1-centres)
import assert from 'node:assert/strict';
import * as G from '../src/workspace/logic/costCentres.js';

let n = 0; const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const mk = (...cs) => G.normalizeCentres({ centres: cs });
const all = { id: 'G1', code: 'ALL', name: 'All', allMaterials: true, members: [{ type: 'component', id: 'C1' }] };
const brick = { id: 'G2', code: 'BR', name: 'Brick', members: [{ type: 'material', id: 'M-brick' }] };
const m = mk(all, brick).centres;
eq(G.centreOfLine(m, { mat: 'M-sand', comp: 'C9' }), 'G1', 'a material nobody names goes to the All-materials centre');
eq(G.centreOfLine(m, { mat: 'M-brick', comp: 'C9' }), 'G2', 'a named material stays in its own centre');
eq(G.centreOfLine(m, { comp: 'C1' }), 'G1', 'a component member still counts');
eq(G.centreOfLine(m, { comp: 'C9' }), null, 'a line without material and member belongs to none');
eq(G.centreOfLine(mk({ ...all, allMaterials: false }).centres, { mat: 'M-sand', comp: 'C9' }), null, 'flag off: no effect');
eq(G.normalizeCentres({ centres: [{ id: 'G3', code: 'X', name: 'X' }] }).centres[0].allMaterials, false, 'off by default');
console.log('help-e1-centres: ' + n + ' checks passed');
