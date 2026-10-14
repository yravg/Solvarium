// UI smoke of the T-03 board (F09 Analysis / Monte Carlo / Investment columns) through the dev harness, on a SYNTHETIC Monte Carlo result injected into the app state:
// chooser groups (NEW chips, "needs a run" chip before a run), risk modifier values table, the two-row header band, P50 / P80 / Prob. term cells, the dash for an untracked activity,
// the read-only chip, the "Monte Carlo run" chip and the status note.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-table-analysis-ui.mjs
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
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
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
const ids = await app(() => window.__wsApp.project.activities.slice(0, 2).map(a => a.id));
const [A, B] = ids;

console.log('chooser before a Monte Carlo run');
await pg.click('[data-testid="f09-chooser-open"]');
await pg.waitForSelector('[data-testid="f09-chooser"]');
ok(await pg.isVisible('[data-testid="f09-group-new-reserves"]') && await pg.isVisible('[data-testid="f09-group-new-mc"]'), 'Analysis and Monte Carlo groups carry the NEW chip');
ok(!(await pg.$('[data-testid="f09-risk-values"]')), 'no risk modifier values without a run');
// board round 1: the Risk modifiers group is greyed but listed; selecting it shows the Empty card with the way to the Monte Carlo window
ok((await pg.getAttribute('[data-testid="f09-group-btn-risk"]', 'aria-disabled')) === 'true' && /Risk modifiers/.test(await T('[data-testid="f09-group-btn-risk"]')), 'Risk modifiers is greyed (aria-disabled) before a run and keeps its name');
await pg.click('[data-testid="f09-group-btn-risk"]', { force: true });
ok(/Risk fields need a Monte Carlo run/.test(await T('[data-testid="f09-risk-empty"]')) && /Run Monte Carlo from the analysis window first/.test(await T('[data-testid="f09-risk-empty"]')) && await pg.isVisible('[data-testid="f09-open-mc"]'), 'Empty state: card, text and the Open Monte Carlo button');
ok(/Select fields/.test(await T('[data-testid="f09-chooser"] .c01-head')) && /Activities/.test(await T('[data-testid="f09-chooser"] .c01-head')) && await pg.isVisible('[data-testid="f09-chooser-cancel"]') && /^OK$/.test(await T('[data-testid="f09-chooser-close"]')), 'title names the object; Cancel and OK buttons');
await pg.click('[data-testid="f09-group-btn-reserves"]');
ok(await pg.isVisible('[data-testid="f09-pick-delayReason"]'), 'Delay reason is a field of the Analysis group');
await pg.check('[data-testid="f09-pick-dragD"]');
await pg.click('[data-testid="f09-chooser-cancel"]');
await pg.click('[data-testid="f09-chooser-open"]');
ok(!(await pg.$('[data-testid="f09-shown-dragD"]')), 'Cancel undoes the fields ticked in the dialog');
await pg.click('[data-testid="f09-group-btn-risk"]', { force: true });
await app(() => { const w = window.__wsApp; w.setState({ an: { ...(w.state.an || {}), risk: { ...((w.state.an || {}).risk || {}), running: { done: 1, total: 10 } } } }); });
await pg.waitForSelector('[data-testid="f09-risk-loading"]');
ok(/Reading Monte Carlo results/.test(await T('[data-testid="f09-risk-loading"]')) && !(await pg.$('[data-testid="f09-risk-empty"]')), 'Loading state while a run is going: text and skeleton lines, no Empty card');
await app(() => { const w = window.__wsApp; w.setState({ an: { ...(w.state.an || {}), risk: { ...((w.state.an || {}).risk || {}), running: null } } }); });
await pg.click('[data-testid="f09-chooser-close"]');
await pg.click('[data-testid="f09-chooser-open"]');
await pg.click('[data-testid="f09-group-btn-mc"]');
for (const k of ['mcP50', 'mcP80', 'probTermPct']) await pg.check('[data-testid="f09-pick-' + k + '"]');
await pg.click('[data-testid="f09-group-btn-reserves"]');
await pg.check('[data-testid="f09-pick-finFloatH"]');
await pg.click('[data-testid="f09-chooser-close"]');
ok(await pg.isVisible('[data-testid="f09-ro-cols"]') && await pg.isVisible('[data-testid="f09-ana-note"]'), 'read-only chip and the status note show with analysis columns');
ok(!(await pg.$('[data-testid="f09-mc-run"]')), 'no Monte Carlo run chip before a run');
ok(await pg.isVisible('[data-testid="f09-band"]') && await pg.isVisible('[data-testid="f09-band-mc"]'), 'two-row header: a group band over the Monte Carlo columns');

console.log('with a synthetic run (activity ' + A + ' tracked, 1000 iterations)');
await app(([a, n]) => {
  const w = window.__wsApp, f = new Int32Array(n);
  for (let i = 0; i < n; i++) f[i] = 10 + (i % 20); // finish day 10..29 (exclusive), uniform
  w.setState({ an: { ...(w.state.an || {}), risk: { ...((w.state.an || {}).risk || {}), result: { iterations: n, tracked: [a], finish: [f], crit: [new Float32Array(1)], events: [{ id: 'Weather', prob: 12, acts: [], fired: 0, cruciality: 0 }] } } } });
}, [A, 1000]);
await pg.waitForSelector('[data-testid="f09-mc-run"]');
ok(/1,000/.test(await T('[data-testid="f09-mc-run"]')), 'the Monte Carlo run chip names the iterations');
const p50 = await T(cell(A, 'mcP50')), p80 = await T(cell(A, 'mcP80')), pt = await T(cell(A, 'probTermPct'));
ok(/\d/.test(p50) && /\d/.test(p80) && p50 <= p80, 'tracked activity: P50 ' + p50 + ' on or before P80 ' + p80);
ok(/^\d+(\.\d+)?$/.test(pt) && +pt >= 0 && +pt <= 100, 'Prob. term is a percent: ' + pt);
ok((await T(cell(B, 'mcP80'))) === '—' && (await T(cell(B, 'probTermPct'))) === '—', 'an untracked activity shows a dash, not a blank');
ok(/Not in Monte Carlo/.test((await pg.getAttribute(cell(B, 'mcP80'), 'title')) || ''), 'the dash explains itself in its tooltip');
await pg.click('[data-testid="f09-chooser-open"]');
await pg.click('[data-testid="f09-shown-finish"]');
ok(/Weather/.test(await T('[data-testid="f09-risk-values"]')) && /\+12\.0 % \(Weather\)/.test(await T('[data-testid="f09-risk-values"]')), 'risk modifier values: the number with the modifier name in brackets (ASSUMED format)');
await pg.click('[data-testid="f09-chooser-close"]');


console.log('Investment fields without a discount rate');
await app(() => window.__wsApi.setExt('F73', { src: 'project', settings: { useDiscount: false } }, 'test'));
await pg.waitForTimeout(600);
await pg.click('[data-testid="f09-chooser-open"]');
await pg.check('[data-testid="f09-invest"]');
await pg.click('[data-testid="f09-group-btn-investment"]');
ok(/Disabled: the project has no discount rate/.test(await T('[data-testid="f09-invest-norate"]')), 'Disabled state: the reason is shown and the group stays listed');
ok(await pg.isDisabled('[data-testid="f09-pick-actNpv"]') && !(await pg.isDisabled('[data-testid="f09-pick-cost"]')), 'NPV is disabled, a cost field is not');
await pg.click('[data-testid="f09-chooser-close"]');
ok(/Activities \d+ of \d+ shown/.test(await T('[data-testid="f09-actshown"]')), 'status bar: Activities N of M shown');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-table-analysis-ui: all checks passed');
process.exit(fails ? 1 : 0);
