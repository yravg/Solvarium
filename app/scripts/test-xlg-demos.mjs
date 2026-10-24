// XLG-238 demo projects of the Solvarium for Excel add-in (projects/xlgDemos.js): every demo is a Projects > Demos clone that builds, saves,
// opens through the app's own projOpen, solves, and the add-in windows' cores read it (vessel book layout and sequence for F114 / F115,
// the DSV / HLV / PLV books loaded for F118-F125, field reports for F128 / F129, the contract and Exhibit C pack for F130-F133). Synthetic only.
// Usage: node scripts/test-xlg-demos.mjs
import * as E from '../src/engine/engine.js';
import { createStore, CATALOG } from '../src/projects/store.js';
import { projectActions } from '../src/state/projects.js';
import * as X from '../src/projects/xlgDemos.js';
import { loadSourceXlsx } from '../src/projects/sourceXlsx.js';
import { vesselRows, sequenceOf } from '../src/workspace/logic/xlgSync.js';
import { withOpenSchedule } from '../src/workspace/logic/xlgContract.js';
import { cdRegister } from '../src/analysis/xlg/cdRegister.js';
import { downtimeEvents } from '../src/analysis/xlg/fieldDowntime.js';
import { mwsChain } from '../src/analysis/xlg/fieldGates.js';
import { readGanttWorkbook } from '../src/io/xlsxGantt.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const mkApp = () => {
  const app = { ...projectActions, projApi: createStore({ E, storage: mem(), fetchText: async () => '' }), projErr(e) { app.err = e.message; },
    setCustom(kind, name, project, meta, raw) { app._custom = { kind, name, project, meta: meta || {}, raw: raw || null }; app.project = project; }, initDataset() {},
    state: { projRows: [], projUi: {} }, setState(p) { Object.assign(app.state, typeof p === 'function' ? p(app.state) : p); } };
  return app;
};
const open = async (key) => {
  const app = mkApp(), p = await app.projApi.createProject({ from_template: 'xlg-' + key });
  const opened = await app.projOpen(p);
  return { app, p, opened, project: app._custom.project };
};

console.log('catalog');
const demos = CATALOG.filter(c => c.xlg);
ok(demos.map(c => c.xlg).join() === X.XLG_DEMOS.join() && demos.every(c => c.shelf === 'demos' && c.key === 'xlg-' + c.xlg), 'four demos on the Demos shelf, one per XLG_DEMOS key');
ok(demos.every(c => /synthetic|Sample/.test(c.location) && c.name && c.desc), 'every demo has a name, a description and the Sample location');

for (const key of X.XLG_DEMOS) {
  console.log(key);
  const { app, p, opened, project } = await open(key);
  ok(opened && !app.err && p.kind === 'demo', 'creates and opens as a demo clone' + (app.err ? ' (' + app.err + ')' : ''));
  const cpm = E.solveCPM(project);
  ok(cpm.ok !== false && project.activities.every(a => cpm.ES[a.id] != null), 'solves: ' + project.activities.length + ' activities, finish day ' + Math.max(...project.activities.map(a => cpm.EF[a.id])));
  ok(project.activities.every(a => a.id === 'START' || a.preds.length), 'every activity is tied to START or a bar before it');
  if (key === 'vessel') {
    const c = app._custom, book = loadSourceXlsx(app.projApi, p.cutoffs[0].id);
    ok(book && book.name === X.VESSEL_FILE && book.sheet === X.VESSEL_SHEET, 'the workbook is kept with the version (sourceXlsx)');
    ok(c.kind === 'XLSX' && c.raw && c.meta.layout && c.meta.layout.vessels, 'projOpen gives back the workbook layout (F114 / F115 read _custom.meta and raw)');
    ok(app._custom.proj && app._custom.proj.id === p.id, 'the open version is still recorded as the project version');
    const rows = vesselRows(project, cpm, c.meta);
    ok(rows.length === 3 && rows.reduce((s, r) => s + r.bars.length, 0) === 40, 'three vessel rows, 40 bars: ' + rows.map(r => r.id + ' ' + r.bars.length).join(', '));
    ok(rows.every(r => r.bars.every(b => !b.moved)), 'every bar sits where the workbook draws it');
    ok((c.meta.platforms || []).length === 6 && c.meta.platforms.find(x => x.code === 'ZA04').donor === 'ZD09', 'the NTP sheet gives six platforms, ZA04 with donor ZD09');
    ok(c.meta.fieldCoords && Object.keys(c.meta.fieldCoords).length >= 6, 'the hidden FIELD COORDINATES sheet is read');
    const seq = sequenceOf(project, cpm, c.meta);
    ok(seq.violations.length === 1 && seq.violations[0].platform === 'ZA03' && seq.violations[0].overlap === 2, 'the one designed sequence break: ZA03 paint starts 2 d before its hook-up ends');
    const g = readGanttWorkbook(book.buf);
    ok(g.rows.length >= 3 && g.rows.reduce((s, r) => s + r.spans.length, 0) === 40, 'the kept bytes read again as the Gantt sheet with 40 merged bars');
    const wb = new TextDecoder().decode(book.buf);
    ok(X.vesselBook().byteLength === book.buf.byteLength, 'the book bytes are deterministic');
    ok(!/vbaProject/.test(wb), 'no macros in the .xlsm package');
  }
  if (key === 'dsv') ok(project.ext && project.ext.F118 && project.ext.F118.loaded, 'the DSV book opens loaded (F118-F121 share api.ext F118)');
  if (key === 'hlvplv') {
    ok(project.ext.F122.loaded && project.ext.F124.loaded, 'the HLV and PLV books open loaded (F122-F125)');
    ok(downtimeEvents(project.ext.F128.downtime).events.length === 5, 'five downtime events for F128');
    const ch = mwsChain(project.ext.F129);
    ok(ch.length === 3 && ch.find(x => x.platform === 'PB-04').held && !ch.find(x => x.platform === 'PB-02').held, 'F129 gates: PB-04 planned without its CoA is held');
  }
  if (key === 'contract') {
    ok(project.contract && project.exhibitC, 'the contract and the Exhibit C pack are on the project (F130-F133 read them, not the demo)');
    const live = withOpenSchedule(project.contract, project, cpm, project.startDate, { label: 'Open', stamp: 'test' });
    const open = Object.entries(project.contract.cds).filter(([, cd]) => !cd.actual && cd.maps && cd.maps.p6);
    ok(open.length >= 3 && open.every(([k]) => live.forecasts[k].open === project.contract.forecasts[k].p6), 'the open schedule is a forecast source equal to the P6 forecast for all ' + open.length + ' open CDs');
    ok(cdRegister(live).rows.length > 0, 'the CD register computes on the open schedule');
  }
}

console.log('\n' + n + ' checks, ' + (fails ? fails + ' failed' : 'all passed'));
if (fails) process.exitCode = 1;
