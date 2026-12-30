// T-59-11: every report generated in the single-file build with the network cut off.
// Builds dist into a temp folder, bundles it with build-singlefile.mjs, opens the page from file:// in an
// offline browser that aborts any non-file request, and on DEMO-RIV: lists the five report types, checks the
// source block of each report, the disabled export with its reason, the pack .zip and its manifest (a failed
// report still gives a zip), and that nothing in the schedule or the stored versions moves.
// Usage: node scripts/test-reports-offline.mjs        (SINGLE_HTML=path reuses a built single-file page)
import { launchChromium } from '../../server/pdf.mjs'; // playwright's Chromium, or the one in PLAYWRIGHT_BROWSERS_PATH / /opt/pw-browsers
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';

import { openTab, activeTab } from './nav-lib.mjs';
const app = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
let html = process.env.SINGLE_HTML, tmp = null;
if (!html) {
  tmp = mkdtempSync(join(tmpdir(), 'schedmate-offline-'));
  execFileSync(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', join(tmp, 'dist'), '--emptyOutDir', '--logLevel', 'error'], { cwd: app, stdio: 'inherit', env: { ...process.env, SM_SINGLE: '1' } }); // the one-entry edition, the only one build-singlefile.mjs inlines
  rmSync(join(tmp, 'dist/data'), { recursive: true, force: true }); // local client schedules never leave the dev server
  html = join(tmp, 'single.html');
  execFileSync(process.execPath, [join(app, 'scripts/build-singlefile.mjs'), html, join(tmp, 'dist')], { stdio: 'ignore' });
}

let browser = null;
try { browser = await launchChromium(); } catch (e) { console.log('  - reports offline skipped: no Chromium (' + e.message + ')'); process.exit(0); }
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true, offline: true });
await ctx.addInitScript(() => {
  try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* file origin without storage */ }
});
const net = [], errors = [];
await ctx.route('**/*', r => { const u = r.request().url(); if (/^(file|data|blob):/.test(u)) return r.continue(); net.push(u); return r.abort(); });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
const tab = (name) => openTab(pg, '' + name + '');
const pick = (key) => pg.getByTestId('pack-' + key).getByRole('radio').check();
const dl = async (sel) => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(sel)]); return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) }; };
const text = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const versions = () => pg.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /^airl\.projects\.v1\.p\./.test(k)).map(k => [k, localStorage[k]])));
const scheduleCsv = async () => { await pg.click('[data-testid="export-toggle"]'); return strFromU8((await dl('[data-testid="export-csv"]')).buf); };

try {
  console.log('== reports offline (single-file build)');
  await pg.goto(pathToFileURL(html).href);
  await pg.waitForSelector('.gtop');
  await tab('Projects');
  await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  const before = { csv: await scheduleCsv(), stored: await versions() };
  await tab('Reports');
  await pg.waitForSelector('[data-testid="pack-generate"]');
  const skip = pg.locator('button:has-text("Skip onboarding")'); // the Get started card covers the pack buttons
  if (await skip.count()) await skip.first().click();
  const card =async (k) => (await pg.locator('[data-testid="pack-' + k + '"]').innerText()).replace(/\s+/g, ' ');
  const KEYS = ['exec', 'workbook', 'dcma', 'forensic', 'risk'];
  const cards = await Promise.all(KEYS.map(card));
  ok(['Executive summary', 'Scheduler workbook', 'Schedule Health (DCMA 14)', 'Forensic package', 'Risk package'].every((n, i) => cards[i].startsWith(n)), 'the five offline fixture reports appear with a description each');
  // requirements not met: Generate is disabled and says why
  const gen = pg.locator('[data-testid="pack-generate"]');
  const blocked = {};
  for (const k of ['forensic', 'risk']) { await pick(k); blocked[k] = await gen.isDisabled(); }
  ok(blocked.forensic && /Needs a second revision to compare/.test(cards[3]), 'with one revision the forensic package is disabled: "Needs a second revision to compare"');
  ok(blocked.risk && /Run a Monte Carlo simulation first/.test(cards[4]), 'with no simulation the risk package is disabled: "Run a Monte Carlo simulation first"');
  // the source block on the first page / first sheet
  const SRC = /Project DEMO-RIV Revision (Update \d) Data date (\d{4}-\d\d-\d\d) Parity (Passed|Failed|Not run) Generated (\S+ \S+) Activity IDs ?((?:[A-Z]\d+ ?)*)/; // a forensic package with no slip covers no activity
  const srcOf = (f) => {
    if (f.name.endsWith('.html')) return text(strFromU8(f.buf)).match(SRC);
    const z = unzipSync(f.buf); const sheet = Object.keys(z).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
    const shared = z['xl/sharedStrings.xml'] ? [...strFromU8(z['xl/sharedStrings.xml']).matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(m => m[1]) : [];
    const cells = [...strFromU8(z[sheet]).matchAll(/<c [^>]*?(t="(\w+)")?[^>]*>(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)/g)].map(m => m[2] === 's' ? shared[+m[3]] : (m[4] ?? m[3]));
    return cells.join(' ').replace(/\s+/g, ' ').match(SRC);
  };
  const gen1 = async (k) => {
    await pick(k);
    await pg.locator('[data-testid="pack-generate"]:enabled').waitFor({ timeout: 60000 }).catch(async (error) => {
      throw new Error(k + ': ' + ((await gen.getAttribute('title')) || 'export is disabled'), { cause: error });
    });
    return dl('[data-testid="pack-generate"]');
  };
  for (const k of ['exec', 'workbook', 'dcma']) {
    const f = await gen1(k); const m = srcOf(f);
    ok(!!m && m[1] === 'Update 1', k + ' (' + f.name + ') opens with its source block: ' + (m ? m[0].slice(0, 120) : 'none found'));
  }
  // a failed report still gives a pack: the manifest names it and why
  await pg.click('[data-testid="pack-tick-exec"]'); await pg.click('[data-testid="pack-tick-risk"]');
  let z = unzipSync((await dl('[data-testid="pack-build"]')).buf);
  let man = JSON.parse(strFromU8(z['manifest.json']));
  const riskRow = man.files.find(f => f.report === 'risk');
  ok(Object.keys(z).length === 2 && riskRow && riskRow.ok === false && /Monte Carlo/.test(riskRow.error), 'a pack with the risk package not ready still downloads; its manifest says: ' + (riskRow && riskRow.error));
  await pg.click('[data-testid="pack-tick-exec"]'); await pg.click('[data-testid="pack-tick-risk"]');
  // meet both requirements: a second revision and a Monte Carlo run (on the page: the single file has no worker file)
  await pg.getByTestId('version-picker-btn').click();
  await pg.getByRole('menuitem', { name: 'New update' }).click();
  await pg.getByTestId('new-update-label').fill('Update 2');
  await pg.getByTestId('new-update-submit').click();
  await pg.waitForFunction(() => {
    const revision = document.querySelector('[data-testid="pack-revision"]');
    return revision?.options.length === 2 && revision.selectedOptions[0]?.textContent.startsWith('Update 2');
  });
  const stored2 = await versions();
  await tab('Risk'); await pg.click('[data-testid="sub-results"]');
  await pg.click('[data-testid="risk-run"]');
  await tab('Reports');
  await pg.waitForFunction(() => !/Run a Monte Carlo/.test(document.querySelector('[data-testid="pack-risk"]').innerText), null, { timeout: 60000 });
  for (const k of ['forensic', 'risk']) {
    const f = await gen1(k); const m = srcOf(f);
    ok(!!m && m[1] === 'Update 2', k + ' (' + f.name + ') is generated once its requirement is met, with its source block: ' + (m ? m[0].slice(0, 90) : 'none found'));
  }
  // the whole pack
  for (const k of KEYS) await pg.click('[data-testid="pack-tick-' + k + '"]');
  z = unzipSync((await dl('[data-testid="pack-build"]')).buf);
  man = JSON.parse(strFromU8(z['manifest.json']));
  const names = man.files.map(f => f.name);
  ok(man.files.length === 5 && man.files.every(f => f.ok && z[f.name]) && man.revision === 'Update 2' && /^(Passed|Failed|Not run)$/.test(man.parity), 'Build pack gives one .zip of ' + Object.keys(z).length + ' files; manifest: ' + man.revision + ', parity ' + man.parity + ', ' + names.join(', '));
  // US-RP01: the combined Quality & Risk report, a stored cover template, and the PDF button without a server
  ok(/Quality & Risk report/.test(await card('qualityrisk')), 'the pack lists the Quality & Risk report');
  await pick('qualityrisk');
  const compose = pg.getByTestId('studio-compose').getByRole('button', { name: 'Compose report' });
  if (await compose.getAttribute('aria-expanded') === 'false') await compose.click();
  const template = pg.getByTestId('template-box').getByRole('button').first();
  if (await template.getAttribute('aria-expanded') === 'false') await template.click();
  await pg.fill('[data-testid="template-client"]', 'OWNERCO');
  await pg.click('[data-testid="template-save"]');
  await pg.waitForFunction(() => /project/i.test(document.querySelector('[data-testid="template-source"]').innerText));
  const qr = await dl('[data-testid="pack-generate"]'), qh = strFromU8(qr.buf), qt = text(qh);
  const qflags = { name: /quality-risk\.html$/.test(qr.name), cover: /<section class="cover"/.test(qh), client: /OWNERCO/.test(qt), dcma: /DCMA scorecard/.test(qt) && /DCMA 14-point/.test(qt), mc: /Monte Carlo output/.test(qt), svg: (qh.match(/<svg/g) || []).length, stamp: /Prepared by|generated \d\d\/\d\d\/\d{4}/.test(qt) };
  ok(qflags.name && qflags.cover && qflags.client && qflags.dcma && qflags.mc && qflags.svg >= 1 && qflags.stamp, 'Quality & Risk report: cover with the stored client, DCMA 14-point scorecard, Monte Carlo output with inline SVG chart(s) ' + JSON.stringify(qflags));
  ok(!/<script/i.test(qh), 'the report carries no script');
  await pick('exec');
  await pg.click('[data-testid="pack-pdf"]');
  await pg.waitForSelector('[data-testid="report-preview"]', { timeout: 10000 });
  ok(true, 'PDF with no server (signed out): the print preview opens for the browser\'s own print-to-PDF');
  await pg.keyboard.press('Escape');
  await pg.waitForSelector('[data-testid="report-preview"]', { state: 'detached', timeout: 5000 }).catch(() => {});
  // nothing moved and nothing left the page
  const after = await versions();
  ok(await scheduleCsv() === before.csv && Object.keys(stored2).every(k => after[k] === stored2[k]) && Object.keys(before.stored).every(k => after[k] === before.stored[k]), 'generating reports leaves the schedule export and every stored version unchanged');
  ok(net.length === 0, 'no network request was made (' + net.length + ')');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} catch (e) { ok(false, 'threw: ' + (e.stack || e.message)); }
await browser.close();
if (tmp) rmSync(tmp, { recursive: true, force: true });
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
