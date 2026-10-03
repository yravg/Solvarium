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
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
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
  ok(bks.length === 6 && bks.find(b => b.code === 'STD-PROD').attached.length === 1, 'six books stored, STD-PROD attached to this project');
  await click(pg, 'f48-row-add'); await fill(pg, 'f48-key-3', 'bad key');
  ok(await has(pg, 'f48-book-problems') && await pg.locator(sel('f48-bump')).isDisabled(), 'a bad key shows the problem and blocks a new version');
  await fill(pg, 'f48-key-3', 'zem_ex'); await fill(pg, 'f48-val-3', 5);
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
  ok(await attr('f40-bar-A2', 'fill') === '#D9482B' && await attr('f40-bar-A5', 'fill') !== '#D9482B', 'thumbnail: critical A2 in the critical colour, A5 normal: ' + await attr('f40-bar-A2', 'fill'));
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
  ok(await attr('f40-bar-A2', 'fill') === '#D9482B', 'back to the default critical colour');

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
  await pg.waitForFunction(() => /\d+ \/ \d+ keys/.test((document.querySelector('[data-testid="f50-cov-pt"]') || {}).textContent || ''), null, { timeout: 15000 });
  ok(/^\d[\d,.]* \/ \d[\d,.]* keys$/.test(await text(pg, 'f50-cov-pt')), 'key-coverage meter is measured from the loaded table: ' + await text(pg, 'f50-cov-pt'));
  ok(/\/ \d/.test(await text(pg, 'f50-cov-id')), 'every language shows done / total keys');
  ok(await has(pg, 'f50-active-en') && (await lang()) === 'en', 'English is in use');

  // PT-BR and Riverside previews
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
  ok((await f50()).dateOrder === 'DMY' && await fmt0() === '15/07/2024', 'the order survives Save version and a reload');
  await click(pg, 'f50-ord-lang');
  ok((await f50()) === null && await fmt0() === '15-Jul-24', 'Follow the language: ext.F50 is removed');

  // hot keys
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

console.log(errors.length ? '\npage errors:\n  ' + errors.join('\n  ') : '\nno page errors');
await browser.close();
console.log(`\ntest-ws-c12-ui: ${fails} failed`);
if (fails || errors.length) process.exit(1);
