// Fuse tab ribbon smoke (dev server, UI_URL): each Fuse strip step shows Fuse Project + its own toolbars, in Ribbon and Icons style, Maintain on
// and off (set from the ribbon right-click menu); the other groups never carry Fuse toolbars; labels are not clipped; each step and an Acumen Risk button open their screen.
import { chromium } from 'playwright';
const URL = process.env.UI_URL || 'http://localhost:33033/';
const browser = await chromium.launch();
const errs = [];
let fail = 0; const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fail++; };
// the screen each step opens (Acumen's workflow tab -> the SchedMate screen that does that job)
const screen = { 'fuse-sub:assurance:fuse': '[data-testid="fuse-panel"], [data-testid="fuse-empty"]', 'fuse-sub:risk:acumen': '[data-testid="acr-workspace"]', 'fuse-sub:forensics:compare': '[data-testid="sub-compare"].on',
  'fuse-sub:assurance:benchmark': '[data-testid="sub-benchmark"].on', 'fuse-sub:assurance:cleanse': '[data-testid="sub-cleanse"].on', 'fuse-sub:timecost:crash': '[data-testid="sub-crash"].on', 'fuse-sub:assurance:metrics': '[data-testid="sub-metrics"].on' };
const want = { 'fuse-tab:projects': ['fuse.project', 'fuse.filter'], 'fuse-sub:assurance:fuse': ['fuse.project', 'fuse.analysis', 'fuse.filter'], 'fuse-sub:assurance:cleanse': ['fuse.project', 'fuse.analysis', 'fuse.filter'],
  'fuse-sub:assurance:benchmark': ['fuse.project', 'fuse.analysis', 'fuse.filter'], 'fuse-sub:risk:acumen': ['fuse.project', 'fuse.risk'], 'fuse-sub:timecost:crash': ['fuse.project', 'fuse.accel'],
  'fuse-tab:dash': ['fuse.project', 'fuse.report'], 'fuse-sub:forensics:compare': ['fuse.project', 'fuse.forensics'], 'fuse-sub:assurance:metrics': ['fuse.project', 'fuse.analysis', 'fuse.filter'], 'fuse-tab:data': ['fuse.project', 'fuse.filter'] };
for (const [mode, icons] of [['ribbon', false], ['icons', true]]) for (const maintain of [true, false]) {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 863 } });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('schedmate.fuseStrip', '1'); } }); // the Fuse tab on
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(URL); await pg.waitForSelector('[data-testid="ribbon"]', { timeout: 30000 });
  // set the style and Maintain through the ribbon right-click menu, as a user would
  const rc = async () => { await pg.locator('[data-testid="ribbon"]').click({ button: 'right', position: { x: 1500, y: 10 } }); await pg.waitForSelector('[data-testid="rb-tb-pop"]'); };
  await rc(); await pg.click('[data-testid="rb-tbstyle-' + mode + '"]');
  await rc(); const mt = await pg.getAttribute('[data-testid="rb-tb-maintain"]', 'aria-checked');
  if ((mt === 'true') !== maintain) await pg.click('[data-testid="rb-tb-maintain"]');
  ok((await pg.getAttribute('[data-testid="rb-tb-maintain"]', 'aria-checked')) === String(maintain), `${mode}/maintain=${maintain}: right-click Maintain checkbox reads ${maintain}`);
  await pg.keyboard.press('Escape');
  console.log(`${mode} / Maintain ${maintain ? 'on' : 'off'}`);
  // a normal group never carries Fuse bars
  await pg.click('[data-testid="hdr-group-plan"]'); await pg.waitForTimeout(300);
  const plan = await pg.$$eval('[data-testid="ribbon"] .tbx', bs => bs.map(b => b.dataset.tb));
  ok(!plan.some(x => x.startsWith('fuse.')), `Plan tab: no Fuse toolbars (${plan.length} bars)`);
  await pg.click('[data-testid="hdr-group-fuse"]'); await pg.waitForTimeout(400);
  for (const [tid, exp] of Object.entries(want)) {
    await pg.click(`[data-testid="${tid}"]`); await pg.waitForTimeout(400);
    const grp = await pg.getAttribute('[data-testid="ribbon"]', 'data-group');
    const bars = await pg.$$eval('[data-testid="ribbon"] .tbx', bs => bs.map(b => b.dataset.tb));
    const cut = await pg.$$eval('[data-testid="ribbon"] .tbx[data-style="fuse"] .rb-cmd > span', ss => ss.filter(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().width < 4).map(x => x.textContent));
    if (!icons) ok(!cut.length, `${tid}: no clipped label ${cut.join(',')}`);
    ok(grp === 'fuse' && JSON.stringify(bars) === JSON.stringify(exp), `${tid}: ${bars.join(', ')}`);
    if (screen[tid] && !icons && maintain) ok(await pg.locator(screen[tid]).count() > 0, `${tid}: opens its screen (${screen[tid]})`);
  }
  // a Fuse button works: Acumen Risk > Register opens the Acumen Risk workspace on its Risk Register view and stays in Fuse
  await pg.click('[data-testid="fuse-sub:risk:acumen"]'); await pg.waitForTimeout(300);
  await pg.click('[data-testid="rb-fuse-risk-register"]'); await pg.waitForTimeout(500);
  ok((await pg.getAttribute('[data-testid="ribbon"]', 'data-group')) === 'fuse' && await pg.locator('[data-testid="acr-workspace"] [data-testid="acr-view-register"][aria-selected="true"]').count() === 1, 'Register button: Acumen Risk workspace on Risk Register, ribbon stays Fuse');
  ok(/on|true/.test(await pg.$eval('[data-testid="rb-fuse-risk-register"]', b => b.className + ' ' + (b.getAttribute('aria-pressed') || ''))), 'Register button shows pressed');
  await pg.click('[data-testid="rb-fuse-risk-matrix"]'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid="acr-view-matrix"][aria-pressed="true"]').count() === 1, 'Matrix button: Risk Matrix view');
  // S5 // Dashboard > Briefing: the Acumen Risk Executive Briefing
  await pg.click('[data-testid="fuse-tab:dash"]'); await pg.waitForTimeout(300);
  await pg.click('[data-testid="rb-fuse-report-briefing"]'); await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid="acr-workspace"] [data-testid="acr-view-briefing"][aria-pressed="true"]').count() === 1, 'Report > Briefing: Executive Briefing of the Acumen Risk workspace');
  await ctx.close();
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await browser.close();
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
