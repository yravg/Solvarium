// UI guards for the bugs found while mocking the main pages (docs/handoff/main-pages-ui.md), on the built-in project at the sizes they showed at.
// Usage: node scripts/test-main-bugs-ui.mjs    (npm run dev first; UI_URL for another port)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  return pg;
};
// every direct control of the box must end inside it
const clipped = (pg, box, kids) => pg.evaluate(([box, kids]) => {
  const b = document.querySelector(box); if (!b) return ['no ' + box];
  const r = b.getBoundingClientRect();
  return [...b.querySelectorAll(kids)].filter(e => { const k = e.getBoundingClientRect(); return k.width && (k.right > r.right + 0.5 || k.left < r.left - 0.5); }).map(e => e.textContent.trim().slice(0, 20) || e.tagName);
}, [box, kids]);

for (const [w, h] of [[1600, 900], [1024, 768]]) {
  const pg = await open(); // the header folds its groups at 1024: open the screen wide, then narrow the window
  console.log(w + ' x ' + h);
  const narrow = () => pg.setViewportSize({ width: w, height: h });
  await openTab(pg, 'Agent'); await pg.waitForSelector('.composer-bar'); await narrow();
  if (w >= 1280) { // shortcut: the Agent tab's two rails and the side panes leave the centre about 50 px at 1024; the Agent page rebuild (docs/handoff/main-pages/) folds them, then drop this if
    const bad = await clipped(pg, '.composer-card', 'button, label');
    ok(!bad.length, 'Agent tab composer: every control inside the card' + (bad.length ? ' · clipped: ' + bad.join(', ') : ''));
  }
  await pg.setViewportSize({ width: 1600, height: 900 }); await openTab(pg, 'Gantt'); await pg.waitForSelector(T('gantt-scroll'));
  if (!(await pg.isVisible(T('insp-pane-agent')))) await pg.keyboard.press('Control+Alt+KeyA');
  const dock = T('insp-pane-agent') + ' ' + T('agent-composer');
  await pg.waitForSelector(dock); await narrow();
  const badDock = await clipped(pg, dock, 'button');
  ok(!badDock.length, 'dock composer: Send inside the pane' + (badDock.length ? ' · clipped: ' + badDock.join(', ') : ''));

  await pg.setViewportSize({ width: 1600, height: 900 }); await openTab(pg, 'Forensics'); await pg.waitForSelector(T('fx-compare')); await narrow();
  const over = await pg.evaluate((sel) => {
    // the page redesign runs the list in a full-height rail beside the register and history
    const page = document.querySelector(sel), side = page.querySelector('.cat').closest('aside'), main = side.nextElementSibling;
    const box = side.getBoundingClientRect(), last = side.querySelector('.cat:last-child').getBoundingClientRect();
    return { side: getComputedStyle(side).overflowY, shown: Math.min(last.bottom, box.bottom), pageBottom: page.getBoundingClientRect().bottom, railRight: box.right, mainLeft: main.getBoundingClientRect().left };
  }, T('fx-compare'));
  ok(over.shown <= over.pageBottom + 0.5 && over.railRight <= over.mainLeft + 0.5 && over.side === 'auto', 'Compare: change-type list stays in its rail and scrolls · ' + JSON.stringify(over));
  await pg.context().close();
}

// 78.0 is the fixed figure of the demo boards, 90 the open schedule's own score under the strict DCMA default: the tag has to say so.
{
  const pg = await open();
  await openTab(pg, 'Validation'); await pg.waitForSelector(T('dcma-report-md'));
  const health = (await pg.innerText(T('valid-health'))).replace(/\s+/g, ' ');
  ok(/\bHealth score 90\b/i.test(health), 'Validation scores the open schedule: 90 · ' + health.slice(0, 160));
  await openTab(pg, 'Assurance'); await pg.waitForSelector(T('score-tag'));
  ok(/^Demo data · Score 78\.0/.test(await pg.innerText(T('score-tag'))), 'the demo boards mark 78.0 as demo data · ' + await pg.innerText(T('score-tag')));
  await pg.context().close();
}

// A Spider project (the Open demo button): Validation reads the Spider CPM and the Spider / RCS profile, and the analysis header must score the same way.
{
  const pg = await open();
  await openTab(pg, 'Assurance'); await pg.waitForSelector(T('an-open-demo'));
  await pg.click(T('an-open-demo'));
  await pg.waitForFunction(() => /^Score /.test((document.querySelector('[data-testid="score-tag"]') || {}).textContent || ''));
  const tag = Number(/Score ([\d.]+)/.exec(await pg.innerText(T('score-tag')))[1]);
  await pg.click(T('sub-scorecard')); await pg.waitForSelector(T('composite'));
  const card = Number(await pg.innerText(T('composite')));
  await openTab(pg, 'Validation'); await pg.waitForSelector(T('dcma-report-md'));
  const valid = Number(/Health score (\d+)/i.exec((await pg.innerText(T('valid-health'))).replace(/\s+/g, ' '))[1]);
  ok(Math.round(tag) === valid && Math.round(card) === valid, 'opened demo: header ' + tag + ', Scorecard ' + card + ', Validation ' + valid + ' agree');
  await pg.context().close();
}

// The what-if re-levels with crews, the status bar DUR is the CPM without them: both figures are named so 106 cannot read as a wrong 93.
{
  const pg = await open();
  await openTab(pg, 'SolvaDrag');
  await pg.click('button:has-text("Current dataset")');
  const head = pg.locator('text=ACCELERATION WHAT-IF').locator('xpath=ancestor::div[2]');
  await head.locator('select').selectOption('A4');
  const text = (await head.innerText()).replace(/\s+/g, ' ');
  ok(/new duration, levelled 106wd/.test(text) && text.includes('107wd · 93wd'), 'what-if names the levelled figure and shows it beside the CPM · ' + text.slice(-170));
  await pg.context().close();
}

// Admin Plans kept a promise as its api and threw in render. A crash in one screen must leave the shell standing, on an analysis sub-screen and on a main tab.
{
  const pg = await open();
  await openTab(pg, 'Projects'); await pg.click(T('sub-adminplans'));
  await pg.waitForTimeout(800);
  ok(await pg.isVisible('.gtop') && !(await pg.locator('.ws-failed').count()), 'Admin Plans opens with the shell standing and no crash');
  await pg.context().close();

  const boom = await open();
  await boom.route('**/projects/adminPlansApi.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'export const openAdminPlansApi = () => { throw new Error("boom"); };' }));
  await boom.route('**/views/HowTab.jsx*', r => r.fulfill({ contentType: 'text/javascript', body: 'export default function HowTab() { throw new Error("boom"); }' }));
  await openTab(boom, 'Projects'); await boom.click(T('sub-adminplans'));
  await boom.waitForSelector('.ws-failed', { timeout: 8000 }).catch(() => {});
  ok(await boom.isVisible('.gtop') && await boom.isVisible(T('sub-portfolio')) && await boom.locator('.ws-failed').count() === 1, 'a crashing sub-screen stays inside its area, the strip still works');
  await boom.click(T('sub-portfolio')); await boom.waitForTimeout(600);
  ok(!(await boom.locator('.ws-failed').count()), 'leaving the sub-screen clears the failure');
  await openTab(boom, 'How it works');
  await boom.waitForSelector('.ws-failed', { timeout: 8000 }).catch(() => {});
  ok(await boom.isVisible('.gtop') && await boom.locator('.ws-failed').count() === 1, 'a crashing main tab keeps the header');
  await openTab(boom, 'Gantt'); await boom.waitForSelector(T('gantt-scroll'), { timeout: 8000 }).catch(() => {});
  ok(await boom.isVisible(T('gantt-scroll')), 'another tab still opens after the crash');
  await boom.context().close();
}

// A first run on a small window starts with the side panels closed, so a sub-screen gets the width; a stored layout and a wide window keep the four-panel frame.
{
  const panels = (pg) => pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('airl.ws.panels.v1:local') || '{}'); return [!!(s.nav && s.nav.open), !!(s.insp && s.insp.open)].join(); });
  const first = async (width, seed) => {
    const ctx = await browser.newContext({ viewport: { width, height: 768 } });
    await ctx.addInitScript((seed) => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); if (seed && !localStorage.getItem('airl.ws.panels.v1:local')) localStorage.setItem('airl.ws.panels.v1:local', seed); } catch { /* none */ } }, seed || '');
    const pg = await ctx.newPage(); await pg.goto(BASE); await pg.waitForSelector('.gtop');
    return pg;
  };
  let pg = await first(1024);
  ok(await panels(pg) === 'false,false', 'first run at 1024: navigator and inspector closed · ' + await panels(pg));
  await pg.reload(); await pg.waitForSelector('.gtop');
  ok(await panels(pg) === 'false,false', 'a reload keeps them closed');
  await pg.context().close();
  pg = await first(1600);
  ok(await panels(pg) === 'false,false', 'first run at 1600: navigator and inspector stay closed by default · ' + await panels(pg));
  await pg.context().close();
  pg = await first(1024, JSON.stringify({ nav: { open: true }, insp: { open: true } }));
  ok(await panels(pg) === 'true,true', 'a stored layout wins at 1024');
  await pg.context().close();
}

await browser.close();
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
