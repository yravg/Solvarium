// Short Bombadil run for CI, and a longer run for a manual or nightly job.
// A failing trace is copied to bombadil/regressions and later runs reproduce it.
// Bombadil 0.7.10 has no numeric seed. The trace file is the seed. Each spec in bombadil/scripted (one fixed action order) runs first.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const long = process.argv.includes('--long');
const limit = long ? '5m' : '45s';
const base = process.env.UI_URL || 'http://127.0.0.1:33033';
const grid = new URL('/demo#tab=data', base).href;
const outDir = join(appDir, 'bombadil', 'out');
const regressions = join(appDir, 'bombadil', 'regressions');
mkdirSync(outDir, { recursive: true });
mkdirSync(regressions, { recursive: true });

let child = null;
if (!process.env.UI_URL) {
  child = spawn('npx', ['vite', '--port', '33033', '--strictPort', '--host', '127.0.0.1'], { cwd: appDir, stdio: 'ignore', detached: true });
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base); if (r.ok) { up = true; break; } } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 500));
  }
  if (!up) { console.error('vite did not answer on ' + base); stop(1); }
}

function stop(code) {
  if (child && child.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* gone */ } } }
  process.exit(code);
}

function bombadil(args) {
  return spawnSync('npx', ['bombadil', ...args], { cwd: appDir, encoding: 'utf8', stdio: 'inherit' });
}

const entry = spawnSync(process.execPath, ['scripts/test-property-entry.mjs'], { cwd: appDir, env: { ...process.env, UI_URL: base }, stdio: 'inherit' });
if (entry.status !== 0) stop(1);
let failed = 0;
for (const name of readdirSync(regressions)) {
  if (!name.endsWith('.trace')) continue;
  console.log('reproduce ' + name);
  const r = bombadil(['browser', 'test', '--headless', '--no-sandbox', '--reproduce', join(regressions, name), grid, 'bombadil/specification.ts']);
  if (r.status !== 0) failed++;
}

for (const name of readdirSync(join(appDir, 'bombadil', 'scripted'))) {
  if (!name.endsWith('.ts')) continue;
  console.log('scripted ' + name);
  const r = bombadil(['browser', 'test', '--headless', '--no-sandbox', '--exit-on-violation', '--time-limit', '50s', '--output-path', join(outDir, name.replace(/\.ts$/, '.trace')), '--output-path-overwrite', grid, 'bombadil/scripted/' + name]);
  if (r.status !== 0) failed++;
}

const trace = join(outDir, 'last.trace');
console.log('bombadil ' + limit + ' ' + grid);
const run = bombadil(['browser', 'test', '--headless', '--no-sandbox', '--exit-on-violation', '--time-limit', limit, '--output-path', trace, '--output-path-overwrite', grid, 'bombadil/specification.ts']);
if (run.status !== 0) {
  failed++;
  try {
    if (statSync(trace).isFile()) {
      const dest = join(regressions, 'fail-' + Date.now() + '.trace');
      copyFileSync(trace, dest);
      console.error('saved failing trace ' + dest);
      console.error('reproduce: npx bombadil browser test --headless --no-sandbox --reproduce ' + dest + ' ' + grid + ' bombadil/specification.ts');
    }
  } catch (e) { console.error('no trace to save: ' + (e && e.message)); }
}
stop(failed ? 1 : 0);
