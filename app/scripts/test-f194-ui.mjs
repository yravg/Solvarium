// F194 Schedule generator browser smoke (Intelligent Scheduling S3+, docs/roadmap/intelligent-scheduling.md, boards IS03-IS08) in the workspace dev
// harness (dev server, UI_URL), light and dark, at 1024 px: a synthetic road BoQ put on the project as BoQ to zones saves it, a methodology made from
// its cost items and chained with New relation, a template, the four wizard steps, preview counts (29 tasks, 37 relations, 1 relink, 0 cycles),
// Generate writes 24 tasks through api.commit; scope sets from tag values, the location check, the options rounding; no errors, no overflow.
// Usage: UI_URL=http://127.0.0.1:33156 node scripts/test-f194-ui.mjs   (browser only: on NOT_IN_CI in scripts/ci-suites.mjs)
import { chromium } from 'playwright';
import { boqRows, guessMapping, scopeFromRows, zoneSetsFrom, createRelations } from '../src/analysis/gen/boq.js';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const W = '[data-ws-harness="F194"] ';
const SECS = ['Km 0+000', 'Km 0+200', 'Km 0+400', 'Km 0+600', 'Km 0+800'];
const ITEMS = [['CLR', 'Clearing', 4000, 'm2', 1.2], ['EXC', 'Excavation', 1600, 'm3', 6.5], ['SUB', 'Subbase', 800, 'm3', 28], ['BAS', 'Base', 600, 'm3', 41], ['ASP', 'Asphalt', 3600, 'm2', 9.8]];
const rows = SECS.flatMap(s => ITEMS.map(i => [i[0], i[1], i[2], i[3], i[4], s]));
rows[12][2] = 'tbc';
const read = boqRows(new TextEncoder().encode(['Item Code,Description,Qty,Unit,Unit Rate,Section', ...rows.map(r => r.join(','))].join('\r\n')));
const map = guessMapping(read.rows[0]), sc = scopeFromRows(read.rows, map), zs = createRelations(zoneSetsFrom(sc.scope, map, read.rows[0])[0]).zoneSet;
const BOQ = { boq: { file: 'Road BoQ.csv', sheet: 'CSV', rows: read.rows.length }, mapping: map, scope: sc.scope, costItems: sc.costItems, zoneSets: [zs] };

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 900 }, colorScheme: scheme });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* storage off */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const text = (t) => pg.textContent(W + `[data-testid="${t}"]`);
  const click = (t) => pg.click(W + `[data-testid="${t}"]`);
  try {
    await pg.goto(BASE + '/ws-harness.html?f=F194');
    await pg.waitForSelector(W + '[data-testid="f194-wizard"]', { timeout: 60000 });
    await pg.waitForFunction(() => window.__wsApi && window.__wsApi.project());
    await pg.evaluate((b) => window.__wsApi.setExt('F186', b, 'BoQ'), BOQ);
    await pg.waitForSelector(W + '[data-testid="f194-scope"]:has-text("24 items")');
    ok(true, 'the BoQ saved by BoQ to zones is the scope: 24 items');
    await click('tab-method'); await click('f194-m-from'); await click('f194-m-make-go');
    for (let i = 0; i < 4; i++) await click('f194-rel-add');
    ok(await pg.locator(W + '[data-testid^="f194-rel-type-"]').count() === 4 && await text('f194-m-n') === 'Items5', 'methodology from 5 cost items; New relation four times chains them');
    await click('f194-m-save');
    await click('tab-generate'); await click('f194-tpl-new');
    await click('f194-next');
    await pg.waitForSelector(W + '[data-testid="f194-tree"] >> text=Km 0+000');
    ok(await pg.locator(W + '[data-testid^="f194-rule-"][data-testid$="-0"], ' + W + '[data-testid="f194-rule-0"]').count() >= 1, 'Levels: the template rules (Section, then the methodology items) and the tree');
    await click('f194-next'); await click('f194-next');
    const k = async (t) => (await text('f194-p-' + t)).replace(/\D/g, '');
    ok(await k('tasks') === '29' && await k('rel') === '37' && await k('relinks') === '1' && await k('cycles') === '0' && await k('skipped') === '1', 'Preview: 29 tasks, 37 relations, 1 relink, 1 empty path, 0 cycles');
    await click('f194-why-relink');
    ok(/bridges methodology items/.test(await text('f194-why')), 'a link origin explains itself (the rule that made it): ' + await text('f194-why'));
    await click('f194-generate');
    await pg.waitForSelector(W + '[data-testid="f194-msg"]:has-text("Written")');
    const n = await pg.evaluate(() => window.__wsApi.project().activities.filter(a => a.gen && a.gen.key).length);
    ok(n === 24 && /Written: 24 tasks, 37 relations/.test(await text('f194-msg')), 'Generate writes 24 tasks through api.commit (' + n + ')');
    ok(await pg.isDisabled(W + '[data-testid="f194-generate"]'), 'a second Generate is off on a generated schedule');
    // S4 regenerate: BoQ rev 2 drops the subbase of Km 0+000 (no progress) and grows the asphalt of Km 0+800
    const rev2 = { ...BOQ, scope: BOQ.scope.filter(x => !(x.code === 'SUB' && x.tags.section === 'Km 0+000')).map(x => (x.code === 'ASP' && x.tags.section === 'Km 0+800' ? { ...x, qty: 4000 } : x)) };
    await pg.evaluate((b) => window.__wsApi.setExt('F186', b, 'BoQ rev 2'), rev2);
    await click('tab-regen');
    await pg.waitForSelector(W + '[data-testid="f194-rg-rows"]');
    const rk = async (t) => (await text('f194-rg-' + t)).replace(/\D/g, '');
    ok(await rk('added') === '0' && await rk('removed') === '1' && await rk('changed') === '1', 'Regenerate diff: 1 removed, 1 changed (asphalt qty), 0 added');
    await click('f194-rg-filter-changed');
    ok(await pg.locator(W + '[data-testid="f194-rg-rows"] tbody tr').count() === 1 && /qty 3,600 → 4,000/.test(await pg.textContent(W + '[data-testid="f194-rg-rows"] tbody')), 'filter Changed: the asphalt row says qty 3,600 → 4,000');
    await click('f194-rg-accept');
    await pg.waitForSelector(W + '[data-testid="f194-rg-msg"]:has-text("Regenerated")');
    ok(await pg.evaluate(() => window.__wsApi.project().activities.filter(a => a.gen && a.gen.key).length) === 23, 'Accept writes the regenerated schedule: 23 tasks');
    await click('tab-sets'); await pg.selectOption(W + '[data-testid="f194-s-tag"]', 'section'); await click('f194-s-tag-go');
    ok(await pg.locator(W + '[data-testid="f194-s-pick"] option').count() === 5 && (await text('f194-s-n')).endsWith('4'), 'New from tag values: 5 section sets, the first matches its 4 rows (BoQ rev 2)');
    await click('f194-s-view-check');
    ok((await text('f194-c-none')).endsWith('0') && (await text('f194-c-many')).endsWith('0'), 'location check: no row without a section, none in two');
    await click('tab-options'); await pg.fill(W + '[data-testid="f194-o-hours"]', '6');
    await pg.waitForSelector(W + '[data-testid="f194-o-days"]:has-text("= 1 d")', { timeout: 5000 }).catch(() => null);
    ok(/= 1 d/.test(await text('f194-o-days')), 'options: 6 working hours show 1 d on the day engines');
    await pg.focus(W + '[data-testid="f194-o-hours"]'); await pg.keyboard.press('Tab');
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid === 'f194-o-hpd'), 'keyboard: Tab moves from hours to hours per day');
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page overflow at 1024 px');
  } catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
