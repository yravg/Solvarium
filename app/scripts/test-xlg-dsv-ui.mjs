// XLG-20..59 DSV book windows (F118 DSV schedule, F119 DSV logbook and charter, F120 DSV dashboard and S-curve, F121 DSV registers and
// book health) UI smoke in the workspace harness (dev server, UI_URL) on the synthetic sample book: Load sample, every tab renders with no
// raw string key, the numbers on screen equal the models of workspace/logic/dsvStore.js, a rename decision and its undo, the Charter /
// S-Curve / Solvarium Report downloads, a punch close refused without evidence, Ignore refused without a reason, then a real .xlsx written
// by scripts/xlg-dsv-xlsx.mjs imported through the file input (source chip, charter #N/A error) and a broken file refused with a visible
// error. No page errors. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33041 --strictPort &  UI_URL=http://localhost:33041 node scripts/test-xlg-dsv-ui.mjs
import { chromium } from 'playwright';
import { writeFileSync, mkdtempSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dsvBook } from './xlg-dsv-synth.mjs';
import { writeBookXlsx, writeFolderXlsx } from './xlg-dsv-xlsx.mjs';
import { dsvFolder } from './xlg-dsv-synth.mjs';
import { ganttModel, regModel, healthModel } from '../src/workspace/logic/dsvStore.js';
import { readDsvBook } from '../src/io/xlsxDsvBook.js';
import { readTemplate } from '../src/analysis/xlg/bookHealth.js';
import { dayCheck } from '../src/analysis/xlg/dsvLog.js';

const BASE = process.env.UI_URL || 'http://localhost:33041';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const ST = { loaded: true };
const G = ganttModel(ST, null), R = regModel(ST, null), H = healthModel(ST, null);
const dir = mkdtempSync(join(tmpdir(), 'xlg-dsv-ui-'));
const good = join(dir, 'DSV book.xlsx'), bad = join(dir, 'broken.xlsx');
writeFileSync(good, writeBookXlsx(dsvBook(), { personal: 'Crew detail' }));
writeFileSync(bad, new Uint8Array([1, 2, 3]));
const folderDir = join(dir, 'folder');
mkdirSync(folderDir);
for (const f of writeFolderXlsx(dsvFolder())) writeFileSync(join(folderDir, f.name), f.bytes);
writeFileSync(join(folderDir, 'readme.txt'), 'not a book');

const browser = await chromium.launch();
const errors = [];
async function open(ctx, f) {
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(f + ': ' + e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(f.toLowerCase()), { timeout: 20000 });
  return pg;
}
const kpi = (pg, id) => pg.innerText(T(id) + ' b');
// XLG-33 / 49 / 58: Write into book saves a copy; the saved file is read back with the same reader the import uses
async function write(pg, id, msg) {
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(T(id))]);
  const book = readDsvBook(new Uint8Array(readFileSync(await d.path())));
  return { name: d.suggestedFilename(), book, msg: await pg.locator(T(msg) + '[role="status"]').innerText() };
}
const noKeys = async (pg, what) => { const s = await pg.innerText(T(what.split(' ')[0].toLowerCase())); ok(!/ws\.[a-z0-9]+\./.test(s), what + ': no raw string key on screen', (s.match(/ws\.[a-z0-9]+\.[a-z0-9_]+/) || [])[0]); };
async function tabs(pg, f, list) { for (const v of list) { await pg.click(T('tab-' + v)); await pg.waitForTimeout(150); await noKeys(pg, f + ' ' + v); } }

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });

  // --- F118
  let pg = await open(ctx, 'F118');
  ok(await pg.locator(T('f118-load')).count() === 1, 'F118: empty state offers Load sample');
  await pg.click(T('f118-load'));
  await pg.waitForSelector(T('f118-gantt'));
  ok(await pg.innerText(T('f118-src')) === 'Sample book', 'F118: the source chip says Sample book');
  await noKeys(pg, 'F118 gantt');
  await tabs(pg, 'F118', ['links']);
  ok(await kpi(pg, 'f118-l-links') === String(G.links.counts.links), 'XLG-22: link count from the formulas equals the model', await kpi(pg, 'f118-l-links'));
  await tabs(pg, 'F118', ['cutoffs']);
  // XLG-24: a real folder of 23 books (and a text file) through the folder input
  await pg.setInputFiles(T('f118-folder-input'), folderDir);
  await pg.waitForFunction(() => /23 books read/.test((document.querySelector('[data-testid="f118-msg"]') || {}).innerText || ''), null, { timeout: 30000 });
  ok(await kpi(pg, 'f118-files') === '23' && await kpi(pg, 'f118-cutoffs') === '12', 'XLG-24: the imported folder gives 23 books and 12 cut-offs', [await kpi(pg, 'f118-files'), await kpi(pg, 'f118-cutoffs')]);
  await pg.click(T('f118-folder-drop'));
  await tabs(pg, 'F118', ['diff']);
  if (await pg.locator(T('f118-same')).count()) {
    const before = await pg.locator(T('f118-same')).count();
    await pg.locator(T('f118-same')).first().click();
    await pg.waitForSelector(T('f118-decided'));
    ok(await pg.locator(T('f118-same')).count() === before - 1, 'XLG-29: Same on a rename to confirm moves it to the decided list');
    await pg.locator(T('f118-undecide')).first().click();
    await pg.waitForFunction((n) => document.querySelectorAll('[data-testid="f118-same"]').length === n, before, { timeout: 5000 });
    ok(true, 'XLG-29: Undo puts the pair back to confirm');
  } else ok(false, 'XLG-29: the sample has renames to confirm');
  await pg.close();

  // --- F119
  pg = await open(ctx, 'F119');
  await pg.click(T('f119-load'));
  await pg.waitForSelector(T('f119-log'));
  await noKeys(pg, 'F119 log');
  ok(Number((await kpi(pg, 'f119-rows')).replace(/,/g, '')) > 0, 'XLG-32: the Logbook rows are read');
  {
    const w = await write(pg, 'f119-write-log', 'f119-msg'), R2 = readTemplate(w.book);
    ok(/\(sample, Solvarium\)\.xlsx$/.test(w.name) && /rows/.test(w.msg), 'XLG-33: Write into book saves a copy and says what it wrote', [w.name, w.msg]);
    ok(dayCheck(R2.log.rows, { end: R2.log.end }).flagged.length === 0, 'XLG-33: the saved book reads 24.0 h on every day');
  }
  await tabs(pg, 'F119', ['charter']);
  const [d1] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f119-export'))]);
  ok(/Charter summary\.xlsx$/.test(d1.suggestedFilename()), 'XLG-37: Charter summary downloads as .xlsx', d1.suggestedFilename());
  await pg.close();

  // --- F120
  pg = await open(ctx, 'F120');
  await pg.click(T('f120-load'));
  await pg.waitForSelector(T('f120-dpr'));
  await noKeys(pg, 'F120 dash');
  ok(await pg.locator(T('f120-dpr-line')).count() > 0, 'XLG-41: the DPR block has lines');
  await tabs(pg, 'F120', ['scurve']);
  ok(await pg.locator(T('f120-curve') + ' svg, svg' + T('f120-curve')).count() > 0, 'XLG-46: the S-curve chart is drawn');
  const [d2] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f120-export'))]);
  {
    const w = await write(pg, 'f120-write-curve', 'f120-msg');
    ok(w.book.charts.some((c) => c.sheet === 'S-Curve') && w.book.sheets.find((x) => x.name === 'S-Curve (typed)').hidden, 'XLG-49: the saved book has a native chart on S-Curve and the typed sheet hidden', w.book.charts);
  }
  ok(/\.xlsx$/.test(d2.suggestedFilename()), 'XLG-46: the S-Curve sheet downloads as .xlsx', d2.suggestedFilename());
  await pg.close();

  // --- F121
  pg = await open(ctx, 'F121');
  await pg.click(T('f121-load'));
  await pg.waitForSelector(T('f121-register'));
  await noKeys(pg, 'F121 spools');
  ok(await pg.locator(T('f121-reg-tbl') + ' tbody tr').count() === R.reg.rows.length, 'XLG-50: the register lists every spool', R.reg.rows.length);
  await tabs(pg, 'F121', ['punch']);
  const open1 = R.punch.find((p) => p.status !== 'CLOSED');
  const closedBefore = Number(await kpi(pg, 'f121-closed'));
  await pg.click(T('f121-close-' + open1.no));
  ok(/evidence/i.test(await pg.innerText(T('f121-msg'))) && Number(await kpi(pg, 'f121-closed')) === closedBefore, 'XLG-54: Close without evidence is refused with a visible error');
  await pg.fill(T('f121-evidence'), 'ROV survey photo 12');
  await pg.fill(T('f121-by'), 'Contractor A');
  await pg.click(T('f121-close-' + open1.no));
  await pg.waitForFunction((n) => document.querySelector('[data-testid="f121-closed"] b').innerText === String(n), closedBefore + 1, { timeout: 5000 });
  ok(true, 'XLG-54: Close with evidence and name closes the item');
  await tabs(pg, 'F121', ['fragnet', 'health']);
  const f0 = H.F.find((f) => f.severity !== 'info') || H.F[0];
  await pg.click(T('f121-ignore-' + f0.id));
  ok(/reason/i.test(await pg.innerText(T('f121-msg'))), 'XLG-58: Ignore without a reason is refused with a visible error');
  const [d3] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f121-report'))]);
  ok(/\.xlsx$/.test(d3.suggestedFilename()), 'XLG-58: Solvarium Report downloads as .xlsx', d3.suggestedFilename());
  {
    for (const id of ['names', 'cf']) await pg.click(T('f121-fix-' + id));
    const w = await write(pg, 'f121-write-fix', 'f121-msg');
    ok(/names removed/.test(w.msg) && /format rules removed/.test(w.msg) && !/links/.test(w.msg), 'XLG-58: only the 2 ticked findings are written', w.msg);
    ok(w.book.links.length === 16, 'XLG-58: the links finding was not ticked, so every external link stays', w.book.links.length);
  }
  await tabs(pg, 'F121', ['leftovers']);

  // import a real book, then a broken one
  await pg.setInputFiles(T('f121-import-input'), bad);
  await pg.waitForSelector(T('f121-msg'));
  ok(/broken\.xlsx was not read/.test(await pg.innerText(T('f121-msg'))) && await pg.innerText(T('f121-src')) === 'Sample book', 'XLG-56: a broken file is refused with a visible error and nothing is held');
  await pg.setInputFiles(T('f121-import-input'), good);
  await pg.waitForFunction(() => document.querySelector('[data-testid="f121-src"]').innerText === 'DSV book.xlsx', null, { timeout: 15000 });
  ok(true, 'XLG-56: an imported .xlsx becomes the source');
  await tabs(pg, 'F121', ['health', 'spools']);
  await pg.click(T('f121-drop'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f121-src"]').innerText === 'Sample book', null, { timeout: 5000 });
  ok(true, 'Drop goes back to the sample');
  await pg.close();

  pg = await open(ctx, 'F119');
  await pg.click(T('f119-load'));
  await pg.setInputFiles(T('f119-import-input'), good);
  await pg.waitForFunction(() => document.querySelector('[data-testid="f119-src"]').innerText === 'DSV book.xlsx', null, { timeout: 15000 });
  await pg.click(T('tab-charter'));
  ok(/#N\/A/.test(await pg.innerText(T('f119-charter-error'))), 'XLG-36: the imported book with a broken type lookup shows the charter error, no invented numbers');
  await pg.close();
} catch (e) { ok(false, 'smoke ran to the end: ' + e.message); }
await browser.close();
ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
