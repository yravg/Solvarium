// UI smoke of the engine rules (PLG-031 / PLG-033) on the construction demo: a synthetic "Acme engine rules" record put in the extension store,
// then the Level menu lists its priority rules, levelling with one puts x:key/id@version#hash in the KPI calc stamp, Compare rules (F179) shows
// one row per rule with finish / peak / hash, the Validation tab shows the extension checks in their own group, and other points run from F179.
// A Level menu opened before the rules arrive lists them as soon as they do (no reopen); the Spider Level menu says the rules are AIRL's.
// Dev server up: UI_URL=http://127.0.0.1:<port>.
//   node node_modules/vite/bin/vite.js --port 34131 --host 127.0.0.1 & UI_URL=http://127.0.0.1:34131 node scripts/test-plg-engine-ui.mjs
import { chromium } from 'playwright';
import { rulePackage, ALL_POINT_RULES } from './lib-plg-rules.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const pkg = rulePackage(ALL_POINT_RULES);
const record = { key: pkg.manifest.key, version: pkg.manifest.version, manifest: pkg.manifest, files: Object.fromEntries(Object.entries(pkg.files).map(([k, v]) => [k, [...v]])), installedAt: 1, enabled: true };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* blocked storage */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const has = async (id) => (await pg.locator(sel(id)).count()) > 0;
const dismissGate = async () => { if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click()); };
const toConstruction = async () => { await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project, null, { timeout: 60000 }); await pg.evaluate(() => window.__wsApp.initDataset('construction', false)); await pg.waitForTimeout(600); await dismissGate(); };

await pg.goto(BASE);
await pg.waitForSelector('.gtop', { timeout: 60000 });
await toConstruction();
console.log('nothing installed');
await pg.click(sel('level-airl'));
ok(await has('hdr-menu-level-now') && !(await has('hdr-menu-rule-LST')), 'Level menu as before: no priority-rule group');
console.log('install while the Level menu is open');
await pg.evaluate(async (r) => { const m = await import('/src/plugins/extBoot.js'); await m.sharedRegistry().install({ manifest: r.manifest, files: Object.fromEntries(Object.entries(r.files).map(([k, v]) => [k, new Uint8Array(v)])) }); }, record);
await pg.waitForSelector(sel('hdr-menu-rule-x-work-first'), { timeout: 15000 }).catch(() => null);
ok(await has('hdr-menu-level') && await has('hdr-menu-rule-x-work-first') && await has('hdr-menu-rule-LST'), 'the open Level menu lists the new rules without reopening');
await pg.keyboard.press('Escape');
ok(!/x:acme/.test(await pg.innerText(sel('calc-stamp')).catch(() => '')), 'calc stamp has no rule ref');

console.log('install the synthetic record');
await pg.evaluate((r) => new Promise((res, rej) => {
  const rq = indexedDB.open('solvarium.extensions', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('installed', { keyPath: 'key' });
  rq.onsuccess = () => { const t = rq.result.transaction('installed', 'readwrite'); t.objectStore('installed').put({ ...r, files: Object.fromEntries(Object.entries(r.files).map(([k, v]) => [k, new Uint8Array(v)])) }); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); };
  rq.onerror = () => rej(rq.error);
}), record);
await pg.reload();
await pg.waitForSelector('.gtop', { timeout: 60000 });
await toConstruction();
await pg.click(sel('level-airl'));
await pg.waitForSelector(sel('hdr-menu-rule-x-work-first'), { timeout: 15000 }).catch(() => null);
ok(await has('hdr-menu-rule-LST') && await has('hdr-menu-rule-MTS') && await has('hdr-menu-rule-x-work-first') && await has('hdr-menu-rule-x-lst-order'), 'Level menu: LST, MTS and the two rules');
await pg.click(sel('hdr-menu-rule-x-work-first'));
await pg.waitForFunction(() => window.__wsApp.orderRule === 'x:acme.rules/work-first' && window.__wsApp.leveled, null, { timeout: 20000 }).catch(() => null);
const st = await pg.evaluate(() => window.__wsApp.calcStamp());
ok(/rule x:acme\.rules\/work-first@1\.0\.0#[0-9a-f]{8}/.test(st), 'calc stamp names the rule: ' + st);
ok(/x:acme\.rules\/work-first/.test(await pg.innerText(sel('calc-stamp')).catch(() => '')), 'KPI strip chip shows the stamp');

console.log('Compare rules (F179)');
await pg.click(sel('level-airl'));
await pg.click(sel('hdr-menu-rule-compare'));
await pg.waitForSelector(sel('f179'), { timeout: 20000 });
await pg.click(sel('f179-compare-run'));
await pg.waitForSelector(sel('f179-row'), { timeout: 30000 });
const rows = await pg.locator(sel('f179-row')).count();
ok(rows === 4, 'four rows (LST, MTS, two rules): ' + rows);
const hashes = await pg.locator(sel('f179-hash')).allInnerTexts();
ok(hashes.every(h => /^[0-9a-f]{8}$/.test(h)), 'every row has a plan hash');
await pg.click(sel('f179-run-cost'));
await pg.waitForFunction(() => /Total/.test((document.querySelector('[data-testid="f179-point-cost"]') || {}).textContent || ''), null, { timeout: 20000 }).catch(() => null);
ok(/Total \d/.test(await pg.innerText(sel('f179-point-cost'))), 'cost.rule runs from the window');
await pg.click(sel('f179-run-weather'));
await pg.waitForSelector(sel('f179-apply-weather'), { timeout: 20000 }).catch(() => null);
ok(await has('f179-apply-weather'), 'duration.model offers Apply');

console.log('Validation: extension checks');
await pg.evaluate(() => window.__wsApp.setState({ tab: 'valid' }));
await pg.waitForTimeout(500);
await pg.locator('button', { hasText: /Run checks|Re-run/ }).first().click();
await pg.waitForSelector(sel('dcma-group-ext'), { timeout: 20000 }).catch(() => null);
ok(await has('dcma-group-ext'), 'the Extension checks group shows after a DCMA run');

console.log('Spider profile: the Level menu says the rules belong to the AIRL leveller');
await pg.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await pg.waitForSelector(sel('demo-open'), { timeout: 30000 });
await pg.click(sel('demo-open'));
await pg.waitForFunction(() => window.__wsApp && window.__wsApp.calcProfile && window.__wsApp.calcProfile() === 'spider' && !document.querySelector('[data-testid="demo-loading"]'), null, { timeout: 120000 }).catch(() => null);
await dismissGate();
await pg.click(sel('level-airl'));
await pg.waitForSelector(sel('level-spider-rsc'), { timeout: 20000 }).catch(() => null);
const note = pg.locator(sel('level-spider-rules-note'));
ok(await has('level-spider-rsc') && (await note.count()) === 1 && await note.isDisabled() && /AIRL leveller/.test(await note.innerText()), 'the Spider Level menu shows the disabled note: rules apply to the AIRL leveller');
ok(!(await has('hdr-menu-rule-x-work-first')), 'and offers no rule to the Spider RSC');

ok(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
