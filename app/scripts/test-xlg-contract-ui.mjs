// XLG-167..186 Solvarium Contract windows (F130 Contract dates, F131 Time to CD, F132 CD risk, F133 Exhibit C) UI smoke in the workspace harness
// (dev server, UI_URL) on the synthetic PFCC contract and PFDD Exhibit C pack: the cards' "Done when" numbers on screen, the CD history entry
// (append-only, refused without a source), the Driver picker rewriting float, a driving-path click, evidence attach and Mark pass (refused
// without a file), the register and A4 look-ahead downloads. No page errors. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33044 --strictPort &  UI_URL=http://localhost:33044 node scripts/test-xlg-contract-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33044';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

async function open(ctx, f) {
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(f + ': ' + e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(f.toLowerCase()), { timeout: 20000 });
  return pg;
}
const text = (pg, id) => pg.innerText(T(id));

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });

  // --- F130
  let pg = await open(ctx, 'F130');
  ok(await pg.locator(T('f130-demo')).count() === 1, 'F130: synthetic demo notice');
  ok(await pg.innerText(T('f130-cds') + ' b') === '18' && await pg.innerText(T('f130-ntps') + ' b') === '9', 'XLG-167: 18 CDs, 9 NTPs');
  const e5 = await text(pg, 'f130-row-E#5/CD2');
  ok(/31 Jul 2026/.test(e5) && /03 Mar 2026/.test(e5) && /\+150/.test(e5), 'XLG-167: NTP#5 CD2 required 31 Jul 2026, stated 03 Mar 2026, +150', e5);
  ok(await pg.locator(T('f130-hist-row')).count() === 5, 'XLG-170: NTP#5 CD2 lists 5 history entries');
  await pg.click(T('f130-h-add'));
  ok(await pg.locator(T('f130-h-error')).count() === 1, 'XLG-170: an entry without source and change is refused with a visible error');
  await pg.fill(T('f130-h-source'), 'INS-41');
  await pg.fill(T('f130-h-change'), 'synthetic instruction');
  await pg.click(T('f130-h-add'));
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="f130-hist-row"]').length === 6, null, { timeout: 5000 });
  ok((await pg.locator(T('f130-hist-row')).first().innerText()).includes('NTP#5 letter'), 'XLG-170: a new INS adds a 6th entry, the earlier ones unchanged');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f130-export'))]);
  ok(/CD-register\.xlsx$/.test(dl.suggestedFilename()), 'XLG-170: register and history export as xlsx', dl.suggestedFilename());
  await pg.click(T('tab-cdntp'));
  ok(/\+152/.test(await text(pg, 'f130-ntp-E#5')), 'XLG-169: E#5 shows +152 d');
  ok(await pg.locator(T('f130-gap-E#3')).count() === 1, 'XLG-169: the 5-day E#3 to E#5 interval is flagged');
  const kd2 = await text(pg, 'f130-kd-KD2');
  ok(/13 Sep 2026/.test(kd2) && /22 Sep 2026/.test(kd2) && /Late/.test(kd2), 'XLG-169: KD2 22 Sep 2026 late against 13 Sep', kd2);
  await pg.click(T('tab-cdscope'));
  await pg.selectOption(T('f130-ntp-pick'), 'E#5');
  ok(await pg.locator(T('f130-pf-PC-25') + ' ' + T('f130-struck')).count() === 1, 'XLG-168: the PC-25 riser shows struck');
  ok(/−4/.test(await text(pg, 'f130-strike-INS-39')), 'XLG-168: INS-39 changes NTP#5 CD2 by -4 d');
  await pg.click(T('tab-cdcalc'));
  ok(await text(pg, 'f130-required') === '31 Jul 2026', 'XLG-173: NTP#5 CD2 terms sum to 31 Jul 2026');
  const b5 = await text(pg, 'f130-basis-E#5');
  ok(['14 Jun 2026', '22 Jun 2026', '03 Mar 2026', '31 Jul 2026'].every((d) => b5.includes(d)), 'XLG-172: the four bases show 14 Jun / 22 Jun / 03 Mar / 31 Jul 2026', b5);
  ok(/submitted/.test(await text(pg, 'f130-line-EOT-11')), 'XLG-173: EOT-11 shows submitted');
  await pg.close();

  // --- F131
  pg = await open(ctx, 'F131');
  const f22 = await text(pg, 'f131-row-F#2/CD2');
  ok(/189/.test(f22) && /68 %/.test(f22) && /44 %/.test(f22), 'XLG-175: F#2 CD2 189 d left, 68 % used against 44 % progress', f22);
  ok(/−45/.test(await text(pg, 'f131-row-E#5/CD2')) && /overdue/.test(await text(pg, 'f131-row-E#5/CD2')), 'XLG-175: E#5 CD2 -45 overdue');
  const fc = async (s) => pg.innerText(T('f131-row-F#2/CD2') + ' ' + T('f131-fc-' + s));
  ok(/26 Mar 2027 \(−4\)/.test(await fc('p6')) && /28 Mar 2027 \(−6\)/.test(await fc('spider')) && /24 Mar 2027 \(−2\)/.test(await fc('excel')) && /01 Apr 2027 \(−10\)/.test(await fc('airl')), 'XLG-176: F#2 CD2 forecast and float per source');
  ok(await pg.isChecked(T('f131-drv-p6')), 'XLG-176: the driver defaults to the approved DWTS (P6)');
  await pg.check(T('f131-drv-airl'));
  await pg.waitForFunction(() => /−10/.test(document.querySelector('[data-testid="f131-row-F#2/CD2"] [data-testid="f131-float"]').innerText), null, { timeout: 5000 });
  ok(true, 'XLG-176: changing the driver rewrites the Float column');
  await pg.check(T('f131-drv-p6'));
  await pg.click(T('f131-row-F#2/CD2'));
  ok(await text(pg, 'f131-big') === '189', 'XLG-175: the large countdown for the selected CD');
  ok(await pg.locator(T('f131-path') + ' tbody tr').count() === 7 && /HUC PC-33/.test(await pg.locator(T('f131-path') + ' tbody tr').first().innerText()), 'XLG-177: driving path HUC PC-33 back to PC-32 fabrication');
  await pg.click(T('f131-path-A3340'));
  ok((await pg.evaluate(() => window.__wsApi.selection())).includes('A3340'), 'XLG-177: a click selects the activity');
  ok(/6 d margin/.test(await text(pg, 'f131-rft')) && /70 d paid/.test(await text(pg, 'f131-storage')) && /draft/.test(await text(pg, 'f131-season-F#1/CD1')), 'XLG-178: RFT 6 d margin, storage 70 d paid, F#1 CD1 inside the window as draft');
  await pg.close();

  // --- F132
  pg = await open(ctx, 'F132');
  const r22 = await text(pg, 'f132-row-F#2/CD2');
  ok(['30 Mar 2027', '09 Apr 2027', '15 Apr 2027', '21 %'].every((x) => r22.includes(x)), 'XLG-179: F#2 CD2 P50 / P80 / P90 and 21 %', r22);
  const r5 = await text(pg, 'f132-row-E#5/CD2');
  ok(/USD 2\.39 M/.test(r5) && /USD 2\.79 M/.test(r5) && /\b53\b/.test(r5) && /\b62\b/.test(r5), 'XLG-180: E#5 CD2 53 d USD 2.39 M, 62 d USD 2.79 M at P80', r5);
  ok(/USD 42\.0 M/i.test(await text(pg, 'f132-cap')) && /draft/i.test(await text(pg, 'f132-cap')), 'XLG-180: cap USD 42.0 M carries draft');
  const d2 = await text(pg, 'f132-disp-D-02');
  ok(/31 Jul 2026/.test(d2) && /07 Aug 2026/.test(d2) && /USD 315 k/.test(d2), 'XLG-181: D-02 both readings and USD 315 k at stake', d2);
  ok(/time-barred/.test(await text(pg, 'f132-eot-EV-07')) && /15 Sep 2026/.test(await text(pg, 'f132-eot-EV-13')), 'XLG-182: EV-07 time-barred, EV-13 due 15 Sep');
  ok(/05 Jun 2027/.test(await text(pg, 'f132-pay-PM-4')) && /13 Jun 2027/.test(await text(pg, 'f132-pay-PM-4')) && /04 Aug 2027/.test(await text(pg, 'f132-pay-PA')) && /12 Aug 2027/.test(await text(pg, 'f132-pay-PA')), 'XLG-182: PM-4 and provisional acceptance move');
  await pg.close();

  // --- F133
  pg = await open(ctx, 'F133');
  await pg.getByTestId('f133-c-C-11').waitFor();
  const sum = async () => Promise.all(['pass', 'warn', 'fail', 'open'].map((k) => pg.innerText(T('f133-sum-' + k) + ' b')));
  ok(JSON.stringify(await sum()) === JSON.stringify(['15', '3', '2', '2']), 'XLG-183/184: 15 pass, 3 warn, 2 fail, 2 open of 22', await sum());
  ok(/22 d/.test(await text(pg, 'f133-c-C-11')) && /fail/.test(await text(pg, 'f133-c-C-11')), 'XLG-183: C-11 fails PD-03 at 22 d');
  ok(/ExC4-32/.test(await text(pg, 'f133-c-C-19')) && /31 of 34/.test(await text(pg, 'f133-c-C-20')), 'XLG-184: clause cited, C-20 31 of 34 matched');
  await pg.click(T('f133-pass-C-16'));
  ok(/only with evidence/.test(await text(pg, 'f133-err')), 'XLG-184: no manual check passes without a file');
  await pg.setInputFiles(T('f133-attach-C-16'), { name: 'histograms.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await pg.waitForFunction(() => /histograms\.pdf/.test(document.querySelector('[data-testid="f133-c-C-16"]').innerText), null, { timeout: 5000 });
  await pg.click(T('f133-pass-C-16'));
  await pg.waitForFunction(() => /ticked by/.test(document.querySelector('[data-testid="f133-c-C-16"]').innerText), null, { timeout: 5000 });
  ok(JSON.stringify(await sum()) === JSON.stringify(['16', '3', '2', '1']), 'XLG-184: C-16 passes once a file is attached and ticked', await sum());
  await pg.click(T('tab-excsub'));
  ok(/09 Sep 2026/.test(await text(pg, 'f133-sub-EPS-P2')) && /late 5 d/.test(await text(pg, 'f133-sub-EPS-P2')) && /late 5 d/.test(await text(pg, 'f133-sub-IR-P2')) && /09 Oct 2026/.test(await text(pg, 'f133-sub-DWTS-P2')) && /in 25 d/.test(await text(pg, 'f133-sub-DWTS-P2')), 'XLG-185: Phase 2 due 09 Sep late 5 d, full DWTS 09 Oct in 25 d');
  await pg.click(T('tab-excla'));
  ok(await pg.locator(T('f133-la-row')).count() === 11 && /14 Sep 2026/.test(await text(pg, 'f133-la')), 'XLG-186: the 14 Sep-12 Nov 2026 window lists 11 rows');
  const [la] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f133-la-export'))]);
  ok(/look-ahead\.xlsx$/.test(la.suggestedFilename()), 'XLG-186: exports the A4 Excel sheet', la.suggestedFilename());
  await pg.close();
} catch (e) {
  fails++; console.log('  FAIL ' + e.message);
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no page errors', errors);
console.log(fails ? `\nxlg-contract-ui: ${fails} failed` : '\nxlg-contract-ui: all passed');
process.exit(fails ? 1 : 0);
