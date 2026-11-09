// F194 Schedule generator, F195 Generated views, F196 Period map and F197 Generator data browser smoke (Intelligent Scheduling S3-S7, docs/roadmap/intelligent-scheduling.md) in the workspace dev
// harness (dev server, UI_URL), light and dark, at 1024 px: a synthetic road BoQ put on the project as BoQ to zones saves it, a methodology made from
// its cost items and chained with New relation, a template, the four wizard steps, preview counts (29 tasks, 37 relations, 1 relink, 0 cycles),
// Generate writes 24 tasks through api.commit; scope sets from tag values, the location check, the options rounding; no errors, no overflow.
// Usage: UI_URL=http://127.0.0.1:33156 node scripts/test-f194-ui.mjs   (browser only: on NOT_IN_CI in scripts/ci-suites.mjs)
import { chromium } from 'playwright';
import { boqRows, guessMapping, scopeFromRows, zoneSetsFrom, createRelations } from '../src/analysis/gen/boq.js';
import { checkFonts } from './gen-board-fonts.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const W = '[data-ws-harness="F194"] ';
const SECS = ['Km 0+000', 'Km 0+200', 'Km 0+400', 'Km 0+600', 'Km 0+800'];
const ITEMS = [['CLR', 'Clearing', 4000, 'm2', 1.2], ['EXC', 'Excavation', 1600, 'm3', 6.5], ['SUB', 'Subbase', 800, 'm3', 28], ['BAS', 'Base', 600, 'm3', 41], ['ASP', 'Asphalt', 3600, 'm2', 9.8]];
const rows = SECS.flatMap(s => ITEMS.map(i => [i[0], i[1], i[2], i[3], i[4], s]));
rows[12][2] = 'tbc';
const read = boqRows(new TextEncoder().encode(['Item Code,Description,Qty,Unit,Unit Rate,Section', ...rows.map(r => r.join(','))].join('\r\n')));
const map = guessMapping(read.rows[0]), sc = scopeFromRows(read.rows, map), zs = createRelations(zoneSetsFrom(sc.scope, map, read.rows[0])[0]).zoneSet;
const BOQ = { boq: { file: 'Road BoQ.csv', sheet: 'CSV', rows: read.rows.length }, mapping: map, scope: sc.scope, costItems: sc.costItems, zoneSets: [zs] };

// the road generated inside the page through the dev server's modules (F195 / F196 open on a fresh harness page)
const GEN = async (b) => {
  const G = await import('/src/analysis/gen/generate.js'), T = await import('/src/analysis/gen/template.js'), M = await import('/src/analysis/gen/methodology.js');
  const api = window.__wsApi, items = M.fromCostItems(M.costItemList(b.scope, b.costItems)), meth = { id: 'road', name: 'Road', items, links: items.slice(1).map((x, i) => ({ pred: items[i].id, succ: x.id, type: 'FS', lag: 0 })) };
  api.setExt('F186', b, 'BoQ');
  api.setExt('F194', { methodologies: [meth], templates: [{ id: 't1', name: 'Road by section', methodology: 'road', rules: [{ kind: 'zone', set: 'section' }, { kind: 'meth', level: 2 }] }] }, 'library');
  const lib = T.libraryOf(api.ext('F194'), api.ext('F186')), g = G.generate(T.buildInput(lib, b, 't1'));
  return api.commit(T.writeGenerated({ ...api.project(), activities: [] }, g).project, 'generated').ok;
};
let iid = 100;
const box = (cls, name, [x, y, z], [dx, dy, dz]) => { const p = iid++, b = iid++, r = iid++, s = iid++, e = iid++;
  return [`#${p}=IFCCARTESIANPOINT((${x},${y},${z}));`, `#${b}=IFCBOUNDINGBOX(#${p},${dx},${dy},${dz});`, `#${r}=IFCSHAPEREPRESENTATION($,'Body','BoundingBox',(#${b}));`, `#${s}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${r}));`, `#${e}=${cls}('g${e}',$,'${name}',$,$,#12,#${s},$);`]; };
const IFC = "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + ['#10=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCAXIS2PLACEMENT3D(#10,$,$);', '#12=IFCLOCALPLACEMENT($,#11);',
  ...box('IFCCOLUMN', 'Column C1', [0, 0, 0], [0.5, 0.5, 3]), ...box('IFCCOLUMN', 'Column C2', [8, 0, 0], [0.5, 0.5, 3]), ...box('IFCSLAB', 'Slab L1', [0, 0, 3], [10, 6, 0.3]),
  ...box('IFCCOLUMN', 'Column C3', [0, 0, 3.3], [0.5, 0.5, 3]), ...box('IFCWALL', 'Wall W1', [20, 0, 0], [4, 0.2, 3])].join('\n') + '\nENDSEC;\nEND-ISO-10303-21;';

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 900 }, colorScheme: scheme });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* storage off */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const text = (t) => pg.textContent(W + `[data-testid="${t}"]`);
  // board typography (scripts/gen-board-fonts.mjs): every text element of the screen against the is-canvas board values
  const fonts = async (label, root) => {
    const r = await checkFonts(pg, root), seen = new Set(), msgs = [];
    for (const b of r.bad) { const k = b.el + ' ' + b.prop; if (!seen.has(k)) { seen.add(k); msgs.push(k + ' ' + b.want + ' (board ' + b.board + ') got ' + b.got); } }
    ok(r.n > 0 && !r.bad.length, label + ': board fonts on ' + r.n + ' elements' + (msgs.length ? ' | ' + msgs.join(' | ') : ''));
  };
  const click = (t) => pg.click(W + `[data-testid="${t}"]`);
  try {
    await pg.goto(BASE + '/ws-harness.html?f=F194');
    await pg.waitForSelector(W + '[data-testid="f194-wizard"]', { timeout: 60000 });
    await pg.waitForFunction(() => window.__wsApi && window.__wsApi.project());
    await pg.evaluate((b) => window.__wsApi.setExt('F186', b, 'BoQ'), BOQ);
    await pg.waitForSelector(W + '[data-testid="f194-scope"]:has-text("24 items")');
    ok(true, 'the BoQ saved by BoQ to zones is the scope: 24 items');
    await click('tab-method'); await click('f194-m-from'); await click('f194-m-make-go');
    for (let i = 0; i < 4; i++) await click('f194-rel-add');
    ok(await pg.locator(W + '[data-testid^="f194-rel-type-"]').count() === 4 && await text('f194-m-n') === 'Items5', 'methodology from 5 cost items; New relation four times chains them');
    await fonts('F194 Methodology', W + '[data-testid="f194"]');
    await click('f194-m-save');
    await click('tab-generate'); await click('f194-tpl-new');
    await click('f194-next');
    await pg.waitForSelector(W + '[data-testid="f194-tree"] >> text=Km 0+000');
    await fonts('F194 Levels (IS07)', W + '[data-testid="f194"]');
    ok(await pg.locator(W + '[data-testid^="f194-rule-"][data-testid$="-0"], ' + W + '[data-testid="f194-rule-0"]').count() >= 1, 'Levels: the template rules (Section, then the methodology items) and the tree');
    await click('f194-next'); await click('f194-next');
    const k = async (t) => (await text('f194-p-' + t)).replace(/\D/g, '');
    ok(await k('tasks') === '29' && await k('rel') === '37' && await k('relinks') === '1' && await k('cycles') === '0' && await k('skipped') === '1', 'Preview: 29 tasks, 37 relations, 1 relink, 1 empty path, 0 cycles');
    await click('f194-why-relink');
    ok(/bridges methodology items/.test(await text('f194-why')), 'a link origin explains itself (the rule that made it): ' + await text('f194-why'));
    await fonts('F194 Preview (IS08)', W + '[data-testid="f194"]');
    await click('f194-generate');
    await pg.waitForSelector(W + '[data-testid="f194-msg"]:has-text("Written")');
    const n = await pg.evaluate(() => window.__wsApi.project().activities.filter(a => a.gen && a.gen.key).length);
    ok(n === 24 && /Written: 24 tasks, 37 relations/.test(await text('f194-msg')), 'Generate writes 24 tasks through api.commit (' + n + ')');
    ok(await pg.isDisabled(W + '[data-testid="f194-generate"]'), 'a second Generate is off on a generated schedule');
    // S4 regenerate: BoQ rev 2 drops the subbase of Km 0+000 (no progress) and grows the asphalt of Km 0+800
    const rev2 = { ...BOQ, scope: BOQ.scope.filter(x => !(x.code === 'SUB' && x.tags.section === 'Km 0+000')).map(x => (x.code === 'ASP' && x.tags.section === 'Km 0+800' ? { ...x, qty: 4000 } : x)) };
    await pg.evaluate((b) => window.__wsApi.setExt('F186', b, 'BoQ rev 2'), rev2);
    await click('tab-regen');
    await pg.waitForSelector(W + '[data-testid="f194-rg-rows"]');
    await fonts('F194 Regenerate (IS09)', W + '[data-testid="f194"]');
    const rk = async (t) => (await text('f194-rg-' + t)).replace(/\D/g, '');
    ok(await rk('added') === '0' && await rk('removed') === '1' && await rk('changed') === '1', 'Regenerate diff: 1 removed, 1 changed (asphalt qty), 0 added');
    await click('f194-rg-filter-changed');
    ok(await pg.locator(W + '[data-testid="f194-rg-rows"] tbody tr').count() === 1 && /qty 3,600 → 4,000/.test(await pg.textContent(W + '[data-testid="f194-rg-rows"] tbody')), 'filter Changed: the asphalt row says qty 3,600 → 4,000');
    await click('f194-rg-accept');
    await pg.waitForSelector(W + '[data-testid="f194-rg-msg"]:has-text("Regenerated")');
    ok(await pg.evaluate(() => window.__wsApi.project().activities.filter(a => a.gen && a.gen.key).length) === 23, 'Accept writes the regenerated schedule: 23 tasks');
    await click('tab-sets'); await pg.selectOption(W + '[data-testid="f194-s-tag"]', 'section'); await click('f194-s-tag-go');
    ok(await pg.locator(W + '[data-testid="f194-s-pick"] option').count() === 5 && (await text('f194-s-n')).endsWith('4'), 'New from tag values: 5 section sets, the first matches its 4 rows (BoQ rev 2)');
    await click('f194-s-view-check');
    ok((await text('f194-c-none')).endsWith('0') && (await text('f194-c-many')).endsWith('0'), 'location check: no row without a section, none in two');
    await fonts('F194 Location check (IS05)', W + '[data-testid="f194"]');
    await click('tab-options'); await pg.fill(W + '[data-testid="f194-o-hours"]', '6');
    await pg.waitForSelector(W + '[data-testid="f194-o-days"]:has-text("= 1 d")', { timeout: 5000 }).catch(() => null);
    ok(/= 1 d/.test(await text('f194-o-days')), 'options: 6 working hours show 1 d on the day engines');
    await fonts('F194 Generator options (IS06)', W + '[data-testid="f194"]');
    await pg.focus(W + '[data-testid="f194-o-hours"]'); await pg.keyboard.press('Tab');
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid === 'f194-o-hpd'), 'keyboard: Tab moves from hours to hours per day');
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page overflow at 1024 px');
  } catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
  // F195 Generated views (S5): the same road generated in the page through the dev server's modules, then each tab
  try {
    const V = '[data-ws-harness="F195"] ', vt = (t) => pg.textContent(V + `[data-testid="${t}"]`), vc = (t) => pg.click(V + `[data-testid="${t}"]`);
    await pg.goto(BASE + '/ws-harness.html?f=F195');
    await pg.waitForSelector(V + '[data-testid="f195"]', { timeout: 60000 });
    await pg.waitForFunction(() => window.__wsApi && window.__wsApi.project() && window.__wsApi.cpm());
    const done = await pg.evaluate(GEN, BOQ);
    await pg.waitForSelector(V + '[data-testid="f195-lob-svg"]');
    ok(done && await pg.locator(V + '[data-testid^="f195-line-"]').count() === 5 && (await vt('f195-lob-n')).endsWith('5'), 'F195 line of balance: the Section axis, one line per methodology item (5)');
    await fonts('F195 Line of balance (IS11)', V + '[data-testid="f195"]');
    await vc('tab-lookahead');
    await pg.waitForSelector(V + '[data-testid="f195-ahead-rows"]');
    ok(+(await vt('f195-ahead-n')).replace(/\D/g, '') > 0 && await pg.locator(V + '[data-testid="f195-ahead-rows"] tr.c4-grp').count() > 0, 'F195 look-ahead: tasks of the next 4 weeks, grouped by month and methodology item');
    await fonts('F195 Look-ahead (IS12)', V + '[data-testid="f195"]');
    await vc('tab-fields');
    await pg.evaluate(() => window.__wsApi.select(window.__wsApi.project().activities.filter(a => a.gen && a.gen.meth === 'ASP').map(a => a.id)));
    await pg.fill(V + '[data-testid="f195-f-val"]', 'Asphalt Ltd');
    await fonts('F195 Task fields (IS14)', V + '[data-testid="f195"]');
    await vc('f195-f-set');
    await pg.waitForSelector(V + '[data-testid="f195-f-msg"]:has-text("5")');
    ok(await pg.evaluate(() => Object.values(window.__wsApi.project().ext.F49.values).filter(v => v.SUB === 'Asphalt Ltd').length) === 5, 'F195 task fields: Subcontractor set on the 5 selected asphalt tasks in one commit');
    await vc('tab-export');
    ok((await vt('f195-e-zones')) === '5', 'F195 export: 5 zone paths map to the ZONE activity code');
    await fonts('F195 Export codes (IS19)', V + '[data-testid="f195"]');
    await vc('f195-e-write');
    await pg.waitForSelector(V + '[data-testid="f195-e-has"]');
    ok(await pg.evaluate(() => Object.values(window.__wsApi.project().ext.F16.codes).filter(c => c.ZONE && c.METH).length) === 24, 'Write the codes: ZONE and METH on all 24 generated tasks');
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'F195: no horizontal page overflow at 1024 px');
  } catch (e) { ok(false, 'F195 crashed: ' + (e.stack || e)); }
  // F196 Period map (S6) on the same generated road, and an IFC model as scope in F186
  try {
    const V = '[data-ws-harness="F196"] ', vt = (t) => pg.textContent(V + `[data-testid="${t}"]`), vc = (t) => pg.click(V + `[data-testid="${t}"]`);
    await pg.goto(BASE + '/ws-harness.html?f=F196');
    await pg.waitForSelector(V + '[data-testid="f196"]', { timeout: 60000 });
    await pg.waitForFunction(() => window.__wsApi && window.__wsApi.project() && window.__wsApi.cpm());
    await pg.evaluate(GEN, BOQ);
    await pg.waitForSelector(V + '[data-testid="f196-grid"]');
    await fonts('F196 Period map (IS18)', V + '[data-testid="f196"]');
    ok(await pg.locator(V + '[data-testid="f196-grid"] tbody tr').count() === 5 && await pg.locator(V + '[data-testid="f196-grid"] td[data-st="done"]').count() > 0, 'F196 period map: 5 section rows, cells done by the last period');
    const a0 = await vt('f196-at'); await vc('f196-next');
    ok(await vt('f196-at') !== a0, 'Next steps to the next period (' + a0 + ' -> ' + await vt('f196-at') + ')');
    await pg.evaluate(() => window.__wsApi.select(window.__wsApi.project().activities.filter(a => a.gen).slice(0, 3).map(a => a.id)));
    await pg.waitForSelector(V + '[data-testid="f196-rep"]');
    ok(await pg.locator(V + '[data-testid="f196-rep"] tbody tr').count() === 3, 'task report for the selection: cost, labour, quantity rows');
    const I = '[data-ws-harness="F186"] ';
    await pg.goto(BASE + '/ws-harness.html?f=F186');
    await pg.waitForSelector(I + '[data-testid="f186-empty"]', { timeout: 60000 });
    const [ch] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(I + '[data-testid="f186-open"]')]);
    await ch.setFiles({ name: 'frame.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(IFC) });
    await pg.waitForSelector(I + '[data-testid="f186-ifc"]');
    await fonts('F186 IFC scope', I + '[data-testid="f186-ifc"]');
    ok((await pg.textContent(I + '[data-testid="f186-ifc-n"]')).endsWith('5'), 'F186 opens an .ifc model: 5 elements with a code by default');
    await pg.fill(I + '[data-testid="f186-ifc-IfcWall"]', '');
    await pg.click(I + '[data-testid="f186-ifc-save"]');
    const e = await pg.evaluate(() => window.__wsApi.ext('F186'));
    ok(e && e.scope.length === 4 && e.zoneSets[0].items.length === 3 && e.boq.sheet === 'IFC', 'the wall class cleared: 4 scope items and a Level zone set (3) saved as generator input');
  } catch (e) { ok(false, 'F196 / IFC crashed: ' + (e.stack || e)); }
  // F197 Generator data (S7) on the same generated road
  try {
    const V = '[data-ws-harness="F197"] ', vt = (t) => pg.textContent(V + `[data-testid="${t}"]`), vc = (t) => pg.click(V + `[data-testid="${t}"]`);
    await pg.goto(BASE + '/ws-harness.html?f=F197');
    await pg.waitForSelector(V + '[data-testid="f197"]', { timeout: 60000 });
    await pg.waitForFunction(() => window.__wsApi && window.__wsApi.project() && window.__wsApi.cpm());
    await pg.evaluate(GEN, BOQ);
    const sid = await pg.evaluate(() => { const a = window.__wsApi.project().activities.find(x => x.gen && x.gen.meth === 'ASP'); window.__wsApi.select([a.id]); return a.id; });
    await pg.waitForSelector(V + '[data-testid="f197-task"]');
    ok((await vt('f197-k-rows')).endsWith('1') && /ASP\|/.test(await vt('f197-key')), 'F197 task: the BoQ row behind the asphalt task and its gen_key');
    await pg.fill(V + '[data-testid="f197-act-dailyOutput-0"]', '1000');
    await fonts('F197 Task (IS10)', V + '[data-testid="f197"]');
    ok(/Max = 3\.6 d, rounded up to 4 d/.test(await vt('f197-t-calc')), 'daily output 1,000 a day on 3,600 m2: Max = 3.6 d, rounded up to 4 d');
    await vc('f197-t-apply');
    await pg.waitForFunction(() => { const e = document.querySelector('[data-testid="f197-t-msg"]'); return e && e.textContent; }, null, { timeout: 10000 }).catch(() => null);
    const tm = await pg.evaluate(() => { const e = document.querySelector('[data-testid="f197-t-msg"]'); return e ? e.textContent : '(no message: ' + document.querySelector('[data-testid="f197"]').textContent.slice(0, 120) + ')'; });
    ok(await pg.evaluate((i) => window.__wsApi.project().activities.find(a => a.id === i).dur, sid) === 4 && /4 d/.test(tm), 'Update the duration: the task is now 4 d (' + tm + ')');
    await pg.evaluate(() => { const api = window.__wsApi, p = api.project(); api.commit({ ...p, resources: [...(p.resources || []), { id: 'paver', name: 'Paver', cap: 1 }], activities: p.activities.map(a => (a.gen && ['CLR', 'EXC'].includes(a.gen.meth) ? { ...a, req: { paver: 1 } } : a)) }, 'paver'); });
    await vc('tab-level');
    await pg.click(V + '[data-testid="f197-l-on-paver"]'); await pg.fill(V + '[data-testid="f197-l-max-paver"]', '1'); await vc('f197-l-run');
    await pg.waitForSelector(V + '[data-testid="f197-l-msg"]:has-text("Levelled")');
    await fonts('F197 Level a range (IS13)', V + '[data-testid="f197"]');
    ok(/Levelled: [1-9]\d* delayed, 0 stretched/.test(await vt('f197-l-msg')), 'Level a range: one paver on clearing and excavation (parallel across sections), ' + await vt('f197-l-msg'));
    await vc('tab-library');
    const pkg = { kind: 'solvarium-generator-library', v: 1, methodologies: [{ id: 'road', name: 'Road', items: [{ id: 'CLR', name: 'Clearing', level: 2, codes: ['CLR', 'PAR'] }], links: [] }], zoneSets: [], templates: [] };
    const [c1] = await Promise.all([pg.waitForEvent('filechooser'), vc('f197-b-open')]);
    await c1.setFiles({ name: 'company-library.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pkg)) });
    await pg.waitForSelector(V + '[data-testid="f197-b-plan"]');
    await fonts('F197 Library (IS15)', V + '[data-testid="f197"]');
    ok(/1 \(PAR\)/.test(await vt('f197-b-missing')), 'library import: the package checks; the missing cost item PAR is listed');
    await pg.selectOption(V + '[data-testid="f197-b-act-road"]', 'both'); await vc('f197-b-import');
    ok(await pg.evaluate(() => window.__wsApi.ext('F194').methodologies.map(m => m.name).join()) === 'Road,Road 2', 'Keep both: "Road 2" joins the library');
    await vc('tab-scope');
    const rev = ['Item Code,Description,Qty,Unit,Unit Rate,Section', ...BOQ.scope.filter(x => x.code !== 'CLR' || x.tags.section !== 'Km 0+000').map(x => [x.code, x.desc, x.code === 'ASP' ? 999 : x.qty, x.unit, (BOQ.costItems[x.code] || {}).unitCost, x.tags.section].join(','))].join('\r\n');
    const [c2] = await Promise.all([pg.waitForEvent('filechooser'), vc('f197-s-open')]);
    await c2.setFiles({ name: 'Road BoQ rev 2.csv', mimeType: 'text/csv', buffer: Buffer.from(rev) });
    await pg.waitForSelector(V + '[data-testid="f197-s-matched"]');
    await fonts('F197 Update scope (IS16)', V + '[data-testid="f197"]');
    const sk = async (t) => (await vt('f197-s-' + t)).replace(/\D/g, '');
    ok(await sk('matched') === '23' && await sk('changed') === '5' && await sk('added') === '0' && await sk('missing') === '1', 'scope update: 23 matched, 5 asphalt qty changes, 1 missing row');
    await vc('f197-s-go');
    ok(await pg.evaluate(() => window.__wsApi.ext('F186').scope.filter(s => s.tags.status === 'removed').length) === 1, 'Keep and tag: the missing row stays, tagged "removed"');
    await vc('tab-cost'); await vc('f197-c-add'); await vc('f197-c-snap');
    await pg.waitForFunction(() => (window.__wsApi.ext('F197') || {}).snapshots);
    await fonts('F197 Cost versions (IS17)', V + '[data-testid="f197"]');
    ok(await pg.locator(V + '[data-testid="f197-c-list"] tbody tr').count() === 2, 'a cost version and a monthly snapshot are listed');
    await vc('f197-c-bind-go');
    await pg.waitForSelector(V + '[data-testid="f197-c-msg"]:has-text("Bound")');
    ok(await pg.evaluate(() => !!window.__wsApi.project().gen.costVersion), 'Bind: the schedule records its cost version');
  } catch (e) { ok(false, 'F197 crashed: ' + (e.stack || e)); }
  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
