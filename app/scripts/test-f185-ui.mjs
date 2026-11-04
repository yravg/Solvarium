// F185 Recipes window browser smoke (ALICE parity, docs/roadmap/alice-parity.md) in the workspace dev harness (dev server, UI_URL), light and dark:
// empty state on the demo, a Recipe Matrix committed through the api, then Zones (placeholder model), From a BIM model (IFC file mapped to
// recipes), Adjacency kept sequence and What If (saturate, scenario row and scatter); no page or console errors.
// Usage: UI_URL=http://localhost:33033 node scripts/test-f185-ui.mjs   (browser only: on NOT_IN_CI in scripts/ci-suites.mjs)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const W = '[data-ws-harness="F185"] ';
const step = (rows) => "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + rows.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;';
let nid = 100;
const box = (cls, name, [x, y, z], [dx, dy, dz]) => { const p = nid++, b = nid++, r = nid++, s = nid++, e = nid++;
  return [`#${p}=IFCCARTESIANPOINT((${x},${y},${z}));`, `#${b}=IFCBOUNDINGBOX(#${p},${dx},${dy},${dz});`, `#${r}=IFCSHAPEREPRESENTATION($,'Body','BoundingBox',(#${b}));`,
    `#${s}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${r}));`, `#${e}=${cls}('g${e}',$,'${name}',$,$,#12,#${s},$);`]; };
const IFC = step(['#10=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCAXIS2PLACEMENT3D(#10,$,$);', '#12=IFCLOCALPLACEMENT($,#11);',
  ...box('IFCCOLUMN', 'Column C1', [0, 0, 0], [0.5, 0.5, 3]), ...box('IFCSLAB', 'Slab L1', [0, 0, 3], [10, 6, 0.3])]);

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, colorScheme: scheme });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* storage off */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const proj = () => pg.evaluate(() => window.__wsApi.project());
  try {
    await pg.goto(BASE + '/ws-harness.html?f=F185');
    await pg.waitForSelector(W + '[data-testid="f185-empty"]', { timeout: 60000 });
    ok(true, 'the demo shows the open-a-Recipe-Matrix state');
    await pg.click(W + '[data-testid="f185-autoparam"]'); await pg.waitForTimeout(500);
    const nModes = await pg.evaluate(() => Object.keys(((window.__wsApi.project().ext || {}).OPT || {}).cfg?.modes || {}).length);
    ok(nModes > 0 || /No task/.test(await pg.textContent(W + '[data-testid="f185-msg"]')), 'Give every task a crew range: ' + nModes + ' tasks with modes on the demo');
    const rate = pg.locator(W + '[data-testid^="f185-rate-"]').first();
    ok(await rate.count() === 1, 'production-rate inputs list the crews');
    await rate.fill('50'); await pg.click(W + '[data-testid="f185-rates-apply"]'); await pg.waitForTimeout(500);
    ok(/durations set from production rates|No duration changed/.test(await pg.textContent(W + '[data-testid="f185-msg"]')), 'Set durations from rates answers: ' + await pg.textContent(W + '[data-testid="f185-msg"]'));
    await pg.evaluate(async () => {
      const M = await import('/src/analysis/alice/recipeMatrix.js');
      const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
      const model = M.parseRecipeMatrix([H, ['Column', 1, 'Erect', '^FS,$FS', 'Steel Crew', 1, 1, '8'], ['Slab', 1, 'Form', '^FS', 'Carpenters', 1, 1, 'el.$.Area/25'], ['Slab', 2, 'Pour', '1FS,$FS', 'Concrete Crew', 1, 1, 'el.$.Area/50']],
        [['Crew', 'Qty. Available', '$/ hour'], ['Steel Crew', 1, 60], ['Carpenters', 2, 50], ['Concrete Crew', 1, 80]]);
      window.__wsApi.commit(M.recipeProject(model).project, 'smoke recipes');
    });
    await pg.waitForSelector(W + '[data-testid="f185-list"]');
    ok(await pg.locator(W + '[data-testid^="f185-recipe-"]').count() === 2, 'two recipes listed');

    await pg.click(W + '[data-testid="tab-zones"]');
    await pg.fill(W + '[data-testid="f185-ph-qty"]', 'Area = 1200');
    await pg.click(W + '[data-testid="f185-ph-build"]');
    await pg.waitForSelector(W + '[data-testid="f185-rezone"]');
    let p = await proj();
    ok(p.alice.placeholder && p.alice.elements.length === 18, 'placeholder model: 3 levels x 3 sections x 2 recipes = ' + p.alice.elements.length);
    await pg.click(W + '[data-testid="f185-rz-run"]');
    ok(await pg.locator(W + 'tr[data-testid^="f185-rz-"]').count() === 6, 're-zoning sweep lists 1 to 6 sections');

    await pg.setInputFiles(W + '[data-testid="f185-ifc"] input[type=file]', { name: 'model.ifc', mimeType: 'text/plain', buffer: Buffer.from(IFC) });
    await pg.waitForSelector(W + '[data-testid="f185-ifc-map-IfcSlab"]');
    ok(await pg.inputValue(W + '[data-testid="f185-ifc-map-IfcSlab"]') === 'Slab', 'IFC classes are mapped to recipes by name');
    await pg.click(W + '[data-testid="f185-ifc-build"]'); await pg.waitForTimeout(500);
    p = await proj();
    ok(p.activities.some(a => a.id === 'Slab_L.2') && p.activities.find(a => a.id === 'Slab_L.^').preds.some(l => l.id === 'Column_C.1'), 'baseline from the model: the slab follows the column it stands on');

    await pg.click(W + '[data-testid="tab-adjacency"]');
    await pg.fill(W + '[data-testid="f185-seq-text"]', 'Column_C > Slab_L');
    await pg.click(W + '[data-testid="f185-seq-save"]'); await pg.waitForTimeout(500);
    p = await proj();
    ok(JSON.stringify(p.alice.sequences) === '[["Column_C","Slab_L"]]', 'kept sequence saved');

    await pg.click(W + '[data-testid="tab-whatif"]');
    await pg.check(W + '[data-testid="f185-wi-saturate"]');
    await pg.click(W + '[data-testid="f185-wi-run"]');
    await pg.waitForSelector(W + '[data-testid="f185-scatter"]');
    ok(await pg.locator(W + '[data-testid^="f185-sc-w"]').count() === 1 && await pg.locator(W + '[data-testid="f185-card"]').count() === 1, 'What If: scenario row, scatter and card');
  } catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
