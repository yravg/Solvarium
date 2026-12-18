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

const p6XmlWarnBase = `<?xml version="1.0" encoding="UTF-8"?>
<APIBusinessObjects version="20.12">
  <Project>
    <ObjectId>10</ObjectId><Id>P6WARN</Id><Name>P6 XML Warnings</Name><PlannedStartDate>2026-01-05T08:00:00</PlannedStartDate>
    <Activity><ObjectId>100</ObjectId><Id>A100</Id><Name>CafX Work</Name><Type>Hammock</Type><PrimaryConstraintType>CustomPin</PrimaryConstraintType><PlannedDuration>16</PlannedDuration></Activity>
    <Risk><ObjectId>7</ObjectId></Risk>
  </Project>
</APIBusinessObjects>`;
const p6XmlWarn = Buffer.from(p6XmlWarnBase, 'latin1');
p6XmlWarn[p6XmlWarnBase.indexOf('CafX') + 3] = 0xE9;

const truncatedP6Xml = Buffer.from('<APIBusinessObjects><Project><ObjectId>1</ObjectId>', 'utf8');

function buildSyntheticSprj({ truncateCount = false } = {}) {
  const parts = [];
  const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; };
  const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); return b; };
  const enc = (s) => new Uint8Array(Buffer.from(s, 'latin1'));
  const lpStr = (s) => { const b = enc(s); return [u32(b.length), b]; };
  const strTag = (tag, s) => { const b = enc(s); return [u16(tag), u16(5), u16(b.length), b]; };
  const numTag = (tag, v) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); return [u16(tag), u16(1), b]; };
  const dictEntry = (code, caption, tag, typ) => [
    new Uint8Array([0x67, 0x00, 0x24, 0x00, 0x00, 0x00]),
    ...strTag(1, code), ...strTag(2, caption), u16(tag), u16(typ),
    new Uint8Array([0x0A, 0, 0, 0, 0, 0x04, 0, 0, 0xFF, 0xFF, 0xFF, 0x7F]),
  ];
  const trailer = new Uint8Array([0x01, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x00, 0x0a]);
  const writeRec = (kind, tagCount, tagChunks) => [u16(kind), u32(tagCount * 12), ...tagChunks, new Uint8Array([0, 0, 0, 0, 1, 2, 3, 4])];
  parts.push(u32(0x2E539A16), ...lpStr('Spider Project'), u32(14), ...lpStr('Synthetic Spider'), u32(24));
  parts.push(...strTag(0x47, 'SYNTH'), ...strTag(0x02, 'Synthetic Spider'));
  parts.push(new Uint8Array([111, 0x00, 0x0A]), u32(truncateCount ? 8 : 4), new Uint8Array([0x04, 0x00, 0x00]));
  parts.push(...writeRec(111, 3, [...strTag(1, 'A1'), ...strTag(2, 'Mobilize'), ...numTag(3, 16)]));
  parts.push(new Uint8Array([0, 0, 0, 0]), trailer);
  parts.push(...dictEntry('Code', 'Code', 1, 5), ...dictEntry('Name', 'Name', 2, 5), ...dictEntry('DurPlan', 'DurPlan', 3, 1));
  return Buffer.concat(parts.map(p => Buffer.from(p)));
}

const sprjNoCal = buildSyntheticSprj({ truncateCount: false });
const sprjTrunc = buildSyntheticSprj({ truncateCount: true });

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
    const startPath = (process.env.DESK_EMAIL && process.env.DESK_PASSWORD) ? '/#tab=projects' : '/demo#tab=projects';
  await pg.goto(BASE + startPath, { waitUntil: 'domcontentloaded' });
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

  const startPath = (process.env.DESK_EMAIL && process.env.DESK_PASSWORD) ? '/#tab=projects' : '/demo#tab=projects';
  await pg.goto(BASE + startPath, { waitUntil: 'domcontentloaded' });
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

  panel = await uploadFile(pg, 'p6-warn-enc.p6xml', p6XmlWarn, 'application/xml', true);
  const p6Txt = await panel.innerText();
  ok(/windows-1252|not valid UTF-8/i.test(p6Txt), 'P6 XML warns about encoding fallback');
  ok(/calendar/i.test(p6Txt) && /F05/.test(p6Txt), 'P6 XML missing calendars warns and suggests F05');
  ok(/Risk/i.test(p6Txt) && /Suggested fix:/i.test(p6Txt), 'P6 XML reports preserved/unmapped elements with suggested fix');
  await checkGeometry(pg, 'desktop-p6xml-warnings');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-p6xml-warnings.png') });
  await panel.locator('[data-testid="import-panel-close"]').click();

  panel = await uploadFile(pg, 'truncated.p6xml', truncatedP6Xml, 'application/xml', false);
  ok(/incomplete or malformed/i.test(await panel.locator('[data-testid="import-error-headline"]').innerText()), 'truncated P6 XML shows clear error headline');
  await panel.locator('[data-testid="import-panel-close"]').click();

  panel = await uploadFile(pg, 'demo-no-cal.sprj', sprjNoCal, 'application/octet-stream', true);
  const sprjTxt = await panel.innerText();
  ok(/calendar/i.test(sprjTxt) && /F05/.test(sprjTxt), 'Spider .sprj missing calendars warns and suggests F05');
  ok(/Suggested fix:/i.test(sprjTxt), 'Spider .sprj shows suggested fix');
  await checkGeometry(pg, 'desktop-sprj-warnings');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-sprj-warnings.png') });
  await panel.locator('[data-testid="import-panel-close"]').click();

  panel = await uploadFile(pg, 'truncated.sprj', sprjTrunc, 'application/octet-stream', false);
  ok(/Spider \.sprj.*incomplete or unreadable/i.test(await panel.locator('[data-testid="import-error-headline"]').innerText()), 'truncated Spider .sprj shows clear error card');
  if (SHOT_DIR) await pg.screenshot({ path: path.join(SHOT_DIR, 'desktop-error-sprj-truncated.png') });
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

  await mpg.goto(BASE + startPath, { waitUntil: 'domcontentloaded' });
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

  const mSprjErr = await uploadFile(mpg, 'truncated.sprj', sprjTrunc, 'application/octet-stream', false);
  ok(/Spider \.sprj.*incomplete or unreadable/i.test(await mSprjErr.locator('[data-testid="import-error-headline"]').innerText()), 'mobile: truncated Spider .sprj shows clear error card');
  await checkGeometry(mpg, 'mobile-error-sprj-truncated');
  if (SHOT_DIR) await mpg.screenshot({ path: path.join(SHOT_DIR, 'mobile-error-sprj-truncated.png') });
  await mSprjErr.locator('[data-testid="import-panel-close"]').click();

  ok(mPageErrors.length === 0, `mobile: 0 pageerror (${mPageErrors.join(' | ')})`);
  ok(mConsoleErrors.length === 0, `mobile: 0 console.error (${mConsoleErrors.join(' | ')})`);
  await mctx.close();
} finally {
  await browser.close();
}

console.log(`\ntest-import-results-ui: ${fails ? fails + ' FAILED' : 'all passed'}`);
process.exit(fails ? 1 : 0);
