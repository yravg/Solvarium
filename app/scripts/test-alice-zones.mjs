// ALICE placeholder model and re-zoning (G26, docs/roadmap/alice-parity.md; ETH talk 04:05 "3 floors, each floor split into three sections:
// East, Center, West", 21:24 breakdown as a parameter): a schedule from levels x sections when no BIM exists, quantities per level split
// over the sections, a level standing on the one below; re-zoning rebuilds with another section count and keeps the totals; a sweep scores
// each count. Usage: npm run test:alice
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { placeholderElements, placeholderProject, rezone, zoneSweep } from '../src/analysis/alice/zones.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const rows = [H,
  ['Columns', 1, 'Erect columns', '^FS,$FS', 'Steel Crew', 1, 1, '8'],
  ['Slab', 1, 'Form', '^FS', 'Carpenters', 1, 1, 'el.$.Area/25'],
  ['Slab', 2, 'Pour', '1FS,$FS', 'Concrete Crew', 1, 1, 'el.$.Area/50']];
const model = parseRecipeMatrix(rows, [['Crew', 'Qty. Available', '$/ hour'], ['Steel Crew', 1, 60], ['Carpenters', 2, 50], ['Concrete Crew', 1, 80]]);
const spec = { levels: 3, sections: ['East', 'Center', 'West'], recipes: ['Columns', 'Slab'], quantities: { Area: 1200 } };

const els = placeholderElements(spec);
ok(els.length === 18 && els[0].id === 'L1-East-Columns' && els.some(e => e.id === 'L3-West-Slab'), '3 levels x 3 sections x 2 recipes = 18 elements');
const slab = els.find(e => e.id === 'L2-Center-Slab');
ok(slab.props.Area === 400 && slab.props.Level === 2, 'the level quantity is split over its sections: Area 1200 / 3 = 400');
ok(slab.supports.includes('L2-Center-Columns') && els.find(e => e.id === 'L2-Center-Columns').supports.includes('L1-Center-Slab'), 'columns stand on the slab below, the slab on its columns');
ok(els.find(e => e.id === 'L1-East-Columns').supports.length === 0, 'the first level stands on the ground');

const p = placeholderProject(model, spec).project;
ok(p.alice.placeholder && p.alice.elements.length === 18 && p.activities.some(a => a.id === 'L3-West-Slab.2'), 'the project keeps the spec and builds every operation');
const four = rezone(p, 4);
const area = (q) => q.alice.elements.filter(e => /Slab$/.test(e.id) && e.props.Level === 1).reduce((s, e) => s + e.props.Area, 0);
ok(four.alice.elements.length === 24 && four.alice.placeholder.sections.length === 4 && area(four) === 1200 && area(p) === 1200, 're-zoning to 4 sections keeps the level total (1200)');
ok(rezone(recipeProject(model).project, 2) === null, 'a schedule without a placeholder spec cannot be re-zoned');
const sweep = zoneSweep(p, [1, 2, 3, 4]);
ok(sweep.length === 4 && sweep.every(s => s.ok && s.finish > 0 && s.cost > 0), 'sweep scores every section count: ' + sweep.map(s => `${s.sections}:${s.finish}wd`).join(' '));
ok(sweep[0].finish > Math.min(...sweep.map(s => s.finish)), 'one section per level is slower than splitting (no work fronts overlap)');
let bad = null; try { placeholderElements({ ...spec, levels: 0 }); } catch (e) { bad = e; }
ok(bad && /level/i.test(bad.message), 'zero levels refused with a message');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
