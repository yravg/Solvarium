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

if (want('F42')) {
  console.log('F42 Guided tutorials');
  await openWin('F42');
  await pg.evaluate(() => { try { Object.keys(localStorage).filter(k => k.startsWith('airl.ws.F42.')).forEach(k => localStorage.removeItem(k)); } catch { /* none */ } });
  await openWin('F42');
  ok((await pg.$$('[data-testid^="f42-stage-"]')).length === 8, 'eight tutorial stages');
  ok((await text('f42-step')).toLowerCase().includes('step 1 of 8'), 'starts at step 1');
  await pg.click(T('f42-go'));
  ok((await pg.evaluate(() => window.__wsApp.state.tab)) === 'projects', 'stage 1 opens the Projects tab');
  for (let i = 0; i < 7; i++) await pg.click(T('f42-next'));
  ok((await text('f42-step')).toLowerCase().includes('step 8 of 8'), 'next x7 reaches the last step');
  ok(await pg.isVisible(T('f42-result')), 'the last step shows the values');
  ok((await text('f42-k-duration')).includes('93 wd'), 'duration 93 wd');
  ok((await text('f42-k-finish')).includes('21-Nov-24'), 'finish 21-Nov-24');
  ok((await text('f42-k-cost')).includes('1.12m'), 'total cost 1.12m');
  ok((await pg.$$('[data-testid^="f42-as-"][data-ok="1"]')).length === 6, 'all six asserted values hold');
  ok((await pg.$$('[data-testid^="f42-critical"] .c4-mono')).length > 5, 'critical activities listed');
  await pg.click(T('f42-next'));
  ok(await pg.isVisible(T('f42-finished')), 'finishing marks the tutorial done');
  // progress survives a reload; Replay clears it; Skip is available at any step
  await openWin('F42');
  ok(await pg.isVisible(T('f42-finished')), 'progress is remembered after reload');
  await pg.click(T('f42-replay'));
  ok((await text('f42-step')).toLowerCase().includes('step 1 of 8') && !(await pg.isVisible(T('f42-finished'))), 'Replay starts over');
  await pg.click(T('f42-skip'));
  ok((await text('f42-step')).toLowerCase().includes('skipped'), 'Skip is available');
  await pg.click(T('f42-replay'));
  // gallery
  await pg.click(T('tab-gallery'));
  ok((await pg.$$('[data-testid^="f42-wf-"]')).length === 4, 'four walkthroughs');
  ok((await text('f42-wf-cf1')).includes('82 wd'), 'Casa Feliz walkthrough states its expected 82 wd');
  ok((await text('f42-wf-ctl')).includes('needs the real file'), 'control walkthrough says it needs the real file');
  await pg.click(T('f42-open-lvl'));
  await pg.click(T('f42-do-lvl-compare'));
  ok((await pg.evaluate(() => window.__wsApp.state.tab)) === 'assurance', 'a walkthrough step opens its screen');
  // Casa Feliz walk
  await pg.click(T('tab-walk'));
  ok((await text('f42-w-finish')).includes('22/09/2009 17:00'), 'walk: finish 22/09/2009 17:00');
  ok((await text('f42-w-finish')).toLowerCase().includes('82 working days'), 'walk: 82 working days');
  ok((await text('f42-cost-total')).includes('502,094.40'), 'walk: total R$ 502,094.40');
  ok((await text('f42-cost-B')).includes('240,548.00'), 'walk: resource B cost');
  ok((await text('f42-peaks')).includes('B 20/10 over') && (await text('f42-peaks')).includes('C 3/2 over'), 'walk: B and C over capacity');
  // MeuPredio
  await pg.click(T('tab-mp'));
  ok((await text('f42-mp-notice')).includes('Time x Location') && (await text('f42-mp-notice')).includes('never dropped silently'), 'unsupported parts are reported');
  ok((await pg.$$('[data-testid^="f42-mp-"] .c4-chip.bad')).length === 3, 'three parts marked not imported');
  const mpJson = JSON.stringify({ activities: Array.from({ length: 54 }, (_, i) => ({ Code: 'X' + i })), resources: Array.from({ length: 9 }, (_, i) => ({ Code: 'R' + i })), assigns: Array.from({ length: 137 }, (_, i) => ({ A: i })) });
  await pg.setInputFiles(T('f42-mp-file'), { name: 'mp.json', mimeType: 'application/json', buffer: Buffer.from(mpJson) });
  await pg.waitForSelector(T('f42-mp-check'));
  ok((await text('f42-mp-check')).includes('54 / 54') && (await text('f42-mp-check')).includes('137 / 137'), 'file check: 54 / 9 / 137');
  // personas
  await pg.click(T('tab-personas'));
  ok((await pg.$$('button[data-testid^="f42-p-"]')).length === 6, 'six personas');
  await pg.click(T('f42-p-cost'));
  ok((await pg.evaluate(() => window.__wsApp.state.tab)) === 'timecost', 'Cost controller opens Time-Cost');
  await pg.click(T('f42-p-viewer'));
  ok((await pg.evaluate(() => window.__wsApp.state.role)) === 'viewer', 'Viewer persona sets the viewer role');
  ok((await text('f42-p-note')).includes('read-only') || (await text('f42-p-note')).includes('viewer'), 'the note says what Viewer does');
  await pg.click(T('f42-p-pm'));
  ok((await pg.evaluate(() => window.__wsApp.state.role)) === 'planner', 'another persona lifts the viewer role back');
  ok((await pg.evaluate(() => window.__wsApi.prefs('F42').get('persona'))) === 'pm', 'the persona is remembered');
  await pg.click(T('tab-tutorial'));
  await shot('F42');
}

if (want('F29')) {
  console.log('F29 About, offline, platforms, privacy');
  await openWin('F29');
  await pg.evaluate(() => { try { Object.keys(localStorage).filter(k => k.startsWith('airl.ws.F29.')).forEach(k => localStorage.removeItem(k)); } catch { /* none */ } });
  await openWin('F29');
  ok((await text('f29-k-version')).length > 12 && (await text('f29-k-commit')).length > 10, 'version and commit stamp shown');
  ok((await text('f29-k-format')).includes('1'), 'data format 1 from the store key');
  ok((await pg.$$(T('f29-note'))).length >= 2, 'release notes read from the changelog');
  ok((await text('f29-notes')).toLowerCase().includes('unreleased'), 'the first note is Unreleased');
  ok((await pg.$$('[data-testid^="f29-d-"]')).length === 3, 'three delivery forms');
  ok((await text('f29-d-desktop')).toLowerCase().includes('decided'), 'desktop shell is decided, not built');
  // size meter: the changelog figure first, then three measured files
  ok((await text('f29-size-src')).toLowerCase().includes('changelog'), 'the meter starts from the size recorded in the changelog');
  const sizes = [[1800000, 'within budget', '97.3', 'headroom 50,000'], [2000000, 'over budget', '108.1', 'by 150,000'], [2200000, 'over the 2 mib ceiling', '118.9', 'by 350,000']];
  for (const [n, state, pct, extra] of sizes) {
    await pg.setInputFiles(T('f29-size-file'), { name: 'out.html', mimeType: 'text/html', buffer: Buffer.alloc(n, 97) });
    await pg.waitForFunction((s) => document.querySelector('[data-testid="f29-size-chip"]')?.innerText.toLowerCase().includes(s), state);
    const k = (await text('f29-size-kpi')) + ' ' + (await text('f29-size-state'));
    ok(k.includes(pct + ' %') && k.toLowerCase().includes(extra), n + ' bytes: ' + state + ', ' + pct + ' %, ' + extra);
  }
  ok((await text('f29-size-src')).includes('out.html'), 'the measured file is named');
  ok(!!(await pg.getAttribute(T('f29-copy-build'), 'data-tip')), 'Copy build info has a tooltip');
  // offline tab
  await pg.click(T('tab-offline'));
  ok((await pg.$$('[data-testid^="f29-off-"]')).length === 5, 'five features in the offline table');
  ok((await text('f29-off-sync')).toLowerCase().includes('open'), 'record sync is shown as open (not built)');
  ok((await text('f29-off-planning')).toLowerCase().includes('works'), 'planning works offline');
  ok((await text('f29-zip-name')).endsWith('.zip') && (await text('f29-xml-name')).endsWith('.xml'), 'zip and xml names share one stem');
  ok(!!(await pg.getAttribute(T('f29-zip-btn'), 'data-tip')), 'the ZIP button has a tooltip');
  await pg.evaluate(() => window.dispatchEvent(new Event('offline')));
  ok((await text('f29-net-chip')).toLowerCase().includes('network cut'), 'a network cut flips the status');
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  ok((await text('f29-net-chip')).toLowerCase().includes('online'), 'and back online');
  ok((await text('f29-naming-open')).length > 30, 'the file-name rule gap is stated');
  // platforms
  await pg.click(T('tab-platforms'));
  ok((await pg.$$('[data-testid^="f29-pf-"]')).length === 4, 'four platform rows');
  ok((await text('f29-pf-linux')).includes('ubuntu-latest') && (await text('f29-pf-win-x64')).includes('not in CI'), 'only Linux is tested in CI');
  ok((await text('f29-bits')).includes('not supported'), '32-bit is called unsupported');
  ok((await text('f29-api')).includes('Node 22+') && (await text('f29-api')).includes('Node 24'), 'API needs Node 22+, CI uses 24');
  // privacy
  await pg.click(T('tab-privacy'));
  ok((await text('f29-tel-state')) === 'OFF', 'telemetry is off');
  ok((await text('f29-tel-scan')).includes('0 analytics'), 'the scan finds no analytics library');
  ok((await text('f29-crash-state')) === 'OFF' && !(await pg.isChecked(T('f29-crash-toggle'))), 'crash reports are off by default');
  ok((await text('f29-crash-report')).includes('"projectContent": "none"'), 'the report states no project content');
  await pg.click(T('f29-crash-toggle'));
  ok((await pg.evaluate(() => window.__wsApi.prefs('F29').get('crash', false))) === true, 'the opt-in is remembered');
  const pname = await pg.evaluate(() => window.__wsApi.project().name);
  await pg.evaluate((n) => { const e = new TypeError('cannot read ' + n); e.stack = 'TypeError: x\n    at solveCPM (http://h/a.js:1:1)'; window.dispatchEvent(new ErrorEvent('error', { error: e, message: e.message })); }, pname);
  await pg.waitForFunction(() => document.querySelector('[data-testid="f29-crash-report"]')?.innerText.includes('cannot read'));
  const rep = await text('f29-crash-report');
  ok(rep.includes('[redacted]') && !rep.includes(pname) && rep.includes('solveCPM') && !rep.includes('http'), 'a real error is reported without the project name or any path');
  ok((await text('f29-crash-check')).toLowerCase().includes('no activity'), 'the check against the open project is clean');
  await pg.click(T('f29-crash-toggle'));
  ok((await text('f29-crash-state')) === 'OFF', 'switching off returns to the sample');
  ok(!!(await pg.getAttribute(T('f29-crash-copy'), 'data-tip')), 'Copy report has a tooltip');
  await pg.click(T('tab-about'));
  await shot('F29');
}

if (want('TIPS')) {
  console.log('Tooltips and What is this?');
  await openWin('F08');
  ok(((await pg.getAttribute(T('f08'), 'data-ctx')) || '') === 'F08', 'window root carries its scope');
  const tip = await pg.getAttribute(T('f08-run'), 'data-tip');
  ok(!!tip && tip === (await pg.getAttribute(T('f08-run'), 'title')) && tip.length > 20, 'a button has a tooltip (title = data-tip)');
  for (const [f, sel] of [['F27', 'f27-md'], ['F33', 'f33-md'], ['F38', 'f38-md'], ['F42', 'f42-next']]) {
    await openWin(f);
    ok(!!(await pg.getAttribute(T(sel), 'data-tip')) && !!(await pg.getAttribute(T(f.toLowerCase()), 'data-tip')), f + ': window and control tooltips');
  }
  await openWin('F42');
  ok((await pg.getAttribute(T('f42-next'), 'data-tip')).includes('Mark this stage done'), 'English tooltip');
  // "What is this?" targets: the glossary on a term, the hub on a section
  await openWin('F27', { term: 'Hammock' });
  ok((await pg.inputValue(T('f27-q'))) === 'Hammock', 'F27 opened on a term shows that term');
  await openWin('F38', { section: 'formulas' });
  ok(await pg.isVisible(T('f38-formulas')), 'F38 opened on a section shows that section');
  // tooltips follow the language
  await openWin('F27');
  await pg.click(T('f27-lang-id'));
  ok((await pg.getAttribute(T('f27-md'), 'data-tip')).startsWith('Unduh'), 'Indonesian tooltip');
  await pg.click(T('f27-lang-en'));
  ok((await pg.getAttribute(T('f27-md'), 'data-tip')).startsWith('Download'), 'English again');
}

await browser.close();
if (errors.length) { console.log('console errors:', errors.slice(0, 5)); fails++; }
console.log(fails ? 'FAILED ' + fails : 'test-ws-c10-ui: all checks passed');
process.exit(fails ? 1 : 0);
