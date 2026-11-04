// Captures the real app (:33033) for the IFC / BIM 3D canvas: the F12 IFC 4D tab (empty, schematic tiles, 3D box view) with a synthetic
// two-storey frame built here (no client file). Chrome slices and the Assure ribbon are copied from ../is-canvas (same day, same build).
// Usage: node capture.mjs [base]   then node build.mjs && node ../dash-canvas/render.mjs <project> <renders>
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { writeFileSync } from 'fs';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const BASE = process.argv[2] || 'http://localhost:33033';
const IMG = fileURLToPath(new URL('project/img/', HERE));
// one synthetic element: class, name, origin x y z, plan size a x b, height h (IfcExtrudedAreaSolid over a rectangle)
let n = 100; const el = (cls, name, x, y, z, a, b, h) => { const i = n; n += 10; return [
  `#${i}=IFCCARTESIANPOINT((${x}.,${y}.,${z}.));`, `#${i + 1}=IFCAXIS2PLACEMENT3D(#${i},$,$);`, `#${i + 2}=IFCLOCALPLACEMENT($,#${i + 1});`, `#${i + 9}=IFCCARTESIANPOINT((0.,0.,0.));`, `#${i + 8}=IFCAXIS2PLACEMENT3D(#${i + 9},$,$);`,
  `#${i + 3}=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${a}.,${b}.);`, `#${i + 4}=IFCEXTRUDEDAREASOLID(#${i + 3},#${i + 8},$,${h}.);`, `#${i + 5}=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#${i + 4}));`,
  `#${i + 6}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${i + 5}));`, `#${i + 7}=${cls}('g${i}',$,'${name}',$,$,#${i + 2},#${i + 6},$);`]; };
const rows = [];
for (const [lv, z] of [[1, 0], [2, 4]]) {
  rows.push(...el('IFCSLAB', `Slab L${lv}`, 6, 4, z, 12, 8, 0));
  for (const [x, y] of [[1, 1], [11, 1], [1, 7], [11, 7]]) rows.push(...el('IFCCOLUMN', `Column L${lv}`, x, y, z, 1, 1, 4));
  rows.push(...el('IFCWALL', `Wall L${lv}`, 6, 0, z, 12, 1, 3), ...el('IFCWALL', `Wall L${lv}`, 0, 4, z, 1, 8, 3));
}
rows.push(...el('IFCSLAB', 'Roof slab', 6, 4, 8, 12, 8, 1));
const ifc = `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${rows.join('\n')}\nENDSEC;\nEND-ISO-10303-21;`;
const skip = () => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* storage off */ } };
const b = await chromium.launch(), errs = [];
const ctx = await b.newContext({ viewport: { width: 1100, height: 691 }, deviceScaleFactor: 1, colorScheme: 'light' });
await ctx.addInitScript(skip);
const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
const T = (s) => `[data-testid="${s}"]`;
await pg.goto(BASE + '/ws-harness.html?f=F12&props=' + encodeURIComponent(JSON.stringify({ tab: 'ifc' })));
await pg.waitForSelector(T('f12-ifc'), { timeout: 90000 }); await pg.waitForTimeout(1500);
await pg.screenshot({ path: IMG + 'b-f12-empty.png' });
// the app's own component CSS (styles.css tokens, B1 skin, c07 kit, imex) as loaded by the harness: the After bodies use these real classes (c7-btn, c7-chip, c7-sec, c7-tabs, c7-seg)
const css = await pg.evaluate(() => [...document.styleSheets].map(s => { try { return [...s.cssRules].filter(r => r.selectorText ? /c7-|imx-|^:root/.test(r.selectorText) : /c7-|imx-/.test(r.cssText) || r.type === 5).map(r => r.cssText).join(String.fromCharCode(10)); } catch { return ''; } }).join(String.fromCharCode(10)));
writeFileSync(fileURLToPath(new URL('project/app.css', HERE)), '/* Dumped from the running app (ws-harness F12, ' + BASE + ') by capture.mjs. Do not edit; re-run capture.mjs. */' + String.fromCharCode(10) + css);
await pg.setInputFiles(T('f12-ifc-file'), { name: 'Two-storey frame.ifc', mimeType: 'text/plain', buffer: Buffer.from(ifc) });
await pg.waitForSelector(T('f12-ifc-table')); await pg.click(T('f12-ifc-auto')).catch(() => {}); await pg.waitForTimeout(800);
await pg.screenshot({ path: IMG + 'b-f12-tiles.png' });
await pg.locator(T('f12-ifc-view-3d')).check({ force: true }); await pg.waitForSelector(T('f12-ifc-3d-canvas')); await pg.waitForTimeout(800);
await pg.locator(T('f12-ifc-3d')).scrollIntoViewIfNeeded();
await pg.screenshot({ path: IMG + 'b-f12-3d.png' });
await ctx.close();
console.log('errs', errs.slice(0, 3));
await b.close();
