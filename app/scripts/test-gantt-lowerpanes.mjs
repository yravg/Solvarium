// W-16 / GNT-002 / GNT-003 / UI-005 / EVA-002: the Gantt lower panes (material balance, user field, cash flow), the legend of every bar encoding,
// the time-scale settings (two-tier hour..year header, non-work shading) and the status line (link filter, data date). Node, no browser:
// the pure pane builders with hand-computed values, then the real ganttVals (state/ganttView.js, bundled) on a stub app.
// Usage: node scripts/test-gantt-lowerpanes.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { PANELS, normalizeSettings, ZOOMS } from '../src/analysis/gantt/settings.js';
import { buildTiers, nonWorkBands } from '../src/analysis/gantt/timescale.js';
import { materialPanel, userFieldPanel, cashFlowPanel, statusLine, linkFilterText, paneAxis } from '../src/workspace/logic/ganttPanes.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import { linkTranches } from '../src/workspace/logic/fundingActs.js';
import { seedModel } from '../src/workspace/logic/costModel.js';
import { emptyFunding, addTranche } from '../src/workspace/logic/finance.js';
import { priceProject } from '../src/analysis/timecost/costs.js';
import { computeTable } from '../src/workspace/logic/userFields.js';
import { wsWindowActions } from '../src/state/wsWindows.js';
import { seriesPath } from '../src/analysis/gantt/resource.js';
import { indicatorModel, createCalcState } from '../src/workspace/logic/calcState.js';
import { SPIDER_SET, MAX_PANES, effectivePanes, withPanes, paneEdit, paneRange, niceAxis, NOTE_ACTION } from '../src/analysis/gantt/diagrams.js';
import { spiderTrendPanel, spiderEvaPanel } from '../src/analysis/gantt/spiderPanes.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), srcDir = (f) => join(here, '../src', f).replace(/\\/g, '/'), read = (f) => readFileSync(join(here, '../src', f), 'utf8');

// ---------------------------------------------------------------- a tiny all-days project: A (2 d, days 0-1) -> B (3 d, days 2-4), day 0 = 2024-07-15
const base = E.buildConstruction();
const act = (id, dur, preds = []) => ({ id, name: id + ' name', dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, cal: 'all7' });
const mini = (ext) => ({ ...base, defaultCal: 'all7', resources: [], activities: [act('A', 2), act('B', 3, ['A'])], ext });
const START = '2024-07-15';

console.log('settings: three more lower panes');
{
  eq(PANELS.slice(-3), ['material', 'userfield', 'cashflow'], 'the panes are named after the three missing ones, after the existing seven');
  const s = normalizeSettings({ panels: ['material', 'bogus', 'cashflow', 'userfield'], panelMat: 'M1', panelField: 'Q' });
  eq([s.panels, s.panelMat, s.panelField], [['material', 'cashflow', 'userfield'], 'M1', 'Q'], 'unknown panes drop, the chosen material and field stay');
  eq([normalizeSettings({}).panelMat, normalizeSettings({}).panelField], ['', ''], 'default: all materials, the first numeric user field');
}

console.log('material balance pane (hand-computed)');
{
  // M1 opens at 10; A takes 4 on its first day (day 0); a delivery of 5 arrives on day 3 (2024-07-18); B takes 6 on its last day (day 4)
  const F59 = { v: 1, materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 't', type: 'consumable', opening: 10 }, { id: 'M2', code: 'SND', name: 'Sand', unit: 't', type: 'consumable', opening: 2 }],
    entries: [{ id: 'N1', kind: 'activity', obj: 'A', mat: 'M1', mode: 'fixed', qty: 4, timing: 'start' }, { id: 'N2', kind: 'activity', obj: 'B', mat: 'M1', mode: 'fixed', qty: 6, timing: 'finish' }],
    deliveries: [{ id: 'D1', mat: 'M1', date: '2024-07-18', qty: 5 }] };
  const p = mini({ F59 }), cpm = E.solveCPM(p), ctx = makeCtx(p, cpm, START);
  const one = materialPanel(p, ctx, 'M1', 5);
  eq(one.series[0].pts.map(q => q.v), [6, 6, 6, 11, 5], 'balance of Cement: 10 - 4 = 6, delivery +5 on day 3 = 11, -6 on day 4 = 5');
  eq([one.series[0].name, one.series.length], ['Cement', 1], 'the series carries the material name');
  eq(materialPanel(p, ctx, '', 5).series[0].pts.map(q => q.v), [8, 8, 8, 13, 7], 'all materials together: the opening stock adds (10 + 2 = 12 - 4 = 8 ...)');
  eq(materialPanel(mini({}), makeCtx(mini({}), cpm, START), '', 5).note, 'no materials', 'a project without materials says so (a note, no series)');
  // a balance that goes negative needs a pane axis below zero
  const neg = materialPanel(p, ctx, 'M2', 5);
  eq(neg.series[0].pts.map(q => q.v), [2, 2, 2, 2, 2], 'a material nobody uses stays at its opening stock');
}

console.log('user field pane (hand-computed)');
{
  const F49 = { fields: [{ code: 'TXT', name: 'Note', type: 'text' }, { code: 'Q', name: 'Quantity', type: 'number' }], values: { A: { Q: 4, TXT: 'x' }, B: { Q: 9 } }, renames: {} };
  const p = mini({ F49 }), cpm = E.solveCPM(p), uf = computeTable(p, { cpm, day0: 0 }).values;
  const r = userFieldPanel(p, cpm, uf, '');
  eq(r.series[0].pts.map(q => q.v), [2, 2, 3, 3, 3], 'Q spread evenly over each activity: A 4/2 = 2 a day, B 9/3 = 3 a day');
  eq(r.series[0].name, 'Quantity', 'the default is the first numeric field, named by its field name');
  eq(userFieldPanel(p, cpm, uf, 'TXT').note, 'no numeric user field', 'a text field cannot be plotted');
  eq(userFieldPanel(mini({}), cpm, new Map(), '').note, 'no numeric user field', 'no user field at all: a note');
  eq(userFieldPanel(p, cpm, uf, 'Q').series[0].pts.length, 5, 'one point per day up to the finish');
}

console.log('cash flow pane (hand-computed)');
{
  // cost: A 40 fixed (20 a day, days 0-1), B 60 (20 a day, days 2-4): cumulative 0 20 40 60 80 100 at t = 0..5; funding 100 from day 1, 50 from day 3
  // the tranches are linked to funding milestones by the real linkTranches, the cost comes from the real priceProject (F42, which never reads F32): a linked tranche is in neither the cost nor the F32 line the pane sees, so it must count as funding
  const p0 = mini({}); let fund = emptyFunding();
  for (const [date, amount] of [['2024-07-16', 100], ['2024-07-18', 50], ['2024-07-17', 999]]) fund = addTranche(fund, { date, amount }).model;
  const lk = linkTranches(p0, seedModel(p0), fund, START), F64 = { ...lk.fund, limit: { amount: 0, period: 'month' } };
  ok(lk.fund.tranches.every(t => t.act), 'every tranche is tied to a milestone');
  const p = { ...lk.project, ext: { F64 } }, cpm = E.solveCPM(p);
  const priced = priceProject(p, cpm, { lumpSums: [{ act: 'A', amount: 40 }, { act: 'B', amount: 60 }] }, null).per;
  const r = cashFlowPanel(p, cpm, priced, START);
  const by = Object.fromEntries(r.series.map(s => [s.name, s.pts.map(q => q.v)]));
  eq(by.Expense, [0, 20, 40, 60, 80, 100], 'expense: the cumulative cost (the S-curve of the cost pane)');
  eq(by.Funding, [0, 100, 1099, 1149, 1149, 1149], 'funding: every tranche, linked ones too, from their NET day (day 1: 100, day 2: +999, day 3: +50)');
  eq(by.Balance, [0, 80, 1059, 1089, 1069, 1049], 'balance = funding - expense');
  eq(cashFlowPanel(p, cpm, null, START).note, 'cost not set up (F42)', 'no cost: the same note as the cost panes');
  eq(cashFlowPanel(mini({}), cpm, priced, START).note, 'no funding', 'cost but no funding: a note, not a flat line');
  // negative values: the axis and the path use the lowest value
  const ax = paneAxis(100, 100, -50);
  eq(ax.map(t => t.label), ['-50', '25', '100'], 'axis ticks run from the lowest to the highest value');
  eq(seriesPath([{ t: 0, v: -50 }, { t: 1, v: 100 }], 10, 100, 100, -50), 'M0.0,94.0 L10.0,6.0', 'a path scaled with a minimum below zero');
}

console.log('time scale: two tiers at every zoom, non-work shading');
{
  const day0 = Date.UTC(2024, 6, 15);
  const units = {};
  for (const z of ZOOMS) {
    const ppd = { hour: 200, day: 20, week: 7, month: 2.8, quarter: 1.2, year: 0.4 }[z];
    const t = buildTiers({ day0, win: z === 'year' ? 900 : z === 'quarter' ? 400 : 60, ppd });
    ok(t.top.length > 0 && t.bottom.length > 0, z + ': both header tiers are filled');
    units[z] = [t.top[0].label, t.bottom[0].label];
  }
  eq(units.hour[0], '15 JUL', 'hour zoom: day over hours (top tier is the day)');
  eq(units.hour[1], '00', 'hour zoom: the bottom tier starts at hour 00');
  eq(units.day, ['JUL 2024', '15'], 'day zoom: month over day number');
  eq(units.year[0], '2024', 'year zoom: the year on the top tier');
  eq(units.year[1], 'Q3', 'year zoom: quarters below');
  // 14 days, Monday start: Sat/Sun are days 5, 6, 12, 13
  const cal = E.buildConstruction().calendars.wd5;
  const bands = nonWorkBands({ ...cal, day0: 1 }, 14, 20);
  eq(bands.map(b => [b.x, b.w]), [[100, 40], [240, 40]], 'weekend bands: days 5-6 and 12-13 at 20 px a day');
  // hours: with the shading off, no hour is tinted; with it on, the night hours and the weekend days are
  const tint = (shade, isWork) => buildTiers({ day0, win: 7, ppd: 200, isWorkDay: isWork, shade }).bottom.filter(b => b.bg !== 'transparent').length;
  eq(tint(false, () => true), 0, 'shading off: no hour is tinted');
  ok(tint(true, t => t < 5) > 0, 'shading on: night hours and non-working days are tinted');
  const sat = buildTiers({ day0, win: 7, ppd: 200, isWorkDay: t => t < 5, shade: true }).bottom.filter(b => b.x >= 5 * 200 && b.bg === 'transparent');
  eq(sat.length, 0, 'every hour of a non-working day is tinted, not only the night');
}

console.log('status line and shell status bar: link filter, data date');
{
  eq(statusLine({ n: 30, linkBeam: 'A14', drivingOnly: true, counts: { noPred: 1, noSucc: 1 }, tableW: 420, ppd: 8, cursor: '12-Sep-24', dataDate: '01-Aug-24' }),
    '30 activities · data date 01-Aug-24 · Links: beam of A14, driving only · no predecessors 1 · no successors 1 · table 420 px · 8 px/day · cursor 12-Sep-24', 'the Gantt status line names the data date');
  eq(statusLine({ n: 3 }), '3 activities', 'without a data date the line is unchanged');
  eq(linkFilterText({ linkBeam: 'A14', drivingOnly: true }), 'beam of A14, driving only', 'link filter text, shared by both bars');
  eq(linkFilterText({}), '', 'no link filter: empty');
  const info = (extra) => wsWindowActions.wsShellInfo.call({ project: { name: 'P', activities: [{}, {}], dataDate: 3 }, state: { startDate: START, tab: 'gantt', selection: 'A9', datasetKey: 'demo', gantt: {}, ...extra },
    fmtDate: (d) => 'D' + d, wsDirty: () => false, wsRole: () => 'admin', projActive: () => null, calcStamp: () => 's', _custom: null });
  eq(info({}).dataDate, 'D3', 'the status bar shows the project data date when no cutoff record gives one');
  eq(info({}).links, '', 'no Gantt link filter: nothing to show');
  eq(info({ gantt: { linkBeam: true, linkDrivingOnly: true } }).links, 'beam of A9, driving only', 'the Gantt link filter reaches the shell status bar');
  eq(info({ tab: 'data', gantt: { linkBeam: true } }).links, '', 'only on the Gantt tab');
  const shell = read('workspace/ShellChrome.jsx');
  ok(/ws-sb-ganttlinks/.test(shell) && /i\.links/.test(shell), 'the shell status bar renders the Gantt link filter');
  ok(/ws-sb-date/.test(shell) && /ws-sb-dirty/.test(shell), 'the shell status bar keeps the data date and the unsaved flag');
  // calculation state: dirty (auto-recalc off, edited) and calculated
  const cs = createCalcState({ now: () => 5 });
  cs.calculated({ kind: 'cpm', ms: 3, n: 10 });
  eq(indicatorModel(cs.get(), { autoRecalc: false }).kind, 'idle', 'calculated: idle with the last-run stamp');
  cs.edited({ autoRecalc: false });
  eq(indicatorModel(cs.get(), { autoRecalc: false }).kind, 'edited', 'edited with auto-recalc off: the footer says edited (dirty)');
  ok(/CalcIndicator/.test(shell), 'the calculation state is part of the shell status bar');
}

// ---------------------------------------------------------------- the real ganttVals on a stub app
const tmp = mkdtempSync(join(here, '../node_modules/.sm-lowerpanes-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const entry = join(tmp, 'gv.js'), out = join(tmp, 'gv.mjs');
writeFileSync(entry, `export { ganttViewActions } from ${JSON.stringify(srcDir('state/ganttView.js'))};`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  loader: { '.png': 'empty', '.svg': 'empty', '.woff2': 'empty' }, plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const { ganttViewActions } = await import(pathToFileURL(out).href);

console.log('ganttVals: panes, legend, header');
{
  const DAY = 86400000, t0 = Date.UTC(2024, 6, 15), noop = () => {};
  const mkApp = (p, gantt) => {
    const cpm = E.solveCPM(p), dd = { S: cpm.S, F: cpm.F, makespan: cpm.makespan, usage: cpm.usage, overloads: [], kind: 'cpm', partial: null, res: cpm };
    const app = { ...ganttViewActions, E, project: p, baseline: cpm, leveled: null, changeBaseline: null, state: { tab: 'gantt', gantt, selection: null, startDate: START },
      startUTC: () => t0, fmtDate: (d) => new Date(t0 + d * DAY).toISOString().slice(0, 10), calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null,
      gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => cpm, setState: noop, gtSet: noop, gtToggleIn: noop };
    return { cpm, v: app.ganttVals({ crash: null, dd, geom: { crit: new Set(cpm.critical) }, overN: 0, p, playback: null, spanShown: cpm.makespan, st: app.state, unit: 'wd', sdv: null }).gtv };
  };
  const demo = E.buildConstruction();
  const first = demo.activities[0].id, second = demo.activities[1].id;
  const ext = {
    F59: { v: 1, materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 't', opening: 5 }], entries: [{ id: 'N1', kind: 'activity', obj: first, mat: 'M1', mode: 'fixed', qty: 8, timing: 'start' }], deliveries: [] },
    F49: { fields: [{ code: 'Q', name: 'Quantity', type: 'number' }], values: { [first]: { Q: 10 }, [second]: { Q: 20 } }, renames: {} },
    F64: { tranches: [{ id: 'F1', date: '2024-08-01', amount: 100000, act: null }], limit: { amount: 0, period: 'month' } },
  };
  const p = { ...demo, ext: { ...(demo.ext || {}), ...ext } };
  const r = mkApp(p, { panels: ['material', 'userfield', 'cashflow', 'workload'], panelMat: 'M1', links: false, histAvail: true });
  const pane = (k) => r.v.gtPanels.find(q => q.key === k);
  eq(r.v.gtPanels.map(q => q.key), ['material', 'userfield', 'cashflow', 'workload'], 'the four panes are built in the order chosen');
  ok(pane('material').paths.some(q => q.d) && !pane('material').note, 'material balance draws a line');
  ok(/Cement/.test(pane('material').legend.map(l => l.name).join()), 'its legend names the material');
  ok(pane('userfield').paths.some(q => q.d) && !pane('userfield').note, 'the user field pane draws the field');
  eq(pane('userfield').legend.map(l => l.name), ['Quantity'], 'its legend names the field');
  eq(pane('cashflow').legend.map(l => l.name), ['Expense', 'Funding', 'Balance'], 'cash flow: expense, funding and balance lines');
  ok(pane('material').title !== 'pn.material' && pane('userfield').title !== 'pn.userfield' && pane('cashflow').title !== 'pn.cashflow', 'every pane has a translated title');
  const empty = mkApp(demo, { panels: ['material', 'userfield', 'cashflow'], links: false });
  eq(empty.v.gtPanels.map(q => !!q.note), [true, true, true], 'without material, user field and funding data each pane says why it is empty');
}

console.log('ganttVals: legend parity');
{
  const DAY = 86400000, t0 = Date.UTC(2024, 6, 15), noop = () => {};
  const run = (p, gantt) => {
    const cpm = E.solveCPM(p), dd = { S: cpm.S, F: cpm.F, makespan: cpm.makespan, usage: cpm.usage, overloads: [], kind: 'cpm', partial: null, res: cpm };
    const app = { ...ganttViewActions, E, project: p, baseline: cpm, leveled: null, changeBaseline: null, state: { tab: 'gantt', gantt, selection: null, startDate: START },
      startUTC: () => t0, fmtDate: (d) => new Date(t0 + d * DAY).toISOString().slice(0, 10), calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null,
      gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => cpm, setState: noop, gtSet: noop, gtToggleIn: noop };
    return { v: app.ganttVals({ crash: null, dd, geom: { crit: new Set(cpm.critical) }, overN: 0, p, playback: null, spanShown: cpm.makespan, st: app.state, unit: 'wd', sdv: null }).gtv, cpm };
  };
  const demo = E.buildConstruction();
  const keys = (r) => r.v.gtLegend.map(l => l.key);
  const plain = run(demo, { links: false });
  ok(!keys(plain).includes('hm') && !keys(plain).includes('al') && !keys(plain).includes('ov'), 'a plain project lists none of hammock, ALAP, overload');
  const withHammock = { ...demo, activities: demo.activities.map((a, i) => (i === 1 ? { ...a, kind: 'LOE' } : a)) };
  ok(keys(run(withHammock, { links: false })).includes('hm'), 'a hammock in the project adds the hammock entry');
  ok(keys(run(demo, { links: false, showAlap: true })).includes('al'), 'ALAP ghost entry with the layer on');
  // overload strip: the workload pane of a resource over its capacity draws red bands and lists the entry
  const cpm = E.solveCPM(demo);
  const over = demo.resources.find(rs => (cpm.usage[rs.id] || []).some(u => u > rs.cap));
  ok(!!over, 'the demo has a resource over its capacity (test premise)');
  const ov = run(demo, { links: false, panels: ['workload'], panelRes: over.id, highlightOver: true });
  ok(keys(ov).includes('ov') && ov.v.gtPanels[0].overBands.length > 0, 'workload pane: overload entry and bands for the days over capacity');
  const ovOff = run(demo, { links: false, panels: ['workload'], panelRes: over.id, highlightOver: false });
  ok(!keys(ovOff).includes('ov') && !ovOff.v.gtPanels[0].overBands.length, 'highlight off: no bands, no entry');
  // actual portion: the grey part with two-tone, else the progress line; only when something has progress
  const k0 = demo.activities.findIndex(a => a.dur > 0), prog = { ...demo, activities: demo.activities.map((a, i) => (i === k0 ? { ...a, status: 'Active', p6: { phys: 40 } } : a)) };
  ok(keys(run(prog, { links: false, twoTone: true })).includes('tt'), 'two-tone: the grey actual-portion entry');
  const line = run(prog, { links: false, twoTone: false });
  ok(keys(line).includes('pg') && !keys(line).includes('tt'), 'progress line entry when the bars carry the thin progress line');
  ok(!keys(run(demo, { links: false })).includes('pg'), 'no progress anywhere: no entry');
}

console.log('ganttVals: time scale and status');
{
  const DAY = 86400000, t0 = Date.UTC(2024, 6, 15), noop = () => {};
  const run = (gantt, selection = null) => {
    const p = E.buildConstruction(), cpm = E.solveCPM(p), dd = { S: cpm.S, F: cpm.F, makespan: cpm.makespan, usage: cpm.usage, overloads: [], kind: 'cpm', partial: null, res: cpm };
    const app = { ...ganttViewActions, E, project: { ...p, dataDate: 4 }, baseline: cpm, leveled: null, changeBaseline: null, state: { tab: 'gantt', gantt, selection, startDate: START },
      startUTC: () => t0, fmtDate: (d) => new Date(t0 + d * DAY).toISOString().slice(0, 10), calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null,
      gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => cpm, setState: noop, gtSet: noop, gtToggleIn: noop };
    return app.ganttVals({ crash: null, dd, geom: { crit: new Set(cpm.critical) }, overN: 0, p: app.project, playback: null, spanShown: cpm.makespan, st: app.state, unit: 'wd', sdv: null }).gtv;
  };
  const on = run({ links: false, zoom: 'day' }), off = run({ links: false, zoom: 'day', shadeNonWork: false });
  ok(on.gtBands.length > 0 && off.gtBands.length === 0, 'shadeNonWork switches the weekend bands');
  ok(on.gtT2.some(c => c.bg !== 'transparent') && off.gtT2.every(c => c.bg === 'transparent'), 'and the tinted days of the bottom tier');
  const hrOff = run({ links: false, zoom: 'hour', shadeNonWork: false });
  ok(hrOff.gtT2.every(c => c.bg === 'transparent'), 'hour zoom with shading off: no tinted hour');
  ok(/data date 2024-07-19/.test(run({ links: false }).gtStatus), 'the Gantt status line shows the data date');
  ok(/Links: beam of X1, driving only/.test(run({ links: false, linkBeam: true, linkDrivingOnly: true }, 'X1').gtStatus), 'and the link filter');
}

console.log('wiring');
{
  const tab = read('views/GanttTab.jsx') + read('views/GanttDiagrams.jsx'), lay = read('state/ganttLayouts.js'), f07 = read('workspace/windows/F07Window.jsx');
  ok(/pn\.overBands/.test(tab), 'the pane draws its overload bands');
  ok(/panelMat/.test(lay) && /panelField/.test(lay), 'the diagrams tab chooses the material and the user field');
  ok(/PANELS\.map/.test(f07), 'F07 lists every pane from PANELS');
}


console.log('diagrams: the strip, the Spider default, the switch (W7 panes)');
{
  const D = normalizeSettings({});
  eq(effectivePanes(D, false), [], 'a non-Spider project shows no pane by default (today output)');
  eq(effectivePanes(D, true), SPIDER_SET, 'a Spider project shows Earned value + the two Success Probability Trends by default');
  ok(withPanes(D, false) === D, 'withPanes returns the very same settings for a non-Spider project');
  eq(withPanes(normalizeSettings({ diagrams: false, panels: ['cost'] }), false).panels, [], 'the switch off: no pane, whatever was stored');
  eq(withPanes(normalizeSettings({ diagrams: false }), true).panels, [], 'the switch off on a Spider project: the old behaviour, no strip');
  eq(withPanes(normalizeSettings({ panels: ['cost'] }), true).panels, ['cost'], 'a stored list wins over the Spider default');
  eq(normalizeSettings({ diagrams: 'x' }).diagrams, null, 'a non-boolean switch is the default (null)');
  eq(paneEdit(D, true, 'toggle', 'eva'), { panels: ['trendscen', 'trendmc'], diagrams: true }, 'unticking one default pane keeps the other two');
  eq(paneEdit(normalizeSettings({ panels: ['eva'] }), true, 'toggle', 'eva'), { panels: [], diagrams: false }, 'unticking the last pane of a Spider project switches the strip off (the default would come back)');
  eq(paneEdit(D, false, 'toggle', 'cost'), { panels: ['cost'], diagrams: true }, 'ticking a kind adds it');
  eq(paneEdit(D, false, 'spider'), { panels: SPIDER_SET.slice(), diagrams: true }, 'Add all Spider panes');
  eq(paneEdit(normalizeSettings({ panels: ['cost', 'scurve'] }), false, 'spider').panels, ['cost', 'scurve', 'eva', 'trendscen'].slice(0, MAX_PANES), 'Add all Spider panes keeps what is shown and stops at the cap');
  eq(paneEdit(D, true, 'hide'), { panels: [], diagrams: false }, 'Hide all');
  eq(paneEdit(normalizeSettings({ diagrams: false }), true, 'toggle', 'cost'), { panels: ['cost'], diagrams: true }, 'ticking a kind while the switch is off turns the strip back on with just that kind');
  eq(paneEdit(D, true, 'switch', true).diagrams, true, 'the switch back on');
  eq(paneEdit(D, true, 'move', { key: 'eva', d: 1 }).panels, ['trendscen', 'eva', 'trendmc'], 'move down');
  ok(paneEdit(D, true, 'move', { key: 'eva', d: -1 }) === null, 'moving the first pane up is a no-op');
  const full = normalizeSettings({ panels: ['cost', 'scurve', 'eva', 'workload'] });
  eq(paneEdit(full, false, 'toggle', 'trend').panels, ['cost', 'scurve', 'eva', 'workload'], 'no fifth pane');
  eq(paneRange({ series: [], fit: true }, []), [0, 1], 'a fit pane with no data falls back to 0..1 like the others');
  eq(paneRange({ fit: true }, [20, 72]), [20, 72], 'a fit pane is drawn on its data range, not 0..100');
  eq(paneRange({}, [-5, 40]), [-5, 40], 'other panes: from 0 or below, up to the max');
  const ax = niceAxis(20.29, 71.58, 84);
  ok(ax[0].v === 20.29 && ax[ax.length - 1].v === 71.58 && ax.every(t => t.y >= 6 && t.y <= 78), 'the fit axis runs from the lowest to the highest value inside the pane');
  ok(ax.slice(1).every((t, i) => Math.abs(t.y - ax[i].y) >= 16), 'and its labels never touch');
  eq(NOTE_ACTION['no monte carlo'], ['F66', 'run_mc'], 'no Monte Carlo run: the button opens the risk window');
  // Spider trend rows of the file -> the two lines, real values only
  const row = (m, code, date, v, type) => ({ f_Method: m, SpentObjCode: code, SpentObjType: type || 'DD', Date: date, ProbTerm: String(v) });
  const proj = { spiderSource: { fileRows: { trendsProbability: [row('3 Scenarios', 'DurSumD', '01/10/20 00:00:00', 70), row('3 Scenarios', 'DurSumD', '01/03/20 00:00:00', 60), row('3 Scenarios', 'E', '01/03/20 00:00:00', 40, 'CC'), row('Monte Carlo', 'DurSumD', '01/03/20 00:00:00', 80)] } } };
  const day0 = Date.UTC(2020, 0, 1), s3 = spiderTrendPanel(proj, '3 Scenarios', day0);
  eq(s3.series.map(q => q.name), ['Duration, Days', 'Expenses'], 'trend series: Duration, Days and Expenses');
  eq(s3.series[0].pts, [{ t: 2, v: 60 }, { t: 9, v: 70 }], 'trend points: days from the Gantt start, sorted, the file own values');
  ok(s3.fit === true, 'a trend pane is fitted');
  eq(spiderTrendPanel(proj, 'Monte Carlo', day0).series.map(q => q.name), ['Duration, Days'], 'Monte Carlo: only the lines the file has');
  eq(spiderTrendPanel({ spiderSource: { fileRows: {} } }, 'Monte Carlo', day0), { note: 'no monte carlo' }, 'no rows: a note, never invented numbers');
  eq(spiderTrendPanel({}, '3 Scenarios', day0), { note: 'no scenarios' }, 'no Spider source: a note');
  eq(spiderEvaPanel({ activities: [], spiderSource: { activities: [], fileRows: {} } }, {}, {}, day0), { note: 'cost not set up (F42)' }, 'EVA with no expenses: a note');
}

console.log('test-gantt-lowerpanes: ' + n + ' checks passed');
