// Mock-vs-live parity, panel by panel: `node scripts/ui-parity.mjs [top|left|right|bottom|all]` (default all).
// Compares docs/prds/four-panel-layout-mock.html (file://) with the running app (UI_URL, default http://localhost:33033) on a SPIDER project
// (Projects tab > Project folders > 1km_road_*.json; none available = SKIP, exit 0). Never Riverside 30, never a copied fixture.
// One line per row: PASS|FAIL panel/mode row  mock=...  live=...; exit 1 on any FAIL. Tables are data-only in scripts/parity/<panel>.mjs.
//
// How the two pages are made comparable (each of these was a false alarm once):
//  - the mock page has a .ctl bar above .app: every mock y is measured against #app, and the mock viewport is that much taller, so both apps are
//    the same size (PARITY_W x PARITY_H, default 1600 x 900);
//  - same ribbon mode in both, set explicitly: mock S.tbMode / S.ribbon, live through the header's own Ribbon / Icons and fold buttons
//    (the live app rewrites its saved ribbon pref while it loads, so the pref is set after the load, not before). Modes: folded, icons.
//    The mock's labelled ribbon wraps by width, the live one does not, so labelled is not compared;
//  - mock = the Planner preset (ribbon folded, Navigator, details, Properties + Agent); live = its default layout; the mock's selected
//    activity (A9) has its live counterpart: the first critical activity of the Navigator.
// Row = [id, mockSpec, liveSpec, props, opts]. Spec = css | [css, index, textRegexSource]. props = tokens of: x y w h font color bg rad bd text tip
// (default 'x y w h font color bg rad bd text'). opts = { tol: px (1), t: 'skip' | 'digits' | undefined (exact text), list: true }.
// rel: 'rowId' | 'rowId:left' compares x as the distance from the right (or left) edge of that earlier row, in each page, so a data-driven width
// (project name, KPI values) shifts nothing it should not; the gaps between elements are still compared.
// list: pairs mock item i with live item i for every mock item; extra live items are reported as "extra" and are never a FAIL (they must
// come after the mock part, which the pairing proves: an extra in front shifts the box of every later item).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.UI_URL || 'http://localhost:33033';
const W = +(process.env.PARITY_W || 1600), H = +(process.env.PARITY_H || 900);
const MOCK = pathToFileURL(resolve(HERE, '../../docs/prds/four-panel-layout-mock.html')).href;
const PANELS = ['top', 'left', 'right', 'bottom'];
const arg = process.argv[2] || 'all';
if (arg !== 'all' && !PANELS.includes(arg)) { console.error('usage: node scripts/ui-parity.mjs [top|left|right|bottom|all]'); process.exit(2); }

// ---- in-page measurement (the same function runs on the mock and on the live page) ----
function measureAll({ specs, origin }) {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const one = (e) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    const rd = (n) => Math.round(n * 10) / 10;
    const side = ['Top', 'Right', 'Bottom', 'Left'].map(k => s['border' + k + 'Width'] === '0px' || s['border' + k + 'Style'] === 'none' ? '0' : parseFloat(s['border' + k + 'Width']) + ' ' + s['border' + k + 'Color']);
    return { x: rd(r.x - origin.x), y: rd(r.y - origin.y), w: rd(r.width), h: rd(r.height), ff: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), fs: s.fontSize, fw: s.fontWeight,
      color: s.color, bg: s.backgroundColor, rad: s.borderRadius, bd: side.join(' | '), text: norm(e.textContent), tip: e.getAttribute('title') || e.getAttribute('aria-label') || '' };
  };
  return specs.map(([css, idx, re]) => {
    let all = [...document.querySelectorAll(css)].filter(vis);
    if (re) all = all.filter(e => new RegExp(re).test(norm(e.textContent)));
    return { n: all.length, items: idx === 'all' ? all.map(one) : (all[idx || 0] ? [one(all[idx || 0])] : []) };
  });
}

// ---- compare ----
const norm2 = (s, how) => how === 'skip' ? '' : how === 'digits' ? s.replace(/\d+/g, '#') : s;
function compare(m, l, props, opts, base = [0, 0]) {
  const tol = opts.tol ?? 1, d = [];
  const pos = (k) => { const a = k === 'x' ? m.x - base[0] : m[k], b = k === 'x' ? l.x - base[1] : l[k]; if (Math.abs(a - b) > tol) d.push(k + ' ' + (k === 'x' && base[0] ? '(from ' + opts.rel + ') ' : '') + Math.round(a * 10) / 10 + '->' + Math.round(b * 10) / 10); };
  for (const p of props) {
    if (['x', 'y', 'w', 'h'].includes(p)) pos(p);
    else if (p === 'font') { for (const k of ['ff', 'fs', 'fw']) if (m[k] !== l[k]) d.push(k + ' ' + m[k] + '->' + l[k]); }
    else if (p === 'text') { if (norm2(m.text, opts.t) !== norm2(l.text, opts.t)) d.push('text "' + m.text + '"->"' + l.text + '"'); }
    else if (m[p] !== l[p]) d.push(p + ' ' + m[p] + '->' + l[p]);
  }
  return d;
}
const brief = (e) => !e ? 'MISSING' : '[' + e.x + ',' + e.y + ' ' + e.w + 'x' + e.h + ' ' + e.ff + ' ' + e.fs + '/' + e.fw + ' ' + e.color.replace(/rgba?\(|\)| /g, '') + ' bg ' + e.bg.replace(/rgba?\(|\)| /g, '') + ' r ' + e.rad + (e.text ? ' "' + e.text.slice(0, 40) + '"' : '') + ']';

// ---- pages ----
async function openMock(browser, mode) {
  const pg = await browser.newPage({ viewport: { width: W, height: H + 69 } });
  await pg.goto(MOCK, { waitUntil: 'load' });
  await pg.waitForSelector('#app .hdr');
  const ctl = await pg.evaluate(() => document.querySelector('#ctl').getBoundingClientRect().height);
  await pg.setViewportSize({ width: W, height: Math.round(H + ctl) });
  await pg.evaluate((icons) => { document.querySelector('.ctl [data-v=planner]').click(); S.tbMode = 'icons'; S.ribbon = !!icons; render(); }, mode === 'icons');
  await pg.waitForTimeout(300);
  return { pg, origin: await pg.evaluate(() => { const r = document.getElementById('app').getBoundingClientRect(); return { x: r.x, y: r.y }; }) };
}

// Open the first 1km_road_* Spider file from the Projects tab shelf; null = none available.
async function openLive(browser, mode) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  await pg.goto(BASE + '/#tab=projects', { waitUntil: 'load' });
  await pg.click('[data-testid="home-shelf-folders"]', { timeout: 20000 }).catch(() => {});
  if (!(await pg.waitForSelector('[data-testid="folder-library"]', { timeout: 20000 }).catch(() => null))) return { skip: 'no Project folders shelf (the server has no library.local.json folder)' };
  await pg.click('[data-testid="lib-cat-spider"]');
  await pg.fill('input[aria-label="Search files"]', '1km_road');
  await pg.waitForTimeout(400);
  const open = pg.locator('[data-testid^="lib-file-1km_road"] button:text-is("Open")').first();
  if (!(await open.count())) return { skip: 'no 1km_road_*.json in the Project folders shelf' };
  await open.click();
  await pg.waitForSelector('[data-testid="calc-chip"]', { timeout: 20000 }).catch(() => {});
  const x = await pg.$('[data-testid="import-panel"] button[title="Close"]'); if (x) await x.click();
  await pg.goto(BASE + '/#tab=gantt'); await pg.waitForSelector('[data-testid="ws-host"]', { timeout: 20000 });
  await pg.waitForTimeout(1200);
  // the same ribbon mode as the mock: Icons (opens the ribbon), then fold it for 'folded'
  await pg.click('[data-testid="rb-style"]'); await pg.click('[data-testid="bar-item-icons"]'); await pg.waitForTimeout(200);
  const folded = await pg.$('[data-testid="rb-collapse"][aria-pressed="true"]');
  if (mode === 'folded' && !folded) await pg.click('[data-testid="rb-collapse"]');
  if (mode === 'icons' && folded) await pg.click('[data-testid="rb-collapse"]');
  // the mock's selected activity (A9: critical, one predecessor / successor / assignment): the first live one with the same shape
  const acts = pg.locator('[data-testid^="nav-act-"]');
  for (let i = 0, n = await acts.count(); i < Math.min(n, 30); i++) {
    await acts.nth(i).click().catch(() => {}); await pg.waitForTimeout(200);
    const ok = await pg.evaluate(() => /CRITICAL/.test(document.querySelector('[data-testid=bp-sel]')?.innerText || '') && ['pred', 'succ', 'assign'].every(k => /^[0-9]$/.test(document.querySelector('[data-testid=bp-badge-' + k + ']')?.innerText || '')));
    if (ok) break;
  }
  await pg.waitForTimeout(300);
  await pg.waitForTimeout(500);
  return { pg, ctx, origin: { x: 0, y: 0 } };
}

function runRows(panel, mode, rows, mm, lm) {
  let pass = 0, fail = 0;
  const edge = {}; // row id -> [mock [left, right], live [left, right]] of its first / last item, for opts.rel
  const say = (ok, id, m, l, extra = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + panel + '/' + mode + ' ' + id + '  mock=' + m + '  live=' + l + extra); };
  rows.forEach(([id, ms, ls, props = 'x y w h font color bg rad bd text', opts = {}], i) => {
    const mr = mm[i], lr = lm[i], pr = props.split(' ');
    const ends = (it) => it.length ? [it[0].x, it[it.length - 1].x + it[it.length - 1].w] : [0, 0];
    edge[id] = [ends(mr.items), ends(lr.items)];
    const [rid, side] = (opts.rel || '').split(':'), rb = rid ? edge[rid] : null, base = rb ? [rb[0][side === 'left' ? 0 : 1], rb[1][side === 'left' ? 0 : 1]] : [0, 0];
    if (!mr.items.length) return say(false, id, 'MISSING', brief(lr.items[0]), '  (table error: no mock element for ' + JSON.stringify(ms) + ')');
    if (!opts.list) {
      const m = mr.items[0], l = lr.items[0];
      if (!l) return say(false, id, brief(m), 'MISSING');
      const d = compare(m, l, pr, opts, base);
      return say(!d.length, id, brief(m), brief(l), d.length ? '  diff: ' + d.join('; ') : '');
    }
    mr.items.forEach((m, k) => {
      const l = lr.items[k];
      if (!l) return say(false, id + '#' + k, brief(m), 'MISSING');
      const d = compare(m, l, pr, opts, base);
      say(!d.length, id + '#' + k, brief(m), brief(l), d.length ? '  diff: ' + d.join('; ') : '');
    });
    if (lr.items.length > mr.items.length) console.log('INFO ' + panel + '/' + mode + ' ' + id + '  live has ' + (lr.items.length - mr.items.length) + ' extra item(s) after the mock part (allowed)');
  });
  return { pass, fail };
}

const specOf = (s, list) => { const [css, idx, re] = typeof s === 'string' ? [s] : s; return [css, list ? 'all' : idx || 0, re]; };
const wanted = arg === 'all' ? PANELS : [arg];
const tables = Object.fromEntries(await Promise.all(wanted.map(async p => [p, (await import('./parity/' + p + '.mjs')).default])));
const modes = [...new Set(wanted.flatMap(p => Object.keys(tables[p])))];

let browser, code = 0;
const sum = [];
try {
  browser = await chromium.launch();
  for (const mode of modes) {
    const live = await openLive(browser, mode).catch(e => ({ error: e.message }));
    if (live.error) { console.log('FAIL setup/' + mode + '  the live app at ' + BASE + ' did not open: ' + live.error.split('\n')[0]); code = 1; continue; }
    if (live.skip) { console.log('SKIP ui-parity: ' + live.skip + ' (needs a served app with a Spider project; nothing was compared)'); process.exit(0); }
    const mock = await openMock(browser, mode);
    for (const p of wanted) {
      const rows = tables[p][mode]; if (!rows) continue;
      const mm = await mock.pg.evaluate(measureAll, { specs: rows.map(r => specOf(r[1], r[4]?.list)), origin: mock.origin });
      const lm = await live.pg.evaluate(measureAll, { specs: rows.map(r => specOf(r[2], r[4]?.list)), origin: live.origin });
      const r = runRows(p, mode, rows, mm, lm);
      sum.push([p + '/' + mode, r]);
    }
    await mock.pg.close(); await live.ctx.close();
  }
} finally { if (browser) await browser.close().catch(() => {}); }
let P = 0, F = 0;
for (const [k, r] of sum) { console.log('SUMMARY ' + k + '  pass ' + r.pass + '  fail ' + r.fail); P += r.pass; F += r.fail; }
console.log('SUMMARY total  pass ' + P + '  fail ' + F);
process.exit(F || code ? 1 : 0);
