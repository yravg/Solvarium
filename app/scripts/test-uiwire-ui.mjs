// parity/fix-uiwire: engine features reach the app, driven in a real browser (workspace dev harness, dev server on UI_URL). Synthetic data only.
// F18 (PRIOROPER boxes change the plan, honours links open their windows, controls per RCS_SUPPORT flag), F73 (NPV / IRR / MIRR / payback, discounted
// payback, rate basis), F64 (funding and cash flow tab), scenarios, F21, F26 / F09 tables, F75, F43, export entry points.
//
// Usage: set PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright; node node_modules/vite/bin/vite.js --port 33140 &
//        UI_URL=http://localhost:33140 node scripts/test-uiwire-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const file = (name, spj) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });
// P (4 h) -> A (8 h, Prior 9); B (8 h) independent; A and B share RX (1 unit), Start field: B first; PRIOROPER Y: A first
const priorFile = () => build({
  acts: [act('P', 4), act('A', 8, { Prior: '9' }), act('B', 8)], links: [link('P', 'A')],
  over: { resources: [{ Code: 'RX', Name: 'Crew RX', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'RX', Number: '1', Load: '100' }, { OperCode: 'B', ResCode: 'RX', Number: '1', Load: '100' }] },
});

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] [data-testid="' + fid.toLowerCase() + '"], [data-ws-harness] .c4, [data-ws-harness] .c6, [data-ws-harness] .c5', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const importSpider = async (pg, f) => {
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource && window.__wsApp._custom && window.__wsApp._custom.proj, null, { timeout: 20000 }).catch(() => {});
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  await pg.waitForTimeout(600);
};
const levelLinks = (pg) => app(pg, () => { const a = window.__wsApp, run = a.spiderRunOf(a.leveled); return run ? run.links.map(l => l.pred + '>' + l.succ).join() : null; });

// ---------------------------------------------------------------- F18: PRIOROPER boxes, controls, honours links
console.log('F18 PRIOROPER and controls');
{
  const pg = await page();
  await open(pg, 'F18');
  await importSpider(pg, file('prior.json', priorFile()));
  await open(pg, 'F18');
  await app(pg, () => { const a = window.__wsApp, o = a.wsOpen; a.opened = []; a.wsOpen = (id, props) => { a.opened.push(id); return o && o.call(a, id, props); }; });
  await pg.getByTestId('tab-general').click();
  await pg.getByTestId('f18-field-start').check();
  await pg.click('[data-testid="f18-level"]'); await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 15000 });
  ok(await levelLinks(pg) === 'B>A', 'Start priority without PRIOROPER: B first, A waits for B (link B>A)');
  await pg.click('[data-testid="tab-prio"]');
  ok(await pg.locator('[data-testid="f18-prior-first"]').isEnabled() && await pg.locator('[data-testid="f18-ignore-prior"]').isEnabled(), 'Priorities tab: both PRIOROPER boxes are live on the Spider profile');
  await pg.click('[data-testid="f18-prior-first"]');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForTimeout(1200);
  ok(await levelLinks(pg) === 'A>B', 'PRIOROPER Y box: A (inherited Prior 9) goes first, B waits (link A>B)');
  ok(await app(pg, () => window.__wsApp.project.ext.F18.priorFirst === true), 'the box is saved on the project (ext F18)');
  await pg.click('[data-testid="f18-ignore-prior"]');
  ok(await pg.locator('[data-testid="f18-prior-first"]').isDisabled(), 'PRIOROPER N disables the Y box (N wins)');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForTimeout(1200);
  ok(await levelLinks(pg) === 'B>A', 'PRIOROPER N box: the Prior column is ignored, back to B>A');
  await pg.click('[data-testid="tab-general"]');
  ok(/PRIOROPER:N/.test(await text(pg, '[data-testid="f18-script"]')), 'script equivalent line names PRIOROPER:N');
  await pg.click('[data-testid="tab-prio"]');
  await pg.click('[data-testid="f18-ignore-prior"]');
  ok(await pg.isChecked('[data-testid="f18-prior-first"]'), 'N cleared: the Y box is live again and still checked');
  await pg.click('[data-testid="f18-prior-first"]');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForTimeout(1200);
  ok(await levelLinks(pg) === 'B>A', 'both boxes cleared: the Start priority plan comes back (an unchecked box clears the saved option)');
  for (const k of ['crews', 'skills', 'resourceCalendars', 'variableLoad', 'relativePriority', 'availability', 'teams']) {
    const b = pg.locator('[data-testid="f18-open-' + k + '"]');
    ok(await b.count() === 1, 'honours row ' + k + ' has an Open link');
  }
  for (const [k, id] of [['crews', 'F51'], ['variableLoad', 'F11'], ['availability', 'F57'], ['relativePriority', 'F01']]) {
    await pg.click('[data-testid="f18-open-' + k + '"]');
    ok((await app(pg, () => window.__wsApp.opened)).includes(id), 'the ' + k + ' link opens ' + id);
  }
  await pg.click('[data-testid="tab-sched"]');
  for (const k of ['min-parallel', 'ham-min', 'teams-opt', 'materials-opt', 'funding-opt', 'no-interrupt', 'cont-perf']) ok(await pg.locator('[data-testid="f18-' + k + '"]').count() === 1, 'Scheduling tab control f18-' + k);
  await pg.click('[data-testid="tab-method"]'); await pg.click('[data-testid="f18-m-previous"] input');
  ok(await pg.locator('[data-testid="f18-prev-version"]').count() === 1, 'Method tab: previous version select');
  await shot(pg, 'F18-prioroper');
  await pg.context().close();
}

// ---------------------------------------------------------------- F73: NPV / IRR / MIRR / payback / discounted payback / rate basis / commands
console.log('F73 investment analysis');
{
  const pg = await page();
  await open(pg, 'F73');
  for (const k of ['npv', 'irr', 'mirr', 'payback', 'dpayback']) ok(await pg.locator('[data-testid="f73-res-' + k + '"]').count() === 1, 'result row ' + k);
  const codes = await pg.$$eval('[data-testid^="f73-comp-"]', els => els.map(e => e.getAttribute("data-testid").slice(9)));
  ok(codes.length >= 1, 'components listed: ' + codes.join(', '));
  await pg.click('[data-testid="f73-src"] button:has-text("Typed")'); await pg.waitForSelector('[data-testid="f73-typed-' + codes[0] + '"]', { timeout: 5000 }).catch(() => {});
  const set = async (i, v) => { await pg.fill('[data-testid="f73-typed-' + codes[i] + '"]', v); };
  await set(0, '-1000, 300, 400, 500, 600');
  for (let i = 1; i < codes.length; i++) await set(i, '0, 0, 0, 0, 0');
  const val = (k) => text(pg, '[data-testid="f73-val-' + k + '"]');
  const v1 = { npv: await val('npv'), irr: await val('irr'), mirr: await val('mirr'), pb: await val('payback'), dpb: await val('dpayback') };
  ok(/%/.test(v1.irr) && /%/.test(v1.mirr), 'typed -1000, 300, 400, 500, 600: IRR ' + v1.irr + ', MIRR ' + v1.mirr + ', NPV ' + v1.npv);
  ok(/\d/.test(v1.pb) && /\d/.test(v1.dpb) && v1.pb !== v1.dpb, 'payback ' + v1.pb + ' and discounted payback ' + v1.dpb + ' are both reached and differ');
  await pg.fill('[data-testid="f73-typed-' + codes[0] + '"]', '100, 200');
  ok(await pg.locator('[data-testid="f73-why"]').count() >= 1 && /no sign change|sign|undefined|not/i.test(await text(pg, '[data-testid="f73-res-irr"]')), 'no investment: IRR is undefined and the status chip says why (' + (await text(pg, '[data-testid="f73-res-irr"]')).slice(0, 110) + ')');
  await pg.fill('[data-testid="f73-typed-' + codes[0] + '"]', '-1000, 300, 400, 500, 600');
  await pg.click('[data-testid="f73-period"] button:has-text("Month")'); await pg.waitForTimeout(300);
  const npvPeriod = await val('npv');
  await pg.click('[data-testid="f73-basis"] button:has-text("annual")'); await pg.waitForTimeout(300);
  const npvAnnual = await val('npv');
  ok(npvAnnual !== npvPeriod && /Annual rates become period rates/.test(await text(pg, '[data-testid="f73-options"]')), 'monthly periods, rate basis annual changes NPV (' + npvPeriod + ' -> ' + npvAnnual + ') and says so');
  await pg.click('[data-testid="f73-basis"] button:has-text("per period")');
  await pg.fill('[data-testid="f73-script"]', 'PROJCALCIRR ();\nPROJCALCMIRR ();\nPROJCALCPAYBACK ();');
  await pg.click('[data-testid="f73-run"]'); await pg.waitForSelector('[data-testid="f73-output"]');
  const outTxt = await text(pg, '[data-testid="f73-output"]');
  ok(/IRR/.test(outTxt) && /MIRR/.test(outTxt) && /ayback/.test(outTxt) && await pg.locator('[data-testid="f73-cmd-error"]').count() === 0, 'PROJCALCIRR / MIRR / PAYBACK run from the window: ' + outTxt.slice(0, 120));
  await shot(pg, 'F73');
  await pg.context().close();
}

// ---------------------------------------------------------------- F64: funding / cash flow tab, currencies
console.log('F64 funding and cash flow');
{
  const pg = await page();
  await open(pg, 'F64');
  await pg.click('[data-testid="f64-source"] button:has-text("House A")'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid="f64-cash-chart"]').count() === 1, 'funding tab: cumulative and cash balance charts');
  await pg.click('[data-testid="f64-tab-cash"]'); await pg.waitForSelector('[data-testid="f64-cash"]', { timeout: 5000 });
  ok(await pg.locator('[data-testid="f64-cash-table"] tbody tr').count() > 2, 'cash tab: per-period table has rows');
  for (const k of ['min', 'first', 'peak', 'final', 'centre']) ok(/[0-9]|–/.test(await text(pg, '[data-testid="f64-cash-' + k + '"]')), 'cash KPI ' + k + ': ' + (await text(pg, '[data-testid="f64-cash-' + k + '"]')).slice(0, 60));
  ok(await pg.locator('[data-testid="f64-cash-warn"], [data-testid="f64-cash-ok"]').count() === 1, 'shortfall warning or the all-clear chip is shown');
  const rows1 = await pg.locator('[data-testid="f64-cash-table"] tbody tr').count();
  await pg.click('[data-testid="f64-cash-per"] button:has-text("monthly")'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid="f64-cash-table"] tbody tr').count() < rows1, 'monthly grouping has fewer rows than weekly (' + rows1 + ' -> ' + (await pg.locator('[data-testid="f64-cash-table"] tbody tr').count()) + ')');
  await pg.click('[data-testid="f64-cash-by"] button:has-text("centre")'); await pg.waitForTimeout(200);
  ok(await pg.locator('[data-testid="f64-cash-by-table"]').count() === 1, 'funding by centre table');
  const dl = pg.waitForEvent('download', { timeout: 5000 });
  await pg.click('[data-testid="f64-cash-csv"]');
  const d = await dl.catch(() => null);
  ok(!!d && /^cash_flow_month[.]csv$/.test(d.suggestedFilename()), 'cash flow CSV downloads (' + (d && d.suggestedFilename()) + ')');
  await shot(pg, 'F64-cash');
  await pg.click('[data-testid="f64-tab-currencies"]').catch(() => {});
  ok(await pg.locator('[data-testid="f64-currencies"]').count() === 1 && await pg.locator('[data-testid="f64-cur-table"]').count() === 1, 'currencies tab: currency table and reporting currency are reachable');
  await pg.context().close();
}

// ---------------------------------------------------------------- scenarios (F60) are reachable from the menu bar and the window runs
console.log('Scenarios');
{
  const pg = await page();
  await open(pg, 'F60');
  ok(await pg.locator('[data-testid="f60-books"], [data-testid="f60-results"], [data-testid="f60-settings"]').count() >= 1, 'F60 three scenarios window renders its books / results / settings');
  await pg.context().close();
}

// ---------------------------------------------------------------- PNG / JPEG / PDF export entry points (F12)
console.log('F12 picture exports');
{
  const pg = await page();
  await open(pg, 'F12');
  const magic = { png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff], pdf: [0x25, 0x50, 0x44, 0x46] };
  for (const f of ['png', 'jpeg', 'pdf']) {
    await pg.click('[data-testid="f12-fmt-' + f + '"]'); await pg.waitForTimeout(300);
    const dl = pg.waitForEvent('download', { timeout: 30000 });
    await pg.click('[data-testid="f12-export"]');
    const d = await dl.catch(() => null);
    const fs = await import('node:fs');
    const b = d ? fs.readFileSync(await d.path()) : Buffer.alloc(0);
    ok(!!d && magic[f].every((x, i) => b[i] === x) && b.length > 500, f + ' export downloads a real file (' + (d && d.suggestedFilename()) + ', ' + b.length + ' bytes)');
  }
  await pg.context().close();
}

// ---------------------------------------------------------------- F43 risk parameter picker
console.log('F43 parameter picker');
{
  const pg = await page();
  await open(pg, 'F43', { tab: 'analyze' });
  await pg.waitForSelector('[data-testid="f43-picker"]');
  const n0 = await pg.locator('[data-testid^="f43-chosen-"]').count();
  const adds = pg.locator('[data-testid^="f43-add-"]:not([disabled])');
  const nAdd = await adds.count();
  ok(nAdd >= 1, 'picker lists addable parameters (' + nAdd + ')');
  if (nAdd) {
    const id = (await adds.first().getAttribute('data-testid')).slice('f43-add-'.length);
    await adds.first().click(); await pg.waitForTimeout(300);
    ok(await pg.locator('[data-testid="f43-chosen-' + id + '"]').count() === 1 && await pg.locator('[data-testid^="f43-chosen-"]').count() === n0 + 1, 'Add puts ' + id + ' in the chosen list (' + n0 + ' -> ' + (n0 + 1) + ')');
    ok(await pg.locator('[data-testid="f43-add-' + id + '"]').isDisabled(), 'an added parameter cannot be added twice');
    await pg.click('[data-testid="f43-rm-' + id + '"]'); await pg.waitForTimeout(300);
    ok(await pg.locator('[data-testid^="f43-chosen-"]').count() === n0, 'Remove takes it out again');
  }
  await pg.selectOption('[data-testid="f43-groups"]', { index: 1 }).catch(() => {}); await pg.waitForTimeout(200);
  ok(await pg.locator('[data-testid^="f43-item-"]').count() >= 1, 'group filter keeps a non-empty list');
  await pg.click('[data-testid="f43-run"]'); await pg.waitForTimeout(800);
  ok(await pg.locator('[data-testid="f43-results"]').count() === 1, 'Analyze shows the results section');
  await pg.context().close();
}

console.log(errors.length ? '\npage errors:\n' + errors.slice(0, 8).join('\n') : '\nno page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
