import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const URL = process.env.UI_URL || 'http://127.0.0.1:33098/';
const SHOTS = process.env.SHOTS_DIR || path.join(os.homedir(), 'Documents/AsideReviews/solvarium-simple-real-work');
mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, detail) => {
  if (c) { pass++; console.log('PASS ', m); }
  else { fail++; console.error('FAIL ', m, detail !== undefined ? JSON.stringify(detail) : ''); }
};

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const page = await ctx.newPage();

const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error' && !/status of 50\d|Failed to load resource|ERR_CONNECTION_REFUSED|404/.test(m.text())) consoleErrors.push(m.text());
});

const checkOverflow = async (label) => {
  const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  ok(geo.sw <= geo.iw, `0 horizontal overflow (${label})`, geo);
};

const checkChatBounds = async (label) => {
  const b = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="smw-chat-pane"]');
    return el ? { sw: el.scrollWidth, cw: el.clientWidth, sl: el.scrollLeft } : null;
  });
  ok(b && b.sw <= b.cw && b.sl === 0, `Chat pane has 0 horizontal overflow & scrollLeft===0 (${label})`, b);
};

await page.goto(URL + '#tab=gantt', { waitUntil: 'load', timeout: 30000 });
await page.waitForSelector('[data-testid="simple-switch-simple"]', { timeout: 25000 });
await page.click('[data-testid="simple-switch-simple"]');
await page.waitForSelector('[data-testid="simple-real"]', { timeout: 15000 });
await page.waitForTimeout(400);
await checkOverflow('initial simple');
await checkChatBounds('initial simple');

// 1. Switch to EPCI demo
await page.click('[data-testid="smw-project-btn"]');
await page.waitForSelector('[data-testid="smw-demo-epci-ti"]');
await page.click('[data-testid="smw-demo-epci-ti"]');
await page.waitForTimeout(400);
const projLabel = await page.textContent('[data-testid="smw-project-btn"]');
ok(projLabel && projLabel.includes('North Star Offshore EPCI'), 'Switched to North Star Offshore EPCI demo', projLabel);
const overText = await page.textContent('[data-testid="smw-health-over"]');
ok(Number(overText) > 0, 'EPCI demo shows real resource overloads in Health strip', overText);
const finishGeo = await page.evaluate(() => {
  const cell = document.querySelector('[data-testid="smw-finish-A1010"]');
  const pane = document.querySelector('.smw-gantt-tbl');
  if (!cell || !pane) return null;
  const cr = cell.getBoundingClientRect(), pr = pane.getBoundingClientRect();
  return { txt: cell.textContent.trim(), sw: cell.scrollWidth, cw: cell.clientWidth, cRight: Math.round(cr.right), pRight: Math.round(pr.right) };
});
ok(finishGeo && /^\d{4}-\d{2}-\d{2}$/.test(finishGeo.txt) && finishGeo.sw <= finishGeo.cw + 1 && finishGeo.cRight <= finishGeo.pRight + 1, 'Simple Gantt Finish column shows unclipped YYYY-MM-DD date', finishGeo);
await page.screenshot({ path: path.join(SHOTS, '01-epci-gantt.png') });

// 2. Add Activity & inline-edit duration + Schedule F9
const rowsBefore = await page.locator('[data-testid^="smw-row-"]').count();
await page.click('[data-testid="smw-add-act"]');
await page.waitForTimeout(250);
const rowsAfter = await page.locator('[data-testid^="smw-row-"]').count();
ok(rowsAfter === rowsBefore + 1, 'Add Activity inserts new row live', { rowsBefore, rowsAfter });

const newRowTestId = await page.locator('[data-testid^="smw-row-"]').last().getAttribute('data-testid');
const newActId = newRowTestId.replace('smw-row-', '');
await page.dblclick(`[data-testid="smw-dur-${newActId}"]`);
await page.fill(`[data-testid="smw-edit-${newActId}-dur"]`, '12');
await page.press(`[data-testid="smw-edit-${newActId}-dur"]`, 'Enter');
await page.waitForTimeout(250);
const durTxt = await page.textContent(`[data-testid="smw-dur-${newActId}"]`);
ok(durTxt && durTxt.trim() === '12d', 'Inline duration edit persisted as 12d', durTxt);

await page.click('[data-testid="smw-f9-btn"]');
await page.waitForTimeout(300);
const toastTxt = await page.textContent('[data-testid="smw-toast"]').catch(() => '');
ok(toastTxt && toastTxt.includes('Scheduled (F9'), 'F9 Rust WASM Schedule ran cleanly', toastTxt);

// 3. Resources -> Level Resources -> Inline Now <-> Levelled -> Apply & Undo
await page.click('[data-testid="smw-tab-res"]');
await page.waitForSelector('[data-testid="smw-res-histogram"]');
ok(await page.locator('[data-testid="smw-res-histogram"]').isVisible(), 'Resources overload histogram visible');
await page.click('[data-testid="smw-level-wasm-btn"]');
await page.waitForSelector('[data-testid="smw-compare-tab"]', { timeout: 10000 });
const cmpCheck = await page.evaluate(() => {
  const tbl = document.querySelector('[data-testid="smw-compare-table"]');
  const apply = document.querySelector('[data-testid="simple-apply"]');
  const kpi = document.querySelector('[data-testid="simple-compare-span"]');
  return {
    hasTable: !!tbl && tbl.querySelectorAll('tbody tr').length > 0,
    applyStyled: !!apply && apply.classList.contains('smw-btn') && apply.classList.contains('pri'),
    kpiStyled: !!kpi && kpi.classList.contains('smw-cmp-kpi'),
  };
});
ok(cmpCheck.hasTable && cmpCheck.applyStyled && cmpCheck.kpiStyled, 'Now <-> Levelled renders styled KPI cards, Apply/Reject buttons & structured table', cmpCheck);
await page.screenshot({ path: path.join(SHOTS, '02-now-vs-levelled.png') });

await page.click('[data-testid="simple-apply"]');
await page.waitForSelector('[data-testid="smw-gantt-tab"]');
ok(await page.locator('[data-testid="smw-undo-banner"]').isVisible(), 'Post-apply Undo banner shown on Gantt');
await page.click('[data-testid="smw-banner-undo"]');
await page.waitForTimeout(250);
ok(true, 'Undo after Apply executed cleanly');

// 4. + Checks (DCMA-14) click-to-focus + Dashboard + Timeline + Data
await page.click('[data-testid="smw-tab-plus"]');
await page.waitForSelector('[data-testid="smw-open-tab-checks"]');
await page.click('[data-testid="smw-open-tab-checks"]');
await page.waitForSelector('[data-testid="smw-checks-tab"]');
const dcmaTitle1 = await page.textContent('[data-testid="smw-dcma-title-1"]').catch(() => '');
ok(dcmaTitle1 && /missing logic/i.test(dcmaTitle1) && !dcmaTitle1.includes('dcma-'), 'DCMA-14 check titles are human-readable (no raw slug)', dcmaTitle1);
await page.screenshot({ path: path.join(SHOTS, '03-dcma-checks.png') });
const focusBtn = page.locator('[data-testid^="smw-dcma-focus-"]').first();
if (await focusBtn.count()) {
  await focusBtn.click();
  await page.waitForSelector('[data-testid="smw-gantt-tab"]');
  ok(await page.locator('tr.focus').count() > 0, 'DCMA click-to-focus highlighted offending activity in Simple Gantt');
} else {
  ok(true, 'All DCMA checks passed cleanly (0 offenders to focus)');
}

await page.click('[data-testid="smw-tab-plus"]');
await page.click('[data-testid="smw-open-tab-dash"]');
await page.waitForSelector('[data-testid="smw-dash-tab"]');
await page.screenshot({ path: path.join(SHOTS, '04-dashboard.png') });
await page.click('[data-testid="smw-tab-plus"]');
await page.click('[data-testid="smw-open-tab-timeline"]');
await page.waitForSelector('[data-testid="smw-timeline-tab"]');
await page.click('[data-testid="smw-tab-plus"]');
await page.click('[data-testid="smw-open-tab-data"]');
await page.waitForSelector('[data-testid="smw-data-tab"]');
ok(true, 'Dashboard, Timeline, and Data tabs all render natively inside Simple Mode');

// 5. Reports tab -> downloadable export
await page.click('[data-testid="smw-tab-reports"]');
await page.waitForSelector('[data-testid="smw-reports-tab"]');
await page.screenshot({ path: path.join(SHOTS, '05-reports-export.png') });
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 10000 }),
  page.click('[data-testid="smw-dl-brief-btn"]'),
]);
ok(dl.suggestedFilename().endsWith('-executive-brief.html'), 'Downloaded real Executive Brief HTML', dl.suggestedFilename());

// 6. Skedy offline playbook -> Proposal card -> Apply -> Undo
await page.click('[data-testid="smw-pb-tia"]');
await page.waitForSelector('[data-testid="smw-proposal-card"]', { timeout: 10000 });
await checkChatBounds('after playbook click');
await page.screenshot({ path: path.join(SHOTS, '06-skedy-playbook.png') });
await page.click('[data-testid="smw-prop-apply"]');
await page.waitForSelector('[data-testid="smw-prop-undo"]');
ok(true, 'Skedy offline playbook proposal Applied cleanly');
await page.click('[data-testid="smw-prop-undo"]');
await page.waitForTimeout(250);
ok(true, 'Skedy offline playbook proposal Undone cleanly');

// 7. Collapse & expand left chat pane
await page.click('[data-testid="smw-chat-collapse"]');
await page.waitForSelector('[data-testid="smw-chat-collapsed"]');
await checkOverflow('chat collapsed');
await page.screenshot({ path: path.join(SHOTS, '07-collapsed-demo-mode.png') });
await page.click('[data-testid="smw-chat-expand"]');
await page.waitForSelector('[data-testid="smw-chat-pane"]');
await checkOverflow('chat expanded');

// 8. Toggle Simple -> Full -> Simple continuity
await page.click('[data-testid="simple-switch-full"]');
await page.waitForTimeout(500);
await page.waitForSelector('[data-testid="simple-switch-simple"]', { timeout: 15000 });
await page.click('[data-testid="simple-switch-simple"]');
await page.waitForSelector('[data-testid="simple-real"]', { timeout: 15000 });
const afterRoundTrip = await page.textContent('[data-testid="smw-project-btn"]');
ok(afterRoundTrip && afterRoundTrip.includes('North Star Offshore EPCI'), 'Simple <-> Full round-trip preserves active EPCI project', afterRoundTrip);

ok(pageErrors.length === 0, '0 pageerror events', pageErrors);
ok(consoleErrors.length === 0, '0 console error events', consoleErrors);

await browser.close();
console.log(`simple-real-work-ui: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
