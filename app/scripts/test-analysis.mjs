// Runs every scripts/test-analysis-*.mjs in turn. Usage: npm run test:analysis
import { readdirSync } from 'fs';
import { spawnSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const dir = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter(f => /^test-analysis-.+\.mjs$/.test(f)).sort();
let failed = [];
for (const f of files) {
  console.log('\n▶ ' + f);
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) failed.push(f);
}
console.log('\n' + (failed.length ? '✗ failed: ' + failed.join(', ') : '✓ all ' + files.length + ' analysis suites passed'));
process.exit(failed.length ? 1 : 0);
