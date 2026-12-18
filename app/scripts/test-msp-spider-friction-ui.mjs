import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'https://solvarium.tail314bf8.ts.net';
const SHOT_DIR = process.env.SHOT_DIR || '';

const wd = (d, on) => `<WeekDay><DayType>${d}</DayType><DayWorking>${on}</DayWorking>${on ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>' : ''}</WeekDay>`;
const MSP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion><Name>Cleanroom Warehouse Fitout</Name>
  <StartDate>2026-02-02T08:00:00</StartDate><CalendarUID>1</CalendarUID><MinutesPerDay>480</MinutesPerDay>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>${wd(1,0)}${[2,3,4,5,6].map(d => wd(d,1)).join('')}${wd(7,0)}</WeekDays></Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Cleanroom Warehouse Fitout</Name><OutlineNumber>0</OutlineNumber><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Site Survey &amp; Permits</Name><WBS>1.1</WBS><OutlineNumber>1.1</OutlineNumber><OutlineLevel>1</OutlineLevel><Start>2026-02-02T08:00:00</Start><Finish>2026-02-06T17:00:00</Finish><Duration>PT40H0M0S</Duration><PercentComplete>100</PercentComplete></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Slab Trenching &amp; Conduit</Name><WBS>1.2</WBS><OutlineNumber>1.2</OutlineNumber><OutlineLevel>1</OutlineLevel><Start>2026-02-09T08:00:00</Start><Finish>2026-02-18T17:00:00</Finish><Duration>PT64H0M0S</Duration><PercentComplete>50</PercentComplete><PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink></Task>
  </Tasks>
</Project>`;

async function testMsp(browser) {
  const tmpXml = path.join(os.tmpdir(), 'solv-cleanroom-msp-test.xml');
  fs.writeFileSync(tmpXml, MSP_XML);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [], consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-role-msp"]', { timeout: 15000 });
  await page.click('[data-testid="planner-role-msp"]');
  await page.waitForTimeout(400);
  const minBtn = page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /–|Hide|×/ }).first();
  if (await minBtn.isVisible().catch(() => false)) await minBtn.click();

  // MSF-01: Ctrl+K finds Task Usage, Tracking Gantt, Resource Sheet
  await page.keyboard.press('Control+k');
  const inp = page.locator('input[placeholder*="Search"], input[placeholder*="Command"], .cmd-palette input').first();
  await inp.waitFor({ state: 'visible', timeout: 5000 });
  for (const [q, expected] of [['Task Usage', 'Assignments'], ['Tracking Gantt', 'Baselines'], ['Resource Sheet', 'Resource master']]) {
    await inp.fill(q);
    await page.waitForTimeout(200);
    const items = await page.locator('[role="option"]').allTextContents();
    assert.ok(items.some(t => t.toLowerCase().includes(expected.toLowerCase())), `Ctrl+K "${q}" must include "${expected}", got: ${items.slice(0, 3).join(' | ')}`);
  }
  await page.keyboard.press('Escape');

  // MSF-02: #tab=data defaults to Progress columns for MS Project role
  await page.goto(BASE + '/demo#tab=data', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="data-preset-p6"]', { timeout: 15000 });
  assert.equal(await page.getAttribute('[data-testid="data-preset-p6"]', 'aria-checked'), 'true', 'DataTab must default to Progress preset for MS Project role');

  // MSF-03: F16 import MSP XML -> Open in Gantt button navigates to Gantt with imported tasks
  await page.goto(BASE + '/demo?r=16', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="ws-win-F16"]', { timeout: 15000 });
  await page.locator('[data-testid="ws-win-F16"] input[type="file"]').first().setInputFiles(tmpXml);
  await page.waitForSelector('[data-testid="mm-import"]', { timeout: 10000 });
  await page.click('[data-testid="mm-import"]');
  await page.waitForSelector('[data-testid="f16-open-gantt"]', { timeout: 8000 });
  await page.click('[data-testid="f16-open-gantt"]');
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-testid="ws-win-F16"]').isVisible().catch(() => false), false, 'F16 must close on Open in Gantt');
  const body = await page.locator('body').textContent();
  assert.ok(body.includes('Slab Trenching'), 'Imported MSP XML task must be visible on Gantt');
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-msp-gantt-after-import.png` });

  const ov = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(ov, true, 'MSP desktop must have 0 horizontal overflow');
  assert.equal(pageErrors.length, 0, `MSP pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `MSP consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
}

async function testSpider(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [], consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-role-spider"]', { timeout: 15000 });
  await page.click('[data-testid="planner-role-spider"]');
  await page.waitForTimeout(500);
  await page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /Open demo/i }).first().click();
  await page.waitForTimeout(1500);
  const minBtn = page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /–|Hide|×/ }).first();
  if (await minBtn.isVisible().catch(() => false)) await minBtn.click();

  // SPF-04: Spider ribbon scroll-right affordance appears at 1440px when overflowing and scrolls smoothly
  const rbScrollRight = page.locator('[data-testid="rb-scroll-right"]');
  if (await rbScrollRight.isVisible().catch(() => false)) {
    await rbScrollRight.click();
    await page.waitForTimeout(350);
    const sl = await page.evaluate(() => (document.querySelector('[data-testid="ribbon"]') || {}).scrollLeft || 0);
    assert.ok(sl > 0, `Clicking rb-scroll-right must scroll ribbon horizontally, got scrollLeft=${sl}`);
  }

  // SPF-02: Hide empty trend panes toggle hides empty trendscen/trendmc while keeping EVA pane
  if (await page.locator('[data-testid="gantt-diagrams"]').isVisible().catch(() => false)) {
    await page.click('[data-testid="gantt-diagrams"]');
    await page.waitForSelector('[data-testid="gantt-diagrams-hide-empty"]', { timeout: 5000 });
    await page.click('[data-testid="gantt-diagrams-hide-empty"]');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-testid="gantt-panel-eva"]').isVisible().catch(() => false), true, 'EVA pane must remain visible');
    assert.equal(await page.locator('[data-testid="gantt-panel-trendmc"]').isVisible().catch(() => false), false, 'Empty MC trend pane must hide when toggle is checked');
  }

  // SPF-01: Spider Calculation -> Resource constrained scheduling options -> Level now -> F44 header shows real hours & non-zero +wd delta
  await page.click('[data-testid="sp-menu-btn-calc"]');
  await page.waitForTimeout(250);
  await page.locator('[role="menuitem"]').filter({ hasText: /Resource constrained scheduling options/i }).first().click();
  await page.waitForSelector('[data-testid="ws-win-F18"]', { timeout: 10000 });
  await page.locator('[data-testid="ws-win-F18"] button').filter({ hasText: /Level now/i }).first().click();
  await page.waitForSelector('[data-testid="f44-delta"]', { timeout: 12000 });
  const deltaTxt = (await page.textContent('[data-testid="f44-delta"]') || '').trim();
  assert.ok(!deltaTxt.includes('230 h -> levelled 230 h'), `F44 delta must not show stale 230 h -> 230 h, got: ${deltaTxt}`);
  assert.match(deltaTxt, /\+\d+(\.\d+)?\s*wd/, `F44 delta must show positive +wd delay on MeuPredio, got: ${deltaTxt}`);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-spider-f44-delta.png` });

  // SPF-03: Ctrl+K finds sprj -> SolvaImport
  await page.keyboard.press('Control+k');
  const inp = page.locator('input[placeholder*="Search"], input[placeholder*="Command"], .cmd-palette input').first();
  await inp.waitFor({ state: 'visible', timeout: 5000 });
  await inp.fill('sprj');
  await page.waitForTimeout(200);
  const items = await page.locator('[role="option"]').allTextContents();
  assert.ok(items.some(t => /SolvaImport|Export/i.test(t)), `Ctrl+K "sprj" must match Import/Export, got: ${items.slice(0, 3).join(' | ')}`);
  await page.keyboard.press('Escape');

  assert.equal(pageErrors.length, 0, `Spider pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Spider consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
}

async function testSimpleDesktopAndMobile(browser) {
  // Desktop 1440x900
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const pageErrors = [], consoleErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-testid="planner-role-new"]', { timeout: 15000 });
    await page.click('[data-testid="planner-role-new"]');
    await page.waitForSelector('[data-testid="simple-real"]', { timeout: 10000 });
    await page.waitForTimeout(400);
    const minBtn = page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /–|Hide|×/ }).first();
    if (await minBtn.isVisible().catch(() => false)) await minBtn.click();

    // SMF-04: Beginner lands on Simple Home with Guided Workflows & Starter Blueprints
    const homeTxt = await page.textContent('[data-testid="simple-real"]');
    assert.match(homeTxt || '', /4 Clean-Room Industry Starter Blueprints/i, 'Beginner must land on Simple Home blueprints');
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-simple-home-desktop.png` });

    // SMF-03: Simple ? Help popover closes on Escape
    await page.click('[data-testid="planner-help-trigger"]');
    await page.waitForSelector('[data-testid="planner-help-pop"]', { timeout: 5000 }).catch(() => {});
    const popBeforeEsc = await page.locator('.smw-pop').isVisible().catch(() => false);
    assert.equal(popBeforeEsc, true, 'Simple ? Help popover must open on click');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const popAfterEsc = await page.locator('.smw-pop').isVisible().catch(() => false);
    assert.equal(popAfterEsc, false, 'Simple ? Help popover must close on Escape');

    // SMF-05: Simple status bar hides full-mode technical jargon
    assert.equal(await page.getAttribute('[data-testid="ws-status"]', 'data-simple'), '1', 'StatusBar must set data-simple="1" in Simple mode');
    assert.equal(await page.locator('[data-testid="ws-status-playbooks"]').isVisible().catch(() => false), false, 'Simple status bar must hide playbooks path');

    // SMF-02: Switch to Gantt -> Overloads (0) matches Overloads 0 KPI
    await page.locator('[data-testid="simple-real"] [role="tab"], [data-testid="simple-real"] button').filter({ hasText: /^Gantt$/ }).first().click();
    await page.waitForTimeout(500);
    const ganttTxt = await page.textContent('[data-testid="simple-real"]');
    assert.ok(ganttTxt.includes('Overloads (0)'), 'Simple Gantt filter pill must show Overloads (0) on blank project');
    assert.ok(!ganttTxt.includes('Overloads (1)'), 'Simple Gantt filter pill must not show false-positive Overloads (1)');
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/04-simple-gantt-desktop.png` });

    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), true, 'Simple desktop must have 0 horizontal overflow');
    assert.equal(pageErrors.length, 0, `Simple desktop pageErrors: ${pageErrors.join('; ')}`);
    assert.equal(consoleErrors.length, 0, `Simple desktop consoleErrors: ${consoleErrors.join('; ')}`);
    await ctx.close();
  }

  // Mobile 390x844
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const pageErrors = [], consoleErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-testid="planner-role-new"]', { timeout: 15000 });
    await page.click('[data-testid="planner-role-new"]');
    await page.waitForSelector('[data-testid="simple-real"]', { timeout: 10000 });
    await page.waitForTimeout(400);
    const minBtn = page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /–|Hide|×/ }).first();
    if (await minBtn.isVisible().catch(() => false)) await minBtn.click();
    await page.waitForTimeout(300);

    // SMF-01: On 390x844 mobile, main workspace fills viewport (>=340px wide, 0 overlap with collapsed chat rail)
    const geom = await page.evaluate(() => {
      const main = document.querySelector('.smw-main');
      const chat = document.querySelector('.smw-chat');
      const r = main ? main.getBoundingClientRect() : null;
      const cr = chat ? chat.getBoundingClientRect() : null;
      return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, mainW: r ? Math.round(r.width) : 0, mainL: r ? Math.round(r.left) : 0, chatR: cr ? Math.round(cr.right) : 0 };
    });
    assert.ok(geom.mainW >= 340, `Simple mobile .smw-main must be >=340px wide, got ${geom.mainW}px`);
    assert.ok(geom.chatR <= geom.mainL + 2, `Collapsed chat rail (right=${geom.chatR}) must not overlap .smw-main (left=${geom.mainL})`);
    assert.ok(geom.sw <= geom.iw + 2, `Simple mobile must have 0 horizontal overflow, got sw=${geom.sw} iw=${geom.iw}`);
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/05-simple-mobile-390.png` });

    assert.equal(pageErrors.length, 0, `Simple mobile pageErrors: ${pageErrors.join('; ')}`);
    assert.equal(consoleErrors.length, 0, `Simple mobile consoleErrors: ${consoleErrors.join('; ')}`);
    await ctx.close();
  }
}

const browser = await chromium.launch();
try {
  await testMsp(browser);
  await testSpider(browser);
  await testSimpleDesktopAndMobile(browser);
  console.log('PASS  test-msp-spider-friction-ui (1440x900 + 390x844 live Playwright proof)');
} finally {
  await browser.close();
}
