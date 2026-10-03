// F08: runs the acceptance register AT-001..AT-110 (src/workspace/logic/acceptance.js) outside the browser and fails on a FAIL or on a broken register.
// A row with a runner is measured in process; a row mapped to a test script is covered by that script, which is run here (once) and its exit code is the status
// (ACCEPTANCE_SPAWN=0 only checks that the script and its marker exist; the row then stays SKIP). A row with no test is TODO ('not yet automated'), never PASS.
// The run fails when: a row fails, an id is missing or repeated, a cited test or marker does not exist, a row marked passed has no test. A stale ciSuites.json only warns.
// Usage: npm run test:acceptance
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import * as AC from '../src/workspace/logic/acceptance.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readScript = (name) => { try { return readFileSync(join(root, 'scripts', name), 'utf8'); } catch { return null; } };
const readText = async (rel) => { try { return readFileSync(join(root, 'public', rel), 'utf8'); } catch { return null; } };
const spawnOn = process.env.ACCEPTANCE_SPAWN !== '0';

const testResults = {};
if (spawnOn) {
  for (const script of [...new Set(AC.REGISTER.filter(t => t.test).map(t => t.test.script))]) {
    if (!existsSync(join(root, 'scripts', script))) { testResults[script] = false; continue; }
    const r = spawnSync(process.execPath, [join('scripts', script)], { cwd: root, encoding: 'utf8', timeout: 600000 });
    testResults[script] = r.status === 0;
    console.log((r.status === 0 ? 'ok   ' : 'FAIL ') + script);
  }
}
const results = await AC.runAll({ readText, testResults });
const bad = AC.integrity(results, readScript);
const ci = spawnSync(process.execPath, [join('scripts', 'gen-ci-suites.mjs'), '--check'], { cwd: root, encoding: 'utf8' });
if (ci.status !== 0) console.log('WARNING ciSuites.json: ' + (ci.stderr || ci.stdout).trim() + ' (the CI gauge of the window reads it; regenerate after the workflow changes)'); // not a failure: the workflow changes on other branches
const by = Object.fromEntries(results.map(r => [r.id, r]));
for (const t of AC.REGISTER) { const r = by[t.id]; console.log((r.status === 'pass' ? 'ok   ' : r.status.toUpperCase().padEnd(8)) + t.id.padEnd(8) + r.detail); }
const s = AC.summarize(results);
console.log(`\n${AC.REGISTER.length} ids: pass ${s.pass}, fail ${s.fail}, warn ${s.warn}, skip ${s.skip}, not yet automated ${s.todo}, retired ${s.retired}`);
for (const b of bad) console.log('REGISTER ' + b);
process.exit(s.fail || bad.length ? 1 : 0);
