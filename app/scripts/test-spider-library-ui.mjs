// The Projects tab's "Project folders" shelf with a real folder: a temporary folder (mkdtemp) with synthetic Spider JSON written by this script, named in
// app/library.local.json (the existing mechanism, gitignored; an existing file is saved and put back), served by the dev / preview server's /api/library.
// Opening a Spider file from the shelf must keep the Spider source, show the calculation-profile chip and give the parity card (its exported values are
// compared with the live Spider CPM); "+ My projects" must keep the source in the saved version too. No client data: the files are made up here.
//
// Usage: node scripts/test-spider-library-ui.mjs    (npm run dev first, or UI_URL=... on a server that reads this checkout's app/library.local.json)
import { chromium } from 'playwright';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, act, link, sd } from './spider-synth.mjs';

import { openTab as openTab0, activeTab } from './nav-lib.mjs';
// E-05: the synthetic Spider file lists a user, so the project asks who you are once it is open; the user has no passphrase and signs in
const openTab = async (p, n) => { const g = p.locator('[data-testid="login-submit"]'); if (await g.count()) await g.click(); return openTab0(p, n); };
const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });

// hand-computed values Spider "exported": A 16 h then B 8 h on CAL from Mon 08:00, both critical (the parity file of test-spider-ui.mjs)
const parityFile = () => build({
  acts: [act('A', 16, { Name: 'Bulk excavation', AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 2, 17), AlapStart: sd(2024, 1, 1, 8), AlapFin: sd(2024, 1, 2, 17), Reserv: '0', f_FreeReservH: '0', f_Critical: '1' }),
    act('B', 8, { Name: 'Piling works', AsapStart: sd(2024, 1, 3, 8), AsapFin: sd(2024, 1, 3, 17), AlapStart: sd(2024, 1, 3, 8), AlapFin: sd(2024, 1, 3, 17), Reserv: '0', f_FreeReservH: '0', f_Critical: '1' })],
  links: [link('A', 'B')],
  over: { obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 3, 17), DurPlan: '24' }], resources: [res('R1', 1)], assigns: [asg('A', 'R1')] },
});
const plainFile = () => build({ acts: [act('S', 0, { Name: 'Start' }), act('X', 8, { Name: 'Site clearing' }), act('Y', 16, { Name: 'Drainage trenching' })], links: [link('S', 'X'), link('X', 'Y')], over: { resources: [res('R1', 1)], assigns: [asg('X', 'R1')] } });

const dir = mkdtempSync(join(tmpdir(), 'schedmate-library-'));
mkdirSync(join(dir, 'sub'));
writeFileSync(join(dir, 'parity-check.json'), JSON.stringify(parityFile()));
writeFileSync(join(dir, 'sub', 'plain-plan.json'), JSON.stringify(plainFile()));
writeFileSync(join(dir, 'notes.txt'), 'not a schedule');
writeFileSync(join(dir, 'road.json'), readFileSync(fileURLToPath(new URL('../public/uploads/solvarium-demo/corridor_1.json', import.meta.url)))); // the road demo shipped in the repo: costs, materials, structures
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const before = { p: sha(join(dir, 'parity-check.json')), q: sha(join(dir, 'sub', 'plain-plan.json')) };

const CFG = fileURLToPath(new URL('../library.local.json', import.meta.url));
const saved = existsSync(CFG) ? readFileSync(CFG, 'utf8') : null;
const restore = () => { try { if (saved === null) rmSync(CFG, { force: true }); else writeFileSync(CFG, saved); } catch { /* best effort */ } try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } };
process.on('exit', restore);
writeFileSync(CFG, JSON.stringify({ folders: [dir] }));

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 940 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 160)); });
  const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
  const lab = async (name) => await openTab(pg, name);;

  console.log('the shelf lists the folder');
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="home-shelf-folders"]');
  await pg.waitForSelector('[data-testid="folder-library"]', { timeout: 15000 });
  ok((await text('.projects-lead:has(+ [data-testid="folder-library"])')).includes(dir.replace(/\\/g, '/')) || (await pg.innerText('body')).includes('schedmate-library-'), 'the shelf names the temporary folder');
  ok(/Spider Project\s*3/.test(await text('[data-testid="lib-cat-spider"]')), 'the Spider category counts the three .json files: ' + await text('[data-testid="lib-cat-spider"]'));
  await pg.click('[data-testid="lib-cat-spider"]');
  ok(await pg.isVisible('[data-testid="lib-file-parity-check.json"]'), 'parity-check.json is listed');
  ok(/read in place, nothing copied/.test(await pg.innerText('body')), 'the shelf says files are read in place');

  console.log('Open: the Spider file is imported in place');
  await pg.click('[data-testid="lib-file-parity-check.json"] button:text-is("Open")');
  await pg.waitForSelector('[data-testid="calc-chip"]', { timeout: 15000 });
  await pg.waitForTimeout(400);
  ok(/Spider/.test(await text('[data-testid="calc-chip"]')), 'the calculation-profile chip reads Spider: ' + await text('[data-testid="calc-chip"]'));
  const panel = await pg.$('button[title="Close"]');
  if (panel) { ok(/Spider source kept/.test(await pg.innerText('body')), 'the import panel says the Spider source is kept'); await panel.click(); }
  await openTab(pg, 'Gantt');
  await pg.waitForSelector('[data-testid="gt-row-A"]');
  ok(/Spider minute CPM/.test(await text('[data-testid="calc-stamp"], [data-testid="calc-chip"]')), 'the KPI stamp names the Spider minute CPM: ' + await text('[data-testid="calc-stamp"], [data-testid="calc-chip"]'));
  ok(await text('[data-testid="gt-row-A"] [data-testid="gt-cell-fd"]') === '02/01/24 17:00', 'the Gantt shows the Spider minute dates (A finishes 02/01/24 17:00)');
  await lab('Validation');
  await pg.waitForSelector('[data-testid="spider-parity-card"]');
  ok(await pg.getAttribute('[data-testid="spider-parity-state"]', 'data-state') === 'passed', 'the parity card compares the exported values with the live Spider CPM: passed');
  ok(/2\/2/.test(await text('[data-testid="spider-parity-activities"]')), 'both activities match: ' + await text('[data-testid="spider-parity-activities"]'));

  await openTab(pg, 'Projects'); await pg.click('[data-testid="home-shelf-folders"]'); await pg.waitForSelector('[data-testid="folder-library"]'); await pg.click('[data-testid="lib-cat-spider"]');
  await pg.click('[data-testid="lib-file-road.json"] button:text-is("Open")'); await pg.waitForTimeout(1500);
  { const c = await pg.$('button[title="Close"]'); if (c) await c.click(); }
  console.log('windows beside a Spider project show its own data, never the demo (Riverside / House A)');
  for (const id of ['F46', 'F57', 'F58', 'F59', 'F68']) {
    await pg.evaluate((w) => window.dispatchEvent(new CustomEvent('airl-ws-open', { detail: { id: w, props: null } })), id);
    await pg.waitForSelector('[data-testid="ws-pane-' + id + '"]', { timeout: 15000 }); await pg.waitForTimeout(700);
    // example loaders are buttons the user chooses; only data shown by default counts
    const t = (await pg.evaluate((q) => { const c = document.querySelector(q).cloneNode(true); c.querySelectorAll('button').forEach((b) => b.remove()); return c.innerText; }, '[data-testid="ws-pane-' + id + '"]')).replace(/\s+/g, ' ');
    ok(!/Riverside|House A|LAB.*EXC/.test(t), id + ' shows no demo content');
  }

  console.log('a file in a sub folder, saved as a project: the version keeps the source');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="home-shelf-folders"]');
  await pg.waitForSelector('[data-testid="folder-library"]');
  await pg.click('[data-testid="lib-cat-spider"]');
  await pg.click('.pj-lib .yr-files__dir[title="sub"]');
  await pg.click('[data-testid="lib-file-plain-plan.json"] .linkish:text-is("+ My projects")');
  await pg.waitForSelector('[data-testid="calc-chip"]', { timeout: 15000 });
  await pg.waitForTimeout(500);
  const p2 = await pg.$('button[title="Close"]'); if (p2) await p2.click();
  ok(/Spider/.test(await text('[data-testid="calc-chip"]')), 'chip: Spider');
  await pg.reload(); await pg.waitForSelector('.gtop'); await pg.waitForSelector('[data-testid="calc-chip"]', { timeout: 15000 });
  await openTab(pg, 'Gantt');
  await pg.waitForSelector('[data-testid="gt-row-X"]');
  ok(/Spider/.test(await text('[data-testid="calc-chip"]')) && await text('[data-testid="gt-row-X"] [data-testid="gt-cell-fd"]') === '01/01/24 17:00', 'after a reload the saved version still runs on the Spider source (X finishes 01/01/24 17:00)');
  await lab('Validation');
  await pg.waitForSelector('[data-testid="spider-parity-card"]');
  ok(await pg.getAttribute('[data-testid="spider-parity-state"]', 'data-state') === 'nothing', 'its parity card says there is nothing exported to compare (the file has no Spider results)');

  console.log('nothing was copied or changed');
  ok(sha(join(dir, 'parity-check.json')) === before.p && sha(join(dir, 'sub', 'plain-plan.json')) === before.q, 'the files in the folder are byte-identical');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} finally {
  await browser.close();
  restore();
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
