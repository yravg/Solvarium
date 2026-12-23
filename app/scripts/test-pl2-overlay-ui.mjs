// PlanLab wave 2, alert window in a real Chromium (dev harness, src/workspace/dev/harness.jsx, the real App underneath):
// timeline overlays (TLC-030..032), link between chart dots and cards (REC-021), Open in new tab (REC-031).
// Usage: UI_URL=http://localhost:33181 node scripts/test-pl2-overlay-ui.mjs   (a dev server must be up)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c || got === undefined ? '' : '  [' + String(got).slice(0, 1500) + ']')); if (!c) fails++; };
const tid = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
const pg = await ctx.newPage();
await pg.addInitScript(() => localStorage.setItem("solv.plannerOnboarding.v1", JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
const errors = [];
pg.on('pageerror', e => errors.push(e.stack || e.message));
pg.setDefaultTimeout(20000);

try {
  await pg.goto(BASE + '/ws-harness.html?f=F76');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready);
  await pg.fill(tid('f76-text'), 'Add 50% to the duration of all #Piling activities');
  await pg.click(tid('f76-create'));
  await pg.waitForSelector('[data-testid^="f76-open-"]', { timeout: 120000 }); // the recommendations are computed
  await pg.waitForFunction(() => !document.querySelector('[data-testid^="f76-computing-"]'), null, { timeout: 120000 });

  // ---- TLC-030: the segmented control; Recommendation is disabled until a recommendation is selected
  const n = await pg.evaluate(() => window.__wsApp.project.activities.length);
  ok(await pg.locator(tid('f76-ov-baseline')).getAttribute('aria-pressed') === 'true' && await pg.locator(tid('f76-ov-alert')).isEnabled() && await pg.locator(tid('f76-ov-recommendation')).isDisabled(), 'TLC-030 Baseline pressed, Alert enabled, Recommendation disabled with no recommendation selected');
  ok(await pg.locator(tid('f76-tl-box') + ' [data-tl-bar]').count() === n, 'TLC-030 the timeline draws one block per activity (' + n + ')');

  // ---- TLC-031 / 032: zoom and scroll, then switch: same scroll box, same zoom, same scroll, other blocks; the veil shows while it loads
  const geo = () => pg.evaluate(() => {
    const box = document.querySelector('[data-testid="f76-tl-box"]'), svg = box.querySelector('svg');
    return { top: box.scrollTop, left: box.scrollLeft, w: svg.getAttribute('width'), h: svg.getAttribute('height'), same: box.__mark === 1,
      bars: [...box.querySelectorAll('[data-tl-bar]')].map(g => g.getAttribute('data-tl-bar') + ':' + [...g.querySelectorAll('rect')].map(r => r.getAttribute('y') + '/' + r.getAttribute('height')).join(',')).join(' ') };
  });
  const pane=async k=>{const b=pg.getByTestId('f76-pane-btn-'+k);if(await b.isVisible())await b.click();};
  await pane('tl');
  const h0 = (await geo()).h;
  await pg.click(tid('f76-tl-in'));
  await pg.waitForFunction((h) => document.querySelector('[data-testid="f76-tl-box"] svg').getAttribute('height') !== h, h0);
  await pg.evaluate(() => {
    const box = document.querySelector('[data-testid="f76-tl-box"]'); box.__mark = 1; box.scrollTop = 140;
    window.__veil = 0; // the veil is on screen for a moment only: record that it was drawn
    new MutationObserver(() => { const v = document.querySelector('[data-testid="f76-tl-loading"]'); if (v && v.textContent === 'Loading schedule' && document.querySelector('[data-testid="f76-tl-box"] [data-tl-bar]')) window.__veil++; })
      .observe(document.querySelector('[data-testid="f76-tl"]'), { childList: true, subtree: true });
  });
  const g1 = await geo();
  const pick = async (v) => { await pg.click(tid('f76-ov-' + v)); await pg.waitForFunction((x) => document.querySelector('[data-testid="f76-ov-' + x + '"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-testid="f76-tl"]').dataset.loading === '0', v); return geo(); };
  const g2 = await pick('alert');
  ok(g1.top === 140 && g2.same && g2.top === 140 && g2.left === g1.left && g2.h === g1.h, 'TLC-031 Baseline to Alert: the same scroll box, scroll (140 px) and zoom (same time axis height) kept', JSON.stringify([g1, g2]).replace(/"bars":"[^"]*"/g, ''));
  ok(g2.bars !== g1.bars && g2.bars.split(' ').length === n, 'TLC-031 the blocks are redrawn in place (the delayed ones moved, still ' + n + ')');
  ok(/^Alert · \d+ days · [1-9]\d* blocks moved/.test(await pg.locator(tid('f76-tl-note')).innerText()), 'TLC-031 the note counts the blocks that moved against the baseline', await pg.locator(tid('f76-tl-note')).innerText());
  ok(await pg.evaluate(() => window.__veil) > 0 && await pg.locator(tid('f76-tl-loading')).count() === 0, 'TLC-032 "Loading schedule" was shown over the blocks while the Alert schedule loaded, and is gone after');

  // ---- REC-021: hover links dot and card both ways; a click on the dot selects the recommendation
  // a recommendation whose dot is not under another one (two candidates with the same days and cost share a point)
  await pane('recs');
  await pg.locator(tid('f76-chart')).scrollIntoViewIfNeeded();
  const recId = await pg.evaluate(() => { const st = window.__wsApp.project.ext.F76, a = st.alerts[st.alerts.length - 1];
    return a.recs.filter(r => r.status === 'ready').map(r => r.id).find(id => { const d = document.querySelector('[data-testid="f76-dot-' + id + '"]'), b = d.getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === d; }); });
  const cardOf = pg.locator(tid('f76-rec-' + await pg.evaluate((id) => { const st = window.__wsApp.project.ext.F76; return st.alerts[st.alerts.length - 1].recs.find(r => r.id === id).candId; }, recId)));
  const dot = pg.locator(tid('f76-dot-' + recId));
  const outlined = async () => !/none/.test(await cardOf.evaluate(e => e.style.outline));
  await pg.mouse.move(5, 5);
  ok(await dot.getAttribute('r') === '5.5' && !(await outlined()), 'REC-021 at rest: small dot, card not outlined');
  await cardOf.hover({ position: { x: 20, y: 6 } });
  ok(await dot.getAttribute('r') === '8' && await outlined(), 'REC-021 hovering the card highlights its dot');
  await pg.mouse.move(5, 5);
  await dot.hover();
  ok(await outlined() && await dot.getAttribute('r') === '8', 'REC-021 hovering the dot highlights its card');
  await pg.mouse.move(5, 5);
  ok(!(await outlined()) && await pg.locator(tid('f76-ov-recommendation')).isDisabled(), 'REC-021 the highlight goes when the pointer leaves; nothing is selected yet');
  await dot.click();
  await pg.mouse.move(5, 5);
  ok(await outlined() && await dot.getAttribute('r') === '8' && await pg.locator(tid('f76-ov-recommendation')).isEnabled(), 'REC-021 / TLC-030 clicking the dot selects that recommendation: card and dot stay marked, Recommendation is enabled');

  // ---- TLC-030 / 031: the selected recommendation on the timeline, still the same view
  await pane('tl');
  const g3 = await pick('recommendation');
  const days = await pg.evaluate((id) => { const st = window.__wsApp.project.ext.F76; return Math.round(st.alerts[st.alerts.length - 1].recs.find(r => r.id === id).metrics.days); }, recId);
  ok(g3.same && g3.top === 140 && g3.h === g1.h && new RegExp('Recommendation · ' + days + ' days').test(await pg.locator(tid('f76-tl-note')).innerText()), 'TLC-031 Recommendation drawn in the same view; its days equal the card (' + days + ')', await pg.locator(tid('f76-tl-note')).innerText());
  const g4 = await pick('baseline');
  ok(g4.bars === g1.bars && g4.top === 140, 'TLC-031 back to Baseline: the first blocks again, scroll kept');

  // ---- REC-031: Open in new tab = the scenario in a second browser tab, this tab keeps the live schedule
  await pane('recs');
  const candId = await cardOf.getAttribute('data-testid').then(x => x.slice(8));
  await pg.click(tid('f76-menu-' + candId));
  ok((await pg.locator(tid('f76-menu-list-' + candId) + ' [role="menuitem"]').allInnerTexts()).join('|') === 'Open|Open in new tab|Compare|Accept…|Copy as scenario', 'REC-031 the menu: Open, Open in new tab, Compare, Accept…, Copy as scenario', (await pg.locator(tid('f76-menu-list-' + candId) + ' [role="menuitem"]').allInnerTexts()).join('|'));
  const [tab2] = await Promise.all([ctx.waitForEvent('page'), pg.click(tid('f76-newtab-' + candId))]);
  await tab2.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready && window.__wsApp.activeScenarioId);
  const two = await tab2.evaluate(() => { const a = window.__wsApp; return { sc: a.activeScenarioId, tab: a.state.tab, hash: location.hash, durs: a.project.activities.map(x => x.dur).join() }; });
  const one = await pg.evaluate(() => { const a = window.__wsApp, last = (a.scenarios || []).slice(-1)[0]; return { sc: a.activeScenarioId, last: last.id, durs: last.project.activities.map(x => x.dur).join(), live: a.project.activities.map(x => x.dur).join() }; });
  ok(two.sc === one.last && two.tab === 'gantt' && two.hash.includes('sc=' + one.last) && two.durs === one.durs && two.durs !== one.live, 'REC-031 the new tab opens the recommendation scenario on the Gantt (its durations, not the live ones)', JSON.stringify(two));
  ok(!one.sc, 'REC-031 the first tab keeps the live schedule');
  await tab2.close();

  // ---- ALR-019: the open alert count on the left rail of the app (Risk slot), gone when the alert is dismissed
  await pg.goto(BASE + '/demo'); await pg.waitForSelector(tid('ws-status'), { timeout: 30000 });
  await pg.evaluate(()=>window.__wsApp.initDataset('construction',false)); await pg.waitForTimeout(500);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  if (!(await pg.locator(tid('ws-rail-cat-risk')).count())) await pg.click(tid('ws-rail-all'));
  ok(await pg.locator(tid('ws-rail-badge-cat-risk')).count() === 0, 'ALR-019 no badge on the rail with no open alert');
  await pg.evaluate(() => window.__wsApp.wsOpen('F76'));
  await pg.fill(tid('f76-text'), 'Add 50% to the duration of all #Piling activities');
  await pg.click(tid('f76-create'));
  await pg.waitForSelector(tid('ws-rail-badge-cat-risk'));
  ok((await pg.innerText(tid('ws-rail-badge-cat-risk'))).trim() === '1' && /1 open/.test(await pg.innerText(tid('f76-badge'))), 'ALR-019 one open alert: the rail badge on Risk shows 1, as the window header does');
  await pg.waitForSelector('[data-testid^="f76-open-"]', { timeout: 120000 });
  await pg.click(tid('f76-dismiss'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="ws-rail-badge-cat-risk"]'));
  ok(true, 'ALR-019 dismissing the alert removes the rail badge');
} catch (e) { ok(false, 'run to the end', (e && e.message) || e); }
ok(errors.length === 0, 'no page errors', errors.slice(0, 2).join(' | ').slice(0, 1500));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
