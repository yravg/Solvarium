// F08 success metric "CI suites + build": the number of npm suites .github/workflows/test.yml runs, each checked against package.json.
// Writes src/workspace/logic/ciSuites.json (the window reads it; a browser cannot read the workflow). `--check` fails when the file is stale.
// Usage: node scripts/gen-ci-suites.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const yml = readFileSync(join(root, '..', '.github', 'workflows', 'test.yml'), 'utf8');
const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts;
const runs = [...yml.matchAll(/^\s*-\s*run:\s*npm run (\S+)\s*$/gm)].map(m => m[1]);
const suites = [...new Set(runs)].filter(n => /^test[:-]/.test(n));
const missing = suites.filter(n => !scripts[n]);
const out = JSON.stringify({ suites, missing, build: runs.includes('build') }, null, 1) + '\n';
const file = join(root, 'src', 'workspace', 'logic', 'ciSuites.json');
if (process.argv.includes('--check')) {
  let cur = ''; try { cur = readFileSync(file, 'utf8'); } catch { /* absent */ }
  if (cur !== out) { console.error('ciSuites.json is stale: run node scripts/gen-ci-suites.mjs'); process.exit(1); }
  console.log('ciSuites.json is current: ' + suites.length + ' suites' + (missing.length ? ', MISSING scripts: ' + missing.join(', ') : ''));
  process.exit(missing.length ? 1 : 0);
}
writeFileSync(file, out); console.log('wrote ' + suites.length + ' suites, missing scripts: ' + (missing.join(', ') || 'none'));
