// QA walk of the extensions + community wave against the design boards (Dev Tools, Store, Install, Engine rules, Community, Post with
// repro pack, Composer). For each board: open the screen, check the parts the board shows, click every enabled button / tab / chip inside
// the screen (a sweep that skips destructive ones), and save a screenshot in app/shots/plg-qa/ (not committed). Community routes go to the
// real service on a throwaway SQLite database (scripts/lib-community-server.mjs). The deeper behaviour is in the per-card suites
// (test:plg-devtools-ui, test:plg-install-ui, test:plg-engine-ui, test:community-ui); this walk is the screen-by-board check.
//   node node_modules/vite/bin/vite.js --port 34191 --strictPort --host 127.0.0.1 & UI_URL=http://127.0.0.1:34191 node scripts/test-extensions-ui.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { communityServer } from './lib-community-server.mjs';
import { rulePackage, ALL_POINT_RULES } from './lib-plg-rules.mjs';

const BASE = process.env.UI_URL || 'http://127.0.0.1:34191';
const SHOTS = new URL('../shots/plg-qa/', import.meta.url);
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
// never clicked by the sweep: they delete, leave the screen or send something out
const SKIP = /^community$|uninstall|delete|remove|reset|disconnect|close|cancel|back|sign|post|send|report|upload|deploy|download|kill|×|✕/i;

const srv = await communityServer();
const browser = await chromium.launch();
const errors = [];
let ctx = null, pg = null;
const has = async (id) => (await pg.locator(sel(id)).count()) > 0;
const open = (id, props) => pg.evaluate(([i, p]) => window.__wsApp.wsOpen(i, p), [id, props || null]);
const shot = (name) => pg.screenshot({ path: new URL(name + '.png', SHOTS).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

// click every enabled, visible control inside the screen once; the screen must still be there and no page error may appear
async function sweep(root) {
  if ((process.env.NO_SWEEP || '').split(',').includes(root)) return 0;
  const before = errors.length;
  const handles = await pg.locator(sel(root) + ' :is(button, [role="tab"], [role="switch"], input[type="checkbox"])').all();
  let clicked = 0;
  const dialogs = await pg.locator('[role="dialog"]').count(); // workspace windows are dialogs too: Escape only closes what a click opened
  for (const h of handles) {
    // a click may re-render the screen: a control that is gone is skipped at once instead of waiting the default 30 s
    const label = await h.evaluate(el => [el.innerText, el.getAttribute('aria-label'), el.getAttribute('data-testid')].filter(Boolean).join(' ').trim(), null, { timeout: 1000 }).catch(() => null);
    if (label === null) continue;
    if (SKIP.test(label) || !(await h.isVisible().catch(() => false)) || !(await h.isEnabled({ timeout: 1000 }).catch(() => false))) continue;
    if (process.env.VERBOSE) console.log('    click ' + label);
    await h.click({ timeout: 2000 }).then(() => clicked++).catch(() => {});
    await pg.waitForTimeout(120);
    if (await pg.locator('[role="dialog"]').count() > dialogs) await pg.keyboard.press('Escape');
    if (!(await has(root))) { ok(false, root + ' disappeared after clicking "' + label + '"'); return clicked; }
  }
  ok(errors.length === before, root + ': ' + clicked + ' controls clicked, no page error' + (errors.length > before ? ': ' + errors.slice(before).join(' | ') : ''));
  return clicked;
}

const ready = async () => {
  await pg.waitForSelector('.gtop', { timeout: 120000 });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project, null, { timeout: 60000 });
  if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
};
// a new browser profile per board, so one board's windows never weigh on the next (a long single page crashed the renderer on a loaded machine)
async function fresh({ rules = false } = {}) {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch { /* blocked storage */ } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await ctx.route('**/api/community/**', async (route) => {
    const req = route.request(), u = new URL(req.url());
    const res = await fetch(srv.url + u.pathname + u.search, { method: req.method(), body: req.postData() || undefined,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + srv.sessions['u-rd'] } });
    await route.fulfill({ status: res.status, contentType: res.headers.get('content-type') || 'application/json', body: await res.text() });
  });
  pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('crash', () => console.log('  page crashed'));
  if (process.env.VERBOSE) pg.on('console', m => { if (m.type() === 'error') console.log('    console: ' + m.text().slice(0, 200)); });
  pg.on('dialog', d => d.accept('QA walk'));
  await pg.goto(BASE);
  await ready();
  if (!rules) return;
  // the Engine rules board needs installed priority rules: the synthetic "Acme engine rules" record of test:plg-engine-ui, put in the store
  const pkg = rulePackage(ALL_POINT_RULES);
  const record = { key: pkg.manifest.key, version: pkg.manifest.version, manifest: pkg.manifest, files: Object.fromEntries(Object.entries(pkg.files).map(([k, v]) => [k, [...v]])), installedAt: 1, enabled: true };
  await pg.evaluate((r) => new Promise((res, rej) => {
    const rq = indexedDB.open('solvarium.extensions', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('installed', { keyPath: 'key' });
    rq.onsuccess = () => { const t = rq.result.transaction('installed', 'readwrite'); t.objectStore('installed').put({ ...r, files: Object.fromEntries(Object.entries(r.files).map(([k, v]) => [k, new Uint8Array(v)])) }); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); };
    rq.onerror = () => rej(rq.error);
  }), record);
  await pg.reload();
  await ready();
}

console.log('board DevTools: F170');
await fresh();
await open('F170');
await pg.waitForSelector(sel('f170'), { timeout: 30000 });
await pg.click(sel('f170-new'));
await pg.fill(sel('f170-form-key'), 'acme.lookahead');
await pg.fill(sel('f170-form-name'), 'Three-week look-ahead');
await pg.fill(sel('f170-form-author'), 'Acme Planning');
await pg.click(sel('f170-form-ok'));
await pg.waitForSelector(sel('f170-tree'), { timeout: 10000 });
ok(await has('f170-sandbox'), 'the sandbox banner (board: "changes here never reach the live schedule")');
ok(await has('f170-tree') && await has('f170-files'), 'extension tree and file tabs');
for (const p of ['ai', 'kit', 'console', 'version']) ok(await has('f170-pane-' + p), 'pane ' + p + ' (board: Build with AI, Run test kit, Console, Create version)');
await pg.click(sel('f170-pane-kit'));
await pg.click(sel('f170-kit-run'));
await pg.waitForSelector(sel('f170-kit-result'), { timeout: 60000 });
ok(await pg.locator(sel('f170-kit-rows') + ' tr').count() > 0, 'Run test kit lists its checks');
await shot('devtools');
await sweep('f170');
await shot('devtools-after-sweep');

console.log('board Store: F171');
await fresh();
await open('F171', { nav: 'all' });
await pg.waitForSelector(sel('f171'), { timeout: 30000 });
await pg.waitForSelector(sel('f171-c-solvarium.offshore-calendars'), { timeout: 30000 }).catch(() => null);
for (const id of ['f171-nav-all', 'f171-nav-installed', 'f171-nav-company', 'f171-nav-updates', 'f171-cat-all', 'f171-search', 'f171-works', 'f171-sort', 'f171-file-label'])
  ok(await has(id), id + ' (board: nav, categories, search, works with, sort, install from file)');
ok(await pg.locator('[data-testid^="f171-c-"]').count() >= 3, 'the catalogue lists the three first-party packs');
{ // the Install button of a card sits inside the window (a column-wrapped body pushed it past the right edge)
  const win = await pg.locator(sel('f171')).boundingBox(), btn = await pg.locator(sel('f171-get-solvarium.offshore-calendars')).boundingBox();
  ok(!!btn && btn.x + btn.width <= win.x + win.width + 1, 'the card Install button is inside the window: ' + JSON.stringify(btn && Math.round(btn.x + btn.width)) + ' <= ' + Math.round(win.x + win.width));
}
await pg.fill(sel('f171-search'), 'offshore');
await pg.waitForTimeout(200);
ok(await pg.locator('[data-testid^="f171-c-"]').count() === 1, 'search narrows the list to one pack');
await pg.fill(sel('f171-search'), '');
await pg.click(sel('f171-open-solvarium.dcma-strict'));
await pg.waitForSelector(sel('f171-detail'));
for (const k of ['overview', 'permissions', 'versions', 'docs']) { await pg.click(sel('f171-dtab-' + k)).catch(() => {}); ok(await has('f171-d-' + k), 'detail tab ' + k); }
await pg.click(sel('f171-back'));
await shot('store');
await sweep('f171');

console.log('board Install: consent dialog');
await fresh(); // the Store sweep leaves a category filter or a detail open
await open('F171', { nav: 'all' });
await pg.waitForSelector(sel('f171-get-solvarium.offshore-calendars'), { timeout: 20000 });
await pg.click(sel('f171-get-solvarium.offshore-calendars'));
await pg.waitForSelector(sel('f171-dlg'), { timeout: 20000 });
ok(await has('f171-dlg-able') && await has('f171-dlg-not'), 'It will / will not be able to');
ok(await has('f171-dlg-adds'), 'Adds: what uninstall removes');
ok(await has('f171-dlg-me') && await has('f171-dlg-company'), 'Install for: Me / My company');
ok(await pg.isDisabled(sel('f171-dlg-install')), 'Install waits for the licence tick');
await pg.waitForTimeout(500); // the dialog fades in
await shot('install');
await pg.check(sel('f171-dlg-terms'));
await pg.click(sel('f171-dlg-install'));
await pg.waitForSelector(sel('f171-row-solvarium.offshore-calendars'), { timeout: 20000 });
ok(true, 'installed: the pack is on the Installed list');

console.log('board EngineRules: Level menu + F179');
await fresh({ rules: true });
// the menu items are taken when it opens, and the rules boot a moment after the page: reopen until the extension rule is there
for (let i = 0; i < 30; i++) {
  await pg.click(sel('level-airl'));
  if (await pg.waitForSelector(sel('hdr-menu-rule-x-work-first'), { timeout: 1000 }).catch(() => null)) break;
  await pg.keyboard.press('Escape');
}
ok(await has('hdr-menu-rule-LST') && await has('hdr-menu-rule-MTS') && await has('hdr-menu-rule-compare'), 'Level menu: Priority rule group with LST, MTS, Compare rules');
ok(await has('hdr-menu-rule-x-work-first'), 'Level menu: an installed extension rule is listed beside the built-in ones');
await shot('engine-rules-menu');
await pg.click(sel('hdr-menu-rule-compare'));
await pg.waitForSelector(sel('f179'), { timeout: 20000 });
await pg.click(sel('f179-compare-run'));
await pg.waitForSelector(sel('f179-row'), { timeout: 60000 });
const hashes = await pg.locator(sel('f179-hash')).allInnerTexts();
ok(hashes.length >= 2 && hashes.every(h => /^[0-9a-f]{8}$/.test(h)), 'Compare rules: one row per rule with finish, peak and hash: ' + hashes.join(', '));
ok(await has('f179-finish') && await has('f179-peak'), 'finish and peak crew columns');
await shot('engine-rules');
await sweep('f179');

console.log('board Community: F174');
await fresh();
await open('F174');
await pg.waitForSelector(sel('cm-list'), { timeout: 30000 });
ok(await has('cm-side') && await has('cm-q') && await has('cm-new'), 'channels, search, New post');
await pg.click(sel('cm-ch-cpm-qa'));
await pg.waitForSelector(sel('cm-post-' + srv.ids.p1));
ok(await has('cm-follow'), 'a channel has its bell (Follow)');
ok(/repro pack/.test(await pg.innerText(sel('cm-post-' + srv.ids.p1))), 'post row with the repro pack chip');
await shot('community');
await sweep('cm-page');

console.log('board ReproPost: F175');
await fresh();
await open('F175', { id: srv.ids.p1 });
await pg.waitForSelector(sel('cm-post-title'), { timeout: 30000 });
ok(await has('cm-pack') && await has('cm-hash'), 'repro pack card and result hash');
// known gap: a pack built by community/repro.js carries no other-engine results, so the board's "same pack on other engines" card shows only for seed posts
console.log('  gap  same pack on other engines: ' + ((await has('cm-engines')) ? 'shown' : 'not shown (the pack has no engines field)'));
await pg.click(sel('cm-sandbox'));
await pg.waitForSelector(sel('cm-sandbox-msg'), { timeout: 30000 });
ok(/same hash/i.test(await pg.innerText(sel('cm-sandbox-msg'))), 'Open in my sandbox: same engine, same hash');
ok(await has('cm-same') && await has('cm-follow-post') && await has('cm-copy') && await has('cm-reply-box'), 'I see this too, Follow, Copy link, the reply box');
await shot('repro-post');
await sweep('cm-thread');

console.log('board Composer: F176');
await fresh();
await open('F176', { channel: 'cpm-qa' });
await pg.waitForSelector(sel('cm-compose'), { timeout: 30000 });
for (const t of ['calc', 'question', 'bug', 'feature']) ok(await has('cm-type-' + t), 'type ' + t);
ok(await has('cm-vis-community') && await has('cm-vis-company'), 'who can read it');
ok(await has('cm-pack-sec') && await has('cm-preview') && await has('cm-stamp'), 'repro pack, what leaves your computer, calc stamp');
await pg.click(sel('cm-opt-names'));
ok(await has('cm-warn'), 'names off: the real names warning');
await pg.click(sel('cm-opt-names'));
await shot('composer');
await sweep('cm-compose');

ok(!errors.length, 'no page error over the walk: ' + errors.slice(0, 3).join(' | '));
await browser.close();
await srv.close();
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
