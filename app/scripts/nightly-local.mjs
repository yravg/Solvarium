// The local nightly (owner's machine): the gates that need the owner's private datasets and therefore skip in GitHub CI.
//   NODE_ENV=development node scripts/nightly-local.mjs            run everything, log to $TMPDIR (or --log <file>)
//   node scripts/nightly-local.mjs --only spider-parity           one step
// Schedule it with Windows Task Scheduler (see docs/TESTS.md "Local nightly"): the task runs this file from app/ with the env below.
// Steps, in order (each a child process; a failing step does not stop the others; exit 1 when any failed):
//   bench:optim --gate            optimiser regression vs bench-optim.best.json (PSPLIB in public/uploads, always runs)
//   bench:engines --quick --gate  engine benchmark gate vs engines-best.json (owner's planlabai_dataset, AIRL_PSPLIB_XER_DIR; SKIP without)
//   test:spider-parity            Spider CPM golden gate + RSC gate on the owner's exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP; SKIP without)
// Defaults for the owner's machine are filled in when the env is unset AND the default path exists, so a bare run from app/ works there.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const here = fileURLToPath(new URL('.', import.meta.url));
const env = { ...process.env, NODE_ENV: 'development' };
const dflt = (k, v) => { if (!env[k] && existsSync(v)) env[k] = v; };
dflt('AIRL_SPIDER_DIR', 'E:/devSchedule/Generative Scheduler/outputs/spider-import-cache');
dflt('AIRL_SPIDER_MAP', fileURLToPath(new URL('../spider.local.map.json', import.meta.url)));
dflt('AIRL_PSPLIB_XER_DIR', 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/planlabai_dataset');

const STEPS = [
  { id: 'bench-optim', cmd: ['bench-optim.mjs', '--gate'] },
  { id: 'bench-engines', cmd: ['bench-engines.mjs', '--quick', '--gate'] },
  { id: 'spider-parity', cmd: ['test-spider-parity.mjs'] },
];
const results = [];
for (const s of STEPS) {
  if (only && s.id !== only) continue;
  const t0 = Date.now();
  console.log(`\n##### nightly-local: ${s.id} (${new Date().toISOString()})`);
  const r = spawnSync(process.execPath, [here + s.cmd[0], ...s.cmd.slice(1)], { stdio: 'inherit', env });
  results.push({ id: s.id, ok: r.status === 0, s: Math.round((Date.now() - t0) / 1000) });
}
console.log('\n##### nightly-local summary');
for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.id} (${r.s} s)`);
process.exit(results.some(r => !r.ok) ? 1 : 0);
