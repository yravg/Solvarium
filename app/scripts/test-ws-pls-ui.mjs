// UI smoke of F80 (scenarios, derived schedules, bookmarks) and the URL view state in the workspace dev harness.
// Usage: npx vite --port 33180 & UI_URL=http://localhost:33180 node scripts/test-ws-pls-ui.mjs   (one browser script at a time: .checkpoints/browser.lock)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33180';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (suffix = '') => {
  await pg.goto(BASE + '/ws-harness.html?f=F80' + suffix);
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForTimeout(500);
};
const click = (sel) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) throw new Error('no ' + q); e.click(); }, sel);
const fill = async (sel, v) => { await pg.fill(sel, v); };
const setDur = (id, d) => pg.evaluate(([id, d]) => { const a = window.__wsApi, p = a.project(); return a.commit({ ...p, activities: p.activities.map(x => (x.id === id ? { ...x, dur: d } : x)) }, 'dur').ok; }, [id, d]);
const durOf = (list, id) => pg.evaluate(([list, id]) => { const l = list === 'live' ? [window.__wsApp.project] : window.__wsApp.scenarios.map(s => s.project); return l.map(p => p.activities.find(x => x.id === id).dur); }, [list, id]);

console.log('F80 scenarios');
await open();
const ID = await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.dur > 2).id);
const d0 = (await durOf('live', ID))[0];
await fill('[data-testid=f80-name]', 'A'); await click('[data-testid=f80-new]');
await pg.waitForSelector('[data-testid=f80-list] tbody tr');
ok((await pg.$$('[data-testid=f80-list] tbody tr')).length === 1, 'fork creates one scenario row');
let sc = await pg.evaluate(() => window.__wsApp.scenarios[0]);
ok(sc.parent === null && sc.creator === 'user' && sc.name === 'A' && sc.base.length > 5, 'scenario carries parent, creator, name and base');
await click('[data-testid=f80-switch-' + sc.id + ']'); await pg.waitForTimeout(300);
ok(await setDur(ID, d0 + 4), 'edit through api.commit'); await pg.waitForTimeout(300);
await click('[data-testid=f80-row-' + sc.id + '] td button'); await pg.waitForTimeout(200);
await click('[data-testid=f80-saveopen]'); await pg.waitForSelector('[data-testid=f80-review]');
ok((await pg.innerText('[data-testid=f80-review]')).includes(String(d0 + 4)), 'Review edits lists the duration change with before and after');
ok((await pg.innerText('[data-testid=f80-blocked]')).length > 0, 'merge into the open schedule is blocked while the scenario is on screen');
await pg.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/f80.png' : undefined }).catch(() => {});
// B forks from A, edit again, merge the one item back into A
await fill('[data-testid=f80-name]', 'B'); await click('[data-testid=f80-new]'); await pg.waitForTimeout(300);
sc = await pg.evaluate(() => window.__wsApp.scenarios.map(s => ({ id: s.id, name: s.name, parent: s.parent })));
const B = sc.find(s => s.name === 'B'), A = sc.find(s => s.name === 'A');
ok(B.parent === A.id, 'B has A as parent (A was active)');
await click('[data-testid=f80-switch-' + B.id + ']'); await pg.waitForTimeout(300);
ok(await setDur(ID, d0 + 9), 'second edit'); await pg.waitForTimeout(300);
await click('[data-testid=f80-row-' + B.id + '] td button'); await click('[data-testid=f80-saveopen]');
await pg.waitForSelector('[data-testid=f80-review] input[type=checkbox]');
await click('[data-testid=f80-review] input[type=checkbox]'); await click('[data-testid=f80-accept]'); await pg.waitForTimeout(300);
const durs = await durOf('scn', ID);
ok(durs[0] === d0 + 9, 'accepting the item pushed the change into the parent scenario (A now ' + durs[0] + ')');
ok((await pg.innerText('[data-testid=f80-msg]')).length > 0, 'merge confirmation shown');
await click('[data-testid=f80-cmp-' + A.id + ']'); await pg.waitForSelector('[data-testid=f80-compare]');
ok((await pg.$$('[data-testid=f80-compare] tbody tr')).length === 2, 'comparison table: parent row plus the ticked scenario');
// finish chart, moved-activity chart and the Excel scenario book (B is on screen, A is ticked)
ok((await pg.$$('[data-testid=f80-viz] button')).length === 3 && await pg.$eval('[data-testid=f80-viz-open]', e => e.disabled), 'finish chart: the open schedule and both scenarios');
ok((await pg.$$('[data-testid=f80-two-chart] button')).length >= 1, 'moved-activity chart draws a bar per mover');
const [dl] = await Promise.all([pg.waitForEvent('download'), click('[data-testid=f80-book]')]);
const { unzipSync, strFromU8 } = await import('fflate');
const tabs = [...strFromU8(unzipSync(new Uint8Array((await import('node:fs')).readFileSync(await dl.path())))['xl/workbook.xml']).matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
ok(/-scenarios\.xlsx$/.test(dl.suggestedFilename()) && tabs.join() === 'Impact summary,Scope and key dates,Summary,Changes,B,A', 'Export Excel downloads the scenario book (' + dl.suggestedFilename() + ': ' + tabs.join(', ') + ')');
// SCN-001 case impact layout: SIMOP and description on the selected scenario (B), a weather variant forked from A; the book carries them
await click('[data-testid=f80-row-' + B.id + '] td button'); await pg.waitForSelector('[data-testid=f80-simop]');
await pg.fill('[data-testid=f80-simop]', 'Potential SIMOPS DSV and PLB'); await pg.fill('[data-testid=f80-note]', 'Two weeks more on the tie-in'); await pg.waitForTimeout(200);
ok(await pg.evaluate(() => { const s = window.__wsApp.scenarios.find(x => x.name === 'B'); return s.simop === 'Potential SIMOPS DSV and PLB' && s.note === 'Two weeks more on the tie-in'; }), 'SIMOP and description are saved on the scenario entry');
await pg.selectOption('[data-testid=f80-variant]', A.id); await fill('[data-testid=f80-name]', ''); await click('[data-testid=f80-new]'); await pg.waitForTimeout(300);
const W = await pg.evaluate(() => window.__wsApp.scenarios.find(s => s.variant === 'weather'));
ok(W && W.variantOf === A.id && /A with monsoon/.test(W.name) && !!(await pg.$('[data-testid=f80-wv-' + W.id + ']')), 'fork as a weather variant of A: variantOf set, named "A with monsoon", chip in the list');
const [dl2] = await Promise.all([pg.waitForEvent('download'), click('[data-testid=f80-book]')]);
const pkg2 = unzipSync(new Uint8Array((await import('node:fs')).readFileSync(await dl2.path()))), sst = strFromU8(pkg2['xl/sharedStrings.xml'] || new Uint8Array()), s1 = strFromU8(pkg2['xl/worksheets/sheet1.xml']);
const txt2 = sst + s1;
// the construction demo has no key date, so the SIMOP column has its heading and no row; the note goes to the Notes rows
ok(/SIMOP activity/.test(txt2) && /Weather · A with monsoon/.test(txt2) && /Scenario #\d: B/.test(txt2) && /Two weeks more on the tie-in/.test(txt2), 'the Impact summary has the SIMOP column, the weather block of the variant and the "Scenario #n" notes with the description');
// scenario dates are a levelled plan (AIRL) unless the planner picks CPM; the limit of kept scenarios is set here too
const vizOf = () => pg.$$eval('[data-testid=f80-viz] button', bs => bs.map(b => parseInt(b.querySelector('.c4-mono').textContent, 10)));
const cpmOf = () => pg.evaluate(() => { const a = window.__wsApp; return a.span(a.E.solveCPM(a.project)); });
const lev = await vizOf();
ok(await pg.$eval('[data-testid=f80-engine]', e => e.value) === 'airl' && lev[0] > await cpmOf(), 'scenario dates default to the AIRL levelled plan (' + lev[0] + ' against CPM ' + await cpmOf() + ')');
await pg.selectOption('[data-testid=f80-engine]', 'cpm'); await pg.waitForTimeout(300);
ok((await vizOf())[0] === await cpmOf(), 'CPM chosen: the same rows on CPM dates');
await pg.selectOption('[data-testid=f80-engine]', 'airl'); await pg.waitForTimeout(300);
ok((await vizOf()).join() === lev.join(), 'back to AIRL: the levelled dates again');
await pg.uncheck('[data-testid=f80-keepall]'); await pg.fill('[data-testid=f80-cap]', '2'); await pg.waitForTimeout(200);
ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F40.backups'))) === 2 && !!(await pg.$('[data-testid=f80-cap-full]')), 'Scenarios kept: writes the Workplace setting and warns at the limit');
await pg.fill('[data-testid=f80-cap]', '10'); await pg.check('[data-testid=f80-keepall]'); await pg.waitForTimeout(200);
ok(/3/.test(await pg.innerText('[data-testid=f80-msg]')), 'the message counts the Gantt sheets written (B on screen, A, A with monsoon)');
// derived: B was forked from A before A took the merge, so it is Outdated
await click('[data-testid=tab-derived]'); await pg.waitForTimeout(300);
const derivedText = await pg.innerText('[data-testid=f80-derived], [data-testid=f80-dnone]').catch(() => '');
ok(derivedText.length > 0, 'derived tab renders (' + derivedText.replace(/\s+/g, ' ').slice(0, 60) + ')');

console.log('Bookmarks and URL state');
await click('[data-testid=tab-bm]'); await fill('[data-testid=f80-bmname]', 'My view'); await click('[data-testid=f80-bmadd]');
await pg.waitForSelector('[data-testid=f80-bms]');
ok((await pg.innerText('[data-testid=f80-bms]')).includes('My view'), 'bookmark saved with its name');
await pg.evaluate(() => window.__wsApp.setState({ tab: 'data' })); await pg.waitForTimeout(400);
ok(await pg.evaluate(() => window.location.hash.includes('tab=data')), 'switching tab writes the address (' + (await pg.evaluate(() => window.location.hash)) + ')');
await open('#tab=gantt'); await pg.waitForTimeout(800);
ok(await pg.evaluate(() => window.__wsApp.state.tab === 'gantt'), 'a link with #tab=gantt reopens the Gantt');
await open('#tab=%3Cscript%3E&sc=nope'); await pg.waitForTimeout(500);
ok(await pg.evaluate(() => window.__wsApp.state.tab !== '<script>'), 'an unknown tab in a link is ignored');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
