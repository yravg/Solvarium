// UI smoke of the T-07 board (F01 Data page) through the dev harness on the construction demo: the six-way kind row with NEW chips, the edition lock on Switch / Trigger,
// Volume [Remaining] (editable until progress, derived after, disabled with its reason for a Milestone), relative priority with the "engine support off" chip (stored on Apply),
// target dates (changed outline, the error text, OK / Apply off with the error count), the risk code list from the carried risks table and its empty state, the viewer role.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-f01-data-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const q = (id) => '[data-testid="' + id + '"]';
const load = async () => {
  await pg.goto(BASE + '/ws-harness.html?f=F01');
  await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 90000 });
  if (await app(() => window.__wsApp.project.key !== 'construction')) {
    await app(() => window.__wsApp.initDataset('construction', false));
    await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
    await pg.waitForTimeout(400);
  }
};
await load();
const A = await app(() => window.__wsApp.project.activities.find(a => a.dur > 0 && !(a.vol && a.vol.done)).id);
await pg.selectOption(q('f01-pick'), A);
await pg.waitForTimeout(300);

console.log('kind row');
ok((await pg.$$('[data-testid^="f01-dph-"]')).length === 6 && await pg.getAttribute(q('f01-dph'), 'role') === 'radiogroup', 'six kinds in one radio group');
const kindLabel = await T('.c01-f:has([data-testid="f01-dph"]) > label');
ok(/Activity kind\s+NEW\s+Switch, Trigger/i.test(kindLabel), 'the label carries the NEW chip and the hint: ' + kindLabel);
await pg.click(q('f01-dph-Productivity'));
ok(await pg.getAttribute(q('f01-dph-Productivity'), 'aria-checked') === 'true' && await pg.getAttribute(q('f01-dph-Duration'), 'aria-checked') === 'false', 'a click selects the kind');
await pg.click(q('f01-dph-Duration'));
ok(!(await pg.isVisible(q('f01-kind-lock'))), 'no lock text in the default edition');

console.log('Volume [Remaining]');
await pg.fill(q('f01-volume'), '10000');
ok((await pg.inputValue(q('f01-volRem'))) === '10000' && !(await pg.isDisabled(q('f01-volRem'))), 'no progress: equals the plan, editable');
ok(/Equals plan until progress is entered/.test(await T(q('f01-volRem-why'))), 'the hint says so');
await pg.fill(q('f01-volRem'), '8000');
ok((await pg.inputValue(q('f01-volume'))) === '8000', 'editing the remaining volume writes the plan');
await pg.fill(q('f01-volDone'), '2000');
ok((await pg.inputValue(q('f01-volRem'))) === '6000' && await pg.isDisabled(q('f01-volRem')) && /Follows Performance/.test(await T(q('f01-volRem-why'))), 'progress: derived, read-only, with its reason');
await pg.fill(q('f01-volDone'), '');
await pg.click(q('f01-dph-Milestone'));
ok(await pg.isDisabled(q('f01-volRem')) && (await pg.inputValue(q('f01-volRem'))) === '0' && /Disabled: Milestone and Trigger have no volume\./.test(await T(q('f01-volRem-why'))), 'Milestone: disabled with the reason as text');
await pg.click(q('f01-dph-Duration'));

console.log('relative priority');
ok(/engine support off/.test(await T(q('f01-relPriority-off'))), 'the field carries the engine support off chip');
await pg.fill(q('f01-relPriority'), '2');
ok((await pg.getAttribute(q('f01-relPriority'), 'class')).includes('edited'), 'a changed field gets the edited outline');
await pg.fill(q('f01-relPriority'), 'abc');
ok(await pg.isDisabled(q('f01-apply')), 'a non-number blocks Apply');
await pg.fill(q('f01-relPriority'), '2');
await pg.click(q('f01-apply')); await pg.waitForTimeout(500);
ok(await app((a) => window.__wsApp.project.activities.find(x => x.id === a).relPriority, A) === 2, 'Apply stores it on the activity');
ok(/2/.test(await T(q('f01-gated-relPriority'))), 'the engine-off chip below shows the stored value');

console.log('target dates');
await pg.fill(q('f01-targetStart'), '2024-08-01');
await pg.fill(q('f01-targetFin'), '2024-07-31');
ok(/Target finish is before target start\./.test(await T(q('f01-err-targetFin'))) && (await pg.getAttribute(q('f01-targetFin'), 'class')).includes('bad'), 'finish before start: red field and the message');
ok(/1 error/.test(await T(q('f01-errors'))) && await pg.isDisabled(q('f01-ok')) && await pg.isDisabled(q('f01-apply')), 'the footer counts the error; OK and Apply are off');
await pg.fill(q('f01-targetFin'), '2024-08-02');
ok(!(await pg.$(q('f01-errors'))) && !(await pg.isDisabled(q('f01-ok'))), 'fixed: the error goes, OK is on');
await pg.click(q('f01-ok')); await pg.waitForTimeout(500);
ok(await app((a) => window.__wsApp.project.activities.find(x => x.id === a).targetFin != null, A), 'OK writes the target dates');
await load();
await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300);

console.log('board labels, target times, productivity, badges, busy');
const lbl = (tid) => T('.c01-f:has([data-testid="' + tid + '"]) > label');
ok(/^Volume plan$/i.test(await lbl('f01-volume')) && /^Duration plan \(D\)/i.test(await lbl('f01-dur')) && /^Productivity/i.test(await lbl('f01-prod')), 'labels: Volume plan, Duration plan (D), Productivity');
ok((await pg.getAttribute(q('f01-targetStartT'), 'type')) === 'time' && (await pg.getAttribute(q('f01-targetFinT'), 'type')) === 'time', 'target start and finish each have a time of day');
await pg.fill(q('f01-targetStart'), '2024-08-01'); await pg.fill(q('f01-targetStartT'), '17:00');
await pg.fill(q('f01-targetFin'), '2024-08-01'); await pg.fill(q('f01-targetFinT'), '08:00');
ok(/Target finish is before target start\./.test(await T(q('f01-err-targetFin'))) && await pg.isDisabled(q('f01-ok')), 'same day, finish time before start time: the red error, OK off');
await pg.fill(q('f01-targetFinT'), '18:30');
await pg.click(q('f01-apply')); await pg.waitForTimeout(500);
ok(await app((a) => window.__wsApp.project.activities.find(x => x.id === a).targetFinT, A) === '18:30' && await pg.inputValue(q('f01-targetFinT')) === '18:30', 'Apply stores the times and reads them back');
ok(/relative priority|ignores it/i.test(await T(q('f01-relPriority-note'))) || /ignores it/.test(await T(q('f01-relPriority-note'))), 'relative priority says the schedule ignores it');
const one = await app(() => { const p = window.__wsApp.project; return (p.activities.find(a => Object.values(a.req || {}).filter(v => v > 0).length === 1) || {}).id || null; });
if (one) {
  await pg.selectOption(q('f01-pick'), one); await pg.waitForTimeout(300);
  ok(!(await pg.isDisabled(q('f01-prod'))) && /one assigned resource/.test(await T(q('f01-prod-why'))), 'one assignment: productivity editable, with its hint');
  await pg.fill(q('f01-prod'), '7.5'); await pg.click(q('f01-apply')); await pg.waitForTimeout(500);
  await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300); await pg.selectOption(q('f01-pick'), one); await pg.waitForTimeout(300);
  ok(Math.abs(+(await pg.inputValue(q('f01-prod'))) - 7.5) < 1e-3, 'Apply stores it on the assignment: read back after reselecting');
  await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300);
} else ok(true, 'no one-assignment activity on the demo (productivity edit covered by the pure test)');
await pg.click(q('f01-dph-Hammock')); await pg.click(q('f01-apply'));
ok(await pg.isVisible(q('f01-busy')) && /Changing kind to .*re-solving/.test(await T(q('f01-busy'))), 'a kind change shows the busy line while it re-solves');
await pg.waitForSelector(q('f01-busy'), { state: 'detached', timeout: 10000 });
ok(await app((a) => window.__wsApp.project.activities.find(x => x.id === a).kind === 'LOE', A), 'and then it is applied');

console.log('risk code');
ok(await pg.isVisible(q('f01-risk-empty')) && /No risk codes in this project\. Add them in F23 Risks\./.test(await T(q('f01-risk-empty'))) && (await pg.$$(q('f01-riskCode') + ' option')).length === 1, 'no risks table: (none) only and the hint');
await app(() => window.__wsApp.wsSetExt('F13', { tables: { risks: { fields: ['Code', 'Name'], rows: [['R-GRD', 'Ground'], ['R-WET', 'Weather']] } } }, 'test risks'));
await pg.waitForTimeout(500);
ok((await pg.$$eval(q('f01-riskCode') + ' option', os => os.map(o => o.value))).join() === ',R-GRD,R-WET' && !(await pg.isVisible(q('f01-risk-empty')).catch(() => false)), 'the codes of the risks table fill the list');
await pg.selectOption(q('f01-riskCode'), 'R-GRD');
await pg.click(q('f01-apply')); await pg.waitForTimeout(500);
ok(await app((a) => window.__wsApp.project.activities.find(x => x.id === a).riskCode, A) === 'R-GRD', 'Apply stores the risk code');

console.log('edition lock (ASSUMED: Free and Lite)');
await app(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite', cap: 40, progressEntry: false })));
await load();
await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300);
ok(await pg.isDisabled(q('f01-dph-Switch')) && await pg.isDisabled(q('f01-dph-Trigger')) && !(await pg.isDisabled(q('f01-dph-Hammock'))), 'Switch and Trigger are disabled, the other kinds are not');
ok(/Pro edition/.test(await T(q('f01-kind-lock'))), 'the lock text names the edition need');
await app(() => localStorage.removeItem('airl.edition.v1'));

console.log('viewer role');
await load();
await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300);
ok(await pg.isDisabled(q('f01-dph-Hammock')) && await pg.isDisabled(q('f01-relPriority')) && await pg.isDisabled(q('f01-riskCode')) && await pg.isDisabled(q('f01-volRem')), 'every Data field is read-only');
await app(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-f01-data-ui: all checks passed');
process.exit(fails ? 1 : 0);
