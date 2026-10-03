// UI smoke of cluster c12 (F40 workplace settings, F48 fragnets and reference books, F50 language and locale, F56 themes and accessibility) in the
// workspace dev harness (dev server, UI_URL). The project is the Riverside construction demo plus four norm-test activities (N1..N4, hand-computed in
// scripts/test-ws-c12.mjs), created as a saved project so Save version and a reload are real.
//
// Usage: npx vite --port 33112 & UI_URL=http://localhost:33112 node scripts/test-ws-c12-ui.mjs   (SHOTS=<dir> saves one screenshot per window)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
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
{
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

console.log(errors.length ? '\npage errors:\n  ' + errors.join('\n  ') : '\nno page errors');
await browser.close();
console.log(`\ntest-ws-c12-ui: ${fails} failed`);
if (fails || errors.length) process.exit(1);
