import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'http://127.0.0.1:4173';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

async function runViewport(browser, name, viewport) {
  const ctx = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle', timeout: 30000 });

  const welcome = await page.$('[data-testid="planner-welcome"]');
  if (welcome) {
    await page.click('[data-testid="planner-role-p6"]');
    await page.waitForSelector('[data-testid="planner-welcome"]', { state: 'detached', timeout: 10000 });
    const minBtn = await page.$('[data-testid="planner-checklist-min"]');
    if (minBtn) await minBtn.click();
  }

  await page.waitForSelector('[data-testid="gantt-tab"], .gt-row, .ws-host', { timeout: 15000 });
  await page.waitForTimeout(500);

  const overflowGantt = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowGantt, true, `${name}: horizontal overflow on Gantt`);

  const iconAudit = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const missingAria = [];
    for (const b of btns) {
      const text = (b.innerText || '').trim();
      const isIconOnly = !text || /^[×✕▾▴◀▶−+\-?★☆⋮⋯⚙✓✔✗✘]+$/.test(text);
      if (!isIconOnly) continue;
      if (!b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby')) {
        missingAria.push(b.getAttribute('data-testid') || b.className || text);
      }
    }
    return { totalVisible: btns.length, missingAria };
  });
  assert.deepEqual(iconAudit.missingAria, [], `${name}: visible icon-only buttons missing aria-label: ${iconAudit.missingAria.join(', ')}`);

  if (viewport.width >= 1024) {
    const tipCheck = await page.evaluate(() => {
      const get = (tid) => {
        const el = document.querySelector(`[data-testid="${tid}"]`);
        return el ? { title: el.getAttribute('title') || '', aria: el.getAttribute('aria-label') || '' } : null;
      };
      return {
        fsSort: get('fs-s-open'),
        fsFilter: get('fs-f-open'),
        inspProps: get('insp-tab-props'),
        inspWhy: get('insp-tab-why'),
      };
    });
    if (tipCheck.fsSort) {
      assert.ok(tipCheck.fsSort.title.includes('P6:'), `fs-s-open title missing P6: ${tipCheck.fsSort.title}`);
      assert.ok(tipCheck.fsSort.aria.includes('P6:'), `fs-s-open aria missing P6: ${tipCheck.fsSort.aria}`);
    }
    if (tipCheck.inspProps) {
      assert.ok(tipCheck.inspProps.title.includes('P6:'), `insp-tab-props title missing P6: ${tipCheck.inspProps.title}`);
    }
    if (tipCheck.inspWhy) {
      assert.ok(tipCheck.inspWhy.title.includes('P6:'), `insp-tab-why title missing P6: ${tipCheck.inspWhy.title}`);
    }

    const barTip = await page.evaluate(() => {
      const bars = [...document.querySelectorAll('[title*="Total Float"], [title*="Critical path"], [title*="Negative float"]')];
      return bars.length ? bars[0].getAttribute('title') : '';
    });
    assert.ok(barTip.length > 0, `${name}: expected Gantt bar hover tooltip with plain-English float/criticality`);

    const row = await page.$('[data-ckey="name"]');
    if (row) await row.click();
    await page.waitForTimeout(300);

    const propsOpen = await page.$('[data-testid="insp-card-explain"]');
    if (!propsOpen) {
      const propsBtn = await page.$('[data-testid="insp-tab-props"]');
      if (propsBtn) await propsBtn.click();
      await page.waitForSelector('[data-testid="insp-card-explain"]', { timeout: 10000 });
    }
    const critTxt = await page.textContent('[data-testid="insp-explain-crit"]');
    const drvTxt = await page.textContent('[data-testid="insp-explain-driver"]');
    assert.ok(critTxt && critTxt.trim().length > 10, `${name}: empty criticality explanation`);
    assert.ok(drvTxt && drvTxt.trim().length > 10, `${name}: empty driver explanation`);

    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-inspector-explain-${name}.png` });

    const whyBtn = await page.$('[data-testid="insp-tab-why"]');
    if (whyBtn) {
      await whyBtn.click();
      await page.waitForSelector('[data-testid="insp-why-plain"]', { timeout: 10000 });
      const whyTxt = await page.textContent('[data-testid="insp-why-plain"]');
      assert.ok(whyTxt && whyTxt.trim().length > 10, `${name}: empty Why plain-English block`);
      if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-why-explain-${name}.png` });
    }

    await page.goto(BASE + '/demo#tab=gantt&r=10', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('[data-testid="f10"]', { state: 'attached', timeout: 10000 });
    const folded = await page.$('[data-testid="ws-dock-bottom"][data-folded="1"] .ws-title');
    if (folded) {
      await folded.click();
      await page.waitForTimeout(300);
    }
    const f10Status = await page.textContent('[data-testid="f10-status"]');
    assert.ok(f10Status && f10Status.trim().length > 0, `${name}: expected F10 status chip`);
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-f10-calc-report-${name}.png` });
  } else {
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-mobile-gantt-${name}.png` });
  }

  assert.deepEqual(pageErrors, [], `${name}: pageErrors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(consoleErrors, [], `${name}: consoleErrors: ${consoleErrors.join(' | ')}`);
  console.log(`  ok  ${name} (${viewport.width}x${viewport.height}): 0 pageerror, 0 console error, 0 overflow, ${iconAudit.totalVisible} visible buttons checked`);
  await ctx.close();
}

const browser = await chromium.launch({ headless: true });
try {
  await runViewport(browser, 'desktop', { width: 1440, height: 900 });
  await runViewport(browser, 'mobile', { width: 390, height: 844 });
  console.log('\nPASS: schedule-explain live Playwright suite');
} finally {
  await browser.close();
}
