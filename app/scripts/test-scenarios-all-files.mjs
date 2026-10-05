// Gate: the whole scenario chain on every file kind the app reads — demo, P6 .xer, Spider JSON, PSPLIB .sm — through the real chat path
// (agentSend -> chatWire): what-ifs, the strategy generator (lever mode and order-only), save-top-N, and the Excel scenario book.
// Owner rule: scenario features work for ALL file kinds; honest replies beat empty tables; order-only keeps every duration byte-identical;
// WBS names (never P6 ids) in labels and in the Impact summary. Real files live outside the repo and SKIP with a note when missing.
// Usage: NODE_ENV=development node scripts/test-scenarios-all-files.mjs   (books land in $TMPDIR, or SCENARIO_BOOK_DIR)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { unzipSync, strFromU8 } from 'fflate';
import { loadKit } from './agent-harness.mjs';
import { readSchedule } from '../src/io/readSchedule.js';
import { scenarioBook, keyDates } from '../src/workspace/logic/scenarioOps.js';
import { scenariosToGanttWorkbook, addDays, listSheets, parseSharedStrings, parseSheet } from '../src/io/xlsxGantt.js';
import { generateStrategies } from '../src/workspace/logic/generate.js';
import { clientFixture, SYNTHETIC } from './fixtures.mjs';

const { makeApp, E } = await loadKit();
let pass = 0, fail = 0, skip = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const note = (m) => { skip++; console.log('SKIP  ' + m); };
const OUT = (process.env.SCENARIO_BOOK_DIR || process.env.TMPDIR || tmpdir()).replace(/\\/g, '/').replace(/\/$/, '') + '/scenarios-all-files';
mkdirSync(OUT, { recursive: true });

const NOTHING_TO_VARY = 'Nothing to vary: no resources, methods or levers on this schedule. Try "generate 5 sequencing strategies" (order only) or set levers in Optimize.';
const NOTHING_TO_REORDER = 'Nothing to reorder: this schedule has no WBS groups or exclusion groups; name the groups, e.g. "generate 5 sequencing strategies for GOWF, SUWF, WPWD".';
const LEVERS_TIE = /^Only as planned is kept: every other tried lever combination/;
const ID_PATH = /^\d+(?:\s\/\s\d+)*$/; // a P6 WBS id path such as '6' or '6 / 2 / 3'

const FILES = [
  { key: 'demo', label: 'Riverside Depot demo', load: () => ({ project: E.datasets.construction(), custom: false }), orders: true },
  { key: 'bun4-xer', label: 'BUN4-REV B2.xer (P6, 1 progress-unit resource)', path: SYNTHETIC ? null : clientFixture('xer-client-a'), orders: true, names: true },
  { key: 'cpoc7-xer', label: 'CPOC7T&I_2412.xer (P6, 0 resources)', path: SYNTHETIC ? null : clientFixture('xer-client-d'), orders: true, nothingToVary: true },
  { key: 'spider', label: '1km road RSC (Spider JSON)', crewsUsed: true, path: process.env.AIRL_SPIDER_JSON || 'E:/devSchedule/Generative Scheduler/outputs/spider-import-cache/1km_road_RSC_advance.json' },
  { key: 'psplib', label: 'PSPLIB j12010_1.sm (flat, no WBS)', path: process.env.AIRL_PSPLIB_SM || 'E:/devSchedule/planlab.ai/PSPLIB Single Mode Data Sets (SM)/j120.sm/j12010_1.sm', nothingToReorder: true },
];
const ask = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent').map(m => String(m.text || '')).join('\n'); };
const head = (t) => t.split('\n')[0].slice(0, 160);
const sheetOf = (buf, name) => { // rows of a tab as arrays of values
  const pkg = unzipSync(new Uint8Array(buf)), sheets = listSheets(pkg), s = sheets.find(x => x.name === name);
  if (!s) return null;
  const sst = pkg['xl/sharedStrings.xml'] ? parseSharedStrings(strFromU8(pkg['xl/sharedStrings.xml'])) : [];
  const { rows } = parseSheet(strFromU8(pkg[s.path]), sst);
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, cells]) => { const out = []; for (const c of cells.values()) out[c.col] = c.v; return out; });
};
const column = (rows, header) => { // the values under a header cell, until the next blank
  const hi = rows.findIndex(r => r.includes(header)); if (hi < 0) return null;
  const ci = rows[hi].indexOf(header), out = [];
  for (let i = hi + 1; i < rows.length && rows[i][ci] != null; i++) out.push(rows[i][ci]);
  return out;
};

for (const f of FILES) {
  console.log(`\n## ${f.label}`);
  let project, custom = true;
  if (f.load) ({ project, custom } = f.load());
  else {
    if (!f.path || !existsSync(f.path)) { note(`${f.label}: file not found (${f.path || 'no path'}), skipped`); continue; }
    const bytes = readFileSync(f.path), name = f.path.split('/').pop(), rs = readSchedule(bytes, name, {});
    project = rs.kind === 'SM' ? E.buildFromSMText(rs.text, name) : rs.project;
  }
  const nAct = project.activities.length, cpm = E.solveCPM(project);
  ok(nAct > 0 && cpm.ok !== false, `${f.key}: imports (${nAct} activities, ${(project.resources || []).length} resources, CPM ${cpm.makespanWd ?? cpm.makespan} ${project.unit || 'd'})`);
  const app = makeApp(project, { custom, startDate: '2026-01-05' });
  app.agentAnalysis = async () => null; app.state.agent.chatMode = 'agent'; app.undos = []; app.snapUndo = (l) => app.undos.push(l);
  const res = project.resources || [], r0 = res[0] ? (res[0].name || res[0].id) : null;
  const ids = project.activities.filter(a => a.id !== 'START' && a.id !== 'END').slice(0, 4).map(a => a.id);
  // 1 what-ifs through the chat path: a scenario, or a question / reason (never silence)
  const qs = [r0 ? `What if we add another ${r0}?` : null, r0 ? `assume 30% monsoon downtime for the ${r0}` : null,
    ids.length >= 2 ? `What if we do #${ids[1]} before #${ids[0]}?` : null, ids.length >= 4 ? `Compare: delay #${ids[2]} by 5 days vs delay #${ids[3]} by 10 days` : null].filter(Boolean);
  for (const q of qs) {
    const n0 = (app.scenarios || []).length, t = await ask(app, q), made = (app.scenarios || []).length - n0;
    const asked = /\?|clarif|which|mana|do not know|zero activities|nothing to/i.test(t);
    ok(made > 0 || asked, `${f.key}: "${q}" -> ${made > 0 ? '+' + made + ' scenario(s)' : 'asks back'}: ${head(t)}`);
    if (/^Compare:/.test(q)) ok(made === 2 || /Not made:/.test(t), `${f.key}: compare of two delays makes 2 scenarios (${made}) or lists the dropped half`);
  }
  // 2 lever mode: a front, or the honest "nothing to vary"
  const t1 = await ask(app, 'generate 5 strategies');
  if (f.nothingToVary) ok(t1.trim() === NOTHING_TO_VARY, `${f.key}: lever mode on a schedule without resources / levers answers exactly the nothing-to-vary line`);
  else ok(/\|\s*#\s*\|/.test(t1) || t1.trim() === NOTHING_TO_VARY || LEVERS_TIE.test(t1), `${f.key}: lever mode posts a strategy table, the nothing-to-vary line or the levers-do-not-bind line: ${head(t1)}`);
  if (f.crewsUsed) ok(/\|\s*#\s*\|/.test(t1) && /\|\s*2\s*\|/.test(t1), `${f.key}: a schedule whose activities demand crews gets a real strategy table (the tightest crews are varied automatically, never "nothing to vary"): ${head(t1)}`);
  ok(!/\|\s*1\s*\|[^\n]*\n(?![\s\S]*\|\s*2\s*\|)/.test(t1), `${f.key}: lever mode never posts a one-row table`);
  // 3 order-only: every duration identical, labels are WBS names, >= 2 orders where the file has groups
  const go = generateStrategies(project, { vary: 'order', budgetMs: 8000, seed: 3, maxStrategies: 5 });
  const dim = go.space.dims.find(d => d.groups), groups = dim ? dim.groups : [];
  ok(!go.space.dims.some(d => d.kind === 'scale' || d.kind === 'mode'), `${f.key}: order-only has no scale / mode dimension`);
  ok(go.strategies.every(s => s.project.activities.every((a, i) => a.dur === project.activities[i].dur && a.id === project.activities[i].id)), `${f.key}: durations byte-identical in every order strategy (${go.strategies.length})`);
  ok(go.strategies.every(s => JSON.stringify(s.project.resources) === JSON.stringify(project.resources)), `${f.key}: resources untouched in every order strategy`);
  if (f.orders) {
    ok(go.strategies.length >= 2 && groups.length >= 2, `${f.key}: order-only finds groups and >= 2 orders (${go.tried} tried, ${go.strategies.length} kept; groups ${groups.join(' | ').slice(0, 140)})`);
    ok(groups.every(g => !ID_PATH.test(String(g))) && go.strategies.every(s => !/Order: \d+( >|$)/.test(s.label)), `${f.key}: group labels are WBS names, never ids (${go.strategies.slice(0, 2).map(s => s.label).join(' / ').slice(0, 160)})`);
    if (f.names) ok(groups.some(g => /GOWF|WPWD|SUWF|TRWM|ERWZL/.test(g)), `${f.key}: the platforms are the order groups`);
  }
  const n1 = (app.scenarios || []).length, t2 = await ask(app, 'generate 3 sequencing strategies'), t3 = await ask(app, 'save the top 2');
  if (f.nothingToReorder) {
    ok(t2.trim() === NOTHING_TO_REORDER, `${f.key}: order-only chat on a flat schedule answers exactly the nothing-to-reorder line`);
    ok((app.scenarios || []).length === n1 && /generate 5 strategies/.test(t3), `${f.key}: save the top 2 after a nothing-to-reorder reply saves nothing and says to generate first`);
  } else {
    ok(/\|\s*Order\s*\|/.test(t2) && (app.scenarios || []).length === n1 + 2, `${f.key}: chat order-only table then "save the top 2" lands 2 scenarios: ${head(t2)}`);
    ok(!/Order: \d+( >|$)/.test(t2), `${f.key}: chat order labels carry WBS names`);
  }
  // 4 the Excel book from every scenario of every creator
  const list = app.scenarios || [];
  const resOf = (p) => { const c = E.solveCPM(p); return { ...c, S: c.ES || c.S, F: c.EF || c.F }; };
  const entries = [{ id: 'open', name: 'Open schedule', parentName: '', creator: '', dataDate: '', project, base: null, res: resOf(project) },
    ...list.map(s => ({ id: s.id, variantOf: s.variantOf, variant: s.variant, simop: s.simop || '', note: s.note || s.prompt || '', name: s.name, parentName: 'Open schedule', creator: s.creator, dataDate: '', project: s.project, base: s.base, res: resOf(s.project) }))];
  const solve = (p) => { const c = E.solveCPM(p); let cost = null; try { cost = E.computeCosts(p, c).total; } catch { /* none */ } return { makespan: c.makespanWd ?? c.makespan, finish: String(c.makespanWd ?? c.makespan), critical: c.critical ? c.critical.size : '', cost }; };
  const day0 = '2026-01-05';
  const tables = scenarioBook(entries, { keys: keyDates(project, null, day0, addDays), solve, unit: project.unit || 'd', day0, addDays, rate: project.penaltyPerDay, standbyRate: project.dayCost, currency: project.currency, title: project.name, plan: 'CPM', summaryNotes: ['test:scenarios-all-files'] });
  const out = scenariosToGanttWorkbook(entries, { day0, meta: {}, template: null, title: project.name, tables, warnings: [] });
  const file = `${OUT}/${f.key}-scenarios.xlsx`; writeFileSync(file, Buffer.from(out.buf));
  ok(tables.length >= 4 && out.buf.byteLength > 5000, `${f.key}: book has ${tables.length} tables, ${entries.length} entries, ${Math.round(out.buf.byteLength / 1024)} KB -> ${file}`);
  const impact = sheetOf(out.buf, 'Impact summary'), scope = sheetOf(out.buf, 'Scope and key dates');
  ok(impact && scope, `${f.key}: Impact summary and Scope and key dates tabs present`);
  if (impact && scope) {
    const loc = column(impact, 'Location') || [], well = column(impact, 'Wellhead') || [], wbs = column(scope, 'Work breakdown') || [];
    const idLike = [...loc, ...well, ...wbs].map(String).filter(v => ID_PATH.test(v));
    ok(!idLike.length, `${f.key}: Location / Wellhead / Work breakdown cells are names, never WBS ids (${idLike.length} id-like of ${loc.length + well.length + wbs.length})`);
    if (f.names) ok(loc.includes('G1 Field') && wbs.some(w => /G1 Field \/ (GOWF|WPWD|SUWF)/.test(w)), `${f.key}: Location reads 'G1 Field', Work breakdown reads 'G1 Field / <platform>' (sample: ${loc[0]} | ${well[0]} | ${String(wbs[0]).slice(0, 60)})`);
  }
}
console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
