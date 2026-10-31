// Audit v2 W7 (first run, UI, accessibility): one contextual toolbar row with the rest under More (F1), the empty-state wizard (F2), the canvas
// Unsaved banner (F3), the Benchmark parity table (F5), the labelled Agent input (F6) and the spatial hint of the Notes / Why? panes (F7).
// Usage: node scripts/test-first-run-ui.mjs   (dev server on :33033, or UI_URL=...)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const fresh = async (hash = '') => {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  page.on('pageerror', e => console.log('  page error: ' + e.message));
  await page.goto(BASE + hash);
  await page.waitForSelector('.gtop');
  await page.waitForTimeout(1500);
  return page;
};
// visible buttons inside the viewport, and the ribbon's own toolbars
const firstView = (page) => page.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && s.visibility !== 'hidden'; };
  const all = [...document.querySelectorAll('button,[role=button]')].filter(vis);
  const rb = document.querySelector('[data-testid="ribbon"]');
  const rbBtns = rb ? [...rb.querySelectorAll('button')].filter(vis) : [];
  const tops = (rb ? [...rb.querySelectorAll(':scope > .tbx')].map(t => t.offsetTop) : []).sort((a, b) => a - b).filter((t, i, l) => !i || t - l[i - 1] > 20); // a toolbar 20 px lower starts a row
  const unnamed = rbBtns.filter(b => !((b.getAttribute('aria-label') || b.textContent || '').trim() && (b.title || b.getAttribute('data-tip')))).map(b => b.getAttribute('data-testid') || b.outerHTML.slice(0, 60));
  return { all: all.length, ribbon: rbBtns.length, rows: tops.length, unnamed };
});

console.log('F1 one contextual toolbar row, the rest under More');
for (const [hash, name] of [['', 'first view'], ['#tab=gantt', 'Gantt']]) {
  const page = await fresh(hash);
  const f = await firstView(page);
  console.log('    ' + name + ': ' + f.all + ' visible buttons, ' + f.ribbon + ' in the ribbon, ' + f.rows + ' toolbar row(s)');
  ok(f.rows === 1, name + ': the ribbon toolbars sit on one row');
  ok(f.ribbon <= 50, name + ': at most 50 ribbon buttons in view at 1500 px (' + f.ribbon + '; two rows held 57 on Plan, 80 on the Gantt)');
  ok(!f.unnamed.length, name + ': every ribbon button has an accessible name and a tooltip' + (f.unnamed.length ? ' | ' + f.unnamed.slice(0, 5).join(', ') : ''));
  const more = page.locator('[data-testid="rb-overflow"]');
  ok(await more.isVisible() && /more/i.test(await more.innerText()), name + ': a visible "More" button holds the rest');
  ok(/^More\b/.test(await more.evaluate(e => (e.getAttribute('aria-label') || e.textContent).trim())), name + ': its accessible name starts with the visible word More (label in name)');
  if (await more.isVisible()) {
    await more.click();
    ok(await page.locator('[data-testid="rb-overflow-pop"] .tbx').count() > 0, name + ': More opens the remaining toolbars');
  }
  await page.context().close();
}

console.log('F2 empty-state wizard and plain counts on Projects');
{
  const page = await fresh('#tab=projects');
  await page.waitForSelector('.projects-sub');
  const sub = await page.locator('.projects-sub').innerText();
  ok(!/\d+ my\b/.test(sub) && /no projects of your own yet/i.test(sub) && /demo projects to try: \d+/i.test(sub), 'the counts read in plain words (' + sub + ')');
  const w = page.locator('[data-testid="projects-start"]');
  ok(await w.isVisible(), 'with no project of your own the start wizard shows');
  for (const [k, re] of [['import', /import/i], ['demo', /demo/i], ['blank', /blank/i]]) ok(await page.locator('[data-testid="projects-start-' + k + '"]').isVisible() && re.test(await page.locator('[data-testid="projects-start-' + k + '"]').innerText()), 'the wizard offers ' + k);
  ok((await page.locator('[data-testid="projects-start-import"]').getAttribute('title', { timeout: 2000 }).catch(() => '') || '').includes('.xer'), 'Import names the P6 XER file type');
  await page.click('[data-testid="projects-start-blank"]', { timeout: 2000 }).catch(() => {});
  await page.waitForFunction(() => /Blank project|New project/.test(document.querySelector('[data-testid="wq-bc-project"]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok(/Blank project|New project|NEW/.test(await page.locator('[data-testid="wq-bc-project"]').innerText().catch(() => '')), 'Blank project opens a new project');
  await page.evaluate(() => { location.hash = '#tab=projects'; }); await page.waitForTimeout(800);
  ok(!(await page.locator('[data-testid="projects-start"]').isVisible()) && /your projects: 1/i.test(await page.locator('.projects-sub').innerText()), 'once a project of your own exists the wizard steps aside and the count says 1');
  await page.context().close();
}

console.log('F3 the canvas says when work is not saved');
{
  const page = await fresh('#tab=gantt');
  const B = '[data-testid="unsaved-banner"]';
  ok(await page.locator('.ws-center ' + B).isVisible(), 'an unsaved demo shows the banner on the canvas');
  ok(/lost/i.test(await page.locator(B).innerText()) && /refresh/i.test(await page.locator(B).innerText()), 'it says changes are lost on refresh');
  ok(await page.locator(B).getAttribute('role') === 'status', 'it is a status region');
  // Project > Close project leaves the built-in Riverside demo on screen (no import behind it): the path that used to save a fresh template copy
  await page.evaluate(async () => { const a = window.__wsApp; await a.wsCloseProject(); a.setState({ tab: 'gantt' }); });
  await page.waitForFunction(() => !window.__wsApp._custom && window.__wsApp.state.tab === 'gantt', null, { timeout: 10000 }).catch(() => {});
  await page.waitForSelector(B, { timeout: 5000 }).catch(() => {});
  const pre = await page.evaluate(() => { const a = window.__wsApp, p = a.project, x = p.activities.find(y => y.dur > 0); a.wsCommit({ ...p, activities: p.activities.map(y => (y === x ? { ...y, dur: x.dur + 3 } : y)) }, 'Duration edit'); return { id: x.id, dur: x.dur + 3 }; });
  await page.click('[data-testid="unsaved-banner-save"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="unsaved-banner"]'), null, { timeout: 15000 }).catch(() => {});
  ok(!(await page.locator(B).isVisible()), 'Save version stores it and the banner goes');
  const kept = await page.evaluate(async (pre) => { const a = window.__wsApp, act = a.projActive(); if (!act) return null; const v = await a.projApi.loadVersion(act.cutoff.id); const f = (p) => (p.activities.find(y => y.id === pre.id) || {}).dur; return { saved: f(v.project), open: f(a.project), kind: act.project.kind }; }, pre);
  ok(!!kept && kept.saved === pre.dur && kept.open === pre.dur, 'an edit made on the demo before Save is in the saved version and on screen (' + JSON.stringify(kept) + ', expected dur ' + pre.dur + ')');
  ok(!!kept && kept.kind === 'my', 'the demo is saved to My projects');
  await page.evaluate(() => { const a = window.__wsApp, p = a.project, i = p.activities.findIndex(x => x.dur > 0); a.wsCommit({ ...p, activities: p.activities.map((x, j) => (j === i ? { ...x, dur: x.dur + 1 } : x)) }, 'Duration edit'); });
  await page.waitForSelector(B, { timeout: 5000 }).catch(() => {});
  ok(await page.locator(B).isVisible() && /1 unsaved edit/i.test(await page.locator(B).innerText()), 'an edit to the saved version brings it back, with the edit count');
  await page.context().close();
}

console.log('F5 Benchmark opens the per-activity parity table');
{
  const page = await fresh('#tab=projects');
  await page.click('[data-testid="demo-benchmark"]');
  await page.waitForSelector('[data-testid="bench-table"]', { timeout: 120000 }).catch(() => {});
  ok(await page.locator('[data-testid="bench-dialog"] [role="dialog"]').isVisible(), 'Benchmark opens a dialog, not the Validation tab');
  const head = await page.locator('[data-testid="bench-table"] thead').innerText().catch(() => '');
  ok(['Start', 'Finish', 'Total float', 'Cost', 'Stored', 'App', 'Diff', 'Result'].every(w => head.includes(w)), 'columns: start, finish, total float, cost, each stored / app / diff, and the result');
  const rows = page.locator('[data-testid="bench-row"]'), n = await rows.count();
  const sum = await page.locator('[data-testid="bench-summary"]').innerText().catch(() => '');
  console.log('    ' + n + ' rows · ' + sum);
  ok(n > 10 && /Spider export/.test(sum) && /\d+ of \d+ activities pass/.test(sum), 'one row per activity of the 1km road #5 demo, scored against its Spider export');
  ok(new RegExp('\\b' + n + ' of ' + n + ' activities pass').test(sum) && await page.locator('[data-testid="bench-row"][data-ok="0"]').count() === 0, 'every activity of the demo passes at the stated tolerance (levelled export, judged on the Spider RSC plan)');
  ok(/±1 min/.test(await page.locator('[data-testid="bench-dialog"]').innerText()), 'the tolerance is stated');
  const blanks = await page.$$eval('[data-testid="bench-row"] td.muted[colspan]', ts => [...new Set(ts.map(t => t.textContent.trim()))]);
  console.log('    blank cells say: ' + (blanks.join(' | ') || 'none'));
  ok(blanks.every(b => /not stored in this file|Spider stores no float|gives no float|no cost tables|not kept from the XER/.test(b)), 'every blank cell says why it is blank');
  await page.keyboard.press('Escape');
  ok(!(await page.locator('[data-testid="bench-dialog"]').isVisible()), 'Escape closes it');
  await page.context().close();
}

console.log('F3 / F5 the Benchmark and unsaved dialogs hold the keyboard focus');
{
  const page = await fresh('#tab=gantt');
  const inside = (tid) => page.evaluate((t) => !!document.querySelector('[data-testid="' + t + '"]')?.contains(document.activeElement), tid);
  const focusOpener = () => page.evaluate(() => { const b = document.querySelector('[data-testid="rb-overflow"]'); b.focus(); return document.activeElement === b; });
  const back = () => page.evaluate(() => document.activeElement === document.querySelector('[data-testid="rb-overflow"]'));
  for (const [tid, open, label] of [
    ['bench-dialog', () => page.evaluate(() => window.__wsApp.setState({ benchOpen: true })), 'Benchmark'],
    ['ws-unsaved', async () => { await page.evaluate(() => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map((x, j) => (j === 1 ? { ...x, dur: x.dur + 1 } : x)) }, 'Duration edit'); }); await page.evaluate(() => { window.__wsApp.wsCloseProject(); }); }, 'Unsaved changes'],
  ]) {
    ok(await focusOpener(), label + ': the opener has focus first');
    await open();
    await page.waitForSelector('[data-testid="' + tid + '"] [aria-modal="true"]', { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(300);
    ok(await inside(tid), label + ': focus moves into the dialog on open');
    let held = true;
    for (let i = 0; i < 12; i++) { await page.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab'); if (!(await inside(tid))) held = false; }
    ok(held, label + ': Tab and Shift+Tab stay inside the dialog');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(!(await page.locator('[data-testid="' + tid + '"]').count()), label + ': Escape closes it');
    ok(await back(), label + ': focus returns to the opener on close');
  }
  await page.context().close();
}

console.log('F7 the Notes / Why? panes say where to click');
{
  const page = await fresh('#tab=gantt');
  for (const k of ['why', 'notes']) {
    await page.click('[data-testid="insp-tab-' + k + '"]'); await page.waitForTimeout(300);
    const txt = await page.locator('[data-testid="insp-pane-' + k + '"]').innerText().catch(() => '');
    ok(/on the left/i.test(txt) && /row|bar/i.test(txt), k + ': the empty pane points at the Gantt rows on the left (' + txt.split('\n').find(l => /select|click/i.test(l)) + ')');
  }
  await page.context().close();
}

console.log('F6 the Agent input is a labelled multi-line text box');
for (const [hash, name] of [['#tab=gantt', 'dock'], ['#tab=agent', 'Agent tab']]) {
  const page = await fresh(hash);
  if (name === 'dock') await page.click('[data-testid="insp-dtab-agent"]'); // the dock is tabs: Agent sits behind Properties
  const box = page.getByLabel('Message to the agent', { exact: true }).first();
  ok(await box.count() === 1 && await box.getAttribute('data-testid') === 'agent-input', name + ': getByLabel finds the agent input');
  const a11y = await page.evaluate(() => { const el = document.querySelector('[data-testid="agent-input"]'), lb = el && document.getElementById(el.getAttribute('aria-labelledby') || ''); return el ? { role: el.getAttribute('role'), multi: el.getAttribute('aria-multiline'), label: lb ? lb.tagName : null, ph: el.getAttribute('aria-placeholder') } : null; });
  ok(!!a11y && a11y.role === 'textbox' && a11y.multi === 'true' && a11y.label === 'LABEL' && !!a11y.ph, name + ': role textbox, aria-multiline, a <label> and the hint as aria-placeholder ' + JSON.stringify(a11y));
  if (await box.count()) { await box.click(); await page.keyboard.type('Which activities'); }
  ok(await box.count() && (await box.innerText()).includes('Which activities'), name + ': typing reaches the input');
  await page.context().close();
}

await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
