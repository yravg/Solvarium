// DFS step 1 in the real UI, on the Riverside demo: the Executive project summary in Classic (today), the Style picker (keyboard, 13 swatches,
// skins, Light / Dark), A1, A2 Ledger dense (DFS-023 measured: grid pitch, tiles per 1528 px screen, smallest text, text contrast), B6, a dark
// A4 page with its PNG export read back (dark pixels) and a tile SVG with no token left in it, a tile override, Reduce Motion, 375 px.
// Usage: node scripts/test-dash-styles-ui.mjs   (dev server first; UI_URL=http://localhost:33091; SHOT_DIR=<dir> keeps screenshots)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';
import { TEMPLATES } from '../src/dashboard/templates.js';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1528, height: 960 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const shot = async (name) => { if (SHOT) await pg.screenshot({ path: join(SHOT, name + '.png') }); };
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 2000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(400); } };
const TILE = '[data-testid="dash-grid"] section.dshb-tile';
const pick = async (id) => {
  if (await pg.getAttribute('[data-testid="dash-style"]', 'aria-expanded') !== 'true') await pg.click('[data-testid="dash-style"]');
  await pg.click('[data-testid="dash-style-' + id + '"]'); await pg.waitForTimeout(250);
};
const close = async () => { if (await pg.getAttribute('[data-testid="dash-style"]', 'aria-expanded') === 'true') { await pg.focus('[data-testid="dash-style"]'); await pg.keyboard.press('Escape'); } await pg.waitForTimeout(300); };
// smallest text and lowest text contrast in the grid: every element with its own text (HTML and SVG), against the first opaque background up the tree
const measure = () => pg.evaluate(() => {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number), k = /^color\(/.test(c) ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m[3] ?? 1 }; }; // color(srgb r g b / a): a color-mix value
  const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const mix = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a) });
  let min = 99, low = 99, at = '', lowAt = '';
  for (const e of document.querySelectorAll('[data-testid="dash-grid"] *')) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || e.closest('.dshb-menu, title')) continue;
    const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize), inSvg = e instanceof SVGElement, bg = bgOf(inSvg ? e.closest('svg') : e);
    const fg = mix(rgb(inSvg ? cs.fill : cs.color), bg), a = lum(fg), b = lum(bg), c = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (fs < min) { min = fs; at = e.tagName + ' ' + e.textContent.trim().slice(0, 20); }
    if (c < low) { low = c; lowAt = e.tagName + ' ' + e.textContent.trim().slice(0, 20); }
  }
  return { min, at, low, lowAt };
});
const pitch = () => pg.$$eval(TILE, els => { const t = els.map(e => ({ h: +e.style.getPropertyValue('--h'), px: e.getBoundingClientRect().height })).filter(x => x.h); const a = t.find(x => x.h === 2), b = t.find(x => x.h === 4); return b.px - a.px >= 0 ? (b.px - a.px) / 2 : 0; });

try {
  await pg.goto(BASE + '#tab=projects');
  await pg.waitForSelector('.gtop');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  await openTab(pg, 'Dashboard'); await signIn();
  await pg.waitForSelector('[data-testid="dash-compose-bar"]');
  await pg.click('[data-testid="dash-add-page"]');
  await pg.waitForSelector('[data-testid="dash-page-empty"]');
  if (!await pg.locator('[data-testid="dash-tpl-use-tpl-exec"]').count()) await pg.click('[data-testid="dash-page-empty"] button[aria-pressed]');
  await pg.click('[data-testid="dash-tpl-use-tpl-exec"]');
  await pg.waitForSelector(TILE); await pg.waitForTimeout(500);

  console.log('Classic: today\'s look');
  const cl = await pg.evaluate(() => { const t = document.querySelector('[data-testid="dash-grid"] .dshb-ch .tk'), g = document.querySelector('[data-testid="dash-grid"] .dshb-ch .g'), s = document.querySelector('[data-testid="dash-grid"] section.dshb-tile');
    return { tick: t && getComputedStyle(t).fontSize, grid: g && getComputedStyle(g).stroke, r: getComputedStyle(s).borderTopLeftRadius, bd: getComputedStyle(s).borderTopColor, bg: getComputedStyle(document.querySelector('[data-testid="dash-board"]')).backgroundColor }; });
  ok(cl.tick === '9.5px' && cl.grid === 'rgb(229, 229, 229)' && cl.r === '6px' && cl.bd === 'rgb(212, 212, 212)' && cl.bg === 'rgb(255, 255, 255)', 'Classic draws as today: 9.5 px ticks, #E5E5E5 grid, radius 6, #D4D4D4 frame, white page (' + JSON.stringify(cl) + ')');
  const P0 = await pitch(); ok(P0 === 60, 'Classic grid pitch 60 px (' + P0 + ')');
  const rows = await pg.$$eval('[data-testid="dash-compose-bar"] > *', els => new Set(els.filter(e => e.offsetParent && !e.hidden).map(e => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2))).size);
  ok(rows === 1, 'the page toolbar stays one row at 1528 px with Style on it (' + rows + ')');
  await shot('dfs-classic');

  console.log('the picker (F07): buttons, keyboard, Esc');
  await pg.focus('[data-testid="dash-style"]'); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid="dash-style-pop"]', { state: 'visible' });
  ok(await pg.locator('[data-testid^="dash-style-name-"]').count() === 13, 'Classic and the 12 uiux styles as swatches');
  ok(await pg.locator('[data-testid^="dash-style-skin-"]').count() === 5 && await pg.locator('[data-testid^="dash-style-mode-"]').count() === 2, '5 skins and Light / Dark');
  ok(await pg.getAttribute('[data-testid="dash-style-name-classic"]', 'aria-pressed') === 'true', 'Classic is pressed');
  await pg.focus('[data-testid="dash-style-name-classic"]'); await pg.keyboard.press('ArrowRight');
  ok(await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'dash-style-name-A1', 'ArrowRight moves to A1');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(250);
  ok(await pg.getAttribute('[data-testid="dash-style-name-A1"]', 'aria-pressed') === 'true', 'Enter picks A1');
  await shot('dfs-picker');
  await pg.keyboard.press('Escape');
  ok(await pg.locator('[data-testid="dash-style-pop"]').isHidden() && await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'dash-style', 'Esc closes and gives the focus back to Style');
  await pg.waitForTimeout(400);
  ok(await pg.$eval(TILE, e => getComputedStyle(e).borderTopLeftRadius) === '18px', 'A1: radius 18');
  await shot('dfs-A1');

  console.log('A2 Ledger dense (DFS-020, DFS-023)');
  await pick('name-A2'); await close();
  const P = await pitch(), d = await measure(), A2 = await pg.$eval(TILE, e => ({ sh: getComputedStyle(e).boxShadow, fs: getComputedStyle(e).fontSize, hd: e.querySelector('.th').getBoundingClientRect().height }));
  ok(P === 38 && A2.hd === 24, 'dense pitch 38 px (34 + 4), headers 24 px (' + P + ', ' + A2.hd + ')');
  ok(A2.sh === 'none' && A2.fs === '13px', 'A2: 13 px, no shadow (' + A2.fs + ', ' + A2.sh + ')');
  const exec = TEMPLATES.find(t => t.id === 'tpl-exec'), rowsN = Math.max(...exec.widgets.map(w => w.layout.y + w.layout.h));
  const body = await pg.evaluate(() => innerHeight - document.querySelector('[data-testid="dash-grid"]').getBoundingClientRect().top);
  const fit = (pp, gap) => { let k = 0; for (let c = 0; c < 10; c++) for (const w of exec.widgets) if ((c * rowsN + w.layout.y + w.layout.h) * pp - gap <= body) k++; return k; };
  const t0 = fit(P0, 8), t1 = fit(P, 4);
  ok(t1 >= 1.5 * t0, 'measured on screen (grid ' + Math.round(body) + ' px high): ' + t1 + ' tiles dense vs ' + t0 + ' Classic = ' + (t1 / t0).toFixed(2) + 'x (>= 1.5x)');
  ok(d.min >= 11, 'smallest text in the grid ' + d.min + ' px (>= 11; ' + d.at + ')');
  ok(d.low >= 4.5, 'lowest text contrast ' + d.low.toFixed(2) + ' : 1 (>= 4.5; ' + d.lowAt + ')');
  await shot('dfs-A2-dense');

  console.log('B6 Poster');
  await pick('name-B6'); await close();
  const b6 = await pg.$eval(TILE, e => ({ th: getComputedStyle(e.querySelector('.th')).backgroundColor, sh: getComputedStyle(e).boxShadow }));
  ok(b6.th === 'rgb(10, 116, 115)' && /4px 4px 0px/.test(b6.sh), 'B6: title on the accent band, offset ink shadow');
  const m6 = await measure(); ok(m6.min >= 11 && m6.low >= 4.5, 'B6 floors: ' + m6.min + ' px, ' + m6.low.toFixed(2) + ' : 1');
  await shot('dfs-B6');

  console.log('A4 Console dark (DFS-022) and its exports');
  await pick('name-A4'); await pick('mode-dark'); await close();
  const dk = await pg.evaluate(() => ({ bg: getComputedStyle(document.querySelector('[data-testid="dash-board"]')).backgroundColor, t: getComputedStyle(document.querySelector('[data-testid="dash-grid"] section.dshb-tile')).backgroundColor, f: getComputedStyle(document.querySelector('[data-testid="dash-grid"] section.dshb-tile')).fontFamily }));
  ok(dk.bg !== 'rgb(255, 255, 255)' && dk.t === 'rgb(21, 28, 28)' && /Mono|monospace/.test(dk.f), 'the dark Console page: dark canvas, tiles #151C1C, mono font (' + JSON.stringify(dk) + ')');
  const md = await measure(); ok(md.min >= 11 && md.low >= 4.5, 'A4 dark floors: ' + md.min + ' px, ' + md.low.toFixed(2) + ' : 1 (' + md.lowAt + ')');
  ok(/A4/.test(await pg.textContent('[data-testid="dash-style"]')) && /Dark/.test(await pg.textContent('[data-testid="dash-style"]')), 'the Style button names the style and the mode');
  await shot('dfs-A4-dark');
  await pg.click('[data-testid="dash-export-btn"]');
  ok(/A4 Console · Dark/.test(await pg.textContent('[data-testid="dash-x-look-note"]')), 'the export dialog names the style and mode it writes');
  await pg.check('[data-testid="dash-x-png"]');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dash-x-go"]')]);
  const png = readFileSync(await dl.path()).toString('base64');
  const px = await pg.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const at = (x, y) => [...g.getImageData(x, y, 1, 1).data]; let dark = 0, n = 0; for (let y = 4; y < im.height; y += 37) for (let x = 4; x < im.width; x += 41) { const p = at(x, y); n++; if (p[0] + p[1] + p[2] < 200) dark++; } return { corner: at(2, 2), share: dark / n }; }, png);
  ok(px.corner[0] + px.corner[1] + px.corner[2] < 120 && px.share > 0.6, 'the page PNG is dark: corner ' + px.corner.slice(0, 3).join(',') + ', ' + Math.round(px.share * 100) + ' % dark samples');
  await pg.check('[data-testid="dash-x-svg"]');
  const [sv] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dash-x-go"]')]);
  const svg = readFileSync(await sv.path(), 'utf8');
  if (process.env.DUMP_SVG) console.log(svg.slice(0, 1500));
  ok(!/var\(--/.test(svg) && /font-family:[^>]*JetBrains Mono/.test(svg) && /fill: rgb\(/.test(svg), 'a tile SVG carries the drawn colours and the mono font, no token left');
  await pg.click('[data-testid="dash-export"] .th .tm');

  console.log('a tile override (tile ⋯ · Style)');
  await pg.click('[data-testid="dash-edit"]');
  const first = await pg.$eval(TILE, e => e.getAttribute('data-testid').slice(8));
  await pg.click('[data-testid="dash-menu-' + first + '"]'); await pg.click('[data-testid="dash-tstyle-' + first + '"]');
  await pg.click('[data-testid="dash-tstyle-' + first + '-B1"]'); await pg.waitForTimeout(300);
  ok(await pg.getAttribute('[data-testid="dash-el-' + first + '"]', 'data-dstyle') === 'B1' && await pg.locator('[data-testid="dash-own-style-' + first + '"]').count() === 1, 'the tile draws in B1 with a badge; the page stays A4');
  ok(await pg.$eval('[data-testid="dash-el-' + first + '"]', e => getComputedStyle(e).borderTopLeftRadius) === '10px', 'B1 radius 10 on that tile only');
  await shot('dfs-tile-override');
  await pg.click('[data-testid="dash-menu-' + first + '"]'); await pg.click('[data-testid="dash-tstyle-' + first + '"]'); await pg.click('[data-testid="dash-tstyle-' + first + '-page"]');
  ok(await pg.getAttribute('[data-testid="dash-el-' + first + '"]', 'data-dstyle') === 'A4', 'page (follows) removes the override');
  await pg.click('[data-testid="dash-edit"]');

  console.log('kept on the page; Reduce Motion; 375 px');
  await pg.click('[data-testid="dash-page-overview"]'); await pg.waitForTimeout(300);
  await pg.locator('[data-testid="dash-compose-bar"] [role="tab"]').last().click(); await pg.waitForSelector(TILE);
  ok(/A4/.test(await pg.textContent('[data-testid="dash-style"]')), 'the page keeps its style when you come back to it');
  ok(await pg.$eval(TILE, e => getComputedStyle(e).transitionDuration) !== '0s', 'style switches ease in the style\'s timing');
  await pg.emulateMedia({ reducedMotion: 'reduce' });
  ok(await pg.$eval(TILE, e => getComputedStyle(e).transitionDuration) === '0s', 'Reduce Motion: no transition');
  await pick('mode-light'); await pick('name-A2'); await close();
  await pg.setViewportSize({ width: 375, height: 800 }); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => { const d = document.querySelector('.dsh'); return d.scrollWidth <= d.clientWidth + 1; }), 'A2 at 375 px: no horizontal scroll');
  await shot('dfs-A2-375');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; }
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
