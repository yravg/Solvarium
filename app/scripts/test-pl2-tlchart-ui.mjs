// PlanLab wave 2, time-location chart window (F72) in a real Chromium (dev harness, the real App underneath):
// chart library (TLC-011), write-back with undo (TLC-007), a schedule edit redraws the affected blocks (TLC-003), driving links (TLC-008),
// reference lines and windows (TLC-009), SVG / PNG / PDF (TLC-010). Nothing is written into the repo.
// Usage: UI_URL=http://localhost:33181 node scripts/test-pl2-tlchart-ui.mjs   (a dev server must be up)
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c || got === undefined ? '' : '  [' + String(got).slice(0, 1500) + ']')); if (!c) fails++; };
const tid = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
const pg = await ctx.newPage();
await pg.addInitScript(() => localStorage.setItem("solv.plannerOnboarding.v1", JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
const errors = [], dialogs = [];
pg.on('pageerror', e => errors.push(e.stack || e.message));
pg.on('dialog', d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
pg.setDefaultTimeout(20000);
const fileOf = async (click) => { const [d] = await Promise.all([pg.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) }; };

try {
  await pg.goto(BASE + '/ws-harness.html?f=F72');
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp.state.ready);
  await pg.waitForSelector(tid('f72-window'));
  // the demo records no position: six activities get a span number in their name, through the normal change
  const named = await pg.evaluate(() => {
    const p = window.__wsApi.project(); let k = 0; const ids = [];
    const acts = p.activities.map(a => (a.dur > 0 && k < 6 ? (ids.push(a.id), { ...a, name: a.name + ' span ' + (++k) }) : a));
    const r = window.__wsApi.commit({ ...p, activities: acts }, 'Span names');
    return { ok: !r || r.ok !== false, ids };
  });
  ok(named.ok && named.ids.length === 6, 'setup: six activities carry a span number');

  // ---- TLC-011 / TLC-004: the library tab: make from the schedule, save as a new chart, never overwrite, rename, delete
  await pg.click(tid('f72-tab-library'));
  await pg.fill(tid('f72-geometry'), 'The works run from chainage 0 to 1200 in 12 spans');
  await pg.click(tid('f72-make'));
  await pg.waitForSelector(tid('f72-mapping'));
  ok(await pg.locator(tid('f72-mapping') + ' tbody tr').count() === 6 && await pg.locator(tid('f72-excluded')).count() === 1, 'TLC-011 the draft shows the mapping (6 rows) and the activities left off');
  await pg.click(tid('f72-lib-save'));
  await pg.waitForSelector(tid('f72-lib-list'));
  await pg.click(tid('f72-make')); await pg.click(tid('f72-lib-save'));
  const lib = () => pg.evaluate(() => ((window.__wsApi.ext('TLC') || {}).charts || []).map(c => ({ id: c.id, name: c.name })));
  let charts = await lib();
  ok(charts.length === 2 && charts[0].id !== charts[1].id && / \(2\)$/.test(charts[1].name) && await pg.locator(tid('f72-lib-list') + ' tbody tr').count() === 2, 'TLC-011 saving twice gives two charts in the library; the first is not overwritten', JSON.stringify(charts));
  const nameBox = pg.locator(tid('f72-lib-' + charts[0].id) + ' input');
  await nameBox.fill('Viaduct, north'); await nameBox.blur();
  await pg.waitForFunction(() => window.__wsApi.ext('TLC').charts[0].name === 'Viaduct, north');
  ok(true, 'TLC-011 a chart is renamed in the list');
  await pg.click(tid('f72-lib-del-' + charts[1].id));
  await pg.waitForFunction(() => window.__wsApi.ext('TLC').charts.length === 1);
  ok(await pg.locator(tid('f72-lib-list') + ' tbody tr').count() === 1, 'TLC-011 a chart is deleted from the library');

  // ---- TLC-007: write-back as UDFs through the normal change; one undo takes it back
  const ufs = () => pg.evaluate((ids) => window.__wsApi.project().activities.filter(a => ids.includes(a.id)).map(a => [(a.uf || {}).TL_START_LOC, (a.uf || {}).TL_FINISH_LOC]), named.ids);
  await pg.click(tid('f72-lib-write-' + charts[0].id));
  await pg.waitForFunction((id) => ((window.__wsApi.project().activities.find(a => a.id === id) || {}).uf || {}).TL_START_LOC != null, named.ids[0]);
  ok(JSON.stringify(await ufs()) === JSON.stringify([[0, 100], [100, 200], [200, 300], [300, 400], [400, 500], [500, 600]]) && /6/.test(await pg.innerText(tid('f72-lib-msg'))), 'TLC-007 the button writes start / finish location as UDFs on the 6 activities (span n = 100 m)', JSON.stringify(await ufs()));
  await pg.evaluate(() => window.__wsApp.undo());
  await pg.waitForFunction((id) => ((window.__wsApi.project().activities.find(a => a.id === id) || {}).uf || {}).TL_START_LOC == null, named.ids[0]);
  ok(true, 'TLC-007 one undo removes the written UDFs');

  // ---- TLC-011: open the chart from the library: the chart tab draws it
  await pg.click(tid('f72-lib-open-' + charts[0].id));
  await pg.waitForSelector(tid('lob-svg'));
  ok(await pg.locator('[data-testid^="lob-seg-"]').count() === 6, 'TLC-011 Open draws the saved chart in the chart tab (6 blocks)');

  // ---- TLC-003: a schedule edit redraws the affected blocks, with no export and no prompt
  const snap = () => pg.evaluate((ids) => {
    const w = window.__wsApp.whyPlan();
    return ids.map(id => ({ id, plan: w.plan.S[id] + '-' + w.plan.F[id], tip: document.querySelector('[data-testid="lob-seg-' + id + '"] title').textContent }));
  }, named.ids);
  await pg.evaluate(() => { document.querySelector('[data-testid="lob-svg"]').__mark = 1; });
  const before = await snap();
  const edit = await pg.evaluate((ids) => {
    // lengthen the fourth charted activity: the three before it must stay as they are
    const p = window.__wsApi.project(), id = ids[3];
    const r = window.__wsApi.commit({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, dur: a.dur + 9 } : a)) }, 'Longer ' + id);
    return { ok: !r || r.ok !== false, id };
  }, named.ids);
  await pg.waitForFunction(([id, tip]) => document.querySelector('[data-testid="lob-seg-' + id + '"] title').textContent !== tip, [edit.id, before[3].tip]);
  const after = await snap();
  const moved = after.filter((a, i) => a.plan !== before[i].plan).map(a => a.id), redrawn = after.filter((a, i) => a.tip !== before[i].tip).map(a => a.id);
  ok(edit.ok && moved.includes(edit.id) && moved.length < 6 && JSON.stringify(moved) === JSON.stringify(redrawn), 'TLC-003 after an edit the blocks whose dates changed are redrawn, and only those (' + redrawn.join(' ') + ' of 6)', JSON.stringify({ moved, redrawn }));
  ok(await pg.evaluate(() => document.querySelector('[data-testid="lob-svg"]').__mark === 1) && dialogs.length === 0, 'TLC-003 the same chart is updated in place: no export, no prompt');

  // ---- TLC-008: driving links
  ok(await pg.locator('[data-testid^="lob-link-"]').count() === 0, 'TLC-008 no links until asked');
  await pg.click(tid('f72-drivers'));
  await pg.waitForFunction(() => window.__wsApi.ext('F72').drivers === true);
  const links = await pg.evaluate(() => {
    const w = window.__wsApp.whyPlan(), on = new Set([...document.querySelectorAll('[data-testid^="lob-seg-"]')].map(e => e.getAttribute('data-testid').slice(8)));
    const drawn = [...document.querySelectorAll('[data-testid^="lob-link-"]')].map(e => e.querySelector('title').textContent).sort();
    // from the CPM dates, without the window's own code: logic = every relationship between two charted blocks; must = the ones that surely drive
    // (the only predecessor of an activity, or a zero-lag finish-to-start whose finish is the successor's start)
    const logic = [], must = [];
    for (const a of w.project.activities) if (on.has(a.id)) for (const l of a.preds || []) if (on.has(l.id)) {
      const ty = l.type || 'FS', s = l.id + ' > ' + a.id + ' (' + ty + ')';
      logic.push(s);
      if (a.preds.length === 1 || (ty === 'FS' && !l.lag && w.cpm.EF[l.id] === w.cpm.ES[a.id])) must.push(s);
    }
    return { drawn, logic, must };
  });
  ok(links.must.length > 0 && links.must.every(x => links.drawn.includes(x)) && links.drawn.every(x => links.logic.includes(x)),
    'TLC-008 the switch draws the driving relationships between charted blocks (' + links.drawn.length + ' of ' + links.logic.length + ' relationships): every sure driver is drawn, nothing that is not a relationship (a non-driving one left out: test-pl2-overlay.mjs)', JSON.stringify(links));
  ok((await pg.innerText('label:has(' + tid('f72-drivers') + ')')).includes('(' + links.drawn.length + ')'), 'TLC-008 the switch shows the number of links');

  // ---- TLC-009: a reference window, its caption, then a reference line
  await pg.click(tid('f72-ref-add'));
  await pg.waitForSelector(tid('lob-ref-0'));
  await pg.fill(tid('f72-ref-cap-0'), 'Scaffold occupation'); await pg.locator(tid('f72-ref-cap-0')).blur();
  await pg.waitForFunction(() => [...document.querySelectorAll('[data-testid="lob-svg"] text')].some(t => t.textContent === 'Scaffold occupation'));
  const box = await pg.evaluate(() => { const r = document.querySelector('[data-testid="lob-ref-0"]'); return { w: +r.getAttribute('width'), h: +r.getAttribute('height') }; });
  ok(box.w > 0 && box.h > 0, 'TLC-009 Add draws a reference window with its caption on the chart');
  await pg.fill(tid('f72-ref-to-0'), await pg.inputValue(tid('f72-ref-from-0')));
  await pg.waitForSelector(tid('lob-ref-ref-0'), { state: 'attached' }); // a horizontal line has no height, so it never counts as visible
  ok(await pg.locator(tid('lob-ref-0')).count() === 0, 'TLC-009 the same day from and to makes it a reference line');
  await pg.click(tid('f72-ref-add'));
  await pg.waitForSelector(tid('lob-ref-1'));

  // ---- TLC-010: the chart as SVG, PNG and PDF
  const svg = await fileOf(() => pg.click(tid('f72-export')));
  const st = svg.bytes.toString('utf8');
  ok(/\.svg$/.test(svg.name) && st.includes('<svg') && /data-id="seg-/.test(st) && /data-id="link-/.test(st) && /<rect data-id="ref-1"/.test(st) && st.includes('Scaffold occupation'), 'TLC-010 the SVG download is the chart on screen (blocks, links, references)');
  const png = await fileOf(() => pg.click(tid('f72-export-png')));
  ok(/\.png$/.test(png.name) && png.bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && png.bytes.readUInt32BE(16) === 1800 && png.bytes.readUInt32BE(20) === 1120, 'TLC-010 the PNG download is a real picture, 1800 x 1120', png.name + ' ' + png.bytes.length);
  await pg.evaluate(() => { window.__printed = 0; const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get; Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get() { const w = d.call(this); if (w && !w.__spy) { w.__spy = 1; w.print = () => { window.__printed++; }; } return w; } }); });
  await pg.click(tid('f72-export-pdf'));
  await pg.waitForFunction(() => window.__printed === 1);
  const html = await pg.evaluate(() => { const f = [...document.querySelectorAll('iframe[aria-hidden="true"]')].pop(); return '<!doctype html>' + f.contentWindow.document.documentElement.outerHTML; });
  const pp = await ctx.newPage(); await pp.setContent(html);
  const pdf = await pp.pdf({ preferCSSPageSize: true }); await pp.close();
  ok(/data-id="seg-/.test(html) && /landscape/.test(html) && pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 3000, 'TLC-010 PDF sends the chart to the print dialog as one landscape page; Chromium prints that page to a PDF file', pdf.length);
} catch (e) { ok(false, 'run to the end', (e && e.message) || e); }
ok(errors.length === 0, 'no page errors', errors.slice(0, 2).join(' | ').slice(0, 1500));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
