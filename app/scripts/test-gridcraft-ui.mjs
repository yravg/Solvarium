// F182 GridCraft window, browser half of test:gridcraft: the frame starts, a workbook opens in it, a save lands as a pending change with a
// visible diff (never an edit), accept / reject / undo work, and messages from the wrong window are ignored. Synthetic workbook only.
// Needs the GridCraft output (node scripts/build-gridcraft.mjs); without it the missing-output message is checked and the rest is skipped.
// Usage: node node_modules/vite/bin/vite.js --port 33140 --strictPort &   UI_URL=http://localhost:33140 node scripts/test-gridcraft-ui.mjs
// Not port 33033. Env: GC_REAL_SAVE=1 also tries Ctrl+S on a typed cell in the real grid (canvas, so best effort).
import { chromium } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { writeXlsx } from '../src/analysis/quality/xlsx.ts';
import { OUT, STAMP } from './build-gridcraft.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33140';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const have = existsSync(join(OUT, 'index.html')) && existsSync(join(OUT, STAMP));
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const book = (rows) => Buffer.from(writeXlsx([{ name: 'Plan', rows }]));
const v0 = book([['Task', 'Days'], ['A', 3], ['B', 4]]);
const v1 = book([['Task', 'Days'], ['A', 5], ['B', 4], ['C', 2]]);

const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, n + '.png') }); };

  // 1. missing output: a clear message, no frame
  await pg.route('**/gridcraft/gridcraft.build.json', (r) => r.fulfill({ status: 404, body: 'no' }));
  await pg.goto(BASE + '/ws-harness.html?f=F182');
  await pg.waitForSelector(T('f182'), { timeout: 60000 });
  await pg.waitForSelector(T('f182-missing'), { timeout: 15000 });
  ok(/GridCraft/.test(await pg.innerText(T('f182-missing'))) && await pg.locator(T('f182-frame')).count() === 0, 'missing output: a clear message and no frame');
  await pg.unroute('**/gridcraft/gridcraft.build.json');

  if (!have) console.log('  SKIP  no GridCraft output in app/public/gridcraft (run node scripts/build-gridcraft.mjs): frame checks not run');
  else {
    // 2. the frame starts and a workbook opens
    await pg.goto(BASE + '/ws-harness.html?f=F182');
    await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 90000 });
    await pg.waitForSelector(T('f182-frame'), { timeout: 30000 });
    await pg.waitForSelector(T('f182-frame') + '[data-ready="1"]', { timeout: 120000 });
    ok(true, 'the frame loads GridCraft and says ready');
    ok(await pg.locator(T('f182-none')).count() === 1, 'nothing is pending at the start');
    ok(await pg.locator(T('f182-undo')).isDisabled(), 'undo is off until something is accepted');
    await pg.setInputFiles(T('f182-open-input'), { name: 'Plan.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: v0 });
    await pg.waitForFunction(() => /Plan\.xlsx/.test(document.querySelector('[data-testid="f182-book"]')?.textContent || ''), null, { timeout: 15000 });
    ok(true, 'the workbook is the accepted book of the window');
    await pg.waitForTimeout(1500);
    await shot('f182-open');
    const frame = pg.frames().find((f) => /gridcraft\/index\.html/.test(f.url()));
    ok(!!frame, 'the frame is the same-origin GridCraft page', pg.frames().map((f) => f.url()));

    // 3. a message from the wrong window is ignored (the top page is not the frame)
    await pg.evaluate((bytes) => window.postMessage({ type: 'gridcraft:save', name: 'Evil.xlsx', bytes: new Uint8Array(bytes) }, location.origin), [...v1]);
    await pg.waitForTimeout(400);
    ok(await pg.locator(T('f182-pending')).count() === 0, 'a save posted by the page itself, not the frame, is ignored');

    // 4. a save from the frame becomes a pending change with a diff
    const save = (bytes) => frame.evaluate((b) => window.parent.postMessage({ type: 'gridcraft:save', name: 'Plan.xlsx', bytes: new Uint8Array(b).buffer }, location.origin), [...bytes]);
    if (process.env.GC_REAL_SAVE) {
      console.log('  info  GC_REAL_SAVE: typing in the real grid');
      const fb = await pg.locator(T('f182-frame')).boundingBox(); // offsets are for the 1400x950 viewport: OK of the "no styles part" notice, then cell B2
      await pg.mouse.click(fb.x + 709, fb.y + 313); await pg.waitForTimeout(400);
      await pg.mouse.click(fb.x + 105, fb.y + 264); await pg.waitForTimeout(300);
      await pg.keyboard.type('99'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
      await pg.keyboard.press('Control+S');
      await pg.waitForTimeout(2500); await shot('f182-real-save');
      const real = await pg.locator(T('f182-pending')).count();
      console.log('  info  real save pending: ' + real);
      if (real) { ok(/B2/.test(await pg.innerText(T('f182-diff'))), 'real Ctrl+S in the grid lands as a pending change'); await pg.click(T('f182-reject')); await pg.waitForSelector(T('f182-none')); }
    }
    await save(v1);
    await pg.waitForSelector(T('f182-pending'), { timeout: 15000 });
    ok(/3/.test(await pg.innerText(T('f182-pending'))), 'a save lands as a pending change that names its cell count');
    const rows = (await pg.innerText(T('f182-diff'))).replace(/\s+/g, ' ');
    ok(/B2/.test(rows) && /A4/.test(rows) && /\b5\b/.test(rows), 'the diff lists the changed cells by address with was and now', rows);
    ok(/Plan\.xlsx/.test(await pg.innerText(T('f182-book'))), 'the accepted book did not change before review');
    ok(await pg.locator(T('f182-accept')).isEnabled() && await pg.locator(T('f182-reject')).isEnabled(), 'accept and reject are offered');
    await shot('f182-pending');

    // 5. reject drops it and reloads the grid with the accepted book
    await pg.fill(T('f182-reason'), 'wrong sheet');
    await pg.click(T('f182-reject'));
    await pg.waitForSelector(T('f182-none'), { timeout: 5000 });
    ok(/Rejected C-\d+: wrong sheet/.test(await pg.innerText(T('f182-log'))), 'reject is logged with its reason');
    ok(await pg.locator(T('f182-undo')).isDisabled(), 'undo stays off: nothing was accepted');

    // 6. accept makes it the book, undo brings the old one back
    await save(v1);
    await pg.waitForSelector(T('f182-pending'), { timeout: 15000 });
    await pg.click(T('f182-accept'));
    await pg.waitForSelector(T('f182-none'), { timeout: 5000 });
    ok(/Accepted C-\d+/.test(await pg.innerText(T('f182-log'))) && await pg.locator(T('f182-undo')).isEnabled(), 'accept is logged and undo is offered');
    await save(v0);
    await pg.waitForSelector(T('f182-pending'), { timeout: 15000 });
    ok(/3/.test(await pg.innerText(T('f182-pending'))), 'a later save diffs against the accepted book, not the first one');
    await pg.click(T('f182-undo'));
    await pg.waitForSelector(T('f182-none'), { timeout: 5000 });
    ok(/Undid/.test(await pg.innerText(T('f182-log'))) && await pg.locator(T('f182-undo')).isDisabled(), 'undo is logged, the earlier book is back and the pending change is cleared');
    await shot('f182-after-undo');

    // 7. steps 6 + 7: "Open in Milestone" is absent without the ticket endpoint and works with it (fake window, mocked endpoints)
    ok(await pg.locator(T('f182-milestone')).count() === 0, 'no ticket endpoint (and no organisation): no Open in Milestone button');
    const MS = 'https://milestone.test';
    let asked = null;
    await pg.route('**/api/auth/ticket/available', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true, audiences: [MS] }) }));
    await pg.route('**/api/auth/ticket', (r) => { asked = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ticket: 'v1.' + Buffer.from(JSON.stringify({ jti: 'jti-ui-test-0001' })).toString('base64url') + '.sig', url: MS + '/#/crafts?p=1&t=x', expiresAt: 'later' }) }); });
    await pg.route(MS + '/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>ms</title>' }));
    await pg.evaluate(async () => {
      const a = await import('/src/projects/auditLog.ts'); a.setAuditContext({ user: 'ana@example.com', org: 5 });
      window.__wsApp.projActive = () => ({ project: { id: 1 } });
      const f = document.createElement('iframe'); f.id = 'fake-ms'; f.style.display = 'none'; document.body.appendChild(f);
      window.open = () => f.contentWindow;
    });
    await pg.setInputFiles(T('f182-open-input'), { name: 'Plan.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: v0 }); // a new book re-renders the window
    await pg.waitForSelector(T('f182-milestone'), { timeout: 15000 });
    ok(true, 'with the endpoint, an organisation and a book the Open in Milestone button shows');
    await Promise.all([
      pg.waitForEvent('framenavigated', frame => frame.url() === MS + '/#/crafts?p=1&t=x'),
      pg.click(T('f182-milestone')),
    ]);
    await pg.waitForFunction(() => /Opening Milestone/.test(document.querySelector('[data-testid="f182-milestone-note"]')?.textContent || ''), null, { timeout: 5000 });
    ok(asked && asked.org === 5 && asked.project === 1 && asked.audience === MS && asked.workbook.name === 'Plan.xlsx' && /^[0-9a-f]{64}$/.test(asked.workbook.sha256) && asked.workbook.size === v0.length, 'the press asks for a ticket naming organisation, project, audience and the workbook meta', asked);
    await pg.evaluate((o) => { const w = document.getElementById('fake-ms').contentWindow; window.dispatchEvent(new MessageEvent('message', { source: w, origin: 'https://evil.test', data: { type: 'milestone:ready', jti: 'jti-ui-test-0001' } })); window.dispatchEvent(new MessageEvent('message', { source: w, origin: o, data: { type: 'milestone:ready', jti: 'jti-ui-test-0001' } })); }, MS);
    await pg.waitForFunction(() => /Sent Plan\.xlsx/.test(document.querySelector('[data-testid="f182-milestone-note"]')?.textContent || ''), null, { timeout: 5000 });
    ok(true, 'the workbook is sent after the ready message from the Milestone origin (the one from another origin was ignored)');
  }
  ok(!errors.length, 'no page errors', errors.slice(0, 3));
} finally { await browser.close(); }
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
