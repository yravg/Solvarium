// Nightly Spider parity (E-3): the CPM golden gate and the RSC gate against the owner's real Spider exports, in one command.
//   npm run test:spider-parity
// Needs AIRL_SPIDER_DIR (the folder of ProjTabJSONExport files) and AIRL_SPIDER_MAP (key -> file JSON, app/spider.local.map.json on the owner's
// machine). Unset: prints SKIP and exits 0 (CI has no exports). Set: runs test:spider-golden then test:spider-rsc in child processes and fails
// when either fails. A green run with the SKIP line proves nothing about parity; the real-file part is the point of this script.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = process.env.AIRL_SPIDER_DIR, map = process.env.AIRL_SPIDER_MAP;
if (!dir || !map) { console.log('SKIP: Spider parity needs AIRL_SPIDER_DIR and AIRL_SPIDER_MAP (the owner\'s exports; see docs/TESTS.md test:spider-parity)'); process.exit(0); }
if (!existsSync(dir) || !existsSync(map)) { console.error(`FAIL: AIRL_SPIDER_DIR (${dir}) or AIRL_SPIDER_MAP (${map}) does not exist`); process.exit(1); }
const here = fileURLToPath(new URL('.', import.meta.url));
let failed = 0;
for (const script of ['test-spider-golden.mjs', 'test-spider-rsc.mjs']) {
  console.log(`\n=== ${script} (AIRL_SPIDER_DIR=${dir}) ===`);
  const r = spawnSync(process.execPath, [here + script], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) failed++;
}
console.log(failed ? `\n✗ spider-parity: ${failed} gate(s) failed` : '\n✓ spider-parity: golden + rsc green on the real exports');
process.exit(failed ? 1 : 0);
