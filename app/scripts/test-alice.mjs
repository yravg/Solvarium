// npm run test:alice: every ALICE parity suite (scripts/test-alice-*.mjs plus test-resource-level.mjs, docs/roadmap/alice-parity.md), each in its own node process, in name
// order; exits 1 when any fails. Real ALICE sample books are read only when ALICE_RECIPE_DIR is set (test-alice-recipes.mjs skips them otherwise).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const files = [...readdirSync(HERE).filter(f => /^test-alice-.+\.mjs$/.test(f)), 'test-resource-level.mjs'].sort();
const failed = files.filter(f => { console.log('\n== ' + f); return spawnSync(process.execPath, [join(HERE, f)], { stdio: 'inherit' }).status !== 0; });
console.log(`\ntest:alice: ${files.length - failed.length}/${files.length} suites passed${failed.length ? ' (failed: ' + failed.join(', ') + ')' : ''}`);
if (failed.length || !files.length) process.exit(1);
