// UI smoke of the settings / i18n / a11y boards A-01 .. A-05 in the workspace dev harness (dev server, UI_URL). Synthetic data only: the harness demo project.
//   ONLY=A01,A02 runs some sections.
// Usage: npx vite --port 33711 & UI_URL=http://localhost:33711 node scripts/test-uia-ui.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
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
  eq(await token(pg, '--muted'), '#636363', 'the page ships the AA muted token');
  eq(await text(pg, 'f56-cd-before-dur'), '3.53 : 1 ✕', 'the original duration text fails AA');
  eq(await text(pg, 'f56-cd-after-dur'), '5.51 : 1 ✓', 'the B1 duration text passes AA');
  // the audit table: old switch column, result pills, now / proposed counts, the footnote
  ok(/light 3 of 8, dark 7 of 8/.test(await text(pg, 'f56-con-now')) && /8 of 8/.test(await text(pg, 'f56-con-prop')), 'audit chips: original light 3 of 8, dark 7 of 8; AA 8 of 8');
  ok(/2\.85/.test(await text(pg, 'f56-con-s-critical')) && /4\.67/.test(await text(pg, 'f56-con-s-mutedPanel')), 'the previous AA switch still fails critical text and fixes muted text on the B1 panel');
  ok(/Fail/.test(await text(pg, 'f56-con-res-dim')) && /Pass/.test(await text(pg, 'f56-con-res-body')), 'result pills: original Fail / AA Pass');
  ok(/bold cells/.test(await text(pg, 'f56-con-foot')), 'footnote names the bold cells');
  ok(!(await has(pg, 'f56-val-baseline')), 'default colours raise no custom-colour message');
  await click(pg, 'f56-cd-notice-ok');
  ok(!(await has(pg, 'f56-cd-notice')) && await pref(pg, 'F56', 'aaNotice') === true, 'OK dismisses the notice and remembers it');
  await click(pg, 'f56-cdm-original');
  ok(await pref(pg, 'F56', 'contrast') === 'original' && /--muted: #8A8264 !important/i.test(await css(pg)), 'Original palette: stored, the muted token is overridden');
  eq((await token(pg, '--muted')).toUpperCase(), '#8A8264', 'the page token really changed');
  await click(pg, 'f56-cdm-system');
  ok(await pref(pg, 'F56', 'contrast') === 'system' && /prefers-contrast: more/.test(await css(pg)), 'System: the original palette only while the OS does not ask for more contrast');
  await click(pg, 'f56-cdm-aa');
  ok(await pref(pg, 'F56', 'contrast') === 'aa' && (await css(pg)) === '', 'AA again: no css left, the stylesheet carries it');

  ok(await pg.locator('[data-testid="f56-cd"] [data-testid="f56-aa"]').count() > 0 && /Raise text colours to AA \(4\.5:1\)/.test(await text(pg, 'f56-cd')), 'the switch row "Raise text colours to AA (4.5:1)" sits in the Contrast default section');
  await click(pg, 'f56-aa');
  ok(await pref(pg, 'F56', 'contrast') === 'original', 'the switch off = original palette');
  await click(pg, 'f56-aa');
  ok(await pref(pg, 'F56', 'contrast') === 'aa', 'the switch on = AA');
  ok(/^✓ AA contrast is on/.test(await text(pg, 'f56-cd-status')), 'applied: the status line is announced with a check mark');
  // custom colour under 3:1: the message and Use nearest passing
  await pg.evaluate(() => localStorage.setItem('airl.ws.F40.palette', JSON.stringify({ critical: '#F2C9BC' })));
  await open(pg, 'F56');
  ok(/Critical.*#F2C9BC is \d\.\d\d : 1 on the panel, needs 3 : 1/.test(await text(pg, 'f56-val-critical')), 'validation: the custom colour is named with its ratio');
  await click(pg, 'f56-val-fix-critical');
  const fixed = (await pref(pg, 'F40', 'palette')).critical;
  ok(fixed !== '#F2C9BC' && !(await has(pg, 'f56-val-critical')), 'Use nearest passing writes ' + fixed + ' and the message goes');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.F40.palette'));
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
  await press('Control+Home');
  const firstGroup = pg.locator('tr.grp[aria-rowindex="2"]');
  const firstGroupName = firstGroup.getByRole('gridcell', { name: /group of \d+ rows/ });
  ok(await firstGroupName.evaluate(cell => cell === document.activeElement), 'Ctrl+Home focuses the named group cell in the first grid row');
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
  await press('Shift+F10');
  ok(await pg.locator(sel('f09-menu')).count() === 1 && (await pg.evaluate(() => !!document.activeElement.closest('[data-testid="f09-menu"]'))), 'Shift+F10 opens the column menu too');
  await press('Escape'); await press('Escape');
  eq(await text(pg, 'f09-selcount'), 'Selection: 1 cell', 'the status bar names the cell selection');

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
  const groupName = grp.getByRole('gridcell', { name: /group of \d+ rows, expanded$/ });
  eq(await groupName.count(), 1, 'the group name cell reports the activity count and expanded state');

  // an empty table keeps one focusable header and says why
  await pg.evaluate(async () => { const { bus } = await import('/src/workspace/components/useBus.js'); bus.set('filter', { ids: ['__none__'], chips: [] }); });
  await pg.waitForTimeout(600);
  ok(await has(pg, 'f09-empty') && /^No activities match the filter\.$/.test(await text(pg, 'f09-empty')), 'an empty table says why: ' + await text(pg, 'f09-empty'));
  eq(await pg.locator('[data-testid="f09-grid"] th[tabindex="0"]').count(), 1, 'one focusable header stays so the keyboard is not lost');
  eq(await attr('[data-testid="f09-grid"]', 'aria-rowcount'), '1', 'announced as a grid with 0 data rows');
  await pg.close();
}

// ---------------------------------------------------------------- A-03
console.log('A-03 Review translations (F50)');
if (run('A03')) {
  const pg = await page();
  await open(pg, 'F50');
  const attr = (loc, a) => pg.locator(loc).first().getAttribute(a);
  ok(await has(pg, 'tab-lang') && await has(pg, 'tab-review'), 'F50 has the Languages and Review translations tabs');
  ok(await has(pg, 'tab-date') && await has(pg, 'f50-lang') && !(await has(pg, 'f50-order')), 'the Languages tab keeps the language table, the date order sits on its own tab');
  await click(pg, 'tab-date');
  ok(await has(pg, 'f50-order') && await has(pg, 'f50-br') && await has(pg, 'f50-riverside') && await has(pg, 'f50-parity'), 'the Date order and formats tab keeps every section');
  await click(pg, 'tab-lang');
  ok(/new/.test(await text(pg, 'tab-review')), 'the review tab is marked new: ' + await text(pg, 'tab-review'));
  await click(pg, 'tab-review');
  ok(await has(pg, 'f50-review') && !(await has(pg, 'f50-lang')), 'the review tab replaces the body');
  eq(await pg.locator('[data-testid^="f50r-loc-"]').count(), 10, 'ten draft locales are listed');
  ok(!(await has(pg, 'f50r-loc-en')) && !(await has(pg, 'f50r-loc-id')), 'en and id are not in the list (they are the reviewed sources)');
  await pg.waitForFunction(() => /\/ \d+ done/.test((document.querySelector('[data-testid="f50r-prog-es"]') || {}).textContent || ''), null, { timeout: 15000 });
  const total = +/\/ (\d+) done/.exec(await text(pg, 'f50r-prog-es'))[1];
  ok(total > 200, 'es: 0 of ' + total + ' done: ' + await text(pg, 'f50r-prog-es'));
  await click(pg, 'f50r-loc-es');
  eq(await attr(sel('f50r-loc-es'), 'aria-pressed'), 'true', 'the picked locale is aria-pressed');
  const n = async (s) => +(await text(pg, 'f50r-n-' + s));
  eq([await n('draft'), await n('accepted'), await n('edited'), await n('flagged')], [total, 0, 0, 0], 'every string starts as Draft');
  ok(/Cannot mark reviewed: \d+ strings are still Draft \(\d+\) or Flagged \(0\)/.test(await text(pg, 'f50r-reason')) && await pg.isDisabled(sel('f50r-mark')), 'Mark reviewed is off and the reason is shown as text: ' + await text(pg, 'f50r-reason'));
  ok(/Español/.test(await text(pg, 'f50r-mark')), 'the button names the locale: ' + await text(pg, 'f50r-mark'));

  // accept one
  const rows = pg.locator('[data-testid^="f50r-row-"]');
  const k1 = (await rows.nth(0).getAttribute('data-testid')).slice('f50r-row-'.length);
  await click(pg, 'f50r-accept-' + k1);
  eq([await n('accepted'), await n('draft')], [1, total - 1], 'Accept moves one string to Accepted');
  ok(!(await has(pg, 'f50r-row-' + k1)), 'it leaves the Draft and flagged view');
  ok(/accepted/.test(JSON.stringify(await pref(pg, 'F50', 'review'))) && (await pref(pg, 'F50', 'review')).es[k1].s === 'accepted', 'the decision is stored per locale in the F50 pref');

  // edit with a placeholder check
  await pg.fill(sel('f50r-q'), '{'); await pg.waitForTimeout(250);
  const k2 = (await rows.nth(0).getAttribute('data-testid')).slice('f50r-row-'.length);
  await click(pg, 'f50r-edit-' + k2);
  await pg.fill(sel('f50r-edit'), 'sin marcador'); await pg.waitForTimeout(150);
  ok(/Placeholder \{\w+\} is missing/.test(await text(pg, 'f50r-edit-msg')) && await pg.isDisabled(sel('f50r-save')), 'an edit that drops a placeholder is flagged and Save is off: ' + await text(pg, 'f50r-edit-msg'));
  eq(await attr(sel('f50r-edit-msg'), 'role'), 'alert', 'the placeholder error is an alert');
  const k2id = (await rows.nth(0).getAttribute('data-testid')).slice('f50r-row-'.length);
  ok(/Error/.test(await text(pg, 'f50r-st-' + k2id)) && /✕/.test(await text(pg, 'f50r-edit-msg')) && (await attr(sel('f50r-edit'), 'aria-invalid')) === 'true', 'mock A-03: the row being edited shows the Error chip, the red box and an invalid field');
  ok(/Fix the placeholder first/.test(await text(pg, 'f50r-row-' + k2id)), 'the edited Error row says how to fix it');
  const src = await pg.evaluate((k) => document.querySelector('[data-testid="f50r-row-' + k + '"]').children[2].textContent, k2);
  await pg.fill(sel('f50r-edit'), 'Texto nuevo ' + (src.match(/\{\w+\}/g) || []).join(' ')); await pg.waitForTimeout(150);
  ok(!(await pg.isDisabled(sel('f50r-save'))), 'with the placeholders back, Save is on');
  await click(pg, 'f50r-save');
  eq(await n('edited'), 1, 'the edit counts as Edited');
  await pg.fill(sel('f50r-q'), ''); await pg.waitForTimeout(200);

  // flag
  const k3 = (await rows.nth(0).getAttribute('data-testid')).slice('f50r-row-'.length);
  await click(pg, 'f50r-flag-' + k3);
  await pg.fill(sel('f50r-note'), 'too long for the chip'); await click(pg, 'f50r-save');
  eq(await n('flagged'), 1, 'Flag parks a string');
  await pg.selectOption(sel('f50r-view'), 'all'); await pg.waitForTimeout(250);
  ok(/too long for the chip/.test(await text(pg, 'f50r-row-' + k3)) && /Flagged/.test(await text(pg, 'f50r-st-' + k3)), 'the flagged row shows its note and chip');
  ok(!(await has(pg, 'f50r-accept-' + k3)) && !(await has(pg, 'f50r-undo-' + k3)) && await has(pg, 'f50r-edit-' + k3), 'mock A-03: a Flagged row offers Edit only');
  ok(/\(was "/.test(await text(pg, 'f50r-row-' + k2)) && /Edited/.test(await text(pg, 'f50r-st-' + k2)), 'the edited row shows the text it replaced');
  await pg.selectOption(sel('f50r-view'), 'edited'); await pg.waitForTimeout(250);
  eq(await pg.locator('[data-testid^="f50r-row-"]').count(), 1, 'the Edited view shows only the edit');
  await click(pg, 'f50r-undo-' + k2);
  eq(await n('edited'), 0, 'Undo takes the edit back to Draft');
  await pg.selectOption(sel('f50r-view'), 'open'); await pg.waitForTimeout(250);

  // filters
  const groups = await pg.locator(sel('f50r-group') + ' option').count();
  ok(groups > 2, 'group filter lists the groups (' + (groups - 1) + ')');
  const g0 = (await rows.nth(0).getAttribute('data-testid')).slice('f50r-row-'.length).split('.').slice(0, 2).join('.');   // a group that still has open rows (a single-key group may be done already)
  await pg.selectOption(sel('f50r-group'), g0); await pg.waitForTimeout(250);
  const g1 = await pg.inputValue(sel('f50r-group'));
  ok(await pg.locator('[data-testid^="f50r-row-"]').evaluateAll((els, g) => els.length > 0 && els.every(e => e.dataset.testid.startsWith('f50r-row-' + g + '.')), g1), 'the group filter narrows to ' + g1);
  await pg.selectOption(sel('f50r-group'), ''); await pg.fill(sel('f50r-q'), 'zzzz-no-such'); await pg.waitForTimeout(250);
  ok(await has(pg, 'f50r-empty') && /No strings match/.test(await text(pg, 'f50r-empty')), 'a search with no hit says so');
  await pg.fill(sel('f50r-q'), ''); await pg.waitForTimeout(200);

  // batch: pick two and accept
  const ids = await pg.locator('[data-testid^="f50r-row-"]').evaluateAll(els => els.slice(0, 2).map(e => e.dataset.testid.slice('f50r-row-'.length)));
  for (const k of ids) await pg.locator(sel('f50r-row-' + k) + ' input[type=checkbox]').check();
  ok(/\(2\)/.test(await text(pg, 'f50r-accept-sel')), 'Accept selected counts the picks: ' + await text(pg, 'f50r-accept-sel'));
  await click(pg, 'f50r-accept-sel');
  ok(/Accepted 2/.test(await text(pg, 'f50r-msg')), 'the batch result is announced: ' + await text(pg, 'f50r-msg'));
  eq(await n('accepted'), 3, 'three accepted in all');

  // accept everything left (pick-all per page), then the sign-off
  for (let i = 0; i < Math.ceil(total / 120) + 2 && !(await has(pg, 'f50r-empty')); i++) { await pg.locator(sel('f50r-pick-all')).check(); await click(pg, 'f50r-accept-sel'); }
  ok(await has(pg, 'f50r-empty') && /✓ Español: \d+ of \d+ strings accepted/.test(await text(pg, 'f50r-empty')), 'all reviewed: ' + await text(pg, 'f50r-empty'));
  eq([await n('draft'), await n('flagged')], [0, 0], 'no Draft or Flagged left');
  ok(!(await pg.isDisabled(sel('f50r-mark'))), 'Mark Español reviewed is on');
  const dl = pg.waitForEvent('download', { timeout: 8000 });
  await click(pg, 'f50r-export');
  const d = await dl; ok(/translation-review-es\.json$/.test(d.suggestedFilename()), 'export downloads: ' + d.suggestedFilename());
  const json = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
  ok(json.format === 'schedmate-translation-review' && json.locale === 'es' && json.counts.draft === 0 && json.counts.accepted + json.counts.edited === total && !json.reviewed, 'the JSON carries the counts and decisions (' + Object.keys(json.decisions).length + ' keys)');
  // A-03 CSV for offline work: export, edit one row in the file, import, see the count and the skipped rows
  const dlc = pg.waitForEvent('download', { timeout: 8000 });
  await click(pg, 'f50r-csv-export');
  const dc = await dlc; ok(/translation-review-es\.csv$/.test(dc.suggestedFilename()), 'CSV export downloads: ' + dc.suggestedFilename());
  const csvTxt = fs.readFileSync(await dc.path(), 'utf8');
  ok(csvTxt.startsWith('﻿locale,key,english,text,status,note') && csvTxt.split('\r\n').length > total, 'the CSV has the header and one line per string');
  const k1c = csvTxt.split('\r\n')[1].split(',')[1];
  const tmp = path.join(os.tmpdir(), 'a3-' + process.pid + '.csv');
  fs.writeFileSync(tmp, csvTxt.replace(/,(accepted|edited),\r\n/, ',draft,\r\n') + 'fr,' + k1c + ',x,x,accepted,\r\nes,' + k1c + ',x,x,bogus,\r\n');
  await pg.setInputFiles(sel('f50r-csv-file'), tmp); await pg.waitForTimeout(1000);
  ok(/CSV imported: \d+ rows applied, 2 skipped/.test(await text(pg, 'f50r-rep-n')), 'import says what was applied and skipped: ' + await text(pg, 'f50r-rep-n'));
  ok(/another language/.test(await text(pg, 'f50r-rep')) && /status must be/.test(await text(pg, 'f50r-rep')), 'each skipped row names its line and reason');
  eq(await n('draft'), 1, 'the row set to draft in the file is Draft again');
  fs.writeFileSync(tmp, 'not,a,review\n1,2,3');
  await pg.setInputFiles(sel('f50r-csv-file'), tmp); await pg.waitForTimeout(1000);
  ok(/not a review CSV/.test(await text(pg, 'f50r-rep-err')), 'a file with other columns is refused with a visible error');
  fs.writeFileSync(tmp, csvTxt);
  await pg.setInputFiles(sel('f50r-csv-file'), tmp);
  await pg.waitForFunction(() => document.querySelector('[data-testid="f50r-n-draft"]')?.textContent.trim() === '0', null, { timeout: 15000 }).catch(() => {});   // 2,300 rows: the re-render lags the import report under load
  eq(await n('draft'), 0, 'importing the full export again restores every decision');
  await click(pg, 'f50r-mark');
  ok(/Reopen Español review/.test(await text(pg, 'f50r-mark')) && /Marked reviewed/.test(await text(pg, 'f50r-reason')), 'marked: ' + await text(pg, 'f50r-reason'));
  ok(/reviewed/.test(await text(pg, 'f50r-loc-es')), 'the locale list shows reviewed');
  const dls = pg.waitForEvent('download', { timeout: 8000 });
  await click(pg, 'f50r-st-export');
  const ds = await dls, stTxt = fs.readFileSync(await ds.path(), 'utf8');
  ok(/translation-status\.csv$/.test(ds.suggestedFilename()) && /\nes,Español,reviewed,/.test(stTxt) && /\nfr,Français,draft,/.test(stTxt), 'status CSV: es reviewed, fr draft');
  fs.writeFileSync(tmp, 'locale,status\nes,draft\nfr,reviewed\n');
  await pg.setInputFiles(sel('f50r-st-file'), tmp); await pg.waitForTimeout(1000);
  ok(/1 rows applied, 1 skipped/.test(await text(pg, 'f50r-rep-n')) && /Draft or Flagged strings are left/.test(await text(pg, 'f50r-rep')), 'status import: es reopened, fr refused while it has open strings');
  ok(/draft/.test(await text(pg, 'f50r-loc-es')), 'the locale list shows es as draft again');
  fs.writeFileSync(tmp, 'locale,status\nes,reviewed\n');
  await pg.setInputFiles(sel('f50r-st-file'), tmp); await pg.waitForTimeout(1000);
  ok(JSON.stringify(await pref(pg, 'F50', 'signed')) === '["es"]', 'status import marks a finished locale reviewed');
  fs.unlinkSync(tmp);
  await click(pg, 'tab-lang');
  ok(/reviewed/.test(await text(pg, 'f50-status-es')) && /machine draft/.test(await text(pg, 'f50-status-fr')), 'Languages tab: es reviewed, fr still a machine draft');
  ok(JSON.stringify(await pref(pg, 'F50', 'signed')) === '["es"]', 'the sign-off is stored');
  await click(pg, 'tab-review'); await click(pg, 'f50r-loc-es'); await click(pg, 'f50r-mark');
  await click(pg, 'tab-lang');
  ok(/machine draft/.test(await text(pg, 'f50-status-es')), 'Reopen puts the chip back to machine draft');
  await click(pg, 'tab-review');

  // right-to-left locale
  await click(pg, 'f50r-loc-ar'); await pg.selectOption(sel('f50r-view'), 'all'); await pg.waitForTimeout(250);
  eq(await pg.locator('[data-testid="f50r-tbl"] tbody tr').first().locator('td').nth(3).getAttribute('dir'), 'rtl', 'Arabic cells carry dir=rtl');
  eq(await pg.evaluate(() => document.querySelector('[data-testid="f50"]').closest('[dir]')?.getAttribute('dir') || 'ltr'), 'ltr', 'the window keeps its own direction');
  // a machine text with a wrong placeholder: Error chip, Accept off with its reason
  await pg.evaluate(async () => { const I = await import('/src/i18n/index.ts'); await I.loadTable('ru'); I.TABLES.ru['ws.bar.tile'] = 'Мозаика {x}'; });
  await click(pg, 'f50r-loc-ru'); await pg.selectOption(sel('f50r-view'), 'all'); await pg.fill(sel('f50r-q'), 'ws.bar.tile'); await pg.waitForTimeout(250);
  ok(/Error/.test(await text(pg, 'f50r-st-ws.bar.tile')) && await pg.isDisabled(sel('f50r-accept-ws.bar.tile')), 'a wrong placeholder in the draft: Error chip, Accept off');
  ok(/Placeholder \{x\} is not in the source/.test(await text(pg, 'f50r-err-ws.bar.tile')) && /Fix the placeholder first/.test(await text(pg, 'f50r-row-ws.bar.tile')), 'the error and the way out are stated: ' + await text(pg, 'f50r-err-ws.bar.tile'));
  await pg.close();

  // viewer: read only
  const pv = await page(); await open(pv, 'F50');
  await pv.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pv.waitForTimeout(400);
  await click(pv, 'tab-review'); await click(pv, 'f50r-loc-fr');
  const kv = (await pv.locator('[data-testid^="f50r-row-"]').first().getAttribute('data-testid')).slice('f50r-row-'.length);
  ok(await pv.isDisabled(sel('f50r-accept-' + kv)) && await pv.isDisabled(sel('f50r-edit-' + kv)) && await pv.isDisabled(sel('f50r-flag-' + kv)) && await pv.isDisabled(sel('f50r-accept-sel')) && await pv.isDisabled(sel('f50r-mark')), 'viewer: Accept, Edit, Flag, batch and Mark are off');
  ok(/Viewer role: read-only/.test(await text(pv, 'f50r-reason')), 'viewer: the reason is text: ' + await text(pv, 'f50r-reason'));
  ok(!(await pv.isDisabled(sel('f50r-export'))), 'viewer: export stays available');
  ok(await pv.isDisabled(sel('f50r-csv-import')) && await pv.isDisabled(sel('f50r-st-import')) && !(await pv.isDisabled(sel('f50r-csv-export'))), 'viewer: CSV import is off, CSV export stays');
  await pv.close();
}

// ---------------------------------------------------------------- A-04
console.log('A-04 Hotkeys F4, Alt+X, Shift+Alt+1 (F13 text import, F28 sheet)');
if (run('A04')) {
  const openT = async (pg, fid, tid) => { await pg.goto(BASE + '/ws-harness.html?f=' + fid); await pg.waitForSelector(sel(tid), { timeout: 30000 }); await pg.waitForTimeout(300); };
  const SAMPLE = '1.7.1\tAbutment A backfill\t6\n1.7.2\tAbutment B backfill\t6\n1.8.1\tSurfacing\tx';
  const pg = await page();
  await openT(pg, 'F13', 'f13');
  ok(await has(pg, 'f13-tab-import') && await has(pg, 'f13-tab-text') && await has(pg, 'f13-tab-export') && await has(pg, 'f13-tab-schema'), 'F13 keeps its tabs and gains Import from text');
  await click(pg, 'f13-tab-text');
  ok(await has(pg, 'f13t'), 'the Import from text dialog opens');
  ok(/nothing pasted/.test(await text(pg, 'f13t-why')) && await pg.isDisabled(sel('f13t-import')) && /^Import$/.test(await text(pg, 'f13t-import')), 'empty: Import is off and the reason is text: ' + await text(pg, 'f13t-why'));
  const n0 = await pg.evaluate(() => window.__wsApp.project.activities.length);
  await pg.fill(sel('f13t-in'), SAMPLE); await pg.waitForTimeout(300);
  eq(await pg.locator('[data-testid^="f13t-row-"]').count(), 3, 'three lines are listed');
  ok(/OK/.test(await text(pg, 'f13t-chk-1')) && /OK/.test(await text(pg, 'f13t-chk-2')), 'lines 1 and 2 are OK');
  ok(/whole number of working days/.test(await text(pg, 'f13t-chk-3')), 'line 3 says why: ' + await text(pg, 'f13t-chk-3'));
  eq(await pg.locator(sel('f13t-bad')).getAttribute('role'), 'alert', 'the refused line is an alert');
  ok(/Line 3 cannot be imported/.test(await text(pg, 'f13t-bad')) && /2 of 3 lines ready/.test(await text(pg, 'f13t-status')), 'the summary reads 2 of 3 lines ready: ' + await text(pg, 'f13t-status'));
  ok(!(await pg.isDisabled(sel('f13t-import'))) && /Import 2 activities/.test(await text(pg, 'f13t-import')), 'Import 2 activities is on');
  // separator and header
  await pg.selectOption(sel('f13t-sep'), 'semicolon'); await pg.waitForTimeout(250);
  ok(await pg.isDisabled(sel('f13t-import')), 'a wrong separator reads no line as ready and Import goes off');
  await pg.selectOption(sel('f13t-sep'), 'tab'); await pg.setChecked(sel('f13t-header'), true); await pg.waitForTimeout(250);
  eq(await pg.locator('[data-testid^="f13t-row-"]').count(), 2, 'First line is a header drops the first line');
  await pg.setChecked(sel('f13t-header'), false); await pg.waitForTimeout(250);
  // import as one undo step
  await click(pg, 'f13t-import');
  eq(await pg.evaluate(() => window.__wsApp.project.activities.length), n0 + 2, 'Import adds only the two valid activities');
  eq(await pg.evaluate(() => window.__wsApp.project.activities.slice(-2).map(a => a.id + ':' + a.dur).join()), '1.7.1:6,1.7.2:6', 'with the ids and durations of the lines');
  eq(await pg.inputValue(sel('f13t-in')), '', 'the box is emptied after the import');
  await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(300);
  eq(await pg.evaluate(() => window.__wsApp.project.activities.length), n0, 'one Undo takes both activities back');
  // loading state for a long paste
  const big = Array.from({ length: 240 }, (_, i) => 'L' + i + '\tAct ' + i + '\t' + (i % 9)).join('\n');
  const busy = await pg.evaluate(async (b) => {
    const ta = document.querySelector('[data-testid="f13t-in"]'), set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(ta, b); ta.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
    return ((document.querySelector('[data-testid="f13t-why"]') || {}).textContent || '') + (document.querySelector('progress[data-testid="f13t-progress"]') ? ' [progress bar]' : '');
  }, big);
  ok(/Reading 240 lines/.test(busy) && /\[progress bar\]/.test(busy), 'a long paste shows Reading 240 lines ... with a progress bar: ' + busy);
  await pg.waitForFunction(() => /240 of 240 lines ready/.test((document.querySelector('[data-testid="f13t-status"]') || {}).textContent || ''), null, { timeout: 15000 });
  ok(!(await pg.isDisabled(sel('f13t-import'))) && /Import 240 activities/.test(await text(pg, 'f13t-import')), 'then 240 of 240 lines are ready');
  await pg.close();

  // viewer: the dialog opens, Import is off with the reason as text
  const pv = await page(); await openT(pv, 'F13', 'f13');
  await pv.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pv.waitForTimeout(400);
  await click(pv, 'f13-tab-text'); await pv.fill(sel('f13t-in'), SAMPLE); await pv.waitForTimeout(300);
  ok(await pv.isDisabled(sel('f13t-import')) && /Viewer role: read-only. F4 opens the dialog but Import is off/.test(await text(pv, 'f13t-why')), 'viewer: Import is off: ' + await text(pv, 'f13t-why'));
  await pv.close();

  // F28 sheet
  const ps = await page(); await openT(ps, 'F28', 'f28');
  const shortcutText = async (pg, id) => (await text(pg, id)).replace(/\bOpt(?=\+)/g, 'Alt');
  const altXSelected = async () => {
    const row = ps.getByTestId('f28-row-48');
    return await row.getByTestId('f28-detail-btn-48').getAttribute('aria-pressed') === 'true' &&
      /^(Alt|Opt)\+X$/.test(await row.locator('kbd').first().innerText());
  };
  const rowStatus = (n) => ps.locator(sel('f28-row-' + n)).getAttribute('data-status');
  eq(await rowStatus(5), 'built', 'row 5 (F4 Import from text) is built');
  eq([await rowStatus(48), await rowStatus(38)], ['na', 'na'], 'Alt+X and Shift+Alt+1 are not applicable');
  const naOpt = await ps.locator(sel('f28-status') + ' option[value="na"]').innerText();
  const naRows = await ps.locator('[data-testid^="f28-row-"][data-status="na"]').count();
  ok(/^Not applicable \(\d+\)$/.test(naOpt) && +naOpt.match(/\d+/)[0] === naRows, 'the Status select says Not applicable and counts the real rows: ' + naOpt);
  ok(/^Alternative \(\d+\)$/.test(await ps.locator(sel('f28-status') + ' option[value="alt"]').innerText()) && (await ps.locator(sel('f28-search')).getAttribute('placeholder')) === 'key or action', 'the select reads Alternative and the search box asks for a key or action');
  await ps.selectOption(sel('f28-status'), 'na');
  ok(await has(ps, 'f28-row-48') && await has(ps, 'f28-row-38') && !(await has(ps, 'f28-row-5')), 'the filter lists the not applicable rows');
  await ps.selectOption(sel('f28-status'), 'all');
  ok(/Shift\+Alt\+1/.test(await shortcutText(ps, 'f28-row-38')) && /Built/.test(await text(ps, 'f28-row-5')) && /proposal/i.test(await text(ps, 'f28-row-5')) && /Not applicable/.test(await text(ps, 'f28-row-48')), 'rows retain the shortcut, proposal tag and applicability status');
  ok(['palette', 'keys', 'map'].join() === (await ps.locator('[data-testid^="f28-tab-"]').evaluateAll(a => a.map(e => e.dataset.testid.slice(8)))).slice(0, 3).join(), 'tabs: Command palette, Hotkeys, Shortcut map come first');
  await click(ps, 'f28-tab-palette'); await click(ps, 'f28-open-palette');
  ok(await has(ps, 'wq-palette'), 'the Command palette tab opens the palette'); await ps.keyboard.press('Escape');
  await click(ps, 'f28-tab-map'); await click(ps, 'f28-open-map');
  ok(await has(ps, 'wq-overlay'), 'the Shortcut map tab opens the shortcut overlay'); await ps.keyboard.press('Escape');
  await click(ps, 'f28-tab-keys');
  ok(await altXSelected() && await ps.getByTestId('f28-bind-x').isEnabled(), 'the sheet opens with the Close project shortcut selected');
  // F4 detail
  await click(ps, 'f28-detail-btn-5');
  ok(/Selected: F4/i.test(await text(ps, 'f28-detail')) && /Built/.test(await text(ps, 'f28-detail-status')), 'row 5 detail: ' + await text(ps, 'f28-detail-status'));
  ok(await has(ps, 'f28-open-f4'), 'row 5 detail offers to open the dialog');
  // Shift+Alt+1
  await click(ps, 'f28-detail-btn-38');
  ok(/stays unbound/.test(await text(ps, 'f28-detail-why')) && /Not applicable/.test(await text(ps, 'f28-detail-status')) && !(await has(ps, 'f28-bind-x')), 'Shift+Alt+1 stays not applicable, with the reason and no binding option');
  ok(await ps.isDisabled(sel('f28-level-btn')) && /Level selected phases/.test(await text(ps, 'f28-level-btn')), 'the disabled Level selected phases control is drawn');
  // Alt+X option
  await click(ps, 'f28-detail-btn-48');
  ok(await altXSelected() && /Exit/.test(await text(ps, 'f28-detail-action')) && /nothing to exit/.test(await text(ps, 'f28-detail-why')), 'Alt+X detail: ' + await text(ps, 'f28-detail-why'));
  ok(/Unbound, so a user binding in F50 will not clash/.test(await text(ps, 'f28-detail-here')) && /Off until the owner chooses/.test(await text(ps, 'f28-x-state')), 'unbound, option off');
  ok(/ASSUMED/.test(await text(ps, 'f28-detail')), 'the owner option carries the ASSUMED badge');
  ok(!(await ps.isDisabled(sel('f28-bind-x'))) && /Bind to Close project/.test(await text(ps, 'f28-bind-x')), 'Bind to Close project is available');
  await click(ps, 'f28-bind-x');
  eq(await rowStatus(48), 'alt', 'bound: row 48 is an Alternative');
  ok(/Alt\+X closes the project/.test(await text(ps, 'f28-row-48')),'the row says what Alt+X does: ' + await text(ps, 'f28-row-48'));
  ok(/Bound to Close project/.test(await text(ps, 'f28-detail-here')) && /On: Alt\+X closes the project/.test(await text(ps, 'f28-x-state')), 'the detail says it is bound');
  await click(ps, 'f28-tab-keyboard');
  ok(/Alt\+X/.test(await shortcutText(ps, 'f28-kb-close-project')) && /Close project/.test(await shortcutText(ps, 'f28-kb-close-project')), 'Keyboard tab lists Close project with Alt+X');
  ok(JSON.stringify(await ps.evaluate(() => Object.entries(JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /keymap/i.test(k))) || '{}')))).includes('close-project'), 'the binding is stored with the keymap');
  await click(ps, 'f28-tab-keys'); await click(ps, 'f28-detail-btn-48'); await click(ps, 'f28-unbind-x');
  eq(await rowStatus(48), 'na', 'Unbind puts the row back to not applicable');
  await ps.close();

  // key conflict with an F50 language key
  const pc = await page(() => { try { localStorage.setItem('airl.ws.F50.hotkeys', JSON.stringify({ id: 'Alt+X' })); } catch { /* none */ } });
  await openT(pc, 'F28', 'f28'); await click(pc, 'f28-detail-btn-48');
  ok(/Alt\+X is already your F50 language key for Bahasa Indonesia/.test(await shortcutText(pc, 'f28-x-conflict')), 'conflict: ' + await text(pc, 'f28-x-conflict'));
  eq(await pc.locator(sel('f28-x-conflict')).getAttribute('role'), 'alert', 'the conflict is an alert');
  ok(await pc.isDisabled(sel('f28-bind-x')) && /already your F50 language key/.test(await text(pc, 'f28-detail-here')), 'Bind is off while the key is a language key');
  await pc.close();

  // hotkey scheme switch (Solvarium default / Spider)
  const pk = await page(); await openT(pk, 'F28', 'f28');
  const rs = (n) => pk.locator(sel('f28-row-' + n)).getAttribute('data-status');
  await click(pk, 'f28-tab-keyboard');
  eq([await pk.locator(sel('f28-scheme-solvarium')).getAttribute('aria-pressed'), await pk.locator(sel('f28-scheme-spider')).getAttribute('aria-pressed')], ['true', 'false'], 'scheme switch: Solvarium is the default');
  ok(/Every key can still be changed/.test(await text(pk, 'f28-scheme-note')) && /Hotkey scheme/.test(await text(pk, 'f28-scheme')), 'helper text and label are shown');
  ok(!/Alt\+X/.test(await shortcutText(pk, 'f28-kb-close-project')), 'Solvarium: Close project has no key');
  await click(pk, 'f28-scheme-spider');
  eq(await pk.locator(sel('f28-scheme-spider')).getAttribute('aria-pressed'), 'true', 'Spider chip is pressed');
  ok(/Alt\+X/.test(await shortcutText(pk, 'f28-kb-close-project')) && /Shift\+Alt\+1|Alt\+Shift\+1/.test(await shortcutText(pk, 'f28-kb-wbs-level-sel-1')), 'Spider: Alt+X and Shift+Alt+1 are the default keys in the Keyboard tab');
  ok(/Spider scheme/.test(await text(pk, 'f28-scheme-note')), 'the helper text follows the scheme');
  await pk.locator(sel('f28-change-wbs-level-sel-2')).click(); await pk.waitForTimeout(200);
  await pk.keyboard.press('Alt+Shift+1'); await pk.waitForTimeout(300);
  ok(/Level 1 for selected phases only|Tingkat 1/.test(await text(pk, 'f28-conflict')), 'remapping onto a Spider scheme key names the conflict: ' + await text(pk, 'f28-conflict'));
  await click(pk, 'f28-cancel');
  await click(pk, 'f28-tab-keys');
  eq([await rs(48), await rs(38)], ['alt', 'built'], 'Spider: row 48 is an alternative, row 38 is built');
  await click(pk, 'f28-detail-btn-38');
  ok(/expand the selected phase/.test(await text(pk, 'f28-detail-why')), 'row 38 detail explains the Spider keys');
  await click(pk, 'f28-detail-btn-48'); await click(pk, 'f28-unbind-x');
  eq(await rs(48), 'na', 'Spider: Unbind clears the Alt+X key (the scheme default does not come back)');
  ok(await pk.evaluate(() => Object.keys(localStorage).some(k => /keyscheme/.test(k) && localStorage.getItem(k) === 'spider')), 'the scheme is stored');
  await click(pk, 'f28-tab-keyboard'); await click(pk, 'f28-scheme-solvarium');
  await click(pk, 'f28-tab-keys');
  eq(await rs(38), 'na', 'back to Solvarium: row 38 is not applicable again');
  await pk.close();

  // the Spider scheme keys work on the Gantt only: elsewhere Shift+Alt+1..7 keep opening the header groups
  const pz = await page(() => { try { localStorage.setItem('airl.ws.keyscheme.v1:local', 'spider'); } catch { /* none */ } });
  await pz.goto(BASE + '/ws-harness.html?f=none'); await pz.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  await pz.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState({ tab: 'dash' }); }); await pz.waitForTimeout(800);
  eq(await pz.evaluate(() => window.__wsApp.state.tab), 'dash', 'the off-Gantt shortcut starts from the Dashboard');
  await pz.keyboard.press('Shift+Alt+3'); await pz.waitForTimeout(500);
  eq(await pz.evaluate(() => window.__wsApp.state.tab), 'gantt', 'Spider scheme, off the Gantt: Shift+Alt+3 opens the Schedule group default');
  await pz.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await pz.waitForSelector(sel('gantt-modes')); await pz.waitForTimeout(800);
  await pz.keyboard.press('Shift+Alt+3'); await pz.waitForTimeout(500);
  eq(await pz.evaluate(() => window.__wsApp.state.tab), 'gantt', 'Spider scheme, on the Gantt: Shift+Alt+3 is level 3 for the selected phase and keeps the screen');
  await pz.close();
}


// ---------------------------------------------------------------- A-05
console.log('A-05 Help menu: Hotkeys, API description, What\'s new, Support (menu bar of the app, F92 pages)');
if (run('A05')) {
  const openT = async (pg, fid, tid) => { await pg.goto(BASE + '/ws-harness.html?f=' + fid); await pg.waitForSelector(sel(tid), { timeout: 30000 }); await pg.waitForTimeout(300); };
  // the menu bar of the real app
  const pm = await page();
  await pm.goto(new URL('/demo#p=DEMO-RIV&tab=gantt', BASE).href);
  await pm.getByTestId('gt-row-A2').waitFor({ timeout: 30000 });
  const openHelp = async () => { if (!(await pm.locator(sel('rb-menus-menu')).count())) await pm.click(sel('rb-menus-btn')); await pm.hover(sel('bar-help')); await pm.waitForSelector(sel('bar-menu-help')); };
  await openHelp();
  const labels = await pm.locator(sel('bar-menu-help') + ' [role="menuitem"]').allInnerTexts();
  eq(labels.slice(3, 8).map(s => s.replace(/\s+/g, ' ').trim().replace(/ NEW.*$/, '')), ['Help', 'Hotkeys', 'API description', "What's new", 'Support'], 'Help menu: the four reference entries follow Help after the planner guides');
  ok(labels.length === 15 && /Glossary/.test(labels[10]) && /About/.test(labels[14]) &&
    await pm.getByTestId('bar-item-hp:tour').isVisible() && await pm.getByTestId('bar-item-f:F174').isVisible(),
  'the F102 tour, Community, and existing reference entries are listed: ' + labels.length + ' entries');
  await click(pm, 'bar-item-hp:news');
  await pm.getByTestId('f92-news').waitFor();
  ok(await has(pm, 'ws-win-F92') && await has(pm, 'f92-news'), "What's new opens the Help pages window on its page");
  ok(/Version /.test(await text(pm, 'f92-news-ver')) && await has(pm, 'f92-wn-window') && await has(pm, 'f92-wn-print') && await has(pm, 'f92-wn-hotkeys'), 'it lists the three highlights');
  await openHelp(); await click(pm, 'bar-item-hp:support');
  ok(await has(pm, 'f92-support') && !(await has(pm, 'f92-news')), 'Support, with the window already open, switches the page');
  eq(await pm.locator(sel('f92-tab-support')).getAttribute('aria-selected'), 'true', 'and marks the tab');
  await openHelp(); await click(pm, 'bar-item-hp:api');
  ok(await has(pm, 'f92-api'), 'API description opens its page');
  await click(pm, 'f92-api-open-schema');
  ok(await has(pm, 'ws-win-F38'), 'its schema row opens the Documentation hub');
  await openHelp(); await click(pm, 'bar-item-hk');
  ok(await has(pm, 'ws-win-F28') && (await pm.locator(sel('f28-tab-keys')).getAttribute('aria-selected')) === 'true', 'Hotkeys opens F28 on its Hotkeys tab');
  await click(pm, 'f28-tab-registry');
  await openHelp(); await click(pm, 'bar-item-hk');
  eq(await pm.locator(sel('f28-tab-keys')).getAttribute('aria-selected'), 'true', 'Hotkeys again, with F28 open on another tab, brings the Hotkeys tab back');
  await pm.close();

  // the pages
  const ctx2 = await page(); const pg = ctx2;
  await openT(pg, 'F92', 'f92');
  ok(await has(pg, 'f92-hotkeys'), 'the window opens on Hotkeys by default');
  eq(await pg.locator('[data-testid^="f92-hk-"]').count(), 6, 'six rows in the short list');
  const modifier = await pg.evaluate(() => /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? 'Cmd' : 'Ctrl');
  const helpKeys = (id) => pg.getByTestId('f92-hk-' + id).locator('kbd').allTextContents();
  eq(await helpKeys('cpm'), ['F9'], 'Help lists the CPM shortcut');
  eq(await helpKeys('undo'), [modifier + '+Z', modifier + '+Y'], 'Help lists the platform shortcuts for undo and redo');
  eq(await helpKeys('palette'), [modifier + '+Shift+P'], 'Help lists the platform shortcut for the command palette');
  ok(/CPM scheduling/.test(await text(pg, 'f92-hk-cpm')) && /Undo \/ redo/.test(await text(pg, 'f92-hk-undo')) && /Command palette/.test(await text(pg, 'f92-hk-palette')), 'the corresponding Help rows name the CPM, undo and redo, and palette actions');
  ok(/Open the full sheet \(F28\)/.test(await text(pg, 'f92-open-f28')), 'the link to the full sheet');
  await click(pg, 'f92-tab-api');
  eq(await pg.locator('[data-testid^="f92-api-open-"]').count(), 3, 'API description: three sources');
  ok(/Headless CLI, automation API and run console \(F30\)/.test(await text(pg, 'f92-api-cli')) && /Project schema/.test(await text(pg, 'f92-api-schema')), 'rows as drawn');
  ok((await pg.locator('[data-testid^="f92-api-open-"]:disabled').count()) === 0, 'all three are on while their windows are registered');
  // A-05 generated API description: endpoints from the OpenAPI document, commands from the registry; the live read is a toggle, off
  const reqs = []; pg.on('request', r => { if (/openapi\.json/.test(r.url())) reqs.push(r.url()); });
  eq(await pg.locator(sel('f92-api-live')).isChecked(), false, 'the live OpenAPI read is off by default');
  ok(/built into this app/.test(await text(pg, 'f92-api-src')) && reqs.length === 0, 'default source is the built-in list and nothing is requested');
  const nEp = await pg.locator(sel('f92-ep-row')).count();
  ok(nEp > 20 && new RegExp('^' + nEp + ' of ' + nEp + '$').test(await text(pg, 'f92-ep-count')), 'endpoint table lists every route: ' + nEp);
  ok((await pg.locator(sel('f92-cmd-row')).count()) > 0 && /^\d+ of \d+$/.test(await text(pg, 'f92-cmd-count')), 'command table lists the registry: ' + await text(pg, 'f92-cmd-count'));
  await pg.fill(sel('f92-ep-q'), 'login'); await pg.waitForTimeout(150);
  ok((await pg.locator(sel('f92-ep-row')).count()) >= 1 && (await pg.locator(sel('f92-ep-row')).count()) < nEp && (await pg.locator(sel('f92-ep-row')).first().getAttribute('data-route')).toLowerCase().includes('login'), 'endpoint search narrows the table');
  await pg.fill(sel('f92-ep-q'), 'zzzz-no-such'); await pg.waitForTimeout(150);
  ok(await has(pg, 'f92-ep-none'), 'no match says so in text');
  await pg.fill(sel('f92-ep-q'), '');
  await pg.fill(sel('f92-cmd-q'), 'projcalcsched'); await pg.waitForTimeout(150);
  ok((await pg.locator(sel('f92-cmd-row')).count()) >= 1 && (await pg.locator(sel('f92-cmd-row')).first().getAttribute('data-command')).toUpperCase().includes('PROJCALCSCHED'), 'command search narrows the table');
  await pg.fill(sel('f92-cmd-q'), '');
  const dlm = pg.waitForEvent('download', { timeout: 8000 });
  await click(pg, 'f92-api-dl');
  const dm = await dlm; ok(/solvarium-api\.md$/.test(dm.suggestedFilename()), 'Markdown download: ' + dm.suggestedFilename());
  const mdTxt = fs.readFileSync(await dm.path(), 'utf8');
  ok(mdTxt.includes('## HTTP endpoints (' + nEp + ')') && mdTxt.includes('## Script commands ('), 'the file carries both lists with their counts');
  await pg.route('**/api/openapi.json', async r => { await new Promise(res => setTimeout(res, 900)); await r.continue(); });
  await pg.locator(sel('f92-api-live')).check(); await pg.waitForTimeout(250);
  ok(/Building the API description/.test(await text(pg, 'f92-api-loading')) && (await pg.locator(sel('f92-api-loading') + ' .w3-skel').count()) === 2 && !(await has(pg, 'f92-ep-table')), 'while the server is asked: Building the API description ... with two skeleton bars');
  await pg.waitForTimeout(900);
  ok(!(await has(pg, 'f92-api-loading')) && await has(pg, 'f92-ep-table'), 'the loading strip goes when the server has answered');
  await pg.unroute('**/api/openapi.json');
  ok(reqs.length === 1, 'turning the toggle on asks the server once: ' + reqs.length);
  ok(/openapi\.json of this server|did not answer/.test(await text(pg, 'f92-api-src')), 'and the source line says what happened: ' + await text(pg, 'f92-api-src'));
  await pg.locator(sel('f92-api-live')).uncheck(); await pg.waitForTimeout(200);
  ok(/built into this app/.test(await text(pg, 'f92-api-src')), 'off again returns to the built-in list');
  await click(pg, 'f92-tab-news');
  eq(await pg.locator('[data-testid^="f92-wn-"]').count(), 3, "What's new: three highlights");
  ok(/Print preview applies your layout and filter/.test(await text(pg, 'f92-wn-print')), 'text as drawn');
  await click(pg, 'f92-tab-support');
  ok(/Locale en/.test(await text(pg, 'f92-support')) && /activities/.test(await text(pg, 'f92-su-proj')) && /Web build/.test(await text(pg, 'f92-su-mode')), 'Support shows version, locale, project and mode: ' + await text(pg, 'f92-su-proj'));
  ok(await pg.isDisabled(sel('f92-contact')) && /off until an address is set up/.test(await text(pg, 'f92-contact-why')), 'Contact support is off with its reason as text');
  await pg.evaluate(() => { window.__clip = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__clip = t; return Promise.resolve(); } } }); });
  await click(pg, 'f92-copy');
  ok(/Diagnostics copied/.test(await text(pg, 'f92-copied')) && /^Solvarium .*\nlocale en\nproject .*activities\nmode web build$/.test(await pg.evaluate(() => window.__clip)), 'Copy diagnostics puts four lines on the clipboard and says so');
  await pg.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } }));
  await click(pg, 'f92-copy');
  eq(await pg.locator(sel('f92-blocked')).getAttribute('role'), 'alert', 'a blocked clipboard is an alert');
  ok(/blocked the clipboard/.test(await text(pg, 'f92-blocked')) && /^version .*, locale en, project /.test(await text(pg, 'f92-manual')), 'it gives the text to copy by hand: ' + await text(pg, 'f92-manual'));
  // A-05 support address: set in Settings > About, empty by default, refused when invalid, enables Contact support
  await openT(pg, 'F29', 'f29'); await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(300);
  eq(await pg.locator(sel('f29-support-addr')).inputValue(), '', 'the support address is empty by default');
  ok(/Empty: Contact support/.test(await text(pg, 'f29-support-hint')), 'with a visible hint');
  await pg.fill(sel('f29-support-addr'), 'not-an-address'); await click(pg, 'f29-support-save');
  eq(await pg.locator(sel('f29-support-msg')).getAttribute('role'), 'alert', 'an invalid address is an alert');
  ok(/not an e-mail address/.test(await text(pg, 'f29-support-msg')) && (await pref(pg, 'F29', 'support')) == null, 'and is not saved');
  await pg.fill(sel('f29-support-addr'), 'help@example.com'); await click(pg, 'f29-support-save');
  ok(/Saved/.test(await text(pg, 'f29-support-msg')) && (await pref(pg, 'F29', 'support')) === 'help@example.com', 'a valid address is saved');
  await openT(pg, 'F92', 'f92'); await click(pg, 'f92-tab-support');
  ok(!(await pg.isDisabled(sel('f92-contact'))) && !(await has(pg, 'f92-contact-why')), 'Contact support is on once an address is set');
  await openT(pg, 'F29', 'f29'); await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(300);
  await pg.fill(sel('f29-support-addr'), ''); await click(pg, 'f29-support-save');
  ok(/Cleared/.test(await text(pg, 'f29-support-msg')) && (await pref(pg, 'F29', 'support')) === '', 'clearing the field clears the setting');
  await openT(pg, 'F92', 'f92'); await click(pg, 'f92-tab-support');
  ok(await pg.isDisabled(sel('f92-contact')) && await has(pg, 'f92-set-address'), 'Contact support is off again, with a button to set the address');
  await pg.close();

  // empty project: no project line value; viewer can read everything
  const pv = await page(); await openT(pv, 'F92', 'f92');
  await pv.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pv.waitForTimeout(300);
  await click(pv, 'f92-tab-support');
  ok(!(await pv.isDisabled(sel('f92-copy'))), 'Support is open to the viewer role');
  await openT(pv, 'F29', 'f29');
  await pv.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pv.waitForTimeout(300);
  ok(await pv.isDisabled(sel('f29-support-addr')) && await pv.isDisabled(sel('f29-support-save')) && /Only an admin/.test(await text(pv, 'f29-support-hint')), 'a viewer cannot change the support address, and the page says why');
  await pv.close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log('\ntest-uia-ui: ' + fails + ' failed');
process.exit(fails ? 1 : 0);
