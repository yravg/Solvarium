// Captures the real app (:33033) for the Intelligent Scheduling canvas: the 1km road demo Gantt for the chrome slices, and the Recipes
// window (F185) Zones tab in the workspace harness, light and dark, for the Before views. Design source, not part of the app.
// Usage: node capture.mjs [base]   then node build.mjs && node ../dash-canvas/render.mjs <project> <renders>
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const BASE = process.argv[2] || 'http://localhost:33033';
const IMG = fileURLToPath(new URL('project/img/', HERE));
const b = await chromium.launch(), errs = [];
// two-recipe sample so the Recipes window (F185) leaves its empty state
const sample = (pg) => pg.evaluate(async () => {
  const M = await import('/src/analysis/alice/recipeMatrix.js');
  const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
  window.__wsApi.commit(M.recipeProject(M.parseRecipeMatrix([H, ['Columns', 1, 'Erect', '^FS,$FS', 'Steel Crew', 1, 1, '8'], ['Slab', 1, 'Pour', '^FS,$FS', 'Concrete Crew', 1, 1, '16']], [['Crew', 'Qty. Available', '$/ hour'], ['Steel Crew', 1, 60], ['Concrete Crew', 1, 80]])).project, 'board sample');
});
const skip = () => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* storage off */ } };
{ const ctx = await b.newContext({ viewport: { width: 1528, height: 960 }, deviceScaleFactor: 1, colorScheme: 'light' });
  await ctx.addInitScript(skip);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '#p=SP-ROAD-5&v=Update+1&tab=gantt'); await pg.waitForSelector('.gtop', { timeout: 90000 });
  await pg.waitForTimeout(6000);
  await pg.screenshot({ path: IMG + 'b-gantt.png' });
  await ctx.close(); }
for (const scheme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 691 }, deviceScaleFactor: 1, colorScheme: scheme });
  await ctx.addInitScript(skip);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/ws-harness.html?f=F185');
  await pg.waitForSelector('[data-ws-harness="F185"] [data-testid="f185-empty"]', { timeout: 90000 });
  await sample(pg);
  await pg.click('[data-ws-harness="F185"] [data-testid="tab-zones"]'); await pg.waitForSelector('[data-testid="f185-zones"]');
  await pg.screenshot({ path: IMG + 'b-f185-zones-' + scheme + '.png' });
  await ctx.close();
}
// Before views of the screens the Intelligent Scheduling boards change: each window alone in the harness, light, 1100 x 691
for (const f of ['F01', 'F19', 'F49', 'F72', 'F18', 'F05']) {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 691 }, deviceScaleFactor: 1, colorScheme: 'light' });
  await ctx.addInitScript(skip);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(f + ': ' + e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForSelector(`[data-ws-harness="${f}"]`, { timeout: 90000 }); await pg.waitForTimeout(2500);
  await pg.screenshot({ path: IMG + 'b-' + f.toLowerCase() + '.png' });
  await ctx.close();
}
// Generate tab boards (IS21..IS28): the Assure ribbon, and each step's landing screen
{ const ctx = await b.newContext({ viewport: { width: 1528, height: 960 }, deviceScaleFactor: 1, colorScheme: 'light' });
  await ctx.addInitScript(skip);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '#p=SP-ROAD-5&v=Update+1&tab=gantt'); await pg.waitForSelector('.gtop', { timeout: 90000 }); await pg.waitForTimeout(5000);
  await pg.click('[data-testid="hdr-group-fuse"]'); await pg.waitForTimeout(1500);
  await pg.screenshot({ path: IMG + 'b-ribbon-assure.png', clip: { x: 0, y: 0, width: 1528, height: 200 } });
  await ctx.close(); }
for (const [f, tab, name] of [['F186', '', 'b-f186'], ['F90', '', 'b-f90'], ['F12', 'ifc', 'b-f12-ifc'], ['F185', 'recipes', 'b-f185-recipes'], ['F185', 'whatif', 'b-f185-whatif']]) {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 691 }, deviceScaleFactor: 1, colorScheme: 'light' });
  await ctx.addInitScript(skip);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(f + ': ' + e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForSelector(`[data-ws-harness="${f}"]`, { timeout: 90000 }); await pg.waitForTimeout(2500);
  if (f === 'F185') { await pg.waitForSelector('[data-testid="f185-empty"]'); await sample(pg); await pg.waitForTimeout(1200); }
  if (tab) { const t = pg.locator(`[data-ws-harness="${f}"] [data-testid="tab-${tab}"], [data-ws-harness="${f}"] [data-testid="${f.toLowerCase()}-tab-${tab}"]`); if (await t.count()) { await t.first().click(); await pg.waitForTimeout(1200); } else errs.push(f + ': no tab-' + tab); }
  await pg.screenshot({ path: IMG + name + '.png' });
  await ctx.close();
}
console.log('errs', errs.slice(0, 3));
await b.close();
