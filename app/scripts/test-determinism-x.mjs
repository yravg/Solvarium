// W-61: the same file gives the same schedule on every machine. Hashes of the CPM, one AIRL pass, the seeded search and a Spider RSC
// run on fixed synthetic inputs are compared with the stored hashes in determinism.golden.json. CI runs this on Linux, Windows and
// macOS (.github/workflows/test.yml, job determinism) and on Node 22 and 24. `--write` rewrites the golden file (do it only on a
// deliberate engine change). Usage: node scripts/test-determinism-x.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { determinism, spiderHash } from '../src/workspace/logic/perfMonitor.js';
import { build, act, link } from './spider-synth.mjs';

export function currentHashes() {
  const spider = SP.spiderToProject(build({ acts: [act('A', 16), act('B', 8), act('C', 8), act('D', 8)], links: [link('A', 'C'), link('B', 'D')] })).project;
  const rows = determinism(E, E.buildConstruction(), { runs: 1, seed: 12, iters: 300 });
  return { ...Object.fromEntries(rows.map(r => [r.id, r.hashes[0]])), spider: spiderHash(runSpiderLevel(spider, {})) };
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
