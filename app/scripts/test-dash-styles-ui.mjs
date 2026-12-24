// DFS step 1 in the real UI, on the Riverside demo: the Executive project summary in Classic (today), the Style picker (keyboard, 13 swatches,
// skins, Light / Dark), A1, A2 Ledger dense (DFS-023 measured: grid pitch, tiles per 1528 px screen, smallest text, text contrast), B6, a dark
// A4 page with its PNG export read back (dark pixels) and a tile SVG with no token left in it, a tile override, Reduce Motion, 375 px.
// The style details (canvas F08): Ledger toolbar and keys, Editorial margin index, Console path and command line, Tactile period thumb, Poster hero,
// the group B y-axis column (and its SVG export), the A1 draw-in, the style fonts (none for Classic, offline fallback), the themed gallery, the
// unknown-style notice; then every style is measured (text >= 11 px, contrast >= 4.5 : 1 over the page and its details) and shot at 1528 px.
// Usage: node scripts/test-dash-styles-ui.mjs   (dev server first; UI_URL=http://localhost:33091; SHOT_DIR=<dir> keeps screenshots)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';
import { TEMPLATES } from '../src/dashboard/templates.js';
import { TEMPLATES_KEY } from '../src/dashboard/addins.js';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1528, height: 960 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [], fontReqs = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('request', r => { if (/\/fonts\/|fonts\.g/.test(r.url())) fontReqs.push(r.url()); });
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
  for (const e of document.querySelectorAll('[data-testid="dash-board"] .dshb-main *')) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || e.closest('.dshb-menu, title')) continue;
    const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize), inSvg = e instanceof SVGElement, bg = bgOf(inSvg ? e.closest('svg') : e);
    const fg = mix(rgb(inSvg ? cs.fill : cs.color), bg), a = lum(fg), b = lum(bg), c = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (fs < min) { min = fs; at = e.tagName + ' ' + e.textContent.trim().slice(0, 20); }
    if (c < low) { low = c; lowAt = e.tagName + ' ' + e.textContent.trim().slice(0, 20); }
  }
  return { min, at, low, lowAt };
});
// every KPI number and the Poster hero: cut by an ellipsis, or outside a box that clips it (the plot, the tile body, the tile) -> the list of cut ones
const clipped = () => pg.evaluate(() => [...document.querySelectorAll('[data-testid="dash-grid"] .dshb-kstrip .kp b, [data-testid="dash-hero"] b')].filter(b => {
  if (b.scrollWidth > b.clientWidth + 1) return true;
  const r = b.getBoundingClientRect();
  for (let e = b.parentElement; e && !e.matches('.dshb-grid'); e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflow !== 'visible' || cs.overflowY !== 'visible') { const k = e.getBoundingClientRect(); if (r.bottom > k.bottom + 1 || r.top < k.top - 1 || r.right > k.right + 1) return true; } }
  return false;
}).map(b => (b.closest('section') || b).getAttribute('aria-label') + ': ' + b.textContent));
// the lowest contrast of a drawn series line against its tile (3 : 1 for graphics), and which line
const lines = () => pg.evaluate(() => {
  const rgb = (c) => { const k = /^color\(/.test(c) ? 255 : 1; return c.match(/[\d.]+/g).slice(0, 3).map(x => +x * k); };
  const lum = (c) => { const [r, g, b] = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let low = 99, at = '';
  for (const l of document.querySelectorAll('[data-testid="dash-grid"] .dshb-ch .ln')) {
    const a = lum(getComputedStyle(l).stroke), b = lum(getComputedStyle(l.closest('section')).backgroundColor), c = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (c < low) { low = c; at = l.closest('section').getAttribute('aria-label') + ' ' + getComputedStyle(l).stroke; }
  }
  return { low, at };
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
  const cb = await pg.evaluate(() => { const d = document.querySelector('[data-testid="dash-board"]'); return { s: d.dataset.dstyle, k: d.dataset.dskin, m: d.dataset.dmode, page: !!d.querySelector('.dshb-ledger, .dshb-cmd, .dshb-dial, .dshb-hero, .dshb-margin, .dshb-yax') }; });
  ok(cb.s === 'classic' && cb.k === 'sol' && cb.m === 'light' && !cb.page, 'Classic has no page detail and no y-axis column (' + JSON.stringify(cb) + ')');
  ok(!fontReqs.length, 'Classic asks for no web font (' + fontReqs.join(', ') + ')');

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
  const led = await pg.evaluate(() => { const l = document.querySelector('[data-testid="dash-ledger"]'); return l && { t: l.textContent, kbd: [...l.querySelectorAll('kbd')].map(k => k.textContent), first: l === document.querySelector('.dshb-main').firstElementChild }; });
  const nTiles = await pg.locator(TILE).count();
  ok(led && led.t.includes(nTiles + ' tiles') && led.t.includes('data date') && led.kbd.join() === 'F,E,Esc' && led.first, 'Ledger toolbar first: page, ' + nTiles + ' tiles, data date, F / E / Esc chips (' + JSON.stringify(led) + ')');
  ok(await pg.locator(TILE + ' .dshb-cnt').count() >= 1 && await pg.locator(TILE + ' .th .keys').count() >= 1, 'Ledger tile headers: a count chip and the point keys on a wide chart');
  await pg.focus('[data-testid="dash-menu-' + await pg.$eval(TILE, e => e.getAttribute('data-testid').slice(8)) + '"]'); await pg.keyboard.press('f');
  ok(await pg.evaluate(() => !!document.activeElement.closest('[data-testid="dash-rail"]')), 'F moves the focus to the filter rail');
  await pg.keyboard.press('e'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute('[data-testid="dash-edit"]', 'aria-pressed') === 'true', 'E switches Edit on');
  await pg.keyboard.press('e'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute('[data-testid="dash-edit"]', 'aria-pressed') === 'false', 'E again switches it off');

  console.log('A3 Editorial: margin index, tile numbers');
  await pick('name-A3'); await close();
  const ed = await pg.evaluate(() => { const m = document.querySelector('[data-testid="dash-margin"]'); return m && { n: m.querySelectorAll('li').length, num: m.querySelector('li b').textContent, serif: getComputedStyle(m.querySelector('li b')).fontFamily, left: m.getBoundingClientRect().right <= document.querySelector('[data-testid="dash-grid"]').getBoundingClientRect().left, idx: document.querySelector('[data-testid="dash-grid"] .dshb-idx').textContent }; });
  ok(ed && ed.n >= 4 && ed.num === 'i' && /serif|Georgia/.test(ed.serif) && ed.left && ed.idx === '1', 'Editorial: margin of ' + (ed && ed.n) + ' findings left of the grid, serif numerals i …, tiles numbered (' + JSON.stringify(ed) + ')');
  const me = await measure(); ok(me.min >= 11 && me.low >= 4.5, 'A3 floors with the margin: ' + me.min + ' px, ' + me.low.toFixed(2) + ' : 1 (' + me.at + ' / ' + me.lowAt + ')');

  console.log('A5 Tactile: the period thumb');
  await pick('name-A5'); await close();
  const th0 = await pg.$eval('[data-testid="dash-dial"] .thumb', e => e.getBoundingClientRect().left);
  await pg.click('[data-testid="dash-dial-month"]'); await pg.waitForTimeout(500);
  const th1 = await pg.$eval('[data-testid="dash-dial"] .thumb', e => e.getBoundingClientRect().left);
  ok(await pg.getAttribute('[data-testid="dash-f-period-month"]', 'aria-pressed') === 'true' && await pg.getAttribute('[data-testid="dash-dial-month"]', 'aria-checked') === 'true' && th1 > th0, 'Month on the thumb sets the page period (rail agrees); the thumb slides right (' + th0 + ' -> ' + th1 + ')');
  await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(200);
  ok(await pg.getAttribute('[data-testid="dash-f-period-week"]', 'aria-pressed') === 'true' && await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'dash-dial-week', 'ArrowLeft picks Week and keeps the focus on it (roving radio)');
  ok(await pg.$eval('[data-testid="dash-dial"] .thumb', e => getComputedStyle(e).transitionDuration) === '0.3s', 'the thumb slides in the Tactile timing (300 ms spring)');

  console.log('A6 Poster: the hero number');
  await pick('name-A6'); await close();
  const hero = await pg.evaluate(() => { const h = document.querySelector('[data-testid="dash-hero"]'), k = document.querySelector('[data-testid="dash-grid"] .dshb-kstrip .kp b'); return h && { n: h.querySelector('b').textContent, fs: parseFloat(getComputedStyle(h.querySelector('b')).fontSize), sh: getComputedStyle(h).boxShadow, k: k && k.textContent }; });
  ok(hero && hero.fs >= 48 && /4px 4px 0px/.test(hero.sh) && hero.n === hero.k, 'Poster: the headline KPI as a ' + (hero && hero.fs) + ' px number on an ink-framed band, the same value as its card (' + JSON.stringify(hero) + ')');
  await shot('dfs-A6');

  console.log('A1: the lines draw in (1200 ms)');
  await pick('name-A1'); await close();
  const dr = await pg.$eval('[data-testid="dash-grid"] .dshb-ch .ln.dr', e => ({ n: getComputedStyle(e).animationName, d: getComputedStyle(e).animationDuration, len: e.getAttribute('pathLength') }));
  ok(dr.n === 'dshb-draw' && dr.d === '1.2s' && dr.len === '1', 'A1 lines draw in: ' + JSON.stringify(dr));

  console.log('B1: the affectUI y-axis column');
  await pick('name-B1'); await close();
  const yb = await pg.evaluate(() => { const ax = document.querySelector('[data-testid="dash-grid"] .dshb-yax'); if (!ax) return null; const svg = ax.parentElement.querySelector('svg'); return { ticks: [...ax.children].map(s => s.textContent), svgTicks: svg.querySelectorAll('.tk').length, fs: parseFloat(getComputedStyle(ax).fontSize) }; });
  ok(yb && yb.ticks.length >= 2 && yb.svgTicks === 0 && yb.fs >= 11, 'B1: y values in an HTML column, none left in the SVG (' + JSON.stringify(yb) + ')');
  const bm = await measure(); ok(bm.min >= 11 && bm.low >= 4.5, 'B1 floors with the column: ' + bm.min + ' px, ' + bm.low.toFixed(2) + ' : 1');
  await pg.click('[data-testid="dash-export-btn"]'); await pg.check('[data-testid="dash-x-svg"]');
  const files = []; pg.on('download', d => files.push(d));
  await pg.click('[data-testid="dash-x-go"]'); await pg.waitForTimeout(800);
  const texts = await Promise.all(files.map(async d => readFileSync(await d.path(), 'utf8')));
  ok(texts.some(t => yb.ticks.every(v => t.includes('>' + v + '</text>'))), 'the tile SVG of a B chart carries its y values (' + files.length + ' files)');
  pg.removeAllListeners('download');
  await pg.click('[data-testid="dash-export"] .th .tm');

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

  console.log('A4 Console: status path and the command line');
  ok(/dash\/executive\//i.test(await pg.textContent('[data-testid="dash-grid"] .dshb-path')) && await pg.locator('[data-testid="dash-grid"] .dshb-dot').count() === await pg.locator(TILE).count(), 'every tile header: a status dot, wide ones the dash/executive/ path');
  const cmd = async (t) => { await pg.fill('[data-testid="dash-cmd-input"]', t); await pg.press('[data-testid="dash-cmd-input"]', 'Enter'); await pg.waitForTimeout(250); return pg.evaluate(() => { const o = document.querySelector('[data-testid="dash-cmd-out"]'); return { t: o.textContent, err: o.classList.contains('err') }; }); };
  ok(/period=week/.test(await pg.getAttribute('[data-testid="dash-cmd-input"]', 'placeholder')), 'the line shows the page filter as a command');
  let o = await cmd('filter period=month');
  ok(!o.err && await pg.getAttribute('[data-testid="dash-f-period-month"]', 'aria-pressed') === 'true', 'filter period=month sets the page period through the rail action (' + o.t + ')');
  o = await cmd('filter wbs=nowhere'); ok(o.err && /nowhere/.test(o.t), 'an unknown value is said, nothing changes (' + o.t + ')');
  o = await cmd('launch'); ok(o.err && /help/.test(o.t), 'an unknown command points to help');
  await pg.press('[data-testid="dash-cmd-input"]', 'ArrowUp'); await pg.press('[data-testid="dash-cmd-input"]', 'ArrowUp');
  ok(await pg.inputValue('[data-testid="dash-cmd-input"]') === 'filter wbs=nowhere', 'ArrowUp walks the history');
  await pg.press('[data-testid="dash-cmd-input"]', 'Escape'); ok(await pg.inputValue('[data-testid="dash-cmd-input"]') === '', 'Esc clears the line');
  o = await cmd('filter period=week');
  o = await cmd('export png');
  ok(await pg.isChecked('[data-testid="dash-x-png"]') && await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'dash-x-go', 'export png opens Export on PNG with the focus on its button (' + o.t + ')');
  await pg.click('[data-testid="dash-export"] .th .tm');
  o = await cmd('help'); ok(/filter/.test(o.t) && /export/.test(o.t), 'help lists the commands');
  o = await cmd('style B4'); await pg.waitForTimeout(300);
  ok(/B4/.test(await pg.textContent('[data-testid="dash-style"]')) && await pg.locator('[data-testid="dash-cmd-input"]').count() === 1, 'style B4 sets the page style through the Style action (still a Console line)');
  await cmd('style A4');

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
  ok(await pg.$eval('[data-testid="dash-grid"] .dshb-ch .ln', e => getComputedStyle(e).animationName) === 'none' || !await pg.locator('[data-testid="dash-grid"] .dshb-ch .ln').count(), 'Reduce Motion: no line draw-in');
  await pick('mode-light'); await pick('name-A1'); await close();
  ok(await pg.$eval('[data-testid="dash-grid"] .dshb-ch .ln.dr', e => getComputedStyle(e).animationName) === 'none', 'A1 under Reduce Motion: the lines are drawn at once');

  console.log('style fonts: self-hosted, only for a look that needs them; offline falls back');
  const jak = () => pg.evaluate(() => [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Plus Jakarta Sans' && f.status === 'loaded' && /U\+0-FF|U\+0000-00FF/i.test(f.unicodeRange)));
  ok(!fontReqs.length, 'no font request through A1 … B6 on the Solvarium skin (' + fontReqs.length + ')');
  await pg.route('**/fonts/**', r => r.abort());
  await pick('skin-buds'); await close();
  ok(fontReqs.some(u => u.includes('/fonts/plus-jakarta-sans-latin.woff2')) && !fontReqs.some(u => /fonts\.g/.test(u)) && !await jak(), 'buds asks for the self-hosted Plus Jakarta Sans; offline it is not registered (system stack draws)');
  ok(/Plus Jakarta Sans/.test(await pg.$eval(TILE, e => getComputedStyle(e).fontFamily)), 'the stack still names the face, so it applies once loaded');
  await pg.unroute('**/fonts/**');
  await pick('skin-tide'); await close(); await pg.waitForTimeout(600);
  ok(await jak(), 'back online, the next look that needs it loads it');
  await pick('skin-sol'); await close();

  console.log('the template gallery follows the style and mode; an unknown style is named');
  const T = TEMPLATES.find(t => t.id === 'tpl-exec');
  await pg.evaluate(([k, t]) => localStorage.setItem(k, JSON.stringify([t])), [TEMPLATES_KEY, { kind: 'solvarium.dashboard-template', v: 1, id: 'old-style', name: 'Old style report', source: 'By Community', widgets: T.widgets.slice(0, 2), style: { name: 'C3' } }]);
  await pick('name-A4'); await pick('mode-dark'); await close();
  await pg.click('[data-testid="dash-templates"]'); await pg.waitForSelector('[data-testid="dash-page-empty"]');
  await pg.click('[data-testid="dash-page-empty"] button[aria-pressed]');
  await pg.waitForSelector('[data-testid="dash-tpl-old-style"]');
  const gal = await pg.evaluate(() => {
    const rgb = (c) => { const k = /^color\(/.test(c) ? 255 : 1; return c.match(/[\d.]+/g).slice(0, 3).map(x => +x * k); }, lum = (c) => { const [r, g, b] = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const b = document.querySelector('[data-testid="dash-tpl-old-style"] .srcb'), mini = document.querySelector('[data-testid="dash-tpl-old-style"] .mini'), cs = getComputedStyle(b);
    return { bg: cs.backgroundColor, c: cr(cs.color, cs.backgroundColor), fs: parseFloat(cs.fontSize), mini: lum(getComputedStyle(mini).backgroundColor), card: lum(getComputedStyle(b.closest('.tpl')).backgroundColor) };
  });
  ok(gal.mini < 0.1 && gal.card < 0.1 && gal.c >= 4.5 && gal.fs >= 11, 'dark A4 gallery: dark thumbnails and cards, badge ' + gal.c.toFixed(2) + ' : 1 at ' + gal.fs + ' px (' + JSON.stringify(gal) + ')');
  ok(/C3/.test(await pg.textContent('[data-testid="dash-tpl-unknown-old-style"]')), 'the card says its style C3 is unknown');
  await shot('dfs-gallery-A4-dark');
  await pg.click('[data-testid="dash-tpl-use-old-style"]'); await pg.waitForSelector('[data-testid="dash-style-unknown"]');
  ok(/C3/.test(await pg.textContent('[data-testid="dash-style-unknown"]')) && /Classic/.test(await pg.textContent('[data-testid="dash-style-unknown"]')) && !/A4/.test(await pg.textContent('[data-testid="dash-style"]')), 'applied: the page draws in Classic and says why (notice, not silent)');
  await pick('name-B2'); await close();
  ok(!await pg.locator('[data-testid="dash-style-unknown"]').count(), 'picking a style ends the notice');
  await pg.evaluate((k) => localStorage.removeItem(k), TEMPLATES_KEY);
  await pg.click('[data-testid="dash-templates"]'); await pg.waitForSelector('[data-testid="dash-page-empty"]');
  if (!await pg.locator('[data-testid="dash-tpl-use-tpl-exec"]').count()) await pg.click('[data-testid="dash-page-empty"] button[aria-pressed]');
  await pg.click('[data-testid="dash-tpl-use-tpl-exec"]'); await pg.waitForSelector(TILE); await pg.waitForTimeout(300);

  console.log('every style: floors over the page and its details (light; dark for A4 and B6), and the F08 shots');
  await pg.emulateMedia({ reducedMotion: 'no-preference' });
  await pg.setViewportSize({ width: 1528, height: 1500 });
  for (const [s, m] of [...['classic', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6'].map(x => [x, 'light']), ['A4', 'dark'], ['B6', 'dark']]) {
    await pick('name-' + s); await pick('mode-' + m); await close(); await pg.mouse.move(2, 2); await pg.waitForTimeout(1300); // no hover tooltip; the A1 draw-in ends before the shot
    const cut = await clipped(); ok(!cut.length, s + ' ' + m + ': no KPI number clipped' + (cut.length ? ' (' + cut.join(' | ') + ')' : ''));
    const kb = await pg.evaluate(() => { const t = [...document.querySelectorAll('[data-testid="dash-grid"] section.dshb-tile')].find(x => x.querySelector('.dshb-note')), k = t && t.querySelector('.dshb-kstrip'), nt = t && t.querySelector('.dshb-note');
      return t && { bare: t.classList.contains('bare'), head: getComputedStyle(t.querySelector('.th strong')).display !== 'none', lab: k.querySelector('.kp span').textContent, desc: k.getAttribute('aria-describedby') === nt.id && !!nt.id, tip: nt.title === nt.textContent, one: getComputedStyle(nt).whiteSpace === 'nowrap' }; });
    ok(kb && (s === 'classic' ? !kb.bare && kb.head && !kb.desc : kb.bare && !kb.head && kb.lab.includes(' · ') && kb.desc && kb.tip && kb.one),
      s + ' ' + m + (s === 'classic' ? ': the KPI tile keeps its header' : ': a KPI tile has no header strip, its title in the card, the note one line with its full text in a tooltip and aria-describedby') + ' (' + JSON.stringify(kb) + ')');
    const ln = await lines(); if (s !== 'classic') ok(ln.low >= 3, s + ' ' + m + ': every series line reads at ' + ln.low.toFixed(2) + ' : 1 (>= 3; ' + ln.at + ')');
    if (s === 'classic') continue; // Classic keeps today's 9.5 px ticks (its floors are DFS-023's uiux floors)
    const f = await measure(); ok(f.min >= 11 && f.low >= 4.5, s + ' ' + m + ': smallest text ' + f.min + ' px, lowest contrast ' + f.low.toFixed(2) + ' : 1' + (f.min < 11 || f.low < 4.5 ? ' (' + f.at + ' / ' + f.lowAt + ')' : ''));
    if (SHOT) await pg.locator('[data-testid="dash-board"]').screenshot({ path: join(SHOT, 'dfs-F08-' + s + (m === 'dark' ? '-dark' : '') + '.png') });
  }
  await pg.setViewportSize({ width: 1528, height: 960 });
  await pick('mode-light'); await pick('name-A2'); await close();
  await pg.setViewportSize({ width: 375, height: 800 }); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => { const d = document.querySelector('.dsh'); return d.scrollWidth <= d.clientWidth + 1; }), 'A2 at 375 px: no horizontal scroll');
  await shot('dfs-A2-375');
  for (const s of ['A3', 'A4', 'A5', 'A6', 'B1']) {
    await pick('name-' + s); await close();
    ok(await pg.evaluate(() => { const d = document.querySelector('.dsh'); return d.scrollWidth <= d.clientWidth + 1; }), s + ' at 375 px (with its page detail): no horizontal scroll');
  }
  await shot('dfs-B1-375');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; }
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
