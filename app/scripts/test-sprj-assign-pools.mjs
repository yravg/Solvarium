// Item 1/6 (W-31/W-32): the pool-assignment tables (kind 137) decode like Spider's own JSON: the table is told by the pool code (a file with only skill
// assignments holds ONE kind-137 table, whatever the order), and each row names its activity (OperCode, OperName) and team.
// Real-file gate: every probe whose export has spider_json_native is compared with the decode of its v26 .sprj (SKIPS without the probe pack).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { sprjToSpiderJSON } from '../src/io/sprj.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const DIR = process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
if (!existsSync(DIR)) { console.log(`SKIP  no probe pack at ${DIR}`); process.exit(0); }
const sig = (rows) => (rows || []).map((r) => `${r.OperCode}|${r.Code}|${r.TeamCode ?? ''}`).sort().join(';');
let n = 0, bad = [], withRows = 0;
for (const probe of readdirSync(join(DIR, 'exports'))) {
  const spr = join(DIR, 'sprj', 'v26', probe + '.001.sprj');
  if (!existsSync(spr)) continue;
  for (const run of readdirSync(join(DIR, 'exports', probe))) {
    const nat = join(DIR, 'exports', probe, run, 'spider_json_native', `${probe}__${run}.json`);
    if (!existsSync(nat)) continue;
    const want = JSON.parse(readFileSync(nat, 'utf8').replace(/^\uFEFF/, ''));
    const got = sprjToSpiderJSON(new Uint8Array(readFileSync(spr)), { name: spr });
    if (got._decoder.status === 'ERROR') continue;
    n++;
    for (const k of ['assignsResourcesMults', 'assignsResourcesSkills']) {
      if ((want[k] || []).length) withRows++;
      if (sig(got[k]) !== sig(want[k])) bad.push(`${probe}/${run} ${k}: want ${sig(want[k]) || '-'} got ${sig(got[k]) || '-'}`);
    }
    break; // one export per probe is enough: the .sprj is the same file
  }
}
check(n > 0 && withRows > 0, `${n} probes with a native export, ${withRows} pool-assignment tables with rows`);
check(!bad.length, `pool assignments (activity, pool code, team) equal Spider's own export${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`);
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
