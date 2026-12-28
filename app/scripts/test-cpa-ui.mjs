// UI walk of the CPA pack windows (docs/roadmap/cpa.md step 6) on the demo the app opens: install Fragnet and EOT kit from the Store, its
// window is on the Add-ins ribbon, Propose fragnet posts a pending proposal and writes nothing, the window shows the finish shift and the draft
// EOT notice, Accept inserts the fragnet as one undo step, Undo gives the project back; then Field progress capture proposes a CSV sheet.
// Step 5 pages: the Add-ins tab is the Store page (Source filter, Coming + Follow), Community is a top tab, Settings > Agent access opens F173.
// Uninstall leaves the project as it was. Dev server up: UI_URL (default http://localhost:33033).
//   UI_URL=http://localhost:33033 node scripts/test-cpa-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' })); // local mode: no accounts API, no sign-in page (projects/account.js)
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const logs = [];
pg.on('console', m => { if (process.env.CPA_DEBUG) logs.push(m.type() + ' ' + m.text().slice(0, 200)); });
pg.on('dialog', d => d.accept());
const has = async (id) => (await pg.locator(sel(id)).count()) > 0;
const proj = () => pg.evaluate(() => JSON.stringify(window.__wsApp.project));
const frame = (id) => pg.frameLocator('[data-testid="x-frame-' + id + '"]').frameLocator('iframe');

await pg.goto(BASE);
await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
const before = await proj();

const install = async (key) => {
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' }));
  await pg.waitForTimeout(500);
  await pg.evaluate(() => window.__wsApp.wsOpen('F171', { nav: 'all' }));
  await pg.waitForSelector(sel('f171'), { timeout: 30000 });
  if (await has('f171-nav-all')) await pg.click(sel('f171-nav-all'));
  await pg.waitForSelector(sel('f171-get-' + key), { timeout: 30000 });
  await pg.click(sel('f171-get-' + key));
  await pg.waitForSelector(sel('f171-dlg'), { timeout: 20000 });
  ok(await has('f171-dlg-tier-T1') && !(await has('f171-dlg-tier-T2')), key + ': consent lists read and propose, no write tier');
  await pg.check(sel('f171-dlg-terms'));
  await pg.click(sel('f171-dlg-install'));
  await pg.waitForSelector(sel('f171-row-' + key), { timeout: 20000 });
};

// ---------- Fragnet and EOT kit ----------
const FK = 'solvarium.cpa-fragnet', FW = 'x:' + FK + ':main';
await install(FK);
ok(await pg.waitForFunction((id) => (window.__wsApp.wsFeatures() || []).some(f => f.id === id), FW, { timeout: 10000 }).then(() => true, () => false), 'the fragnet window is registered');
await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
await pg.waitForTimeout(800);
await pg.evaluate(() => window.__wsApp.setState({ ribbonGrp: { tab: 'gantt', g: 'addins' } }));
await pg.waitForTimeout(500);
const onRibbon = await pg.locator(sel('rb-x-' + FW)).count();
ok(onRibbon > 0, 'Fragnet & EOT is on the Add-ins ribbon');
const host = await pg.evaluate(() => { const A = window.__wsApp.project.activities; return (A.find(a => (a.preds || []).length && (a.dur || 0) > 0) || A[1]).id; });
await pg.evaluate((id) => window.__wsApp.wsOpen(id), FW);
const f = frame(FW);
await f.locator('#host').waitFor({ timeout: 30000 });
await f.locator('#ev').fill('Late permit');
await f.locator('#days').fill('10');
await f.locator('#host').selectOption(host);
const n0 = await pg.evaluate(() => (window.__wsApp.state.agent.msgs || []).length);
await f.locator('#go').click();
await f.locator('#out:not([hidden])').waitFor({ timeout: 30000 }).catch(() => {});
const finish = await f.locator('#o-fin').textContent().catch(() => '');
const notice = await f.locator('#o-notice').textContent().catch(() => '');
const err = await f.locator('#msg').textContent().catch(() => '');
if (process.env.CPA_DEBUG) console.log('DBG', JSON.stringify({ finish, err, ribbon: await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="rb-x-"]')].map(e => e.dataset.testid)), logs: logs.slice(-15) }));
ok(/\+\d+/.test(finish), 'the window shows the finish shift: ' + (finish || err));
ok(/DRAFT FOR REVIEW/.test(notice) && notice.includes('Late permit'), 'and a draft EOT notice for review');
ok(await proj() === before, 'Propose writes nothing');
const msg = await pg.evaluate((n) => { const m = (window.__wsApp.state.agent.msgs || []).slice(n).find(x => x.proposal); return m ? { status: m.proposal.status, type: m.proposal.structural && m.proposal.structural.type, t: m.t } : null; }, n0);
ok(msg && msg.status === 'pending' && msg.type === 'ext', 'the chat holds a pending fragnet proposal');
if (msg) {
  await pg.evaluate((t) => window.__wsApp.agentDecide(t, true), msg.t);
  await pg.waitForFunction(() => window.__wsApp.project.activities.some(a => a.id === 'FRG1'), null, { timeout: 20000 }).catch(() => {});
  const after = await pg.evaluate(() => { const p = window.__wsApp.project, a = p.activities.find(x => x.id === 'FRG1'); return a ? { dur: a.dur, name: a.name } : null; });
  ok(after && after.dur === 10 && after.name === 'Late permit', 'Accept inserts FRG1 "Late permit", 10 days');
  await pg.evaluate(() => window.__wsApp.undo());
  await pg.waitForFunction(() => !window.__wsApp.project.activities.some(a => a.id === 'FRG1'), null, { timeout: 20000 }).catch(() => {});
  ok(!(await pg.evaluate(() => window.__wsApp.project.activities.some(a => a.id === 'FRG1'))), 'one Undo removes the fragnet');
}

// ---------- Field progress capture ----------
const PK = 'solvarium.cpa-progress', PW = 'x:' + PK + ':main';
await install(PK);
await pg.evaluate((id) => window.__wsApp.wsOpen(id), PW);
const ids = await pg.evaluate(() => window.__wsApp.project.activities.filter(a => (a.dur || 0) > 0 && a.status !== 'Complete').slice(0, 2).map(a => a.id));
const start = await pg.evaluate(() => window.__wsApp.state.startDate || '2024-07-15');
const csv = 'id,% complete,actual start,actual finish\n' + ids[0] + ',50,' + start + ',\nZZ9,10,,\n';
const chooser = pg.waitForEvent('filechooser', { timeout: 15000 }).catch(() => null);
const pf = frame(PW);
await pf.locator('#pick').waitFor({ timeout: 30000 });
await pf.locator('#pick').click();
const fc = await chooser;
if (fc) await fc.setFiles({ name: 'return.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
await pf.locator('#out:not([hidden])').waitFor({ timeout: 20000 }).catch(() => {});
const sum = await pf.locator('#sum').textContent().catch(() => '');
ok(/1 matched, 1 refused/.test(sum), 'the preview matches one row and refuses the unknown one: ' + sum);
await pf.locator('#go').click().catch(() => {});
await pg.waitForTimeout(1500);
const psum = await pf.locator('#sum').textContent().catch(() => ''), perr = await pf.locator('#msg').textContent().catch(() => '');
ok(/Proposed/.test(psum), 'progress is proposed: ' + (psum || perr));
ok(await proj() === before, 'still nothing written');

// ---------- CPA canvas v4 CP01 / CP13: the focused Add-ins page, an installed add-in opens inside it ----------
await pg.evaluate(() => window.__wsApp.setState({ tab: 'addins' }));
await pg.waitForSelector('.ws-page [data-page="1"] ' + sel('f171-mine-' + FK), { timeout: 15000 });
ok(await pg.locator('.rb-row').count() === 0 && await pg.locator('.ws-insp-icons').count() === 0, 'the Add-ins tab is focused: no ribbon row, no right panel');
ok(await pg.locator('.ws-page ' + sel('f171-mine-' + PK)).count() === 1, 'My add-ins lists both installed add-ins');
await pg.click('.ws-page ' + sel('f171-mine-' + FK));
const inl = pg.frameLocator('.ws-page [data-testid="x-frame-' + FW + '"]').frameLocator('iframe');
ok(await inl.locator('#host').waitFor({ timeout: 30000 }).then(() => true, () => false), 'Fragnet and EOT kit opens inside the Add-ins tab and draws its form');
ok(await pg.locator('.ws-page ' + sel('f171-popout-' + FK)).isEnabled(), 'Pop out is offered for the floating window of before');
await pg.click('.ws-page ' + sel('f171-nav-all'));
ok(await pg.locator('.ws-page ' + sel('f171-open-in-' + FK)).count() === 1 && await pg.locator('.ws-page ' + sel('f171-c-solvarium.lookahead')).count() === 1, 'the table: Open on an installed window add-in, Install on the others');

// ---------- uninstall both: the project is as before ----------
await pg.evaluate(() => window.__wsApp.wsOpen('F171', { nav: 'installed' }));
for (const k of [FK, PK]) { await pg.waitForSelector(sel('f171-un-' + k), { timeout: 20000 }); await pg.click(sel('f171-un-' + k)); await pg.waitForSelector(sel('app-dialog-confirm')); await pg.click(sel('app-dialog-confirm')); await pg.waitForTimeout(800); }
await pg.waitForSelector(sel('f171-empty'), { timeout: 20000 }).catch(() => {});
ok(await proj() === before, 'after uninstall the project is byte-identical');
// ---------- step 5 pages: Add-ins Store (CP01), Community tab (CP06), Settings > Agent access (CP08) ----------
await pg.click('button.grp[data-gid="addins"]');
ok(await pg.waitForSelector('.ws-page ' + sel('f171-meter'), { timeout: 15000 }).then(() => true, () => false) && /tab=addins/.test(pg.url()), 'the Add-ins tab opens the Store as its own page');
await pg.click('.ws-page ' + sel('f171-src-community'));
await pg.waitForTimeout(300);
ok(await pg.locator('.ws-page [data-testid^="f171-follow-"]').count() === 3 && await pg.locator('.ws-page [data-testid^="f171-get-"]').count() === 2, 'Source By Community: the two MVP add-ins and three Coming rows with Follow, no dead Install');
await pg.click('.ws-page ' + sel('f171-follow-community.weather'));
ok((await pg.locator('.ws-page ' + sel('f171-follow-community.weather')).textContent()) === 'Following', 'Follow marks a Coming add-in');
await pg.click('.ws-page ' + sel('f171-follow-community.weather'));
await pg.click('button.grp[data-gid="community"]');
ok(await pg.waitForSelector(sel('cm-page'), { timeout: 15000 }).then(() => true, () => false) && /tab=community/.test(pg.url()), 'Community is its own top tab');
await pg.click(sel('settings-toggle'));
await pg.click(sel('settings-agent-access'));
ok(await pg.waitForSelector(sel('f173-webmcp'), { timeout: 15000 }).then(() => true, () => false) && !(await pg.locator(sel('f173-webmcp')).isChecked()), 'Settings > Agent access opens MCP and the WebMCP switch, off by default');

ok(!errors.length, 'no page error: ' + errors.slice(0, 3).join(' | '));

if (process.env.CPA_DEBUG) console.log(logs.slice(-25).join(' || '));
await browser.close();
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
