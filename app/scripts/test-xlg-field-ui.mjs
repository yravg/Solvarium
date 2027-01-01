// F126-F129 field windows UI smoke in the workspace harness (dev server, UI_URL). Synthetic files built here: a MOM .docx and a scanned
// DPR .pdf read in F127, their findings decided in F126 Review (no reason refused, reason accepted), the Inbox on picked files, a time log
// and downtime rows pasted in F128, a POB workbook in F129 whose name and passport cells never reach the page, and the MWS chain.
// Usage: node node_modules/vite/bin/vite.js --port 33043 --strictPort &  UI_URL=http://localhost:33043 node scripts/test-xlg-field-ui.mjs
import { chromium } from 'playwright';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { xlsx, pdf, docx } from './xlg-field-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33043';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const file = (name, bytes, mimeType = 'application/octet-stream') => ({ name, mimeType, buffer: Buffer.from(bytes) });
const NAMES = /Zed Quorra|Yvo Pell|X1234567/;
const browser = await chromium.launch();
const errors = [];

const mom = docx([{ table: [['DOC NO.', 'OPB-PFBB-AUR-MOM-052', 'REV', 'R0'], ['DATE', '11 December 2025', 'TIME', '09:00 - 09:40']] },
  { table: [['COMPANY', 'ROLE', 'NAME'], ['Contractor A', 'OCM', 'Zed Quorra']] }, '1. SAFETY', 'Nil.',
  'ACTION ITEMS', { table: [['NO.', 'ACTION', 'BY', 'DUE', 'STATUS'], ['052-01', 'Submit lift plan rev B', 'OCM', 'by Friday', 'Open']] }]);
const scan = await pdf({ pages: [{ image: true }] });
const pob = xlsx([{ name: 'POB', cells: { A1: 'ID', B1: 'Name', C1: 'Passport No', D1: 'Role', E1: 'Company', F1: 'Arrived', A2: 'P-001', B2: 'Zed Quorra', C2: 'X1234567', D2: 'OCM', E2: 'Contractor A', F2: '2026-02-01', A3: 'P-002', B3: 'Yvo Pell', C3: 'X7654321', D3: 'Master', E3: 'Contractor A', F3: '2026-02-03' } }]);

async function open(pg, id) {
  await pg.goto(BASE + '/ws-harness.html?f=' + id);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(id.toLowerCase()), { timeout: 20000 });
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));

  // F127 extract, then F126 review in the same page (the field data lives on the project)
  await open(pg, 'F127');
  ok(await pg.locator(T('f127-list-empty')).count() === 1, 'F127: empty list before a read');
  await pg.fill(T('f127-vessel'), 'HLV Aurora');
  await pg.setInputFiles(T('f127-files-input'), [file('OPB-PFBB-AUR-MOM-052.docx', mom), file('250612 OPB-CA-PFCC-PL-DPR-0060.pdf', scan, 'application/pdf')]);
  await pg.waitForSelector(T('f127-msg'), { timeout: 20000 });
  ok(await pg.locator(T('f127-list-row')).count() === 2 && /2 read/.test(await pg.innerText(T('f127-msg'))), 'F127: two reports read, findings sent to Review');
  ok(!NAMES.test(await pg.innerText(T('f127'))), 'F127: no attendee name on the page');
  await pg.setInputFiles(T('f127-files-input'), [file('crew passport copy.pdf', scan, 'application/pdf')]);
  ok(/never opened/.test(await pg.innerText(T('f127-error'))), 'F127: a personal-data file is refused with a visible alert');

  // the harness shows one window: carry the field data the project holds into a fresh F126 harness
  const field = await pg.evaluate(() => window.__wsApi.ext('F126'));
  await open(pg, 'F126');
  await pg.evaluate((d) => window.__wsApi.setExt('F126', d, 'carried'), field);
  await pg.click(T('f126-tab-review'));
  ok(/open/.test(await pg.innerText(T('f126-open'))) && await pg.locator(T('f126-queue')).count() === 7, 'F126 Review: 7 queues with the open count');
  await pg.locator(T('f126-items-row')).first().click();
  await pg.click(T('f126-decide'));
  ok(/reason is required/.test(await pg.innerText(T('f126-error'))), 'F126: a decision without a reason is refused');
  await pg.fill(T('f126-reason'), 'Checked against the vessel log');
  await pg.click(T('f126-decide'));
  await pg.waitForSelector(T('f126-decided'), { timeout: 5000 });
  ok(await pg.locator(T('f126-decided-row')).count() === 1, 'F126: the decision is recorded with its audit lines');
  await pg.click(T('f126-tab-inbox'));
  const root = mkdtempSync(join(tmpdir(), 'xlg-field-')), heron = join(root, 'Field', 'PLB Heron');
  mkdirSync(heron, { recursive: true });
  writeFileSync(join(heron, '250612 OPB-CA-PFCC-PL-DPR-0060.pdf'), scan); writeFileSync(join(heron, 'crew passport copy.pdf'), scan); writeFileSync(join(heron, 'readme.txt'), 'x');
  try { await pg.setInputFiles(T('f126-folder-input'), join(root, 'Field')); } finally { rmSync(root, { recursive: true, force: true }); }
  await pg.waitForSelector(T('f126-totals'), { timeout: 5000 });
  ok(/^2 files/.test(await pg.innerText(T('f126-totals'))) && /1 excluded/.test(await pg.innerText(T('f126-totals'))), 'F126 Inbox: files classified, the personal-data file excluded', await pg.innerText(T('f126-totals')));

  // F128 logbook and downtime
  await open(pg, 'F128');
  await pg.fill(T('f128-dpr'), 'DPR-112'); await pg.fill(T('f128-date'), '2026-02-13');
  await pg.fill(T('f128-log-box'), 'From\tTo\tType\tDescription\tActivity\n06:00\t18:00\tLAY\tPipelay\tA-1\n18:00\t06:00\tWOW\tStandby\tA-1');
  await pg.click(T('f128-log-read'));
  ok(/24 h logged, the day closes/.test(await pg.innerText(T('f128-total'))) && await pg.locator(T('f128-rows-row')).count() === 2, 'F128: time log as 2 Logbook rows, the day closes at 24.00 h', await pg.innerText(T('f128-total')));
  ok(await pg.locator(T('f128-post')).isDisabled(), 'F128: an unconfirmed DPR cannot be posted');
  await pg.check(T('f128-confirmed')); await pg.click(T('f128-post'));
  ok(/2 rows posted/.test(await pg.innerText(T('f128-msg'))), 'F128: confirmed DPR posted');
  await pg.waitForSelector(T('f128-ts'), { timeout: 5000 });
  ok(/A-1/.test(await pg.innerText(T('f128-ts-unknown'))) && await pg.locator(T('f128-ts-apply')).isDisabled(), 'F128 To schedule: an activity the open schedule lacks is listed and nothing is applied', await pg.innerText(T('f128-ts')));
  await pg.fill(T('f128-ts-finish'), '2026-02-27 14:00');
  ok(/2026-02-27 14:00 to 2026-02-28 14:00 \(24 h, 2 lines\)/.test(await pg.innerText(T('f128-ts-forecast'))), 'F128 To schedule: the two rows of no known Operational type move the forecast finish 24 h', await pg.innerText(T('f128-ts-forecast')));
  ok(await pg.locator(T('f128-ts-write')).count() === 1, 'F128 To schedule: the write-back into the book is offered');
  await pg.click(T('f128-tab-downtime'));
  await pg.fill(T('f128-dt-box'), 'Vessel\tDate\tFrom\tTo\tCause\tCritical\tWeather\nPLB Heron\t2025-06-12\t06:00\t12:30\tWOW\tY\tAgreed');
  await pg.click(T('f128-dt-read'));
  await pg.waitForSelector(T('f128-campaigns-row'), { timeout: 5000 });
  ok(await pg.locator(T('f128-campaigns-row')).count() === 1 && /6\.5/.test(await pg.innerText(T('f128-campaigns'))), 'F128: one vessel, 6.5 h of downtime');

  // F129 POB without identity data, gates
  await open(pg, 'F129');
  await pg.fill(T('f129-vessel'), 'PLB Kestrel'); await pg.fill(T('f129-beds'), '1'); await pg.fill(T('f129-date'), '2026-02-05');
  await pg.setInputFiles(T('f129-pobfile-input'), [file('POB 05 Feb.xlsx', pob)]);
  await pg.waitForSelector(T('f129-read'), { timeout: 5000 });
  ok(/2 on the list/.test(await pg.innerText(T('f129-read'))) && /Name, Passport No/.test(await pg.innerText(T('f129-read'))), 'F129: 2 on the list, the Name and Passport columns not read');
  ok(!NAMES.test(await pg.innerText(T('f129'))) && !NAMES.test(JSON.stringify(await pg.evaluate(() => window.__wsApi.ext('F129')))), 'F129: no name or passport number on the page or on the project');
  await pg.fill(T('f129-moves-box'), 'Vessel\tDate\tIn\tOut\tBy\nPLB Kestrel\t2026-02-06\t1\t0\tcrew boat\nPLB Heron\t2026-02-06\t3\t0\t');
  await pg.click(T('f129-moves-read'));
  ok(/2026-02-06 shows PLB Kestrel 3 over 1 beds/.test(await pg.innerText(T('f129-over'))) && /PLB Heron/.test(await pg.innerText(T('f129-moves-loose'))), 'F129 POB: a movement over the beds is flagged; a vessel with no POB list is named', await pg.innerText(T('f129-pob')));
  await pg.click(T('f129-tab-gates'));
  await pg.fill(T('f129-installs-box'), 'Platform\tPlanned\tDate\tCoA\nPF-03\t2026-03-01\t\tC2974');
  await pg.click(T('f129-installs-read'));
  ok(/Held/.test(await pg.innerText(T('f129-chain'))), 'F129: a planned install without its CoA is held');
  await pg.fill(T('f129-plans-box'), 'Plan\tRoute\tStatus\tTransit\tWho\tDate\nPP-021\tPB-05 to PB-06\t\t2026-02-04 06:00\tSuperintendent\t2026-01-28\nPP-021\t\t\t\tMaster\t2026-01-29\nPP-021\t\t\t\tMarine control\t');
  await pg.click(T('f129-plans-read'));
  ok(/PP-021[\s\S]*2 \/ 3[\s\S]*Marine control[\s\S]*2026-02-03 18:00[\s\S]*Transit held/.test(await pg.innerText(T('f129-pp'))) && /0 \/ 1 approved/.test(await pg.innerText(T('f129-pp-register'))), 'F129 Gates: PP-021 at 2 / 3, needed by 03 Feb 18:00, the transit held', await pg.innerText(T('f129-pp')));
  await pg.fill(T('f129-handover-box'), 'Platform\tEffective\tVessel\tPrefix\tFirst no\tSite memo\tQC memo\tPunch\nPB-04\t2026-01-30\tCSV Meridian\tA-M-\t31\t2026-02-06\t\tCP anode\nPB-04\t2026-01-30\tCSV Meridian\tA-M-\t31\t2026-02-06\t\tgrating');
  await pg.click(T('f129-handover-read'));
  await pg.waitForSelector(T('f129-ho-rows'), { timeout: 5000 });
  ok(await pg.locator(T('f129-ho-rows-row')).count() === 2 && /7 days after/.test(await pg.innerText(T('f129-ho'))) && /QC memo/.test(await pg.innerText(T('f129-missing'))), 'F129 Gates: the handover carries 2 rows, the 7 day site memo lag, the QC memo listed missing', await pg.innerText(T('f129-gates')));
  await pg.click(T('f129-tab-actions'));
  ok(await pg.locator(T('f129-register-empty')).count() === 1, 'F129: the action register asks for MOMs read in F127');
  ok(await pg.locator(T('f129-og-empty')).count() === 1, 'F129: no action on the Gantt before a MOM is read');
  const aid = await pg.evaluate(() => { const api = window.__wsApi, a = api.project().activities.find(x => !x.children) || api.project().activities[0];
    api.setExt('F126', { ...(api.ext('F126') || {}), extracts: [{ name: 'MOM-103.docx', vessel: 'DSV Petrel', mom: { no: '103', date: '2026-02-09', actions: [{ no: '1', text: 'Confirm spool 2-1 rigging', owner: 'Superintendent', due: '', status: 'Open', link: a.id }] } }] }, 'test MOM'); return a.id; });
  await pg.waitForSelector(T('f129-og'), { timeout: 5000 });
  ok(await pg.locator(T('f129-og-row')).count() === 1 && /Red: no due date/.test(await pg.innerText(T('f129-og'))) && /1 of 1 open actions/.test(await pg.innerText(T('f129-og-n'))), 'F129: an open MOM action sits on its activity, red without a due date', await pg.innerText(T('f129-actions')));
  await pg.selectOption(T('f129-og-pick'), { index: 1 }); await pg.click(T('f129-og-show'));
  ok(JSON.stringify(await pg.evaluate(() => window.__wsApi.selection())) === JSON.stringify([aid]), 'F129: Show on the Gantt selects the activity of the action');
  const mark = await pg.evaluate((id) => { const app = window.__wsApp; app.setState({ tab: 'gantt' }); const r = app.renderVals().gtRows.find(x => x.aid === id); return r && r.actMark; }, aid);
  ok(mark && mark.n === 1 && mark.red, 'XLG-135: the Gantt row of the activity carries a red marker for its open action without a due', mark);
  await pg.waitForSelector(T('gt-action-' + aid), { state: 'attached', timeout: 10000 });
  ok(await pg.getAttribute(T('gt-action-' + aid), 'data-red') === '1' && /1 open action/.test(await pg.getAttribute(T('gt-action-' + aid), 'aria-label')), 'XLG-135: the marker is drawn on the Gantt row with its label');

  // XLG-108: an inked scan with the same-origin OCR worker unreachable: a visible alert, the read goes on
  const og = await browser.newPage();
  og.on('pageerror', e => { if (!/importScripts/.test(e.message)) errors.push(e.message); }); // the blocked worker script is the point here
  const workerUrl = new URL('/ocr/worker.min.js', BASE).href;
  let workerBlocked = false;
  await og.route(workerUrl, async route => {
    workerBlocked = true;
    await route.abort();
  });
  await open(og, 'F127');
  const dark = Buffer.from(scan); dark[dark.indexOf(Buffer.from('stream\n\x80', 'latin1')) + 7] = 0x40; // the 1 x 1 page image turns dark: a page full of ink
  await og.setInputFiles(T('f127-files-input'), [file('Survey 0099.pdf', dark, 'application/pdf')]);
  await og.waitForSelector(T('f127-error'), { timeout: 75000 });
  ok(workerBlocked && /OCR could not run/.test(await og.innerText(T('f127-error'))) && await og.getAttribute(T('f127-error'), 'role') === 'alert' && /1 read/.test(await og.innerText(T('f127-msg'))), 'XLG-108: OCR that cannot load shows an alert and the scan is still read for Review', await og.innerText(T('f127')));
  await og.close();
} catch (e) {
  fails++; console.log('  FAIL ' + e.message);
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no page errors', errors);
console.log(fails ? `\nxlg-field-ui: ${fails} failed` : '\nxlg-field-ui: all passed');
process.exit(fails ? 1 : 0);
