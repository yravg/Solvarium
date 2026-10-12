// Browser proof of the Tags and Expectations tabs of the inspector (PlanLab GNT-013, pl4-gantt), in the workspace dev harness. Demo data only.
// Usage: npx vite --port 33142 & UI_URL=http://localhost:33142 node scripts/test-pl4-gantt-ui.mjs   (one browser script at a time: .checkpoints/locks/browser)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33142';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
await ctx.routeWebSocket(/.*/, () => {}); // no hot reload while another session edits files
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (id) => '[data-testid=' + id + ']';

console.log('GNT-013 Tags and Expectations tabs');
await pg.goto(BASE + '/ws-harness.html?f=F05');
await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
const CODE = 'PL4TAG' + Date.now().toString(36).toUpperCase();
await pg.evaluate(async (code) => {
  const a = window.__wsApp; await a.projApi.createProject({ from_template: 'demo-riv', code, cutoff_date: '2024-07-15' });
  await a.projLoad(); const p = (await a.projApi.projects()).find(x => x.code === code); await a.projOpen(p, p.cutoffs[p.cutoffs.length - 1].id);
}, CODE);
await pg.waitForSelector(T('f05-versions'));
await pg.fill(T('f05-tag-name'), 'Tender issue'); await pg.click(T('f05-tag-save'));
await pg.waitForSelector('[data-testid^=f05-tag-restore-]');
// the schedule moves on after the tag: one duration grows by 6 days
const id = await pg.evaluate(() => { const api = window.__wsApi, p = api.project(), a = p.activities.find(x => x.dur > 3 && x.preds.length); api.commit({ ...p, activities: p.activities.map(x => (x.id === a.id ? { ...x, dur: x.dur + 6 } : x)) }, 'Duration ' + a.id); return a.id; });
await pg.evaluate((id) => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState({ tab: 'gantt', selection: id }); }, id);
if (!(await pg.locator(T('insp-props')).count())) await pg.keyboard.press('Alt+i'); // the dock opens by default
await pg.waitForSelector(T('insp-props'));
ok((await pg.locator('[data-testid^=insp-tab-]').count()) === 9, 'the inspector rail has the nine panes of the mock');
await pg.click(T('insp-tab-tags')); await pg.waitForSelector(T('insp-tag-row'));
const tagTxt = await pg.innerText(T('insp-tags'));
const tagTitle = await pg.getAttribute(T('insp-tag-row') + ' td >> nth=0', 'title');
ok(tagTxt.includes('Tender issue') && /\(\+6 (wd|d)\)/.test(tagTitle), 'Tags: the saved tag with the activity as it was, and +6 on the duration since: ' + tagTxt.split('\n').slice(1, 3).join(' ').replace(/\s+/g, ' ').slice(0, 110));

await pg.click(T('insp-tab-expect')); await pg.waitForSelector(T('insp-expect'));
ok((await pg.getAttribute(T('insp-panel'), 'data-tab')) === 'expect' && (await pg.getAttribute(T('insp-tab-expect'), 'aria-selected')) === 'true', 'Expectations: the tab is selected');
await pg.fill(T('insp-exp-finish'), '2024-07-16'); await pg.locator(T('insp-exp-finish')).blur();
await pg.waitForFunction((id) => { const e = ((window.__wsApp.project.ext || {}).U04 || {}).expect; return e && e[id] && e[id].finish === '2024-07-16'; }, id);
await pg.waitForFunction(() => /later than expected/.test(document.querySelector('[data-testid=insp-exp-var-finish]').textContent));
ok(true, 'an expected finish is stored on the project and the tab says how much later the schedule finishes: ' + await pg.innerText(T('insp-exp-var-finish')));
const cpm = () => pg.evaluate((id) => { const b = window.__wsApp.baseline; return [b.S[id], b.F[id], b.makespan].join(); }, id), before = await cpm();
await pg.fill(T('insp-exp-start'), '2024-08-30'); await pg.locator(T('insp-exp-start')).blur();
await pg.waitForSelector(T('insp-exp-err'));
ok((await pg.evaluate((id) => window.__wsApp.project.ext.U04.expect[id].start, id)) === undefined, 'an expected start after the expected finish is refused with a visible reason: ' + await pg.innerText(T('insp-exp-err')));
ok((await cpm()) === before, 'the CPM dates do not move with an expectation');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
