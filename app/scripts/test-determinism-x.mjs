// W-61: the same file gives the same schedule on every machine. Hashes of the CPM, one AIRL pass, the seeded search and a Spider RSC
// run on fixed synthetic inputs are compared with the stored hashes in determinism.golden.json. CI runs this on Linux, Windows and
// macOS (.github/workflows/test.yml, job determinism) and on Node 22 and 24. `--write` rewrites the golden file (do it only on a
// deliberate engine change). Usage: node scripts/test-determinism-x.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { networkFromSpider, solveTimeCpm } from '../src/analysis/parity/api.js';
import { spiderOptimize } from '../src/analysis/parity/spiderOptimize.js';
import { determinism, spiderHash, hashRun, synthDayProject } from '../src/workspace/logic/perfMonitor.js';
import { build, act, link } from './spider-synth.mjs';

// NFR-004: ten activities on three calendars (CAL, RC 8-16, C24), the four link types with lags, and four equal activities competing for R2 so the
// tie-breaks of the levelling decide the result. Made up; no client data.
const asg = (op, rc) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });
export const spiderFixture = () => build({
  acts: [act('A', 16), act('B', 8), act('C', 8, { Calen: 'RC' }), act('D', 12, { Calen: 'C24' }), act('E', 8), act('F', 8), act('G', 8), act('H', 8), act('I', 8, { Calen: 'RC' }), act('J', 0)],
  links: [link('A', 'C'), link('A', 'D', 'SS', 4), link('B', 'D', 'FF', 2), link('E', 'G', 'SF'), link('C', 'G', 'FS', 1, 'Hour', 'C24'), link('D', 'J'), link('F', 'J'), link('G', 'J'), link('H', 'I')],
  over: { assigns: ['A', 'B', 'E', 'F', 'H'].map(c => asg(c, 'R2')).concat(['C', 'D', 'I'].map(c => asg(c, 'R1')), [asg('G', 'R3')]) },
});
// 300 seeded activities (about 1.5 links each, 6 resources with capacities 2..5): thousands of ties for the levelling to break
const synthSource = () => SP.spiderToProject(SP.projectToSpiderJSON(synthDayProject(E, 300), null, { day0: '2024-07-15', hoursPerDay: 8 })).project;

export function currentHashes() {
  const spider = SP.spiderToProject(build({ acts: [act('A', 16), act('B', 8), act('C', 8), act('D', 8)], links: [link('A', 'C'), link('B', 'D')] })).project;
  const rows = determinism(E, E.buildConstruction(), { runs: 1, seed: 12, iters: 300 });
  const fx = spiderFixture(), net = networkFromSpider(fx, { unit: 60000 }), cpm = solveTimeCpm(net), ix = net.tasks.map((_, i) => i);
  const rsc = runSpiderLevel(SP.spiderToProject(fx).project, {}), opt = spiderOptimize(rsc.net, rsc.model, { iters: 200 });
  return {
    ...Object.fromEntries(rows.map(r => [r.id, r.hashes[0]])), spider: spiderHash(runSpiderLevel(spider, {})),
    spiderCpm: [[cpm.ES, cpm.EF], [cpm.LS, cpm.LF], [cpm.TF, cpm.TF]].map(([S, F]) => hashRun({ S, F }, ix)).join(''),
    spiderRsc: spiderHash(rsc),
    spiderOpt: hashRun(opt.res, ix) + '/' + opt.workingUnits + '/' + opt.evaluated,
    spiderSynth: spiderHash(runSpiderLevel(synthSource(), {})),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../determinism.golden.json', import.meta.url), got = currentHashes();
  if (process.argv.includes('--write')) { writeFileSync(file, JSON.stringify(got, null, 2) + '\n'); console.log('written', got); process.exit(0); }
  const want = JSON.parse(readFileSync(file, 'utf8')); let fails = 0;
  for (const k of Object.keys(want)) { const good = got[k] === want[k]; if (!good) fails++; console.log((good ? '  ok  ' : '  FAIL ') + k + ' ' + got[k] + (good ? '' : ' want ' + want[k])); }
  if (Object.keys(got).length !== Object.keys(want).length) { fails++; console.log('  FAIL different set of hashes'); }
  console.log(`node ${process.version} ${process.platform}-${process.arch}: ` + (fails ? fails + ' FAILED' : 'same hashes as the golden file'));
  process.exit(fails ? 1 : 0);
}
