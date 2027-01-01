// Guided review ribbon smoke (dev server, UI_URL; ADR 0009 / NAV-004: the Fuse tab became Analyse > Guided review): each Fuse strip step (Acumen tab) shows the application menu + that tab's Acumen ribbon groups, in Ribbon and Icons style, Maintain on
// and off (set from the ribbon right-click menu); the other groups never carry Fuse toolbars; labels are not clipped; each step and an Acumen Risk button open their screen.
import { chromium } from 'playwright';
import { seedReturningPlanner } from './lib/returning-planner.ts';
const URL = process.env.UI_URL || 'http://localhost:33033/';
const browser = await chromium.launch();
const errs = [];
let fail = 0; const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fail++; };
// the screen each step opens (Acumen's workflow tab -> the SchedMate screen that does that job)
const screen = { 'fuse-sub:assurance:fuse': '[data-testid="fuse-panel"], [data-testid="fuse-empty"]', 'fuse-sub:risk:acumen': '[data-testid="acr-workspace"]', 'fuse-sub:forensics:compare': '[data-testid="sub-compare"].on',
  'fuse-sub:assurance:benchmark': '[data-testid="sub-benchmark"].on', 'fuse-sub:assurance:cleanse': '[data-testid="sub-cleanse"].on', 'fuse-sub:timecost:crash': '[data-testid="sub-crash"].on', 'fuse-sub:assurance:metrics': '[data-testid="sub-metrics"].on' };
const want = { 'fuse-tab:projects': ['fuse.file', 'fuse.s1-data', 'fuse.s1-import', 'fuse.s1-act', 'fuse.s1-scen', 'fuse.s1-edit', 'fuse.s1-pub'], 'fuse-sub:assurance:fuse': ['fuse.file', 'fuse.s2-ribbons', 'fuse.s2-analyze', 'fuse.s2-logic', 'fuse.s2-pub'], 'fuse-sub:assurance:cleanse': ['fuse.file', 'fuse.s2l-checks', 'fuse.s2l-analysis', 'fuse.s2l-pub'],
  'fuse-sub:assurance:benchmark': ['fuse.file', 'fuse.s2b-lib'], 'fuse-sub:risk:acumen': ['fuse.file', 'fuse.s3-views', 'fuse.s3-analysis', 'fuse.s3-templates', 'fuse.s3-register', 'fuse.s3-pub'], 'fuse-sub:timecost:crash': ['fuse.file', 'fuse.s4-accel'],
  'fuse-tab:dash': ['fuse.file', 'fuse.s5-settings', 'fuse.s5-pub'], 'fuse-sub:forensics:compare': ['fuse.file', 'fuse.fo-create', 'fuse.fo-gantt', 'fuse.fo-pub'], 'fuse-sub:assurance:metrics': ['fuse.file', 'fuse.me-metrics', 'fuse.me-calc'], 'fuse-tab:data': ['fuse.file', 'fuse.fi-source'] };
for (const [mode, icons] of [['ribbon', false], ['icons', true]]) for (const maintain of [true, false]) {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 863 } });
  await seedReturningPlanner(ctx);
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('schedmate.fuseStrip', '1'); } }); // the Fuse tab on
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(new globalThis.URL('/demo#tab=gantt', URL).href); await pg.waitForSelector('[data-testid="ribbon"]', { timeout: 30000 });
  // set the style and Maintain through the ribbon right-click menu, as a user would
  const rc = async () => {
    await pg.locator('[data-testid="ribbon"] .tbx .grip').first().click({ button: 'right' });
    await pg.waitForSelector('[data-testid="rb-tb-pop"]');
  };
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
  await pg.click('[data-testid="hdr-group-analyse"]'); await pg.waitForTimeout(300); await pg.click('[data-testid="rb-guided"]'); await pg.waitForTimeout(400);
  const home = { projects: 'plan', dash: 'plan', data: 'plan', timecost: 'schedule' }; // the tools open on Plan and Schedule screens; the steps stay in Analyse
  for (const [tid, exp] of Object.entries(want)) {
    await pg.click(`[data-testid="${tid}"]`); await pg.waitForTimeout(400);
    const grp = await pg.getAttribute('[data-testid="ribbon"]', 'data-group');
    const over = pg.locator('[data-testid="rb-overflow"]'); // what does not fit beside the workflow steps sits behind More, in the same order
    if (await over.count()) { await over.click(); await pg.waitForSelector('[data-testid="rb-overflow-pop"]'); }
    const bars = await pg.$$eval('[data-testid="ribbon"] .tbx, [data-testid="rb-overflow-pop"] .tbx', bs => bs.map(b => b.dataset.tb).filter(id => id.startsWith('fuse.'))); // the open group's own bars sit beside them
    if (await over.count()) await over.click();
    const cut = await pg.$$eval('[data-testid="ribbon"] .tbx[data-style="fuse"] .rb-cmd > span', ss => ss.filter(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().width < 4).map(x => x.textContent));
    if (!icons) ok(!cut.length, `${tid}: no clipped label ${cut.join(',')}`);
    const tab = tid.replace(/^fuse-(tab|sub):/, '').split(':')[0];
    ok(grp === (home[tab] || 'analyse') && JSON.stringify(bars) === JSON.stringify(exp), `${tid}: header group ${grp}, ${bars.join(', ')}`); // R2: the header shows the true group
    if (screen[tid] && !icons && maintain) ok(await pg.locator(screen[tid]).count() > 0, `${tid}: opens its screen (${screen[tid]})`);
  }
  // a Fuse button works: Acumen Risk > Register opens the Acumen Risk workspace on its Risk Register view and stays in Fuse
  await pg.click('[data-testid="fuse-sub:risk:acumen"]'); await pg.waitForTimeout(300);
  await pg.click('[data-testid="rb-fuse-s3-views-register"]'); await pg.waitForTimeout(500);
  ok((await pg.getAttribute('[data-testid="ribbon"]', 'data-group')) === 'analyse' && await pg.locator('[data-testid="fuse-strip"]').count() === 1 && await pg.locator('[data-testid="acr-workspace"] [data-testid="acr-view-register"][aria-selected="true"]').count() === 1, 'Register button: Acumen Risk workspace on Risk Register, still in Analyse with the guided stepper');
  ok(/on|true/.test(await pg.$eval('[data-testid="rb-fuse-s3-views-register"]', b => b.className + ' ' + (b.getAttribute('aria-pressed') || ''))), 'Register button shows pressed');
  await pg.click('[data-testid="rb-fuse-s3-templates-matrix"]'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid="acr-view-matrix"][aria-pressed="true"]').count() === 1, 'Matrix button: Risk Matrix view');
  // S2 // Diagnostics > Publish > Briefing: the Acumen Risk Executive Briefing
  await pg.click('[data-testid="fuse-sub:assurance:fuse"]'); await pg.waitForTimeout(300);
  await pg.click('[data-testid="rb-fuse-s2-pub-briefing"]'); await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid="acr-workspace"] [data-testid="acr-view-briefing"][aria-pressed="true"]').count() === 1, 'Publish > Briefing: Executive Briefing of the Acumen Risk workspace');
  await ctx.close();
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await browser.close();
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
