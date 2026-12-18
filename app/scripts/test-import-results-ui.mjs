import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://127.0.0.1:4173';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const sampleXerPath = path.resolve(import.meta.dirname, '../public/uploads/alice-examples/sample-resource-by-code.xer');
const sampleXerBuf = fs.readFileSync(sampleXerPath);

const truncatedXer = Buffer.from([
  'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
  '%R\t1\tTRUNC\tY\t2026-01-05 08:00',
  '%T\tCALENDAR',
  '%F\tclndr_id\tclndr_name\tday_hr_cnt',
  '%R\t10\tStd 5x8\t8',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
  '%R\t100\t1\tA100\tMobilize\t10\t16',
  '%R\t101\t1\tA101\tCutOffRow',
].join('\n'), 'utf8');

const wrongEncBase = [
  'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
  '%R\t1\tENC\tY\t2026-01-05 08:00',
  '%T\tCALENDAR',
  '%F\tclndr_id\tclndr_name\tday_hr_cnt',
  '%R\t10\tStd\t8',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
  '%R\t100\t1\tA100\tCafX_Site\t10\t16',
  '%E',
].join('\n');
const wrongEncXer = Buffer.from(wrongEncBase, 'latin1');
wrongEncXer[wrongEncBase.indexOf('CafX') + 3] = 0xE9;

const missingCalXer = Buffer.from([
  'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
  '%R\t1\tNOCAL\tY\t2026-01-05 08:00',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
  '%R\t100\t1\tA100\tFoundation\t999\t24',
  '%E',
].join('\n'), 'utf8');

const unknownFieldsXer = Buffer.from([
  'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date\tcustom_proj_tag',
  '%R\t1\tUNK\tY\t2026-01-05 08:00\tTAG-A',
  '%T\tCALENDAR',
  '%F\tclndr_id\tclndr_name\tday_hr_cnt',
  '%R\t10\tStd\t8',
  '%T\tTASK',
  '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt\tcustom_zone',
  '%R\t100\t1\tA100\tInstall\t10\t16\tNORTH',
  '%T\tVENDOR_EXTRA',
  '%F\tid\tnote',
  '%R\t1\thello',
  '%E',
].join('\n'), 'utf8');

const unsupportedMspXml = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>MSP Unsupported Features</Name>
  <StartDate>2026-01-05T08:00:00</StartDate>
  <MinutesPerDay>480</MinutesPerDay>
  <CalendarUID>1</CalendarUID>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Root</Name><Summary>1</Summary><OutlineLevel>0</OutlineLevel></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Phase 1</Name><Summary>1</Summary><OutlineLevel>1</OutlineLevel></Task>
    <Task>
      <UID>2</UID><ID>2</ID><Name>Manual Recurring Split</Name><Summary>0</Summary><OutlineLevel>2</OutlineLevel>
      <Duration>PT16H0M0S</Duration><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish>
      <Manual>1</Manual><Recurring>1</Recurring><SplitParts><SplitPart><Start>2026-01-05T08:00:00</Start></SplitPart></SplitParts>
      <ConstraintType>9</ConstraintType>
      <Baseline><Number>2</Number><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish></Baseline>
      <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>50</LinkLag><LagFormat>19</LagFormat></PredecessorLink>
    </Task>
  </Tasks>
</Project>`, 'utf8');

let fails = 0;
const ok = (cond, msg) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
  if (!cond) fails++;
};

async function maybeLogin(pg) {
  await pg.waitForSelector('[data-testid="login-page"], [data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  if (pg.url().includes('/login') || await pg.locator('[data-testid="login-page"]').isVisible().catch(() => false)) {
    const email = process.env.DESK_EMAIL || '';
    const pass = process.env.DESK_PASSWORD || '';
    if (!email || !pass) throw new Error('Login required; set DESK_EMAIL and DESK_PASSWORD');
    await pg.fill('[data-testid="signin-email"], input[type="email"]', email);
    await pg.fill('[data-testid="signin-password"], input[type="password"]', pass);
    await pg.click('[data-testid="login-submit"], button[type="submit"]');
    await pg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
    await pg.goto(BASE + '/#tab=projects', { waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  }
}

async function dismissOnboardingIfOpen(pg) {
  const skipBtn = pg.locator('button:has-text("Skip"), button:has-text("Maybe later"), [data-testid="onboarding-close"]');
  if (await skipBtn.first().isVisible().catch(() => false)) {
    await skipBtn.first().click().catch(() => {});
  }
}

async function uploadFile(pg, name, buffer, mimeType = 'application/octet-stream', expectPreview = true) {
  const input = pg.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first();
  await input.setInputFiles({ name, mimeType, buffer });
  if (expectPreview) {
    const confirm = pg.locator('[data-testid="import-preview-confirm"]');
    await confirm.waitFor({ timeout: 15000 });
    await confirm.click();
  }
  const panel = pg.locator('[data-testid="import-panel"]');
  await panel.waitFor({ timeout: 15000 });
  return panel;
}

async function checkGeometry(pg, label) {
  const geo = await pg.evaluate(() => {
    const el = document.querySelector('[data-testid="import-panel"]');
    const rect = el ? el.getBoundingClientRect() : null;
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      rect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom), width: Math.round(rect.width) } : null,
    };
  });
  ok(geo.scrollWidth <= geo.innerWidth + 2, `${label}: 0 horizontal overflow (scrollWidth=${geo.scrollWidth}, innerWidth=${geo.innerWidth})`);
  ok(geo.rect && geo.rect.left >= 0 && geo.rect.right <= geo.innerWidth + 2, `${label}: panel inside viewport (${JSON.stringify(geo.rect)})`);
}

const browser = await chromium.launch();

try {
  // ---- Desktop 1440x900
  console.log('== Desktop 1440x900');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const pg = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  pg.on('pageerror', e => pageErrors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await pg.goto(BASE + '/#tab=projects', { waitUntil: 'domcontentloaded' });
  await maybeLogin(pg);
  await pg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  await dismissOnboardingIfOpen(pg);

  // 1. Clean-room demo XER
  let panel = await uploadFile(pg, 'sample-resource-by-code.xer', sampleXerBuf, 'text/plain', true);
  const countsText = await panel.locator('[data-testid="import-summary-counts"]').innerText();
  for (const label of ['PROJECTS', 'WBS NODES', 'ACTIVITIES', 'RELATIONSHIPS', 'RESOURCES', 'CALENDARS']) {
    ok(countsText.toUpperCase().includes(label), `clean demo XER shows ${label} count`);
  }
  await panel.locator('[data-testid="import-view-log"]').click();
  const logText = await panel.locator('[data-testid="import-log-text"]').innerText();
  ok(logText.includes('Solvarium Import Log') && logText.includes('sample-resource-by-code.xer'), 'View import log shows structured report');
  await checkGeometry(pg, 'desktop-clean-xer');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-clean-xer.png') });
  await panel.locator('[data-testid="import-open-gantt"]').click();
  await pg.waitForTimeout(300);
  ok(!(await panel.isVisible()), 'Open in Gantt closes panel and switches to Gantt');

  // 2. Truncated XER
  panel = await uploadFile(pg, 'truncated.xer', truncatedXer, 'text/plain', true);
  ok(/truncated|%E/i.test(await panel.innerText()), 'truncated XER warns about missing %E / truncation');
  ok(/Suggested fix:/i.test(await panel.innerText()), 'truncated XER includes suggested fix');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-truncated-xer.png') });
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 3. Wrong encoding XER
  panel = await uploadFile(pg, 'wrong-encoding.xer', wrongEncXer, 'application/octet-stream', true);
  ok(/windows-1252|not valid UTF-8/i.test(await panel.innerText()), 'wrong encoding XER warns about encoding fallback');
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 4. Missing calendars XER
  panel = await uploadFile(pg, 'missing-cal.xer', missingCalXer, 'text/plain', true);
  ok(/calendar/i.test(await panel.innerText()) && /F05/.test(await panel.innerText()), 'missing calendar XER warns and suggests F05');
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 5. Unknown fields XER
  panel = await uploadFile(pg, 'unknown-fields.xer', unknownFieldsXer, 'text/plain', true);
  ok(/unknown field|Unknown table|Preserved/i.test(await panel.innerText()), 'unknown fields XER reports preserved tables/columns');
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 6. Unsupported MS Project XML features
  panel = await uploadFile(pg, 'msp-unsupported.xml', unsupportedMspXml, 'application/xml', true);
  const mspTxt = await panel.innerText();
  ok(/manually scheduled/i.test(mspTxt) && /recurring task/i.test(mspTxt) && /split task/i.test(mspTxt), 'MSP XML reports Manual, Recurring, and Split tasks');
  ok(/Suggested fix:/i.test(mspTxt), 'MSP XML shows suggested fixes');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-msp-unsupported.png') });
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 7. Empty file
  panel = await uploadFile(pg, 'empty.xer', Buffer.alloc(0), 'text/plain', false);
  ok(await panel.locator('[data-testid="import-error-view"]').isVisible(), 'empty file shows clear error view');
  ok(/empty/i.test(await panel.locator('[data-testid="import-error-headline"]').innerText()), 'empty file names problem');
  ok((await panel.locator('[data-testid="import-error-steps"] li').count()) >= 2, 'empty file shows what-to-do steps');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-error-empty.png') });
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 8. Wrong file type (.exe)
  panel = await uploadFile(pg, 'setup.exe', Buffer.from([0x4D, 0x5A, 0x90, 0x00]), 'application/octet-stream', false);
  ok(/Unsupported file type/i.test(await panel.locator('[data-testid="import-error-headline"]').innerText()), 'wrong file type (.exe) names problem');
  await panel.locator('[data-testid="import-panel-close"]').click();

  // 9. Very large file (51 MB sparse temp file)
  const bigFile = path.join(os.tmpdir(), 'huge-51mb-' + process.pid + '.xer');
  fs.writeFileSync(bigFile, 'ERMHDR\t20.12\n');
  fs.truncateSync(bigFile, 51 * 1024 * 1024);
  try {
    await pg.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first().setInputFiles(bigFile);
    panel = pg.locator('[data-testid="import-panel"]');
    await panel.waitFor({ timeout: 15000 });
    ok(/too large/i.test(await panel.locator('[data-testid="import-error-headline"]').innerText()), 'very large file (>50 MB) names problem and limit');
    await checkGeometry(pg, 'desktop-error-large');
    await panel.locator('[data-testid="import-panel-close"]').click();
  } finally {
    fs.rmSync(bigFile, { force: true });
  }

  ok(pageErrors.length === 0, `desktop: 0 pageerror (${pageErrors.join(' | ')})`);
  ok(consoleErrors.length === 0, `desktop: 0 console.error (${consoleErrors.join(' | ')})`);
  await ctx.close();

  // ---- Mobile 390x844
  console.log('== Mobile 390x844');
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const mpg = await mctx.newPage();
  const mPageErrors = [];
  const mConsoleErrors = [];
  mpg.on('pageerror', e => mPageErrors.push(e.message));
  mpg.on('console', m => { if (m.type() === 'error') mConsoleErrors.push(m.text()); });

  await mpg.goto(BASE + '/#tab=projects', { waitUntil: 'domcontentloaded' });
  await maybeLogin(mpg);
  await mpg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  await dismissOnboardingIfOpen(mpg);

  const mPanel = await uploadFile(mpg, 'truncated.xer', truncatedXer, 'text/plain', true);
  await checkGeometry(mpg, 'mobile-truncated-xer');
  if (SHOT_DIR) await mpg.screenshot({ path: path.join(SHOT_DIR, 'mobile-truncated-xer.png') });
  await mPanel.locator('[data-testid="import-panel-close"]').click();

  const mErrPanel = await uploadFile(mpg, 'empty.xer', Buffer.alloc(0), 'text/plain', false);
  await checkGeometry(mpg, 'mobile-error-empty');
  if (SHOT_DIR) await mpg.screenshot({ path: path.join(SHOT_DIR, 'mobile-error-empty.png') });
  await mErrPanel.locator('[data-testid="import-panel-close"]').click();

  ok(mPageErrors.length === 0, `mobile: 0 pageerror (${mPageErrors.join(' | ')})`);
  ok(mConsoleErrors.length === 0, `mobile: 0 console.error (${mConsoleErrors.join(' | ')})`);
  await mctx.close();
} finally {
  await browser.close();
}

console.log(`\ntest-import-results-ui: ${fails ? fails + ' FAILED' : 'all passed'}`);
process.exit(fails ? 1 : 0);
