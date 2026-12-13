// Simple mode stage 1 (Solvarium; adapted from the Clausarium sibling) visual check: the canvas board "E · Simple mode tab" next to the app's Simple mode at 1440 and 1024.
// Writes side-by-side PNGs (board left, app right) and a JSON of computed colours / fonts / geometry per part.
//   APP_URL=http://127.0.0.1:33071/ OUT=/tmp/sme-visual node tools/simple-e/visual.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(HERE, '../../app/package.json'));
const { chromium } = require('playwright');
const guardRoute = (r) => r.abort();
const signInIfAsked = async () => {};
const quiet = (ctx) => ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* private mode */ } });
const BOARD = 'file://' + path.resolve(HERE, '../../docs/design/pipeline-canvas-mockups.html');
const APP_URL = (process.env.APP_URL || 'http://127.0.0.1:33071/').replace(/\/?$/, '/');
const OUT = process.env.OUT || path.resolve('sme-visual');
fs.mkdirSync(OUT, { recursive: true });
const PARTS = { 'top bar': '.stop', chat: '.chat', composer: '.composer', 'tab strip': '.tabstrip', 'active tab': '.tabstrip .tab.on, .tabstrip .tab[aria-selected=true]',
  'workspace header': '.ebar', toolbar: '.tb2', canvas: '.cvw', 'card DCMA': '.cvw .node[data-n="DCMA"]', 'card CPM': '.cvw .node[data-n="CPM"]',
  'pinned summary': '.pin', 'run button': '.stop .runb', 'project chip': '.stop .pchip', minimap: '.mmap', 'canvas controls': '.zpill' };
const PROPS = ['color', 'backgroundColor', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'borderTopColor', 'borderRadius'];
const read = (root) => ({ page }) => page.evaluate(({ root, PARTS, PROPS }) => {
  const fr = document.querySelector(root + ' .frame'), fb = fr.getBoundingClientRect(), o = {};
  for (const [k, sel] of Object.entries(PARTS)) {
    const e = fr.querySelector(sel.split(', ').map(s => s).join(', '));
    if (!e) { o[k] = null; continue; }
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    o[k] = { x: Math.round(r.x - fb.x), y: Math.round(r.y - fb.y), w: Math.round(r.width), h: Math.round(r.height), ...Object.fromEntries(PROPS.map(p => [p, cs[p]])) };
  }
  return { frame: { w: Math.round(fb.width), h: Math.round(fb.height) }, parts: o };
}, { root, PARTS, PROPS });
const browser = await chromium.launch();
const result = {};
for (const [aw, bw] of [[1440, 1600], [1024, 1024]]) {
  const bctx = await browser.newContext({ viewport: { width: 1800, height: 1100 } });
  const b = await bctx.newPage(); await b.goto(BOARD); await b.evaluate(() => localStorage.clear()); await b.reload();
  await b.click('[data-app="sv"]'); await b.click('[data-v="E"]'); if (bw === 1024) await b.click('[data-w="1024"]'); await b.waitForTimeout(400);
  const actx = await browser.newContext({ viewport: { width: aw, height: +(process.env.VH || 1000) } });
  const a = await actx.newPage(); const errors = [];
  a.on('pageerror', (e) => errors.push(String(e))); a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|403|401|404/.test(m.text())) errors.push(m.text()); });
  await quiet(actx); await a.route('**/api/**', guardRoute); await a.goto(APP_URL + '?simple=sample'); await signInIfAsked(a).catch(() => {});
  await a.evaluate(() => { localStorage.removeItem('solvarium.simple.sample.v1'); }); await a.reload();
  await a.waitForSelector('.sme .frame .stop'); await a.waitForTimeout(600);
  const B = await read('')({ page: b }), A = await read('.sme')({ page: a });
  const diffs = [];
  for (const k of Object.keys(PARTS)) {
    const x = B.parts[k], y = A.parts[k];
    if (!x || !y) { if (x || y) diffs.push(`${k}: ${x ? 'missing in app' : 'missing on board'}`); continue; }
    for (const p of PROPS) if (x[p] !== y[p]) diffs.push(`${k}.${p}: board ${x[p]} | app ${y[p]}`);
    for (const g of ['y', 'h']) if (Math.abs(x[g] - y[g]) > 1) diffs.push(`${k}.${g}: board ${x[g]} | app ${y[g]}`);
    if (bw === aw) for (const g of ['x', 'w']) if (Math.abs(x[g] - y[g]) > 1) diffs.push(`${k}.${g}: board ${x[g]} | app ${y[g]}`);
  }
  const ov = await a.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await b.locator('.frame').first().screenshot({ path: `${OUT}/board-${bw}.png` });
  await a.screenshot({ path: `${OUT}/app-${aw}.png` });
  result[aw] = { boardFrame: B.frame, appFrame: A.frame, overflow: ov, pageErrors: errors.length, errors: errors.slice(0, 3), diffs, board: B.parts, app: A.parts };
  console.log(`[${aw} vs board ${bw}] frame board ${B.frame.w}x${B.frame.h} app ${A.frame.w}x${A.frame.h}; overflow ${ov}; page errors ${errors.length}; style/geometry diffs ${diffs.length}`);
  for (const d of diffs) console.log('  ' + d);
  await bctx.close(); await actx.close();
}
fs.writeFileSync(`${OUT}/visual.json`, JSON.stringify(result, null, 1));
await browser.close();
