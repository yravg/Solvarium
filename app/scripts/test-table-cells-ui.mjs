// UI smoke of the T-04 board (F09 colour swatch and link cells) through the dev harness, on SYNTHETIC user fields (a colour field and a link field with sample
// addresses): the read-only Type colour column with its reason, the Colour cell (dashed swatch + "none", picker with 16 colours, hex box with the mock error, "Use type colour"),
// the draft edit and Apply, the link cell (plain click only selects, Ctrl+Click opens a new tab, a script scheme stays text with "not a link"), and the viewer role.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-table-cells-ui.mjs
import { chromium } from 'playwright';
import { once } from 'node:events';
import { createServer } from 'node:http';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const cell = (id, col) => '[data-testid="f09-cell-' + id + '-' + col + '"]';

await pg.goto(BASE + '/ws-harness.html?f=F09');
await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 90000 });
await app(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.F09')) localStorage.removeItem(k); });
await pg.goto(BASE + '/ws-harness.html?f=F09');
await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 90000 });
if (await app(() => window.__wsApp.project.key !== 'construction')) {
  await app(() => window.__wsApp.initDataset('construction', false));
  await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
  await pg.waitForTimeout(400);
}
const [A, B] = await app(() => window.__wsApp.project.activities.slice(0, 2).map(a => a.id));
await app(([a, b]) => window.__wsApp.wsSetExt('F49', { fields: [{ code: 'Shade', name: 'Shade', type: 'color' }, { code: 'Spec', name: 'Spec link', type: 'link' }], values: { [a]: { Shade: '#1E88E5', Spec: 'docs.example.org/specs/drainage-layout.pdf' }, [b]: { Spec: 'javascript:alert(1)' } }, renames: {} }, 'test fields'), [A, B]);

console.log('columns');
await pg.click('[data-testid="f09-chooser-open"]');
await pg.waitForSelector('[data-testid="f09-chooser"]');
await pg.click('[data-testid="f09-group-btn-primary"]');
await pg.check('[data-testid="f09-pick-color"]'); await pg.check('[data-testid="f09-pick-typeColor"]');
await pg.click('[data-testid="f09-group-btn-user"]');
await pg.check('[data-testid="f09-pick-uf.Shade"]'); await pg.check('[data-testid="f09-pick-uf.Spec"]');
await pg.click('[data-testid="f09-chooser-close"]');
await pg.waitForSelector(cell(A, 'color'));
ok(/^#[0-9A-F]{6}/.test(await T(cell(A, 'typeColor'))), 'Type colour shows the hex of the activity type');
ok(await T(cell(A, 'color')) === 'none' && /none/.test((await pg.getAttribute('[data-testid="f09-swatch-' + A + '-color"]', 'class')) || '') , 'an activity without its own colour shows a dashed swatch and "none"');
ok(await T(cell(A, 'uf.Shade')) === '#1E88E5', 'a colour user field shows swatch plus hex');
ok(/Colour: click opens picker/.test(await T('[data-testid="f09-cl-note"]')) && /Link: Ctrl\+Click opens/.test(await T('[data-testid="f09-cl-note"]')), 'the status bar explains click and Ctrl+Click');

console.log('Type colour is read-only');
await pg.click('[data-testid="f09-swatch-' + A + '-typeColor"]', { force: true }).catch(() => {});
await pg.dblclick(cell(A, 'typeColor'));
ok(/Type colour is read-only here/.test(await T('[data-testid="f09-cellerr"]')), 'the reason sits next to the cell');
ok(!(await pg.$('[data-testid="f09-colpop"]')), 'no picker for the type colour');

ok(/from type (Duration|Milestone|Hammock|Productivity)/.test(await T('[data-testid="f09-from-' + A + '-typeColor"]')), 'the type colour says which type it comes from, before any click');
ok(/↗/.test(await T('[data-testid="f09-link"]')), 'a link cell ends with the external-link arrow');

console.log('Colour picker');
await pg.click('[data-testid="f09-swatch-' + A + '-color"]');
await pg.waitForSelector('[data-testid="f09-colpop"]');
ok((await pg.$$('[data-testid^="f09-pal-"][data-testid$="0"], [data-testid^="f09-pal-"]')).length >= 16 && await pg.isVisible('[data-testid="f09-pal-type"]'), 'the picker shows the palette, a hex box and Use type colour');
const inside = (sel) => pg.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(), w = document.querySelector('[data-testid="f09-scroll"]').getBoundingClientRect(); return r.left >= w.left - 1 && r.right <= w.right + 1; }, sel);
await pg.fill('[data-testid="f09-pal-hex"]', '#GG12'); await pg.keyboard.press('Enter');
ok(await inside('[data-testid="f09-colpop"]'), 'the picker sits inside the window (1440 px)');
ok(/Use 3 or 6 hex digits, for example #1E88E5\./.test(await T('[data-testid="f09-pal-err"]')) && await pg.getAttribute('[data-testid="f09-pal-hex"]', 'aria-invalid') === 'true', 'a bad hex shows the mock error and stays open');
ok(await T(cell(A, 'color')) === 'none', 'the cell keeps its last valid value');
await pg.fill('[data-testid="f09-pal-hex"]', 'abc'); await pg.keyboard.press('Enter');
ok(await T(cell(A, 'color')) === '#AABBCC' && /Edits pending: 1/.test(await T('[data-testid="f09-pending"]')), 'a 3-digit hex is accepted and expanded: one pending edit');
ok(/1 edited cell/.test(await T('[data-testid="f09-edited"]')), 'the status bar counts the edited cell');
await pg.click('[data-testid="f09-swatch-' + A + '-color"]');
await pg.click('[data-testid="f09-pal-43A047"]');
ok(await T(cell(A, 'color')) === '#43A047' && !(await pg.$('[data-testid="f09-colpop"]')), 'a palette swatch commits and closes the picker');
await pg.click('[data-testid="f09-apply"]'); await pg.waitForTimeout(300);
ok(await app((id) => window.__wsApp.project.activities.find(a => a.id === id).color, A) === '#43A047', 'Apply & re-solve writes the colour to the activity');
await pg.click('[data-testid="f09-swatch-' + A + '-color"]');
await pg.click('[data-testid="f09-pal-type"]');
await pg.click('[data-testid="f09-apply"]'); await pg.waitForTimeout(300);
ok(await app((id) => window.__wsApp.project.activities.find(a => a.id === id).color, A) === undefined && await T(cell(A, 'color')) === 'none', 'Use type colour removes the override');
await pg.click('[data-testid="f09-swatch-' + A + '-color"]');
await pg.keyboard.press('Escape');
ok(!(await pg.$('[data-testid="f09-colpop"]')), 'Esc closes the picker');
await pg.setViewportSize({ width: 820, height: 920 }); await pg.waitForTimeout(300);
await pg.evaluate((id) => { const e = document.querySelector('[data-testid="f09-scroll"]'), c = document.querySelector('[data-testid="f09-cell-' + id + '-color"]'); e.scrollLeft = c.offsetLeft - e.clientWidth + 90; }, A); await pg.waitForTimeout(200);
await pg.click('[data-testid="f09-swatch-' + A + '-color"]'); await pg.waitForSelector('[data-testid="f09-colpop"]');
await pg.fill('[data-testid="f09-pal-hex"]', '#GG12'); await pg.keyboard.press('Enter');
ok(await inside('[data-testid="f09-colpop"]') && await inside('[data-testid="f09-pal-err"]'), 'the picker and its error stay inside a narrow window scrolled to the right');
await pg.keyboard.press('Escape'); await pg.setViewportSize({ width: 1440, height: 920 }); await pg.waitForTimeout(200);

console.log('Link cell');
const link = cell(A, 'uf.Spec') + ' [data-testid="f09-link"]';
ok(/^docs\.example\.org\/specs\/drainage-layout\.pdf\s*↗$/.test(await T(link)) && await pg.getAttribute(link, 'href') === 'https://docs.example.org/specs/drainage-layout.pdf' && await pg.getAttribute(link, 'rel') === 'noopener noreferrer', 'the address is a link (https:// added, noopener)');
const target = createServer((req, res) => {
  const matches = req.url === '/specs/drainage-layout.pdf';
  res.writeHead(matches ? 200 : 404, { 'Content-Type': 'text/plain' });
  res.end(matches ? 'Drainage layout fixture' : 'Not found');
}).listen(0, '127.0.0.1');
await once(target, 'listening');
target.unref();
const linkUrl = 'http://127.0.0.1:' + target.address().port + '/specs/drainage-layout.pdf';
await app(([id, url]) => {
  const app = window.__wsApp;
  const ext = app.project.ext.F49;
  app.wsSetExt('F49', { ...ext, values: { ...ext.values, [id]: { ...ext.values[id], Spec: url } } }, 'local link fixture');
}, [A, linkUrl]);
await pg.waitForFunction(url => [...document.querySelectorAll('[data-testid="f09-link"]')].some(link => link.href === url), linkUrl);
const before = ctx.pages().length;
await pg.click(link);
await pg.waitForTimeout(300);
ok(ctx.pages().length === before && !(await pg.$('[data-testid="f09-editor"]')), 'a plain click only selects: no new tab, no editor');
const popup = ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null);
await pg.click(link, { modifiers: ['ControlOrMeta'] });
const pop = await popup;
ok(!!pop, 'Ctrl or Command click opens a new tab');
if (pop) {
  await pop.waitForURL(linkUrl);
  await pop.getByText('Drainage layout fixture', { exact: true }).waitFor();
  ok(await pop.evaluate(() => window.opener === null), 'the new tab loads the exact target without an opener');
  await pop.close();
}
target.close();
ok(!(await pg.$(cell(B, 'uf.Spec') + ' a')) && /javascript:alert\(1\)/.test(await T(cell(B, 'uf.Spec'))) && /not a link/.test(await T(cell(B, 'uf.Spec'))), 'a script scheme stays plain text with the "not a link" chip');
await pg.dblclick(cell(A, 'uf.Spec'));
ok(await pg.isVisible('[data-testid="f09-editor"]'), 'double click edits the address as text');
await pg.keyboard.press('Escape');

console.log('Viewer role');
await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
ok(/^#1E88E5$/.test(await T(cell(A, 'uf.Shade'))), 'swatches still show');
await pg.click('[data-testid="f09-swatch-' + A + '-uf.Shade"]');
ok(!(await pg.$('[data-testid="f09-colpop"]')) && /Viewer role/.test(await T('[data-testid="f09-cellerr"]')), 'the picker does not open and the cell says why');
ok(await pg.isVisible(link), 'links still open');
await app(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-table-cells-ui: all checks passed');
process.exit(fails ? 1 : 0);
