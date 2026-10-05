// T-08-11: the one-entry edition for scripts/build-singlefile.mjs. The web build (npm run build) is code-split per screen;
// SM_SINGLE=1 makes perf.config.mjs resolve every lazy loader to its eager twin, so the entry chunk holds the whole app again.
// Usage: npm run build:single [outDir=dist-single]   then   node scripts/build-singlefile.mjs out.html dist-single
import { spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(app, process.argv[2] || 'dist-single');
const r = spawnSync(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir'], { cwd: app, stdio: 'inherit', env: { ...process.env, SM_SINGLE: '1' } });
process.exit(r.status ?? 1);
