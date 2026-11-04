// DFS-030 / 032 in a browser: the real Chart.jsx in real board tiles (scripts/dash-forms/harness.html), every form from its fixture, in all
// 13 styles x light / dark. Fails when a form falls back to the generic drawing (no data-form), a mark or text overflows its tile, a text is
// under 11 px, or an svg has no role img (or group, when its marks are clickable) / values summary. Starts its own vite (port 33097, UI_PORT to change) and stops it.
// Usage: node scripts/test-dash-forms-ui.mjs   (SHOT_DIR=<dir> keeps F11-F13 screenshots in A1, A2 and B6)
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STYLE_IDS } from '../src/dashboard/styles.js';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.env.UI_PORT || 33097), BASE = 'http://localhost:' + PORT, SHOT = process.env.SHOT_DIR;
const NATIVE = new Set(['histogram', 'stacked', 'line', 'banana', 'pie', 'kpi', 'ranked', 'stepper', 'table', 'notes']);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const vite = spawn(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: app, stdio: 'ignore' });
const stop = () => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' }); else vite.kill(); };
process.on('exit', stop);
for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + '/scripts/dash-forms/harness.html')).ok) break; } catch { /* not up yet */ } await new Promise(r => setTimeout(r, 500)); }

const browser = await chromium.launch();
try {
  const pg = await browser.newPage({ viewport: { width: 1040, height: 1400 } }), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  const open = async (q) => { await pg.goto(BASE + '/scripts/dash-forms/harness.html?' + q); await pg.waitForSelector('[data-testid^="tile-"] .dshb-chart > *', { timeout: 30000 }); await pg.waitForTimeout(250); };
  for (const name of STYLE_IDS) for (const mode of ['light', 'dark']) {
    await open('style=' + name + '&mode=' + mode);
    const r = await pg.evaluate((native) => {
      const bad = [];
      for (const tile of document.querySelectorAll('[data-testid^="tile-"]')) {
        const form = tile.dataset.testid.slice(5), box = tile.querySelector('.dshb-chart').getBoundingClientRect(), chart = tile.querySelector('.dshb-chart');
        if (!native.includes(form) && !chart.querySelector('[data-form="' + form + '"]')) bad.push(form + ': falls back (no data-form)');
        for (const s of chart.querySelectorAll('svg')) if (!['img', 'group'].includes(s.getAttribute('role')) || (s.getAttribute('aria-label') || '').length < 6) { bad.push(form + ': svg without role img / summary'); break; }
        if (native.includes(form)) continue; // Chart.jsx's own renderers: step 1 rules (test:dash-styles-ui)
        for (const e of chart.querySelectorAll('*')) {
          if (e.closest('title') || e.tagName === 'title') continue;
          const b = e.getBoundingClientRect(); if (!b.width && !b.height) continue;
          if (b.left < box.left - 1 || b.right > box.right + 1 || b.top < box.top - 1 || b.bottom > box.bottom + 1) { bad.push(form + ': ' + e.tagName + ' "' + (e.textContent || '').trim().slice(0, 16) + '" overflows the tile by ' + Math.round(Math.max(box.left - b.left, b.right - box.right, box.top - b.top, b.bottom - box.bottom)) + ' px'); break; }
        }
        for (const e of chart.querySelectorAll('*')) {
          if (![...e.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()) || e.closest('title')) continue;
          const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 10.95) { bad.push(form + ': text "' + e.textContent.trim().slice(0, 12) + '" at ' + fs + ' px'); break; }
        }
      }
      return { bad, tiles: document.querySelectorAll('[data-testid^="tile-"]').length };
    }, [...NATIVE]);
    ok(r.tiles === 32 && !r.bad.length, name + '/' + mode + ': 32 forms, ' + (r.bad.length ? r.bad.slice(0, 6).join('; ') : 'own drawings, inside their tiles, text >= 11 px, svg named'));
  }
  ok(!errors.length, 'no page error' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  if (SHOT) for (const group of ['F11', 'F12', 'F13']) for (const name of ['A1', 'A2', 'B6']) {
    await open('style=' + name + '&group=' + group);
    await pg.locator('.dshb').screenshot({ path: join(SHOT, group + '-' + name + '.png') });
  }
} finally { await browser.close(); stop(); }
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
