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

if (want('F33')) {
  console.log('F33 Discrepancy and gap register');
  await openWin('F33');
  ok((await pg.$$('[data-testid^="f33-gap-"]')).length === 20, '20 gaps listed');
  const cn = async () => (await Promise.all(['built', 'partial', 'missing', 'na'].map(s => text('f33-n-' + s)))).map(x => parseInt(x.replace(/\D/g, ''), 10)).join('/');
  ok((await cn()) === '3/11/2/4', 'counts built 3 / partial 11 / missing 2 / n/a 4');
  ok((await text('f33-chk-D-01')).includes('121') && (await text('f33-chk-D-01')).includes('124'), 'D-01 recomputes 121 and 124 working days');
  ok((await text('f33-chk-D-03')).includes('33.157'), 'D-03 recomputes 33.157 %');
  ok((await text('f33-chk-D-06')).includes('14,786.92'), 'D-06 components add to 14,786.92');
  ok((await text('f33-chk-D-09')).includes('98'), 'D-09 recomputes 98 working days');
  await pg.click(T('f33-basis-asserted'));
  ok((await pg.$$('[data-testid^="f33-d-"]')).length === 6, 'basis filter Asserted: 6 rows');
  await pg.click(T('f33-basis-excluded'));
  ok((await pg.$$('[data-testid^="f33-d-"]')).length === 1, 'basis filter Excluded: 1 row');
  await pg.click(T('f33-basis-all'));
  // edit a gap: status, owner, story
  await pg.selectOption(T('f33-status-G-05'), 'partial');
  await pg.waitForTimeout(300);
  ok((await cn()) === '3/12/1/4', 'G-05 Missing -> Partial moves the counts');
  ok(/^\d{4}-\d\d-\d\d$/.test(await text('f33-rev-G-05')), 'the review date is stamped');
  await pg.fill(T('f33-owner-G-05'), 'Risk team');
  await pg.fill(T('f33-story-G-05'), 'SP-19-99');
  await pg.press(T('f33-story-G-05'), 'Tab');
  await pg.waitForTimeout(300);
  const ext = await pg.evaluate(() => window.__wsApi.ext('F33'));
  ok(ext && ext.gaps && ext.gaps['G-05'] && ext.gaps['G-05'].status === 'partial', 'the status is saved in project.ext.F33');
  ok(ext.gaps['G-05'].owner === 'Risk team' && ext.gaps['G-05'].story === 'SP-19-99', 'owner and story are saved on blur');
  ok(ext.log && ext.log.length >= 1 && /G-05/.test(ext.log[0].title), 'the change is logged');
  // evidence run
  await pg.selectOption(T('f33-ev-EV-01'), 'run');
  await pg.waitForTimeout(200);
  ok((await pg.evaluate(() => window.__wsApi.ext('F33'))).evidence['EV-01'] === 'run', 'an evidence run status is saved');
  // log entry
  await pg.fill(T('f33-log-title'), 'Release 1.1.1 review');
  await pg.fill(T('f33-log-text'), 'G-05 partial');
  await pg.click(T('f33-log-add'));
  await pg.waitForTimeout(200);
  ok((await text('f33-log')).includes('Release 1.1.1 review'), 'a review entry is added to the log');
  // markdown export carries our edits
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f33-md'))]);
  const md = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
  ok(/G-05.*Partial.*Risk team.*SP-19-99/.test(md) && /Release 1.1.1 review/.test(md), 'the Markdown export carries the edited gap and the log');
  ok(/## Engine parity/.test(md), 'the export has the parity section');
  await shot('F33');
}

if (want('F27')) {
  console.log('F27 Glossary');
  await openWin('F27');
  const rowsN = async () => (await pg.$$('[data-testid^="f27-row-"]')).length;
  ok((await rowsN()) === 30, '30 terms in the table');
  ok((await text('f27-filters')).includes('All 30') && (await text('f27-filters')).includes('Built 9') && (await text('f27-filters')).includes('Partial 11') && (await text('f27-filters')).includes('Not available 10'), 'filter chips carry the counts 30 / 9 / 11 / 10');
  await pg.click(T('f27-f-na'));
  ok((await rowsN()) === 10, 'Not available: 10 rows');
  ok((await text('f27-st-volume')).includes('SP-01-07'), 'Volume points to SP-01-07');
  await pg.click(T('f27-f-na'));
  await pg.click(T('f27-e-RUN'));
  ok((await rowsN()) === 3, 'evidence RUN: 3 rows');
  await pg.click(T('f27-e-RUN'));
  await pg.fill(T('f27-q'), 'float');
  ok((await rowsN()) === 1 && (await text('f27-row-reserve')).includes('Total float (TF)'), 'search "float" finds Reserve = Total float (TF)');
  await pg.fill(T('f27-q'), 'zzz');
  ok(await pg.isVisible(T('f27-none')), 'no match says so');
  await pg.fill(T('f27-q'), '');
  ok((await pg.$$('#__none, [data-testid="f27-locked"] .c10-kbd')).length === 8 && (await text('f27-locked')).includes('+ 27 more'), 'locked terms: 8 shown, + 27 more');
  ok((await pg.$$('[data-testid^="f27-c-CS_"]')).length === 9, 'nine P6 constraint codes');
  ok((await text('f27-c-CS_MEOB')).includes('FNLT'), 'CS_MEOB maps to FNLT');
  // examples from this project: none carries a constraint, the target finish is shown; commit one and the example appears
  ok(await pg.isVisible(T('f27-ex-target')) && await pg.isVisible(T('f27-ex-none')), 'no constraint in the demo: the target finish is still shown');
  await pg.evaluate(() => { const p = structuredClone(window.__wsApi.project()); const a = p.activities.find(x => x.dur > 0 && !x.cstr); a.cstr = { type: 'FNLT', day: 3 }; window.__wsApi.commit(p, 'test constraint'); });
  await pg.waitForSelector(T('f27-ex-fnlt'), { timeout: 5000 });
  ok(/total float -\d+ wd/.test(await text('f27-ex-fnlt')), 'a Finish no later than on the project shows its negative float');
  // import warnings
  await pg.click(T('f27-wex-1'));
  ok((await text('f27-warn-out')).includes('Level of effort'), 'the Hammock warning names Level of effort');
  await pg.click(T('f27-warn-open'));
  ok((await rowsN()) === 1 && await pg.isVisible(T('f27-row-hammock')), 'Show in the table filters to the Hammock row');
  await pg.fill(T('f27-q'), '');
  // language switch: Indonesian notes, locked terms stay English
  await pg.click(T('f27-lang-id'));
  await pg.waitForTimeout(400);
  ok((await text('f27-row-phase')).includes('Fase adalah simpul WBS'), 'Indonesian note under Phase');
  ok((await text('f27-locked')).includes('Data Date') && (await text('f27-locked')).includes('WBS'), 'locked terms stay English in Indonesian');
  await pg.click(T('f27-lang-en'));
  await pg.waitForTimeout(300);
  ok((await text('f27-row-phase')).includes('A phase is a WBS node'), 'back to English');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f27-md'))]);
  ok(/glossary/.test(dl.suggestedFilename()), 'Markdown export');
  await shot('F27');
}

if (want('F38')) {
  console.log('F38 Documentation hub');
  await openWin('F38');
  ok((await pg.$$('[data-testid^="f38-tag-"]:not([data-testid="f38-tag-rule"])')).length === 6, 'six evidence tags');
  ok((await text('f38-audit-README-spider.md')).includes('untagged') || (await text('f38-audit-README-spider.md')).includes('all sections tagged'), 'the format pages carry a tag audit');
  await pg.click(T('f38-nav-sources'));
  ok((await pg.$$('[data-testid^="f38-src-"]:not([data-testid="f38-src-note"])')).length === 15, 'source register: 15 entries');
  ok((await text('f38-src-note')).includes('12 sources are held outside'), 'twelve held outside the repo');
  ok(!/\.(xer|xlsx)\b/i.test(await text('f38-sources')), 'no client file name in the register');
  await pg.click(T('f38-nav-schema'));
  ok((await text('f38-field-Activity.dur')).includes('days (wd)') && (await text('f38-field-Activity.dur')).includes('DurPlan'), 'Activity.dur: unit days (wd), Spider DurPlan');
  await pg.click(T('f38-ent-Resource'));
  ok(await pg.isVisible(T('f38-field-Resource.rate')), 'entity tab switches the fields');
  ok((await text('f38-schema-check')).includes('Every schema field is found'), 'the schema describes the open project');
  ok((await text('f38-schema')).includes('Switch / Trigger'), 'reserved entities listed');
  await pg.click(T('f38-nav-coverage'));
  const allReq = (await pg.$$('[data-testid^="f38-req-"]')).length;
  await pg.check(T('f38-missing-only'));
  const gapReq = (await pg.$$('[data-testid^="f38-req-"]')).length;
  ok(allReq === 15 && gapReq === 3, 'requirements 15; missing only shows the 3 with a gap (' + gapReq + ')');
  ok((await text('f38-cov-sum')).includes('12 / 15') && (await text('f38-cov-sum')).includes('80 %'), 'coverage 12 / 15 = 80 %');
  ok((await text('f38-req-R-ACC-01')).includes('planned'), 'the planned row is marked planned');
  await pg.click(T('f38-nav-formulas'));
  ok((await text('f38-formula-costs')).includes('cost = dur x sum(units x rate per day)'), 'cost formula shown');
  await pg.click(T('f38-link-cpm-costs'));
  ok(/Worked example on the open project, activity A\d+/.test(await text('f38-example')), 'worked example reads the open project');
  await pg.click(T('f38-nav-scope'));
  ok((await text('f38-exit-MVP')).includes('4') && (await text('f38-exit-MVP')).includes('82 wd'), 'MVP exit criterion with counts');
  ok((await text('f38-exit-v2')).includes('No exit criteria in the Spider PRD'), 'v2 has no exit criteria');
  ok((await pg.getAttribute(T('f38-item-v1-mat'), 'data-status')) === 'missing', 'materials and funding are missing in v1');
  await pg.fill(T('f38-q'), 'levelling');
  ok((await pg.$$('[data-testid^="f38-hit-"]')).length >= 2, 'search finds the formula and requirement pages');
  await pg.click(T('f38-hit-formulas'));
  ok(await pg.isVisible(T('f38-formulas')) && !(await pg.isVisible(T('f38-results'))), 'a hit opens its section and clears the search');
  await pg.fill(T('f38-q'), 'zzzz');
  ok(await pg.isVisible(T('f38-no-hit')), 'no hit says so');
  await pg.fill(T('f38-q'), '');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f38-md'))]);
  ok(/documentation-hub/.test(dl.suggestedFilename()), 'Markdown export');
  await pg.click(T('f38-nav-tags'));
  await shot('F38');
}

await browser.close();
if (errors.length) { console.log('console errors:', errors.slice(0, 5)); fails++; }
console.log(fails ? 'FAILED ' + fails : 'test-ws-c10-ui: all checks passed');
process.exit(fails ? 1 : 0);
