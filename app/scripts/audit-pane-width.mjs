// Home as hub Q6 audit (docs/requirements/home-hub.prd.md): open every window feature in the Home work pane at a given width and list the ones
// whose content is wider than the pane (sideways overflow inside the window body). Those get a descriptor `minW`, so on Home they open as a
// float with a note instead of clipping. Report only, unless --write: then each clipping descriptor gets minW = width + overflow (rounded up to
// 10 px), and a descriptor that already has a larger minW keeps it.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/audit-pane-width.mjs [width=560] [--json] [--write]
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { FEATURES_DIR } from './lib-workspace.mjs';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
const W = Number(process.argv.find(a => /^\d+$/.test(a)) || 560), JSON_OUT = process.argv.includes('--json');
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' }));
await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 });
await pg.waitForSelector('[data-testid=home-demo-demo-riv]', { timeout: 20000 }); await pg.locator('[data-testid=home-demo-demo-riv]').click();
await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 });
await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(800);
const ids = await pg.evaluate(() => window.__wsApp.wsFeatures().filter(f => typeof f.load === 'function' && f.id !== 'U01' && f.state !== 'gated').map(f => f.id));
const rows = [];
for (const id of ids) {
  await pg.evaluate(([id, w]) => { const a = window.__wsApp; a.wsSet(ws => ({ ...ws, dock: { ...ws.dock, home: w } })); a.wsOpen(id, null, 'dock-home'); }, [id, W]);
  await pg.waitForTimeout(1200);
  const r = await pg.evaluate((id) => {
    const pane = document.querySelector('[data-testid=ws-dock-home] [data-testid="ws-pane-' + id + '"]');
    if (!pane) return { where: 'not in pane' };
    const box = pane.getBoundingClientRect(); let over = 0;
    for (const el of pane.querySelectorAll('*')) {
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (/auto|scroll/.test(cs.overflowX)) continue; // a table that scrolls sideways in its own box is fine
      const rr = el.getBoundingClientRect(); if (rr.width && rr.right - box.right > over) over = rr.right - box.right;
    }
    return { where: 'pane', over: Math.round(over), failed: !!pane.querySelector('.ws-failed') };
  }, id);
  rows.push({ id, ...r });
  await pg.evaluate((id) => window.__wsApp.wsClose(id), id);
}
await b.close();
const clip = rows.filter(r => r.over > 8);
if (JSON_OUT) console.log(JSON.stringify({ width: W, checked: rows.length, clip, failed: rows.filter(r => r.failed).map(r => r.id), errs: errs.slice(0, 5) }, null, 1));
else { console.log(`${rows.length} windows at ${W} px; ${clip.length} overflow the pane:`); for (const r of clip) console.log('  ' + r.id + '  +' + r.over + ' px'); }
if (process.argv.includes('--write')) {
  let n = 0;
  for (const r of clip) {
    const f = FEATURES_DIR + r.id + '.js', src = readFileSync(f, 'utf8'), want = Math.ceil((W + r.over) / 10) * 10, has = /minW: (\d+)/.exec(src);
    if (has && Number(has[1]) >= want) continue;
    const next = has ? src.replace(/minW: \d+/, 'minW: ' + want) : src.replace(/(\n\s*)load: /, '$1minW: ' + want + ', // home-hub Q6: measured by scripts/audit-pane-width.mjs$1load: ');
    if (next !== src) { writeFileSync(f, next); n++; }
  }
  console.log('wrote minW to ' + n + ' descriptor(s)');
}
