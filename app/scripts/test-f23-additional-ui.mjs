// UI smoke of the T-05 board (F23 Project properties, Additional page) in the workspace dev harness: the "stored only" chips on the values nothing reads yet,
// the logbook depth without one, the project code with its three rules checked while typing (tick or cross and the words met / not met), the baseline code,
// Save disabled with its reason while a rule fails, the error footer, and the viewer lock. The project is a NEW project made in the dialog (a saved one has a code).
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-f23-additional-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const q = (id) => '[data-ws-harness="F23"] [data-testid="' + id + '"]';
const open = async (props) => {
  await pg.goto(BASE + '/ws-harness.html?f=F23' + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 90000 });
  await pg.waitForTimeout(400);
};

console.log('an unsaved project has no code to check');
await open();
await pg.click(q('tab-additional'));
ok(await pg.isVisible(q('f23-pcode-unsaved')) && !(await pg.$(q('f23-pcode-rules'))) && !(await pg.isDisabled(q('f23-save'))), 'the code rules wait for a saved project; Save stays on');
ok(await pg.isDisabled(q('f23-pcode-input')), 'the code field is read-only until the project is saved');

console.log('a saved project (New project step)');
await open({ mode: 'new' });
await pg.click(q('f23-new-next')); await pg.click(q('f23-create'));
await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.code === 'SW001', null, { timeout: 15000 });
await pg.waitForSelector(q('tab-additional'));
await pg.click(q('tab-additional'));
for (const id of ['team', 'key', 'ifc', 'user', 'chat']) ok(/stored only/.test(await T(q('f23-stored-' + id))), 'stored only chip on ' + id);
ok(!(await pg.$(q('f23-stored-depth'))) && /Used by the logbook \(F31\)/.test(await T(q('f23-more'))), 'logbook depth has no chip and names the logbook');
ok(/marks values that nothing reads yet/i.test(await T(q('f23-more'))), 'the section header explains the chip');
ok((await pg.$$('[data-testid^="f23-rule-"][data-ok="true"]')).length === 3 && await pg.inputValue(q('f23-pcode-input')) === 'SW001', 'SW001: the three rules are met');
ok(await pg.getAttribute(q('f23-rule-len'), 'aria-label') === '1 to 20 characters: met', 'each rule carries its words for a screen reader');

ok(await pg.getAttribute(q('f23-m-ifc'), 'placeholder') === ['D:','models','road.ifc'].join(String.fromCharCode(92)) && /Optional fields stay empty and valid\./.test(await T(q('f23-ifc-empty'))), 'empty IFC path: grey example and the caption that it is valid');
ok(await pg.$eval(q('f23-m-key'), e => getComputedStyle(e).textAlign) === 'right', 'key number is right-aligned');
await pg.fill(q('f23-m-ifc'), 'D:/x.ifc');
ok(!(await pg.$(q('f23-ifc-empty'))), 'the caption goes once the IFC path is filled');
console.log('portfolio list not loaded yet');
await pg.evaluate(() => { window.__rows = window.__wsApp.state.projRows; window.__wsApp.setState({ projRows: [] }); }); await pg.waitForTimeout(300);
ok(/Checking code against the portfolio\.\.\./.test(await T(q('f23-pcode-loading'))), 'loading: the bar and the words, no rule is ticked or crossed yet');
ok(!(await pg.$(q('f23-pcode-rules'))) && !(await pg.$(q('f23-pcode-unsaved'))), 'while loading the project is neither unsaved nor checked');
await pg.evaluate(() => window.__wsApp.setState({ projRows: window.__rows })); await pg.waitForTimeout(300);
ok(!(await pg.$(q('f23-pcode-loading'))) && await pg.getAttribute(q('f23-rule-unique'), 'data-ok') === 'true', 'the list is back: the rule is checked again');

console.log('typing a bad code');
await pg.fill(q('f23-pcode-input'), '1km road');
ok(/Code has a space\. Use letters, digits, - or _\./.test(await T(q('f23-pcode-err'))) && await pg.getAttribute(q('f23-rule-chars'), 'data-ok') === 'false' && await pg.getAttribute(q('f23-rule-len'), 'data-ok') === 'true', 'the mock error and the failing rule');
ok(await pg.isDisabled(q('f23-save')) && /Disabled: 1 error on this page\./.test((await pg.getAttribute(q('f23-save'), 'title')) || ''), 'Save is disabled with its reason');
ok(/1 error Fix the code before saving\./.test(await T(q('f23-foot'))), 'the footer counts the error');
ok(/Disabled: 1 error on this page\./.test(await T(q('f23-save-why'))), 'the reason is visible text under Save, not only a tooltip');
ok((await T(q('f23-save'))) === 'Save', 'the primary button is named Save, as on the board');
ok(await pg.$eval(q('f23-m-depth'), e => getComputedStyle(e).textAlign) === 'right', 'Logbook depth is right-aligned like Key number');
await pg.fill(q('f23-pcode-input'), 'X'.repeat(21));
ok(/longer than 20/.test(await T(q('f23-pcode-err'))) && await pg.getAttribute(q('f23-rule-len'), 'data-ok') === 'false', 'a 21-character code fails the length rule');
await pg.fill(q('f23-pcode-input'), '');
ok(/empty/.test(await T(q('f23-pcode-err'))), 'an empty code is refused');
await pg.fill(q('f23-pcode-base'), 'bad code');
ok(/2 errors/.test(await T(q('f23-foot'))), 'the baseline code follows the same rule: 2 errors');
await pg.fill(q('f23-pcode-base'), '');
await pg.fill(q('f23-pcode-input'), 'SW001_B');
ok(!(await pg.isDisabled(q('f23-save'))) && !(await pg.$(q('f23-foot'))) && await pg.getAttribute(q('f23-rule-unique'), 'data-ok') === 'true', 'a valid code and an empty baseline code: Save is on, no footer');
await pg.click(q('tab-general'));
ok(await pg.inputValue(q('f23-code')) === 'SW001_B', 'the General page shows the same code');
await pg.click(q('tab-additional'));

console.log('viewer role');
await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
ok(/Viewer role\. All fields read-only\. Code rules still show\./.test(await T(q('f23-viewer'))), 'the note says the fields are read-only and the rules still show');
ok(await pg.isDisabled(q('f23-m-team')) && await pg.isDisabled(q('f23-pcode-base')) && await pg.isDisabled(q('f23-save')) && (await pg.$$('[data-testid^="f23-rule-"]')).length === 3, 'fields and Save are locked, the three rules show');
await pg.evaluate(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-f23-additional-ui: all checks passed');
process.exit(fails ? 1 : 0);
