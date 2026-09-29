// F41 demo analysis inputs (T-22-12): determinism, parity failures per revision, real-project isolation,
// and engine results unchanged by generating demo data.
// Usage: npm run test:demo-data
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import * as E from '../src/engine/engine.js';
import { RIVERSIDE } from '../src/analysis/demo/riverside.js';
import { generateDemoInputs, inputsFor, inputLabel, DEMO_TAG, SETUP_TAG, PARITY_PRECONDITIONS } from '../src/analysis/reports/demoInputs.js';
import { INPUT_KINDS, toRecords, fromRecords, kindOf, saveDemoInputs, loadDemoInputs, isConstructionDemo } from '../src/analysis/reports/demoStore.js';
import { createStore } from '../src/projects/store.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));

console.log('determinism');
const before = JSON.stringify(RIVERSIDE);
const g1 = generateDemoInputs(42), g2 = generateDemoInputs(42), g3 = generateDemoInputs(7);
ok(JSON.stringify(g1) === JSON.stringify(g2), 'same seed → identical revisions, registers, rates and ranges');
ok(JSON.stringify(g1.money) !== JSON.stringify(g3.money), 'a different seed changes the generated rates');
ok(JSON.stringify(RIVERSIDE) === before, 'generating leaves the Riverside dataset untouched');

console.log('revisions and parity failures');
ok(g1.revisions.map(r => r.rev).join() === RIVERSIDE.revisions.join() && g1.revisions.length === 7, 'seven revisions, rev 01 to rev 07');
ok(new Set(g1.revisions.map(r => r.dataDate)).size === 7 && g1.revisions.every((r, i) => i === 0 || r.progressPct > g1.revisions[i - 1].progressPct), 'each revision has its own data date and rising progress');
const early = g1.revisions.slice(0, 6);
ok(early.every(r => r.parity.state === 'failed' && PARITY_PRECONDITIONS.includes(r.parity.failed)) && new Set(early.map(r => r.parity.failed)).size === 6, 'rev 01..06 each fail a different parity precondition');
ok(g1.revisions[6].parity.state === 'passed' && g1.revisions[6].parity.mismatches === 0 && g1.revisions[6].dataDate === RIVERSIDE.dataDate, 'rev 07 passes parity at the demo data date');

console.log('demo tags');
const tagged = [g1.money.ldRatePerWd, g1.money.vesselDayRate, g1.money.indirectWeekly, g1.contract.ldFrom, ...g1.crash.map(c => c.slope), ...g1.riskRegister.map(r => r.cost)];
ok(tagged.every(v => v && v.demo === true && inputLabel(v) === DEMO_TAG), 'every generated rate, slope and cost reads "' + DEMO_TAG + '" (' + tagged.length + ')');
ok([...g1.revisions, ...g1.contract.eot, ...g1.contract.milestones, ...g1.crash, ...g1.threePoint, ...g1.riskRegister].every(r => r.demo === true), 'every generated row carries demo: true');

console.log('stored shape (T-22-05)');
const recs = toRecords(g1);
ok(INPUT_KINDS.every(k => Array.isArray(recs[k]) && recs[k].length > 0 && recs[k].every(r => r.id != null && r.demo === true)), 'six record kinds, every row has an id and demo: true');
const flat = (x, out = []) => { if (x && typeof x === 'object') { if ('value' in x && 'unit' in x) out.push(x); else Object.values(x).forEach(v => flat(v, out)); } return out; };
ok(flat(recs).length > 0 && flat(recs).every(v => v.demo === true), 'every stored value keeps its demo flag (' + flat(recs).length + ')');
ok(JSON.stringify(fromRecords(JSON.parse(JSON.stringify(recs)))) === JSON.stringify(g1) && fromRecords({}) === null, 'stored rows read back to the generated inputs; nothing stored reads null');

console.log('store API (T-22-09)');
{
  const m = new Map(), api = createStore({ E, storage: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } });
  const demo = await api.createProject({ from_template: 'demo-riv' }), tut = await api.createProject({ from_template: 'tutorial' });
  const real = await api.createProject({ project: E.datasets.construction(), code: 'REAL', name: 'Real depot' });
  const dc = demo.cutoffs[0].id, rc = real.cutoffs[0].id;
  ok(isConstructionDemo(demo) && isConstructionDemo(tut) && !isConstructionDemo(real), 'the Riverside demo clone and the tutorial count as the construction demo; an imported project does not');
  saveDemoInputs(api, demo, dc, g1);
  ok(JSON.stringify(loadDemoInputs(api, dc)) === JSON.stringify(g1), 'saved inputs read back unchanged from the demo version');
  saveDemoInputs(api, demo, dc, generateDemoInputs(42));
  ok(INPUT_KINDS.every(k => api.loadRecords(dc, kindOf(k)).length === recs[k].length), 'regenerating with the same seed replaces the rows, no duplicates');
  let err = ''; try { saveDemoInputs(api, real, rc, g1); } catch (e) { err = e.message; }
  ok(/only to the construction demo; REAL keeps its inputs "set in project setup"/.test(err) && loadDemoInputs(api, rc) === null && INPUT_KINDS.every(k => api.loadRecords(rc, kindOf(k)).length === 0), 'a real project is refused and gets no row');
  let err2 = ''; try { saveDemoInputs(api, demo, rc, g1); } catch (e) { err2 = e.message; }
  ok(/is not part of DEMO-RIV/.test(err2) && api.loadRecords(rc, kindOf('rates')).length === 0, 'a real version id passed with the demo project is refused');
  const v2 = await api.saveVersion(dc, {});
  ok(JSON.stringify(loadDemoInputs(api, v2.id)) === JSON.stringify(g1), 'demo inputs carry into the next saved version');
}

console.log('real-project isolation');
const real = inputsFor({ isDemo: false });
ok(!JSON.stringify(real).includes('"demo":true'), 'a real project gets no demo value anywhere');
ok(['ldRatePerWd', 'vesselDayRate', 'indirectWeekly'].every(k => inputLabel(real.money[k]) === SETUP_TAG) && inputLabel(real.contract.ldFrom) === SETUP_TAG, 'empty inputs read "' + SETUP_TAG + '"');
ok(['crash', 'threePoint', 'riskRegister', 'revisions'].every(k => real[k].length === 0) && real.contract.eot.length === 0, 'crash limits, ranges, risk and EoT registers stay empty');
const set = inputsFor({ isDemo: false }, { ldRatePerWd: 5 });
ok(set.money.ldRatePerWd.value === 5 && inputLabel(set.money.ldRatePerWd) === null, 'a value set in project setup shows as entered, untagged');
ok(inputsFor({ isDemo: true }) === inputsFor({ isDemo: true }) && inputsFor({ isDemo: true }).seed === 42, 'the demo reads one cached seed-42 set on every screen');

console.log('engine unchanged');
const opt = E.createOptimizer(E.buildJ30(), { objective: 'time', seed: 12, iters: 20000 });
while (opt.iter < opt.total) opt.step();
ok(opt.best.res.makespan === 43, 'j30 search still hits 43');
const jp = E.buildFromSMText(readFileSync(join(here, '../public/uploads/j12051_2.sm'), 'utf8'), 'j12051_2.sm');
const res = E.airl(jp, JSON.parse(readFileSync(join(here, '../public/best-order-227.json'), 'utf8')).order);
ok(res.ok && res.makespan === 227, 'j12051_2 stored order replays at 227 d');
let diff = null; try { diff = execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'src/engine/engine.js'], { cwd: join(here, '..'), encoding: 'utf8' }).trim(); } catch { diff = null; }
ok(diff === '' || diff === null, 'src/engine/engine.js has no uncommitted edits' + (diff === null ? ' (git not available, skipped)' : ''));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
