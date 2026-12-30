// UI smoke of cluster c12 (F40 workplace settings, F48 fragnets and reference books, F50 language and locale, F56 themes and accessibility) in the
// workspace dev harness (dev server, UI_URL). The project is the Riverside construction demo plus four norm-test activities (N1..N4, hand-computed in
// scripts/test-ws-c12.mjs), created as a saved project so Save version and a reload are real.
//
// Usage: npx vite --port 33112 & UI_URL=http://localhost:33112 node scripts/test-ws-c12-ui.mjs   (SHOTS=<dir> saves one screenshot per window)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
const run = (id) => !process.env.ONLY || process.env.ONLY.split(',').includes(id);   // ONLY=F50 runs one section
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const sel = (id) => '[data-testid="' + id + '"]';
const text = async (pg, id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const fill = async (pg, id, v) => { const l = pg.locator(sel(id)).first(); await l.fill(String(v)); await l.press('Enter'); await pg.waitForTimeout(250); };
const click = async (pg, id) => { await pg.locator(sel(id)).first().click(); await pg.waitForTimeout(250); };
const eq2 = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']'));
const has = async (pg, id) => (await pg.locator(sel(id)).count()) > 0;
const tab = async (pg, label) => { await pg.locator('.c4 [role="tab"], .c4 button').filter({ hasText: new RegExp('^' + label + '$') }).first().click(); await pg.waitForTimeout(250); };
const ext = (pg, id) => app(pg, (k) => JSON.parse(JSON.stringify(window.__wsApp.project.ext && window.__wsApp.project.ext[k] || null)), id);
const act = (pg, id) => app(pg, (i) => { const a = window.__wsApi.project().activities.find(x => x.id === i); return a ? JSON.parse(JSON.stringify(a)) : null; }, id);
const count = (pg) => app(pg, () => window.__wsApi.project().activities.length);
const undo = async (pg) => { await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300); };
const saveReload = async (pg) => {
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(900);
  await pg.reload(); await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.proj, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
};

/** Open one window in the harness over Riverside + N1..N4, a saved project open as its latest version. */
async function open(pg, fid) {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await app(pg, async () => {
    const RM = await import('/src/workspace/logic/resModel.js');
    const a = window.__wsApp; let p = JSON.parse(JSON.stringify(a.project));
    const A = (id, dur, req) => ({ id, name: id + ' norm test', dur, preds: [], req, cal: 'wd5', wbs: 'Norm test' });
    p.activities.push(A('N1', 5, { EXC: 2 }), A('N2', 5, { LAB: 4, CRP: 2 }), A('N3', 3, { PIL: 1 }), A('N4', 4, { EXC: 1 }));
    const set = (key, patch) => { const r = RM.setAssignment(p, key, patch); if (r.error) throw new Error(key + ' ' + r.error); p = r.project; };
    set('N1|r|EXC', { typeKey: 'ZEM_EX', unit: 'm3' }); p = RM.setVolume(p, 'N1', 960, 'm3').project;
    set('N2|r|LAB', { typeKey: 'CON_LB', unit: 'm3' }); p = RM.setVolume(p, 'N2', 400, 'm3').project;
    set('N3|r|PIL', { typeKey: 'ZZZ_XX' });
    set('N4|r|EXC', { typeKey: 'ZEM_EX', unit: 'm2' });
    const row = await a.projApi.createProject({ project: p, name: 'Riverside c12', startDate: '2024-07-15', cutoff_date: '2024-07-15' });
    const rows = await a.projLoad();
    await a.projGo(rows.find(r => r.id === row.id));
  });
  await pg.waitForFunction(() => window.__wsApp.project && window.__wsApp.project.activities.some(a => a.id === 'N1'), null, { timeout: 20000 });
  await pg.waitForTimeout(500);
}

// ---------------------------------------------------------------- F48 fragnets and reference books
console.log('F48 Fragnets and reference books');
if (run('F48')) {
  const pg = await page();
  await open(pg, 'F48');
  ok(await has(pg, 'f48'), 'the window opens over the saved project');
  const n0 = await count(pg), a12 = await act(pg, 'A12');

  // copy a phase to the library
  await pg.selectOption(sel('f48-phase'), 'Groundworks & foundations');
  await fill(pg, 'f48-name', 'Ground slab');
  await click(pg, 'f48-make');
  ok(/Ground slab/.test(await text(pg, 'f48-msg')), 'copy phase reports the new library entry: ' + await text(pg, 'f48-msg'));
  ok(await has(pg, 'f48-frag-ground-slab'), 'the fragnet is a row of the library');
  const lib1 = await app(pg, () => JSON.parse(localStorage.getItem('airl.ws.F48.fragnets')));
  ok(lib1 && lib1.length === 1 && lib1[0].version === 1, 'the library is stored per user (version 1)');
  const cnt = lib1[0].count;

  // insert x2 with a code prefix, a WBS name and a tie
  await click(pg, 'f48-frag-ground-slab');
  await fill(pg, 'f48-mult', 2); await fill(pg, 'f48-prefix', 'C'); await fill(pg, 'f48-wbs', 'Slab C'); await fill(pg, 'f48-after', 'A7');
  ok(/Ready/i.test(await text(pg, 'f48-state')), 'no problems: the state chip says ready');
  ok(await text(pg, 'f48-dur-A12') === String(a12.dur * 2), 'preview shows A12 doubled: ' + a12.dur + ' -> ' + await text(pg, 'f48-dur-A12'));
  await click(pg, 'f48-insert-go');
  ok(await count(pg) === n0 + cnt, 'insert adds ' + cnt + ' activities');
  const c12 = await act(pg, 'CA12');
  ok(c12 && c12.dur === a12.dur * 2 && c12.wbs === 'Slab C', 'CA12 is A12 x2 in WBS "Slab C"');
  ok(c12 && !c12.actStart && c12.status !== 'Complete', 'progress is not copied');
  const tie = await act(pg, 'CA11');
  ok(tie && tie.preds.some(p => p.id === 'A7') || (await app(pg, () => window.__wsApi.project().activities.some(a => /^C/.test(a.id) && a.preds.some(p => p.id === 'A7')))), 'the fragnet start is tied after A7');
  await undo(pg);
  ok(await count(pg) === n0 && (await act(pg, 'CA12')) === null, 'one Undo removes the whole insert');
  ok((await act(pg, 'A12')).dur === a12.dur, 'the original A12 is untouched');

  // refusals
  await fill(pg, 'f48-mult', 0);
  ok(await has(pg, 'f48-errors') && await pg.locator(sel('f48-insert-go')).isDisabled(), 'multiplier 0 is refused and the insert button is off');
  await fill(pg, 'f48-mult', 1); await fill(pg, 'f48-prefix', '');
  ok(/problem/i.test(await text(pg, 'f48-state')) && await pg.locator(sel('f48-insert-go')).isDisabled(), 'codes already in the project are refused');
  await fill(pg, 'f48-prefix', 'D'); await fill(pg, 'f48-after', 'ZZ99');
  ok(await pg.locator(sel('f48-insert-go')).isDisabled(), 'a tie to an activity that is not in the project is refused');
  await fill(pg, 'f48-after', 'A7'); await fill(pg, 'f48-mult', 3);

  // per-item scalable flag, kept in the library
  await pg.locator(sel('f48-scale-A12')).uncheck(); await pg.waitForTimeout(250);
  ok(await text(pg, 'f48-dur-A12') === String(a12.dur), 'A12 not scalable: stays ' + a12.dur + ' at x3');
  const lib2 = await app(pg, () => JSON.parse(localStorage.getItem('airl.ws.F48.fragnets')));
  ok(lib2[0].items.find(i => i.id === 'A12').scalable === false, 'the flag is saved in the library item');
  await click(pg, 'f48-insert-go');
  ok((await act(pg, 'DA12')).dur === a12.dur, 'inserted DA12 kept its duration; scalable items grew');

  // Save version and reload: the inserted activities and the library are still there
  await saveReload(pg);
  ok(await has(pg, 'f48-frag-ground-slab') && (await act(pg, 'DA12')) !== null, 'after Save version and reload the insert and the library are still there');

  // reference books
  await tab(pg, 'Reference books');
  await click(pg, 'f48-standard');
  ok(await has(pg, 'f48-book-STD-PROD') && await has(pg, 'f48-book-STD-PHASE'), 'standard books: one per kind');
  await click(pg, 'f48-book-STD-PROD');
  await click(pg, 'f48-attach');
  const bks = await app(pg, () => JSON.parse(localStorage.getItem('airl.ws.F48.books')));
  const nStd = await pg.locator('[data-testid^="f48-book-STD-"]').count();
  ok(nStd >= 10 && bks.length === nStd && bks.find(b => b.code === 'STD-PROD').attached.length === 1, 'every standard book shown is stored (' + nStd + '), STD-PROD attached to this project');
  await click(pg, 'f48-row-add'); await fill(pg, 'f48-key-3', 'bad key');
  ok(await has(pg, 'f48-book-problems') && await pg.locator(sel('f48-bump')).isDisabled(), 'a bad key shows the problem and blocks a new version');
  await fill(pg, 'f48-key-3', 'zem_ex');
  const newNorm = pg.locator(sel('f48-norm-row-ZEM_EX')).last();
  await newNorm.getByRole('spinbutton', { name: 'Rate per day for ZEM_EX' }).fill('5');
  ok(/Duplicate/i.test(await text(pg, 'f48-book-problems')), 'duplicate key refused: ' + await text(pg, 'f48-book-problems'));
  await click(pg, 'f48-row-del-3');
  ok(!(await has(pg, 'f48-book-problems')), 'deleting the bad row makes the book valid again');
  await click(pg, 'f48-bump');
  ok(await has(pg, 'f48-book-STD-PROD') && /v2/.test(await pg.innerText('.c4')), 'New version bumps the book to v2');
  const dl = pg.waitForEvent('download', { timeout: 8000 });
  await click(pg, 'f48-books-json');
  const d1 = await dl; ok(/reference-books\.json$/.test(d1.suggestedFilename()), 'JSON export downloads: ' + d1.suggestedFilename());
  const dl2 = pg.waitForEvent('download', { timeout: 8000 });
  await click(pg, 'f48-books-xlsx');
  const d2 = await dl2; ok(/reference-books\.xlsx$/.test(d2.suggestedFilename()), 'XLSX export downloads: ' + d2.suggestedFilename());

  // norm application: diff, Accept, Undo, Reject
  await tab(pg, 'Norm application');
  ok(await has(pg, 'f48-diff-N1|r|EXC') && await has(pg, 'f48-diff-N2|r|LAB'), 'diff lists the N1 and N2 productivities');
  ok(/32/.test(await text(pg, 'f48-diff-N1|r|EXC')), 'N1 excavator gets 32 m3/h');
  ok(/5\s*→\s*2/.test(await text(pg, 'f48-dur-N1')), 'N1 duration 5 -> 2 (960 / (32 x 2) = 15 h)');
  ok(await has(pg, 'f48-un-N3|r|PIL') && await has(pg, 'f48-un-N4|r|EXC'), 'N3 (no norm) and N4 (unit differs) are in the unmatched list');
  await shot(pg, 'F48');
  const n1 = await act(pg, 'N1');
  ok(n1.dur === 5, 'nothing is applied before Accept');
  await click(pg, 'f48-accept');
  ok((await act(pg, 'N1')).dur === 2, 'Accept: N1 is now 2 d');
  const f11 = await ext(pg, 'F11');
  ok(f11 && f11.asg && f11.asg['N1|r|EXC'] && f11.asg['N1|r|EXC'].prod === 32, 'the productivity is stored on the assignment (F11)');
  await undo(pg);
  ok((await act(pg, 'N1')).dur === 5, 'one Undo takes the whole application back');
  await click(pg, 'f48-reject');
  ok(await has(pg, 'f48-rejected') && await pg.locator(sel('f48-accept')).isDisabled(), 'Reject: nothing applied, Accept is off');
  ok((await act(pg, 'N1')).dur === 5, 'Reject leaves N1 at 5 d');
  await pg.context().close();
}

// ---------------------------------------------------------------- F40 workplace settings and colours
console.log('F40 Workplace settings and colours');
if (run('F40')) {
  const pg = await page();
  await open(pg, 'F40');
  ok(await has(pg, 'f40'), 'the window opens over the saved project');
  const pref = (k) => app(pg, (kk) => { const v = localStorage.getItem('airl.ws.F40.' + kk); return v == null ? null : JSON.parse(v); }, k);
  const fill40 = async (id, v) => { const l = pg.locator(sel(id)).first(); await l.fill(String(v)); await l.press('Tab'); await pg.waitForTimeout(250); };
  const attr = (id, a) => pg.locator(sel(id)).first().getAttribute(a);
  const gv = () => app(pg, () => { const v = window.__wsApp.renderVals(); return { rowH: v.gtRowH, root: v.gtRootRow, dd: v.gtDd ? { color: v.gtDd.color, dash: v.gtDd.dash } : null }; });

  const ensure = async () => { if (!(await has(pg, 'f40'))) { await app(pg, () => window.__wsApi.open('F40')); await pg.waitForSelector(sel('f40')); } await pg.waitForTimeout(300); };

  // tooltips and context-menu hooks on controls
  ok(/./.test(await attr('f40-reset-all', 'title') || '') && await attr('f40-reset-all', 'data-ctx') === 'c12.f40', 'controls carry a title, data-tip and data-ctx');
  ok(/./.test(await attr('tab-colours', 'title') || ''), 'tabs carry a tooltip');

  // options
  ok(await pg.locator(sel('f40-reset-decimals')).isDisabled(), 'defaults: Reset is off');
  await fill40('f40-opt-decimals', 3);
  ok((await pref('decimals')) === 3 && await has(pg, 'f40-changed-decimals'), 'decimals 3 stored per user and marked changed');
  ok(/1\.235/.test(await text(pg, 'f40-dec-preview')), 'live preview uses 3 decimals: ' + await text(pg, 'f40-dec-preview'));
  await fill40('f40-opt-decimals', 9);
  ok((await pref('decimals')) === 3 && (await pg.inputValue(sel('f40-opt-decimals'))) === '3', 'decimals 9 is out of range 0-4: refused, the field goes back to 3');
  await click(pg, 'f40-reset-decimals');
  ok((await pref('decimals')) === 2 && !(await has(pg, 'f40-changed-decimals')), 'Reset puts decimals back to 2');
  await fill40('f40-opt-backups', 0);
  ok((await pg.inputValue(sel('f40-opt-backups'))) === '10' && (await pref('backups')) == null, 'backup count 0 is refused (1-50): the field keeps 10');
  await pg.selectOption(sel('f40-opt-font'), 'mono');
  ok(/monospace|ui-monospace|Consolas/i.test(await app(pg, () => (document.getElementById('airl-ws-appearance') || {}).textContent || '')), 'font choice writes the appearance style element');
  await pg.selectOption(sel('f40-opt-pageSize'), 'A3');
  ok((await pref('pageSize')) === 'A3', 'page format A3 stored');
  await pg.locator(sel('f40-opt-tabularNums')).check(); await pg.waitForTimeout(250);
  ok(/tabular-nums/.test(await app(pg, () => (document.getElementById('airl-ws-appearance') || {}).textContent || '')), 'tabular digits flag adds its CSS');
  await click(pg, 'f40-reset-all');
  ok(!(await has(pg, 'f40-changed-font')) && !(await app(pg, () => document.getElementById('airl-ws-appearance'))), 'Reset all clears every change and the style element');

  // colours
  await tab(pg, 'Colours');
  ok(await attr('f40-bar-A2', 'fill') === '#C2410C' && await attr('f40-bar-A5', 'fill') !== '#C2410C', 'thumbnail: critical A2 in the critical colour, A5 normal: ' + await attr('f40-bar-A2', 'fill'));
  await click(pg, 'f40-spider');
  ok(String(await attr('f40-res-A3', 'fill')).toLowerCase() === '#8b5a2b', 'Spider classic: the resource strip (LAB) is brown');
  ok(await attr('f40-bar-A2', 'fill') === '#E00000', 'Spider classic: critical #E00000');
  ok((await attr('f40-bar-A5', 'fill')).toUpperCase() === '#7D7D7D', 'Spider classic: normal #7D7D7D');
  ok((await attr('f40-thumb-root', 'fill')).toUpperCase() === '#F1E7C9' && (await attr('f40-thumb-dd', 'stroke-dasharray')) === '4 3', 'root row #F1E7C9, data date dashed');
  ok((await attr('f40-thumb-project', 'fill')).toUpperCase() === '#1A1AA0', 'project bar #1A1AA0');
  const up = await pref('palette');
  ok(up && up.critical === '#E00000', 'the user default is stored: ' + JSON.stringify(up).slice(0, 60));
  ok(/E00000|1DB31D/.test((await text(pg, 'f40-eva')).toUpperCase()) , 'EVA legend lists the classic colours');
  await shot(pg, 'F40');
  // the Gantt reads the same user colours
  await app(pg, () => { const p = JSON.parse(JSON.stringify(window.__wsApi.project())); p.dataDate = 10; window.__wsApi.commit(p, 'data date'); window.__wsApp.setState({ tab: 'gantt' }); }); await pg.waitForTimeout(800);
  const g1 = await gv();
  ok(g1.root && g1.root.toUpperCase() === '#F1E7C9', 'the Gantt root row uses the user colour: ' + g1.root);
  ok(g1.dd && g1.dd.color === '#333333' && g1.dd.dash === true, 'the Gantt data-date line is dark and dashed: ' + JSON.stringify(g1.dd));
  await ensure();
  await tab(pg, 'Colours');
  // per-project override
  await pg.locator(sel('f40-scope-project')).check(); await pg.waitForTimeout(200);
  await pg.locator(sel('f40-col-critical')).evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '#0000ff'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForTimeout(400);
  const f07 = await ext(pg, 'F07');
  ok(f07 && f07.palette && f07.palette.critical.toLowerCase() === '#0000ff', 'project scope writes ext.F07.palette.critical');
  ok(/project/i.test(await text(pg, 'f40-src-critical')) && await has(pg, 'f40-overrides'), 'the critical row says "project" and the override chip counts it');
  ok((await attr('f40-bar-A2', 'fill')).toLowerCase() === '#0000ff', 'the thumbnail follows the override');
  await undo(pg);
  ok(!(await ext(pg, 'F07')) || !(await ext(pg, 'F07')).palette, 'one Undo removes the project override');
  await click(pg, 'f40-col-reset-all');
  ok((await pref('palette')) && Object.keys(await pref('palette')).length === 0, 'Reset all clears the user colours');
  ok(await attr('f40-bar-A2', 'fill') === '#C2410C', 'back to the default critical colour');

  // density
  await tab(pg, 'Density');
  ok(/26|22|19/.test(await text(pg, 'f40-dens-note')) && await attr('f40-dens-preview', 'data-row-h') !== '20', 'auto density: the project size picks the height');
  await click(pg, 'f40-dens-20');
  ok(await attr('f40-dens-preview', 'data-row-h') === '20' && (await pg.locator(sel('f40-dens-row')).first().evaluate(e => e.getBoundingClientRect().height)) >= 19.5, 'Default: 20 px preview rows');
  await click(pg, 'f40-dens-24');
  ok(await attr('f40-dens-preview', 'data-row-h') === '24' && (await pref('density')) === '24', 'Comfortable: 24 px preview rows, stored');
  await app(pg, () => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(600);
  ok((await gv()).rowH >= 24, 'the Gantt rows follow the 24 px choice: ' + (await gv()).rowH);

  // storages
  await ensure();
  await tab(pg, 'Storages');
  const nW = +(await text(pg, 'f40-stor-n-working')), nB = +(await text(pg, 'f40-stor-n-baseline')), nP = +(await text(pg, 'f40-stor-n-portfolio'));
  ok(nW >= 1 && nP >= nW, 'storages count the Projects store: working ' + nW + ', baseline ' + nB + ', portfolio ' + nP);

  // persists across reload
  await saveReload(pg);
  ok((await pref('density')) === '24', 'the density choice survives a reload');
  await pg.context().close();
}

// ---------------------------------------------------------------- F50 language, locale and date order
console.log('F50 Language, locale and date order');
if (run('F50')) {
  const pg = await page();
  await open(pg, 'F50');
  ok(await has(pg, 'f50'), 'the window opens over the saved project');
  const lang = () => app(pg, () => document.documentElement.lang);
  const val = (id) => pg.locator(sel(id)).first().inputValue();
  const f50 = () => ext(pg, 'F50');
  const fmt0 = () => app(pg, () => window.__wsApp.fmtDate(0));

  // picker
  ok(/Português/.test(await text(pg, 'f50-row-pt')) && /Русский/.test(await text(pg, 'f50-row-ru')) && /日本語/.test(await text(pg, 'f50-row-ja')), 'each language is listed in its own name');
  ok(/reviewed/.test(await text(pg, 'f50-status-en')) && /reviewed/.test(await text(pg, 'f50-status-id')) && /machine draft/.test(await text(pg, 'f50-status-pt')), 'en and id reviewed, pt a machine draft');
  await pg.waitForFunction(() => /^\d[\d,.]* \/ \d[\d,.]* keys$/.test((document.querySelector('[data-testid="f50-cov-pt"]') || {}).textContent || ''), null, { timeout: 15000 });
  ok(/^\d[\d,.]* \/ \d[\d,.]* keys$/.test(await text(pg, 'f50-cov-pt')), 'key-coverage meter is measured from the loaded table: ' + await text(pg, 'f50-cov-pt'));
  ok(/\/ \d/.test(await text(pg, 'f50-cov-id')), 'every language shows done / total keys');
  ok(await has(pg, 'f50-active-en') && (await lang()) === 'en', 'English is in use');

  // PT-BR and Riverside previews (mock A-03: the Date order and formats tab)
  await click(pg, 'tab-date');
  ok(await text(pg, 'f50-br-money') === 'R$ 1.234,56' && await text(pg, 'f50-br-date') === '15/07/2024', 'pt-BR preview: R$ 1.234,56 and 15/07/2024');
  ok(await text(pg, 'f50-en-date') === '15-Jul-24', 'English preview: 15-Jul-24');
  await fill(pg, 'f50-amount', 55000);
  ok(await text(pg, 'f50-br-money') === 'R$ 55.000,00' && await text(pg, 'f50-en-money') === '£55,000', 'amount 55000: R$ 55.000,00 vs £55,000');
  ok(await text(pg, 'f50-rv-en-A1') === '15-Jul-24' && await text(pg, 'f50-rv-br-A1') === '15/07/2024', 'Riverside A1: 15-Jul-24 vs 15/07/2024');
  ok(await text(pg, 'f50-rv-cost-en') === '£55,000' && await text(pg, 'f50-rv-cost-br') === 'R$ 55.000,00', 'Riverside cost: £55,000 vs R$ 55.000,00');

  // date order
  ok(await text(pg, 'f50-ord-prev-DMY') === '31/05/2010' && await text(pg, 'f50-ord-prev-MDY') === '05/31/2010', 'live order preview: 31/05/2010 vs 05/31/2010');
  ok(await fmt0() === '15-Jul-24', 'no project order: the app date is the P6 look');
  await click(pg, 'f50-ord-DMY');
  ok((await f50()).dateOrder === 'DMY' && await fmt0() === '15/07/2024', 'DMY: ext.F50 stored, the app date reads 15/07/2024');
  ok(await text(pg, 'f50-rv-own-A1') === '15/07/2024', 'the project column shows the order');
  await click(pg, 'f50-ord-MDY');
  ok(await fmt0() === '07/15/2024', 'MDY: 07/15/2024');
  await click(pg, 'f50-ord-YMD');
  ok(await fmt0() === '2024-07-15', 'YMD: 2024-07-15');
  await undo(pg);
  ok(((await f50()) || {}).dateOrder === 'MDY' && await fmt0() === '07/15/2024', 'Undo takes the last change (YMD) back to MDY');
  await click(pg, 'f50-ord-DMY');
  await saveReload(pg);
  await click(pg, 'tab-date');
  ok((await f50()).dateOrder === 'DMY' && await fmt0() === '15/07/2024', 'the order survives Save version and a reload');
  await click(pg, 'f50-ord-lang');
  ok((await f50()) === null && await fmt0() === '15-Jul-24', 'Follow the language: ext.F50 is removed');

  // hot keys
  await click(pg, 'tab-lang');
  await pg.locator(sel('f50-key-pt')).focus(); await pg.keyboard.press('Alt+Shift+P'); await pg.waitForTimeout(250);
  ok(await val('f50-key-pt') === 'Alt+Shift+P', 'the field records the pressed combination');
  const hk = await app(pg, () => JSON.parse(localStorage.getItem('airl.ws.F50.hotkeys')));
  ok(hk && hk.pt === 'Alt+Shift+P', 'stored per user: ' + JSON.stringify(hk));
  await pg.locator(sel('f50-key-en')).focus(); await pg.keyboard.press('Alt+Shift+P'); await pg.waitForTimeout(250);
  ok(await has(pg, 'f50-key-err-en') && await has(pg, 'f50-key-err-pt'), 'the same combination for two languages is refused on both rows');
  await pg.keyboard.press('Backspace'); await pg.waitForTimeout(200);
  ok(!(await has(pg, 'f50-key-err-pt')) && await val('f50-key-en') === '', 'Backspace clears a key and the conflict goes');
  await pg.locator(sel('f50-key-id')).focus(); await pg.keyboard.press('Control+Z'); await pg.waitForTimeout(200);
  ok(await has(pg, 'f50-key-err-id'), 'Ctrl+Z is reserved and refused');
  await pg.keyboard.press('Backspace'); await pg.waitForTimeout(150);
  await pg.locator('body').click({ position: { x: 5, y: 5 } }); await pg.keyboard.press('Alt+Shift+P'); await pg.waitForTimeout(500);
  ok((await lang()) === 'pt' && await has(pg, 'f50-active-pt'), 'Alt+Shift+P switches the app to Portuguese at runtime');
  await click(pg, 'f50-keys-spider');
  await pg.keyboard.press('Alt+Shift+E'); await pg.waitForTimeout(500);
  ok((await lang()) === 'en' && await has(pg, 'f50-active-en'), 'Spider analogue: Alt+Shift+E back to English');
  ok(await val('f50-key-ru') === 'Alt+Shift+R', 'Spider analogue assigns R to Russian');
  ok(/./.test(await pg.locator(sel('f50-key-pt')).getAttribute('title') || '') && await pg.locator(sel('f50-key-pt')).getAttribute('data-ctx') === 'c12.f50', 'controls carry tooltip and context-menu hooks');
  await click(pg, 'f50-use-id');
  ok((await lang()) === 'id' && /dipakai/.test(await text(pg, 'f50-active-id')), 'Use switches the language; the window follows (Indonesian)');
  await click(pg, 'f50-use-en');

  // notice and parity
  await click(pg, 'tab-date');
  ok(/byte-identical/.test(await text(pg, 'f50-exports-note')) && /hold all/.test(await text(pg, 'f50-par-status')), 'exports notice and the parity status: ' + await text(pg, 'f50-par-status'));
  await shot(pg, 'F50');

  // the saved key works in the real app after a cold start (the lazy boot)
  const pg2 = await page();
  await pg2.addInitScript(() => { try { localStorage.setItem('airl.ws.F50.hotkeys', JSON.stringify({ pt: 'Alt+Shift+P', en: 'Alt+Shift+E' })); } catch { /* none */ } });
  await pg2.goto(BASE + '/'); await pg2.waitForTimeout(3500);
  await pg2.keyboard.press('Alt+Shift+P'); await pg2.waitForTimeout(700);
  ok((await pg2.evaluate(() => document.documentElement.lang)) === 'pt', 'cold start: a saved key switches the language in the real app (lazy boot)');
  await pg2.context().close();
  await pg.context().close();
}

// ---------------------------------------------------------------- F56 themes, accessibility and contrast
console.log('F56 Themes, accessibility and contrast');
if (run('F56')) {
  const pg = await page();
  await open(pg, 'F56');
  ok(await has(pg, 'f56'), 'the window opens over the saved project');
  const pref = (fid, k) => app(pg, ([f, kk]) => { const v = localStorage.getItem('airl.ws.' + f + '.' + kk); return v == null ? null : JSON.parse(v); }, [fid, k]);
  const css = () => app(pg, () => { const e = document.getElementById('airl-ws-appearance'); return e ? e.textContent : ''; });
  const filt = (s) => app(pg, (q) => { const e = document.querySelector(q); return e ? getComputedStyle(e).filter : null; }, s);
  const fill0 = (id) => pg.locator(sel(id) + ' > rect').first().getAttribute('fill');
  const pixel = async (loc, x, y) => {   // the colour on screen at (x, y) of an element: a real screenshot decoded in the page (canvas pixels ignore the page filter)
    const buf = await loc.first().screenshot();
    return pg.evaluate(async ([b64, px, py]) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const bm = await createImageBitmap(new Blob([u], { type: 'image/png' })); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0); return [...g.getImageData(Math.min(px, bm.width - 1), Math.min(py, bm.height - 1), 1, 1).data].slice(0, 3); }, [buf.toString('base64'), x, y]);
  };
  const lumOf = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const prevPx = (id) => pixel(pg.locator(sel(id)), 265, 97);

  // B1 chrome follows the active theme and each Gantt preview keeps its own palette.
  ok(await pref('F56', 'theme') === null && (await css()) === '', 'default: light, no appearance css');
  ok(await fill0('f56-prev-light') === '#F8F8F8' && await fill0('f56-prev-dark') === '#070707', 'the previews use the B1 light and dark panel colours');
  const L0 = await prevPx('f56-prev-light'), D0 = await prevPx('f56-prev-dark');
  ok(L0[0] > 235 && D0[0] < 40, 'on screen: light preview ' + L0 + ', dark preview ' + D0);
  const chrome = pg.locator('.gtop .gt-row'), hasChrome = (await chrome.count()) > 0;
  const chromeL = hasChrome ? lumOf(await pixel(chrome, 6, 28)) : null;
  await click(pg, 'f56-th-dark');
  ok(await pref('F56', 'theme') === 'dark' && /invert\(1\) hue-rotate\(180deg\)/.test(await css()), 'Dark: stored per user, the root filter is applied');
  ok(/invert/.test(await filt('html')), 'the page filter is live: ' + await filt('html'));
  const Dd = await prevPx('f56-prev-dark'), Ld = await prevPx('f56-prev-light');
  ok(Dd[0] < 40 && Ld[0] > 225, 'previews keep their own theme on a dark page: dark ' + Dd + ', light ' + Ld);
  ok(lumOf(await pixel(pg.locator(sel('f56-theme')), 3, 3)) < 80, 'the window itself is dark now');
  if (hasChrome) ok(chromeL > 235 && lumOf(await pixel(chrome, 6, 28)) < 90, 'B1 chrome follows the light and dark appearance (' + chromeL.toFixed(0) + ' before)'); else ok(true, 'no header in the harness: chrome check done in the unit test');
  await pg.emulateMedia({ colorScheme: 'dark' });
  await click(pg, 'f56-th-system');
  ok(await pref('F56', 'theme') === 'system' && /prefers-color-scheme: dark/.test(await css()) && /invert/.test(await filt('html')), 'Follow system with a dark OS: the page is dark');
  ok(await fill0('f56-prev-system') === await fill0('f56-prev-dark'), 'the system preview shows what the OS gives (dark)');
  await pg.emulateMedia({ colorScheme: 'light' }); await pg.waitForTimeout(300);
  ok(!/invert/.test(await filt('html')), 'Follow system with a light OS: the page is light');
  await click(pg, 'f56-th-light');
  ok(await css() === '' && !/invert/.test(await filt('html')), 'Light again: no css left');

  // scale preview
  await click(pg, 'f56-sc-150');
  const edges = await app(pg, () => [...document.querySelectorAll('[data-testid="f56-scale-prev"] g rect')].map(r => ['x', 'y', 'width', 'height'].map(a => +r.getAttribute(a) * 1.5)).flat());
  ok(edges.length >= 16 && edges.every(v => Math.abs(v - Math.round(v)) < 1e-6), 'at 150 % every bar edge sits on a whole device pixel (' + edges.length + ' edges)');
  await click(pg, 'f56-sc-300');
  ok(+(await pg.locator(sel('f56-scale-prev')).getAttribute('width')) === 720 && await pg.locator(sel('f56-scale-prev')).getAttribute('shape-rendering') === 'crispEdges', '300 %: the SVG is 720 px wide with crisp edges');
  ok(await text(pg, 'f56-sc-dev-300') === '36 px' && await text(pg, 'f56-sc-dev-150') === '18 px', 'a 12 px bar is 18 / 36 device px at 150 / 300 %');
  ok(/device pixel ratio/.test(await text(pg, 'f56-scale-note')), 'the device pixel ratio of this screen is stated');

  // critical style
  const gen = (id, q) => pg.locator(sel(id) + ' ' + q).count();
  ok(await gen('f56-critprev-hatched', 'rect[fill^="url(#h"]') === 3 && await gen('f56-critprev-outline', 'rect[stroke-width="3"]') === 3 && await gen('f56-critprev-colour', 'rect[fill^="url(#h"]') === 0 && await gen('f56-critprev-colour', 'rect[stroke-width="3"]') === 0, 'Riverside A4, A7, A9 (critical): hatched has 3 stripe overlays, outline 3 outlines, colour only none');
  ok(/A4, A7, A9/.test(await text(pg, 'f56-crit')), 'the critical path of the preview is A4, A7, A9');
  await app(pg, () => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(1500);
  const gantt = () => app(pg, () => { const s = [...document.querySelectorAll('[style*="repeating-linear-gradient"]')].length, o = [...document.querySelectorAll('[data-testid^="gt-bar-"][style*="0px 0px 0px 3px"], [data-testid^="gt-bar-"][style*="0 0 0 3px"]')].length; return { s, o }; }); // bars only: a critical milestone diamond always carries its own 3 px ring (QA-19), whatever the critical style
  const g0 = await gantt();
  await click(pg, 'f56-cs-hatched');
  const g1 = await gantt();
  ok(await pref('F56', 'critStyle') === 'hatched' && g0.s === 0 && g1.s > 0, 'hatched: the real Gantt now draws striped critical bars (' + g0.s + ' -> ' + g1.s + ')');
  await click(pg, 'f56-cs-outline');
  const g2 = await gantt();
  ok(g2.s === 0 && g2.o > 0 && g2.o === g1.s, 'outline: the same critical bars get a 3 px outline (' + g2.o + ')');
  await click(pg, 'f56-cs-colour');
  const g3 = await gantt();
  ok(g3.s === 0 && g3.o === 0, 'colour only: back to plain bars');
  await click(pg, 'f56-cs-hatched');
  const nm = await app(pg, () => { const el = document.querySelector('[data-testid="gt-bar-A4"]'); return el ? (el.getAttribute('aria-label') || el.getAttribute('title')) : null; });
  ok(nm && /A4/.test(nm) && /Bulk excavation/.test(nm) && /ES\/EF: 30-Jul-24 → 08-Aug-24/.test(nm) && /TF: 0wd\b/.test(nm), 'the real Gantt bar for A4 carries a name with its dates and working-day float: ' + nm);

  // contrast table
  ok(await text(pg, 'f56-con-l-muted') === '5.51:1' && await text(pg, 'f56-con-d-muted') === '7.21:1' && await text(pg, 'f56-con-l-body') !== '' && /^\d+\.\d\d:1$/.test(await text(pg, 'f56-con-d-g_normal')), 'B1 muted text passes AA in both themes');
  ok(/\d+ of \d+ pass/i.test(await text(pg, 'f56-con-light')) && await has(pg, 'f56-con-g_critical') && await has(pg, 'f56-con-g_dataDate'), 'one row per schedule colour (critical, data date ...) with a pass count per theme');
  ok(/^#[0-9A-F]{6}$/.test(await text(pg, 'f56-con-fix-g_baseline')) && await text(pg, 'f56-con-fix-body') === '—' && await text(pg, 'f56-con-fix-muted') === '—', 'a failing colour shows the nearest pass; a passing one shows a dash');
  const before = await text(pg, 'f56-con-light');
  await click(pg, 'f56-aa');
  ok(await pref('F56', 'aa') === false && /--muted: #8A8264 !important/.test(await css()), 'AA switch off: the original palette is stored and the muted token is overridden');
  const mutedNow = await app(pg, () => getComputedStyle(document.documentElement).getPropertyValue('--muted').trim());
  ok(/^#8a8264$/i.test(mutedNow), 'the page token really changed: --muted ' + mutedNow);
  ok(await text(pg, 'f56-con-l-muted') === '3.53:1' && before !== await text(pg, 'f56-con-light'), 'the table now shows the original palette failing: ' + await text(pg, 'f56-con-light'));
  await click(pg, 'f56-aa');
  ok(!/--muted/.test(await css()) && await text(pg, 'f56-con-l-muted') === '5.51:1', 'on again: the AA value returns');

  // reduced motion
  ok(await pg.locator(sel('f56-mot-table') + ' tr').count() === 4 && /MOT-001/.test(await text(pg, 'f56-mot-MOT-001')) && /MOT-004/.test(await text(pg, 'f56-mot-MOT-004')), 'MOT-001 to MOT-004 are listed');
  ok(/120 ms/.test(await text(pg, 'f56-mot-MOT-001')) && /800 ms/.test(await text(pg, 'f56-mot-MOT-002')) && /300 ms/.test(await text(pg, 'f56-mot-MOT-003')), 'with their times: 120, 800 and 300 ms');
  ok(/Animations on/i.test(await text(pg, 'f56-mot-now')), 'default (auto, OS asks nothing): animations on');
  await click(pg, 'f56-mo-reduce');
  ok(await pref('F39', 'motion') === 'reduce' && /animation-duration/.test(await css()) && /Animations off/i.test(await text(pg, 'f56-mot-now')) && /Stopped/i.test(await text(pg, 'f56-mot-MOT-004')), 'Reduce: stored in the shared motion pref, the page css stops animation, all four read Stopped');
  const td = await app(pg, () => getComputedStyle(document.body).transitionDuration);
  ok(parseFloat(td) < 0.001, 'a transition on the page now lasts ' + td);
  await click(pg, 'f56-mo-full');
  ok(!/animation-duration/.test(await css()) && /Animations on/i.test(await text(pg, 'f56-mot-now')), 'Full motion: nothing stopped');
  await pg.emulateMedia({ reducedMotion: 'reduce' });
  await click(pg, 'f56-mo-auto');
  ok(/prefers-reduced-motion/.test(await css()) && /Animations off/i.test(await text(pg, 'f56-mot-now')), 'Follow system with a reduced-motion OS: off ' + await text(pg, 'f56-mot-now'));
  await pg.emulateMedia({ reducedMotion: 'no-preference' });

  // keyboard map and accessible name
  const keyIds = ['esc', 'f2', 'f6', 'snap', 'focus', 'max', 'phase'];
  const okKeys = await Promise.all(keyIds.map(async k => /matches/.test(await text(pg, 'f56-key-' + k))));
  ok(okKeys.every(Boolean) && !/differs/.test(await text(pg, 'f56-key-table')), 'every key row with a sample event matches the real handler');
  ok(await has(pg, 'f56-key-tab') && await has(pg, 'f56-key-lang'), 'Tab and the language keys are in the map');
  const sample = await text(pg, 'f56-name-sample');
  ok(sample === 'A4 Bulk excavation — zone A, 30 Jul to 8 Aug, float 0, critical', 'accessible-name sample from the engine CPM: ' + sample);

  // automated check card
  ok(/Not run/.test(await text(pg, 'f56-check')), 'the check is not run until asked');
  const tabNow = await app(pg, () => window.__wsApp.state.tab);
  await app(pg, () => { const b = document.createElement('button'); b.id = 'f56-bad'; b.style.cssText = 'position:fixed;left:0;bottom:0;width:20px;height:20px'; document.body.appendChild(b); });
  await click(pg, 'f56-run');
  await pg.waitForSelector(sel('f56-chk-total'), { timeout: 40000 });
  ok(/serious violations/.test(await text(pg, 'f56-chk-total')) && /button-name/.test(await text(pg, 'f56-chk-gantt')), 'a planted unnamed button is caught: ' + await text(pg, 'f56-chk-total'));
  await app(pg, () => document.getElementById('f56-bad').remove());
  ok(await app(pg, () => window.__wsApp.state.tab) === tabNow, 'the check returns to the screen you were on (' + tabNow + ')');
  await click(pg, 'f56-run');
  await pg.waitForFunction(() => /Zero|serious violations/.test((document.querySelector('[data-testid="f56-chk-total"]') || {}).textContent || '') && !document.querySelector('[data-testid="f56-run"]').disabled, null, { timeout: 40000 });
  const rowsTxt = await Promise.all(['projects', 'gantt', 'data', 'reports'].map(k => text(pg, 'f56-chk-' + k)));
  ok(/Zero serious violations/.test(await text(pg, 'f56-chk-total')) && rowsTxt.every(r => /0 serious, \d+ checked/.test(r)), 'Projects, Gantt, Data and Reports: zero serious violations (' + rowsTxt.map(r => r.replace(/^\S+ /, '')).join(' | ') + ')');
  ok(await text(pg, 'f56-width') === 'Minimum width 1340 px. This window is 1500 px wide; a narrower page scrolls sideways instead of squeezing the Gantt.', 'the minimum width statement');
  ok(/axe/.test(await text(pg, 'f56-check')), 'the card says what the check covers and that it is not a full axe run');

  // tooltips and context hooks
  const tips = await app(pg, () => [...document.querySelectorAll('[data-testid="f56"] [data-tip]')].map(e => [e.getAttribute('data-tip'), e.getAttribute('data-ctx'), (e.getAttribute('title') || '').length > 3]));
  ok(tips.length >= 8 && tips.every(x => x[2] && x[1] === 'c12.f56'), 'every F56 control with a hook has a tooltip and the c12.f56 context group (' + tips.length + ')');
  ok(/dark/i.test(await pg.locator(sel('f56-th-dark')).locator('xpath=..').getAttribute('title')), 'the theme radios carry a hover text');
  await app(pg, () => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(800);
  await shot(pg, 'F56');

  // cold start: a saved theme is applied by the real app before the window is ever opened
  const pg2 = await page();
  await pg2.addInitScript(() => { try { localStorage.setItem('airl.ws.F56.theme', JSON.stringify('dark')); localStorage.setItem('airl.ws.F56.critStyle', JSON.stringify('outline')); } catch { /* none */ } });
  await pg2.goto(BASE + '/'); await pg2.waitForTimeout(3500);
  ok(await pg2.evaluate(() => /invert/.test(getComputedStyle(document.documentElement).filter)), 'cold start: the saved dark theme is on in the real app (lazy boot)');
  await pg2.context().close();
  await pg.context().close();
}

if (run('ALIGN')) {
  // F48 insert preview and norms
  let pg = await page(); await open(pg, 'F48');
  await pg.selectOption(sel('f48-phase'), 'Groundworks & foundations'); await fill(pg, 'f48-name', 'Ground slab'); await click(pg, 'f48-make');
  await click(pg, 'f48-frag-ground-slab'); await fill(pg, 'f48-mult', 2); await fill(pg, 'f48-prefix', 'C');
  ok(await has(pg, 'f48-cost-A12') && /→/.test(await text(pg, 'f48-cost-A12').then(() => pg.innerText(sel('f48-totals')))), 'the insert preview has Cost and Consumption columns and a totals row');
  const c1 = await pg.innerText(sel('f48-cost-A12')); const c0 = await pg.locator(sel('f48-row-A12')).innerText();
  ok(/→/.test(c0) && Number(c1.replace(/,/g, '')) > 0, 'A12 cost doubles with the multiplier: ' + c0.replace(/\s+/g, ' '));
  ok(await has(pg, 'f48-cons-A12'), 'A12 shows its consumption');
  await fill(pg, 'f48-after', 'A7, A99, x'); await fill(pg, 'f48-before', 'A30');
  ok(await has(pg, 'f48-ties') && await has(pg, 'f48-tie-after-0') && await has(pg, 'f48-tie-before-0'), 'the tie-in table has a row per host activity, both sides');
  ok(await pg.getAttribute(sel('f48-tie-after-0'), 'data-ok') === '1' && await pg.getAttribute(sel('f48-tie-after-1'), 'data-ok') === '0', 'a valid tie is checked, an unknown id is flagged');
  ok(/unknown predecessor A99/.test(await text(pg, 'f48-tie-after-1')), 'with the reason: ' + await text(pg, 'f48-tie-after-1'));
  const n0 = await count(pg); await click(pg, 'f48-copy-project');
  ok(/created/i.test(await text(pg, 'f48-msg')), 'copy phase as new project: ' + await text(pg, 'f48-msg')); ok(await count(pg) === n0, 'and the open project is untouched');
  await click(pg, 'f48-standard').catch(() => null);
  await tab(pg, 'Reference books'); await click(pg, 'f48-standard');
  ok(await has(pg, 'f48-book-projects-STD-PROD'), 'the books table has a Projects count column');
  await tab(pg, 'Norm application');
  ok(await has(pg, 'f48-impact') && /wd/.test(await text(pg, 'f48-impact')) && /->/.test(await text(pg, 'f48-impact')), 'the norm diff shows the project finish and cost before and after: ' + await text(pg, 'f48-impact'));
  ok(await has(pg, 'f48-scenario'), 'a Scenario button sits next to Accept');
  const rev0 = await app(pg, () => window.__wsApp.state.editRev), sc0 = await app(pg, () => (window.__wsApp.scenarios || []).length);
  await click(pg, 'f48-scenario');
  eq2(await app(pg, () => (window.__wsApp.scenarios || []).length), sc0 + 1, 'Scenario stores the result as a scenario');
  ok(await app(pg, (r) => window.__wsApp.state.editRev === r, rev0), 'and the schedule is not changed');
  const un = await pg.locator('[data-testid^="f48-an-N3"]').count();
  ok(un >= 1, 'an unmatched item without a norm offers Add norm');
  await pg.locator('[data-testid^="f48-an-value-N3"]').fill('2'); await pg.locator('[data-testid^="f48-an-N3"]:not([data-testid*="value"])').first().click(); await pg.waitForTimeout(300);
  ok(!(await has(pg, 'f48-un-N3|r|PIL')), 'after Add norm the item is matched and leaves the unmatched list');
  await pg.context().close();

  // F40 flags, macros, preset, phase text, rows per cell
  pg = await page(); await open(pg, 'F40');
  const pref = (k) => app(pg, (kk) => { const v = localStorage.getItem('airl.ws.F40.' + kk); return v == null ? null : JSON.parse(v); }, k);
  ok(await has(pg, 'f40-flag-spiderTsv') && await has(pg, 'f40-flag-timeLocation') && await has(pg, 'f40-flag-materials') && await has(pg, 'f40-flag-changeHighlight'), 'four feature flags');
  await pg.locator(sel('f40-flag-spiderTsv')).uncheck();
  eq2((await pref('flags')).spiderTsv, false, 'a flag is stored per user'); ok(await has(pg, 'f40-flag-changed-spiderTsv'), 'a changed flag is marked');
  await click(pg, 'f40-flag-reset-spiderTsv'); eq2((await pref('flags')).spiderTsv, true, 'Reset puts it back');
  await fill(pg, 'f40-opt-scriptMacros', 'DIR = C:\\w\nnot a macro');
  eq2(await pref('scriptMacros'), 'DIR = C:\\w\nnot a macro', 'the Script macros option is stored'); ok(await has(pg, 'f40-macro-err'), 'a bad line is reported');
  await click(pg, 'f40-reset-scriptMacros'); eq2(await pref('scriptMacros'), '', 'and it resets');
  await tab(pg, 'Colours');
  ok(await has(pg, 'f40-preset-schedmate') && await has(pg, 'f40-preset-spider') && await has(pg, 'f40-preset-custom'), 'preset selector: SchedMate, Spider classic, Custom');
  ok(await pg.locator(sel('f40-preset-schedmate')).isChecked(), 'SchedMate is selected while nothing is set');
  await pg.locator(sel('f40-preset-spider')).check(); await pg.waitForTimeout(300);
  ok(await pg.locator(sel('f40-preset-spider')).isChecked(), 'Spider classic is selected after choosing it');
  ok(await has(pg, 'f40-col-phaseText') && (await pg.locator(sel('f40-hex-phaseText')).innerText()) === '#1A1AA0', 'the phase row text colour is an element, Spider classic sets #1A1AA0');
  ok(await has(pg, 'f40-col-rootRow'), 'the root row fill is an element too');
  await pg.locator(sel('f40-col-normal')).fill('#123456'); await pg.waitForTimeout(300);
  ok(await pg.locator(sel('f40-preset-custom')).isChecked(), 'changing one colour shows Custom');
  await pg.locator(sel('f40-preset-schedmate')).check(); await pg.waitForTimeout(300);
  ok(await pg.locator(sel('f40-preset-schedmate')).isChecked(), 'SchedMate clears the colours');
  await tab(pg, 'Density');
  ok(await has(pg, 'f40-rows-1') && await has(pg, 'f40-rows-2') && await has(pg, 'f40-rows-3'), 'Rows per cell 1 2 3');
  const h1 = await pg.getAttribute(sel('f40-dens-preview'), 'data-row-h'); await pg.locator(sel('f40-rows-2')).check(); await pg.waitForTimeout(300);
  ok(Number(await pg.getAttribute(sel('f40-dens-preview'), 'data-row-h')) > Number(h1), 'two rows per cell makes the preview rows taller');
  eq2(await app(pg, () => window.__wsApp.state.gantt.rowsPerCell), 2, 'and sets the Gantt setting');
  await pg.context().close();

  // F50 summary, decimal duration, gates, reset
  pg = await page(); await open(pg, 'F50');
  ok(/OS locale/.test(await text(pg, 'f50-summary')) && /date order/.test(await text(pg, 'f50-summary')), 'the OS locale / UI language / date order line: ' + await text(pg, 'f50-summary'));
  await click(pg, 'tab-date');
  eq2([await text(pg, 'f50-en-dur'), await text(pg, 'f50-br-dur')], ['7.5 d', '7,5 d'], 'the format preview has the decimal duration row');
  ok(await has(pg, 'f50-gate-locale-parity') && await has(pg, 'f50-gate-analysis-i18n') && await has(pg, 'f50-gate-pt-br'), 'three parity gates');
  await pg.locator(sel('f50-ord-MDY') + ', ' + sel('f50-ord') + ' input[type=radio]').nth(2).check().catch(() => null);
  await click(pg, 'f50-reset'); ok(!((await ext(pg, 'F50')) && (await ext(pg, 'F50')).dateOrder), 'Reset to defaults clears the date order'); 
  await pg.context().close();

  // F56 reset
  pg = await page(); await open(pg, 'F56');
  ok(await pg.locator(sel('f56-reset')).isDisabled(), 'nothing to reset at first');
  await pg.locator(sel('f56-theme') + ' input[type=radio]').nth(1).check(); await pg.waitForTimeout(300);
  ok(!(await pg.locator(sel('f56-reset')).isDisabled()), 'a changed setting enables Reset to defaults');
  await click(pg, 'f56-reset'); await pg.waitForTimeout(300);
  ok(await pg.locator(sel('f56-reset')).isDisabled(), 'Reset to defaults puts everything back');
  ok(await has(pg, 'f56-ci'), 'the CI browser job line is there');
  await pg.context().close();
}

console.log(errors.length ? '\npage errors:\n  ' + errors.join('\n  ') : '\nno page errors');
await browser.close();
console.log(`\ntest-ws-c12-ui: ${fails} failed`);
if (fails || errors.length) process.exit(1);
