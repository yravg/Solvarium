// F134 Report standards and F135 New book UI smoke in the workspace harness (dev server, UI_URL), synthetic samples only: every F134 tab
// renders its sample, a bad file name is refused, R1 without a reason is refused, sign-off locks a revision; F135 lists 12 R0 files for P2,
// skips a file already there, and saves the project.
// Usage: node node_modules/vite/bin/vite.js --port 33045 --strictPort &  UI_URL=http://localhost:33045 node scripts/test-xlg-std-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33045';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

async function open(pg, id) {
  await pg.goto(BASE + '/ws-harness.html?f=' + id);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(id.toLowerCase()), { timeout: 20000 });
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));

  await open(pg, 'F134');
  ok(/33 fields/.test(await pg.innerText(T('f134-check'))) && await pg.locator(T('f134-fields-row')).count() === 33, 'F134 core: 33 fields in 14 sections', await pg.innerText(T('f134-check')));
  ok(/13 Feb 06:00 - 14 Feb 06:00/.test(await pg.innerText(T('f134-day'))), 'F134 core: DPR-0113 report day');
  await pg.selectOption(T('f134-sample'), 'PLV');
  ok(/DPR-0057/.test(await pg.innerText(T('f134-day'))), 'F134 core: PLV sample DPR-0057');
  await pg.click(T('f134-tab-dsv'));
  ok(/226/.test(await pg.innerText(T('f134-dive-totals'))), 'F134 DSV: 226 min bottom time', await pg.innerText(T('f134-dive-totals')));
  await pg.click(T('f134-tab-hlv'));
  ok(/81\.2/.test(await pg.innerText(T('f134-wbs'))), 'F134 HLV: weighted WBS 81.2 %');
  await pg.click(T('f134-tab-plv'));
  ok(/78 joints/.test(await pg.innerText(T('f134-prod-day'))), 'F134 PLV: 78 joints on the day', await pg.innerText(T('f134-prod-day')));
  await pg.click(T('f134-tab-mom'));
  ok(await pg.locator(T('f134-mom-items-row')).count() === 9, 'F134 MOM: 9 items');
  ok(!/Date of birth/.test(await pg.innerText(T('f134-pob-columns'))), 'F134 MOM: no identity column among the POB columns');
  ok(/1:304 against the 1:300 target/.test(await pg.innerText(T('f134-hse'))) && /12 \+ 4 - 5 - 2 = 9/.test(await pg.innerText(T('f134-permits'))), 'F134 MOM: the SORC ratio 1:304 against 1:300 and permits 12 + 4 - 5 - 2 = 9', await pg.innerText(T('f134-hse')));
  ok(/Hygiene/.test(await pg.innerText(T('f134-health-attn'))) && /3 \/ 4[\s\S]*2026-02-15 18:00/.test(await pg.innerText(T('f134-wx'))), 'F134 MOM: hygiene needs attention; main operation workable 3 / 4, first breach 18:00', await pg.innerText(T('f134-wx')));
  await pg.fill(T('f134-wx-paste'), 'date time hs wind\n2026-02-15 06:00 1.2 15\n2026-02-15 7am 1 1');
  ok(/: 3$/.test((await pg.innerText(T('f134-wx-bad'))).trim()) && /1 \/ 1/.test(await pg.innerText(T('f134-wx'))), 'F134 MOM: a pasted forecast is read, the bad line 3 is listed', await pg.innerText(T('f134-wx-bad')));
  ok(/signatures missing/.test(await pg.innerText(T('f134-signtable'))) && /Hose/.test(await pg.innerText(T('f134-cargo-bad'))) && /today in 7 \(1\.4 t\)/i.test(await pg.innerText(T('f134-cargo'))), 'F134 MOM: sign table open, cargo today in 7 (1.4 t), the Hose row has no direction', await pg.innerText(T('f134-cargo')));
  ok(/NDT on 4 welds/.test(await pg.innerText(T('f134-subcon'))) && await pg.locator(T('f134-aob-row')).count() === 2, 'F134 MOM: subcontractor bullets and 2 AOB items');
  await pg.click(T('f134-tab-reports'));
  ok(/DPR-0038/.test(await pg.innerText(T('f134-nofinal'))) && /issued 2026-01-23 11:40 \(kept\)/.test(await pg.innerText(T('f134-reprint'))), 'F134 reports: DPR-0038 flagged without a final, a reprint keeps the issue time');
  ok(/AHT Tern[\s\S]*06:00/.test(await pg.innerText(T('f134-spread'))) && /PB-04-xx\s+PFBB/.test(await pg.innerText(T('f134-assets'))), 'F134 reports: AHT Tern on-hire with ETA 06:00, PB-04-xx resolves to PFBB');
  ok(/DPR-0114/.test(await pg.innerText(T('f134-next-bad'))), 'F134 reports: DPR-0115 refused while DPR-0114 is missing');
  await pg.fill(T('f134-next'), 'DPR-0114');
  ok(await pg.locator(T('f134-next-ok')).count() === 1 && /SAT-CH[\s\S]*no/.test(await pg.innerText(T('f134-onboard'))), 'F134 reports: DPR-0114 is the next number; the saturation chamber is not on board 14 Feb');

  await pg.click(T('f134-tab-files'));
  ok(await pg.locator(T('f134-name-ok')).count() === 1, 'F134 files: the sample name follows the rule');
  await pg.fill(T('f134-name'), 'DPR final FINAL.xlsx');
  ok(await pg.locator(T('f134-name-bad')).count() === 1, 'F134 files: an off-rule name is refused');
  await pg.click(T('f134-issue'));
  ok(await pg.locator(T('f134-revs-row')).count() === 1, 'F134 files: R0 issued');
  await pg.click(T('f134-issue'));
  ok(/reason required/.test(await pg.innerText(T('f134-error'))), 'F134 files: R1 without a reason refused');
  await pg.fill(T('f134-reason'), 'Weather corrected');
  await pg.fill(T('f134-sec-text'), 'Hs 1.4 m');
  await pg.click(T('f134-issue'));
  ok(await pg.locator(T('f134-revs-row')).count() === 2, 'F134 files: R1 issued with a reason and a changed section');
  for (const r of ['prepared', 'reviewed', 'acknowledged']) await pg.check(T('f134-sig-' + r));
  await pg.click(T('f134-sign'));
  ok(await pg.locator(T('f134-sign')).isDisabled(), 'F134 files: a signed revision is locked');
  await pg.click(T('f134-record-final'));
  ok(/DPR final FINAL\.pdf/.test(await pg.innerText(T('f134-revs'))) && await pg.locator(T('f134-record-final')).isDisabled(), 'F134 files: the final PDF recorded on the signed revision', await pg.innerText(T('f134-revs')));
  await pg.click(T('f134-reset'));
  await pg.click(T('f134-issue'));
  await pg.selectOption(T('f134-roleset'), 'HLV');
  for (const r of ['prepared', 'OIM']) await pg.check(T('f134-sig-' + r));
  await pg.click(T('f134-sign'));
  ok(!(await pg.locator(T('f134-sign')).isDisabled()) && await pg.locator(T('f134-roleset')).isDisabled() && await pg.locator(T('f134-record-final')).isDisabled(), 'F134 files: HLV roles, prepared + OIM is not signed yet, no final');
  await pg.check(T('f134-sig-CSR'));
  await pg.click(T('f134-sign'));
  ok(await pg.locator(T('f134-sign')).isDisabled() && /prepared .*OIM .*CSR/.test(await pg.innerText(T('f134-revs'))), 'F134 files: CSR completes the HLV sign-off', await pg.innerText(T('f134-revs')));

  await open(pg, 'F135');
  await pg.click(T('f135-sample'));
  await pg.click(T('f135-tab-book'));
  ok(await pg.locator(T('f135-files-row')).count() === 12, 'F135: P2 writes 12 R0 files');
  await pg.fill(T('f135-existing'), 'P2-DSV_Petrel_POB_270301_R0.xlsx');
  ok(await pg.locator(T('f135-files-row')).count() === 11 && /1 already there/.test(await pg.innerText(T('f135-summary'))), 'F135: an existing file is skipped', await pg.innerText(T('f135-summary')));
  ok(await pg.locator(T('f135-questions') + ' li').count() === 10, 'F135: 10 open owner questions');
  await pg.click(T('f135-save'));
  ok(/Saved/.test(await pg.innerText(T('f135-msg'))) && (await pg.evaluate(() => window.__wsApi.ext('F135'))).project.prj === 'P2', 'F135: project saved with the project');
  await pg.click(T('f135-tab-project'));
  await pg.fill(T('f135-tz'), 'UTC+7');
  await pg.click(T('f135-save'));
  ok(/time zone/.test(await pg.innerText(T('f135-error'))), 'F135: a bad time zone is refused');
} catch (e) {
  fails++; console.log('  FAIL ' + e.message);
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no page errors', errors);
console.log(fails ? `\nxlg-std-ui: ${fails} failed` : '\nxlg-std-ui: all passed');
process.exit(fails ? 1 : 0);
