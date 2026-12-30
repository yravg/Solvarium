// UI smoke of the Acumen Risk workspace (ACC-RISK.2) on SYNTHETIC files built here (no client data): a 4-activity P6 file, an
// Activity Uncertainty export, a Risk Register export with a mitigation step and an .eventtemplate. Import, run, every view of
// the workspace (Risk > Acumen Risk: Risk Exposure grid, Risk Drivers bars, register score colour, Risk Matrix, Mitigation Analysis, Executive
// Briefing), the scenario option, then a reload: the files and the settings come back with the project version.
// Usage: UI_URL=http://localhost:33197 node scripts/test-acumen-risk-ui.mjs      (node node_modules/vite/bin/vite.js --port 33197 first)
import { chromium } from 'playwright';
import { strToU8, zipSync } from 'fflate';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33197';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const T = id => `[data-testid="${id}"]`;

// ---------------------------------------------------------------- synthetic files
const DAY5 = '(0||CalendarData()((0||DaysOfWeek()((0||1()())' + [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))`).join('') + '(0||7()())))(0||Exceptions()())))';
const TASKF = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt'];
const tasks = [['A100', 'Design', 'TT_Task', 80], ['A200', 'Fabricate', 'TT_Task', 160], ['A300', 'Install', 'TT_Task', 40], ['M900', 'Completion', 'TT_FinMile', 0]];
const XER = ['ERMHDR\t19.12\t2025-01-06\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
  '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data', '%R\t1\tY\tStandard\tCA_Base\t8\t' + DAY5,
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tACURISK\t1\t2025-01-06 08:00\t2025-01-06 08:00\tY',
  '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id', '%R\t10\t1\tY\tACURISK\tAcumen risk smoke\t',
  '%T\tTASK', '%F\t' + TASKF.join('\t'), ...tasks.map(([c, n, t, h], k) => ['%R', 100 + k, 1, 10, 1, c, n, t, 'TK_NotStart', h, h].join('\t')),
  '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
  ...[[0, 1], [1, 2], [2, 3]].map(([a, b], k) => `%R\t${k + 1}\t${100 + b}\t${100 + a}\t1\t1\tPR_FS\t0`), '%E'].join('\r\n');
const xlsx = (sheets) => {
  const sst = [], si = s => { let k = sst.indexOf(s); if (k < 0) { k = sst.length; sst.push(s); } return k; };
  const files = { '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8(`<workbook><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`) };
  sheets.forEach(([, rows], i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<worksheet><sheetData>${rows.map(r => `<row>${r.map(v => (v == null ? '<c/>' : typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="s"><v>${si(v)}</v></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`); });
  files['xl/sharedStrings.xml'] = strToU8(`<sst>${sst.map(s => `<si><t>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`).join('')}</sst>`);
  return Buffer.from(zipSync(files));
};
const UNC = xlsx([['Activity Uncertainty', [['SourceId', 'Id', 'Description', 'Dur. Uncertainty Distribution', 'Rem. Dur.', 'Min Rem. Dur.', 'Min %', 'Most Likely Rem. Dur.', 'Most Likely %', 'Max Rem. Dur.', 'Max %', 'Mean Rem. Dur.', 'Mean %', 'Std Deviation Dur.', 'Prob. Of Existence'],
  ['A100', 'A100', 'Design', 'Triangle', 80, 72, 0.9, 80, 1, 112, 1.4, null, null, null, 1], ['A200', 'A200', 'Fabricate', 'Triangle', 160, 152, 0.95, 168, 1.05, 240, 1.5, null, null, null, 1]]]]);
const cells = vals => vals.map(([n, v], i) => `<ImpactCell><Index>${i + 1}</Index><ImpactName>${n}</ImpactName><Value>${v}</Value></ImpactCell>`).join('');
const LV = ['Low', 'Medium', 'High'];
const ET = `<?xml version="1.0"?><RiskEventTemplate xmlns="http://schemas.projectacumen.com/fuse/risk"><Impacts>
<RiskImpact><Name>Schedule</Name><Type>Schedule</Type><IsRelative>false</IsRelative><ImpactCells>${cells([['Low', 16], ['Medium', 40], ['High', 80]])}</ImpactCells><Suffix>h</Suffix></RiskImpact>
<RiskImpact><Name>Cost</Name><Type>Cost</Type><IsRelative>false</IsRelative><ImpactCells>${cells([['Low', 1000], ['Medium', 5000], ['High', 9000]])}</ImpactCells><Prefix>$</Prefix></RiskImpact>
</Impacts><NumberOfImpactRanges>3</NumberOfImpactRanges><ImpactRanges>${LV.map(n => `<string>${n}</string>`).join('')}</ImpactRanges><ProbabilityImpacts>
<RiskProbabilityImpact><Name>High</Name><MinValue>0.6</MinValue><MaxValue>1</MaxValue><ProbabilityImpactCells>${LV.map((n, i) => `<ProbabilityImpactCell><ImpactName>${n}</ImpactName><Value>${(i + 1) * 6}</Value></ProbabilityImpactCell>`).join('')}</ProbabilityImpactCells></RiskProbabilityImpact>
<RiskProbabilityImpact><Name>Low</Name><MinValue>0</MinValue><MaxValue>0.6</MaxValue><ProbabilityImpactCells>${LV.map((n, i) => `<ProbabilityImpactCell><ImpactName>${n}</ImpactName><Value>${i + 1}</Value></ProbabilityImpactCell>`).join('')}</ProbabilityImpactCells></RiskProbabilityImpact>
</ProbabilityImpacts><Thresholds><Threshold><HexColor>#FF008000</HexColor><UpperBound>8</UpperBound></Threshold><Threshold><HexColor>#FFFFFF00</HexColor><UpperBound>16</UpperBound></Threshold><Threshold><HexColor>#FFFF0000</HexColor><UpperBound xsi:nil="true" /></Threshold></Thresholds></RiskEventTemplate>`;
const REG = xlsx([
  ['Events', [['Risk', null, null, null, null, null, 'Current', null, null, null, 'Mitigation', null, null, null, 'Mitigated', null, null, null],
    ['Enabled', 'Absolute Mapping', 'ID', 'Type', 'Name', 'Shape', 'Probability', 'Schedule', 'Cost', 'Score', 'Enabled', 'Description', 'Duration', 'Cost', 'Probability', 'Schedule', 'Cost', 'Score'],
    ['Yes', 'Yes', 'R1', 'Threat', 'Late steel delivery', 'Uniform', 'High', 'High', 'Low', 18, 'Yes', 'Expedite', '2d', 500, 'Low', 'Medium', 'Low', 2]]],
  ['Links', [['Mapping', null, 'Current', null, null, null, null, null, null, null, 'Mitigation', null, 'Mitigated'],
    ['Activity', 'Risk', 'Min Probability', 'Max Probability', 'Min Duration', 'Most Likely Duration', 'Max Duration', 'Min Cost', 'Most Likely Cost', 'Max Cost', 'Duration', 'Cost', 'Min Probability', 'Max Probability'],
    ['A200', 'R1', 0.6, 1, 0, 0, 0, 0, 0, 0, '0d', 0, 0, 0.6]]],
  ['Mitigation Steps', [['ID', 'Enabled', 'Step Number', 'Description', 'Duration', 'Cost', 'Probability', 'Schedule', 'Cost', 'Score'], ['R1', 'Yes', 1, 'Second supplier', '2d', 500, 'Low', 'Medium', 'Low', 2]]],
  ['Template', [[ET]]]]);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); localStorage.setItem('schedmate.fuseStrip', '1'); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/same key|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
// SHOTS=<dir>: a screenshot of every view, for a look against the help's screenshots
const shot = async name => { if (process.env.SHOTS) await pg.screenshot({ path: `${process.env.SHOTS}/acr-${name}.png` }); };
const toInputs = async () => { await openTab(pg, 'Risk'); await pg.click(T('sub-inputs')); await pg.waitForSelector(T('risk-acumen'), { timeout: 20000 }); };

try {
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop', { timeout: 30000 });
  // into My projects (a Projects-store version), so the Acumen records ride on the version and the session reopens it after a reload
  await openTab(pg, 'Projects');
  await pg.setInputFiles(T('project-import-input'), { name: 'acurisk.xer', mimeType: 'application/octet-stream', buffer: Buffer.from(XER, 'latin1') });
  if (await pg.locator(T('import-preview-confirm')).count()) await pg.click(T('import-preview-confirm'));
  await pg.waitForTimeout(1200);
  await toInputs();
  await pg.setInputFiles(T('risk-acumen-import'), [
    { name: 'Activity Uncertainty.xlsx', mimeType: 'application/octet-stream', buffer: UNC },
    { name: 'Risk Register.xlsx', mimeType: 'application/octet-stream', buffer: REG },
    { name: 'Hours.eventtemplate', mimeType: 'text/xml', buffer: Buffer.from(ET) }]);
  await pg.waitForFunction(() => /Risk register/.test(document.querySelector('[data-testid="risk-acumen-files"]').textContent));
  ok(/2 activities/.test(await pg.innerText(T('risk-acumen-files'))) && /1 risks, 1 links/.test(await pg.innerText(T('risk-acumen-files'))), 'three Acumen files read', await pg.innerText(T('risk-acumen-files')));
  await pg.fill(T('risk-acumen-track'), 'M900 A200');

  await pg.click(T('risk-acumen-open'));
  await pg.waitForSelector(T('acr-workspace'));
  await pg.click(T('acr-options'));
  await pg.check(T('acr-sc-none'));
  await pg.click(T('acr-run'));
  await pg.waitForSelector(T('acr-exposure-grid'), { timeout: 60000 });
  const grid = await pg.innerText(T('acr-exposure-grid'));
  ok(/Deterministic - \d+%/.test(grid) && /Mean \(P\d+\)/.test(grid) && /P0 - Best Case/.test(grid) && /P100 - Worst Case/.test(grid) && /Risk Range Factor\s+0%/.test(grid), 'Risk Exposure grid: Acumen metric rows (RRF 0 % on the finish milestone)', grid.replace(/\s+/g, ' '));
  await shot('exposure');
  ok(await pg.locator(T('acr-exposure') + ' svg rect').count() > 3 && await pg.locator(T('acr-exposure') + ' svg polyline').count() === 1, 'histogram bars and the cumulative curve');

  await pg.click(T('acr-view-drivers'));
  const bars = await pg.locator(T('acr-driver-bar')).allInnerTexts();
  ok(bars.length >= 1 && bars.some(b => /A200/.test(b)), 'Risk Drivers: Schedule Contribution bars, A200 among them', bars.join(' | '));
  await shot('drivers');
  await pg.click(T('acr-drivers') + ' button:text-is("Risk Events")');
  ok((await pg.locator(T('acr-driver-bar')).allInnerTexts()).some(b => /R1: Late steel delivery/.test(b)), 'Risk Events mode lists R1');

  await pg.click(T('acr-view-register'));
  const row = pg.locator(T('acr-reg-row')).first();
  ok(/R1/.test(await row.innerText()) && /Late steel delivery/.test(await row.innerText()), 'Risk Register row: ID and Name');
  const bg = await row.locator('td').nth(9).evaluate(n => getComputedStyle(n).backgroundColor);
  ok(bg === 'rgb(255, 0, 0)', 'Current score 18 coloured red by the thresholds (> 16)', bg);
  await row.click();
  await shot('register');
  ok(/Second supplier/.test(await pg.innerText(T('acr-reg-steps'))), 'Mitigation Steps of the selected event');

  await pg.click(T('acr-view-matrix'));
  ok(/Probability \/ Scoring Template/.test(await pg.innerText(T('acr-matrix'))) && /<80h/.test(await pg.innerText(T('acr-matrix'))), 'Risk Matrix: impact template (<80h) and scoring template');

  await shot('matrix');
  await pg.click(T('acr-view-mitigation'));
  await pg.click(T('acr-mit-run'));
  await pg.waitForSelector(T('acr-mit-grid'), { timeout: 60000 });
  ok(/Second supplier/.test(await pg.innerText(T('acr-mit-grid'))) && await pg.locator(T('acr-mitigation') + ' svg rect').count() >= 3, 'Mitigation Analysis: No Mitigation + Step #1 bars and the step grid');

  await shot('mitigation');
  await pg.click(T('acr-view-briefing'));
  const brief = await pg.innerText(T('acr-briefing'));
  ok(/Summary of activity "M900 - Completion"/.test(brief) && /The Risk Range Factor is 0%\./.test(brief) && /The Range is \d+ days\./.test(brief), 'Executive Briefing text', brief.slice(0, 200));

  await pg.selectOption(T('acr-unit'), 'h');
  await pg.check(T('acr-sc-incl'));
  await pg.click(T('sub-inputs'));
  await pg.waitForSelector(T('acr-workspace'), { state: 'detached' });

  console.log('reload');
  await pg.reload();
  await pg.waitForSelector('.gtop', { timeout: 30000 });
  await toInputs();
  ok(/Risk register: Risk Register\.xlsx/.test(await pg.innerText(T('risk-acumen-files'))) && (await pg.inputValue(T('risk-acumen-track'))) === 'M900 A200', 'files and key activities restored after a reload', await pg.innerText(T('risk-acumen-files')));
  await pg.click(T('risk-acumen-open'));
  await pg.click(T('acr-options'));
  ok(/Risk register: Risk Register\.xlsx/.test(await pg.innerText(T('acr-workspace'))), 'Acumen Risk tab lists the restored files');
  ok(await pg.isChecked(T('acr-sc-incl')) && (await pg.inputValue(T('acr-unit'))) === 'h', 'scenario and duration unit restored');
  // the Fuse tab: S3 // Risk opens this workspace and its ribbon's Run runs it (the result is re-run after a reload, not stored)
  await pg.click(T('hdr-group-analyse')); await pg.click(T('rb-guided')); await pg.click(T('fuse-sub:risk:acumen')); // NAV-004: Guided review
  await pg.click(T('rb-fuse-s3-views-exposure')); await pg.click(T('rb-fuse-s3-analysis-run'));
  await pg.waitForSelector(T('acr-exposure-grid'), { timeout: 60000 });
  ok(/P100 - Worst Case/.test(await pg.innerText(T('acr-exposure-grid'))), 'Fuse ribbon Run: Risk Exposure of the new run');
  await shot('fuse-ribbon');
  // S2 // Diagnostics: the Fuse ribbon analyzer on the same P6 file (ribbon column headed as Acumen, Activity Browser columns)
  await pg.click(T('fuse-sub:assurance:fuse'));
  await pg.waitForSelector(T('fuse-grid'), { timeout: 20000 });
  ok(/^Project \/ Snapshot/i.test(await pg.innerText(T('fuse-grid') + ' thead th')), 'Ribbon Analyzer: Project / Snapshot ribbon column');
  await pg.locator(T('fuse-cell')).first().click();
  ok(/Id\s+Description\s+Project\s+Original Duration\s+Remaining Duration[\s\S]*ACURISK/i.test(await pg.innerText(T('fuse-browser'))), 'Activity Browser: Acumen default columns', (await pg.innerText(T('fuse-browser'))).slice(0, 160));
  await shot('fuse-analyzer');
} catch (e) { ok(false, 'smoke ran to the end', e.message.split('\n').slice(0, 3).join(' ')); if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT }); }
ok(!errors.length, 'no page errors', errors.join(' | '));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nacumen risk ui: all passed');
process.exit(fails ? 1 : 0);
