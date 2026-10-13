// UI smoke of the fin-rep switches (S-02 General Report user fields, S-04 Monte Carlo write allowlist, T-07 relative priority and target dates).
// Synthetic data on the construction demo, no client files. Usage: node node_modules/vite/bin/vite.js --port 33123 & UI_URL=http://localhost:33123 node scripts/test-fin-rep-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const has = (sel) => pg.isVisible(sel).catch(() => false);
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const ev = (fn, arg) => pg.evaluate(fn, arg);

await pg.goto(BASE + '/ws-harness.html?f=F99'); await pg.waitForSelector('[data-ws-harness] [data-testid]', { timeout: 90000 });
if (await ev(() => window.__wsApp.project.key !== 'construction')) {
  await ev(() => window.__wsApp.initDataset('construction', false));
  await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
}
await ev(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(300);

console.log('S-02 General Report: user fields switch');
await ev(() => window.__wsApp.wsOpen('F99'));
await pg.waitForSelector('[data-testid="gr-userfields"]');
ok(await pg.isDisabled('[data-testid="gr-userfields"]') && /F49|number user field/i.test(await text('[data-testid="gr-userfields-why"]')), 'no number user field: the switch is off and the reason is printed');
ok(!/USERFIELDS/.test(await text('[data-testid="gr-script"]')), 'default script has no USERFIELDS');
await ev(() => window.__wsApp.wsSetExt('F49', { fields: [{ code: 'UF1', name: 'Budget', type: 'number', sumToPhase: 'sum' }], values: {}, renames: {} }));
await pg.waitForTimeout(400);
ok(await pg.isEnabled('[data-testid="gr-userfields"]') && /Recommended/.test(await text('[data-testid="gr-userfields-why"]')), 'with a number field the switch is on offer, helper names the recommended value');
await pg.focus('[data-testid="gr-userfields"]'); await pg.keyboard.press('Space'); await pg.waitForTimeout(300);
ok(await pg.isChecked('[data-testid="gr-userfields"]') && /USERFIELDS : Y/.test(await text('[data-testid="gr-script"]')), 'Space on the focused switch turns it on; the script says USERFIELDS : Y');
await ev(() => window.__wsApp.wsClose && window.__wsApp.wsClose('F99'));

console.log('S-04 Monte Carlo write allowlist');
await ev(() => {
  const a = window.__wsApp, act = a.project.activities.find(x => x.status !== 'Complete' && x.dur > 1 && !x.fixedCost), d = act.dur;
  a.wsSetExt('F66', { runs: [{ at: '2026-01-14T10:00:00.000Z', iterations: 1000, p: { 50: 100, 80: 120, 90: 140 }, cost: { 50: 1e6, 80: 1.1e6 }, inputs: { settings: {}, inputs: { [act.id]: { o: d, ml: d, p: d + 6, dist: 'tri' } } } }], trends: [] });
  window.__finAct = act.id;
  a.wsCommit({ ...a.project, activities: a.project.activities.map(x => (x.id === act.id ? { ...x, fixedCost: 1000 } : x)) }, 'seed');
});
await ev(() => window.__wsApp.wsOpen('F98', { dlg: 'setvalues' }));
await pg.waitForSelector('[data-testid="rr-sv-write"]');
ok(await pg.inputValue('[data-testid="rr-sv-write"]') === 'dur' && /Recommended: Durations only/.test(await text('[data-testid="rr-sv-write-help"]')), 'default: durations only; the helper names the recommended value');
ok(await pg.getAttribute('[data-testid="rr-sv-write"]', 'aria-describedby') === 'rr-sv-write-help', 'the select is described by its helper text');
await pg.check('[data-testid="rr-sv-p80"]', { force: true });
await pg.$eval('[data-testid="rr-sv-apply"]', e => e.click()); await pg.waitForTimeout(600);
ok(await ev(() => window.__wsApp.project.activities.find(x => x.id === window.__finAct).fixedCost) === 1000, 'default: Apply leaves the fixed cost alone');
await ev(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
await pg.selectOption('[data-testid="rr-sv-write"]', 'durcost'); await pg.waitForTimeout(400);
ok(await ev(() => window.__wsApp.project.ext.F66.write) === 'durcost' && /fixed cost/.test(await text('[data-testid="rr-sv-note"]')), 'Durations and costs is stored with the project; the note counts the fixed costs');
await pg.$eval('[data-testid="rr-sv-apply"]', e => e.click()); await pg.waitForTimeout(600);
const fc = await ev(() => window.__wsApp.project.activities.find(x => x.id === window.__finAct).fixedCost);
ok(fc > 1000, 'Apply scales the fixed cost with the duration: 1000 -> ' + fc);
await ev(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok(await ev(() => window.__wsApp.project.activities.find(x => x.id === window.__finAct).fixedCost) === 1000, 'one Undo restores the fixed cost');
await ev(() => window.__wsApp.wsClose && window.__wsApp.wsClose('F98'));

console.log('T-07 relative priority and target dates');
const id = await ev(() => window.__wsApp.project.activities.find(x => x.dur > 0).id);
await ev((i) => window.__wsApp.wsOpen('F01', { id: i }), id);
await pg.waitForSelector('[data-testid="f01-useRelTarget"]');
ok(!(await pg.isChecked('[data-testid="f01-useRelTarget"]')) && await has('[data-testid="f01-relPriority-off"]') && /Off by default/.test(await text('[data-testid="f01-rt-help"]')), 'default: the switch is off, the engine-off chip shows, the helper says so');
await pg.focus('[data-testid="f01-useRelTarget"]'); await pg.keyboard.press('Space'); await pg.waitForTimeout(400);
ok(await ev(() => window.__wsApp.project.ext.F01.useRelTarget === true), 'Space turns it on and stores it with the project');
ok(await has('[data-testid="f01-relPriority-on"]') && !(await has('[data-testid="f01-relPriority-off"]')) && !(await has('[data-testid="f01-gated-relPriority"]')), 'on: the engine-off chip is gone, the applied chip shows');
await ev(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok(!(await ev(() => !!(window.__wsApp.project.ext.F01 && window.__wsApp.project.ext.F01.useRelTarget))), 'Undo switches it off again');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
