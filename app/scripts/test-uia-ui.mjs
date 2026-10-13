// UI smoke of the settings / i18n / a11y boards A-01 .. A-05 in the workspace dev harness (dev server, UI_URL). Synthetic data only: the harness demo project.
//   ONLY=A01,A02 runs some sections.
// Usage: npx vite --port 33711 & UI_URL=http://localhost:33711 node scripts/test-uia-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const run = (id) => !process.env.ONLY || process.env.ONLY.split(',').includes(id);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']'));

const browser = await chromium.launch();
const errors = [];
async function page(init) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const sel = (id) => '[data-testid="' + id + '"]';
const text = async (pg, id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
const has = async (pg, id) => (await pg.locator(sel(id)).count()) > 0;
const click = async (pg, id) => { await pg.locator(sel(id)).first().click(); await pg.waitForTimeout(300); };
const open = async (pg, fid) => { await pg.goto(BASE + '/ws-harness.html?f=' + fid); await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 }); await pg.waitForTimeout(300); };
const pref = (pg, fid, k) => pg.evaluate(([f, kk]) => { const v = localStorage.getItem('airl.ws.' + f + '.' + kk); return v == null ? null : JSON.parse(v); }, [fid, k]);
const css = (pg) => pg.evaluate(() => { const e = document.getElementById('airl-ws-appearance'); return e ? e.textContent : ''; });
const rootFilter = (pg) => pg.evaluate(() => getComputedStyle(document.documentElement).filter);
const token = (pg, k) => pg.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), k);

// ---------------------------------------------------------------- A-01
console.log('A-01 Contrast default and colour themes (F56)');
if (run('A01')) {
  let pg = await page();
  await open(pg, 'F56');
  ok(await has(pg, 'f56-cd') && await has(pg, 'f56-ide'), 'the contrast default and the colour themes sections are on the F56 window');
  ok(await has(pg, 'f56-cd-notice'), 'first run: the one-time notice says text colours were darkened');
  eq(await token(pg, '--muted'), '#746D54', 'the page ships the AA muted token');
  ok(/4\.55/.test(await text(pg, 'f56-cd-after')) && /3\.39/.test(await text(pg, 'f56-cd-before')), 'before / after boxes show the numbers of the mock (3.39 fails, 4.55 passes)');
  await click(pg, 'f56-cd-notice-ok');
  ok(!(await has(pg, 'f56-cd-notice')) && await pref(pg, 'F56', 'aaNotice') === true, 'OK dismisses the notice and remembers it');
  await click(pg, 'f56-cdm-original');
  ok(await pref(pg, 'F56', 'contrast') === 'original' && /--muted: #8A8264 !important/i.test(await css(pg)), 'Original palette: stored, the muted token is overridden');
  eq((await token(pg, '--muted')).toUpperCase(), '#8A8264', 'the page token really changed');
  await click(pg, 'f56-cdm-system');
  ok(await pref(pg, 'F56', 'contrast') === 'system' && /prefers-contrast: more/.test(await css(pg)), 'System: the original palette only while the OS does not ask for more contrast');
  await click(pg, 'f56-cdm-aa');
  ok(await pref(pg, 'F56', 'contrast') === 'aa' && (await css(pg)) === '', 'AA again: no css left, the stylesheet carries it');

  // the picker: sixteen cards, all AA, each applies
  const cards = pg.locator('[data-testid^="f56-ide-"][data-theme-id]');
  eq(await cards.count(), 16, 'the picker lists sixteen themes');
  ok(/16 of 16/i.test(await text(pg, 'f56-ide-count')), 'the header says 16 of 16 pass AA');
  ok(await pg.locator('[role="radiogroup"] [role="radio"]').count() >= 16, 'the cards are one radio group with names');
  await click(pg, 'f56-ide-monokai');
  ok(await pref(pg, 'F56', 'theme') === 'monokai' && /invert\(1\) hue-rotate\(180deg\)/.test(await rootFilter(pg)), 'Monokai: stored, the dark filter is applied');
  ok(await pg.locator(sel('f56-ide-monokai')).getAttribute('aria-checked') === 'true', 'the card is checked');
  ok(/pass|✓/.test(await text(pg, 'f56-ide-table')) && await has(pg, 'f56-ide-row-body'), 'the audit table of the chosen theme lists its pairs');
  await click(pg, 'f56-ide-hc-light');
  ok(await pref(pg, 'F56', 'theme') === 'hc-light' && (await rootFilter(pg)) === 'none', 'High Contrast Light: no page filter');
  ok(await has(pg, 'f56-ide-row-border'), 'a high-contrast theme also audits the border');
  await click(pg, 'f56-ide-ide-light');
  ok(/--panel: #FFFFFF/i.test(await css(pg)), 'IDE Light: its tokens are on the page');
  // every theme applies, with no page error
  for (const id of ['ide-dark', 'ide-night', 'abyss', 'kimbie-dark', 'monokai-dimmed', 'quiet-light', 'red', 'solarized-dark', 'solarized-light', 'tomorrow-night-blue', 'dark-modern', 'light-modern', 'hc-dark']) {
    await click(pg, 'f56-ide-' + id);
    if (await pref(pg, 'F56', 'theme') !== id || (await css(pg)).length < 100) ok(false, id + ' did not apply');
  }
  ok(true, 'the other thirteen themes each apply');
  await pg.close();

  // cold start: the saved named theme is on in the real app
  pg = await page(() => { try { localStorage.setItem('airl.ws.F56.theme', JSON.stringify('solarized-dark')); localStorage.setItem('airl.ws.F56.aaNotice', 'true'); } catch { /* none */ } });
  await pg.goto(BASE + '/');
  await pg.waitForTimeout(2500);
  ok(/invert\(1\) hue-rotate\(180deg\)/.test(await rootFilter(pg)), 'cold start: the saved Solarized Dark is applied before any window opens');
  await pg.close();
}

// ---------------------------------------------------------------- A-02
console.log('A-02 Screen reader names and keyboard coverage (F09 Table)');
if (run('A02')) {
  const pg = await page();
  await pg.goto(BASE + '/ws-harness.html?f=F09');
  await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 30000 });
  if (await pg.evaluate(() => window.__wsApp.project.key !== 'construction')) { await pg.evaluate(() => window.__wsApp.initDataset('construction', false)); await pg.waitForFunction(() => window.__wsApp.project.key === 'construction'); await pg.waitForTimeout(400); }
  await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.F09')) localStorage.removeItem(k); });
  await pg.reload(); await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 30000 }); await pg.waitForSelector(sel('f09-cell-A4-dur'), { timeout: 15000 });
  const cell = (id, col) => sel('f09-cell-' + id + '-' + col);
  const active = () => pg.evaluate(() => { const e = document.activeElement, tr = e && e.closest ? e.closest('tr') : null; return { tid: e ? e.getAttribute('data-testid') : null, row: tr ? +tr.getAttribute('aria-rowindex') : null, col: e ? +e.getAttribute('aria-colindex') : null, tag: e ? e.tagName : null }; });
  const press = async (k) => { await pg.keyboard.press(k); await pg.waitForTimeout(250); };
  const attr = (loc, a) => pg.locator(loc).first().getAttribute(a);

  eq(await attr('[data-testid="f09-grid"]', 'role'), 'grid', 'the table is a grid');
  eq(await attr('[data-testid="f09-grid"]', 'aria-label'), 'Activities', 'named by the view: "Activities, grid"');
  const rc = +(await attr('[data-testid="f09-grid"]', 'aria-rowcount')), cc = +(await attr('[data-testid="f09-grid"]', 'aria-colcount'));
  ok(rc > 10 && cc >= 8, 'aria-rowcount ' + rc + ' (data rows + header) and aria-colcount ' + cc + ' (columns + gutter)');
  const desc = await pg.evaluate(() => { const g = document.querySelector('[data-testid="f09-grid"]'); const e = document.getElementById(g.getAttribute('aria-describedby')); return e ? e.textContent : ''; });
  ok(/Arrow keys move/.test(desc) && /F6 leaves the grid/.test(desc), 'the description names the arrow keys and F6 as the way out: ' + desc);
  const lab = await attr(cell('A4', 'dur'), 'aria-label');
  ok(/^[^,]+, 8 (working )?days, A4 [^,]+, row \d+ of \d+, editable, critical$/.test(lab), 'A4 duration cell: ' + lab);
  ok(/, calculated, critical$/.test(await attr(cell('A4', 'tf'), 'aria-label')) && /^\S.*, 0 (working )?days, /.test(await attr(cell('A4', 'tf'), 'aria-label')), 'a calculated cell says calculated: ' + await attr(cell('A4', 'tf'), 'aria-label'));
  eq([await attr(cell('A4', 'id'), 'role'), await attr(cell('A4', 'name'), 'role'), await attr(cell('A4', 'dur'), 'role')], ['rowheader', 'rowheader', 'gridcell'], 'ID and Name are row headers, the rest grid cells');
  ok(+(await attr(cell('A4', 'dur'), 'aria-colindex')) >= 4 && +(await attr('[data-testid="f09-row-A4"]', 'aria-rowindex')) > 2, 'cells and rows carry absolute aria-colindex and aria-rowindex');
  eq(await pg.locator('[data-testid="f09-grid"] td[tabindex="0"]').count(), 1, 'one tab stop in the grid (roving tabindex)');
  eq(await attr('[data-testid="f09"]', 'tabindex'), '-1', 'the window shell itself is not a second tab stop');

  // click a cell, then drive it by keyboard only
  await pg.locator(cell('A4', 'dur')).click(); await pg.waitForTimeout(250);
  eq((await active()).tid, 'f09-cell-A4-dur', 'a click puts focus on the cell');
  ok(await attr('[data-testid="f09-row-A4"]', 'aria-selected') === 'true', 'the clicked row is aria-selected');
  const r0 = (await active()).row, c0 = (await active()).col;
  await press('ArrowDown'); eq([(await active()).row, (await active()).col], [r0 + 1, c0], 'ArrowDown moves one row and keeps the column');
  await press('ArrowUp'); eq((await active()).tid, 'f09-cell-A4-dur', 'ArrowUp comes back');
  await press('End'); const end = await active(); ok(end.row === r0 && end.col === cc, 'End: last cell in the row (colindex ' + end.col + ' of ' + cc + ')');
  await press('Home'); const home = await active(); ok(home.row === r0 && home.col === 2, 'Home: first cell in the row (colindex ' + home.col + ')');
  await press('Control+End'); const ce = await active(); ok(ce.row === rc && ce.col === cc, 'Ctrl+End: last cell in the grid (row ' + ce.row + ' of ' + rc + ', col ' + ce.col + ')');
  await press('Control+Home'); const ch = await active(); ok(ch.row === 2 && ch.col === 2, 'Ctrl+Home: first cell in the grid (row ' + ch.row + ')');
  await press('PageDown'); const pd = await active(); ok(pd.row > 8 && pd.row < rc, 'PageDown: a screen of rows down (row ' + pd.row + ')');
  await press('PageUp'); const pu = await active(); ok(pu.row < pd.row, 'PageUp: back up (row ' + pu.row + ')');
  await pg.locator(cell('A4', 'dur')).click(); await pg.waitForTimeout(200);
  await press('Tab'); const tb = await active(); ok(tb.row === r0 && tb.col === c0 + 1, 'Tab: next cell, still in the grid (col ' + tb.col + ')');
  await press('Shift+Tab'); eq((await active()).tid, 'f09-cell-A4-dur', 'Shift+Tab: back');

  // the column menu from the keyboard
  await press('ContextMenu');
  ok(await pg.locator(sel('f09-menu')).count() === 1 && (await pg.evaluate(() => !!document.activeElement.closest('[data-testid="f09-menu"]'))), 'the Menu key opens the column menu and puts focus in it');
  const m0 = await pg.evaluate(() => document.activeElement.textContent); await press('ArrowDown');
  ok(await pg.evaluate((m) => document.activeElement.textContent !== m, m0), 'ArrowDown moves between the menu items');
  await press('Escape');
  ok(await pg.locator(sel('f09-menu')).count() === 0 && (await active()).tid === 'f09-cell-A4-dur', 'Escape closes the menu and focus returns to the cell');
  await press('Escape');

  // sort state is spoken
  await pg.locator(sel('f09-h-dur') + ' .h').click(); await pg.waitForTimeout(200);
  await pg.locator(sel('f09-menu') + ' button').filter({ hasText: /^Sort ascending/ }).first().click(); await pg.waitForTimeout(300);
  eq(await attr(sel('f09-h-dur'), 'aria-sort'), 'ascending', 'sorted column: aria-sort ascending');
  ok(/column \d+ of \d+, sorted ascending$/.test(await attr(sel('f09-h-dur'), 'aria-label')), 'its name says sorted ascending: ' + await attr(sel('f09-h-dur'), 'aria-label'));
  eq(await attr(sel('f09-h-name'), 'aria-sort'), 'none', 'another column: aria-sort none');
  await pg.locator(sel('f09-sort-clear')).click(); await pg.waitForTimeout(200);

  // editing is named, Escape returns focus to the cell
  await pg.locator(cell('A4', 'dur')).click(); await press('Enter');
  eq(await attr(sel('f09-editor'), 'aria-label'), 'Editing Dur. Enter commits, Escape cancels', 'the editor is named: Editing Dur. Enter commits, Escape cancels');
  await press('Escape'); eq((await active()).tid, 'f09-cell-A4-dur', 'Escape cancels the edit and returns focus to the cell');
  // a refused edit stays an alert
  await pg.locator(cell('A13', 'dur')).dblclick(); await pg.fill(sel('f09-editor'), '-2'); await press('Enter');
  eq(await attr(sel('f09-cellerr'), 'role'), 'alert', 'a refused edit is announced as an alert with the reason in the cell');
  await press('Escape');

  // group rows: expanded state on the row
  const grp = pg.locator('tr.grp').first();
  eq(await grp.getAttribute('aria-expanded'), 'true', 'a group row is aria-expanded');
  ok(/group of \d+ rows, expanded$/.test(await grp.locator('td').nth(1).getAttribute('aria-label')), 'its cell is named with the count and state: ' + await grp.locator('td').nth(1).getAttribute('aria-label'));

  // an empty table keeps one focusable header and says why
  await pg.evaluate(async () => { const { bus } = await import('/src/workspace/components/useBus.js'); bus.set('filter', { ids: ['__none__'], chips: [] }); });
  await pg.waitForTimeout(600);
  ok(await has(pg, 'f09-empty') && /No rows match the filter/.test(await text(pg, 'f09-empty')), 'an empty table says why: ' + await text(pg, 'f09-empty'));
  eq(await pg.locator('[data-testid="f09-grid"] th[tabindex="0"]').count(), 1, 'one focusable header stays so the keyboard is not lost');
  eq(await attr('[data-testid="f09-grid"]', 'aria-rowcount'), '1', 'announced as a grid with 0 data rows');
  await pg.close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log('\ntest-uia-ui: ' + fails + ' failed');
process.exit(fails ? 1 : 0);
