// `npm test`: runs the FAST gate of scripts/ci-suites.mjs one after another, prints the time of each and
// the failed ones at the end. Extra arguments name other npm scripts to run instead.
//   npm test                     the fast gate
//   npm test -- test:xer test:tia  just those
import { spawnSync } from 'child_process';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { FAST } from './ci-suites.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const scripts = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).scripts;
const names = process.argv.slice(2).length ? process.argv.slice(2) : FAST;
const failed = [];
const t0 = Date.now();
for (const n of names) {
  if (!scripts[n]) { console.log('✗ no npm script ' + n); failed.push(n); continue; }
  const t = Date.now();
  console.log('\n▶ ' + n);
  // the script line itself (not `npm run`): npm resolves .bin badly through a node_modules junction
  const r = spawnSync(scripts[n], { cwd: app, shell: true, stdio: 'inherit', env: process.env });
  const s = ((Date.now() - t) / 1000).toFixed(1);
  if (r.status !== 0) failed.push(n);
  console.log((r.status === 0 ? '✓ ' : '✗ ') + n + ' (' + s + ' s)');
}
const total = ((Date.now() - t0) / 1000).toFixed(0);
console.log('\n' + (failed.length ? '✗ ' + failed.length + ' of ' + names.length + ' failed: ' + failed.join(', ') : '✓ all ' + names.length + ' suites passed') + ' in ' + total + ' s');
process.exit(failed.length ? 1 : 0);
