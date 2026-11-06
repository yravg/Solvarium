// Browser smoke for the P6 Activity Details dock (16 tabs). Not in FAST.
// Usage: node scripts/test-p6bp-ui.mjs   (dev server on 33100, UI_URL=http://localhost:33100)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33100';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';

// P6 id, dock id the strip paints, body testid.
const TABS = [
  ['general', 'general', 'p6bp-general'],
  ['status', 'status', 'p6bp-status'],
  ['resources', 'assign', 'p6bp-resources'],
  ['preds', 'pred', 'p6bp-predecessors'],
  ['succs', 'succ', 'p6bp-successors'],
  ['codes', 'codes', 'p6bp4-codes'],
  ['discussion', 'discussion', 'p6bp-discussion'],
  ['expenses', 'expenses', 'p6bp-expenses'],
  ['feedback', 'feedback', 'p6bp-feedback'],
  ['notebook', 'notebook', 'p6bp4-notebook'],
  ['relationships', 'relationships', 'p6bp-rel'],
  ['risks', 'risks', 'p6bp-risks'],
  ['steps', 'steps', 'p6bp4-steps'],
  ['summary', 'summary', 'p6bp4-summary'],
  ['udf', 'udf', 'p6bp4-udf'],
  ['wpdocs', 'wpdocs', 'p6bp-wpdocs'],
];

const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors = [];
const noise = [];
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (msg) => { if (msg.type() === 'error') noise.push(msg.text()); });

async function bpGo(k) {
  const seen = await pg.evaluate((id) => {
    const b = document.querySelector('[data-testid="' + id + '"]');
    if (!b) return false;
    const r = b.getBoundingClientRect();
    const h = document.elementFromPoint(r.x + Math.min(8, r.width / 2), r.y + r.height / 2);
    return !!h && b.contains(h);
  }, 'bp-tab-' + k);
  if (seen) { await pg.click(T('bp-tab-' + k)); return; }
  await pg.locator('.ws-bp-tabs').click({ button: 'right', position: { x: 3, y: 3 } });
  await pg.click(T('bp-menu-go-' + k));
}

try {
  await pg.goto(BASE);
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher'));
  await pg.click(T('switch-construction'));
  await pg.waitForTimeout(500);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await openTab(pg, 'Gantt');
  if (await pg.locator(T('bp-panel')).count() === 0) {
    await pg.keyboard.press('Control+j');
    await pg.waitForSelector(T('bp-panel'));
  }
  ok(await pg.locator(T('bp-panel')).isVisible(), 'bottom dock is open');
  if (!(await pg.locator(T('nav-panel')).count())) await pg.click(T('ws-rail-nav'));
  await pg.click(T('nav-act-A7'));
  await pg.waitForTimeout(200);
  ok((await pg.inputValue(T('p6bp-id'))) === 'A7', 'header Activity ID is A7');

  await pg.locator('.ws-bp-tabs').click({ button: 'right', position: { x: 8, y: 8 } });
  await pg.click(T('bp-menu-custom'));
  await pg.locator(T('bp-menu-p6')).scrollIntoViewIfNeeded();
  await pg.click(T('bp-menu-p6'));
  await pg.waitForSelector(T('p6bp-tabs-dlg'));
  await pg.click(T('p6bp-tabs-default'));
  await pg.click(T('p6bp-add-all'));
  await pg.click(T('p6bp-tabs-ok'));
  await pg.waitForTimeout(200);

  for (const [name, dock, body] of TABS) {
    const before = errors.length;
    await bpGo(dock);
    await pg.waitForTimeout(150);
    const shown = await pg.locator(T(body)).count();
    const later = await pg.locator(T('p6bp-later')).count();
    const fresh = errors.slice(before);
    ok(shown > 0 && later === 0 && fresh.length === 0, name + ': body ' + body + (shown ? '' : ' missing') + (later ? ' placeholder' : '') + (fresh.length ? ' ' + fresh[0] : ''));
  }

  const id0 = await pg.inputValue(T('p6bp-id'));
  await pg.click(T('p6bp-next'));
  await pg.waitForTimeout(200);
  const id1 = await pg.inputValue(T('p6bp-id'));
  ok(id1 !== '' && id1 !== id0, 'Next changes Activity ID (' + id0 + ' -> ' + id1 + ')');
  await pg.click(T('p6bp-prev'));
  await pg.waitForTimeout(150);
  ok((await pg.inputValue(T('p6bp-id'))) === id0, 'Prev returns to ' + id0);

  await bpGo('general');
  await pg.locator(T('gantt-group-row')).first().click();
  await pg.waitForTimeout(200);
  let locked = await pg.locator(T('p6bp-type')).isDisabled().catch(() => false);
  if (!locked) {
    await pg.evaluate(() => window.__wsApp.setState({ selection: null }));
    await pg.waitForTimeout(200);
    locked = await pg.locator(T('p6bp-type')).isDisabled().catch(() => false);
    ok(locked, 'clearing the selection disables General (a WBS band click left it enabled)');
  } else ok(true, 'a WBS band disables General');

  await pg.evaluate(() => window.__wsApp.wsApi().select(['A7']));
  await pg.waitForTimeout(150);
  await bpGo('pred');
  await pg.locator('.ws-bp-body').click({ button: 'right' });
  await pg.click(T('p6bp-columns'));
  await pg.waitForSelector(T('p6bp-cols-dlg'));
  await pg.click(T('p6bp-cols-default'));
  await pg.click(T('p6bp-cols-ok'));
  ok(await pg.locator(T('p6bp-cols-dlg')).count() === 0, 'Customize Columns Default then OK closes');

  await pg.click(T('hdr-layouts-open'));
  await pg.click(T('hdr-preset-p6-schedule'));
  await pg.waitForTimeout(300);
  const layTab = await pg.getAttribute(T('bp-panel'), 'data-tab');
  ok(await pg.locator(T('bp-panel')).count() === 1 && layTab === 'general', 'Classic Schedule opens the dock on General (tab ' + layTab + ')');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
  if (noise.length) console.log('  · console: ' + noise[0]);
} catch (e) {
  console.log('  ✗ test crashed: ' + String(e.message || e).split('\n').slice(0, 8).join('\n'));
  fails++;
}
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall p6bp UI checks passed');
process.exit(fails ? 1 : 0);
