// RS-FLD.6: the Spider field families ported to Rust (solvarium-wasm fields_*) through engineApi against their JS rules, for test-engine-wasm.mjs:
// every golden case (engine-rs/golden/fields-*.json) and, with the owner's exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP; SKIP without), every activity
// of every export. Equal = deepStrictEqual (Object.is per value: -0, null and '' kept apart); the export data stays in memory, nothing is written.
import { readFileSync, existsSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert/strict';
import { attrsInput, attrsRows } from '../src/workspace/logic/spiderFields/attrs.js';
import { assignInput, assignRows } from '../src/workspace/logic/spiderFields/assign.js';
import { riskInput, riskRows } from '../src/workspace/logic/spiderFields/risk.js';
import { withVersions, runOf } from './golden-fields-risk.mjs';
import { asgTree } from '../src/analysis/gantt/asgTree.js';
import { readAssignments } from '../src/workspace/logic/resModel.js';
import { spiderCosts, spiderCostRows } from '../src/workspace/logic/spiderFields/cost.js';
import { activityCashFlows, activityFinance } from '../src/workspace/logic/financeCommands.js';
import { evaCompute, evaActivities } from '../src/workspace/logic/eva.js';
import { isoOfDay } from '../src/util/dates.js';

const done = (a) => (a.status === 'Complete' ? a.dur : a.status === 'Active' ? Math.max(0, a.dur - (a.remain != null ? a.remain : a.dur)) : 0);
const rem = (a) => (a.status === 'Complete' ? 0 : a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur);
const hpdOf = (p, a) => ((p.calendars || {})[a.cal || p.defaultCal] || {}).hoursPerDay || 8;

const flat = (v) => (Array.isArray(v) ? v.reduce((s, x) => s + flat(x), 0) : 1); // the cells of a batch

// every export the map names (a mapped value is a file under AIRL_SPIDER_DIR or an absolute path)
export function exportFiles() {
  const dir = (process.env.AIRL_SPIDER_DIR || '').replace(/\\/g, '/').replace(/\/?$/, '/'), mapFile = process.env.AIRL_SPIDER_MAP;
  if (!process.env.AIRL_SPIDER_DIR || !mapFile || !existsSync(mapFile)) return [];
  const names = Object.values(JSON.parse(readFileSync(mapFile, 'utf8'))).filter(v => typeof v === 'string');
  return [...new Set(names.map(v => (/^([a-z]:)?\//i.test(v) ? v : dir + v)))].filter(f => /\.json$/i.test(f) && existsSync(f));
}

export async function checkFields({ ok, engineApi, goldenDir }) {
  const through = (label, input, js, fn = 'fieldsAttrs') => {
    const want = js(input), got = engineApi[fn](input, js);
    ok(engineApi.lastEngine === 'wasm', `${label}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
    try { deepStrictEqual(got, want); } catch (e) { ok(false, `${label}: ${e.message.split('\n').slice(0, 8).join(' ')}`); return 0; }
    ok(true, label);
    return flat(want);
  };
  const g = JSON.parse(readFileSync(goldenDir + '/fields-attrs.json', 'utf8')).cases;
  for (const c of g) through(`attrs golden ${c.label}`, c.input, attrsRows);
  // a refusal (a demand given as text) answers with the JS rules
  const bad = { day0: 0, spider: false, baseline: false, compared: false, hasS: false, members: ['R'], viol: [], pay: [], notices: [], cals: {}, dcals: {}, acts: [{ id: 'A', cells: {}, refs: [], started: false, req: { R: '2' }, work: 1, hpd: 8 }] };
  const r = engineApi.fieldsAttrs(bad, attrsRows);
  ok(engineApi.lastEngine === 'js' && /demand or load that is not a number/.test(engineApi.lastFallbackReason || '') && r[0][29] === 2, `attrs refusal: ${engineApi.lastEngine} ${engineApi.lastFallbackReason}`);
  engineApi.fieldsAttrs({ ...bad, day0: NaN }, attrsRows);
  ok(engineApi.lastEngine === 'js' && /not finite \(day0\)/.test(engineApi.lastFallbackReason || ''), `attrs NaN input: ${engineApi.lastFallbackReason}`);
  const ga = JSON.parse(readFileSync(goldenDir + '/fields-assign.json', 'utf8')).cases;
  for (const c of ga) through(`assign golden ${c.label}`, c.input, assignRows, 'fieldsAssign');
  // a refusal (a fixed volume given as a list) answers with the JS rules
  const badA = { acts: [{ id: 'A', list: [], rows: [{ key: 'A|t:1', kind: 'team', code: '1', team: { fixedMode: 'units', fixedValue: [7] } }] }] };
  const ra = engineApi.fieldsAssign(badA, assignRows);
  ok(engineApi.lastEngine === 'js' && /list or an object where a number/.test(engineApi.lastFallbackReason || '') && ra[0][2][0][12] === 7, `assign refusal: ${engineApi.lastEngine} ${engineApi.lastFallbackReason}`);
  const gr = JSON.parse(readFileSync(goldenDir + '/fields-risk.json', 'utf8')).cases;
  for (const c of gr) through(`risk golden ${c.label}`, c.input, riskRows, 'fieldsRisk');
  // a refusal (a PERT Monte Carlo input: sample.js tabulates it with Math.pow) answers with the JS rules
  const badR = { day0: 0, scen: { model: 'tri', cw: 1, mlIdx: [0, 1, 2], acts: [{ id: 'A', q: 70, hpd: 8, dur: [2, 4, 6], fin: [2, 4, 6], cost: [1, 2, 3], units: [[], [], []], npv: [null, null, null], irr: [null, null, null], crit: null }] },
    acts: [{ id: 'A', dur: 4, hpd: 8, mc: { k: -1, finish: null, cost: 0, req: [], spec: { o: 1, ml: 4, p: 9, dist: 'pert' } } }] };
  const rr = engineApi.fieldsRisk(badR, riskRows);
  ok(engineApi.lastEngine === 'js' && /PERT Monte Carlo input/.test(engineApi.lastFallbackReason || '') && rr[0][26] > 0 && rr[0][26] < 100, `risk refusal: ${engineApi.lastEngine} ${engineApi.lastFallbackReason}`);
  const ownCases = g.length + ga.length + gr.length;

  // RS-FLD.4: cost / finance / EVA on their golden cases and (below) on the inputs each export builds
  const finRows = (i) => [...activityFinance(i).values()];
  const via = (label, fn, input, js) => through(label, input, js, fn);
  const golden = (file, fn, js) => { const c = JSON.parse(readFileSync(goldenDir + '/' + file, 'utf8')).cases; for (const x of c) via(`${fn} golden ${x.label}`, fn, x.input, js); return c.length; };
  const cfCases = golden('fields-cost.json', 'fieldsCost', spiderCostRows) + golden('fields-finance.json', 'fieldsFinance', finRows) + golden('fields-eva.json', 'fieldsEva', evaActivities);
  engineApi.fieldsCost({ tables: { costs: [{ Code: 'L' }], assigns: 'not rows' }, acts: [] }, spiderCostRows);
  ok(engineApi.lastEngine === 'js' && /cost fields answer/.test(engineApi.lastFallbackReason || ''), `cost refusal: ${engineApi.lastFallbackReason}`);

  const files = exportFiles();
  if (!files.length) { console.log('SKIP  fields on the owner\'s exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)'); return { golden: ownCases + cfCases }; }
  const { openExport } = await import('./spider-fields-golden-lib.mjs');
  let cells = 0, opened = 0, aCells = 0, aRows = 0, rCells = 0, pairs = 0;
  const cf = { cost: 0, finance: 0, eva: 0 };
  for (const f of files) {
    const e = openExport(f); if (e.error) continue;
    opened++;
    cells += through(`attrs export #${opened}`, attrsInput(e.project, e.ctx, { cpm: e.ctx.cpm || {}, done, rem, hpdOf }), attrsRows);
    // every activity: its Gantt assignment rows (crew, pool, resource, team) and a team row for every row of the file's teams table
    const p = e.project, A = readAssignments(p), acts = p.activities, tm = new Map();
    for (const r of e.json.teams || []) { const k = String(r.OperCode); (tm.get(k) || tm.set(k, []).get(k)).push(String(r.Code)); }
    const qs = acts.map(a => [...asgTree(p, a.id, A), ...(tm.get(a.id) || []).map(t => ({ key: a.id + '|t:' + t, kind: 'team', code: t, number: null, prod: null }))]);
    aRows += qs.reduce((s, q) => s + q.length, 0);
    aCells += through(`assign export #${opened}`, assignInput(p, A, acts, { rem, hpdOf }, qs), assignRows, 'fieldsAssign');
    // the inputs the catalog builds (tableEngine.js remH, invOf, evaRows), captured through the families' row hooks
    const hours = (a) => { const r = e.ctx.sp(a.id); return r && r.durH != null ? r.durH : rem(a) * hpdOf(p, a); };
    let ci = null; spiderCosts(p, hours, (i) => { ci = i; return spiderCostRows(i); });
    if (ci) cf.cost += via(`cost export #${opened}`, 'fieldsCost', ci, spiderCostRows);
    cf.finance += via(`finance export #${opened}`, 'fieldsFinance', activityCashFlows(p, e.ctx.cpm, isoOfDay(e.day0, 0)), finRows);
    let ei = null; evaCompute({ project: p, activityRows: (i) => { ei = i; return evaActivities(i); } });
    if (ei) cf.eva += via(`eva export #${opened}`, 'fieldsEva', ei, evaActivities);
    // risk: as exported, with synthetic three versions, and with the PERT curve and a short seeded run (uniform, triangle and lognormal inputs, NPV / IRR per iteration)
    const v = withVersions(p), vp = { ...v, ext: { ...v.ext, F43: { model: 'pert' } } };
    rCells += through(`risk export #${opened}`, riskInput(p, e.ctx, acts), riskRows, 'fieldsRisk');
    rCells += through(`risk export #${opened} versions`, riskInput(v, e.ctx, v.activities), riskRows, 'fieldsRisk');
    let run = null; try { run = runOf(vp, 10); } catch { run = null; }
    if (run && run.ok) {
      rCells += through(`risk export #${opened} run`, riskInput(vp, { ...e.ctx, risk: run }, vp.activities, true), riskRows, 'fieldsRisk');
      // NPV / IRR [Probability Monte Carlo]: the per-iteration analysis of a tracked activity on its (start, finish), the cash flows of riskInput's mcFlow
      run.tracked.forEach((id, k) => { const fin = activityCashFlows(vp, { S: { [id]: run.start[k][0] }, F: { [id]: run.finish[k][0] } }, isoOfDay(e.ctx.day0 || 0, 0));
        if (fin.acts.length) { pairs++; cf.finance += via(`finance pair export #${opened} ${k}`, 'fieldsFinance', fin, finRows); } });
    }
  }
  console.log(`fields  attrs: ${opened} exports, ${cells} cells JS = Rust`);
  console.log(`fields  assign: ${opened} exports, ${aRows} assignment / team rows, ${aCells} cells JS = Rust`);
  console.log(`fields  cost ${cf.cost}, finance ${cf.finance}, eva ${cf.eva} rows JS = Rust on ${opened} exports`);
  console.log(`fields  risk: ${opened} exports (as exported, with versions, PERT curve with a run), ${rCells} cells JS = Rust; ${pairs} Monte Carlo (start, finish) cash flows through fieldsFinance`);
  return { golden: ownCases + cfCases, exports: opened, cells: cells + aCells + cf.cost + cf.finance + cf.eva + rCells };
}
