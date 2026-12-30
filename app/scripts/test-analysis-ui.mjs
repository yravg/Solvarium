// Browser checks for the analysis tabs (Assurance, Forensics, Risk, Time–Cost, Reports).
// Usage: node scripts/test-analysis-ui.mjs [section ...]   (dev server on :33033, or UI_URL=...)
// Each section runs in its own browser context (fresh localStorage), so sections are independent.
// Local-mode suite: it reads localStorage directly, and a signed-in member's projects are remote. Run it with the API off.
// scripts/test-projects-ui.mjs runs every section too, through runAnalysisChecks(), and skips them with the API on.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

import { openTab, activeTab } from './nav-lib.mjs';
import { createProjectUpdate, readProjectUpdates, selectProjectUpdate } from './lib/project-updates.ts';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const LAB = ['Simulate', 'How it works', 'Drag Lab', 'Validation'];
export const tab = async (pg, name) => {
  if (LAB.includes(name)) await openTab(pg, name);
  else await openTab(pg, '' + name + '');
};
// opening Validation scores the schedule at once (dcmaOnValid), so the button then reads Re-run; both run the checks
const runChecks = (pg) => pg.click('button:text-is("Run checks"), button:text-is("Re-run")');
// four-panel Gantt: the playback bar opens from the Playback button of the tool row (it stays open while playing; a remount closes a paused one)
const playBar = async (pg) => { if (!(await pg.locator('[data-testid="gantt-playbar"]').count())) await pg.click('[data-testid="gantt-play-strip"]'); await pg.waitForSelector('[data-testid="gantt-playbar"]'); };
const ganttPlay = async (pg) => { await tab(pg, 'Gantt'); await playBar(pg); };
// four-panel shell: Navigator and Inspector open by default and leave the centre ~576 px wide at 1500; wide boards (network, benchmark, portfolio) are
// used with the docks closed, through the Layouts > Presenting preset (what a user does to give a board the whole width)
// (Presenting also folds the ribbon, which holds the version picker: go back with wide(pg, 'today') where a step reads it)
const wide = async (pg, id = 'presenting') => { await pg.click('[data-testid="hdr-layouts-open"]'); await pg.click('[data-testid="hdr-preset-' + id + '"]'); await pg.waitForTimeout(300); };
const sub = async (pg, main, key) => { await tab(pg, main); await pg.click('[data-testid="sub-' + key + '"]'); };
// the Portfolio and Ribbon screens open in their board layouts; the older sections below are about the Full portfolio and the Below ribbon
const pfFull = async (pg) => { await pg.click('[data-testid="pf-view-full"]'); await pg.waitForSelector('[data-testid="portfolio"]'); };
const ribbonBelow = async (pg) => { await pg.waitForSelector('[data-testid="ribbon-layout-below"]'); await pg.click('[data-testid="ribbon-layout-below"]'); };

async function fresh(browser, errors) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  // the Get started card (fixed, bottom-left) covers buttons such as Data > Apply & re-solve; test:onboarding covers it
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* opaque origin */ } });
  const pg = await ctx.newPage();
  const localServices = {
    '/api/auth/me': { authEnabled: false },
    '/api/ai/setup': { providers: [] },
    '/api/ai/usage': { records: [] },
    '/api/agents/cli': { local: false, agents: [] },
    '/api/skills': { prefs: {}, own: [] },
    '/api/ai/shell/me': { signedIn: false },
    '/api/ai/shell/models': { models: [] },
  };
  await pg.route(url => url.origin === new URL(BASE).origin && Object.hasOwn(localServices, url.pathname), route => {
    if (route.request().method() !== 'GET') return route.continue();
    return route.fulfill({ json: localServices[new URL(route.request().url()).pathname] });
  });
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => {
    if (m.type() === 'error' && !/same key/.test(m.text())) errors.push(m.text() + ' ' + m.location().url);
  });
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop');
  return { ctx, pg };
}

// DEMO-J30 opened from the catalog, then `n` versions in all (the clone brings Update 1)
async function demoVersions(pg, n) {
  await tab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-J30"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  for (let k = 1; k < n; k++) {
    await createProjectUpdate(pg, k + 1);
  }
}

// what must not move: the saved versions, the Gantt as drawn and the Projects version list
const ganttHolds = async (pg, was) => { const now = new Set((await ganttSnap(pg)).split('\n')); return was.split('\n').every(l => now.has(l)); };
const storeSnap = (pg) => pg.evaluate(() => Object.keys(localStorage).filter(k => /^airl\.projects\.v1\.p\./.test(k)).sort().map(k => k + '=' + localStorage[k]).join('\n'));
async function ganttSnap(pg) {
  await tab(pg, 'Gantt');
  const rows = pg.locator('[data-screen="F07"] [data-rowkey]');
  await rows.first().waitFor();
  return rows.evaluateAll(items => items.map(row => {
    const chart = row.querySelector('[data-gt-chart]');
    const bars = chart ? [...chart.querySelectorAll('[data-bar], div[title]')].map(bar =>
      [bar.getAttribute('aria-label') || bar.getAttribute('title'), bar.style.left, bar.style.width]) : [];
    return JSON.stringify([row.dataset.rowkey, row.innerText.replace(/\s+/g, ' ').trim(), chart?.getAttribute('aria-label'), bars]);
  }).join('\n'));
}
async function projectsSnap(pg) {
  await tab(pg, 'Projects');
  const project = await pg.getByTestId('pf-project-DEMO-J30').innerText();
  const updates = await readProjectUpdates(pg);
  return [project, ...updates].join('\n');
}

export const SECTIONS = {
  // T-22-03: ?demoInputs=fail mocks a failed seed. The schedule still opens; every analysis screen shows the error
  // with the reason and Retry, never a half-filled screen; Retry regenerates and the screen comes back.
  async demoInputsError(pg, ok) {
    await pg.goto(BASE + '/?demoInputs=fail');
    await pg.waitForSelector('.gtop');
    await tab(pg, 'Gantt');
    ok(await pg.locator('[data-testid="demo-inputs-error"]').count() === 0, 'the demo schedule still opens in the Gantt');
    for (const [main, key] of [['Forensics', 'compare'], ['Risk', 'results'], ['Time–Cost', 'crash'], ['Assurance', 'scorecard']]) {
      await sub(pg, main, key);
      const err = pg.locator('[data-testid="demo-inputs-error"]');
      await err.waitFor();
      const t = await err.innerText();
      ok(/Demo inputs could not be generated/.test(t) && /mock failure/.test(t) && await pg.locator('[data-testid="demo-inputs-retry"]').isVisible(), main + ' · ' + key + ': error, reason and Retry');
    }
    await pg.click('[data-testid="demo-inputs-retry"]');
    await pg.waitForSelector('[data-testid="demo-inputs-error"]', { state: 'detached' });
    const strip = await pg.locator('[data-testid="analysis-strip"]').innerText();
    ok(/rev 07/.test(strip), 'Retry regenerates the inputs: the screen is back with rev 07 in the header');
    await sub(pg, 'Forensics', 'compare');
    ok(await pg.locator('[data-testid="demo-inputs-error"]').count() === 0, 'other screens stay filled after Retry');
  },
  // T-32-11: three versions → two window rows, a concurrency flag when both parties' events reach the path
  async windows(pg, ok) {
    await demoVersions(pg, 3);
    // two tagged delay events on the longest path (J3), dated on the data date: employer and contractor
    await pg.evaluate(async () => {
      const { createStore } = await import('/src/projects/store.ts');
      const E = await import('/src/engine/engine.js');
      const s = createStore({ E, fetchText: async () => '' }), cid = s.session().cutoff_id;
      for (const [id, tag] of [['EV-E', 'employer'], ['EV-C', 'contractor']])
        s.saveRecord(cid, 'tia-event', { id, title: 'Delay ' + tag, date: '2024-07-15', tag, via: 'J3' }, { carry: true });
    });
    const before = { store: await storeSnap(pg), gantt: await ganttSnap(pg), projects: await projectsSnap(pg) };
    await sub(pg, 'Forensics', 'windows');
    await pg.waitForSelector('[data-testid="fx-windows"]');
    const cards = pg.locator('[data-testid="fx-windows"] button.win');
    ok(await cards.count() === 2, 'three versions give two window rows (' + await cards.count() + ')');
    const txt = await pg.locator('[data-testid="fx-windows"]').innerText();
    ok(/Update 1 → Update 2/.test(txt) && /Update 2 → Update 3/.test(txt), 'rows name each consecutive pair');
    ok(/Concurrency · flag · for review/.test(txt) && /EV-E/.test(txt) && /EV-C/.test(txt), 'concurrency badge lists both parties\' events');
    await cards.first().click();
    ok(/W1/.test(await pg.locator('[data-testid="fx-windows"] .ph .lbl').first().innerText()), 'clicking a row opens that window');
    ok(await storeSnap(pg) === before.store, 'saved versions unchanged by the analysis');
    const afterGantt = await ganttSnap(pg);
    const difference = afterGantt.split('\n').filter(row => !before.gantt.split('\n').includes(row));
    ok(afterGantt === before.gantt, 'Gantt unchanged' + (difference.length ? ' (' + difference.slice(0, 5).join(' / ') + ')' : ''));
    ok(await projectsSnap(pg) === before.projects, 'Projects tab unchanged');
  },

  // T-25-11: DCMA drill-down on the Validation tab → Gantt, back still expanded, both exports
  async validation(pg, ok) {
    await demoVersions(pg, 1);
    await tab(pg, 'Validation');
    await runChecks(pg);
    const warn = pg.locator('[data-testid^="dcma-check-"][data-mark="WARN"]').first();
    const key = await warn.getAttribute('data-testid');
    await warn.locator('[role="button"]').click();
    const rows = pg.locator('[data-testid="' + key + '"] [data-testid="dcma-drill-row"]');
    ok(await rows.count() > 0, key + ' opens ' + await rows.count() + ' failing rows');
    const first = await rows.first().innerText();
    ok(/limit/.test(first), 'row shows the value next to its limit: ' + first.replace(/\s+/g, ' '));
    const id = first.split(/\s/)[0];
    await rows.first().click();
    await pg.waitForSelector('[data-testid="hdr-item-gantt"][aria-selected="true"], .gt-tabs button[aria-selected="true"]:text-is("Gantt")', { timeout: 5000 }).catch(() => {});
    ok(/Gantt/.test(await activeTab(pg).catch(() => '')), 'row click opens the Gantt');
    const focussedRow = pg.locator('[data-screen="F07"] [data-aid="' + id + '"]');
    await focussedRow.first().waitFor();
    ok(await focussedRow.first().isVisible(), 'Gantt shows ' + id);
    await tab(pg, 'Validation');
    ok(await pg.locator('[data-testid="' + key + '"] [data-testid="dcma-drill-table"]').isVisible(), 'back on Validation the check is still expanded');
    const pass = pg.locator('[data-testid^="dcma-check-"][data-mark="PASS"]').first();
    await pass.locator('[role="button"]').click();
    ok(/No activities fail this check/.test(await pass.innerText()), 'a passing check says no activities fail');
    const [md] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dcma-report-md"]')]);
    const mdTxt = await readDownload(md);
    ok(/\*\*Code:\*\* DEMO-J30 · \*\*Version:\*\* Update 1/.test(mdTxt) && /Data date/.test(mdTxt) && /Overall Score: \d+\/100/.test(mdTxt), 'report .md names code, version, data date and score');
    ok(mdTxt.includes('| ' + id + ' |') && /\*\*Threshold:\*\*/.test(mdTxt), 'report .md lists the failing activities with thresholds');
    const [csv] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dcma-items-csv"]')]);
    const csvTxt = await readDownload(csv);
    ok(csvTxt.startsWith('"check","status"') && csvTxt.includes('"' + id + '"'), 'items .csv carries the failing rows');
  },

  // T-55-10: benchmark library — empty state, add, filter, compare, export (derived values only), bad-file import
  async benchmark(pg, ok) {
    await demoVersions(pg, 1);
    await sub(pg, 'Assurance', 'benchmark');
    const L = pg.locator('[data-testid="bench-library"]'), result = pg.locator('[data-testid="bench-result"]');
    ok(/The library is empty/.test(await L.innerText()) && /no set/.test(await pg.locator('[data-testid="bench-score"]').innerText()), 'empty library: empty state and no percentiles');
    await pg.click('button:has-text("Use demo library")');
    await L.locator('text=22 schedules').first().waitFor();
    await pg.click('[data-testid="bench-library"] button:has-text("Add revision")');
    const form = pg.locator('[data-testid="bench-add-form"]');
    await form.locator('input').first().fill('J30 bench');
    await form.locator('select').first().selectOption('Commercial');
    await form.locator('button:has-text("Add revision")').click();
    ok(await L.locator('text=23 schedules').count() > 0, 'Add revision stores a 23rd entry');
    ok(/^23 of 23/.test(await result.innerText()), 'comparison set covers the whole library');
    ok(/\d/.test(await pg.locator('[data-testid="bench-score"] .mono').last().innerText()) && !/no set/.test(await pg.locator('[data-testid="bench-score"]').innerText()), 'score row shows P25 · P50 · P75 and a quartile');
    await pg.click('[data-testid="benchmark-screen"] button:text-is("Commercial")');
    const n = +((await result.innerText()).match(/^(\d+) of 23/) || [])[1];
    ok(n > 0 && n < 23, 'sector filter narrows the set to ' + n + ' of 23');
    const [dl] = await Promise.all([pg.waitForEvent('download'), L.locator('button:text-is("Export")').click()]);
    const js = await readDownload(dl);
    ok(js.includes('J30 bench') && !/"J\d+"|Job \d|Start|Finish/.test(js), 'exported library holds labels and values, no activity ids or names');
    await pg.setInputFiles('[data-testid="bench-library"] input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('not a library') });
    await pg.waitForSelector('text=Import refused', { timeout: 3000 }).catch(() => {});
    ok(await pg.isVisible('text=Import refused') && await L.locator('text=23 schedules').count() > 0, 'a bad file is refused and the library keeps 23 entries');
  },

  // T-20-12: export a saved version to .xer, round-trip it and re-import it: zero differences, schedule untouched
  async roundtrip(pg, ok) {
    await demoVersions(pg, 2);
    const gantt0 = await ganttSnap(pg);
    const dl = await exportDl(pg, 'xer');
    const file = await dl.path(), xer = await readDownload(dl);
    ok(/%T\s+TASK/.test(xer), 'version exported as ' + dl.suggestedFilename());
    ok(await ganttSnap(pg) === gantt0, 'export leaves the Gantt unchanged');
    const rt = await pg.evaluate(async (text) => { const m = await import('/src/io/xer.js'); const r = m.roundTrip(text); return { ok: r.ok, counts: r.counts, mismatches: r.mismatches }; }, xer);
    ok(rt.ok && rt.counts.activities > 0, 'round-trip check: ' + rt.counts.activities + ' activities, zero differences ' + JSON.stringify(rt.mismatches));
    // same dialog, P6 XML: name switches to .xml, round trip reads it back with zero differences, file is APIBusinessObjects
    await pg.click('[data-testid="export-toggle"]'); await pg.click('[data-testid="export-xer"]');
    await pg.selectOption('[data-testid="xer-export-format"]', 'xml');
    await pg.waitForFunction(() => /\.xml$/.test((document.querySelector('[data-testid="xer-export-name"]') || {}).innerText || ''));
    const dcmaLine = await pg.locator('[data-testid="xer-export-dcma"]').innerText({ timeout: 5000 }).catch(() => '');
    ok(/DCMA 14 BEFORE EXPORT · \d+ \/ \d+ SCORED CHECKS PASS/.test(dcmaLine), 'export dialog: pre-export DCMA 14 summary (' + dcmaLine.split('\n')[0] + ')');
    await pg.click('[data-testid="xer-roundtrip-run"]');
    ok(await pg.locator('[data-testid="roundtrip-ok"]').waitFor({ timeout: 5000 }).then(() => true, () => false), 'P6 XML: round-trip check in the dialog reads zero differences');
    const dx = pg.waitForEvent('download');
    await pg.click('[data-testid="xer-export-go"]:not([disabled])');
    const xml = await readDownload(await dx);
    const good = /<APIBusinessObjects/.test(xml) && /<Activity>/.test(xml);
    ok(good, 'version exported as P6 XML');
    await pg.setInputFiles('[data-testid="import-input"]', file);
    await pg.click('[data-testid="import-preview-confirm"]');
    await pg.waitForSelector('[data-testid="import-panel"]', { timeout: 60000 });
    const acts = ((await pg.locator('[data-testid="import-panel"]').innerText()).match(/ACTIVITIES\s+(\d+)/i) || [])[1];
    ok(+acts === rt.counts.activities, 're-import shows the same ' + acts + ' activities');
  },

  // T-30-12: two versions differing in one duration → grouped change list, exports, self-compare, nothing else moves
  async compare(pg, ok) {
    await demoVersions(pg, 1);
    await editDuration(pg, 'J2', 12);
    await createProjectUpdate(pg, 2);
    const before = { store: await storeSnap(pg), projects: await projectsSnap(pg) };
    await sub(pg, 'Forensics', 'compare');
    const fx = pg.locator('[data-testid="fx-compare"]');
    await fx.waitFor();
    await fx.locator('select[aria-label="Base"]').selectOption('0');
    await fx.locator('select[aria-label="Compare"]').selectOption('1');
    await runIfEnabled(pg, '[data-testid="fx-compare-run"]'); // enabled only when the pick changed
    const t = await fx.innerText();
    const total = +(t.match(/(\d+) changes/) || [])[1], inputs = +(t.match(/Inputs\s+(\d+)/) || [])[1], outputs = +(t.match(/Outputs\s+(\d+)/) || [])[1];
    ok(total > 0 && new RegExp('All changes\\s+' + total).test(t), 'summary shows ' + total + ' changes');
    ok(inputs === 1 && inputs + outputs === total, 'group counts add up: Inputs ' + inputs + ' + Outputs ' + outputs);
    ok(/Original duration\s+8 d\s+12 d/.test(t), 'the edited duration reads 8 d → 12 d');
    // .csv, .md and Print live in the Export menu since the Compare redesign
    await pg.click('[data-testid="fx-compare-export"] summary');
    const [md] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="fx-compare-md"]')]);
    const mdTxt = await readDownload(md);
    ok(/Update 1/.test(mdTxt) && /Update 2/.test(mdTxt) && mdTxt.includes('J2'), 'Markdown report names both revisions and the rows');
    await pg.click('[data-testid="fx-compare-export"] summary');
    const [csv] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="fx-compare-csv"]')]);
    const csvRows = (await readDownload(csv)).trim().split('\n').filter(l => !l.startsWith('#') && /J\d+/.test(l)).length; // the first line is the project stamp
    ok(csvRows === total, 'CSV carries the same ' + csvRows + ' rows');
    await fx.locator('select[aria-label="Compare"]').selectOption('0');
    await runIfEnabled(pg, '[data-testid="fx-compare-run"]');
    const identical = fx.getByText('No differences between these revisions.', { exact: true });
    await identical.waitFor();
    ok(await identical.isVisible() && await fx.getByRole('table', { name: 'Change register' }).locator('tbody tr').count() === 0, 'a revision against itself: no differences');
    ok(await storeSnap(pg) === before.store, 'saved versions unchanged');
    ok(await projectsSnap(pg) === before.projects, 'Projects tab unchanged');
    const { engineDiffOutsideFloatFix } = await import('./engineGuard.mjs'); // HEAD vs working tree, apart from the sanctioned float lines
    ok(engineDiffOutsideFloatFix() === '', 'engine file unchanged');
  },

  // T-40-11: crash run on the Riverside demo (costed) and on DEMO-J30 (no cost data)
  async crash(pg, ok) {
    const csv0 = await scheduleCsv(pg);
    await sub(pg, 'Time–Cost', 'crash');
    const rows = pg.locator('[data-testid="tc-log-row"]');
    await rows.first().waitFor();
    const steps = (await rows.allInnerTexts()).map(t => ({ t, wd: +(t.match(/(\d+) wd/) || [])[1], total: +t.trim().split(/\s+/).pop() }));
    ok(steps.length >= 2 && steps.every(s => s.wd > 0 && s.total > 0), steps.length + ' crash steps with finish and total cost');
    ok(steps.every((s, i) => !i || s.wd <= steps[i - 1].wd), 'finish never gets later from one step to the next');
    const tags = await pg.locator('[data-testid="tc-step-tags"]').allInnerTexts(), marked = (re) => { const t = tags.find(x => re.test(x)); return t && steps.find(s => parseInt(s.t, 10) === +t.match(/step (\d+)/)[1]); }; // the marks sit under the log
    const lc = marked(/least cost/), ld = marked(/least duration/);
    ok(lc && lc.total === Math.min(...steps.map(s => s.total)), 'least-cost row has the lowest total (' + (lc && lc.total) + ')');
    ok(ld && ld.wd === Math.min(...steps.map(s => s.wd)), 'least-duration row has the earliest finish (' + (ld && ld.wd) + ' wd)');
    await pg.click('[data-testid="tc-full"]');
    ok(/[1-9]\d* applied/.test(await pg.locator('[data-testid="tc-crash"]').innerText()), 'Fully crash applies the steps in the analysis');
    ok(await scheduleCsv(pg) === csv0, 'the open schedule (CSV export of its dates) is unchanged by crashing');
    await demoVersions(pg, 1);
    await sub(pg, 'Time–Cost', 'crash');
    const t = await pg.locator('[data-testid="tc-crash"]').innerText();
    ok(await rows.count() === 0 && /No cost:/.test(t) && /0 projected/.test(t), 'no cost data: no steps and a plain reason');
  },

  // T-50-12: weather windows — empty state, hindcast import, simulate, Markdown report, propose, accept
  async weather(pg, ok) {
    await demoVersions(pg, 1);
    await sub(pg, 'Risk', 'weather');
    const W = pg.locator('[data-testid="risk-weather-windows"]');
    ok(/Import hindcast data \(CSV\) to simulate weather windows/.test(await W.innerText()) && !(await pg.isVisible('[data-testid="wx-delays"]')), 'empty state: import prompt and no downtime figures');
    await W.locator('input[placeholder="Activity ID"]').fill('J2');
    await W.locator('button:text-is("Add operation")').click();
    await pg.click('[data-testid="wx-empty"] button');
    await pg.setInputFiles('[data-testid="wx-import-dialog"] input[type=file]', { name: 'hindcast.csv', mimeType: 'text/csv', buffer: Buffer.from(hindcastCsv()) });
    await pg.waitForSelector('[data-testid="wx-import-preview"]');
    await pg.click('button:text-is("Use this hindcast")');
    const strip = pg.locator('[data-testid="wx-limit-row"] [data-testid="wx-strip"]');
    await strip.waitFor();
    const strip0 = await strip.innerText();
    ok(/2022-01-01 → 2023-12-31/.test(await W.innerText()) && (strip0.match(/\d+/g) || []).length === 12, 'hindcast imported: 12-month workability strip');
    const row = pg.locator('[data-testid="wx-delay-row"]').first(), row0 = await row.innerText();
    const [p50, p90] = (row0.match(/([\d.]+) d/g) || []).map(parseFloat);
    const delay = +((await row.locator('[data-testid="wx-delay-days"]').innerText()).match(/\d+/) || [])[0];
    ok(p50 > 0 && p90 >= p50 && delay === Math.ceil(p90), 'J2 in July: downtime P50 ' + p50 + ' d, P90 ' + p90 + ' d, delay ' + delay + ' d over a 0 d allowance');
    await pg.locator('[data-testid="wx-limit-row"] input[aria-label="J2 alpha"]').fill('0.5');
    await pg.locator('[data-testid="wx-limit-row"] input[aria-label="J2 alpha"]').press('Tab');
    await pg.waitForFunction(([sel, was]) => document.querySelector(sel).innerText !== was, ['[data-testid="wx-limit-row"] [data-testid="wx-strip"]', strip0], { timeout: 1000 }).catch(() => {});
    ok(await strip.innerText() !== strip0, 'a lower alpha updates the strip within a second');
    const [md] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="wx-report-md"]')]);
    const mdTxt = await readDownload(md);
    const d1 = ((await row.locator('[data-testid="wx-delay-days"]').innerText()).match(/\d+/) || [])[0];
    ok(/^(> .*\n\n)?# Weather windows report/.test(mdTxt) && /\*\*Revision:\*\* Update 1/.test(mdTxt) && mdTxt.includes('| J2 Job 2 | Jul |') && mdTxt.includes('| ' + d1 + ' d |'), 'Markdown report carries the revision and the J2 row (' + d1 + ' d) as on screen');
    const csv0 = await scheduleCsv(pg);
    await tab(pg, 'Risk');
    await pg.click('[data-testid="wx-propose"]');
    const proposal = pg.getByTestId('agent-proposal').filter({ hasText: /Add \d+ d weather lag before #J2/ }).last();
    await proposal.waitFor();
    ok(await scheduleCsv(pg) === csv0, 'Propose delay leaves the schedule as it was');
    const accept = proposal.getByTestId('agent-accept');
    if (!(await accept.count())) await proposal.locator('button[aria-expanded]').first().click();
    await accept.click();
    await pg.waitForTimeout(500);
    ok(await scheduleCsv(pg) !== csv0, 'after Accept the schedule carries the weather lag');
    ok(await pg.evaluate(() => /weather lag|J2/.test(localStorage['airl.updates.v1'] || '')), 'the Updates feed logs the change');
  },
};
// two years of 6-hourly Hs, rough in mid-year (July workability low), Tp 8 s
function hindcastCsv() {
  let s = 'time,hs,tp\n';
  const t0 = Date.UTC(2022, 0, 1);
  for (let h = 0; h < 2 * 365 * 24; h += 6) {
    const d = new Date(t0 + h * 3600e3), m = d.getUTCMonth();
    s += d.toISOString().slice(0, 16) + ',' + (0.6 + 1.2 * Math.max(0, Math.cos((m - 6) / 12 * 2 * Math.PI)) + 0.6 * Math.sin(h / 37)).toFixed(2) + ',8\n';
  }
  return s;
}
// T-24-12: Assurance > Quality runs the DCMA 14-point scheme; a threshold is kept per project version,
// a failing check drills to its activities and the Gantt, and the issue report matches the screen
const DCMA14 = ['Logic', 'Leads', 'Lags', 'Relationship types', 'Hard constraints', 'High float', 'Negative float', 'High duration', 'Invalid dates', 'Resources', 'Missed tasks', 'Critical path test', 'CPLI', 'BEI'];
const HF = 'input[aria-label="#6 High float limit"]';
async function quality(pg) { await sub(pg, 'Assurance', 'quality'); await pg.waitForSelector('[data-testid="dcma-14"]'); }
const dcmaRow = async (pg, no) => (await pg.locator('[data-testid="dcma-' + no + '"]').innerText()).split('\n').map(s => s.trim()).filter(Boolean);
async function setHighFloat(pg, v) { await pg.fill(HF, v + ' wd'); await pg.click('button:text-is("Save thresholds")'); await pg.waitForFunction(v => document.querySelector('[data-testid="dcma-6"]').innerText.includes('> ' + v + ' wd'), v); }
SECTIONS.dcma14 = async function (pg, ok) {
  await demoVersions(pg, 1);
  await quality(pg);
  const rows = [];
  for (let no = 1; no <= 14; no++) rows.push(await dcmaRow(pg, no));
  ok(rows.every((r, i) => +r[0] === i + 1 && r[1].startsWith(DCMA14[i])), '14 checks in order: ' + rows.map(r => r[1].split(' ·')[0]).join(', '));
  ok(rows.every(r => r.length === 9 && /^(PASS|WARN|FAIL|INFO|N\/C)$/i.test(r[8])), 'each check shows numerator, denominator, value, threshold, a GAO reference and a result badge (#10 is informational: INFO)');
  ok(!(await pg.locator('[data-testid="dcma-15"]').count()), 'no 15th check row');
  // a stricter High float limit on this version: row 6 fails and lists its activities
  await setHighFloat(pg, 2);
  const r6 = await dcmaRow(pg, 6);
  ok(/2 wd/.test(r6[1]) && /FAIL|WARN/i.test(r6[8]) && +r6[2] > 0, 'High float limit 2 wd: check 6 flags ' + r6[2] + ' of ' + r6[3] + ' (' + r6[8] + ')');
  await pg.reload(); await pg.waitForSelector('.gtop');
  await quality(pg);
  ok(await pg.inputValue(HF) === '2 wd' && (await dcmaRow(pg, 6)).join(' ') === r6.join(' '), 'the threshold and check 6 are the same after a reload');
  await pg.click('[data-testid="dcma-6"]');
  const drill = pg.locator('[data-testid="dcma-drill"] .tr:not(.h)');
  const first = (await drill.first().innerText()).split('\n').map(s => s.trim()).filter(Boolean);
  ok(await drill.count() > 0 && /^J\d+$/.test(first[0]) && first[1] && / wd$/.test(first[5] || ''), 'drill-down lists the activities with ID, name and failing value: ' + first.slice(0, 2).join(' ') + ' · ' + first[5]);
  await drill.first().locator('button').click();
  await pg.waitForSelector('[data-testid="gantt-focus-chip"]');
  ok((await pg.locator('[data-testid="gantt-focus-chip"]').innerText()).includes(first[0]), 'Gantt opens filtered to ' + first[0]);
  // issue report: project, version, data date, scheme, thresholds and the 14 rows as on screen
  await quality(pg);
  await pg.click('[data-testid="dcma-export-menu"] summary');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dcma-issue-report"]')]);
  const md = await readDownload(dl);
  const table = md.split('\n').filter(l => /^\| \d+ \|/.test(l));
  ok(/- Project: .+/.test(md) && /- Version: Update 1/.test(md) && /- Data date: \S+/.test(md) && /- Scheme: DCMA 14-point/.test(md) && /06 High float.*2 wd/.test(md), 'issue report holds project, version, data date, scheme and the thresholds used');
  ok(table.length === 14 && table[5].includes('| ' + r6[2] + ' | ' + r6[3] + ' | ' + r6[4] + ' |'), 'issue report has 14 rows and check 6 matches the screen (' + r6.slice(2, 5).join(' / ') + ')');
  // a newer version starts from the saved threshold; changing it leaves the older version as saved
  await createProjectUpdate(pg, 2);
  await quality(pg);
  await setHighFloat(pg, 3);
  await selectProjectUpdate(pg, 'Update 1');
  await quality(pg);
  ok(await pg.inputValue(HF) === '2 wd', 'Update 1 keeps the 2 wd it was saved with after Update 2 moved to 3 wd (' + await pg.inputValue(HF) + ')');
  // another project keeps the default
  await tab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-J120"]');
  await pg.click('button:text-is("Just open")');
  await quality(pg);
  ok(await pg.inputValue(HF) === '44 wd', 'another project keeps the default 44 wd (' + await pg.inputValue(HF) + ')');
};

// T-34-11: Forensics > TIA with two delay events in two windows, and an event before every update
SECTIONS.tia = async function (pg, ok) {
  await demoVersions(pg, 2);
  // Update 2 gets a data date 10 days later; two events with fragnets ahead of the finish J32, one per window
  await pg.evaluate(async () => {
    const { createStore } = await import('/src/projects/store.ts');
    const E = await import('/src/engine/engine.js');
    const s = createStore({ E, fetchText: async () => '' }), cid = s.session().cutoff_id;
    const k = 'airl.projects.v1.p.' + cid, pl = JSON.parse(localStorage[k]), p = JSON.parse(pl.project);
    p.dataDate = 10; pl.project = JSON.stringify(p); localStorage[k] = JSON.stringify(pl);
    const fragnet = { acts: [{ id: 'F-01', name: 'Redesign', dur: 20 }, { id: 'F-02', name: 'Rework', dur: 20 }], links: [{ from: 'F-01', to: 'F-02' }], ties: [{ from: 'J1', to: 'F-01' }, { from: 'F-02', to: 'J32' }], snet: null };
    for (const [id, date] of [['EV-B', '2024-07-26'], ['EV-A', '2024-07-16']])
      s.saveRecord(cid, 'tia-event', { id, title: 'Delay ' + id, date, source: '', tag: 'employer', via: '', fragnet }, { carry: true });
  });
  await pg.reload(); await pg.waitForSelector('.gtop');
  const before = { store: await storeSnap(pg), projects: await projectsSnap(pg) };
  await sub(pg, 'Forensics', 'tia');
  await pg.waitForSelector('[data-testid="fx-tia"]');
  const res = pg.locator('.t-res .r:not(.h)');
  await res.first().waitFor();
  const rows = (await res.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
  console.log('    ' + rows.join('\n    '));
  ok(rows.length === 2 && rows[0].includes('EV-A') && rows[1].includes('EV-B'), 'two events give two result rows in date order');
  ok(/Update 1/.test(rows[0]) && /Update 2/.test(rows[1]), 'each event is inserted into the update before it');
  ok(rows.every(r => /[+]\d+/.test(r)), 'each window shows a change to completion');
  await pg.click('[data-testid="fx-tia-insert"]');
  await pg.waitForTimeout(300);
  ok(await pg.locator('button:text-is("Discard")').isEnabled(), 'Insert & reschedule makes an impacted proposal');
  // event before every update: Insert disabled, the message names the fix
  await pg.click('button:text-is("＋ New event")');
  await pg.fill('input[aria-label="Event date"]', '2024-07-01');
  await pg.waitForSelector('[data-testid="fx-tia-no-update"]');
  ok(await pg.locator('[data-testid="fx-tia-no-update"]').innerText() === 'No update exists before this event. Save a version with an earlier data date first.', 'no update before 01/07/2024: the message says to save an earlier version');
  ok(await pg.locator('[data-testid="fx-tia-insert"]').isDisabled(), 'Insert & reschedule is disabled for that event');
  ok(await storeSnap(pg) === before.store && await projectsSnap(pg) === before.projects, 'saved versions and the Projects card are unchanged after the analysis');
};

// T-54-11: two saved Monte Carlo scenarios compared; the schedule and saved versions never move
async function runRisk(pg) {
  await pg.click('[data-testid="risk-run"]');
  await pg.waitForFunction(() => { const b = [...document.querySelectorAll('[data-testid="risk-scenarios"] button')].find(x => x.textContent === 'Save scenario'); return b && !b.disabled; }, null, { timeout: 60000 });
}
async function saveScen(pg, name) {
  await pg.fill('input[aria-label="Scenario name"]', name);
  await pg.click('[data-testid="risk-scenarios"] button:text-is("Save scenario")');
  await pg.waitForFunction(n => [...document.querySelectorAll('[data-testid="risk-scenario-table"] .tr b')].some(x => x.textContent === n), name);
}
SECTIONS.scenarios = async function (pg, ok) {
  await demoVersions(pg, 1);
  const before = { store: await storeSnap(pg), gantt: await ganttSnap(pg), csv: await scheduleCsv(pg) };
  await sub(pg, 'Risk', 'scenarios');
  await pg.waitForSelector('[data-testid="risk-scenarios"]');
  ok(await pg.locator('[data-testid="risk-no-scenarios"]').count() === 1, 'no saved scenarios: empty state (' + (await pg.locator('[data-testid="risk-no-scenarios"]').innerText()).slice(0, 60) + '…)');
  await runRisk(pg);
  await sub(pg, 'Risk', 'results');
  const tileP80 = await pg.locator('[data-testid="risk-tile-p80"]').innerText(), rowP80 = (await pg.locator('[data-testid="conf-P80"] td').nth(1).innerText()).trim();
  ok(tileP80.includes(rowP80), 'the P80 tile reads the confidence table row: ' + rowP80);
  const modeSwitch = pg.getByTestId('tornado-switch');
  await modeSwitch.waitFor();
  const modes = await Promise.all(['Time', 'Corr (r)', 'Swing (wd)', 'Cost'].map(name => modeSwitch.getByRole('radio', { name, exact: true }).isVisible()));
  ok(modes.every(Boolean) && await modeSwitch.getByRole('radio').count() === modes.length, 'Results carries the time, correlation, swing and cost tornado modes');
  await sub(pg, 'Risk', 'scenarios');
  await saveScen(pg, 'Run A');
  ok(await pg.locator('[data-testid="risk-scenarios-too-few"]').count() === 1, 'one scenario: "Select at least two scenarios to compare"');
  await runRisk(pg);
  await saveScen(pg, 'Run B');
  const rows = pg.locator('[data-testid="risk-scenario-table"] .tr');
  ok(await rows.count() === 2 && !(await pg.locator('[data-testid="risk-scenarios-too-few"]').count()), 'two scenarios listed, the too-few message gone');
  const r0 = (await rows.nth(0).innerText()).replace(/\s+/g, ' ');
  ok(/Update 1/.test(r0) && (r0.match(/\d{2}\/\d{2}/g) || []).length >= 4, 'each row shows the revision and P10/P50/P80/P90 dates: ' + r0.slice(0, 90));
  // one polyline per scenario, each in its own colour; the table row carries that colour swatch beside the name
  const strokes = await pg.locator('[data-testid="risk-scenario-curves"] svg polyline').evaluateAll(n => n.map(x => x.getAttribute('stroke')));
  const swatches = await rows.evaluateAll(n => n.map(r => getComputedStyle(r.querySelector('i')).backgroundColor + ' ' + r.querySelector('b').textContent));
  const rgb = h => 'rgb(' + [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ') + ')';
  ok(strokes.length === 2 && strokes[0] !== strokes[1] && swatches.every((s, i) => s.startsWith(rgb(strokes[i]))), 'the chart draws one curve per scenario, coloured as its legend swatch: ' + swatches.join(' · '));
  await pg.reload(); await pg.waitForSelector('.gtop');
  await sub(pg, 'Risk', 'scenarios');
  await pg.waitForSelector('[data-testid="risk-scenario-table"]');
  ok(await pg.locator('[data-testid="risk-scenario-table"] .tr').count() === 2, 'both scenarios are listed after a reload');
  ok(await storeSnap(pg) === before.store && await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv, 'saved versions, the Gantt and the schedule export are unchanged');
};

// T-36-12: the contract / EoT register (Forensics > EoT register): empty state, an award moves the current contract
// date, Level and DCMA leave the register alone, and it survives a reload and a Save version per version
const regOf = (pg) => pg.evaluate(async () => {
  const { createStore } = await import('/src/projects/store.ts');
  const E = await import('/src/engine/engine.js');
  const { readRegister } = await import('/src/analysis/forensics/eot.ts');
  const s = createStore({ E, fetchText: async () => '' });
  return JSON.stringify(readRegister(s, s.session().cutoff_id));
});
const untilReg = async (pg, s) => { for (let i = 0; i < 40 && !(await regOf(pg)).includes(s); i++) await pg.waitForTimeout(250); };
const eotPanel = async (pg) => { await sub(pg, 'Forensics', 'eot'); await pg.waitForSelector('[data-testid="fx-eot"]'); return pg.locator('[data-testid="fx-eot"]'); };
SECTIONS.contract = async function (pg, ok) {
  await demoVersions(pg, 1);
  let fx = await eotPanel(pg);
  ok(/No contract milestones yet/.test(await fx.innerText()), 'a project with no register says "No contract milestones yet"');
  // one milestone on the finish J32 with an in-time claim, awarded through the register form
  await pg.evaluate(async () => {
    const { createStore } = await import('/src/projects/store.ts');
    const E = await import('/src/engine/engine.js');
    const { writeRegister } = await import('/src/analysis/forensics/eot.ts');
    const s = createStore({ E, fetchText: async () => '' });
    writeRegister(s, s.session().cutoff_id, { calendar: { week: [true, true, true, true, true, false, false], off: [], on: [] }, milestones: [{ id: 'M010', name: 'Handover', act: 'J32', contract: '2024-09-02', ld: 'whole works', claims: [{ ev: 'EV-01', claimed: 12, awarded: null, notice: 'N-001', noticeDays: 5, limitDays: 28, status: '' }] }] });
  });
  await pg.reload(); await pg.waitForSelector('.gtop');
  fx = await eotPanel(pg);
  const row = async () => (await fx.locator('.t-eot .r:not(.h)').first().innerText()).replace(/\s+/g, ' ');
  const r0 = await row();
  ok(/M010 Handover/.test(r0) && /02\/09/.test(r0), 'the register lists M010 Handover with its contract date: ' + r0);
  await pg.fill('input[aria-label="EoT awarded"]', '10');
  await untilReg(pg, '"awarded":10');
  await fx.locator('.t-eot .r:not(.h)').first().getByText('→ 16/09/2024', { exact: true }).waitFor();
  const r1 = await row();
  ok(r1 !== r0 && /16\/09/.test(r1), 'an award of 10 moves the current contract date 10 working days on its own Mon-Fri calendar, to 16/09/2024: ' + r1);
  const reg = await regOf(pg);
  ok(/N-001/.test(reg) && /"limitDays":28/.test(reg), 'the register keeps the notice reference and time-bar limit');
  // Level and a DCMA run change no register value
  await tab(pg, 'Gantt');
  await pg.click('[data-testid="level-airl"]'); await pg.click('[data-testid="hdr-menu-level-now"]'); // the button opens the options; the first row runs Level
  await pg.waitForTimeout(1500);
  await tab(pg, 'Validation');
  await runChecks(pg);
  await pg.waitForSelector('[data-testid^="dcma-check-"]');
  ok(await regOf(pg) === reg, 'Level and Run checks leave the register unchanged');
  await pg.reload(); await pg.waitForSelector('.gtop');
  ok(await regOf(pg) === reg, 'the register is the same after a reload');
  // Save version: the new version carries the register; editing it leaves the older one as it was
  await createProjectUpdate(pg, 2);
  ok(await regOf(pg) === reg, 'Update 2 opens with the same milestone, award and notice');
  fx = await eotPanel(pg);
  await pg.fill('input[aria-label="EoT awarded"]', '5');
  await untilReg(pg, '"awarded":5');
  ok((await regOf(pg)).includes('"awarded":5'), 'Update 2 takes a new award of 5');
  await selectProjectUpdate(pg, 'Update 1');
  await pg.waitForTimeout(500);
  ok(await regOf(pg) === reg, 'Update 1 keeps its own register (award 10) after Update 2 changed to 5');
};

// T-46-11: uncertainty inputs (Risk > Inputs): typed entry, a template applied, an Excel file refused, kept on
// reload and Save version, and the schedule never moves
const unmodelled = async (pg) => +((await pg.locator('[data-testid="risk-unmodelled-count"]').innerText()).match(/\d+/) || [])[0];
async function riskInputs(pg) { await sub(pg, 'Risk', 'inputs'); await pg.waitForSelector('[data-testid="risk-input-grid"]'); }
const omlp = (pg, id) => Promise.all(['O', 'ML', 'P'].map(k => pg.inputValue('input[aria-label="' + id + ' ' + k + '"]')));
SECTIONS.uncertainty = async function (pg, ok) {
  await demoVersions(pg, 1);
  const before = { gantt: await ganttSnap(pg), csv: await scheduleCsv(pg), store: await storeSnap(pg) };
  await riskInputs(pg);
  await pg.setViewportSize({ width: 1600, height: 900 }); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => [...document.querySelectorAll('.ui-seg__scroller')].every(s => s.scrollWidth <= s.clientWidth + 1)), 'Risk Inputs at 1600: no segmented row hides an option');
  ok(await pg.locator('[data-testid="risk-template-list"] button:visible').count() === 5, 'Risk Inputs: all five templates show');
  await pg.setViewportSize({ width: 1500, height: 900 });
  const n0 = await unmodelled(pg);
  const d2 = (await pg.locator('[data-testid="risk-input-grid"] tr:has(b:text-is("J2")) td:nth-child(3)').innerText()).trim();
  await pg.fill('input[aria-label="J2 O"]', String(Math.max(1, d2 - 1)));
  await pg.fill('input[aria-label="J2 ML"]', d2);
  await pg.fill('input[aria-label="J2 P"]', String(+d2 + 3));
  await pg.click('[data-testid="risk-inputs-save"]');
  ok(n0 > 1 && await unmodelled(pg) === n0 - 1, 'typing O/ML/P for J2 takes one activity off the deterministic count (' + n0 + ' → ' + await unmodelled(pg) + ')');
  // template for every live activity, accepted and saved: nothing left deterministic, J2 keeps its typed values
  await pg.click('[data-testid="risk-templates"] button:text-is("Propose")');
  await pg.click('[data-testid="risk-templates"] button:text-is("Accept proposal")');
  await pg.click('[data-testid="risk-inputs-save"]');
  const j2 = await omlp(pg, 'J2');
  ok(await unmodelled(pg) === 0 && j2.join() === [Math.max(1, d2 - 1), d2, +d2 + 3].join(), 'template applied: 0 deterministic, J2 keeps ' + j2.join('/'));
  // an Excel workbook is refused and changes nothing
  await pg.locator('[data-testid="risk-prerun"] input[type=file]').setInputFiles({ name: 'ranges.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('PK\x03\x04 not a csv') });
  await pg.waitForSelector('[data-testid="toast"]:has-text("Not a readable Excel workbook")');
  ok(await pg.locator('[data-testid="risk-inputs-save"]').isDisabled() && (await omlp(pg, 'J2')).join() === j2.join(), 'a broken .xlsx file is refused with a message and leaves the inputs as saved');
  await pg.reload(); await pg.waitForSelector('.gtop');
  await riskInputs(pg);
  ok(await unmodelled(pg) === 0 && (await omlp(pg, 'J2')).join() === j2.join(), 'after a reload the ranges reopen with the same values');
  ok(await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv && await storeSnap(pg) === before.store, 'the Gantt, the schedule export and the saved version are unchanged by the ranges');
  await createProjectUpdate(pg, 2);
  await riskInputs(pg);
  ok(await unmodelled(pg) === 0 && (await omlp(pg, 'J2')).join() === j2.join(), 'Update 2 opens with the same ranges');
};

// T-29-11: Assurance > Ribbon on the construction demo: metric rows by WBS columns, axis switch, cell drill-down
// to the Gantt, the one-version message on the Revision axis, and the schedule left alone
const ribbonTotals = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-testid="ribbon-screen"] .tr[data-testid^="ribbon-"]')].map(r => r.dataset.testid + '=' + r.lastElementChild.innerText.trim()).join(' '));
async function openDemo(pg, code) {
  await tab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-' + code + '"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
}
// Network, Diagram style (NetworkAON / NetworkAOA boards): fixed 128×50 cards on a wd axis, numbered event circles, floating card.
SECTIONS.networkdiagram = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  await wide(pg);
  const before = { store: await storeSnap(pg), gantt: await ganttSnap(pg) };
  await sub(pg, 'Time–Cost', 'network');
  await pg.waitForSelector('[data-testid="tc-aon"] [data-node]');
  const svg = pg.locator('[data-testid="tc-aon"]');
  ok(await svg.getAttribute('data-style') === 'diagram' && await pg.locator('[data-testid="tc-style-diagram"][aria-pressed="true"]').count() === 1, 'Diagram is the default style, the toggle shows it pressed');
  const cards = await svg.locator('[data-node]').evaluateAll(gs => gs.map(g => { const r = g.querySelector('rect'), t = [...g.querySelectorAll('text')].map(x => x.textContent); return { id: g.getAttribute('data-node'), x: +r.getAttribute('x'), y: +r.getAttribute('y'), w: +r.getAttribute('width'), h: +r.getAttribute('height'), stroke: r.getAttribute('stroke'), l1: t[0], l2: t[1] }; }));
  ok(cards.length >= 20 && cards.every(c => c.w === 128 && c.h === 50), 'every activity is a 128 × 50 card (' + cards.length + ')');
  ok(cards.every(c => /^\S+ · \d+ wd · TF -?\d+$/.test(c.l1) && c.l2 && c.l2.length <= 17), 'card line 1 reads "ID · dur wd · TF n", line 2 the name (≤ 17 characters): ' + cards[0].l1 + ' / ' + cards[0].l2);
  const overlap = cards.some((a, i) => cards.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
  ok(!overlap, 'no two cards overlap');
  ok(cards.some(c => c.stroke === '#C2410C') && cards.some(c => c.stroke === '#A3A3A3'), 'critical cards have a red outline, the others a grey one');
  const axis = (await svg.locator('[data-testid="tc-date-axis"] text').allTextContents());
  ok(axis.length > 3 && axis.every(t => /^wd \d+$/.test(t)), 'the axis counts working days: ' + axis.slice(0, 4).join(', '));
  ok(await pg.locator('[data-testid="tc-net-note"]').innerText().then(t => /Boxes sit on the date axis/.test(t) && /Red = critical/.test(t)), 'the board note sits under the drawing');
  ok(await pg.locator('[data-testid="tc-net-sel"]').count() === 0, 'nothing selected: no floating card');
  // select a card → floating card with the board rows
  const id = cards.find(c => c.stroke === '#C2410C').id;
  await svg.locator('[data-node="' + id + '"]').dispatchEvent('click');
  const card = (await pg.locator('[data-testid="tc-net-sel"]').innerText()).replace(/\s+/g, ' ');
  ok(new RegExp('^' + id + ' .* (CRITICAL )?START \\d\\d/\\d\\d/\\d{4} FINISH \\d\\d/\\d\\d/\\d{4} TOTAL FLOAT -?\\d+ wd.* CREW .* PREDECESSORS .* SUCCESSORS .*Show in Gantt').test(card), 'floating card of ' + id + ': ' + card.slice(0, 150));
  ok(await svg.locator('[data-node="' + id + '"] rect').first().getAttribute('stroke-width') === '3', 'the selected card is outlined 3 px');
  // AOA: circles r=16, "ID · dur" arrows, dashed dummies, same selection, same card
  await pg.click('[data-testid="tc-mode-aoa"]');
  await pg.waitForSelector('[data-testid="tc-aoa"]');
  const aoa = pg.locator('[data-testid="tc-aoa"]');
  const circles = await aoa.locator('circle').evaluateAll(cs => cs.map(c => c.getAttribute('r')));
  const labels = await aoa.locator('[data-arrow] text').allTextContents();
  ok(circles.length > 5 && circles.every(r => r === '16') && labels.length === cards.length && labels.every(t => /^\S+ · \d+$/.test(t)), 'AOA: ' + circles.length + ' event circles (r 16), one "ID · dur" arrow per activity (' + labels.slice(0, 3).join(', ') + ')');
  ok(await aoa.locator('[data-dummy]').count() > 0 && await aoa.locator('[data-dummy]').evaluateAll(l => l.every(e => e.getAttribute('stroke-dasharray') === '6 5')), 'dummies are dashed 6 5');
  ok(await aoa.locator('[data-arrow="' + id + '"] line').nth(1).getAttribute('stroke-width') === '4' && /^\S+/.test(await pg.locator('[data-testid="tc-net-sel"]').innerText()) && (await pg.locator('[data-testid="tc-net-sel"]').innerText()).startsWith(id), 'AOA keeps ' + id + ' selected (4 px arrow, same floating card)');
  ok(/numbered circles are events/i.test(await pg.locator('[data-testid="tc-net-note"]').innerText()) && (await pg.locator('[data-testid="tc-net-note"]').innerText()).includes('(' + id + ')'), 'the AOA note names the selected activity');
  // zoom scales the whole drawing; Fit fits it
  const w0 = +(await aoa.getAttribute('width'));
  await pg.click('[data-testid="tc-zoom-in"]');
  const w1 = +(await pg.locator('[data-testid="tc-aoa"]').getAttribute('width'));
  ok(Math.abs(w1 / w0 - 1.25) < 0.02, 'zoom in scales the drawing 1.25× (' + w0 + ' → ' + w1 + ')');
  await pg.click('[data-testid="tc-zoom-fit"]');
  const box = await pg.locator('[data-testid="tc-aoa"]').locator('xpath=..').evaluate(e => e.clientWidth);
  ok(+(await pg.locator('[data-testid="tc-aoa"]').getAttribute('width')) <= box, 'Fit makes the drawing fit the panel width');
  // Time-scaled keeps working, is remembered after a reload, and the Selected strip comes back
  await pg.click('[data-testid="tc-style-timeline"]');
  await pg.click('[data-testid="tc-mode-aon"]');
  await pg.waitForSelector('[data-testid="tc-aon"]:not([data-style])');
  ok(await pg.locator('[data-testid="tc-net-sel"]').count() === 1 && await pg.locator('[data-testid="tc-net-card-id"]').count() === 0, 'Time-scaled: the Selected strip replaces the floating card');
  await pg.reload(); await pg.waitForSelector('.gtop');
  await wide(pg); // a reload brings the default docks back; the snapshot below is compared with the one taken in the same layout
  await sub(pg, 'Time–Cost', 'network');
  await pg.waitForSelector('[data-testid="tc-aon"]');
  ok(await pg.locator('[data-testid="tc-style-timeline"][aria-pressed="true"]').count() === 1 && await pg.locator('[data-testid="tc-aon"][data-style="diagram"]').count() === 0, 'the style choice is remembered after a reload');
  await pg.click('[data-testid="tc-style-diagram"]');
  await pg.waitForSelector('[data-testid="tc-aon"][data-style="diagram"]');
  ok(await storeSnap(pg) === before.store && await ganttSnap(pg) === before.gantt, 'the saved version and the Gantt are unchanged by the view');
};
// Ribbon, Side layout (RibbonAxes board): failing activities right of the grid, no score row, "Time period" axis.
SECTIONS.ribbonside = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  await wide(pg);
  await sub(pg, 'Assurance', 'ribbon');
  await pg.waitForSelector('[data-testid="ribbon-screen"]');
  const R = pg.locator('[data-testid="ribbon-screen"]');
  ok(await R.getAttribute('data-layout') === 'side' && await pg.locator('[data-testid="ribbon-layout-side"][aria-pressed="true"]').count() === 1, 'Simple (side panel) is the default layout');
  const g = await R.locator('.panel').first().boundingBox(), c = await pg.locator('[data-testid="ribbon-cell"]').boundingBox();
  ok(c.x >= g.x + g.width && Math.abs(c.width - 430) < 3, 'the failing-activities panel sits right of the grid, 430 px wide (' + Math.round(c.width) + ')');
  ok(/Time period/.test(await R.locator('.seg').first().innerText()) && !/RIBBON SCORE/i.test(await R.innerText()), 'axis reads WBS | Time period | Revision, and the score row is left to the Below layout');
  await R.locator('[data-testid="ribbon-LG3"] .chip').nth(4).click();
  const cell = pg.locator('[data-testid="ribbon-cell"]');
  const t = (await cell.innerText()).replace(/\s+/g, ' ');
  const rows = await cell.locator('[data-testid="ribbon-cell-row"]').count();
  ok(/FAILING ACTIVITIES/i.test(t) && rows >= 1 && /Click an activity to select it on the Gantt tab/.test(t) && /Colour against each metric/.test(t) && await cell.locator('[data-testid="ribbon-cell-row"] .chip').first().innerText().then(x => /^FL /.test(x)), 'a cell opens its activities: ' + rows + ' rows with ID, name, value, FL chip and Select in Gantt');
  await cell.locator('button:text-is("Select in Gantt ›")').first().click();
  await pg.waitForSelector('[data-testid="gantt-focus-chip"]');
  ok(true, 'Select in Gantt opens the activity on the Gantt');
  await sub(pg, 'Assurance', 'ribbon');
  await pg.click('[data-testid="ribbon-cell-close"]').catch(() => {});
  ok(/No cell fails|Click any cell/.test(await pg.locator('[data-testid="ribbon-cell"]').innerText()), 'the × closes the panel');
  await pg.click('[data-testid="ribbon-layout-below"]');
  ok(await R.getAttribute('data-layout') === 'below' && /RIBBON SCORE/i.test(await R.innerText()), 'Below brings back the score row and the lower panels');
  await pg.reload(); await pg.waitForSelector('.gtop');
  await sub(pg, 'Assurance', 'ribbon');
  await pg.waitForSelector('[data-testid="ribbon-screen"]');
  ok(await pg.locator('[data-testid="ribbon-screen"]').getAttribute('data-layout') === 'below', 'the layout choice is remembered after a reload');
  await pg.click('[data-testid="ribbon-layout-side"]');
};
// Portfolio, Dashboard view (PortfolioBoard): five tiles, one row per project, Reading the row; Full keeps the gate.
SECTIONS.portfoliodash = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  const project = await pg.getByTestId('switcher-name').innerText();
  await sub(pg, 'Projects', 'portfolio');
  await pg.waitForSelector('[data-testid="portfolio-dash"]');
  ok(await pg.locator('[data-testid="pf-view-dashboard"][aria-pressed="true"]').count() === 1, 'Dashboard is the default Portfolio view');
  const tiles = (await pg.locator('[data-testid="portfolio-tiles"] .kpi').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim());
  ok(tiles.length === 5 && /^PROJECTS \d/.test(tiles[0]) && /^AVERAGE HEALTH/.test(tiles[1]) && /^WORST SLIP/.test(tiles[2]) && /^LATEST P80/.test(tiles[3]) && /^TOTAL EXPOSURE/.test(tiles[4]), 'five tiles: ' + tiles.map(x => x.split(' ').slice(0, 2).join(' ')).join(' · '));
  const head = (await pg.locator('[data-testid="portfolio-dash"]').innerText()).replace(/\s+/g, ' ');
  ok(/LATEST VERSION/.test(head) && /NEXT MILESTONE/.test(head) && /READING THE ROW/.test(head) && /Riverside Depot/.test(head) && /Update 1/.test(head), 'table columns, the project row and Reading the row');
  ok(await pg.locator('[data-testid="portfolio-row"]').count() === 1 && /No simulation/.test(await pg.locator('[data-testid="portfolio-row"]').innerText()), 'a project without a simulation says so (no zero)');
  ok(await pg.locator('[data-testid="edit-gates"]').count() === 0, 'the submittal gate is not on the dashboard');
  await pg.click('[data-testid="pd-open-gate"]');
  await pg.waitForSelector('[data-testid="portfolio"] [data-testid="edit-gates"]');
  ok(await pg.locator('[data-testid="pf-view-full"][aria-pressed="true"]').count() === 1, 'the link under Reading the row opens the Full view with the gate');
  await pg.reload(); await pg.waitForSelector('.gtop');
  await sub(pg, 'Projects', 'portfolio');
  await pg.waitForSelector('[data-testid="portfolio"]');
  ok(true, 'the view choice is remembered after a reload');
  await pg.click('[data-testid="pf-view-dashboard"]');
  await pg.waitForSelector('[data-testid="portfolio-dash"]');
  await pg.locator('[data-testid="portfolio-row"]').first().click();
  const gantt = pg.locator('[data-screen="F07"] [data-aid="A1"]').first();
  await gantt.waitFor();
  ok(await gantt.isVisible() && await pg.getByTestId('switcher-name').innerText() === project, 'a row opens Riverside Depot on the Gantt tab');
};
SECTIONS.ribbon = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  const before = { gantt: await ganttSnap(pg), csv: await scheduleCsv(pg) };
  await sub(pg, 'Assurance', 'ribbon');
  await ribbonBelow(pg);
  await pg.waitForSelector('[data-testid="ribbon-screen"]');
  const R = pg.locator('[data-testid="ribbon-screen"]');
  const rows = R.locator('.tr[data-testid^="ribbon-"]');
  const heads = async () => R.locator('[data-testid^="ribbon-sort-"]:not([data-testid="ribbon-sort-code"]):not([data-testid="ribbon-sort-total"])').allInnerTexts();
  const wbs = await heads();
  ok(await rows.count() >= 10 && wbs.length === 6 && /^1\.1 /.test(wbs[0]), 'WBS axis: ' + await rows.count() + ' metric rows × ' + wbs.length + ' WBS columns (' + wbs.map(h => h.split('\n')[0]).join(', ') + ')');
  const chips = await R.locator('.tr[data-testid^="ribbon-"] .chip').evaluateAll(n => n.map(x => x.className));
  ok(chips.some(c => / p$/.test(c)) && chips.some(c => / [wf]$/.test(c)), 'cells are coloured against their threshold (pass and warn or fail chips present)');
  const t0 = await ribbonTotals(pg);
  const at = Date.now();
  await R.locator('.seg button:text-is("Period")').click();
  await pg.waitForFunction(() => /period/i.test((document.querySelector('[data-testid="ribbon-sort-code"]') || {}).textContent));
  const ms = Date.now() - at, per = await heads();
  ok(ms < 2000 && per.length > 1 && /20\d\d/.test(per[0]), 'Period axis redraws in ' + ms + ' ms with ' + per.length + ' month columns');
  ok(await ribbonTotals(pg) === t0, 'the Project column totals are the same on the WBS and Period axes');
  await R.locator('.seg button:text-is("Revision")').click();
  await pg.waitForSelector('[data-testid="ribbon-one-version"]');
  ok(/only one saved version/.test(await pg.locator('[data-testid="ribbon-one-version"]').innerText()), 'one saved version: the Revision axis says why it cannot compare');
  await R.locator('.seg button:text-is("WBS")').click();
  // LG3 Lags (DCMA #3, the default set since AUD2) fails in 1.5 Internals & MEP: the cell lists A25 and A27, a click on A25 opens it on the Gantt
  await pg.locator('[data-testid="ribbon-LG3"] .chip').nth(4).click();
  const cell = pg.locator('[data-testid="ribbon-cell"]');
  const ids = await cell.locator('.tr.click > span:first-child').allInnerTexts();
  ok(/LG3 Lags × 1\.5/.test(await cell.innerText()) && ids.includes('A25'), 'LG3 × 1.5 lists its failing activities: ' + ids.join(', '));
  await cell.locator('.tr.click:has-text("A25")').first().click();
  await pg.waitForSelector('[data-testid="gantt-focus-chip"]');
  ok(/A25 · 1 activities/.test(await pg.locator('[data-testid="gantt-focus-chip"]').innerText()), 'clicking A25 opens the Gantt on A25');
  await pg.click('[data-testid="gantt-focus-chip"]');
  ok(await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv, 'the Gantt and the schedule export are unchanged by the Ribbon');
  // a second version fills the Revision axis
  await createProjectUpdate(pg, 2);
  await sub(pg, 'Assurance', 'ribbon');
  await ribbonBelow(pg);
  await R.locator('.seg button:text-is("Revision")').click();
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="ribbon-sort-"]').length === 4);
  ok(!(await pg.locator('[data-testid="ribbon-one-version"]').count()) && (await heads()).join().includes('Update 2'), 'after Save version (opened earlier) the Revision axis shows Update 1 and Update 2, no message');
};

// T-31-11: Forensics > Compare milestone history on DEMO-RIV: the one-version message, a 5 wd slip on the critical
// A27 shown on A30 Handover and in the largest movements, the snapshot matrix per field, and nothing stored moves
SECTIONS.history = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  await sub(pg, 'Forensics', 'compare');
  await pg.waitForSelector('[data-testid="fx-hist-one"]');
  ok(/Save at least two versions to compare milestone history/.test(await pg.locator('[data-testid="fx-hist-one"]').innerText()) && await pg.locator('[data-testid="fx-hist-one"] button').count() === 1, 'one version: "Save at least two versions to compare milestone history" with a Projects link');
  await createProjectUpdate(pg, 2);
  await tab(pg, 'Data');
  const dur = pg.locator('[data-testid="pred-A27"]').locator('xpath=ancestor::*[count(.//input)>=3][1]').locator('input').nth(1);
  const d0 = +(await dur.inputValue());
  await editDuration(pg, 'A27', d0 + 5);
  await pg.waitForTimeout(800);
  const before = { store: await storeSnap(pg), gantt: await ganttSnap(pg), csv: await scheduleCsv(pg) };
  await sub(pg, 'Forensics', 'compare');
  const hist = pg.locator('[data-testid="fx-compare"] .panel:has(.lbl:text-is("Milestone history"))');
  await hist.locator('.r:has-text("A30"):has-text("+5")').first().waitFor();
  const head = (await hist.locator('.r.h').first().innerText()).replace(/\s+/g, ' ');
  const a30 = (await hist.locator('.r:has-text("A30")').first().innerText()).replace(/\s+/g, ' ');
  ok(/Update 1 Update 2/i.test(head) && /A30 Handover \d\d\/\d\d \d\d\/\d\d \+5/.test(a30), 'one column per version, A30 Handover finish per version and +5 wd: ' + a30);
  const mv = pg.locator('[data-testid="fx-compare"] .panel:has(.lbl:text-is("Largest finish movements"))');
  const mvRows = (await mv.locator('.r:not(.h)').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
  const up = await mv.locator('.r:not(.h) .num.up').count();
  ok(mvRows.some(t => /^A27 .*\+5/.test(t)) && up > 0, 'largest movements rank A27 at +5 wd, marked as a slip: ' + mvRows.slice(0, 3).join(' · '));
  await hist.locator('.seg button:text-is("Snapshot")').click();
  const fields = await pg.locator('[data-testid="fx-snap-field"] option').allInnerTexts();
  ok(fields.length >= 5, 'snapshot field selector offers ' + fields.join(', '));
  const counts = async () => (await pg.locator('[data-testid="fx-snap-counts"]').innerText()).replace(/\s+/g, ' ');
  const c1 = await counts();
  ok(/\d+ \d+$/.test(c1.trim()), 'the matrix carries a count per version: ' + c1);
  const opts = await pg.locator('[data-testid="fx-snap-field"] option').evaluateAll(o => o.map(x => x.value));
  await pg.selectOption('[data-testid="fx-snap-field"]', opts[opts.length - 1]);
  await pg.waitForTimeout(300);
  ok(/Snapshot matrix/i.test(await pg.locator('.panel:has([data-testid="fx-snap-field"]) .ph .lbl').first().innerText()) && await pg.locator('[data-testid="fx-snap-counts"]').count() === 1, 'picking ' + fields[fields.length - 1] + ' redraws the matrix (' + await counts() + ')');
  ok(await storeSnap(pg) === before.store, 'the saved versions are unchanged by the view');
  ok(await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv, 'the Gantt and the schedule export are unchanged');
};

// T-28-12: Assurance > Scorecard on every import format (DEMO-RIV exported to .xer, Spider .json, .xlsx and .sm and
// read back), on a stored version, and on unreadable files; one 1340px screen, repeatable, drill-down to the Gantt
const scoreOf = async (pg) => {
  await sub(pg, 'Assurance', 'scorecard');
  await pg.waitForSelector('[data-testid="composite"]');
  const S = pg.locator('[data-testid="scorecard-screen"]');
  const txt = (await S.innerText()).replace(/\s+/g, ' ');
  return { composite: await pg.locator('[data-testid="composite"]').innerText(), maturity: (txt.match(/maturity (L\d · [^·]+?) /i) || [])[1], txt };
};
const fitsScreen = (pg) => pg.evaluate(() => document.documentElement.scrollHeight <= innerHeight && !!document.querySelector('[data-testid="scorecard-screen"]'));
const malformedSchedules = [
  ['plan.pdf', '%PDF-1.4', /\.pdf/],
  ['bad.xer', 'ERMHDR\tx\n%T\tNOPE\n', /PROJECT/],
  ['empty.xer', 'ERMHDR\t19.12\n%T\tPROJECT\n%F\tproj_id\tproj_short_name\n%R\t1\tX\n%E\n', /no activities/],
];
const uploadMalformed = (pg, name, body) => pg.getByTestId('import-input').setInputFiles({
  name, mimeType: 'application/octet-stream', buffer: Buffer.from(body),
});
SECTIONS.scorecard = async function (pg, ok) {
  const fs = await import('node:fs');
  await pg.setViewportSize({ width: 1340, height: 900 });
  await openDemo(pg, 'DEMO-RIV');
  const csv0 = await scheduleCsv(pg);
  const stored = await scoreOf(pg);
  const again = await scoreOf(pg);
  ok(/^\d+\.\d$/.test(stored.composite) && +stored.composite <= 100 && stored.maturity && await fitsScreen(pg), 'stored version: composite ' + stored.composite + ', maturity ' + stored.maturity + ', fits 1340 × 900 with no vertical scroll');
  ok(again.txt === stored.txt, 'opening it twice shows identical numbers, headline and maturity');
  // a headline check lists its activities; one click opens that activity on the Gantt
  const acts = pg.locator('[data-testid="offending-act"]');
  let n = 0;
  for (const card of await pg.locator('[data-testid^="headline-"]').all()) { await card.click(); if ((n = await acts.count())) break; }
  if (n) {
    const id = (await acts.first().innerText()).split(/\s/)[0];
    await acts.first().click();
    await pg.waitForSelector('[data-testid="gantt-focus-chip"]');
    ok(new RegExp(id + ' · 1 activities').test(await pg.locator('[data-testid="gantt-focus-chip"]').innerText()), 'a headline check lists ' + n + ' activities; clicking ' + id + ' opens it on the Gantt');
    await pg.click('[data-testid="gantt-focus-chip"]');
  } else ok(await pg.locator('[data-testid="scorecard-offending"]').count() === 1, 'a headline check with no offenders opens an empty list');
  ok(await scheduleCsv(pg) === csv0, 'opening and closing the scorecard leaves the schedule export unchanged');
  // every import format, from the demo's own exports
  const files = {};
  for (const k of ['xer', 'spj', 'xlsx', 'sm']) {
    files[k] = fs.readFileSync(await (await exportDl(pg, k)).path());
  }
  for (const [k, name] of [['xer', 'riv.xer'], ['spj', 'riv.json'], ['xlsx', 'riv.xlsx'], ['sm', 'riv.sm']]) {
    await pg.setInputFiles('[data-testid="import-input"]', { name, mimeType: 'application/octet-stream', buffer: files[k] });
    await pg.click('[data-testid="import-preview-confirm"]');
    await pg.waitForSelector('[data-testid="import-panel"]', { timeout: 60000 });
    await pg.locator('[data-testid="import-panel"] button[title="Close"]').click();
    const a = await scoreOf(pg), b = await scoreOf(pg);
    ok(/^\d+\.\d$/.test(a.composite) && a.maturity && a.txt === b.txt && await fitsScreen(pg), name + ': composite ' + a.composite + ', maturity ' + a.maturity + ', same on a second open, one screen');
  }
  const previousScore = await scoreOf(pg);
  for (const [name, body, why] of malformedSchedules) {
    await uploadMalformed(pg, name, body);
    const failure = pg.getByTestId('import-error-view');
    await failure.waitFor();
    const t = await failure.innerText();
    ok(why.test(t) && await pg.getByTestId('import-try-another').isVisible(),
      name + ': identifies why the file failed and offers another import');
    await pg.getByTestId('import-panel-close').click();
    ok((await scoreOf(pg)).txt === previousScore.txt, name + ': the unreadable file never replaces the last valid score');
  }
};
SECTIONS.scorecardempty = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  await editStoredVersion(pg, 'P.activities = [];');
  for (const [name, body, why] of malformedSchedules) {
    await uploadMalformed(pg, name, body);
    await pg.getByTestId('import-panel-close').click();
    await sub(pg, 'Assurance', 'scorecard');
    const error = pg.getByTestId('scorecard-read-error');
    await error.waitFor();
    ok(why.test(await error.innerText()) && await error.getByRole('button', { name: 'Import another file', exact: true }).isVisible()
      && await pg.getByTestId('composite').count() === 0, name + ': Scorecard explains the error and offers another import without scoring the failed file');
  }
};

// T-47-11: Risk > Register on DEMO-RIV: empty state, add / edit / delete with every field, kept on reload, the 5×5
// map with its pre/post toggle and cell filter, proposals accepted or rejected, and the schedule never moves
const regRows = async (pg) => (await pg.locator('[data-testid="risk-register"] tr.click').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
async function addRisk(pg, vals) {
  await pg.getByTestId('risk-add-btn').click();
  const f = pg.locator('[data-testid="risk-editor"] input:not([type="checkbox"])');
  for (const [i, v] of vals.entries()) if (v != null) await f.nth(i).fill(String(v));
  await pg.click('[data-testid="risk-editor"] button:text-is("Save")');
  await pg.waitForSelector('[data-testid="risk-editor"]', { state: 'detached' });
}
SECTIONS.register = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  const before = { gantt: await ganttSnap(pg), csv: await scheduleCsv(pg) };
  await sub(pg, 'Risk', 'register');
  await pg.waitForSelector('[data-testid="risk-register-screen"]');
  const R = pg.locator('[data-testid="risk-register"]');
  const seeded = await R.getByTestId(/^risk-row-/).all();
  const seededIds = await Promise.all(seeded.map(row => row.getAttribute('data-testid')));
  for (const id of seededIds) {
    const row = R.getByTestId(id);
    await row.click();
    await pg.getByTestId('risk-editor').getByRole('button', { name: 'Remove', exact: true }).click();
    await row.waitFor({ state: 'detached' });
  }
  ok(/No accepted risks yet/.test(await R.innerText()) && await R.getByTestId('risk-add-btn').count() === 1, 'no risks: the empty-state message and an add button');
  // title, category, description, acts, prob, post, O, ML, P, cost, mitigation cost, owner, due, mitigation
  // (WP5 put category and description after the title; null leaves a field as it is)
  await addRisk(pg, ['Glazing delivery late', null, null, 'A20', 70, 30, 2, 5, 9, 1200, 300, 'Site PM', '15/10', 'Second supplier']);
  await addRisk(pg, ['Crane breakdown', null, null, 'A12', 10, 10, 1, 25, 30, 500, 0, 'Plant', '01/09', 'Standby crane']);
  let rows = await regRows(pg);
  ok(rows.length === 2 && /R-01 Glazing delivery late — A20 70→30% 2 \/ 5 \/ 9 .*Site PM 15\/10 Second supplier/.test(rows[0]), 'two risks added with every field: ' + rows[0]);
  // 5×5 map: each risk in its cell; Post moves R-01 to its mitigated probability; a cell click filters the register
  const H = pg.locator('[data-testid="risk-heatmap"]');
  const cellOfId = (id) => H.locator('div:has(> button[data-testid="risk-chip-' + id + '"])'); // WP5: the chip is a button that opens the risk
  const pre = await cellOfId('R-01').evaluate(e => [...e.parentNode.children].indexOf(e));
  await H.locator('.seg button').nth(1).click();
  const post = await cellOfId('R-01').evaluate(e => [...e.parentNode.children].indexOf(e));
  ok(pre !== post, 'Post mitigation moves R-01 to another probability row (cell ' + pre + ' → ' + post + ')');
  await H.locator('.seg button').nth(0).click();
  await cellOfId('R-02').click({ position: { x: 3, y: 3 } }); // the cell's corner: a click on the chip itself opens the editor
  rows = await regRows(pg);
  ok(rows.length === 1 && rows[0].startsWith('R-02'), 'clicking R-02\'s cell filters the register to it');
  await cellOfId('R-02').click({ position: { x: 3, y: 3 } });
  // edit, then reload: every value is kept
  await pg.locator('[data-testid="risk-register"] tr.click:has-text("R-01")').click();
  await pg.locator('[data-testid="risk-editor"] input:not([type="checkbox"])').nth(11).fill('Package manager');
  await pg.click('[data-testid="risk-editor"] button:text-is("Save")');
  const r1 = (await regRows(pg))[0];
  await pg.reload(); await pg.waitForSelector('.gtop');
  await sub(pg, 'Risk', 'register');
  await pg.waitForSelector('[data-testid="risk-register-screen"]');
  ok((await regRows(pg))[0] === r1 && /Package manager/.test(r1), 'an edit (owner) and every other value survive a reload: ' + r1);
  // proposals: Accept adds one, Reject only removes the suggestion
  const P = pg.locator('[data-testid="risk-proposed"]');
  const p0 = await P.locator('> div').count();
  const firstText = (await P.locator('> div').first().innerText()).replace(/\s+/g, ' ');
  await P.locator('> div').first().locator('button:text-is("Accept")').click();
  ok((await regRows(pg)).length === 3 && await P.locator('> div').count() === p0 - 1, 'Accept moves a proposal into the register: ' + firstText.slice(0, 60));
  await P.locator('> div').first().locator('button:text-is("Reject")').click();
  ok((await regRows(pg)).length === 3 && await P.locator('> div').count() === p0 - 2, 'Reject removes the suggestion and leaves the register at 3');
  // delete
  await pg.locator('[data-testid="risk-register"] tr.click:has-text("R-02")').click();
  await pg.click('[data-testid="risk-editor"] button:text-is("Remove")');
  rows = await regRows(pg);
  ok(rows.length === 2 && !rows.some(r => r.startsWith('R-02')), 'Remove deletes R-02');
  await pg.waitForSelector('[data-testid="toast"]', { state: 'detached', timeout: 10000 }).catch(() => {});
  ok(await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv, 'the Gantt and the schedule export are unchanged by the register');
};

// T-57-10: Projects > Portfolio submittal gate on DEMO-RIV: score the current revision, receive an .xer with no
// logic (hard stop → Return, listed first), export and copy the deficiencies, compare with the previous
// submission, keep the register over a reload, and refuse an unreadable file without a record
SECTIONS.submittal = async function (pg, ok) {
  await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDemo(pg, 'DEMO-RIV');
  const before = { gantt: await ganttSnap(pg), csv: await scheduleCsv(pg) };
  const xer = await readDownload(await exportDl(pg, 'xer'));
  let inPred = false;
  const noLogic = xer.split(/\r?\n/).filter(l => { if (l.startsWith('%T')) inPred = /TASKPRED/.test(l); return !(inPred && l.startsWith('%R')); }).join('\r\n');
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  const G = pg.locator('#pf-submittals');
  await G.waitFor();
  ok(/No submission scored yet/.test(await G.innerText()), 'no submission yet: the gate says so');
  const hist = async () => (await G.innerText()).replace(/\s+/g, ' ').split('DECIDING GATE ').pop();
  await G.locator('button:has-text("Score current")').click();
  await pg.waitForSelector('#pf-submittals [data-testid="deficiencies"]');
  const cats = await G.locator('[data-testid="category-score"]').allInnerTexts();
  ok(/score \d+/.test(await G.innerText()) && cats.length >= 3 && /Pass/.test(await hist()), 'Score current: an overall score, ' + cats.length + ' category scores (' + cats.join(', ') + ') and a Pass disposition');
  await G.locator('input[type=file]').setInputFiles({ name: 'riv-nologic.xer', mimeType: 'application/octet-stream', buffer: Buffer.from(noLogic) });
  await pg.waitForFunction(() => /riv-nologic/.test(document.querySelector('#pf-submittals').innerText));
  const g = (await G.innerText()).replace(/\s+/g, ' ');
  const score = +(g.match(/riv-nologic received .*? score (\d+)/) || [])[1];
  const first = G.locator('[data-testid="deficiencies"] [data-testid^="deficiency-group-"]').first();
  ok(/Return/.test(g) && score >= 70, 'the no-logic .xer is Rejected (Return) although it scores ' + score + ' (minimum 70)');
  ok((await first.getAttribute('data-testid')) === 'deficiency-group-hard' && /Hard stop\s*Missing predecessors/i.test(await first.innerText()), 'the failing hard stop is listed first with its Hard stop tag');
  ok(/Missing predecessors (A\d+ ){10}\+20 threshold ≤1 · measured 30/.test(g), 'each deficiency shows the metric, threshold, measured value and at most 10 activity ids: ' + (g.match(/Missing predecessors A.{0,90}/) || [''])[0]);
  const md = await readDownload((await Promise.all([pg.waitForEvent('download'), G.locator('button:has-text("Markdown")').click()]))[0]);
  ok(/Missing predecessors/.test(md) && /riv-nologic/.test(md), 'Markdown export carries the deficiency list (' + md.length + ' chars)');
  await G.locator('button:text-is("Copy")').click();
  const toast = await (await pg.waitForSelector('[data-testid="toast"]:has-text("copied")')).innerText();
  const clip = (await pg.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'); // the OS clipboard may store CRLF
  ok(/\d+/.test(toast) && toast.includes(String(clip.length)) && /Missing predecessors/.test(clip), 'Copy puts the list on the clipboard (' + clip.length + ' characters): ' + toast.split('\n')[0]);
  const cmp = (await pg.locator('[data-testid="submittal-compare"]').innerText()).replace(/\s+/g, ' ');
  ok(/Update 1 → riv-nologic/.test(cmp) && /Pass → Return/.test(cmp) && /Missing predecessors/.test(cmp), 'resubmission compare: ' + cmp.slice(0, 110));
  const h0 = await hist();
  await G.locator('input[type=file]').setInputFiles({ name: 'broken.xer', mimeType: 'application/octet-stream', buffer: Buffer.from('ERMHDR\tx\n%T\tNOPE\n') });
  await pg.waitForSelector('[data-testid="toast"]:has-text("broken.xer")');
  ok(await hist() === h0, 'an unreadable .xer shows "' + (await pg.locator('[data-testid="toast"]:has-text("broken.xer")').innerText()).split('\n')[0].slice(0, 60) + '" and adds no submittal');
  await pg.reload(); await pg.waitForSelector('.gtop');
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  await G.waitFor();
  ok(await hist() === h0, 'both submittals and their results are listed after a reload');
  await pg.waitForSelector('[data-testid="toast"]', { state: 'detached', timeout: 10000 }).catch(() => {});
  ok(await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv, 'the Gantt and the schedule export are unchanged');
};

// T-58-12: Projects > Portfolio progress collection on DEMO-RIV: open a round (one row per lead with its status),
// import a lead's return, and the Gantt, the schedule export and the version list stay as they were until Accept;
// unusable returns are refused with nothing staged; Accept saves the next version at the round's data date
SECTIONS.returns = async function (pg, ok) {
  const fs = await import('node:fs');
  await openDemo(pg, 'DEMO-RIV');
  const vers = () => readProjectUpdates(pg);
  const before = { gantt: await ganttSnap(pg), csv: await scheduleCsv(pg), vers: await vers() };
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  const P = pg.locator('#pf-progress');
  await P.locator('[data-testid="new-round"]').click();
  // the dialog proposes a data date relative to today: read it, the new version is labelled with it ("Wed 07-Oct-26")
  const dd = new Date(await P.locator('[data-testid="new-round-dialog"] input[type=date]').first().inputValue() + 'T00:00:00Z');
  const ddLabel = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[dd.getUTCDay()] + ' ' + String(dd.getUTCDate()).padStart(2, '0') + '-' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[dd.getUTCMonth()] + '-' + String(dd.getUTCFullYear()).slice(2);
  await P.locator('[data-testid="new-round-dialog"] button.primary').click();
  const leads = P.locator('[data-testid="round-lead"]');
  await leads.first().waitFor();
  await leads.first().locator('button:has-text("Mark sent")').click();
  await pg.waitForFunction(() => /Awaiting/.test((document.querySelector('#pf-progress [data-testid="round-lead"]') || {}).textContent));
  const st = async () => (await leads.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').match(/(Not sent|Awaiting|Returned|Accepted)/)[1]);
  const round = (await P.locator('[data-testid="progress-rounds"] button:has-text("returned")').first().innerText()).trim().split(' ')[0];
  let s = await st();
  ok(s.length === 6 && s[0] === 'Awaiting' && s.slice(1).every(x => x === 'Not sent'), 'a round for ' + round + ' lists 6 discipline leads: ' + s.join(', '));
  // the Set-up lead's return: A2 to 100 %, A3 to 10 %
  await leads.filter({ hasText: 'Set-up' }).click();
  const tpl = fs.readFileSync(await (await Promise.all([pg.waitForEvent('download'), P.locator('button:has-text("Return template")').click()]))[0].path(), 'utf8');
  const ret = tpl.replace(/^(A2,.*),0,,$/m, '$1,0,100,').replace(/^(A3,.*),0,,$/m, '$1,0,10,');
  const imp = async (name, text) => { await P.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) }); return (await (await pg.waitForSelector('[data-testid="toast"]:has-text("' + name + '")')).innerText()).split('\n')[0]; };
  await imp('setup-return.csv', ret);
  s = await st();
  const g = (await P.innerText()).replace(/\s+/g, ' ');
  ok(s[4] === 'Returned' && (await P.locator('[data-testid="round-proposed-banner"]').innerText()) === 'Proposed only — schedule unchanged', 'the return marks Set-up Returned and the round shows "Proposed only — schedule unchanged"');
  ok(/A2 Mobilise & site setup 0% 100% \+100/.test(g) && /A3 Site clearing 0% 10% \+10/.test(g) && await P.locator('[data-flagged="yes"]').count() === 1 && /A2/.test(await P.locator('[data-flagged="yes"]').innerText()), 'each proposal sits beside its current % with the variance, and only A2 (+100, over the flag threshold) is highlighted');
  // unusable returns: refused with a plain message, nothing staged
  const staged = g.match(/Accept (\d+)/)[1];
  const msgs = [
    await imp('other-project.csv', ret.replace('# project: DEMO-RIV', '# project: DEMO-J30')),
    await imp('other-round.csv', ret.replace(/# round: .*/, '# round: 2020-01-01')),
    await imp('packed.csv', 'PK\u0003\u0004junk'),
    await imp('unknown-ids.csv', 'Activity ID,Proposed %\nZZ1,50\n'),
  ];
  ok(msgs.every(m => /nothing was staged/.test(m)) && /DEMO-J30/.test(msgs[0]) && /round 2020-01-01/.test(msgs[1]) && /not a CSV/.test(msgs[2]) && /no activities/.test(msgs[3]), 'four unusable returns are refused: ' + msgs.map(m => m.replace(/;.*/, '')).join(' | '));
  ok((await P.innerText()).replace(/\s+/g, ' ').match(/Accept (\d+)/)[1] === staged, 'the refused files stage nothing (' + staged + ' proposals still staged)');
  await pg.waitForSelector('[data-testid="toast"]', { state: 'detached', timeout: 10000 }).catch(() => {});
  ok(await ganttSnap(pg) === before.gantt && await scheduleCsv(pg) === before.csv && JSON.stringify(await vers()) === JSON.stringify(before.vers), 'before Accept the Gantt, the schedule export and the version list (' + before.vers.join(', ') + ') are unchanged');
  // Accept: the next version at the round's data date, holding the accepted rows only
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  // each saved version's project, by storage key
  const saved = () => pg.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /^airl\.projects\.v1\.p\./.test(k)).map(k => [k, JSON.parse(JSON.parse(localStorage[k]).project).activities])));
  const s0 = await saved();
  await leads.filter({ hasText: 'Set-up' }).click();
  await P.locator('button.primary:has-text("Accept 2")').click();
  const after = await readProjectUpdates(pg, before.vers.length + 1);
  const s1 = await saved();
  const [oldKey] = Object.keys(s0), newKey = Object.keys(s1).find(k => !(k in s0));
  const changed = newKey ? s1[newKey].filter((a, i) => JSON.stringify(a) !== JSON.stringify(s1[oldKey][i])) : [];
  ok(after[0].startsWith('Update 2 · ' + ddLabel) && after[1] === before.vers[0] && JSON.stringify(s1[oldKey]) === JSON.stringify(s0[oldKey]), 'Accept adds "' + after[0] + '" at the round\'s data date; ' + after[1] + ' is stored unchanged');
  ok(changed.map(a => a.id + ' ' + a.status).join(', ') === 'A2 Complete, A3 Active', 'the new version holds only the accepted rows: ' + changed.map(a => a.id + ' ' + a.status).join(', '));
};

// the open schedule as the export menu's CSV (activity dates and durations)
async function scheduleCsv(pg) {
  await pg.click('[data-testid="export-toggle"]');
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="export-csv"]')]);
  return readDownload(d);
}
const runIfEnabled = async (pg, sel) => { if (await pg.locator(sel).isEnabled()) await pg.click(sel); };
// Data tab: set one activity's duration and re-solve
async function editDuration(pg, id, d) {
  await tab(pg, 'Data');
  await pg.locator('[data-testid="pred-' + id + '"]').locator('xpath=ancestor::*[count(.//input)>=3][1]').locator('input').nth(1).fill(String(d));
  await pg.click('button:has-text("Apply & re-solve")');
}
const readDownload = async (d) => (await import('node:fs')).readFileSync(await d.path(), 'utf8');
// one export-menu download; .xer of a saved version goes through the Export to P6 dialog (Download / Continue)
async function exportDl(pg, k) {
  await pg.click('[data-testid="export-toggle"]');
  const d = pg.waitForEvent('download');
  await pg.click('[data-testid="export-' + k + '"]');
  if (k === 'xer' && await pg.locator('[data-testid="xer-export-dialog"]').waitFor({ timeout: 3000 }).then(() => true, () => false)) await pg.click('[data-testid="xer-export-go"]:not([disabled])');
  return d;
}

// T-35-12: Forensics > Trend. Construction demo (7 revisions): one point per revision in date order, hover titles with
// version, data date and value, SPI(t) / BEI / CPLI tiles with arrows and amber / red bands, cost S-curve greyed out
// without cost loading; DEMO-RIV with one version: single-point S-curve and "Save another version to see trends"
const RED = 'bad', AMBER = 'warn'; // the tile's tone class on KpiTile
const trendTiles = (pg) => pg.locator('[data-testid^="fx-trend-tile-"]').evaluateAll(els => els.map(e => { const v = e.querySelector('.ui-kpi-v'); return { id: e.dataset.testid.slice(14), v: v.innerText, c: v.classList[1] }; }));
SECTIONS.trends = async function (pg, ok) {
  await sub(pg, 'Forensics', 'trend');
  await pg.waitForSelector('[data-testid="fx-trend-tiles"]');
  const spi = pg.locator('[data-testid="fx-trend-spi(t)"]');
  const axis = (await spi.locator('svg > text').allTextContents()).filter(t => /^r\d+$/.test(t));
  ok(axis.join(',') === 'r01,r02,r03,r04,r05,r06,r07', 'one point per revision in date order: ' + axis.join(','));
  const tips = await spi.locator('circle title').allTextContents();
  // the series is named with its method (SPI(t) ES÷AT) since the earned-schedule work package
  ok(tips.includes('rev 07 · 15/10 · SPI(t) ES÷AT 0.89') && tips.every(t => /^rev \d\d · \d\d\/\d\d · (SPI\(t\) ES÷AT|BEI) \d\.\d\d$/.test(t)), 'hover shows the version, its data date and the exact value: ' + tips[tips.length - 1]);
  let T = await trendTiles(pg);
  ok(T.map(t => t.id).join() === 'spit,bei,cpli' && T.every(t => /^\d\.\d\d [▲▼▬]$/.test(t.v)), 'SPI(t), BEI and CPLI tiles: two decimals and an arrow: ' + T.map(t => t.v).join(' | '));
  ok(T.every(t => t.c === RED), 'latest revision below 0.90 on all three: red');
  await pg.click('[data-testid="fx-trend"] .r.click:has-text("rev 03")');
  T = await trendTiles(pg);
  const by = Object.fromEntries(T.map(t => [t.id, t]));
  ok(by.spit.v === '0.94 ▼' && by.spit.c === AMBER, 'rev 03 SPI(t) 0.94, down on rev 02: amber (' + by.spit.c + ')');
  ok(by.bei.v === '0.83 ▼' && by.bei.c === RED, 'rev 03 BEI 0.83: red');
  ok(by.cpli.v === '1.05 ▼' && by.cpli.c !== RED && by.cpli.c !== AMBER, 'rev 03 CPLI 1.05: not flagged');
  const cost = pg.locator('[data-testid="fx-trend-scurve-mode"] button').nth(1);
  ok(await cost.isDisabled() && await pg.getAttribute('[data-testid="fx-trend-scurve-mode"]', 'title') === 'No cost loading in this project', 'cost S-curve greyed out: "No cost loading in this project"');
  // one version: a single-point S-curve and the message instead of empty trend charts
  await openDemo(pg, 'DEMO-RIV');
  await sub(pg, 'Forensics', 'trend');
  await pg.waitForSelector('[data-testid="fx-trend-one"]');
  ok(await pg.getByTestId('fx-trend-one').getByText('Save another version to see trends', { exact: true }).isVisible(), 'one version: "Save another version to see trends"');
  ok(await pg.locator('[data-testid="fx-trend-scurve"] circle').count() === 1 && !(await pg.locator('[data-testid="fx-trend-tiles"], [data-testid="fx-trend-spi(t)"]').count()), 'one version: a single-point S-curve and no trend charts or tiles');
  await createProjectUpdate(pg);
  await pg.waitForSelector('[data-testid="fx-trend-tiles"]');
  const tips2 = await pg.locator('[data-testid="fx-trend-scurve"] circle title').allTextContents();
  ok(tips2.length === 2 && /^Update 1 · DD \d\d\/\d\d/.test(tips2[0]) && /^Update 2 · DD \d\d\/\d\d/.test(tips2[1]), 'Save version redraws with both versions by name and data date: ' + tips2.join(' | '));
};

// T-43-12: Time–Cost > Network on DEMO-RIV: every activity drawn, links match the project's logic, critical in red
// matches the Dashboard's critical count, AON ⇄ AOA keeps scroll and selection, AOA arrows carry ID and duration,
// the side card (dates, TF, crew, preds, succs) links to the Gantt; a version with no activities or a loop
const netRed = (pg) => pg.locator('[data-testid="tc-aon"] [data-node]').evaluateAll(els => els.filter(g => [...g.querySelectorAll('rect, path')].some(e => e.getAttribute('stroke') === '#C2410C' || e.getAttribute('fill') === '#C2410C')).map(g => g.dataset.node).sort());
async function editStoredVersion(pg, edit) { // rewrite and reload the open stored version
  await pg.evaluate((src) => {
    const k = Object.keys(localStorage).find(x => /^airl\.projects\.v1\.p\./.test(x));
    const raw = JSON.parse(localStorage[k]), P = JSON.parse(raw.project);
    new Function('P', src)(P);
    raw.project = JSON.stringify(P); localStorage[k] = JSON.stringify(raw);
  }, edit);
  await pg.reload(); await pg.waitForSelector('.gtop');
}
async function storedVersion(pg, edit) {
  await editStoredVersion(pg, edit);
  await sub(pg, 'Time–Cost', 'network');
}
SECTIONS.network = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  await wide(pg);
  const store = await pg.evaluate(() => { const k = Object.keys(localStorage).find(x => /^airl\.projects\.v1\.p\./.test(x)); const P = JSON.parse(JSON.parse(localStorage[k]).project); return { n: P.activities.length, links: P.activities.reduce((s, a) => s + (a.preds || []).length, 0), lead: P.activities.some(a => (a.preds || []).some(p => p.lag < 0)) }; });
  const before = { store: await storeSnap(pg), gantt: await ganttSnap(pg) };
  await sub(pg, 'Time–Cost', 'network');
  await pg.waitForSelector('[data-testid="tc-aon"] [data-node]');
  await pg.click('[data-testid="tc-style-timeline"]'); // the checks below are about the time-scaled drawing; SECTIONS.networkdiagram covers the diagram style
  const nodes = await pg.locator('[data-testid="tc-aon"] [data-node]').count();
  const cap = await pg.locator('[data-testid="tc-network"] .ph .cap').first().innerText();
  ok(nodes === store.n && new RegExp(store.n + ' activities · ' + store.links + ' links').test(cap), 'every activity is a box (' + nodes + ') and the arrows match the project logic: ' + cap);
  ok(await pg.locator('[data-testid="tc-aon"] text:text-is("data date")').count() === 1 && (await pg.locator('[data-testid="tc-aon"] text').allTextContents()).filter(t => /^\d\d\/\d\d$/.test(t)).length > 3, 'boxes sit on a date axis with the data date marked');
  const red = await netRed(pg);
  await tab(pg, 'Dashboard');
  const crit = await pg.locator('.kpi:has-text("Critical"), [class*="kpi"]:has-text("CRITICAL")').first().innerText().catch(() => '');
  const nCrit = +((crit.match(/(\d+)\s*act/) || [])[1]);
  ok(red.length > 0 && red.length === nCrit, 'critical drawn in red: ' + red.length + ' activities, Dashboard critical ' + nCrit + ' act');
  // select, scroll, switch to AOA and back
  await sub(pg, 'Time–Cost', 'network');
  await pg.waitForSelector('[data-testid="tc-aon"] [data-node]');
  const id = red[Math.floor(red.length / 2)];
  await pg.locator('[data-testid="tc-aon"] [data-node="' + id + '"] rect, [data-testid="tc-aon"] [data-node="' + id + '"] path').first().dispatchEvent('click');
  const card = (await pg.locator('[data-testid="tc-net-sel"]').innerText()).replace(/\s+/g, ' ');
  ok(new RegExp(id + ' .*ES \\d\\d/\\d\\d/\\d{4} .* EF \\d\\d/\\d\\d/\\d{4} .*TF -?\\d+ d.*preds .* succs .* crew ').test(card) && /Show in Gantt/.test(card), 'side card of ' + id + ': ' + card.slice(0, 160));
  const box = pg.locator('[data-testid="tc-aon"]').locator('xpath=..');
  await box.evaluate(e => { e.scrollLeft = 150; });
  const sl = await box.evaluate(e => e.scrollLeft);
  await pg.click('[data-testid="tc-mode-aoa"]');
  await pg.waitForSelector('[data-testid="tc-aoa"]');
  const aoaBox = pg.locator('[data-testid="tc-aoa"]').locator('xpath=..');
  const circles = await pg.locator('[data-testid="tc-aoa"] circle + text').allTextContents();
  const labels = await pg.locator('[data-testid="tc-aoa"] [data-arrow] text').allTextContents();
  ok(circles.length > 1 && circles.every(t => /^\d+$/.test(t)) && labels.length === store.n && labels.every(t => /^\S+ \d+d/.test(t)), 'AOA: numbered event circles and one arrow per activity labelled with ID and duration (' + labels.slice(0, 3).join(', ') + ')');
  const dashed = await pg.locator('[data-testid="tc-aoa"] path[data-dummy]').evaluateAll(els => els.every(e => e.getAttribute('stroke-dasharray')));
  ok(dashed && await pg.locator('[data-testid="tc-aoa"] path[data-dummy]').count() > 0, 'dummies are dashed');
  ok(await aoaBox.evaluate(e => e.scrollLeft) === sl && (await pg.locator('[data-testid="tc-net-sel"]').innerText()).includes(id), 'AOA keeps the scroll position (' + sl + ') and the selected ' + id);
  await pg.click('[data-testid="tc-mode-aon"]');
  ok(await box.evaluate(e => e.scrollLeft) === sl && (await pg.locator('[data-testid="tc-net-sel"]').innerText()).includes(id), 'back to AON: same scroll and selection');
  await pg.click('[data-testid="tc-net-gantt"]');
  await pg.waitForSelector('[data-testid="gantt-focus-chip"]');
  ok(new RegExp(id).test(await pg.locator('[data-testid="gantt-focus-chip"]').innerText()), 'Show in Gantt opens ' + id + ' on the Gantt');
  await pg.click('[data-testid="gantt-focus-chip"]');
  // Show in Gantt scrolls to A24: the rows drawn now are a window of the same list, so every earlier line must still be there (focus cleared first)
  await pg.evaluate(() => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } })));
  ok(await storeSnap(pg) === before.store && await ganttHolds(pg, before.gantt), 'the saved version and the Gantt are unchanged by the view');
  // a logic loop: red banner naming it in order, the rest drawn
  await storedVersion(pg, "const a = P.activities.find(x => x.id === 'A5'), b = P.activities.find(x => (x.preds || []).some(p => p.id === 'A5')); a.preds = [...(a.preds || []), { id: b.id, type: 'FS', lag: 0 }];");
  await pg.waitForSelector('[data-testid="tc-net-loop"]');
  const loop = await pg.locator('[data-testid="tc-net-loop"]').innerText();
  ok(/^Logic loop: A5 .+ → .*A5 /.test(loop) && await pg.locator('[data-testid="tc-aon"] [data-node]').count() === store.n, 'loop: "' + loop.slice(0, 90) + '…", all ' + store.n + ' activities still drawn');
  // no activities: the message instead of an empty canvas
  await storedVersion(pg, 'P.activities = [];');
  await pg.waitForSelector('[data-testid="tc-net-empty"]');
  ok(await pg.locator('[data-testid="tc-net-empty"]').innerText() === 'No activities to draw. Open a project or add activities in the Data tab.' && !(await pg.locator('[data-testid="tc-aon"]').count()), 'no activities: "No activities to draw…" and no canvas');
};

// T-23-12: Validation > Logic integrity on a looped version: five guard rows, the score blocked, the loop named in order,
// names link to the Gantt, and removing the looping link in the Data tab clears the banner and scores again (no reload)
const guardRow = async (pg, g) => (await pg.locator('[data-testid="guard-' + g + '"]').innerText()).split(/[\n\t]+/).map(s => s.trim()).filter(Boolean);
SECTIONS.loopguard = async function (pg, ok) {
  // the shipped dataset on start and Riverside Depot: no loop, a numeric score
  for (const open of [null, 'DEMO-RIV']) {
    if (open) await openDemo(pg, open);
    await tab(pg, 'Validation');
    const loops = await guardRow(pg, 'loops');
    ok(loops[1] === '0' && loops[2] === 'Pass' && !(await pg.locator('[data-testid="loop-banner"]').count()), (open || 'start dataset') + ': Loops 0 Pass, no banner');
  }
  await runChecks(pg);
  ok(await pg.locator('[data-testid="valid-score"]').count() === 1, 'Riverside Depot gets a health score');
  await storedVersion(pg, "const a = P.activities.find(x => x.id === 'A5'), b = P.activities.find(x => (x.preds || []).some(p => p.id === 'A5')); a.preds = [...(a.preds || []), { id: b.id, type: 'FS', lag: 0 }];");
  await tab(pg, 'Validation');
  await pg.waitForSelector('[data-testid="logic-integrity"]');
  const rows = [];
  for (const g of ['loops', 'reverse', 'redundant', 'oos', 'openEnds']) rows.push(await guardRow(pg, g));
  ok(rows.map(r => r[0]).join('|') === 'Loops|Reverse logic|Redundant links|Out-of-sequence progress|Open ends' && rows.every(r => /^\d+$/.test(r[1]) && /^(Pass|Warning|Blocked)$/.test(r[2])),
    'Logic integrity panel above DCMA: ' + rows.map(r => r.slice(0, 3).join(' ')).join(' · '));
  ok(rows[0][1] === '1' && rows[0][2] === 'Blocked', 'the loop row is Blocked');
  const banner = await pg.locator('[data-testid="loop-banner"]').innerText();
  const ids = await pg.locator('[data-testid="loop-banner"] [data-act]').evaluateAll(els => els.map(e => e.dataset.act));
  ok(/^Logic loop: A5 \S.+ → A\d+ \S.+ → A5 \S/.test(banner) && ids.length >= 3 && ids[0] === ids[ids.length - 1], 'banner names the loop in order with codes and names: ' + banner);
  await runChecks(pg);
  // four-panel Validation: the schedule-health card is the first column and the logic-integrity panel the second, so both are on screen together (no longer stacked)
  const above = await pg.locator('[data-testid="logic-integrity"]').count() === 1 && await pg.locator('[data-testid="dcma-not-scored"]').isVisible();
  ok(above && await pg.locator('[data-testid="dcma-not-scored"]').innerText() === 'Not scored: the network contains a loop' && !(await pg.locator('[data-testid="valid-score"]').count()), 'Logic integrity panel beside the DCMA card; health score: "Not scored: the network contains a loop", no number');
  // an activity named in a finding opens the Gantt on it
  const other = ids[1];
  await pg.click('[data-testid="loop-banner"] [data-act="' + other + '"]');
  await pg.waitForSelector('[data-testid="gantt-focus-chip"]');
  ok((await pg.locator('[data-testid="gantt-focus-chip"]').innerText()).includes(other), 'clicking ' + other + ' opens the Gantt on it');
  await pg.click('[data-testid="gantt-focus-chip"]');
  // remove the looping link in the Data tab: banner gone within a second, scored again, no reload
  await pg.evaluate(() => { window.__noReload = 1; });
  await tab(pg, 'Data');
  const inp = pg.locator('[data-testid="pred-A5"]');
  await inp.fill((await inp.inputValue()).split(/[,;]\s*/).filter(p => p.split(/\s|[+-]/)[0] !== other).join(', '));
  await inp.press('Tab');
  await pg.click('button:text-is("Apply & re-solve")');
  const t0 = Date.now();
  await tab(pg, 'Validation');
  await pg.waitForSelector('[data-testid="loop-banner"]', { state: 'detached', timeout: 1000 });
  const ms = Date.now() - t0;
  ok((await guardRow(pg, 'loops'))[2] === 'Pass' && await pg.locator('[data-testid="valid-score"]').count() === 1 && await pg.evaluate(() => window.__noReload === 1), 'loop link removed: banner gone in ' + ms + ' ms, Loops Pass, health score back, same page');
};

// T-56-12: Projects > Portfolio on the real store: the empty state, one row per stored project with every column,
// sort, filter, an unreadable project, and a row click opening that project on the Gantt
SECTIONS.portfolio = async function (pg, ok) {
  const rowsOf = async () => (await pg.locator('[data-testid="portfolio-row"]').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
  // An unsaved blank plan leaves the local project library empty.
  await pg.evaluate(() => window.__wsApp.startBlank());
  await sub(pg, 'Projects', 'portfolio');
  const empty = (await pg.locator('[data-testid="portfolio-empty"]').innerText()).replace(/\s+/g, ' ');
  ok(/^No projects yet/.test(empty) && /Open Projects tab/.test(empty) && /Load demo/.test(empty) && !/\d/.test(empty) && !(await pg.locator('[data-testid="portfolio"]').count()), 'empty store: "' + empty.slice(0, 40) + '…" with Open Projects tab and Load demo, no table or zeros');
  await pg.click('[data-testid="portfolio-empty"] button:text-is("Load demo")');
  await pg.waitForSelector('[data-testid="portfolio-row"]');
  await sub(pg, 'Projects', 'home'); await openDemo(pg, 'DEMO-J30');
  await wide(pg);
  const gantt0 = await ganttSnap(pg);
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="portfolio-row"]').length === 2);
  const rows = await rowsOf();
  const full = /^.+ (DEMO|SP)-\S+ · \d+ activities.* \d+(\.\d)? .* [+−]\d+ wd (\d+ \/ \d+|—) \S+ .+ \d\d\/\d\d\/\d{4} · TF -?\d+ d (\d+ d past the data date|in \d+ d.*?) ?No simulation Run simulation › No simulation Run simulation › Update \d+ \d\d\/\d\d\/\d{4} updated \d\d\/\d\d\/\d{4} \d\d:\d\d/;
  ok(rows.length === 2 && rows.every(r => full.test(r)), 'one row per stored project with name, code, version, data date, score and trend, slip, top risks (red / open), next milestone, its date and days to it, "No simulation" + Run simulation, last update: ' + rows[0].slice(0, 170));
  // sort and filter
  const names = async () => (await rowsOf()).map(r => r.split(/ (?:DEMO|SP)-/)[0]);
  await pg.click('[data-testid="sort-name"]'); const up = await names();
  await pg.click('[data-testid="sort-name"]'); const down = await names();
  ok(up.join('|') === [...up].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join('|') && down.join('|') === [...up].reverse().join('|'), 'sort by project: ' + up.join(', ') + ' then reversed');
  await pg.fill('[data-testid="portfolio-filter"]', 'j301');
  const one = await rowsOf();
  await pg.fill('[data-testid="portfolio-filter"]', 'zzz-nothing');
  ok(one.length === 1 && /DEMO-J30/.test(one[0]) && await pg.locator('[data-testid="portfolio-nomatch"]').count() === 1, 'filter "j301" keeps one row; a filter with no match says so');
  await pg.fill('[data-testid="portfolio-filter"]', '');
  ok(await ganttSnap(pg) === gantt0, 'the open project Gantt is unchanged after the Portfolio visit');
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  // row click: that project at its latest version on the Gantt, header matching the row (Load demo = the 1km road #5 demo, SP-ROAD-5)
  const riv = (await rowsOf()).find(r => /SP-ROAD-5/.test(r));
  await pg.locator('[data-testid="portfolio-row"]', { hasText: 'SP-ROAD-5' }).locator('div').first().click();
  await pg.waitForFunction(() => /SP-ROAD-5/.test(document.querySelector('[data-testid="switcher"]').getAttribute('aria-label')));
  // the switcher text changes first, the tab follows; Presenting folds the ribbon (no marked tab to read), so the Gantt is told by its own tool row
  const opened = await pg.waitForSelector('[data-testid="gantt-play-strip"]', { timeout: 5000 }).then(() => 'Gantt', () => '');
  await wide(pg, 'today'); // the version picker lives in the ribbon, which Presenting folds (the preset opens the Gantt, where the row led)
  const discardLayout = pg.getByTestId('hdr-layout-save-no');
  if (await discardLayout.isVisible()) await discardLayout.click();
  const title = await pg.getByTestId('version-picker-btn').getAttribute('title');
  const pick = title.split(' · ').slice(1).join(' · ');
  const [, rev, d] = riv.match(/(Update \d+) (\d\d\/\d\d\/\d{4})/);
  const hd = new Date(Date.UTC(+d.slice(6), +d.slice(3, 5) - 1, +d.slice(0, 2))).toUTCString().split(' '); // "Tue, 29 Sep 2026" → 29-Sep-26
  ok(opened === 'Gantt', 'the row opens the Gantt tab (read: ' + opened + ')');
  ok(pick.startsWith(rev) && pick.includes(hd[1] + '-' + hd[2] + '-' + hd[3].slice(2)), 'header: SP-ROAD-5, ' + pick + ' (row: ' + rev + ', ' + d + ')');
  // an unreadable project: its badge, the other row still loads
  await pg.evaluate(() => {
    const { projects } = JSON.parse(localStorage.getItem('airl.projects.v1'));
    const demo = projects.find(project => project.code === 'DEMO-J30');
    localStorage.setItem('airl.projects.v1.p.' + demo.cutoffs[0].id, '{not json');
  });
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  await pg.click('[data-testid="portfolio"] button:text-is("Refresh")');
  await pg.waitForSelector('[data-testid="portfolio-row-failed"]');
  const unreadable = await pg.getByTestId('portfolio-row-failed').innerText();
  const remaining = await rowsOf();
  ok(/DEMO-J30|j301_1/.test(unreadable) && /Could not read project/.test(unreadable) && remaining.length === 1 && /SP-ROAD-5/.test(remaining[0]),
    'the unreadable schedule is named and the bridge project still loads');
};

// T-25-08: Validation > DCMA on real results: every check's hover text names its measured value and limit, every
// failing or warning check lists its activities (ID, name, WBS, value next to limit), and the .md report matches the screen
SECTIONS.dcmadrill = async function (pg, ok) {
  await demoVersions(pg, 1);
  await tab(pg, 'Validation');
  await runChecks(pg);
  await pg.waitForSelector('[data-testid="dcma-report-md"]');
  const [md] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dcma-report-md"]')]);
  const txt = await readDownload(md);
  // the report, per check: status, threshold and the failing rows as "ID Name WBS Value Limit"
  const rep = {};
  for (const part of txt.split(/\n### \S+ /).slice(1)) {
    const title = part.split('\n')[0].trim();
    rep[title] = { status: (part.match(/\*\*Status:\*\* ([\w/]+)/) || [])[1], thr: (part.match(/\*\*Threshold:\*\* (\S+)/) || [])[1],
      rows: part.split('\n').filter(l => /^\| (?!ID |-)/.test(l)).map(l => l.split('|').slice(1, -1).map(c => c.trim())) };
  }
  const shown = +(await pg.innerText('[data-testid="valid-score"] .ui-kpi-v'));
  ok(+(txt.match(/## Overall Score: (\d+)\/100/) || [])[1] === shown, 'health score on screen ' + shown + ' = the report');
  const checks = pg.locator('[data-testid^="dcma-check-"]');
  const n = await checks.count();
  const tips = [], bad = [];
  for (let i = 0; i < n; i++) {
    const c = checks.nth(i), rule = c.locator('[data-testid="dcma-rule"]');
    const title = await rule.innerText(), tip = await rule.getAttribute('title'), r = rep[title];
    const mark = tip.split(' · ').pop();
    // a set metric without bands (VT12 Critical path test) has no Threshold line in the report and "limit —" on screen
    if (!r || !tip.startsWith(title + ': measured ') || !tip.includes('limit ' + (r.thr ?? '—')) || mark !== r.status) bad.push(title + ' tip "' + tip + '" vs report ' + JSON.stringify(r && [r.status, r.thr]));
    tips.push(tip);
    if (mark === 'PASS') continue;
    await c.locator('[role="button"]').click();
    const rows = (await c.locator('[data-testid="dcma-drill-row"]').allInnerTexts()).map(t => t.split('\n').map(s => s.trim()).filter(Boolean));
    const empty = await c.locator('[data-testid="dcma-drill-empty"]').count();
    if (!rows.length && !empty) bad.push(title + ': no list and no reason');
    rows.forEach((row, k) => {
      const m = r.rows[k] || [];
      const want = m[3] === '—' ? '—' : m[3] + ', limit ' + m[4];
      if (row[0] !== m[0] || row[1] !== m[1] || row[2] !== (m[2] || '—') || row[3] !== want) bad.push(title + ' row ' + k + ': ' + row.join(' / ') + ' vs report ' + m.join(' / '));
    });
    if (rows.length !== r.rows.length) bad.push(title + ': ' + rows.length + ' rows on screen, ' + r.rows.length + ' in the report');
    await c.locator('[role="button"]').click();
  }
  ok(n >= 13 && !bad.length, n + ' checks: hover text, drill rows (ID, name, WBS, value and limit) and the report agree' + (bad.length ? ' · ' + bad.slice(0, 3).join(' | ') : ' · e.g. ' + tips.find(t => !/PASS$/.test(t))));
};

// T-55-01: Validation > Benchmark section in the DCMA health column. Start dataset (demo library): nine metric rows with
// value, P25 · P50 · P75, a marker and a plain verdict that follows each metric's direction. DEMO-RIV (empty local library):
// "Not enough projects to benchmark (N of 5 needed)" until the fifth add, each add counted at once, and the exported
// library carries only labels, tags, dates and the nine metric values.
const benchSec = (pg) => pg.locator('[data-testid="benchmark-section"] [data-testid="bench-verdict"]').evaluateAll(els => els.map(e => {
  const r = e.parentElement; return { key: r.dataset.testid.slice(6), cells: [...r.children].map(c => c.innerText.trim()), verdict: e.dataset.verdict, text: e.innerText.trim(), marker: !!r.children[2].querySelector('span[style*="50%"][style*="border"]') };
}));
// the Benchmark section is a closed rail row until it is opened
const openBench = (pg) => pg.evaluate(() => { document.querySelector('[data-testid="benchmark-section"]').open = true; });
async function benchAdd(pg, label) {
  await pg.click('[data-testid="benchmark-section"] [data-testid="bench-add"]');
  await pg.fill('[data-testid="bench-add-form"] input', label);
  await pg.click('[data-testid="bench-add-form"] button:text-is("＋ Add revision")');
}
SECTIONS.benchvalid = async function (pg, ok) {
  await tab(pg, 'Validation');
  await pg.waitForSelector('[data-testid="benchmark-section"]');
  await openBench(pg);
  ok(await pg.evaluate(() => document.querySelector('[data-testid="benchmark-section"]').parentElement === document.querySelector('[data-testid="logic-integrity"]').parentElement), 'Benchmark section sits in the DCMA schedule health column');
  const rows = await benchSec(pg);
  ok(rows.map(r => r.cells[0]).join('|') === 'Missing logic|Hard constraints|Negative float|High float|Lags|Non-FS links|High duration|Logic density|Overall score', 'nine metric rows: ' + rows.map(r => r.cells[0]).join(', '));
  ok(rows.every(r => r.cells[1] !== '—' && /^[\d.]+ · [\d.]+ · [\d.]+/.test(r.cells[3]) && r.marker), 'each row: value, P25 · P50 · P75 and a marker on the band: ' + rows.map(r => r.cells[1] + ' [' + r.cells[3] + ']').join(', '));
  const VERD = { better: 'Better than most', typical: 'Typical', worse: 'Worse than most', below: 'Below band', within: 'Within band', above: 'Above band' };
  ok(rows.every(r => (r.key === 'density' ? /^(below|within|above)$/ : /^(better|typical|worse)$/).test(r.verdict) && r.text === VERD[r.verdict]), 'plain verdicts: ' + rows.map(r => r.key + ' ' + r.text).join(', '));
  const wrong = rows.filter(r => {
    const v = parseFloat(r.cells[1]), [p25, , p75] = r.cells[3].match(/[\d.]+/g).map(Number), tol = /%/.test(r.cells[1]) ? 0.06 : /\.\d\d$/.test(r.cells[1]) ? 0.006 : 0.6;
    if (Math.abs(v - p25) <= tol || Math.abs(v - p75) <= tol) return false; // rounded display, too close to call
    const lo = v < p25, hi = v > p75;
    const want = r.key === 'density' ? (lo ? 'below' : hi ? 'above' : 'within') : r.key === 'score' ? (hi ? 'better' : lo ? 'worse' : 'typical') : (lo ? 'better' : hi ? 'worse' : 'typical');
    return want !== r.verdict;
  });
  ok(!wrong.length, 'verdicts follow direction (lower is better; overall score higher is better; density against the band)' + (wrong.length ? ': ' + wrong.map(r => r.key).join(', ') : ''));

  await openDemo(pg, 'DEMO-RIV');
  await tab(pg, 'Validation');
  await pg.waitForSelector('[data-testid="benchmark-section"]');
  await openBench(pg);
  await pg.waitForSelector('[data-testid="bench-not-enough"]');
  const ne = await pg.locator('[data-testid="bench-not-enough"]').innerText();
  ok(/^Not enough projects to benchmark \(0 of 5 needed\)/.test(ne) && !(await benchSec(pg)).length && !(await pg.locator('[data-testid="benchmark-section"] >> text=P25').count())
    && await pg.locator('[data-testid="bench-not-enough"] button:text-is("Add this revision to library")').count() === 1, 'empty library: no percentiles, "' + ne.split('\n')[0] + '" with the add button');
  const seen = [];
  for (let i = 1; i <= 4; i++) { await benchAdd(pg, 'Bench run ' + i); seen.push(await pg.locator('[data-testid="bench-not-enough"] span').first().innerText()); }
  ok(seen.join('|') === [1, 2, 3, 4].map(n => 'Not enough projects to benchmark (' + n + ' of 5 needed)').join('|'), 'each add updates the count at once: ' + seen.join(' · '));
  await benchAdd(pg, 'Bench run 5');
  const five = await benchSec(pg);
  ok(five.length === 9 && !(await pg.locator('[data-testid="bench-not-enough"]').count()) && five.every(r => /·/.test(r.cells[3])), 'fifth entry: nine rows with percentiles appear at once');
  const P = await pg.evaluate(() => { const k = Object.keys(localStorage).find(x => /^airl\.projects\.v1\.p\./.test(x)); return JSON.parse(JSON.parse(localStorage[k]).project); });
  const d = pg.waitForEvent('download');
  await pg.click('[data-testid="benchmark-section"] [data-testid="bench-export"]');
  const txt = await readDownload(await d), lib = JSON.parse(txt);
  const keys = new Set(lib.entries.flatMap(e => Object.keys(e))), vkeys = new Set(lib.entries.flatMap(e => Object.keys(e.values)));
  const leaks = [...new Set(P.activities.flatMap(a => [a.name, a.wbs, ...(a.resources || []).map(r => r.name || r.id)]).filter(x => typeof x === 'string' && x.length > 3))].filter(x => txt.includes(x));
  const idLeak = P.activities.some(a => txt.includes('"' + a.id + '"'));
  ok(lib.entries.length === 5 && [...keys].every(k => ['id', 'label', 'rev', 'sector', 'contractor', 'added', 'values'].includes(k)) && vkeys.size === 9 && !leaks.length && !idLeak && !/"(duration|durations|preds|activities|resources|wbs|name)"/.test(txt),
    'exported library: ' + lib.entries.length + ' entries, fields ' + [...keys].join(', ') + '; ' + vkeys.size + ' metric values; no activity names, IDs, WBS, resources or durations' + (leaks.length ? " LEAK " + leaks.slice(0, 3).join(", ") : "") + (idLeak ? " IDLEAK" : "") + (/"(duration|durations|preds|activities|resources|wbs|name)"/.test(txt) ? " FIELDLEAK" : ""));
};

// T-44-11: Gantt playback bar: play, pause, keep playing across tabs (default on), auto-pause when off, and a Gantt
// that is unchanged when playback is off (never started, and after Reset)
SECTIONS.playback = async function (pg, ok) {
  await demoVersions(pg, 1);
  const g0 = await ganttSnap(pg);
  await playBar(pg);
  const date = () => pg.locator('[data-testid="gantt-play-date"]').innerText();
  const btn = () => pg.locator('[data-testid="gantt-play"]').innerText();
  const line = () => pg.locator('[data-testid="gantt-play-line"]').count();
  ok(await date() === '—' && !(await line()) && /Play/.test(await btn()), 'playback off: no date line, readout "—", button reads Play');
  ok(await pg.isChecked('[data-testid="gantt-play-keep"]'), '"Keep playing when switching tabs" is on by default');
  await pg.selectOption('[data-testid="gantt-play-speed"]', '1');
  await pg.click('[data-testid="gantt-play"]');
  const d1 = await date();
  await pg.waitForFunction(d => document.querySelector('[data-testid="gantt-play-date"]').innerText !== d, d1, { timeout: 5000 });
  ok(/Pause/.test(await btn()) && await line() === 1, 'Play draws the date line and moves the readout from ' + d1 + ' to ' + await date());
  await pg.click('[data-testid="gantt-play"]');
  const dp = await date(); await pg.waitForTimeout(1600);
  ok(await date() === dp && /Play/.test(await btn()) && await line() === 1, 'Pause freezes the line at ' + dp);
  // keep playing (default): a tab switch does not stop the clock
  await pg.click('[data-testid="gantt-play"]');
  await tab(pg, 'Projects'); await pg.waitForTimeout(2200); await ganttPlay(pg);
  const dk = await date();
  ok(/Pause/.test(await btn()) && dk !== dp, 'with the toggle on, playback keeps running across a tab switch (' + dp + ' → ' + dk + ')');
  // toggle off: switching tabs pauses
  await pg.uncheck('[data-testid="gantt-play-keep"]');
  await tab(pg, 'Projects'); await pg.waitForTimeout(2200); await ganttPlay(pg);
  const d2 = await date(); await pg.waitForTimeout(1600);
  ok(/Play/.test(await btn()) && await date() === d2 && !(await pg.isChecked('[data-testid="gantt-play-keep"]')), 'with the toggle off, switching tabs auto-pauses playback (frozen at ' + d2 + ')');
  await pg.click('[data-testid="gantt-play-reset"]');
  ok(!(await line()) && await date() === '—', 'Reset removes the date line');
  await pg.click('[data-testid="gantt-play-strip"]'); // a paused bar folds away again
  ok(await ganttSnap(pg) === g0, 'after Reset the Gantt is exactly as before playback');
};

// T-44-03: while playback is on, bars fill up to the line: bars before it 100%, after it 0%, hover names the percent,
// and each WBS group shows its duration-weighted percent; no veils when playback is off
SECTIONS.playfill = async function (pg, ok) {
  await demoVersions(pg, 1);
  await ganttPlay(pg);
  ok(!(await pg.locator('[data-testid="gantt-bar-fill"]').count()), 'no progress veils while playback is off');
  for (let k = 0; k < 4; k++) await pg.click('[data-testid="gantt-play-fwd"]');
  await pg.waitForSelector('[data-testid="gantt-bar-fill"]', { state: 'attached' });
  const bars = await pg.$$eval('[data-testid="gantt-bar-fill"]', (els) => {
    // chart-local px: the line and the bars sit in the same chart column
    const line = parseFloat(document.querySelector('[data-testid="gantt-play-line"]').style.left);
    return els.map(e => { const bar = e.previousElementSibling.style, l = parseFloat(bar.left); return { pct: +e.dataset.pct, l, r: l + parseFloat(bar.width), line, tip: e.title }; });
  });
  const before = bars.filter(b => b.r <= b.line - 1), after = bars.filter(b => b.l >= b.line + 1), mid = bars.filter(b => b.l < b.line - 1 && b.r > b.line + 1);
  ok(before.length && before.every(b => b.pct === 100) && after.length && after.every(b => b.pct === 0), before.length + ' bars before the line are 100%, ' + after.length + ' after it are 0%');
  ok(mid.every(b => b.pct > 0 && b.pct < 100), mid.length + ' bars cut by the line are part-filled: ' + mid.map(b => b.pct + '%').join(', '));
  ok(bars.every(b => /Planned \d+% complete at \S/.test(b.tip)), 'hover shows the planned percent at the playback date: ' + (mid[0] || bars[0]).tip.split('\n').pop());
  const groups = await pg.$$eval('[data-testid="gantt-group-fill"]', els => els.map(e => +e.dataset.pct));
  ok(groups.length > 0 && groups.every(p => p >= 0 && p <= 100), 'the project and WBS summary rows show a planned percent: ' + groups.map(p => p + '%').join(', '));
  await pg.click('[data-testid="gantt-play-reset"]');
  ok(!(await pg.locator('[data-testid="gantt-bar-fill"], [data-testid="gantt-group-fill"]').count()), 'Reset removes every veil and percent');
};

// T-44-04: 'S-curve' in the playback bar opens a strip under the Gantt on the Gantt's own axis: the strip cursor sits
// at the playback line's x, values at the cursor for the plan (and baseline and difference when one is saved);
// without a baseline or cost it says so in plain words instead of drawing an empty strip
SECTIONS.ganttcurve = async function (pg, ok) {
  await demoVersions(pg, 1);
  await ganttPlay(pg);
  ok(!(await pg.locator('[data-testid="gantt-scurve"]').count()), 'no strip until S-curve is ticked');
  await pg.check('[data-testid="gantt-play-curve"]');
  await pg.waitForSelector('[data-testid="gantt-scurve"]');
  const note = await pg.locator('[data-testid="gantt-scurve-note"]').innerText().catch(() => '');
  const svg = await pg.locator('[data-testid="gantt-scurve-svg"]').count();
  ok(note ? /baseline|cost|activities/i.test(note) : svg === 1, svg ? 'strip draws the planned cost curve' + (note ? ' with the note "' + note + '"' : '') : 'no cost: the strip states "' + note + '" and draws no chart');
  if (svg) {
    for (let i = 0; i < 3; i++) await pg.click('[data-testid="gantt-play-fwd"]');
    await pg.waitForSelector('[data-testid="gantt-scurve-svg"] [data-cursor]', { state: 'attached' }); // a vertical line has no area
    await pg.waitForTimeout(500); // the Gantt line slides (.25s transition)
    const dx = await pg.evaluate(() => Math.abs(document.querySelector('[data-testid="gantt-play-line"]').getBoundingClientRect().x - document.querySelector('[data-testid="gantt-scurve-svg"] [data-cursor]').getBoundingClientRect().x));
    ok(dx < 3, 'strip cursor and the Gantt playback line share the date axis (dx ' + dx.toFixed(1) + ' px)');
    const vals = await pg.locator('[data-testid="gantt-scurve-values"]').innerText();
    ok(/^Plan \S+k( · baseline \S+k · Δ \S+k)?$/.test(vals), 'cost at the cursor: ' + vals);
  }
  // a second saved version becomes the grey baseline
  await createProjectUpdate(pg);
  await ganttPlay(pg);
  if (svg) {
    await pg.waitForSelector('[data-testid="gantt-scurve-svg"] [data-curve="baseline"]', { state: 'attached', timeout: 5000 }).catch(() => {});
    const vals = await pg.locator('[data-testid="gantt-scurve-values"]').innerText();
    ok(await pg.locator('[data-testid="gantt-scurve-svg"] [data-curve="baseline"]').count() === 1 && /baseline \S+k · Δ \S+k/.test(vals), 'with a saved baseline: grey curve and plan · baseline · Δ at the cursor: ' + vals);
  }
  await pg.uncheck('[data-testid="gantt-play-curve"]');
  ok(!(await pg.locator('[data-testid="gantt-scurve"]').count()), 'unticking S-curve closes the strip');
};

// T-57-07: Submittals Receive reads a Spider .json and an Excel task sheet through the same readers as the header
// import and scores each against the contract scheme; an unsupported file and a malformed JSON each get a plain
// message and add no submittal record
SECTIONS.receive = async function (pg, ok) {
  const fs = await import('node:fs');
  const { writeXlsx } = await import(new URL('../src/analysis/quality/xlsx.ts', import.meta.url));
  await openDemo(pg, 'DEMO-RIV');
  await sub(pg, 'Projects', 'portfolio');
  await pfFull(pg);
  const G = pg.locator('#pf-submittals');
  await G.waitFor();
  const hist = async () => (await G.innerText()).replace(/\s+/g, ' ').split('DECIDING GATE ').pop();
  const receive = async (name, buffer) => G.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  const scored = async (label) => {
    await pg.waitForFunction(l => new RegExp(l + '\\s+received').test(document.querySelector('#pf-submittals').innerText), label, { timeout: 30000 });
    const g = (await G.innerText()).replace(/\s+/g, ' ');
    return (g.match(new RegExp(label + ' received .*? score (\\d+)')) || [])[1];
  };
  const spider = fs.readFileSync(new URL('../public/uploads/solvarium-demo/corridor_1.json', import.meta.url));
  await receive('corridor_1.json', spider);
  const s1 = await scored('corridor_1');
  ok(s1 != null && /Pass|Return|Revise|Comments/i.test(await hist()), 'a Spider .json is received and scored against the scheme: score ' + s1);
  const d = n => 46000 + n; // Excel serial days
  const xlsx = writeXlsx([{ name: 'Tasks', rows: [['Task', 'Start', 'End', 'Progress'], ['Earthworks'], ['Clear site', d(0), d(4), 0], ['Excavate', d(5), d(12), 0], ['Pave', d(13), d(20), 0]] }]);
  await receive('road-tasks.xlsx', Buffer.from(xlsx));
  const s2 = await scored('road-tasks');
  ok(s2 != null, 'an Excel task sheet (.xlsx) is received and scored: score ' + s2);
  const h0 = await hist();
  const refused = async (name, buffer, re, what) => {
    await receive(name, buffer);
    const err = pg.locator('[data-testid="sub-error"]');
    await pg.waitForFunction(n => (document.querySelector('[data-testid="sub-error"]') || {}).innerText?.includes(n), name);
    const msg = await err.innerText();
    ok(re.test(msg) && await hist() === h0, what + ': "' + msg.slice(0, 90) + '" and no submittal is added');
  };
  await refused('notes.txt', Buffer.from('just some meeting notes, not a schedule'), /cannot be received/, 'an unsupported file');
  await refused('broken.json', Buffer.from('{"activities": [ {"id": '), /malformed/i, 'a malformed JSON');
};

// T-21-01 / T-21-10: a schedule file picked in the header import, or attached in the agent, opens an import preview
// that names the detected format (P6 XER, P6 XML, MS Project XML) with its counts and warnings before anything
// loads; Cancel leaves the open project as it was, Import loads it; a random XML and an empty file are refused
// with the reason and the open project is left unchanged
const P6_XML_MINI = `<?xml version="1.0" encoding="UTF-8"?>
<APIBusinessObjects xmlns="http://xmlns.oracle.com/Primavera/P6/V19.12/API/BusinessObjects" version="19.12">
<Calendar><ObjectId>7</ObjectId><Name>Std 5d</Name><Type>Global</Type><IsDefault>1</IsDefault><HoursPerDay>8</HoursPerDay>
<StandardWorkWeek>${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => `<StandardWorkHours><DayOfWeek>${d}</DayOfWeek>${i === 0 || i === 6 ? '' : '<WorkTime><Start>08:00:00</Start><Finish>16:59:00</Finish></WorkTime>'}</StandardWorkHours>`).join('')}</StandardWorkWeek></Calendar>
<Project><ObjectId>1</ObjectId><Id>XP</Id><Name>Xml project</Name><DataDate>2024-10-14T08:00:00</DataDate><PlannedStartDate>2024-10-14T08:00:00</PlannedStartDate><ActivityDefaultCalendarObjectId>7</ActivityDefaultCalendarObjectId>
<WBS><ObjectId>20</ObjectId><Code>W1</Code><Name>Works</Name></WBS>
${[[101, 'A10', 16], [102, 'A20', 8], [103, 'A30', 8], [104, 'M99', 0]].map(([id, c, h]) => `<Activity><ObjectId>${id}</ObjectId><Id>${c}</Id><Name>Xml ${c}</Name><Type>${h ? 'Task Dependent' : 'Finish Milestone'}</Type><Status>Not Started</Status><CalendarObjectId>7</CalendarObjectId><WBSObjectId>20</WBSObjectId><PlannedDuration>${h}</PlannedDuration><RemainingDuration>${h}</RemainingDuration></Activity>`).join('')}
${[[1, 101, 102], [2, 101, 103], [3, 102, 104], [4, 103, 104]].map(([id, a, b]) => `<Relationship><ObjectId>${id}</ObjectId><PredecessorActivityObjectId>${a}</PredecessorActivityObjectId><SuccessorActivityObjectId>${b}</SuccessorActivityObjectId><Type>Finish to Start</Type><Lag>0</Lag></Relationship>`).join('')}
</Project></APIBusinessObjects>`;
const MSP_XML_MINI = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>Msp demo</Name><StartDate>2024-10-14T08:00:00</StartDate><StatusDate>2024-10-14T08:00:00</StatusDate><MinutesPerDay>480</MinutesPerDay><CalendarUID>1</CalendarUID>
<Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>${[1, 2, 3, 4, 5, 6, 7].map(d => `<WeekDay><DayType>${d}</DayType><DayWorking>${d > 1 && d < 7 ? 1 : 0}</DayWorking>${d > 1 && d < 7 ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>' : ''}</WeekDay>`).join('')}</WeekDays></Calendar></Calendars>
<Tasks><Task><UID>0</UID><ID>0</ID><Name>Msp demo</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task><Task><UID>1</UID><ID>1</ID><Name>Phase 1</Name><OutlineLevel>1</OutlineLevel><Summary>1</Summary><WBS>1</WBS></Task>
<Task><UID>2</UID><ID>2</ID><Name>Msp Dig</Name><OutlineLevel>2</OutlineLevel><WBS>1.1</WBS><Duration>PT16H0M0S</Duration></Task>
<Task><UID>3</UID><ID>3</ID><Name>Msp Pour</Name><OutlineLevel>2</OutlineLevel><WBS>1.2</WBS><Duration>PT8H0M0S</Duration><PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>5</LagFormat></PredecessorLink></Task>
<Task><UID>4</UID><ID>4</ID><Name>Msp Cure</Name><OutlineLevel>2</OutlineLevel><WBS>1.3</WBS><Duration>PT8H0M0S</Duration><PredecessorLink><PredecessorUID>3</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>5</LagFormat></PredecessorLink></Task>
<Task><UID>5</UID><ID>5</ID><Name>Msp Done</Name><OutlineLevel>1</OutlineLevel><WBS>2</WBS><Duration>PT0H0M0S</Duration><Milestone>1</Milestone><PredecessorLink><PredecessorUID>4</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>5</LagFormat></PredecessorLink></Task></Tasks>
</Project>`;
SECTIONS.importpreview = async function (pg, ok) {
  await openDemo(pg, 'DEMO-RIV');
  const g0 = await ganttSnap(pg);
  const xer = await (await exportDl(pg, 'xer')).path();
  const P = pg.locator('[data-testid="import-preview"]');
  const shown = async () => { await P.waitFor(); return { fmt: await P.locator('[data-testid="import-preview-format"]').innerText(), counts: await P.locator('[data-testid="import-preview-counts"]').innerText() }; };
  const pick = async (file) => { await pg.setInputFiles('[data-testid="import-input"]', file); return shown(); };
  let p = await pick(xer);
  ok(p.fmt === 'Classic Layout XER' && /^30 activities · 41 links · data date \S/.test(p.counts), 'a picked .xer is previewed before anything loads: ' + p.fmt + ' · ' + p.counts);
  ok(/WARNINGS/.test(await P.locator('[data-testid="import-preview-warnings"]').innerText()), 'the preview lists the reader warnings (or says there are none)');
  await pg.click('[data-testid="import-preview-cancel"]');
  await P.waitFor({ state: 'detached' });
  ok(await ganttSnap(pg) === g0 && !(await pg.locator('[data-testid="import-panel"]').count()), 'Cancel closes the preview and the open project is unchanged');
  let gLast = g0;
  for (const [name, body, want, row, links] of [['plan-p6.xml', P6_XML_MINI, 'Classic Layout XML', 'Xml A10', 4], ['plan-msp.xml', MSP_XML_MINI, 'MS Project XML', 'Msp Dig', 3]]) {
    p = await pick({ name, mimeType: 'text/xml', buffer: Buffer.from(body) });
    ok(p.fmt === want && new RegExp('^4 activities · ' + links + ' links').test(p.counts), name + ' is detected as ' + p.fmt + ' · ' + p.counts);
    await pg.click('[data-testid="import-preview-confirm"]');
    await pg.waitForSelector('[data-testid="import-panel"]');
    await pg.locator('[data-testid="import-panel"] button[title="Close"]').click();
    gLast = await ganttSnap(pg);
    ok(gLast.includes(row) && gLast !== g0, 'Import loads ' + name + ' into the Gantt (' + row + ' shown)');
  }
  for (const [name, body, why] of [['random.xml', '<note><to>Tove</to><body>Not a schedule</body></note>', /Import failed: random\.xml/], ['empty.xer', '', /Import failed: empty\.xer/]]) {
    await pg.setInputFiles('[data-testid="import-input"]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(body) });
    await pg.waitForFunction(re => new RegExp(re).test(document.querySelector('.gtop').innerText), why.source, { timeout: 10000 });
    const msg = (await pg.locator('.gtop').innerText()).split('\n').find(l => why.test(l)) || '';
    ok(msg && !(await P.count()) && (await ganttSnap(pg)).includes('Msp Dig'), name + ' is refused with "' + msg.slice(0, 90) + '" and the open project is unchanged');
  }
  await openTab(pg, 'Agent');
  await pg.setInputFiles('[data-testid="agent-attach"]', xer);
  p = await shown();
  ok(p.fmt === 'Classic Layout XER' && /^30 activities · 41 links · data date \S/.test(p.counts), 'the agent 📎 attach opens the same preview: ' + p.fmt + ' · ' + p.counts);
  await pg.click('[data-testid="import-preview-cancel"]');
  await P.waitFor({ state: 'detached' });
};

// T-39-10: the agent's 'Fix open ends' task preset runs the cleanse open-end rule: on a P6 XML with one activity that
// has no successor it proposes the link to the finish as a cleanse row, nothing moves until Accept, and Accept
// writes the link into the schedule
SECTIONS.fixopenends = async function (pg, ok) {
  await ganttSnap(pg);
  const xml = P6_XML_MINI.replace(/<Relationship><ObjectId>4<\/ObjectId>.*?<\/Relationship>/, '');
  await pg.setInputFiles('[data-testid="import-input"]', { name: 'open-end.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) });
  await pg.click('[data-testid="import-preview-confirm"]');
  await pg.waitForSelector('[data-testid="import-panel"]');
  await pg.locator('[data-testid="import-panel"] button[title="Close"]').click();
  const csv0 = await scheduleCsv(pg);
  await openTab(pg, 'Agent');
  await pg.click('[data-testid="agent-presets"] button:has-text("Fix open ends")'); // a task preset fills the composer
  const box = pg.locator('[data-testid="agent-composer"] textarea, [data-testid="agent-composer"] [contenteditable="true"]').first();
  await pg.waitForFunction(() => /Fix open ends/.test((document.querySelector('[data-testid="agent-composer"] textarea') || document.querySelector('[data-testid="agent-composer"] [contenteditable="true"]') || {}).value || (document.querySelector('[data-testid="agent-composer"] [contenteditable="true"]') || {}).innerText || ''));
  await box.press('Enter');
  const P = pg.locator('[data-testid="agent-proposal"]').last();
  await P.waitFor({ timeout: 20000 });
  const t = (await pg.locator('body').innerText()).replace(/\s+/g, ' ');
  ok(/Fix open ends:/.test(t) && /A30 Xml A30: no successor → link to M99/.test(t), 'Fix open ends answers with the cleanse open-end fix: ' + (t.match(/Fix open ends:.{0,120}/) || [''])[0]);
  ok(!/Schedule Housekeeping/.test(t), 'the older housekeeping proposal is not used');
  ok(await scheduleCsv(pg) === csv0, 'nothing in the schedule changes before Accept (schedule export identical)');
  await openTab(pg, 'Agent');
  const acc = P.locator('[data-testid="agent-accept"]');
  if (!(await acc.count())) await P.locator('button[aria-expanded]').first().click();
  await acc.click();
  await pg.waitForFunction(() => /accepted|applied/i.test(document.body.innerText), null, { timeout: 15000 });
  const csv = await scheduleCsv(pg);
  const m99 = text => text.split(/\r?\n/).find(l => /^"?M99/.test(l)) || '';
  const row = m99(csv);
  ok(/A30/.test(row) && !/A30/.test(m99(csv0)), 'Accept writes the link: M99 now lists A30 as a predecessor (' + row.slice(0, 80) + ')');
};

// T-28-11: the Scorecard downloads a Markdown health report headed by version and data date, and the agent's
// 'Health score' preset answers the same composite citing the same version and data date
SECTIONS.healthmd = async function (pg, ok) {
  await pg.setViewportSize({ width: 1340, height: 900 });
  await openDemo(pg, 'DEMO-RIV');
  const csv0 = await scheduleCsv(pg);
  const sc = await scoreOf(pg);
  const d = pg.waitForEvent('download');
  await pg.click('[data-testid="scorecard-markdown"]');
  const dl = await d;
  const md = await readDownload(dl);
  const head = md.match(/^Version: (.+?) · Data date: (.+)$/m) || [];
  const labels = await pg.locator('[data-testid^="headline-"]').count();
  ok(/\.md$/.test(dl.suggestedFilename()) && md.replace(/^> .*\n+/, '').startsWith('# Health scorecard') && head[1] && head[2] && head[2] !== '—', 'Markdown report ' + dl.suggestedFilename() + ': version ' + head[1] + ', data date ' + head[2]);
  // the headline table now ends at the next heading (a By category table sits between it and the WBS table)
  ok(md.includes('Score ' + sc.composite + ' / 100') && (md.split('## Headline checks')[1] || '').split(/\n## /)[0].split('\n').filter(l => l.startsWith('| ')).length === labels + 2 && /## WBS level 1/.test(md) && /## Reading/.test(md), 'the report carries the screen composite ' + sc.composite + ', all ' + labels + ' headline checks, the WBS table and the reading');
  await openTab(pg, 'Agent');
  await pg.click('[data-testid="agent-left-analysis"]'); // Analysis presets sit behind the left pane's tab
  await pg.click('[data-testid="agent-analysis-presets"] button:has-text("Health score")');
  await pg.waitForFunction(() => /Scorecard · .+ · DD /.test(document.body.innerText), null, { timeout: 20000 });
  const t = (await pg.locator('body').innerText()).replace(/\s+/g, ' ');
  const ans = (t.match(/The health scorecard reads .{0,160}/) || [''])[0];
  const cite = (t.match(/Scorecard · (.+?) · DD (\S+ ?\S*?) · parity/) || []);
  ok(ans.includes(sc.composite) && cite[1] === head[1] && head[2].startsWith(cite[2].trim()), 'agent: ' + ans.slice(0, 90) + ' | cites ' + cite[0]);
  ok(await scheduleCsv(pg) === csv0, 'the report and the answer leave the schedule unchanged');
};


// T-59-03: on the demo the Reports tab previews every package: the forensic package from the fixture diff, windows,
// half-step and TIA, the risk package from the fixture Monte Carlo run; previewing never changes the schedule
SECTIONS.packpreview = async function (pg, ok) {
  const uiMode = async mode => {
    const collapsed = pg.locator('[data-testid="hdr-right-toggle"].is-collapsed');
    if (await collapsed.isVisible()) await collapsed.click();
    await pg.getByTestId('settings-toggle').click();
    await pg.getByTestId('ui-mode-' + mode).click();
    await pg.keyboard.press('Escape');
  };
  const reportsWorkspace = async () => {
    await uiMode('new');
    await pg.getByTestId('oe-menu-reports').click();
    await pg.getByTestId('oe-dropdown-reports').getByText('Reports Workspace', { exact: true }).click();
    await pg.getByTestId('rpt-live-preview-root').waitFor();
  };
  const csv0 = await scheduleCsv(pg);
  await reportsWorkspace();
  const skip = pg.locator('button:has-text("Skip onboarding")'); // the Get started card covers the pack buttons
  if (await skip.count()) await skip.first().click();
  const view = async (k, sample) => {
    await pg.click('[data-testid="pack-' + k + '"]');
    const live = pg.frameLocator('[data-testid="rpt-live-preview-iframe"]');
    const cover = live.getByText(/Riverside · 30 · rev 07/).first();
    await cover.waitFor();
    ok(await cover.isVisible(), k + ' live preview names the project and revision on the cover');
    await pg.getByTestId('rpt-live-preview-page-next').click();
    await live.getByText(sample).first().waitFor();
    ok(await live.getByText(sample).first().isVisible(), k + ' live preview renders schedule data');
    await pg.click('[data-testid="pack-preview"]:not([disabled])');
    const fr = pg.frameLocator('[data-testid="report-preview"] iframe');
    const t = (await fr.locator('body').innerText()).replace(/\s+/g, ' ');
    await pg.keyboard.press('Escape'); // the dialog closes on Escape (its × has focus)
    await pg.waitForSelector('[data-testid="report-preview"]', { state: 'detached' });
    return t;
  };
  const f = await view('forensic', /Diff · MIP 3\.3 · rev 06 → rev 07/i);
  ok(/Diff · MIP 3\.3 · rev 06 → rev 07/i.test(f) && /The finish moved \+\d+ wd/.test(f), 'forensic preview: diff of rev 06 → rev 07 with the finish movement (' + (f.match(/The finish moved \S+ wd/) || [''])[0] + ')');
  ok(/Half-step · MIP 3\.4/i.test(f) && /M060 Handover \(demo value\)/.test(f) && /EV-04 Roof plant platform/.test(f) && /Update windows/i.test(f) && /W6\s+rev 06 → 07/.test(f), 'forensic preview: half-step, TIA and update-window tables from the fixtures');
  const r = await view('risk', /P80/);
  ok(/P50 P80 P90/.test(r) && /12\/12\/2024/.test(r) && /MEP second fix/.test(r) && /demo value/.test(r), 'risk preview: P-dates, criticality and the run from the fixture Monte Carlo result');
  await uiMode('old');
  ok(await scheduleCsv(pg) === csv0, 'previewing both packages leaves the schedule export unchanged');
  // a real project with two versions: the forensic package lists its update window from the stored versions
  await openDemo(pg, 'DEMO-RIV');
  await createProjectUpdate(pg, 2);
  await reportsWorkspace();
  await pg.click('[data-testid="pack-forensic"]');
  await pg.waitForSelector('[data-testid="pack-generate"]:not([disabled])');
  await pg.waitForTimeout(1500); // the stored versions load for the window list
  const d = pg.waitForEvent('download');
  await pg.click('[data-testid="pack-generate"]');
  const html = await readDownload(await d);
  const w = (html.match(/<td>W1<\/td><td>[^<]*<\/td><td>[^<]*<\/td>/) || [''])[0];
  ok(/Update windows/.test(html) && /Update 1 → Update 2/.test(w), 'DEMO-RIV with a second version: the forensic package lists window ' + w.replace(/<[^>]+>/g, ' ').trim());
};

// UI parity: Exposure panels keep their height under the Rates table, the Benchmark sits in three columns,
// chart text is never scaled past its design size, and the LD table headers read as on the board
SECTIONS.riskparity = async function (pg, ok) {
  await wide(pg);
  await sub(pg, 'Risk', 'results');
  await runRisk0(pg);
  await pg.click('[data-testid="sub-exposure"]');
  await pg.waitForSelector('[data-testid="risk-ld"]');
  for (const id of ['risk-ld', 'risk-standby', 'risk-weather']) {
    const h = (await pg.locator('[data-testid="' + id + '"]').first().boundingBox() || { height: 0 }).height;
    ok(h > 100, 'Exposure ' + id + ' keeps its height (' + Math.round(h) + ' px)');
  }
  await pg.click('[data-testid="sub-benchmark"]');
  await pg.click('[data-testid="bench-synthetic"]');
  await pg.waitForSelector('[data-testid="bench-finish"]');
  const box = async id => pg.locator('[data-testid="' + id + '"]').first().boundingBox();
  const [f, c] = [await box('bench-finish'), await box('bench-compat')];
  ok(c && f && c.x + c.width <= f.x + 2, 'Benchmark: the model check sits left of the finish percentiles');
  ok(await pg.locator('[data-testid="bench-curve-gap"]').count() > 0, 'Benchmark: the S-curve panel is drawn');
  for (const sub2 of ['paths', 'scenarios', 'benchmark']) {
    await pg.click('[data-testid="sub-' + sub2 + '"]');
    await pg.waitForTimeout(200);
    const worst = await pg.evaluate(() => {
      let w = 0;
      for (const t of document.querySelectorAll('.rk svg text')) {
        const s = t.ownerSVGElement, vb = s.viewBox.baseVal;
        if (!vb || !vb.width) continue;
        const fs = parseFloat(t.getAttribute('font-size') || '0') * s.getBoundingClientRect().width / vb.width;
        if (fs > w) w = fs;
      }
      return w;
    });
    ok(worst <= 16, 'Risk ' + sub2 + ': chart text stays under 16 px on screen (' + worst.toFixed(1) + ')');
  }
  await tab(pg, 'Projects');
  await pg.click('[data-testid="sub-setup"]');
  const head = await pg.locator('[data-testid="tc-ld-row-M060"]').first().locator('xpath=preceding-sibling::div[contains(@class,"h")][1]').innerText().catch(() => '');
  const hd = head.replace(/\s+/g, ' ');
  ok(/RATE \/ DAY/i.test(hd) && /\bCAP\b/i.test(hd), 'LD table headers read Rate / day and Cap (' + hd + ')');
};
async function runRisk0(pg) {
  await pg.click('[data-testid="risk-run"]');
  await pg.waitForFunction(() => !!document.querySelector('[data-testid="risk-runbar"]') && /converged|iterations/i.test(document.body.innerText), null, { timeout: 60000 });
  await pg.waitForTimeout(3000);
}

// run the named sections (all when none) in fresh contexts; ok(cond, msg) reports, errors collects page errors
export async function runAnalysisChecks(browser, ok, errors, names) {
  for (const name of names && names.length ? names : Object.keys(SECTIONS)) {
    console.log('\n== ' + name);
    const { ctx, pg } = await fresh(browser, errors);
    let bad = false; const check = (c, m) => { if (!c) bad = true; ok(c, m); };
    try { await SECTIONS[name](pg, check); } catch (e) { check(false, name + ' threw: ' + e.message.split('\n').slice(0,12).join(' ~ ')); }
    if (bad && process.env.SHOT_DIR) await pg.screenshot({ path: process.env.SHOT_DIR + '/analysis-' + name + '.png' }).catch(() => {}); // CI uploads SHOT_DIR on failure
    await ctx.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  const errors = [];
  const browser = await chromium.launch();
  await runAnalysisChecks(browser, ok, errors, process.argv.slice(2));
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
  process.exit(fails ? 1 : 0);
}
