// UI smoke of the optimisation run in F80 Scenarios (OPT-007, OPT-008, OPT-009, RPL-001) and the drag table download of F06 (DRG-003).
// Usage: npx vite --port 33183 & UI_URL=http://localhost:33183 node scripts/test-pl2-optim-ui.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const BASE = process.env.UI_URL || 'http://localhost:33183';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (f, sel) => { await pg.goto(BASE + '/ws-harness.html?f=' + f); await pg.waitForSelector(sel, { timeout: 30000 }); await pg.waitForTimeout(500); };
const click = (sel) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) throw new Error('no ' + q); e.click(); }, sel);
const soft = () => pg.evaluate(() => window.__wsApp.project.activities.reduce((s, a) => s + (a.preds || []).filter(l => l.soft).length, 0));
const saved = async (sel) => { const [d] = await Promise.all([pg.waitForEvent('download', { timeout: 15000 }), click(sel)]); return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'latin1') }; };

console.log('F80 Optimize as scenario');
await open('F80', '[data-testid=f80]');
const before = await pg.evaluate(() => { const a = window.__wsApp; return { cpm: a.E.solveCPM(a.project).makespan, lst: a.E.airl(a.project, a.E.makeOrder(a.project, 'LST')).makespan }; });
await click('[data-testid=f80-optimise]');
await pg.waitForSelector('[data-testid=f80-eval]', { timeout: 30000 });
const sc = await pg.evaluate(() => { const a = window.__wsApp, s = a.scenarios[0], p = { ...s.project, calendars: s.project.calendars || a.project.calendars }; return { n: a.scenarios.length, id: s.id, run: s.run, creator: s.creator, name: s.name, runs: [...new Set(s.project.activities.flatMap(x => x.preds.filter(l => l.soft).map(l => l.run)))], cpm: a.E.solveCPM(p).makespan }; });
ok(sc.n === 1 && sc.creator === 'agent' && sc.run === sc.id, 'OPT-007: the run is a new scenario (' + sc.name + ')');
ok(sc.runs.length === 1 && sc.runs[0] === sc.id, 'OPT-008: its sequence is soft links tagged with the run id');
ok(sc.cpm > before.cpm && sc.cpm <= before.lst, 'the CPM of the scenario is a levelled plan no longer than the rule-based one (' + before.cpm + ' -> ' + sc.cpm + ' <= ' + before.lst + ')');
ok((await pg.$$('[data-testid=f80-eval] tbody tr')).length >= 4 && (await pg.$$('[data-testid=f80-caveats] li')).length >= 1, 'cost breakdown table and caveats on screen');
ok((await pg.$$('[data-testid=f80-review] tbody tr')).length > 0 && (await soft()) === 0, 'the change set is listed for review; the open schedule is untouched before Accept');
const x = await saved('[data-testid=f80-xer]');
ok(/\.xer$/.test(x.name) && x.text.includes('SOFT ' + sc.id) && x.text.includes('%T\tTASKPRED'), 'OPT-009: the XER download marks the soft relationships SOFT <run>');
await click('[data-testid=f80-merge]'); await pg.waitForTimeout(500);
ok((await soft()) > 0 && (await pg.evaluate(() => window.__wsApp.E.solveCPM(window.__wsApp.project).makespan)) === sc.cpm, 'Accept (merge all) puts the optimised sequence in the open schedule');
await click('[data-testid=f80-optimise]'); await pg.waitForFunction(() => window.__wsApp.scenarios.length === 2, null, { timeout: 30000 });
const again = await pg.evaluate(() => [...new Set(window.__wsApp.scenarios[1].project.activities.flatMap(a => a.preds.filter(l => l.soft).map(l => l.run)))]);
ok(again.length === 1 && again[0] !== sc.id, 'RPL-001 / OPT-008: Optimize again on the changed schedule replaces the old soft links with the new run');

console.log('F06 drag table download');
await open('F06', '[data-testid=f06-table]');
const csvBtn = await pg.$('[data-testid=f06-drag-csv]:not([disabled])');
if (csvBtn) {
  const c = await saved('[data-testid=f06-drag-csv]');
  ok(c.name === 'drag-table.csv' && /Activity,Name,Drag \((h|d)\),Total float \((h|d)\),Critical,Drag calendar\r\n/.test(c.text) && c.text.split('\n').length > 5, 'DRG-003: CSV of the table on screen');
  const xl = await saved('[data-testid=f06-drag-xlsx]');
  ok(xl.name === 'drag-table.xlsx' && xl.text.startsWith('PK'), 'DRG-003: XLSX of the table on screen');
} else ok(false, 'F06 drag download buttons are enabled on the demo project');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
