// Pre-mortem C1/C6: the BUILT app (dist/, not the dev server) loads in a real browser and opens its bundled demo project.
// Fails on a page error, a console error, a blank root, a missing shell or no Gantt activity rows. Run `npm run build` first.
// Serves dist/ with `vite preview` on a free port and stops it. /api is blocked (no server, no account).
import { spawn } from 'child_process';
import { createServer } from 'net';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(app, 'dist', 'index.html'))) { console.error('FAIL: dist/ missing, run the build first'); process.exit(1); }
const port = await new Promise((res) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const srv = spawn(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort'], { cwd: app, stdio: 'ignore' });
const errors = [];
let browser, code = 0;
const timer = setTimeout(() => { console.error('FAIL: smoke timed out after 100 s'); srv.kill(); process.exit(1); }, 100000);
try {
  browser = await chromium.launch();
  const pg = await browser.newPage();
  pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // the blocked /api calls log "Failed to load resource"; every other console error counts
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await pg.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch {} });
  await pg.route('**/api/**', (r) => r.abort());
  const url = `http://localhost:${port}/`;
  for (let i = 0; ; i++) { try { await pg.goto(url, { timeout: 10000 }); break; } catch (e) { if (i > 15) throw e; await new Promise(r => setTimeout(r, 500)); } }
  await pg.waitForSelector('[data-testid=ws-status]', { timeout: 40000 }); // the main shell
  if (!(await pg.evaluate(() => document.getElementById('root').children.length))) errors.push('blank #root');
  await pg.click('[data-testid=ws-fav-tab-gantt]');
  await pg.waitForSelector('[data-testid=gantt-scroll] [data-rowkey]', { timeout: 30000 }); // the demo project's activity rows
  const rows = await pg.locator('[data-rowkey]').count();
  console.log(`  rows in the demo Gantt: ${rows}`);
  if (rows < 10) errors.push(`only ${rows} Gantt rows`);
  await pg.waitForTimeout(1000); // late errors
} catch (e) { errors.push(e.message.split('\n')[0]); }
if (errors.length) { console.log(errors.map(e => '  FAIL ' + e).join('\n')); code = 1; } else console.log('  PASS built app loads, shell and demo Gantt render, no page or console errors');
clearTimeout(timer);
await browser?.close();
srv.kill();
process.exit(code);
