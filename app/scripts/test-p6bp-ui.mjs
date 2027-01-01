// Browser smoke for the P6 Activity Details dock (16 tabs). Not in FAST.
// Usage: node scripts/test-p6bp-ui.mjs   (dev server on 33100, UI_URL=http://localhost:33100)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { parsePlf } from '../src/io/plf.ts';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33100';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';

// P6 id, dock id the strip paints, body testid.
const TABS = [
  ['general', 'general', 'p6bp-general'],
  ['status', 'status', 'p6bp-status'],
  ['resources', 'resources', 'p6bp-resources'],
  ['preds', 'preds', 'p6bp-predecessors'],
  ['succs', 'succs', 'p6bp-successors'],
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
await pg.addInitScript(() => {
  localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true, pillHidden: true, done: {}, toursDone: {}, updatedAt: null }));
});
await pg.route('**/api/**', r => r.abort());
const errors = [];
const noise = [];
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (msg) => { if (msg.type() === 'error') noise.push(msg.text()); });

async function bpGo(k) {
  const seen = await pg.evaluate((id) => {
    const b = document.querySelector('[data-testid="' + id + '"]');
    if (!b) return false;
    const r = b.getBoundingClientRect();
    const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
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

  await pg.click(T('bp-menu'));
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
  await bpGo('preds');
  await pg.locator('.ws-bp-body').click({ button: 'right' });
  await pg.click(T('p6bp-columns'));
  await pg.waitForSelector(T('p6bp-cols-dlg'));
  await pg.click(T('p6bp-cols-default'));
  await pg.click(T('p6bp-cols-ok'));
  ok(await pg.locator(T('p6bp-cols-dlg')).count() === 0, 'Customize Columns Default then OK closes');

  await pg.click(T('hdr-layouts-open'));
  await pg.click(T('hdr-preset-p6-schedule'));
  if (await pg.locator(T('hdr-layout-save-prompt')).count()) await pg.click(T('hdr-layout-save-no'));
  await pg.waitForTimeout(300);
  const layTab = await pg.getAttribute(T('bp-panel'), 'data-tab');
  ok(await pg.locator(T('bp-panel')).count() === 1 && layTab === 'general', 'Classic Schedule opens the dock on General (tab ' + layTab + ')');

  ok(!(await pg.locator(T('hdr-layout-word')).isVisible()), 'at 1500 px the Layout label hides so the tab row fits');
  await pg.setViewportSize({ width: 2100, height: 900 });
  await pg.waitForTimeout(200);
  const wideFits = await pg.evaluate(() => { const r = document.querySelector('.gt-tabs'), a = r.getBoundingClientRect(); return [...r.children].every(c => { const b = c.getBoundingClientRect(); return b.width === 0 || b.right <= a.right + 1; }); });
  ok(await pg.locator(T('hdr-layout-word')).isVisible() && wideFits, 'the Layout label shows once the tab row has room, and the row still fits');
  await pg.setViewportSize({ width: 1500, height: 900 });
  const rowH = await pg.evaluate(() => {
    const n = document.querySelector('[data-testid="gt-row-A7"]');
    return n ? Math.round(n.parentElement.getBoundingClientRect().height) : 0;
  });
  ok(rowH === 18, 'Classic Schedule uses an 18 px row (' + rowH + ')');

  await pg.click(T('hdr-layouts-open'));
  const menuTxt = (await pg.innerText(T('hdr-layouts-menu'))).replace(/\s+/g, ' ');
  ok(/p6 layout file/i.test(menuTxt) && menuTxt.includes('Import P6 layout (.plf)...') && menuTxt.includes('Export P6 layout (.plf)...'), 'the layout menu shows both .plf items under P6 layout file');
  ok(menuTxt.includes('Import and Export are in this menu and in File.'), 'the how-to line says where Import and Export are');
  await pg.click(T('hdr-layout-sample'));
  await pg.waitForTimeout(500);
  if (await pg.locator(T('hdr-layout-save-prompt')).count()) { await pg.click(T('hdr-layout-save-no')); await pg.waitForTimeout(500); }
  const cols = await pg.evaluate(() => ((window.__wsApp.state.gantt || {}).layCols || []).join(','));
  const panel = await pg.getAttribute(T('bp-panel'), 'data-panel');
  const sampleTab = await pg.getAttribute(T('bp-panel'), 'data-tab');
  ok(cols === 'id,name,dur,remain,schedPct,sd,fd,tf' && panel === 'p6' && sampleTab === 'general', 'the sample sets the Classic Schedule columns and opens Activity Details (' + cols + ', ' + panel + '/' + sampleTab + ')');

  await pg.click(T('hdr-layouts-open'));
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('hdr-layout-export'))]);
  const exported = parsePlf(readFileSync(await dl.path()));
  ok(!exported.error && exported.root && exported.root.label === 'ViewSettings', 'Export downloads a file parsePlf reads');

  await pg.click(T('rb-file'));
  await pg.waitForSelector(T('file-page'));
  await pg.locator(T('file-plf-export')).scrollIntoViewIfNeeded();
  const fileTxt = (await pg.innerText(T('file-page'))).replace(/\s+/g, ' ');
  ok(fileTxt.includes('Import P6 layout (.plf)...') && fileTxt.includes('Export P6 layout (.plf)...') && fileTxt.includes('P6 layout file'), 'the File menu shows the same .plf commands');
  const [dl2] = await Promise.all([pg.waitForEvent('download'), pg.click(T('file-plf-export'))]);
  const exported2 = parsePlf(readFileSync(await dl2.path()));
  ok(!exported2.error && exported2.root && exported2.root.label === 'ViewSettings', 'File Export downloads a file parsePlf reads');

  await pg.click(T('rb-file'));
  await pg.waitForSelector(T('file-page'));
  await pg.locator(T('file-plf-import')).scrollIntoViewIfNeeded();
  const samplePath = fileURLToPath(new URL('../public/samples/p6-layout-sample.plf', import.meta.url));
  const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(T('file-plf-import'))]);
  await chooser.setFiles(samplePath);
  await pg.waitForTimeout(500);
  const cols2 = await pg.evaluate(() => ((window.__wsApp.state.gantt || {}).layCols || []).join(','));
  ok(cols2 === 'id,name,dur,remain,schedPct,sd,fd,tf', 'File Import opens the same sample (' + cols2 + ')');

  await pg.evaluate(() => window.__wsApp.wsApi().select(['A7']));
  await pg.waitForTimeout(150);
  await bpGo('general');
  await pg.locator(T('gantt-group-row')).first().click();
  await pg.waitForTimeout(200);
  ok(await pg.locator(T('p6bp-type')).isDisabled(), 'selecting a WBS band greys General');

  await pg.click(T('bp-menu'));
  await pg.locator(T('bp-menu-p6')).scrollIntoViewIfNeeded();
  await pg.click(T('bp-menu-p6'));
  await pg.waitForSelector(T('p6bp-tabs-dlg'));
  await pg.click(T('p6bp-add-all'));
  await pg.click(T('p6bp-tabs-ok'));
  await bpGo('relationships');
  await pg.click(T('bp-max'));
  await pg.waitForSelector(T('p6bp-rel-split'));
  const bar = pg.locator(T('p6bp-rel-split'));
  const split0 = await bar.getAttribute('aria-valuenow');
  const box = await bar.boundingBox();
  await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await pg.mouse.down();
  await pg.mouse.move(box.x + 160, box.y + box.height / 2, { steps: 8 });
  await pg.mouse.up();
  const split1 = await bar.getAttribute('aria-valuenow');
  ok(split0 !== split1, 'the inner splitter on Relationships drags (' + split0 + ' -> ' + split1 + ')');

  await pg.setViewportSize({ width: 1280, height: 800 });
  await pg.evaluate(() => window.__wsApp.wsApi().select(['A7']));
  await pg.waitForTimeout(200);
  const bandFit = await pg.evaluate(() => {
    const band = document.querySelector('.ws-bp-sel');
    const bb = band.getBoundingClientRect();
    const ids = ['bp-snap-25', 'bp-snap-50', 'bp-snap-75', 'bp-max', 'bp-close'];
    if (band.querySelector('[data-testid="bp-float"]')) ids.splice(4, 0, 'bp-float');
    const box = (id) => band.querySelector('[data-testid="' + id + '"]').getBoundingClientRect();
    const outside = ids.filter((id) => { const r = box(id); return r.width === 0 || r.right > bb.right + 1 || r.left < bb.left - 1; });
    const covered = ids.filter((id) => { const el = band.querySelector('[data-testid="' + id + '"]'); const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !h || !(h === el || el.contains(h)); });
    const yields = Array.from(band.querySelectorAll('.nm, .kv')).every((el) => { const cs = getComputedStyle(el); return cs.textOverflow === 'ellipsis' && cs.overflow === 'hidden'; });
    return { outside, covered, yields, excess: band.scrollWidth - band.clientWidth };
  });
  ok(bandFit.outside.length === 0, 'at 1280 px every dock control sits inside the band' + (bandFit.outside.length ? ' (outside: ' + bandFit.outside.join(',') + ')' : ''));
  ok(bandFit.covered.length === 0, 'every dock control is its own hit target at 1280 px');
  ok(bandFit.yields, 'the selection text carries the ellipsis rule instead of pushing controls off-canvas');
  ok(bandFit.excess <= 1, 'the band itself does not clip (scroll excess ' + bandFit.excess + ' px)');
  await pg.setViewportSize({ width: 1500, height: 900 });

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
  if (noise.length) console.log('  · console: ' + noise[0]);
} catch (e) {
  console.log('  ✗ test crashed: ' + String(e.message || e).split('\n').slice(0, 8).join('\n'));
  fails++;
}
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall p6bp UI checks passed');
process.exit(fails ? 1 : 0);
