// Browser checks for the analysis tabs (Assurance, Forensics, Risk, Time–Cost, Reports).
// Usage: node scripts/test-analysis-ui.mjs [section ...]   (dev server on :33033, or UI_URL=...)
// Each section runs in its own browser context (fresh localStorage), so sections are independent.
// scripts/test-projects-ui.mjs runs every section too, through runAnalysisChecks().
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const LAB = ['Simulate', 'How it works', 'Drag Lab', 'Validation'];
export const tab = async (pg, name) => {
  if (LAB.includes(name)) { await pg.click('[data-testid="lab-toggle"]'); await pg.click('[data-testid="lab"] button:text-is("' + name + '")'); }
  else await pg.click('.gt-tabs button:text-is("' + name + '")');
};
const sub = async (pg, main, key) => { await tab(pg, main); await pg.click('[data-testid="sub-' + key + '"]'); };

async function fresh(browser, errors) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/same key/.test(m.text())) errors.push(m.text()); });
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
    await pg.click('[data-testid="version-picker"] button:text-is("Save version")');
    await pg.waitForFunction((c) => document.querySelectorAll('[data-testid="version-picker"] option').length === c, k + 1);
  }
}

// what must not move: the saved versions, the Gantt as drawn and the Projects version list
const storeSnap = (pg) => pg.evaluate(() => Object.keys(localStorage).filter(k => /^airl\.projects\.v1\.p\./.test(k)).sort().map(k => k + '=' + localStorage[k]).join('\n'));
async function ganttSnap(pg) { await tab(pg, 'Gantt'); await pg.waitForTimeout(300); return pg.locator('.gmain, main, #root').first().innerText(); }
async function projectsSnap(pg) { await tab(pg, 'Projects'); await pg.waitForSelector('text=My projects'); return pg.locator('[data-testid="project-card-DEMO-J30"]').innerText(); }

export const SECTIONS = {
  // T-32-11: three versions → two window rows, a concurrency flag when both parties' events reach the path
  async windows(pg, ok) {
    await demoVersions(pg, 3);
    // two tagged delay events on the longest path (J3), dated on the data date: employer and contractor
    await pg.evaluate(async () => {
      const { createStore } = await import('/src/projects/store.js');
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
    ok(await ganttSnap(pg) === before.gantt, 'Gantt unchanged');
    ok(await projectsSnap(pg) === before.projects, 'Projects tab unchanged');
  },
};

// run the named sections (all when none) in fresh contexts; ok(cond, msg) reports, errors collects page errors
export async function runAnalysisChecks(browser, ok, errors, names) {
  for (const name of names && names.length ? names : Object.keys(SECTIONS)) {
    console.log('\n== ' + name);
    const { ctx, pg } = await fresh(browser, errors);
    try { await SECTIONS[name](pg, ok); } catch (e) { ok(false, name + ' threw: ' + e.message.split('\n')[0]); }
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
