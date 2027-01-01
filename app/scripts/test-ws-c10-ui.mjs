// UI smoke for the c10 windows (F08 F27 F29 F33 F37 F38 F42 F47) through the dev harness (workspace/dev/harness.tsx) or, once the Project Window has
// landed, the real host. Nothing here needs client data: the golden set is the synthetic House A stand-in built by src/workspace/logic/goldenSet.js.
//
// Usage: UI_URL=http://localhost:33120 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c10-ui.mjs      (npx vite --port 33120 first)
import { chromium } from 'playwright';
import { goldenText } from '../src/workspace/logic/goldenSet.ts';

const BASE = process.env.UI_URL || 'http://localhost:33120';
const SHOTS = process.env.SHOT_DIR || '';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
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
  ok((await text('f08-status-AT-W02')).includes('PASS'), 'AT-W02 passes on the stakeholder matrix, no fixture needed');
  ok((await pg.$$('[data-testid^="f08-row-"]')).length === 119, 'the register lists AT-001..AT-110 and the workflow, engine and 003b rows (119)');
  ok((await text('f08-status-AT-100')).toLowerCase().includes('not automated'), 'an id with no test shows not yet automated, never a pass');
  ok((await text('f08-status-AT-006')).includes('SKIP'), 'a row covered by a test script waits for npm run test:acceptance in the browser');
  ok(await num('f08-todo') > 80, 'the not-yet-automated counter is shown (' + await num('f08-todo') + ')');
  ok((await text('f08-status-AT-027')).includes('RETIRED'), 'AT-027 is the retired seed');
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
  await pg.click(T('f08-row-AT-W02'));
  await pg.click(T('f08-retire'));
  const ext = await pg.evaluate(() => window.__wsApi.ext('F08'));
  ok(ext && ext.retired && ext.retired['AT-W02'] != null, 'retiring a test is saved in project.ext.F08');
  await pg.waitForTimeout(600);
  ok((await text('f08-status-AT-W02')).includes('RETIRED'), 'the row shows RETIRED');
  await pg.click(T('f08-restore'));
  const ext2 = await pg.evaluate(() => window.__wsApi.ext('F08'));
  ok(!(ext2 && ext2.retired && ext2.retired['AT-W02'] != null), 'restore clears it');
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
  ok((await text('f42-k-finish')).includes('20-Nov-24'), 'finish 20-Nov-24 (the last working day)');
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
  ok((await pg.$$('[data-testid^="f42-wf-"]')).length === 15, 'fifteen walkthroughs');
  ok((await text('f42-wf-cf1')).includes('82 wd'), 'House A walkthrough states its expected 82 wd');
  ok((await text('f42-wf-ctl')).includes('Sample'), 'control walkthrough offers a sample dataset (I-07: no real file needed)');
  await pg.click(T('f42-open-lvl'));
  await pg.click(T('f42-do-lvl-compare'));
  ok((await pg.evaluate(() => window.__wsApp.state.tab)) === 'assurance', 'a walkthrough step opens its screen');
  // House A walk
  await pg.click(T('tab-walk'));
  ok((await text('f42-w-finish')).includes('22/09/2009 17:00'), 'walk: finish 22/09/2009 17:00');
  ok((await text('f42-w-finish')).toLowerCase().includes('82 working days'), 'walk: 82 working days');
  ok((await text('f42-cost-total')).includes('502,094.40'), 'walk: total R$ 502,094.40');
  ok((await text('f42-cost-B')).includes('240,548.00'), 'walk: resource B cost');
  ok((await text('f42-peaks')).includes('B 20/10 over') && (await text('f42-peaks')).includes('C 3/2 over'), 'walk: B and C over capacity');
  // FinMat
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
  const sizes = [
    [2_000_000, 'within budget', '50', 'headroom 2,000,000'],
    [4_120_000, 'over budget', '103', 'by 120,000'],
    [4_400_000, 'over the 4 mib ceiling', '110', 'by 400,000'],
  ];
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
  await pg.waitForFunction(() => document.querySelector('[data-testid="f29-net-chip"]')?.textContent.toLowerCase().includes('network cut'));
  ok((await text('f29-net-chip')).toLowerCase().includes('network cut'), 'a network cut flips the status');
  await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f29-net-chip"]')?.textContent.toLowerCase().includes('online'));
  ok((await text('f29-net-chip')).toLowerCase().includes('online'), 'and back online');
  ok((await text('f29-naming-open')).length > 30, 'the file-name rule gap is stated');
  // platforms
  await pg.click(T('tab-platforms'));
  ok((await pg.$$('[data-testid^="f29-pf-"]')).length === 4, 'four platform rows');
  ok((await text('f29-pf-linux')).includes('tested in CI') && (await text('f29-pf-win-arm64')).includes('not in CI'), 'Windows ARM64 is the platform not tested in CI');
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
  await pg.waitForFunction(() => document.querySelector('[data-testid="f29-crash-report"]')?.innerText.includes('[redacted]'));
  const rep = await text('f29-crash-report');
  ok(rep.includes('[redacted]') && !rep.includes(pname) && rep.includes('solveCPM') && !rep.includes('http'), 'a real error is reported without the project name or any path');
  ok((await text('f29-crash-check')).toLowerCase().includes('no activity'), 'the check against the open project is clean');
  await pg.click(T('f29-crash-toggle'));
  ok((await text('f29-crash-state')) === 'OFF', 'switching off returns to the sample');
  ok(!!(await pg.getAttribute(T('f29-crash-copy'), 'data-tip')), 'Copy report has a tooltip');
  await pg.click(T('tab-about'));
  await shot('F29');
}

if (want('F29')) {
  console.log('F29 usage counters, healthz');
  await openWin('F29');
  ok((await pg.$$('[data-testid="f29-health"]')).length === 1 && (await text('f29-health')).length > 5, 'the /healthz line is shown');
  ok((await text('f29-checklist')).includes('RELEASE.md'), 'the release checklist pointer is shown');
  await pg.click(T('tab-privacy'));
  await pg.evaluate(() => window.__wsApp.setState({ role: 'planner' }));
  ok(await pg.locator(T('f29-usage-toggle')).isDisabled(), 'the usage counters toggle is the owner only: disabled for a planner');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' }));
  ok(await pg.locator(T('f29-usage-toggle') + ':enabled').waitFor({ timeout: 5000 }).then(() => true, () => false), 'enabled for the admin');
  ok(!(await pg.$(T('f29-usage-counters'))), 'counters are hidden until switched on');
  await pg.click(T('f29-usage-toggle')); await pg.waitForTimeout(500);
  ok((await pg.$$('[data-testid^="f29-u-"]')).length === 4, 'four counters: API calls, saves, schedule runs, agent requests');
  ok((await text('f29-u-api-call')).includes('—') && (await text('f29-usage-source')).toLowerCase().includes('browser'), 'without a server the API calls are n/a and the rest is counted from this browser');
  ok((await pg.evaluate(() => window.__wsApi.prefs('F29').get('usage', false))) === true, 'the switch is remembered');
  await pg.click(T('f29-usage-toggle'));
  ok(!(await pg.$(T('f29-usage-counters'))), 'switching off hides them again');
}

if (want('F37')) {
  console.log('F37 Plans, limits and editions');
  await openWin('F37');
  // the local build: the Free rules are shown, but nothing is enforced and no banner claims a project is read-only
  ok((await text('f37-enforced')).toLowerCase().includes('not enforced'), 'the local build says its limits are not enforced');
  ok(!(await pg.$(T('f37-ro-banner'))), 'no read-only banner while nothing is enforced');
  // a Free account with three projects, the way the store reports it when it enforces F46
  await pg.evaluate(() => {
    const row = (id, code, name, n) => ({ id, code, name, kind: 'my', archived_at: null, cutoffs: [{ id: id * 10, cutoff_date: '2026-09-01', activity_count: n }] });
    const app = window.__wsApp;
    app.projApi.planStatus = () => ({ plan: { tier: 'free', activeLimit: 2, archivesPerWeek: 2 }, tz: null, used: 3, limit: 2, free: 0, readOnlyIds: [3], pendingIds: [], enforced: true });
    app.projApi.audit = () => [{ at: '2026-10-01T14:12:41Z', user: 'SM', action: 'save', subject: 'MP-98', result: 'refuse', message: 'FinMat is read-only' }, { at: '2026-10-01T14:13:00Z', user: 'SM', action: 'import', subject: 'X', result: 'allow', message: 'slot 1 of 2' }, { at: '2026-10-01T14:14:03Z', user: 'SM', action: 'import', subject: 'Y', result: 'refuse', message: 'Free plan: 2 active projects.' }];
    app.setState({ projRows: [row(1, 'DEMO-RIV', 'Riverside Depot', 30), row(2, 'CF-S1', 'House A', 31), row(3, 'MP-98', 'FinMat', 98)] });
  });
  await pg.click(T('tab-downgrade')); await pg.click(T('tab-plans'));
  ok((await text('f37-price-free')) === '0 USD' && (await text('f37-price-pro')) === '29 USD / month', 'Free is 0 USD, Pro 29 USD / month');
  ok((await text('f37-plan-pro')).toLowerCase().includes('can be bought') && (await text('f37-tier-pro')).includes('enforced by the store and the server'), 'Pro is purchasable and its limits are enforced');
  ok((await text('f37-price-team')).toLowerCase() === 'not available' && (await text('f37-plan-team')).toLowerCase().includes('not buyable'), 'Team is not available and not buyable');
  ok((await text('f37-plan-academic')).toLowerCase().includes('not built') && (await text('f37-plan-academic')).includes('200'), 'Academic is a reference card: 200 activities, not built');
  ok((await text('f37-plan-free')).toLowerCase().includes('current'), 'Free is the current plan');
  const cap = (await text('f37-cap-free')).toLowerCase();
  ok(cap.includes('2 of 2 active projects') && cap.includes('unit: projects') && cap.includes('1 blocked'), 'cap statement: 2 of 2 active projects, unit projects, 1 blocked');
  ok((await text('f37-dec-free_counts_projects')).includes('decided') && (await text('f37-dec-cap_40_or_200')).includes('pending'), 'owner decision record: one decided, the cap question pending');
  const banner = await text('f37-ro-banner');
  ok(banner.includes('plan limit reached') && banner.includes('FinMat') && banner.includes('Nothing was deleted'), 'the banner names the read-only project and says nothing was deleted');
  ok((await text('f37-proj-1')).includes('active 1 of 2') && (await text('f37-proj-2')).includes('active 2 of 2'), 'projects 1 and 2 hold the slots');
  ok((await text('f37-proj-3')).includes('read-only: limit') && (await text('f37-proj-3')).includes('98'), 'FinMat (98 activities) is read-only: limit');
  ok((await pg.$$(T('f37-proj-table') + ' tbody tr')).length === 3, 'one row per project');
  const projectRows = await pg.evaluate(() => window.__wsApp.state.projRows);
  await pg.evaluate(rows => window.__wsApp.setState({ projRows: rows }), [
    ...projectRows,
    ...Array.from({ length: 18 }, (_, index) => ({
      id: index + 4, code: 'QA-' + (index + 4), name: 'Fixture project ' + (index + 4),
      kind: 'my', archived_at: null, cutoffs: [],
    })),
  ]);
  await pg.click(T('tab-downgrade'));
  ok((await num('f37-k-stay')) === 20 && (await num('f37-k-ro')) === 1 && (await num('f37-k-del')) === 0, 'downgrade with 21 projects: 20 stay, 1 read-only, 0 deleted');
  await pg.fill(T('f37-down-n'), '23');
  ok((await num('f37-k-stay')) === 20 && (await num('f37-k-ro')) === 3 && (await num('f37-k-del')) === 0, 'with 23 projects: 20 stay, 3 read-only, still 0 deleted');
  await pg.fill(T('f37-down-n'), '1');
  ok((await num('f37-k-stay')) === 20 && (await num('f37-k-ro')) === 1, 'asking for 1 never shrinks the real list: still 20 stay, 1 read-only');
  await pg.evaluate(rows => window.__wsApp.setState({ projRows: rows }), projectRows);
  // FinMat-size what-if
  ok((await text('f37-wi-result')).toLowerCase().includes('opens editable') && (await text('f37-wi-result')).toLowerCase().includes('no activity cap'), 'no cap: opens editable');
  await pg.click(T('f37-wi-cap') + ' >> text=40');
  const w40 = (await text('f37-wi-result')).toLowerCase();
  ok(w40.includes('opens read-only') && w40.includes('58 over') && w40.includes('number 41'), 'cap 40: 98 opens read-only, 58 over, activity 41 is the first blocked');
  await pg.click(T('f37-wi-cap') + ' >> text=200');
  ok((await text('f37-wi-result')).toLowerCase().includes('opens editable') && (await text('f37-wi-result')).toLowerCase().includes('it fits'), 'cap 200: 98 opens editable');
  await pg.fill(T('f37-wi-n'), '41'); await pg.click(T('f37-wi-cap') + ' >> text=40');
  ok((await text('f37-wi-result')).toLowerCase().includes('1 over'), '41 under a cap of 40: 1 over');
  ok((await text('f37-wi-note')).toLowerCase().includes('no activity cap is built'), 'the what-if says no activity cap is built');
  // refusals: the real decide() on this account
  await pg.click(T('tab-refusals'));
  ok((await pg.$$(T('f37-code-table') + ' tbody tr')).length === 8, 'eight refusal codes');
  ok((await text('f37-code-limit')).includes('402') && (await text('f37-code-not_found')).includes('404') && (await text('f37-code-already_archived')).includes('409'), 'status codes: 402, 404, 409');
  await pg.click(T('f37-dry-btn'));
  const no = await text('f37-dry-result');
  ok(no.includes('entitlement_limit') && no.includes('HTTP 402') && no.includes('Free plan: 2 active projects. Archive one'), 'a new project at the limit: refused, entitlement_limit, HTTP 402, the real message');
  await pg.fill(T('f37-dry-code'), 'DEMO-RIV'); await pg.click(T('f37-dry-btn'));
  ok((await text('f37-dry-result')).includes('New revision of Riverside Depot') && (await text('f37-dry-result')).includes('no slot used'), 'the code of an existing project is a revision: allowed, no slot used');
  ok((await pg.$$(T('f37-audit-row'))).length === 2, 'the audit trail lists the two refusals and leaves out the allowed row');
  ok((await pg.innerText(T('f37-audit-table') + ' tbody tr:first-child')).includes('Free plan: 2 active projects.'), 'newest refusal first');
  // viewer and editions
  await pg.click(T('tab-viewer'));
  ok((await text('f37-v-save')).includes('403') && (await text('f37-v-edit')).includes('403') && (await text('f37-v-print')).includes('Print'), 'a viewer prints, but edit and save are refused with 403');
  ok((await text('f37-role')).toLowerCase().includes('role'), 'your own role is shown');
  ok((await pg.$$('[data-testid^="f37-ed-"]')).length === 8, 'seven capability rows (I-09 added bim) and the note');
  ok((await text('f37-ed-optimisation')).replace(/[^✓–]/g, '') === '✓–––', 'optimisation is Pro only');
  ok((await text('f37-ed-exchange')).replace(/[^✓–]/g, '') === '✓✓✓✓', 'file exchange is in every edition');
  ok((await text('f37-ed-note')).includes('decision D4'), 'the matrix is reference only: no flags are shipped');
  // tooltips
  ok(!!(await pg.getAttribute(T('f37'), 'data-tip')), 'the window has a tooltip');
  await pg.click(T('tab-plans'));
  ok(!!(await pg.getAttribute(T('f37-copy'), 'data-tip')) && !!(await pg.getAttribute(T('f37-go-projects'), 'data-tip')), 'Copy and Archive-a-project have tooltips');
  await pg.click(T('tab-refusals'));
  ok(!!(await pg.getAttribute(T('f37-dry-btn'), 'data-tip')), 'Check import has a tooltip');
  await pg.click(T('tab-plans'));
  await shot('F37');
}

if (want('F37')) {
  console.log('F37 tier table');
  await openWin('F37');
  const tierIds = await pg.getByTestId('f37-tier-table').locator('tbody tr').evaluateAll(rows => rows.map(row => row.getAttribute('data-testid')));
  ok(tierIds.join() === 'f37-tier-free,f37-tier-plus,f37-tier-pro,f37-tier-team,f37-tier-academic', 'the tier table lists Free, Plus, Pro, Team and Academic');
  ok((await text('f37-tier-academic')).toLowerCase().includes('not enforced') && (await text('f37-tier-academic')).includes('200'), 'Academic: 200 activities, reference only, not enforced');
  ok((await text('f37-tier-free')).includes('enforced'), 'Free is enforced by the store and the server');
}

if (want('F38')) {
  console.log('F38 print');
  await openWin('F38');
  ok(await pg.isVisible(T('f38-print')), 'the Print / PDF button is there');
  await pg.evaluate(() => { window.__printed = null; window.open = () => ({ document: { write: (h) => { window.__printed = h; }, close() {} }, focus() {}, print() { window.__printedCalled = true; } }); });
  await pg.click(T('f38-print'));
  ok((await pg.evaluate(() => window.__printed || '')).includes('documentation hub') && await pg.evaluate(() => !!window.__printedCalled), 'Print opens the hub as a page and calls print');
}

if (want('F47')) {
  console.log('F47 Report templates, period grids, print preview and page setup');
  await openWin('F47');
  const low = async (sel) => (await text(sel)).toLowerCase();
  const download = async (sel) => { const [d] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }), pg.click(T(sel))]); return d.suggestedFilename(); };
  // the report: the starter on screen is weekly cost by phase over the whole plan
  ok((await text('f47-periods')) === '19 weekly periods', '15-Jul-24 to 21-Nov-24: "19 weekly periods"');
  ok((await text('f47-grand-total')) === '222,870', 'grand total 222,870 (the resource cost of the Riverside demo)');
  ok((await pg.$$('[data-testid^="f47-group-"]')).length === 6, 'six phase groups');
  await pg.selectOption(T('f47-unit'), 'month');
  ok((await text('f47-periods')) === '5 monthly periods' && (await text('f47-grand-total')) === '222,870', 'month grid: 5 monthly periods, the same total');
  await pg.selectOption(T('f47-object'), 'resources'); await pg.selectOption(T('f47-group'), 'none');
  const rt = await text('f47-table');
  ok(rt.includes('92,620') && rt.includes('30,600') && rt.includes('23,800') && rt.includes('37,960') && rt.includes('18,360') && rt.includes('19,530'), 'resources: LAB 92,620, EXC 30,600, PIL 23,800, CRP 37,960, STL 18,360, MEP 19,530');
  await pg.check(T('f47-ck-budget')); await pg.check(T('f47-ck-pct')); await pg.check(T('f47-ck-cumulative'));
  const rh = await low('f47-table');
  ok(rh.includes('budget') && rh.includes('% of grand total'), 'budget and percent columns appear');
  ok((await text('f47-grand')).includes('222,870') && (await text('f47-grand')).includes('100.0%'), 'cumulative: the last period and the total agree, 100.0 % of itself');
  await pg.uncheck(T('f47-ck-budget')); await pg.uncheck(T('f47-ck-pct')); await pg.uncheck(T('f47-ck-cumulative'));
  await pg.selectOption(T('f47-measure'), 'hours');
  ok(!(await text('f47-grand-total')).includes('222,870'), 'the hours measure is not the cost');
  await pg.selectOption(T('f47-measure'), 'cost');
  await pg.fill(T('f47-end'), '2024-07-01');
  ok((await low('f47-err')).includes('before the start date') && (await low('f47-periods')).includes('before the start date'), 'an end before the start is refused in words');
  await pg.fill(T('f47-end'), '2024-11-21');
  await pg.selectOption(T('f47-unit'), 'custom'); await pg.fill(T('f47-custom'), '2024-08-01, 2024-10-01'); await pg.press(T('f47-custom'), 'Tab');
  ok((await text('f47-periods')) === '3 custom periods', 'custom boundaries: 3 periods');
  await pg.selectOption(T('f47-unit'), 'week');
  ok((await download('f47-xlsx')).endsWith('.xlsx') && (await download('f47-csv')).endsWith('.csv'), 'XLSX and CSV downloads');
  // 2D report
  await pg.click(T('tab-pivot'));
  ok((await low('f47-pv-title')) === 'resource x month, cell resource cost', '2D report: resource x month, cell resource cost');
  ok((await text('f47-pv-grand')).includes('222,870') && (await text('f47-pv-row-LAB')).includes('92,620'), '2D grand total 222,870, LAB 92,620');
  await pg.selectOption(T('f47-rowby'), 'wbs');
  ok((await pg.$$('[data-testid^="f47-pv-row-"]')).length === 6 && (await text('f47-pv-grand')).includes('222,870'), 'aggregate over structure level 1: six rows, same total');
  ok((await download('f47-pv-xlsx')).endsWith('.xlsx'), '2D XLSX download');
  // statistics and overload
  await pg.click(T('tab-stats'));
  ok((await low('f47-st-activities')).includes('30') && (await low('f47-st-activities')).includes('28 working, 2 milestones'), '30 activities, 28 working, 2 milestones');
  ok((await text('f47-st-projwd')).includes('93') && (await text('f47-st-longest')).includes('10 wd') && (await text('f47-st-longest')).includes('A14'), '93 working days, longest 10 wd (A14)');
  ok((await text('f47-band-zero')).includes('15') && (await text('f47-band-1_5')).includes('7') && (await text('f47-band-6_10')).includes('2') && (await text('f47-band-11_20')).includes('4') && (await text('f47-band-over20')).includes('2'), 'float distribution 15 / 7 / 2 / 4 / 2');
  const dcmaScore = await num('f47-st-dcma');
  ok(dcmaScore === 90, 'DCMA health 90 for the current scored set, observed ' + dcmaScore);
  ok((await text('f47-ov-resdays')).includes('29') && (await text('f47-ov-windows')).includes('10') && (await text('f47-ov-worst')).includes('3'), '29 resource-days overloaded in 10 windows, the worst short by 3');
  const firstOverload = pg.getByTestId('f47-ov-0').locator('td');
  const assignments = (await firstOverload.last().innerText()).split(', ').map(item => item.split(' ')[0]);
  ok(await firstOverload.first().innerText() === 'Excavators' && assignments.join() === 'A4,A5,A6', 'the first window names Excavators and activities A4, A5, A6');
  // print preview
  await pg.click(T('tab-print'));
  ok((await text('f47-geom')).includes('1587 x 1122') && (await low('f47-pg-of')) === '1 of 1', 'A3 landscape: sheet 1587 x 1122, 1 of 1');
  ok((await pg.innerHTML(T('f47-preview'))).includes('Milestone'), 'the legend is on the only page');
  await pg.selectOption(T('f47-paper'), 'A4'); await pg.click(T('f47-orient-portrait'));
  ok((await text('f47-geom')).includes('793 x 1122') && (await low('f47-pg-of')) === '1 of 2', 'A4 portrait: sheet 793 x 1122, 1 of 2');
  ok(!(await pg.innerHTML(T('f47-preview'))).includes('Milestone') && (await pg.innerHTML(T('f47-preview'))).includes('Page 1 of 2'), 'page 1: no legend, footer "Page 1 of 2"');
  await pg.click(T('f47-pg-next'));
  ok((await low('f47-pg-of')) === '2 of 2' && (await pg.innerHTML(T('f47-preview'))).includes('Milestone') && (await pg.innerHTML(T('f47-preview'))).includes('Page 2 of 2'), 'page 2 of 2: legend on the last page, footer "Page 2 of 2"');
  ok((await pg.$eval(T('f47-pg-next'), e => e.disabled)) === true, 'Next is disabled on the last page');
  ok((await pg.innerHTML(T('f47-preview'))).includes('Riverside'), 'header token {project} expands to the project name');
  await pg.fill(T('f47-hdr-center'), 'CONFIDENTIAL');
  ok((await pg.innerHTML(T('f47-preview'))).includes('>CONFIDENTIAL<'), 'a typed header text is in the page');
  await pg.click(T('f47-fit-pages')); await pg.fill(T('f47-fit-n'), '1');
  ok((await low('f47-pg-of')) === '1 of 1', 'fit to 1 page wide: 1 of 1');
  await pg.click(T('f47-fit-actual'));
  await pg.fill(T('f47-mg-top'), '40');
  ok((await pg.$$eval(T('f47-preview') + ' .pg', els => els[0].style.padding)).startsWith('40mm'), 'margins in mm are the padding of the sheet');
  await pg.fill(T('f47-mg-top'), '10');
  await pg.selectOption(T('f47-paper'), 'Letter');
  ok((await text('f47-geom')).includes('816 x 1056'), 'Letter portrait: 816 x 1056');
  await pg.selectOption(T('f47-paper'), 'A1'); await pg.click(T('f47-orient-landscape'));
  ok((await text('f47-geom')).includes('3178 x 2245'), 'A1 landscape: 3178 x 2245');
  await pg.selectOption(T('f47-zoom'), '100');
  ok(((await pg.getAttribute(T('f47-preview') + ' > div > div', 'style')) || '').includes('scale(1)'), 'zoom 100 %');
  await pg.selectOption(T('f47-paper'), 'A3'); await pg.selectOption(T('f47-zoom'), '50');
  const svgName = await download('f47-svg');
  ok(/^gantt-page-1-of-\d+\.svg$/.test(svgName), 'SVG export of the page: ' + svgName);
  await pg.click(T('f47-print'));
  ok((await text('f47-print-sent')).includes('page'), 'Print builds the document and opens the print dialog');
  // availability and aggregate reports (RPT-001/002)
  for (const tb of ['avail', 'aggregate']) {
    await pg.click(T('tab-' + tb));
    await pg.waitForSelector(T('f47-ur-table'), { timeout: 10000 });
    ok((await pg.$$(T('f47-ur-table') + ' tbody tr')).length >= 3 && (await text('f47-ur-periods')).length > 0, tb + ' tab lists resource rows and a period count');
  }
  await pg.selectOption(T('f47-ur-unit'), 'month');
  ok((await text('f47-ur-periods')).length > 0, 'the period grid follows the unit select');
  // templates
  await pg.click(T('tab-templates'));
  ok(await num('f47-count-report') === 10 && await num('f47-count-variance') === 2 && await num('f47-count-eva') === 2 && await num('f47-count-print') === 3, 'View > Templates: Report 10, Variance 2, EVA 2, Print 3');
  ok((await low('f47-manage')).includes('manage templates') && (await low('f47-counts')).includes('stored with the project'), '"Manage templates..." and "Stored with the project"');
  const packNames = await pg.locator(T('f47-pack') + ' .c4-chip').allTextContents();
  ok(packNames.length === 17 && new Set(packNames).size === 17
    && packNames.includes('Schedule Health (DCMA 14)')
    && packNames.includes('Update Movement & Float')
    && packNames.includes('Logic Exceptions by WBS & Period')
    && packNames.includes('Upcoming Resource Capacity')
    && packNames.includes('Pre/Post Mitigation Comparison'), 'the built-in pack has 17 distinct reports, including schedule health and the four planning reports');
  ok((await low('f47-res-source')) === 'generic epci' && (await text('f47-res-name')) === 'Generic EPCI', 'nothing saved: Generic EPCI applies');
  ok((await pg.$$eval('[data-testid^="f47-remove-starter"]', e => e.length)) === 0, 'built-ins have no Remove');
  ok((await pg.$eval('[data-testid="f47-use-starter:variance:finish_by_phase"]', e => e.disabled)) === true && (await low('f47-tpl-starter:variance:finish_by_phase')).includes('needs a second revision'), 'a variance template is listed, blocked: needs a second revision');
  ok((await low('f47-tpl-starter:eva:earned_value_by_month')).includes('needs cost and progress'), 'an EVA template is listed, blocked: needs cost and progress');
  await pg.click(T('f47-dup-starter:print:gantt_a3'));
  ok((await text('f47-count-print')).includes('4') && (await low('f47-list-print')).includes('copy of gantt a3 landscape'), 'duplicating a built-in adds an editable copy');
  await pg.click(T('f47-use-starter:print:schedule_a4'));
  ok((await text('f47-geom')).includes('793 x 1122') && (await pg.inputValue(T('f47-hdr-center'))) === 'Schedule report', 'Use loads the A4 portrait DWTS layout into the print setup');
  // save a recipient template from the report tab, then resolve
  await pg.click(T('tab-report'));
  await pg.fill(T('f47-name'), 'Weekly for Acme'); await pg.selectOption(T('f47-scope'), 'recipient');
  await pg.click(T('f47-save'));
  ok((await low('f47-msg')).includes('recipient'), 'a recipient template needs a recipient');
  await pg.fill(T('f47-recipient'), 'Acme'); await pg.click(T('f47-save-cur'));
  ok((await text('f47-msg')).includes('current document') && (await text('f47-current')).includes('Weekly for Acme'), 'saved and made the current document');
  const stored = await pg.evaluate(() => window.__wsApi.ext('F47'));
  ok(stored && stored.templates.length === 2 && stored.current && stored.current.kind === 'report', 'stored with the project (ext.F47): two templates, a current document');
  await pg.click(T('tab-templates'));
  ok(await num('f47-count-report') === 11, 'Report count 11');
  await pg.fill(T('f47-res-recipient'), 'Acme');
  ok((await low('f47-res-source')) === 'recipient template' && (await text('f47-res-name')) === 'Weekly for Acme', 'recipient Acme: the recipient template wins');
  await pg.fill(T('f47-res-recipient'), 'Other');
  ok((await low('f47-res-source')) === 'generic epci', 'another recipient: back to Generic EPCI');
  const rm = await pg.getAttribute('[data-testid^="f47-remove-report"]', 'data-testid');
  await pg.click('[data-testid="' + rm + '"]');
  ok(await num('f47-count-report') === 10 && (await low('f47-current')).includes('no current'), 'Remove: back to 10, no current document');
  // commands
  await pg.click(T('tab-commands'));
  ok((await low('f47-cmd-total')) === '127 commands', '127 report and trend commands');
  ok((await text('f47-cmd-spending')).includes('50') && (await text('f47-cmd-eva')).includes('19') && (await text('f47-cmd-sp_trend')).includes('24') && (await text('f47-cmd-mc_variance')).includes('34'), 'spending 50, EVA 19, SP trend 24, MC and variance trend 34');
  ok((await text('f47-cmd-spending')).toLowerCase().includes('generic table engine') && (await text('f47-cmd-eva')).toLowerCase().includes('not built'), 'only spending runs on the generic engine; the rest says not built');
  // viewer: read and export, no saving
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.click(T('tab-report'));
  ok((await pg.$eval(T('f47-save'), e => e.disabled)) === true && (await low('f47-ro')).includes('viewer'), 'a viewer cannot save templates');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' }));
  // tooltips and scope
  ok(!!(await pg.getAttribute(T('f47'), 'data-tip')) && (await pg.getAttribute(T('f47'), 'data-ctx')) === 'F47', 'the window has a tooltip and its scope');
  ok(!!(await pg.getAttribute(T('f47-xlsx'), 'data-tip')) && !!(await pg.getAttribute(T('f47-unit'), 'data-tip')) && !!(await pg.getAttribute(T('f47-ck-budget') + ' >> xpath=../..', 'data-tip')), 'buttons, selects and checkboxes have tooltips');
  await pg.click(T('tab-print'));
  ok((await pg.getAttribute(T('f47-print'), 'data-tip')).includes('Ctrl+P'), 'Print shows its shortcut');
  await pg.click(T('tab-report'));
  await shot('F47');
}

if (want('TIPS')) {
  console.log('Tooltips and What is this?');
  await openWin('F08');
  ok(((await pg.getAttribute(T('f08'), 'data-ctx')) || '') === 'F08', 'window root carries its scope');
  const tip = await pg.getAttribute(T('f08-run'), 'data-tip');
  ok(!!tip && tip === (await pg.getAttribute(T('f08-run'), 'title')) && tip.length > 20, 'a button has a tooltip (title = data-tip)');
  for (const [f, sel] of [['F27', 'f27-md'], ['F33', 'f33-md'], ['F38', 'f38-md'], ['F42', 'f42-next'], ['F47', 'f47-xlsx']]) {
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
  await pg.waitForFunction(() => document.querySelector('[data-testid="f27-md"]')?.getAttribute('data-tip')?.startsWith('Unduh'));
  ok((await pg.getAttribute(T('f27-md'), 'data-tip')).startsWith('Unduh'), 'Indonesian tooltip');
  await pg.click(T('f27-lang-en'));
  ok((await pg.getAttribute(T('f27-md'), 'data-tip')).startsWith('Download'), 'English again');
}

if (want('F47')) {
  console.log('F47 variance and EVA run, logo');
  const low = async (sel) => (await text(sel)).toLowerCase();
  await openWin('F47', { tab: 'templates' });
  ok(!(await pg.locator(T('f47-use-starter:variance:finish_by_phase')).isDisabled()) || (await low('f47-tpl-starter:variance:finish_by_phase')).includes('needs a second revision'), 'a variance template is listed, and says it needs a second revision when there is none');
  await pg.click(T('tab-vrun')); await pg.waitForTimeout(300);
  ok(await pg.isVisible(T('f47-vrun')), 'the Variance and EVA tab opens');
  await pg.selectOption(T('f47-vrun-tpl'), 'starter:eva:spi_cpi_by_phase'); await pg.waitForTimeout(300);
  ok((await pg.$(T('f47-vrun-table'))) || (await pg.$(T('f47-vrun-reason'))), 'the EVA template runs, or says what it needs');
  // a progressed project: the SPI / CPI template runs
  await pg.evaluate(() => { const p = JSON.parse(JSON.stringify(window.__wsApi.project())); p.activities[1].status = 'Complete'; window.__wsApi.commit(p, 'progress'); });
  await pg.waitForTimeout(500);
  await pg.selectOption(T('f47-vrun-tpl'), 'starter:eva:earned_value_by_month'); await pg.waitForTimeout(300);
  ok(await pg.isVisible(T('f47-vrun-table')) && (await text('f47-vrun-table')).includes('2024-'), 'with cost and progress the monthly earned value template runs');
  await pg.click(T('tab-print')); await pg.waitForTimeout(200);
  ok(await pg.isVisible(T('f47-logo')), 'the logo control is in the print setup');
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  await pg.setInputFiles(T('f47-logo-file'), { name: 'logo.png', mimeType: 'image/png', buffer: PNG }); await pg.waitForTimeout(400);
  ok(await pg.isVisible(T('f47-logo-img')), 'a chosen logo is shown');
  await pg.setInputFiles(T('f47-logo-file'), { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image at all') }); await pg.waitForTimeout(300);
  ok(await pg.isVisible(T('f47-logo-img')), 'a bad file does not replace the logo');
}

await browser.close();
if (errors.length) { console.log('console errors:', errors.slice(0, 5)); fails++; }
console.log(fails ? 'FAILED ' + fails : 'test-ws-c10-ui: all checks passed');
process.exit(fails ? 1 : 0);
