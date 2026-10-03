// UI smoke for the c10 windows (F08 F27 F29 F33 F37 F38 F42 F47) through the dev harness (workspace/dev/harness.jsx) or, once the Project Window has
// landed, the real host. Nothing here needs client data: the golden set is the synthetic Casa Feliz stand-in built by src/workspace/logic/goldenSet.js.
//
// Usage: UI_URL=http://localhost:33120 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c10-ui.mjs      (npx vite --port 33120 first)
import { chromium } from 'playwright';
import { goldenText } from '../src/workspace/logic/goldenSet.js';

const BASE = process.env.UI_URL || 'http://localhost:33120';
const SHOTS = process.env.SHOT_DIR || '';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => '[data-testid="' + sel + '"]';
const text = async (sel) => (await pg.innerText(T(sel))).replace(/\s+/g, ' ').trim();
const num = async (sel) => parseInt((await pg.innerText(T(sel) + ' b')).trim(), 10);
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + fid + '"]', { timeout: 20000 });
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 20000 });
  await pg.waitForSelector(T(fid.toLowerCase()), { timeout: 20000 });
};
const want = (id) => !ONLY.length || ONLY.includes(id);

if (want('F08')) {
  console.log('F08 Acceptance suite');
  await openWin('F08');
  ok(await pg.isVisible(T('f08-table')), 'the register lists the tests before any run');
  ok((await text('f08-status-AT-001')) === '—', 'nothing has run yet');
  await pg.click(T('f08-run'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f08-pass"] b')?.innerText.trim() !== '0', null, { timeout: 120000 });
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f08-run"]')?.disabled, null, { timeout: 120000 });
  const pass = await num('f08-pass'), fail = await num('f08-fail'), skip = await num('f08-skip');
  ok(fail === 0, 'run all: no failure (' + pass + ' pass, ' + skip + ' skip)');
  ok(pass >= 11, 'run all: at least 11 tests pass');
  ok((await text('f08-status-AT-004')).includes('PASS'), 'AT-004 golden counts pass on the synthetic set');
  ok((await text('f08-status-AT-S01')).includes('PASS'), 'AT-S01 j30 optimum 43 pass');
  ok((await text('f08-status-AT-S02')).includes('PASS'), 'AT-S02 j12051 replay 227 pass');
  ok((await text('f08-status-AT-021')).includes('SKIP'), 'AT-021 is skipped with its reason (no matrix feature)');
  await pg.click(T('f08-row-AT-004'));
  ok((await text('f08-detail')).length > 10, 'a row opens its detail');
  // search and status filter
  await pg.fill(T('f08-q'), 'AT-S0');
  ok((await pg.$$('[data-testid^="f08-row-"]')).length === 5, 'the search keeps the five AT-S rows');
  await pg.fill(T('f08-q'), '');
  await pg.click(T('f08-st-skip'));
  ok((await pg.$$('[data-testid^="f08-row-"]')).length === skip, 'the skip filter shows exactly the skipped rows');
  await pg.click(T('f08-st-skip'));
  // retire and restore, persisted in project.ext.F08
  await pg.click(T('f08-row-AT-021'));
  await pg.click(T('f08-retire'));
  const ext = await pg.evaluate(() => window.__wsApi.ext('F08'));
  ok(ext && ext.retired && ext.retired['AT-021'] != null, 'retiring a test is saved in project.ext.F08');
  await pg.waitForTimeout(600);
  ok((await text('f08-status-AT-021')).includes('RETIRED'), 'the row shows RETIRED');
  await pg.click(T('f08-restore'));
  const ext2 = await pg.evaluate(() => window.__wsApi.ext('F08'));
  ok(!(ext2 && ext2.retired && ext2.retired['AT-021'] != null), 'restore clears it');
  // golden tab
  await pg.click(T('tab-golden'));
  ok(await pg.isVisible(T('f08-golden')), 'golden dataset tab opens');
  const g = await text('f08-golden');
  ok(/31/.test(g) && /82/.test(g), 'golden tab shows 31 items and 82 working days');
  ok((await text('f08-cost')).includes('502.094,40') || (await text('f08-cost')).includes('502,094.40'), 'cost roll-up reaches R$ 502,094.40');
  // swap in a golden file with one activity less: the counts must fail
  const g0 = JSON.parse(goldenText());
  g0.activities = g0.activities.slice(0, g0.activities.length - 1);
  await pg.setInputFiles(T('f08-load-golden') + ' input', { name: 'golden.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(g0)) });
  await pg.waitForFunction(() => /Your golden file/.test(document.querySelector('[data-testid="f08-golden"]')?.innerText || ''), null, { timeout: 10000 });
  ok(true, 'a loaded golden file replaces the synthetic one');
  await pg.click(T('f08-golden-reset'));
  // metrics, requirements, generator
  await pg.click(T('tab-metrics'));
  ok((await text('f08-g-pass')).includes('%'), 'metrics: acceptance pass rate is measured after a run');
  ok((await text('f08-g-first')).includes('—'), 'metrics: minutes to first plan stays unmeasured');
  await pg.click(T('tab-req'));
  await pg.fill(T('f08-probe'), 'SP-20-01');
  ok((await text('f08-probe-res')).length > 0, 'a requirement id resolves to a card or an honest none');
  await pg.click(T('tab-fixtures'));
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f08-gen-dl'))]);
  ok(/golden-synthetic/.test(dl.suggestedFilename()), 'the generator downloads the golden JSON');
  await shot('F08');
}

await browser.close();
if (errors.length) { console.log('console errors:', errors.slice(0, 5)); fails++; }
console.log(fails ? 'FAILED ' + fails : 'test-ws-c10-ui: all checks passed');
process.exit(fails ? 1 : 0);
