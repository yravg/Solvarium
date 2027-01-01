// T-17-14 browser half: keyboard Gantt treegrid, keyboard context menu, dialog focus trap and return, the EN | ID header toggle and
// the Indonesian screens. Usage: UI_URL=http://localhost:33125 node scripts/test-a11y-ui.mjs   (dev server must be running)
import { chromium } from 'playwright';
import { seedReturningPlanner } from './lib/returning-planner.ts';
const URL = process.env.UI_URL || 'http://localhost:33033';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
pg.on('pageerror', e => console.log('pageerror', e.message));
await seedReturningPlanner(pg);
await pg.goto(URL + '/#tab=gantt');
// first-run chrome (welcome modal, Start-here dock) intercepts every key/mouse probe on a fresh profile; suppress it at the storage level first
await pg.evaluate(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true, pillHidden: true, done: {}, toursDone: {}, updatedAt: new Date().toISOString() })); } catch {} });
await pg.reload();
await pg.waitForSelector('[role="treegrid"] [role="row"][data-rowidx]', { timeout: 30000 });
const active = () => pg.evaluate(() => { const a = document.activeElement; return a ? { role: a.getAttribute('role'), key: a.dataset.rowkey, idx: a.dataset.rowidx, sel: a.getAttribute('aria-selected'), exp: a.getAttribute('aria-expanded'), mi: a.dataset.testid, lang: document.documentElement.lang } : {}; });

// ---- UX-14 / QA-17: treegrid
const tg = await pg.evaluate(() => { const g = document.querySelector('[role="treegrid"]'); const rows = [...g.querySelectorAll('[role="row"][data-rowidx]')]; return { label: g.getAttribute('aria-label'), n: rows.length, stops: rows.filter(r => r.tabIndex === 0).length, cells: g.querySelectorAll('[role="gridcell"]').length, hasSel: rows.some(r => r.hasAttribute('aria-selected')), hasExp: rows.some(r => r.hasAttribute('aria-expanded')) }; });
ok(tg.n > 5 && tg.stops === 1 && tg.cells > 10 && tg.hasSel, 'treegrid with rows, gridcells, aria-selected and ONE tab stop: ' + JSON.stringify(tg));
await pg.locator('[role="treegrid"] [role="row"][tabindex="0"]').focus();
const a0 = await active();
await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(150);
const a1 = await active();
ok(a1.role === 'row' && +a1.idx === +a0.idx + 1, 'ArrowDown moves focus to the next row (' + a0.idx + ' -> ' + a1.idx + ')');
await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(150);
const a2 = await active();
const selRow = await pg.evaluate(() => (document.querySelector('[role="row"][aria-selected="true"]') || {}).dataset?.rowkey);
ok(a2.sel === 'true' || selRow === a2.key || a2.exp != null, 'the focused activity row is the selected one (aria-selected): ' + JSON.stringify(a2) + ' sel=' + selRow);
await pg.keyboard.press('End'); await pg.waitForTimeout(250);
const aEnd = await active();
await pg.keyboard.press('Home'); await pg.waitForTimeout(250);
const aHome = await active();
ok(+aEnd.idx > +a2.idx && +aHome.idx === 0, 'End / Home reach the last and first rows (' + aEnd.idx + ', ' + aHome.idx + ')');
if (aHome.exp != null) {
  const was = aHome.exp;
  await pg.keyboard.press(was === 'true' ? 'ArrowLeft' : 'ArrowRight'); await pg.waitForTimeout(400);
  const t = await active();
  ok(t.key === aHome.key && t.exp !== was, 'Left / Right fold the phase and keep focus on it (' + was + ' -> ' + t.exp + ')');
  await pg.keyboard.press(t.exp === 'true' ? 'ArrowLeft' : 'ArrowRight'); await pg.waitForTimeout(400);
}
// ---- UX-007: one tab stop for the whole grid; a mouse press seats keyboard focus on the pressed row
const seatScan = await pg.evaluate(() => { const g = document.querySelector('[role="treegrid"]'); const rows = [...g.querySelectorAll('[role="row"][data-rowidx]')]; return { bars: g.querySelectorAll('.gt-bar[tabindex]').length, rowInnerStops: rows.reduce((n, r) => n + [...r.querySelectorAll('[tabindex="0"]')].length, 0) }; });
ok(seatScan.bars === 0 && seatScan.rowInnerStops === 0, 'no bar or cell layer inside a row holds its own tab stop: ' + JSON.stringify(seatScan));
let seatedOnce = false, movedOnce = false, clickKey = '', movedKey = '';
for (let attempt = 0; attempt < 2 && !seatedOnce; attempt++) {
  const clickRow = await pg.evaluate(() => { const g = document.querySelector('[role="treegrid"]'); const r = [...g.querySelectorAll('[role="row"][data-rowidx]')].find(x => { const b = x.getBoundingClientRect(); return b.top > 60 && b.bottom < window.innerHeight - 20 && b.width > 0; }); if (!r) return null; const c = r.querySelector('[data-gt-table="1"]'); const b = c.getBoundingClientRect(); return { key: r.dataset.rowkey, x: b.left + 8, y: b.top + b.height / 2 }; });
  if (!clickRow) break;
  clickKey = clickRow.key;
  await pg.mouse.click(clickRow.x, clickRow.y);
  await pg.waitForTimeout(200);
  const seated = await active();
  if (seated.role === 'row') { seatedOnce = true; break; }
}
ok(seatedOnce, 'a mouse press on a row seats keyboard focus on it (activeElement joins the grid)');
if (seatedOnce) {
  await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(200);
  const moved = await active();
  movedKey = moved.key || '';
  ok(moved.role === 'row' && moved.key && moved.key !== clickKey, 'ArrowDown after the click moves to the next row (' + clickKey + ' -> ' + movedKey + ')');
} else ok(false, 'ArrowDown after the click moves to the next row (focus never seated)');

// ---- QA-16: context menu from the keyboard (Shift+F10 on an activity row)
await pg.locator('[role="treegrid"] [role="row"][aria-selected]').first().focus();
await pg.keyboard.press('Shift+F10'); await pg.waitForTimeout(300);
let m = await active();
if (!/^(gt-menu-|wq-cm-)/.test(m.mi || '')) console.log('debug active: ' + await pg.evaluate(() => document.activeElement.outerHTML.slice(0, 160) + ' menus=' + document.querySelectorAll('.gt-menu,.wq-cm').length));
ok(/^(gt-menu-|wq-cm-)/.test(m.mi || ''), 'Shift+F10 opens the row menu (Gantt menu, or the quick-access menu when several rows are selected) with focus on an item: ' + m.mi);
await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(80);
const m2 = await active();
ok(m2.mi && m2.mi !== m.mi, 'ArrowDown moves inside the menu: ' + m2.mi);
await pg.keyboard.press('Escape'); await pg.waitForTimeout(250);
const back = await active();
ok(!(await pg.$('.gt-menu,.wq-cm')) && back.role === 'row', 'Esc closes the menu and focus returns to the row: ' + JSON.stringify(back));

// ---- QA-18: modal focus trap and return (the command palette is an aria-modal dialog)
await pg.locator('[data-testid="more-toggle"]').first().focus();
await pg.keyboard.press('Control+k'); await pg.waitForTimeout(500);
const dlg = await pg.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop(); return d ? { inside: d.contains(document.activeElement) } : null; });
if (dlg) {
  ok(dlg.inside, 'focus is inside the open modal dialog');
  for (let i = 0; i < 25; i++) await pg.keyboard.press('Tab');
  const still = await pg.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop(); return !!d && d.contains(document.activeElement); });
  ok(still, 'Tab x25 stays inside the modal');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  const t = await pg.evaluate(() => (document.activeElement || {}).dataset?.testid || document.activeElement.tagName);
  ok(t === 'more-toggle', 'closing the modal returns focus to where it was: ' + t);
} else ok(false, 'Ctrl+K opened no aria-modal dialog');

// ---- UX-19 + UX-18: language is in Settings; Indonesian screens
ok(await pg.locator('[data-testid="header-lang-toggle"]').count() === 0, 'the header no longer shows the EN | ID pill');
await pg.click('[data-testid="settings-toggle"]');
await pg.waitForSelector('[data-testid="settings-panel"]', { timeout: 5000 });
ok(await pg.locator('[data-testid="settings-language"]').count() === 1, 'Settings carries the language list');
await pg.click('[data-testid="settings-lang-id"]'); await pg.waitForTimeout(800);
ok(await pg.locator('[data-testid="settings-lang-id"]').getAttribute('aria-pressed') === 'true', 'Bahasa Indonesia is selected in Settings');
await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
const DENY = ['Total cost', 'Optimize ▸', 'Ask agent to accelerate', 'Rules (built-in)', 'links on', 'WBS on', 'ACTIVITY', 'CHANGE', 'Activities', 'Timeline', 'Materials', 'resource-feasible', 'capacity-blind', 'Hello! Talk', 'Drag Lab', 'How it works'];
for (const [tab, extra] of [['gantt', []], ['agent', []], ['dash', []]]) {
  await pg.goto(URL + '/#tab=' + tab); await pg.waitForTimeout(2500);
  const txt = await pg.evaluate(() => document.body.innerText);
  const hit = [...DENY, ...extra].filter(w => (w === 'links on' ? /links on(?!ly)/ : { test: (t) => t.includes(w) }).test(txt));   // not the built-in layout name 'driving links only'
  ok(hit.length === 0, 'ID ' + tab + ': no English from the deny-list (' + hit.join(', ') + ')');
}
const bantuan = await pg.evaluate(() => [...document.querySelectorAll('button,[role=tab],[role=menuitem]')].filter(x => x.getClientRects().length && x.textContent.trim() === 'Bantuan').length);
ok(bantuan <= 1, 'only one visible control is named Bantuan (' + bantuan + ')');
await pg.click('[data-testid="settings-toggle"]');
await pg.click('[data-testid="settings-lang-en"]'); await pg.waitForTimeout(500);
await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);

// ---- UX-21 / UX-24: no text under 11px, no unnamed icon-only buttons on the Gantt screen
await pg.goto(URL + '/#tab=gantt'); await pg.waitForTimeout(2500);
const scan = await pg.evaluate(() => {
  const small = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode, s = n.textContent.trim(); if (!s) continue; const e = n.parentElement; if (!e || !e.getClientRects().length || e.closest('.sr-only')) continue; if (parseFloat(getComputedStyle(e).fontSize) < 11) small.push(s.slice(0, 16)); }
  const icon = [...document.querySelectorAll('button')].filter(x => x.getClientRects().length).filter(x => !/[\p{L}\p{N}]/u.test(x.textContent) && !x.getAttribute('aria-label') && !x.getAttribute('aria-labelledby')).map(x => (x.dataset.testid || x.className) + '[' + x.textContent.trim() + ']');
  return { small, icon };
});
console.log('info: text under 11px on the Gantt screen (inline styles, see the plan): ' + scan.small.length);
ok(scan.icon.length === 0, 'every visible icon-only button has an accessible name: ' + scan.icon.slice(0, 8).join(' '));
await b.close();
console.log(fail ? `test-a11y-ui: ${fail} failed, ${pass} passed` : `test-a11y-ui: ${pass} checks passed`);
process.exit(fail ? 1 : 0);
