// XLG-232 / XLG-233 UI: the Sync and Workbook panes on the synthetic vessel workbook (scripts/xlg-synth.mjs). Before the import every pane says how
// to link a book; import, open Excel sync on cmd 'ripple' (the preview is on: +5 on PFAA JKT moves the three HLV bars), push, then each pane
// shows the hand-computed state of test-xlg-book.mjs: write-back 3 merges / 2 names / 5 NTP cells, name map 2 follow, NTP 5 moved, trace of
// NTP!B2 with the moved name, revisions 3 bars moved, the layout of the book, and the paint break resolved by Link after (1 -> 0 breaks).
// Usage: node scripts/test-xlg-book-ui.mjs (dev server; UI_URL, default :33033).
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { synthBook } from './xlg-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const tid = (s) => `[data-testid="${s}"]`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xlg-book-ui-')), file = path.join(dir, 'synthetic-vessels.xlsm');
fs.writeFileSync(file, new Uint8Array(synthBook().book));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.addInitScript(() => { try { localStorage.setItem('airl.import.prefs.v1', JSON.stringify({ askSheet: false })); } catch { /* private mode */ } });
const open = async (id, props) => pg.evaluate(([f, p]) => window.__wsApp.wsOpen(f, p), [id, props || {}]);
const text = async (s) => (await pg.locator(tid(s)).first().innerText()).replace(/\s+/g, ' ');
try {
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop');
  await pg.waitForFunction(() => window.__wsApp && typeof window.__wsApp.wsOpen === 'function', null, { timeout: 60000 });
  await open('F149');
  await pg.waitForSelector(tid('f149-empty'), { timeout: 20000 });
  ok(/No vessel Gantt workbook is linked/.test(await text('f149-empty')) && await pg.locator(tid('f149-tolink')).count() === 1, 'no book: the pane says how to link one, with a Link button');

  await pg.setInputFiles(tid('import-input'), file);
  await pg.click(tid('import-preview-confirm'));
  await pg.waitForSelector(tid('import-panel'), { timeout: 60000 });
  await pg.locator(tid('import-panel') + ' button[title="Close"]').click();

  await open('F114', { cmd: 'ripple' });
  await pg.waitForSelector(tid('f114-ripple'), { timeout: 20000 });
  ok(await pg.isChecked(tid('f114-preview')), "cmd 'ripple': the ripple preview is on");
  await pg.locator('[data-testid^="f114-bar-"]', { hasText: 'PFAA JKT' }).click();
  await pg.fill(tid('f114-days'), '5');
  await pg.waitForSelector(tid('f114-ripple-list'));
  const rip = await text('f114-ripple-list');
  ok(/Ripple: 3 bars move/.test(rip) && /HLV finishes/.test(rip) && /\+5 d\)/.test(rip), 'ripple preview of +5: 3 bars move, HLV finish +5 d: ' + rip);
  await pg.click(tid('f114-push'));
  await pg.waitForSelector(tid('f114-note'), { timeout: 10000 });
  ok(true, 'push +5: the paint break shows in Excel sync');

  await open('F146', { cmd: 'preview' });
  await pg.waitForSelector(tid('f146-rows'), { timeout: 20000 });
  ok(/3/.test(await text('f146-k-merges')) && /2/.test(await text('f146-k-names')) && await pg.locator(tid('f146-row')).count() === 10, 'write-back preview: 3 merges, 2 names, 10 cell changes');
  await pg.click(tid('f146-f-ntp'));
  ok(await pg.locator(tid('f146-row')).count() === 5, 'NTP filter: 5 milestone cells');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(tid('f146-save'))]);
  ok(/-solvarium\.xlsm$/.test(dl.suggestedFilename()), 'Save and download: ' + dl.suggestedFilename());

  await open('F148', { cmd: 'map' });
  await pg.waitForSelector(tid('f148-rows'), { timeout: 20000 });
  ok(/2/.test(await text('f148-k-follows')) && /1/.test(await text('f148-k-kept')), 'name map: 2 follow their bars, 1 kept');
  await pg.locator(tid('f148-row'), { hasText: 'JKT_PFAA' }).locator('button').click();
  ok(/'REV'!\$H\$9/.test(await text('f148-detail')) && await pg.locator(tid('f148-reader')).count() === 1, 'JKT_PFAA: new ref H9, read by one milestone cell');

  await open('F149', { cmd: 'ntp' });
  await pg.waitForSelector(tid('f149-rows'), { timeout: 20000 });
  ok(/^.*6 \/ 6/.test(await text('f149-k-read')) && /5/.test(await text('f149-k-moved')), 'NTP: 6 / 6 computed, 5 moved');
  await pg.locator(tid('f149-row')).first().locator('button').click();
  ok(await pg.locator(tid('f149-step')).count() === 6 && /2027-01-14/.test(await text('f149-result')), 'NTP!B2 explained in 6 steps, result 2027-01-14 (serial 46401)');
  const [csv] = await Promise.all([pg.waitForEvent('download'), pg.click(tid('f149-csv'))]);
  const lines = fs.readFileSync(await csv.path(), 'utf8').trim().split(/\r\n/);
  ok(/-ntp\.csv$/.test(csv.suggestedFilename()) && lines[0] === 'sheet,cell,label,before,now,delta,how' && lines.length === 7, 'Export milestone table: header + 6 rows in ' + csv.suggestedFilename());

  await open('F150', { cmd: 'precedents', cell: 'NTP!B2' });
  await pg.waitForSelector(tid('f150-steps'), { timeout: 20000 });
  ok(await pg.locator(tid('f150-step')).count() === 6 && await pg.locator(tid('f150-moved')).count() === 1, 'trace precedents of NTP!B2: 6 steps, JKT_PFAA marked as moved');
  await pg.click(tid('f150-tab-dependents'));
  ok(await pg.locator(tid('f150-dep')).count() === 1 && /B3/.test(await text('f150-deps')), 'dependents of NTP!B2: B3');

  await open('F151', { cmd: 'compare' });
  await pg.waitForSelector(tid('f151-k-moved'), { timeout: 20000 });
  ok(/3/.test(await text('f151-k-moved')) && /5/.test(await text('f151-k-ntp')), 'revisions: 3 bars moved, 5 milestone deltas');

  await open('F147', { cmd: 'link' });
  await pg.waitForSelector(tid('f147-linked'), { timeout: 20000 });
  await pg.click(tid('f147-show'));
  ok(/2/.test(await text('f147-m-date')) && /2027-01-09/.test(await text('f147-m-date')), 'link: date row 2 from 2027-01-09');
  await pg.click(tid('f147-next'));
  ok(/PFAA TS/.test(await text('f147-unnamed')), 'check: PFAA TS has no name');

  await open('F145', { cmd: 'resolve' });
  await pg.waitForSelector(tid('f145-apply'), { timeout: 20000 });
  ok(/Sequence breaks 1 -> 0/.test(await text('f145-opt-link')), 'resolve: Link after takes the breaks 1 -> 0');
  await pg.click(tid('f145-apply'));
  await pg.waitForSelector(tid('f145-none'), { timeout: 10000 });
  ok(true, 'Apply: no break left');
  await pg.click(tid('f145-tab-rules'));
  ok(/No platform breaks/.test(await text('f145-result')), 'rules view: Check now finds no break');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join('; ') : ''));
} catch (e) { ok(false, 'run: ' + e.message.split('\n')[0]); }
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `test-xlg-book-ui: ${fails} failed` : 'test-xlg-book-ui: all passed');
process.exit(fails ? 1 : 0);
