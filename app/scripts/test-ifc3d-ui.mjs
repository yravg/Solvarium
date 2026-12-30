// UI smoke of the I-09 3D IFC viewer (F12 Export, IFC 4D binding tab) through the workspace dev harness. Synthetic data only: the harness demo project and an IFC built here.
// Covers the Schematic / 3D switch (default Schematic, persisted on the project), canvas drawing, mouse orbit + wheel zoom, keyboard orbit, reduced motion, state colours at the
// 4D date, click-to-select, the supported-schema list and refusal, the BIM edition lock and recovery from a saved snapshot.
// Usage: UI_URL=http://localhost:33129 node scripts/test-ifc3d-ui.mjs      (node node_modules/vite/bin/vite.js --port 33129 first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33129';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, reducedMotion: 'reduce' });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => '[data-testid="' + sel + '"]';
const text = async (sel) => (await pg.innerText(T(sel))).replace(/\s+/g, ' ').trim();
const openIfc = async () => {
  await pg.goto(BASE + '/ws-harness.html?f=F12&props=' + encodeURIComponent(JSON.stringify({ tab: 'ifc' })));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T('f12-ifc'), { timeout: 30000 });
};
const wall = (id, name, x, w) => [
  `#${id}0=IFCCARTESIANPOINT((${x}.,0.,0.));`, `#${id}1=IFCAXIS2PLACEMENT3D(#${id}0,$,$);`, `#${id}2=IFCLOCALPLACEMENT($,#${id}1);`,
  `#${id}3=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${w}.,2.);`, `#${id}4=IFCEXTRUDEDAREASOLID(#${id}3,#${id}1,$,6.);`, `#${id}5=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#${id}4));`,
  `#${id}6=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id}5));`, `#${id}7=IFCWALL('g${id}',$,'${name}',$,$,#${id}2,#${id}6,$);`,
];
const ifc = (schema, rows) => `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('${schema}'));\nENDSEC;\nDATA;\n${rows.join('\n')}\nENDSEC;\nEND-ISO-10303-21;`;
const synthetic = ifc('IFC4', [...wall(1, 'Alpha wall', 0, 4), ...wall(2, 'Bravo wall', 6, 4), "#99=IFCSLAB('gs',$,'Gamma slab',$);"]);
const camOf = () => pg.evaluate(() => { const c = document.querySelector('[data-testid="f12-ifc-3d-canvas"]'); return { yaw: +c.dataset.yaw, pitch: +c.dataset.pitch, zoom: +c.dataset.zoom, drawn: +c.dataset.drawn }; });
// the accent is teal and the panel cream, so a teal pixel (green and blue well above red) is a solid "done" face, shaded or not
const accentPixels = () => pg.evaluate(() => {
  const c = document.querySelector('[data-testid="f12-ifc-3d-canvas"]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, any = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3]) any++; if (d[i + 3] === 255 && d[i + 1] > d[i] + 25 && d[i + 2] > d[i] + 25) n++; }
  return { accent: n, any };
});

try {
  console.log('I-09 3D IFC viewer');
  await openIfc();
  ok(/IFC2X3, IFC4, IFC4X3/.test(await text('f12-ifc-schemas')), 'the supported schema list is shown before a file is opened');
  await pg.setInputFiles(T('f12-ifc-file'), { name: 'old.ifc', mimeType: 'text/plain', buffer: Buffer.from(ifc('IFC2X2_FINAL', wall(1, 'Alpha wall', 0, 4))) });
  await pg.waitForSelector(T('f12-ifc-msg'));
  ok(/IFC2X2_FINAL/.test(await text('f12-ifc-msg')) && /IFC2X3, IFC4, IFC4X3/.test(await text('f12-ifc-msg')), 'an unsupported schema is refused with its name and the supported list', await text('f12-ifc-msg'));
  ok(await pg.evaluate(() => !((window.__wsApp.project.ext || {}).F12)), 'a refused file leaves the project untouched');

  await pg.setInputFiles(T('f12-ifc-file'), { name: 'synthetic.ifc', mimeType: 'text/plain', buffer: Buffer.from(synthetic) });
  await pg.waitForSelector(T('f12-ifc-table'));
  ok(await pg.isChecked(T('f12-ifc-view-tiles')) && await pg.isVisible(T('f12-ifc-tiles')) && await pg.locator(T('f12-ifc-3d')).count() === 0, 'the default is the schematic tiles (as before)');
  await pg.locator(T('f12-ifc-view-3d')).check({ force: true });
  await pg.waitForSelector(T('f12-ifc-3d-canvas'));
  ok(await pg.locator(T('f12-ifc-tiles')).count() === 0, 'choosing 3D replaces the tiles');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F12.ifc.view === '3d'), 'the choice is kept on the project (ext.F12.ifc.view)');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F12.ifc.snapshot.elements.filter(e => e.box).length) === 2, 'the portable model snapshot stores both geometric elements');
  const c0 = await camOf();
  ok(c0.drawn === 2 && c0.yaw === 45 && c0.pitch === 35 && c0.zoom === 1, 'two element boxes drawn at the isometric home view', JSON.stringify(c0));
  ok(/1 elements have no box/.test(await text('f12-ifc-3d-nogeo')), 'the slab without geometry is reported', await text('f12-ifc-3d-nogeo'));
  ok((await accentPixels()).any > 500, 'the canvas has painted pixels');

  // keyboard
  await pg.focus(T('f12-ifc-3d-canvas'));
  await pg.keyboard.press('ArrowRight');
  const k1 = await camOf();
  ok(k1.yaw === 60, 'ArrowRight orbits 15 degrees', JSON.stringify(k1));
  await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('+');
  const k2 = await camOf();
  ok(k2.pitch === 50 && k2.zoom > 1, 'ArrowUp tilts and + zooms', JSON.stringify(k2));
  await pg.keyboard.press('Home');
  ok(JSON.stringify(await camOf()) === JSON.stringify(c0), 'Home returns to the isometric view');
  // mouse
  const box = await pg.locator(T('f12-ifc-3d-canvas')).boundingBox();
  await pg.mouse.move(box.x + 40, box.y + 40); await pg.mouse.down(); await pg.mouse.move(box.x + 140, box.y + 60, { steps: 4 }); await pg.mouse.up();
  const m1 = await camOf();
  ok(m1.yaw !== 45 && m1.pitch !== 35, 'dragging orbits the model', JSON.stringify(m1));
  await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pg.mouse.wheel(0, -300);
  ok((await camOf()).zoom > 1, 'the wheel zooms in');
  await pg.click(T('f12-ifc-3d-reset'));
  ok(JSON.stringify(await camOf()) === JSON.stringify(c0), 'Reset view returns to the home camera');
  // click selects the group
  const box2 = await pg.locator(T('f12-ifc-3d-canvas')).boundingBox();
  await pg.mouse.click(box2.x + box2.width / 2 - 80, box2.y + box2.height / 2 + 60);
  await pg.waitForFunction(() => document.querySelector('tr[aria-selected="true"]'), null, { timeout: 3000 }).catch(() => {});
  ok(await pg.locator('tr[aria-selected="true"]').count() === 1, 'clicking a box selects its group in the table');

  // state colours: bind Alpha wall to an activity that starts after day 0; the group is solid accent only once the activity is done
  const act = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return window.__wsApp.project.activities.find(a => a.dur > 0 && c.S[a.id] > 0 && c.F[a.id] > c.S[a.id]).id; });
  const row = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f12-ifc-row-"]')].findIndex(r => /Alpha/.test(r.innerText)));
  await pg.click(T('f12-ifc-pick-' + row)); await pg.selectOption(T('f12-ifc-act'), act); await pg.click(T('f12-ifc-bind'));
  await pg.fill(T('f12-ifc-day'), '0');
  const before = await accentPixels();
  await pg.fill(T('f12-ifc-day'), await pg.getAttribute(T('f12-ifc-day'), 'max'));
  const after = await accentPixels();
  ok(before.accent === 0 && after.accent > 200, 'a bound group turns solid at the activity finish (accent pixels ' + before.accent + ' -> ' + after.accent + ')');

  // Remount the viewer with the saved snapshot under a different file name.
  await pg.evaluate(() => { const e = window.__wsApp.project.ext.F12; window.__wsApi.setExt('F12', { ...e, ifc: { ...e.ifc, file: 'moved.ifc', view: '3d' } }, 'test'); });
  await pg.click(T('f12-tab-export')); await pg.click(T('f12-tab-ifc'));
  await pg.waitForSelector(T('f12-ifc-3d-canvas'));
  ok(await pg.isChecked(T('f12-ifc-view-3d')), 'a saved 3D view stays selected after remount');
  ok(await text('f12-ifc-file-name') === 'moved.ifc' && (await camOf()).drawn === 2 && (await accentPixels()).any > 500, 'the saved snapshot redraws both elements without reopening the file');
  await pg.locator(T('f12-ifc-view-tiles')).check({ force: true });
  await pg.waitForSelector(T('f12-ifc-tiles'));
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F12.ifc.view === 'tiles'), 'switching back to Schematic is kept too');

  // A legacy source with bindings but no snapshot still requires reopening.
  await pg.evaluate(() => {
    const e = window.__wsApp.project.ext.F12;
    const legacy = { ...e.ifc, view: '3d' };
    delete legacy.snapshot;
    window.__wsApi.setExt('F12', { ...e, ifc: legacy }, 'test');
  });
  await pg.click(T('f12-tab-export')); await pg.click(T('f12-tab-ifc'));
  await pg.waitForSelector(T('f12-ifc-3d-reopen'));
  ok(await pg.isChecked(T('f12-ifc-view-3d')) && /Open the IFC file again/.test(await text('f12-ifc-3d-reopen')), 'a legacy 3D binding without a snapshot asks for the file again');

  // BIM edition lock
  await pg.evaluate(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })));
  await openIfc();
  ok(/Not in your edition/.test(await text('f12-ifc-locked')) && /Lite/.test(await text('f12-ifc-locked')), 'Lite: the IFC pane shows the edition refusal text', await text('f12-ifc-locked'));
  ok(await pg.locator(T('f12-ifc-file')).count() === 0 && await pg.locator(T('f12-ifc-view')).count() === 0, 'binding and the 3D switch are not offered under Lite');
  await pg.evaluate(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'pro' })));
  await openIfc();
  ok(await pg.locator(T('f12-ifc-locked')).count() === 0 && await pg.isVisible(T('f12-ifc-open')), 'Pro: the pane is available');
  await pg.evaluate(() => localStorage.removeItem('airl.edition.v1'));
} catch (e) {
  console.log('  ✗ ' + (e && e.message ? e.message.split('\n')[0] : e)); fails++;
}
ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
