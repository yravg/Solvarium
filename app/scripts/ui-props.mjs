// Short Bombadil run for CI, and a longer run for a manual or nightly job.
// A failing trace is copied to bombadil/regressions and later runs reproduce it.
// Bombadil 0.7.10 has no numeric seed. The trace file is the seed. Each spec in bombadil/scripted (one fixed action order) runs first.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildBombadilUi } from './build-bombadil-ui.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const long = process.argv.includes('--long');
const limit = long ? '5m' : '45s';
const base = process.env.UI_URL || 'http://127.0.0.1:33033';
const asideExecutable = process.env.ASIDE_EXECUTABLE;
if (asideExecutable !== undefined && !asideExecutable.endsWith('/Aside.app/Contents/MacOS/Aside')) {
  throw new Error('ASIDE_EXECUTABLE must point to Aside.app/Contents/MacOS/Aside');
}
const grid = new URL('/demo#p=DEMO-RIV&tab=data', base).href;
const outDir = join(appDir, 'bombadil', 'out');
const regressions = join(appDir, 'bombadil', 'regressions');
const executable = await buildBombadilUi();
mkdirSync(outDir, { recursive: true });
mkdirSync(regressions, { recursive: true });

let child = null;
if (!process.env.UI_URL) {
  child = spawn('npx', ['vite', '--port', '33033', '--strictPort', '--host', '127.0.0.1', '--config', 'bombadil/property-vite.config.mjs'], { cwd: appDir, stdio: 'ignore', detached: true });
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

async function bombadil(args) {
  const run = (browserArgs) => {
    const result = spawnSync(executable, ['browser', ...browserArgs, ...args],
      { cwd: appDir, encoding: 'utf8', stdio: ['inherit', 'inherit', 'pipe'] });
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error) throw result.error;
    return result;
  };
  if (!asideExecutable) return run(['test', '--headless', '--no-sandbox']);

  const profile = mkdtempSync(join(tmpdir(), 'solvarium-ui-props-aside-'));
  const extensions = join(profile, 'allowed-extensions');
  mkdirSync(extensions);
  let browser;
  try {
    const socket = createServer().listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    socket.close();
    await once(socket, 'close');
    const debuggerUrl = `http://127.0.0.1:${port}`;
    browser = await chromium.launch({
      executablePath: asideExecutable,
      args: ['--remote-debugging-port=' + port, '--disable-component-extensions-with-background-pages', '--disable-extensions-except=' + extensions],
    });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(grid, { waitUntil: 'domcontentloaded' });
    const toolbar = page.getByTestId('data-toolbar');
    const add = page.getByRole('button', { name: '+ Add activity', exact: true });
    const welcome = page.getByTestId('planner-welcome-dismiss');
    const dismissWelcome = async () => {
      if (await welcome.isVisible()) {
        await welcome.click();
        await page.getByTestId('planner-welcome').waitFor({ state: 'hidden' });
        console.log('Dismissed Welcome before the Data Grid property run');
      }
    };
    try {
      await toolbar.or(welcome).first().waitFor({ timeout: 15000 });
      await dismissWelcome();
      await page.waitForURL(url => {
        const hash = new URLSearchParams(url.hash.slice(1));
        return hash.get('p') === 'DEMO-RIV' && hash.get('tab') === 'data';
      }, { waitUntil: 'domcontentloaded' });
      await toolbar.waitFor();
      await page.waitForFunction(() => document.querySelectorAll('input[data-testid^="dur-"]').length === 30);
      await add.or(welcome).first().waitFor({ timeout: 15000 });
      await dismissWelcome();
      await add.waitFor({ timeout: 15000 });
    } catch (error) {
      console.error('Data Grid fixture failed at ' + page.url(), await page.evaluate(() => ({
        welcome: !!document.querySelector('[data-testid="planner-welcome"]'),
        durationFields: document.querySelectorAll('input[data-testid^="dur-"]').length,
      })));
      throw error;
    }
    const response = await fetch(debuggerUrl + '/json/list');
    if (!response.ok) throw new Error('Aside debugging endpoint returned HTTP ' + response.status);
    const pages = (await response.json()).filter(target => target.type === 'page');
    if (pages.length !== 1 || pages[0].url !== page.url()) throw new Error('Aside debugger did not expose the isolated Data Grid page');
    return run(['test-external', '--remote-debugger', debuggerUrl, '--instrument-javascript', 'inline']);
  } finally {
    if (browser) await browser.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

function hasTraceEvents(trace) {
  try {
    const events = statSync(trace).isDirectory() ? join(trace, 'trace.jsonl') : trace;
    return statSync(events).size > 0;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return false;
  }
}

const entry = spawnSync(process.execPath, ['scripts/test-property-entry.mjs'], { cwd: appDir, env: { ...process.env, UI_URL: base }, stdio: 'inherit' });
if (entry.status !== 0) stop(1);
let failed = 0;
for (const name of readdirSync(regressions)) {
  if (!name.endsWith('.trace')) continue;
  console.log('reproduce ' + name);
  const r = await bombadil(['--reproduce', join(regressions, name), grid, 'bombadil/specification.ts']);
  if (r.status !== 0) failed++;
}

for (const name of readdirSync(join(appDir, 'bombadil', 'scripted'))) {
  if (!name.endsWith('.ts')) continue;
  console.log('scripted ' + name);
  const trace = join(outDir, name.replace(/\.ts$/, '.trace'));
  const r = await bombadil(['--exit-on-violation', '--time-limit', '50s', '--output-path', trace, '--output-path-overwrite', grid, 'bombadil/scripted/' + name]);
  if (!hasTraceEvents(trace)) {
    console.error('No browser states recorded for ' + name);
    failed++;
  } else if (r.status !== 0) failed++;
  else {
    console.log('strict scripted replay ' + name);
    const replay = await bombadil(['--exit-on-violation', '--reproduce', trace, grid, 'bombadil/scripted/' + name]);
    if (replay.status !== 0) failed++;
  }
}

const trace = join(outDir, 'last.trace');
console.log('bombadil ' + limit + ' ' + grid);
const run = await bombadil(['--exit-on-violation', '--time-limit', limit, '--output-path', trace, '--output-path-overwrite', grid, 'bombadil/specification.ts']);
if (!hasTraceEvents(trace)) {
  console.error('No browser states recorded for the random property run');
  failed++;
} else if (run.status !== 0) {
  failed++;
  try {
    const dest = join(regressions, 'fail-' + Date.now() + '.trace');
    cpSync(trace, dest, { recursive: true });
    console.error('saved failing trace ' + dest);
  } catch (e) { console.error('no trace to save: ' + (e && e.message)); }
}
stop(failed ? 1 : 0);
