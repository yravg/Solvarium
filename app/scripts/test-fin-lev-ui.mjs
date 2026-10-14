// UI smoke for the finish-wave items L-04 (Adjustable flag vs exclude list), L-07 (update baseline comparison) and L-13 (Verify against teams), in the workspace dev harness. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33147 & UI_URL=http://localhost:33147 node scripts/test-fin-lev-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const page = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); localStorage.setItem('airl.ws.F10.showReports', 'false'); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
};
const open = async (pg, fid, sel, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] ' + sel, { timeout: 90000 });
  await pg.waitForTimeout(500);
};
const ev = (pg, fn, arg) => pg.evaluate(fn, arg);
const txt = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const calc = async (pg) => { await ev(pg, async () => { const { runCommand } = await import('/src/workspace/logic/calcCommands.js'); runCommand(window.__wsApi, 'cpm', {}); }); await pg.waitForTimeout(500); }; // the F9 command without a second window over the one under test
const vis = (pg, sel) => pg.isVisible(sel);

console.log('L-07 Update baseline comparison: off by default, on stores the calculation, F18 Portfolio reads it');
{
  const pg = await page();
  await open(pg, 'F18', '.c4');
  await pg.click('[data-testid="tab-port"]');
  ok(!(await pg.isDisabled('[data-testid="f18-pf-base-opt"]')) && !(await pg.isChecked('[data-testid="f18-pf-base-opt"]')), 'the option is enabled and off by default');
  ok(await vis(pg, '[data-testid="f18-pf-base-none"]'), 'no stored calculation: the none line');
  await calc(pg);
  ok(await ev(pg, () => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F19Base)), 'off: a calculation stores nothing');
  await pg.click('[data-testid="f18-pf-base-opt"]'); await pg.waitForTimeout(300);
  ok(await ev(pg, () => window.__wsApi.ext('F19').updateBaseline === true), 'ticking writes updateBaseline to the F19 record');
  await calc(pg);
  ok(await ev(pg, () => !!window.__wsApp.project.ext.F19Base), 'on: the calculation is stored as the comparison baseline');
  await pg.waitForSelector('[data-testid="f18-pf-base-from"]', { timeout: 5000 });
  ok(/CPM calculation/.test(await txt(pg, '[data-testid="f18-pf-base-from"]')), 'the source line names the command: ' + await txt(pg, '[data-testid="f18-pf-base-from"]'));
  ok(await vis(pg, '[data-testid="f18-pf-base-nomove"]'), 'same dates: "nothing moved" line');
  await ev(pg, () => { const a = window.__wsApp, p = a.project, id = (p.activities.find(x => x.dur > 0) || p.activities[0]).id; window.__fl = id; return a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === id ? { ...x, dur: x.dur + 3 } : x)) }, 'edit'); });
  await calc(pg);
  await pg.waitForSelector('[data-testid="f18-pf-base-from"]');
  await ev(pg, () => window.__wsApp.setState({ _fl: Date.now() }));
  await pg.click('[data-testid="f18-pf-base-opt"]'); await pg.click('[data-testid="f18-pf-base-opt"]'); // refresh the page model without changing the stored baseline
  ok(await ev(pg, () => window.__wsApp.project.ext.F19Base.v === 1), 'the baseline follows the latest calculation (record v1)');
  await pg.click('[data-testid="f18-pf-base-clear"]'); await pg.waitForTimeout(300);
  ok(await ev(pg, () => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F19Base)) && await vis(pg, '[data-testid="f18-pf-base-none"]'), 'Clear drops the stored calculation');
  await pg.context().close();
  const p2 = await page();
  await open(p2, 'F19', '.c4');
  await p2.evaluate(() => { const o = document.querySelector('[data-testid="f19-other"]'); if (o) o.open = true; }); // the unchanged General sections are folded (L-01 mock)
  ok(await vis(p2, '[data-testid="f19-update-baseline"]') && !(await p2.isChecked('[data-testid="f19-update-baseline"]')), 'F19 has the same option, off by default');
  await p2.click('[data-testid="f19-update-baseline"]'); await p2.click('[data-testid="f19-apply"]'); await p2.waitForTimeout(500);
  ok(await ev(p2, () => window.__wsApi.ext('F19').updateBaseline === true), 'F19 Apply saves it');
  await p2.context().close();
}

console.log('L-04 Adjustable flag column in F01, source switch in F19, both stores in step');
{
  const pg = await page();
  await open(pg, 'F19', '.c4');
  await ev(pg, async () => {
    const E = await import('/src/engine/engine.js'), H = 60;
    const acts = [{ id: 'P', dur: 2 }, { id: 'Q', dur: 5 }, { id: 'X', dur: 1, preds: [{ id: 'P', type: 'FS', lag: 0 }, { id: 'Q', type: 'FF', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a }));
    const project = { key: 'custom', name: 'adj', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7 days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts };
    window.__wsApp.finishImport('SM', 'adjust.sm', project, { warnings: [] }, null);
  });
  await pg.waitForTimeout(800);
  await pg.click('[data-testid="f19-adjust"]');
  await pg.waitForSelector('[data-testid="f19-adj-table"]');
  ok(await pg.isChecked('[data-testid="f19-adj-source-list"]'), 'the default source is the list (today)');
  ok(/Recommended: the flag/.test(await txt(pg, '[data-testid="f19-adj-source-note"]')), 'the helper names the recommended value');
  await pg.click('[data-testid="f19-adj-in-X"]'); await pg.click('[data-testid="f19-adj-source-flag"]'); await pg.waitForTimeout(400);
  ok(await ev(pg, () => window.__wsApp.project.activities.find(a => a.id === 'X').adjustable === false) && !(await pg.isChecked('[data-testid="f19-adj-in-X"]')), 'list -> flag before Apply: the list exclusion moves into the flag, not lost');
  await pg.click('[data-testid="f19-adj-in-X"]'); await pg.waitForTimeout(400);
  await pg.click('[data-testid="f19-adj-in-X"]'); await pg.waitForTimeout(400); // flag mode: the box is the F01 flag, saved at once
  ok(await ev(pg, () => window.__wsApp.project.activities.find(a => a.id === 'X').adjustable === false), 'flag mode: unticking sets adjustable = false on the activity');
  ok(/—/.test(await txt(pg, '[data-testid="f19-adj-new-X"]')), 'the table shows X left as stored');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(500);
  ok(await ev(pg, () => window.__wsApi.ext('F19').adjustSource === 'flag' && window.__wsApi.ext('F19').adjustExclude.includes('X')), 'Apply: the source is saved and the list follows the flags');
  await ev(pg, () => window.__wsApi.open('F01', { id: 'X' }));
  await pg.waitForSelector('[data-testid="f01-adjustable"]');
  ok(!(await pg.isChecked('[data-testid="f01-adjustable"]')), 'F01 shows Adjustable unticked for X');
  await pg.click('[data-testid="f01-adjustable"]'); await pg.click('[data-testid="f01-apply"]'); await pg.waitForTimeout(600);
  ok(await ev(pg, () => !('adjustable' in window.__wsApp.project.activities.find(a => a.id === 'X')) && !window.__wsApi.ext('F19').adjustExclude.includes('X')), 'F01 Apply: flag removed and X leaves the F19 list');
  await pg.context().close();
}

console.log('L-13 Honour teams (recommended note) and the Verify tab (Spider profile, synthetic file)');
{
  const pg = await page();
  await open(pg, 'F18', '.c4');
  await ev(pg, async () => {
    const { build, act } = await import('/scripts/spider-synth.mjs'), { spiderToProject } = await import('/src/io/spider.js');
    const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' }), asg = (op, rc, x = {}) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100', ...x });
    const spj = build({ acts: [act('X', 16, { VolPlan: '60' })], over: { resources: [res('RX', 1), res('RY', 2)], assigns: [asg('X', 'RX', { TeamCode: 'T1' }), asg('X', 'RY', { TeamCode: 'T2' })], teams: [{ OperCode: 'X', Code: 'T1', Name: 'T1' }, { OperCode: 'X', Code: 'T2', Name: 'T2' }] } });
    const { project, meta } = spiderToProject(spj, {});
    window.__wsApp.finishImport('SPJ', 'Teams synthetic.json', project, meta, null);
  });
  await pg.waitForTimeout(800);
  await pg.click('[data-testid="tab-sched"]');
  await pg.waitForSelector('[data-testid="f18-teams-opt"]');
  ok(!(await pg.isChecked('[data-testid="f18-teams-opt"]')), 'Level with the teams is off by default');
  ok(await pg.getByText(/Recommended: on/).first().isVisible(), 'the helper names the recommended value')
  await pg.click('[data-testid="tab-tm-verify"]');
  await pg.click('[data-testid="f18-tm-verify-run"]');
  ok(/Run Level first/.test(await txt(pg, '[data-testid="f18-tm-v-result"]')), 'no levelled plan yet: says to run Level first');
  await pg.click('[data-testid="tab-tm-alloc"]');
  await pg.click('[data-testid="f18-level"]');
  await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 30000 });
  await pg.click('[data-testid="tab-tm-verify"]');
  await pg.click('[data-testid="f18-tm-verify-run"]');
  ok(/Not verified/.test(await txt(pg, '[data-testid="f18-tm-v-result"]')) && /levelled without the teams/.test(await txt(pg, '[data-testid="f18-tm-v-checked"]')) && await vis(pg, '[data-testid="f18-tm-v-unread"]'), 'a plan levelled without teams: not verified, and it says why: ' + await txt(pg, '[data-testid="f18-tm-v-result"]'));
  ok(/\bbad\b/.test(await ev(pg, () => document.querySelector('[data-testid="f18-tm-v-result"] .c4-chip').className)), 'a failed Verify shows the bad chip');
  await pg.click('[data-testid="tab-tm-alloc"]');
  await pg.click('[data-testid="f18-teams-opt"]');
  await pg.click('[data-testid="f18-level"]');
  await pg.waitForSelector('[data-testid="f18-tm-row-X-T1"]', { timeout: 20000 });
  await pg.click('[data-testid="tab-tm-verify"]');
  ok(await pg.locator('[data-testid="f18-tm-v-result"]').count() === 0, 'a new Level run clears the old Verify result');
  await pg.click('[data-testid="f18-tm-verify-run"]');
  ok(/^Verified/.test(await txt(pg, '[data-testid="f18-tm-v-result"]')) && /levelled with the teams/.test(await txt(pg, '[data-testid="f18-tm-v-checked"]')), 'levelled with teams: Verified: ' + await txt(pg, '[data-testid="f18-tm-v-result"]'));
  await pg.context().close();
}

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n✗ fin-lev UI smoke FAILED (${fails})` : '\n✓ fin-lev UI smoke passed');
process.exit(fails ? 1 : 0);
