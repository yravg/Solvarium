// SchedGen (docs/requirements/schedgen.prd.md): the generative scheduling model end to end.
// Core (hand-computed): FNV-1a, statistics merge, classifier, resource roles, zones, holdout split and gate. Generation: determinism, every industry
// schedules, validates, passes the DCMA structure checks, MC P50 inside [optimistic, pessimistic], versions' data dates increase and actuals sit
// before them, Spider tables and working rules. Learning: learn -> generate reproduces the corpus duration medians. Enrichment never overwrites a
// given field. Model hygiene: the committed library holds no local (client) source. Bridge: solv.gen.* over MCP.   node scripts/test-schedgen.mjs
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import * as E from '../src/engine/engine.js';
import { validateProject } from '../src/engine/validate.js';
import { runHealth } from '../src/agent/dcma.js';
import { DEFAULT_SCHEME } from '../src/analysis/quality/metrics.js';
import { spiderToProject } from '../src/io/spider.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { hash32, stat, addStat, mergeStat, meanOf, sdOf } from '../src/schedgen/rng.js';
import { seedClassifier, classify, tokens } from '../src/schedgen/learn/classify.js';
import { roleOf, extractFeatures } from '../src/schedgen/learn/features.js';
import { createLibrary, addFeatures, mergeLibraries, typeView } from '../src/schedgen/learn/library.js';
import { zonesOf } from '../src/schedgen/generate/network.js';
import { INDUSTRIES } from '../src/schedgen/knowledge.js';
import { isHoldoutSource, holdoutRows } from '../src/schedgen/eval/holdout.js';
import { generate, enrich, applyEnrichment, industries, loadLibrary } from '../src/schedgen/index.js';
import { gate } from './lib-holdout.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 16);
const LIB = await loadLibrary(), EMPTY = createLibrary();

console.log('— core —');
ok(hash32('a').toString(16) === 'e40c292c', 'FNV-1a of "a" is e40c292c (the published test vector)');
{
  const a = stat(); [1, 2, 3].forEach(x => addStat(a, x)); const b = addStat(stat(), 4), m = mergeStat(a, b);
  ok(a.n === 3 && a.s === 6 && a.ss === 14 && m.n === 4 && m.s === 10 && m.ss === 30 && meanOf(m) === 2.5 && Math.abs(sdOf(m) - 1.2910) < 1e-4 && m.min === 1 && m.max === 4, 'statistics: 1,2,3 + 4 -> n 4, sum 10, sum of squares 30, mean 2.5, sd 1.2910, min 1, max 4');
}
{
  const c = seedClassifier();
  ok(classify(c, 'Asphalt wearing course, Section 2').type === 'ASP' && classify(c, 'Pile caps zone A').type === 'FND' && classify(c, 'Elevator installation, core 1').type === 'LFT' && classify(c, 'Practical completion', 0).type === 'MS', 'classifier: asphalt -> ASP, pile caps -> FND, elevator -> LFT, a zero-duration activity -> milestone');
  ok(JSON.stringify(tokens('Excavating the 3 Trenches')) === '["excavat","trench"]', 'tokens: lower case, stop words and numbers dropped, light stemming');
  ok(roleOf('Grader') === 'GRD' && roleOf('Bulldoser 1') === 'DOZ' && roleOf('Worker') === 'LAB' && roleOf('Welder B') === 'WEL' && roleOf('Zzz') === 'OTH', 'resource roles: Grader GRD, Bulldoser DOZ, Worker LAB, Welder WEL, unknown OTH');
}
{
  const r = zonesOf(INDUSTRIES.road, 1, 'detailed'), b = zonesOf(INDUSTRIES.building, 8, 'summary');
  ok(r.length === 4 && r[0].label === 'Section 1 (km 0-0.25)' && r[3].label === 'Section 4 (km 0.75-1)' && r.every(z => z.units === 1), 'zones: 1 km road = 4 sections of 0.25 km, labelled by chainage');
  ok(b.map(z => z.label).join('|') === 'Levels 1-2|Levels 3-5|Levels 6-8' && b.reduce((s, z) => s + z.units, 0) === 8, 'zones: 8 floors at summary detail = 3 groups (2 + 3 + 3 floors)');
}
ok(isHoldoutSource('spider:1km_CS') && !isHoldoutSource('spider:1km_road') && isHoldoutSource('spiderjson:1km_road#json') === isHoldoutSource('spider:1km_road'), 'holdout split frozen: 1km_CS held out, 1km_road trains, its JSON export falls on the same side');
{
  const g1 = gate(['a'], [{ q: 'a', pass: true }, { q: 'b', pass: true }]), g2 = gate(['a'], [{ q: 'a', pass: false }, { q: 'b', pass: true }]), g3 = gate(['a'], [{ q: 'a', pass: true }]);
  ok(g1.ok && !g2.ok && g2.lost[0] === 'a' && !g3.ok, 'gate (lib-holdout.mjs): gains b -> ok; loses a -> refused; gains nothing -> refused');
}

console.log('— generation —');
{
  const spec = { industry: 'building', size: 6, start: '2027-03-01', seed: 3 };
  const a = generate(spec, { library: EMPTY, mc: false }), b = generate(spec, { library: EMPTY, mc: false }), c = generate({ ...spec, seed: 4 }, { library: EMPTY, mc: false });
  ok(sha(a.project) === sha(b.project) && sha(a.spider) === sha(b.spider) && sha(a.project) !== sha(c.project), 'deterministic: same spec + seed -> byte-identical project and Spider file; another seed -> another project (hash ' + sha(a.project) + ')');
}
const rows = [];
for (const { id } of industries()) {
  const g = generate({ industry: id, seed: 11, start: '2027-01-04' }, { library: LIB, iterations: 200 }), p = g.project, cpm = E.solveCPM(p);
  const v = validateProject(p, { cpm }), h = runHealth(p, cpm, DEFAULT_SCHEME), struct = h.filter(x => x.no >= 1 && x.no <= 9 && x.status === 'fail').map(x => x.no);
  const R = g.realism, dd = g.versions.map(x => x.dataDate), acts = g.versions.flatMap(x => x.project.activities.map(a => [a, x.dataDate]));
  ok(g.ok && cpm.ok !== false && v.ok && !struct.length, `${id}: ${p.activities.length} activities schedule (finish day ${cpm.makespan}), validate, DCMA checks 1-9 pass${struct.length ? ' (fails ' + struct + ')' : ''}`);
  ok(dd.length === 5 && dd.every((d, i) => i === 0 || d > dd[i - 1]) && acts.every(([a, d]) => (a.actStart == null || a.actStart < d || (a.dur === 0 && a.actStart <= d)) && (a.actFinish == null || a.actFinish <= d)) && g.versions.every(x => E.solveCPM(x.project).ok !== false),
    `${id}: 5 versions, data dates ${dd.join(' < ')}, every actual start before and every actual finish at or before its data date, each version schedules`);
  ok(R.risk && R.risk.inRange && R.risk.p50 >= R.risk.opt && R.risk.p50 <= R.risk.pes, `${id}: Monte Carlo P50 ${R.risk && R.risk.p50} inside [optimistic ${R.risk && R.risk.opt}, pessimistic ${R.risk && R.risk.pes}]`);
  const rr = R.rules;
  ok(rr.formulas[0] === rr.formulas[1] && rr.filters[0] === rr.filters[1] && rr.scripts[0] === rr.scripts[1] && rr.formulas[1] >= 5 && rr.scripts[1] >= 3, `${id}: rules run in the app: formulas ${rr.formulas.join('/')}, filters ${rr.filters.join('/')}, scripts ${rr.scripts.join('/')}`);
  ok(R.coverage.have >= R.coverage.richest && !R.coverage.missing.length, `${id}: Spider tables ${R.coverage.have} filled, the richest corpus project has ${R.coverage.richest}; none of the corpus tables missing`);
  const back = spiderToProject(g.spider, {}).project, links = (q) => q.activities.reduce((s, a) => s + (a.preds || []).length, 0);
  ok(back.activities.length === p.activities.length && links(back) === links(p) && back.resources.length === p.resources.length, `${id}: the Spider file reads back through spiderToProject: ${back.activities.length} activities, ${links(back)} links, ${back.resources.length} resources`);
  rows.push([id, p.activities.length, cpm.makespan, R.score, R.dcma.score, R.risk.p50, R.coverage.have]);
}
console.log('realism: ' + rows.map(r => `${r[0]} acts ${r[1]} finish ${r[2]} d score ${r[3]} dcma ${r[4]} P50 ${r[5]} tables ${r[6]}`).join('; '));

console.log('— learning —');
{
  // corpus: 6 synthetic road projects from the prior; learn them; the learned medians must come back in what the learned model generates
  let L = createLibrary();
  for (let s = 1; s <= 6; s++) { const g = generate({ industry: 'road', size: 2, seed: s }, { library: EMPTY, mc: false }); addFeatures(L, extractFeatures({ project: g.project, cls: L.cls, industry: 'road' }), 'syn:' + s); }
  const out = generate({ industry: 'road', size: 2, seed: 99 }, { library: L, mc: false }), f = extractFeatures({ project: out.project, cls: L.cls, industry: 'road' }), by = {};
  for (const a of f.acts) if (a.type && a.type !== 'MS' && a.dur > 0) (by[a.type] ||= []).push(a.dur);
  const off = Object.entries(by).filter(([t]) => typeView(L, 'road', t)).map(([t, ds]) => [t, Math.abs(Math.log([...ds].sort((x, y) => x - y)[ds.length >> 1] / typeView(L, 'road', t).dur))]);
  ok(off.length >= 6 && off.every(([, d]) => d <= Math.LN2), 'learn -> generate: every work type\'s median duration within a factor of 2 of the learned corpus (' + off.map(([t, d]) => t + ' ' + Math.round(Math.exp(d) * 100) / 100).join(', ') + ')');
  const m = mergeLibraries(L, L), m2 = mergeLibraries(L, createLibrary({ seed: false }));
  ok(m.sources.length === L.sources.length && m.blocks.all.projects === L.blocks.all.projects && m2.blocks.all.projects === L.blocks.all.projects, 'merge: a library merged with itself counts each source once; an empty local library changes nothing');
  const held = [{ id: 'syn:9', f: extractFeatures({ project: generate({ industry: 'road', size: 2, seed: 9 }, { library: EMPTY, mc: false }).project, cls: L.cls, industry: 'road' }) }];
  const hr = holdoutRows(L, held);
  ok(hr.length > 10 && hr.filter(r => r.pass).length / hr.length > 0.8 && JSON.stringify(hr) === JSON.stringify(holdoutRows(L, held)), `holdout rows: ${hr.filter(r => r.pass).length} of ${hr.length} cases pass on a held-out sibling, same rows on a second run`);
}
ok(LIB.sources.length >= 20 && LIB.sources.every(s => /^(spider|spiderjson|p6|pack|demo):/.test(s.id)), `committed model: ${LIB.sources.length} sources, all from the repo corpus (no local client source id)`);

console.log('— enrichment —');
{
  const H = 300, cal = E.makeCalendar('c', '5 day', [1, 1, 1, 1, 1, 0, 0], 0, H);
  const sparse = { key: 'x', name: 'Office block', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: cal }, resources: [{ id: 'R1', name: 'Tower crane', cap: 1, rate: 900 }],
    activities: [
      { id: 'A1', name: 'Bulk excavation', dur: 10, preds: [], req: {}, cal: 'c' },
      { id: 'A2', name: 'Pile caps and ground beams', dur: 12, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 }, cal: 'c' },
      { id: 'A3', name: 'Concrete frame level 1', dur: 15, preds: [{ id: 'A2', type: 'FS', lag: 2 }], req: {}, cal: 'c' },
      { id: 'A4', name: 'Drylining and ceilings level 1', dur: 9, preds: [], req: {}, cal: 'c' },
      { id: 'A5', name: 'Xyzzy', dur: 3, preds: [{ id: 'A3', type: 'FS', lag: 0 }], req: {}, cal: 'c' },
    ], ext: { F49: { fields: [{ code: 'Qty', name: 'My quantity', type: 'text' }], values: { A1: { Qty: 'mine' } }, renames: {} } } };
  const pr = enrich(sparse, { library: LIB, industry: 'building' }), crew = pr.rows.filter(r => r.field === 'crew').map(r => r.id), link = pr.rows.find(r => r.field === 'link' && r.id === 'A4');
  ok(pr.rows.every(r => r.reason) && crew.includes('A1') && !crew.includes('A2') && pr.flags.some(f => /A5/.test(f)), 'proposal: every row has a reason; a crew for A1, none for A2 (it has one); A5 (no clear type) is flagged, not guessed');
  ok(link && link.apply === false, 'missing logic: A4 has no predecessor -> a suggested link, not applied by default');
  const after = applyEnrichment(sparse, pr), same = (a, b) => a.name === b.name && a.dur === b.dur && JSON.stringify(a.preds) === JSON.stringify(b.preds);
  ok(after.activities.every((a, i) => same(a, sparse.activities[i])) && JSON.stringify(after.activities[1].req) === '{"R1":1}' && after.resources[0].rate === 900, 'Accept: names, durations, logic and the given crew of A2 unchanged; existing resource untouched');
  const q = after.ext.F49.fields.filter(f => f.code === 'Qty');
  ok(q.length === 1 && q[0].name === 'My quantity' && after.ext.F49.values.A1.Qty === 'mine' && after.ext.F71.scripts.length >= 3 && after.ext.F24.saved.length >= 3, 'Accept: the project\'s own user field Qty and its value stay; scripts and filters are added');
  const ticked = applyEnrichment(sparse, pr, { links: ['A4'] });
  ok(!link.after || ticked.activities[3].preds.some(p => p.id === link.after.id), 'a ticked suggested link is added; the rest stays unlinked');
  ok(E.solveCPM(after).ok !== false && validateProject(after).ok, 'the enriched project schedules and validates');
}

console.log('— chat (planApp) —');
{
  const { routeAnswer } = await import('../src/agent/answers.js'), { planReply, openTemplate } = await import('../src/agent/planApp.js'), { applyPlanOp } = await import('../src/agent/planChat.js');
  const msg = 'generate a realistic 18-month hospital schedule starting 3 Feb 2027';
  ok(routeAnswer(msg) === 'schedgen' && routeAnswer('make this schedule realistic') === 'schedgen' && routeAnswer('New schedule for a 3 storey office building starting 5 January 2027') === 'newsched', 'routes: the two SchedGen sentences go to schedgen; "new schedule for ..." stays with the wizard');
  let opened = null;
  const app = { E, project: null, builderOpen: async (res) => { opened = res; } };
  const r = await planReply(app, 'schedgen', msg, {}), a = r.proposal && r.proposal.action;
  ok(a && a.kind === 'open_template' && a.schedgen && a.schedgen.start === '2027-02-03' && a.schedgen.months === 18 && /Nothing is created yet/.test(r.text), 'generate: a proposal (open_template + spec, start 2027-02-03, 18 months); nothing created before Accept');
  const t = await openTemplate(app, a), n = Number((/(\d+) activities/.exec(r.proposal.edits[0].after) || [])[1]);
  ok(/Opened/.test(t) && opened && opened.project.activities.length === n && opened.startDate === '2027-02-03', `Accept opens the same project as the preview (${n} activities)`);
  const H = 200, sparse = { key: 'y', name: 'Office block', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '5 day', [1, 1, 1, 1, 1, 0, 0], 0, H) }, resources: [],
    activities: [{ id: 'B1', name: 'Bulk excavation', dur: 8, preds: [], req: {}, cal: 'c' }, { id: 'B2', name: 'Concrete frame level 1', dur: 12, preds: [{ id: 'B1', type: 'FS', lag: 0 }], req: {}, cal: 'c' }] };
  const r2 = await planReply({ E, project: sparse }, 'schedgen', 'make this schedule realistic', {}), fx = r2.proposal && r2.proposal.action;
  const after = fx && applyPlanOp(sparse, fx.fix);
  ok(fx && fx.kind === 'plan_fix' && fx.fix.op === 'plan:schedgen' && after.activities.every(x => Object.keys(x.req).length) && after.activities.map(x => x.dur).join() === '8,12', 'enrich: a plan_fix proposal; applyPlanOp gives every activity a crew and keeps the durations');
}

console.log('— bridge (MCP) —');
{
  const dir = mkdtempSync(join(tmpdir(), 'sg-bridge-'));
  process.env.SOLV_BRIDGE_DIR = join(dir, 'ws'); process.env.SOLV_BRIDGE_LOG = join(dir, 'b.log'); process.env.SCHEDGEN_LOCAL_DIR = join(dir, 'local');
  for (const k of ['AIRL_P6_DIR', 'AIRL_SPIDER_DIR', 'SCHEDGEN_LOCAL_DIRS']) delete process.env[k];
  const { solvBridge } = await import('../../server/bridge/index.mjs'), { createMcpHandler } = await import('../../server/bridge/mcp.mjs'), { workspace } = await import('../../server/bridge/core.mjs');
  const b = solvBridge({ ws: workspace(join(dir, 'ws')), log: join(dir, 'b.log') });
  const h = createMcpHandler(b, { write: false, remote: false }), hw = createMcpHandler(b, { write: true, remote: false });
  await h.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); await hw.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  const call = async (H, name, args) => (await H.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } })).result;
  const names = (await h.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' })).result.tools.map(t => t.name).filter(n => n.startsWith('solv.gen.'));
  const namesW = (await hw.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' })).result.tools.map(t => t.name).filter(n => n.startsWith('solv.gen.'));
  ok(names.join() === 'solv.gen.industries,solv.gen.generate,solv.gen.enrich,solv.gen.evaluate,solv.gen.export' && namesW.length === 7, 'tools/list: 5 gen tools read-only; learn and train appear only with SOLV_BRIDGE_WRITE');
  const gr = await call(h, 'solv.gen.generate', { industry: 'pipeline', size: 8, start: '2027-04-05', iterations: 100 }), g = gr.structuredContent;
  ok(!gr.isError && g.plan.activities > 10 && g.versions.length === 5 && g.scenarios.opt && g.realism.score > 0, `solv.gen.generate: staged plan ${g.plan.activities} activities, 5 versions, 3 scenarios, realism ${g.realism.score}`);
  const ex = (await call(h, 'solv.gen.export', { project: g.plan.id, format: 'spider', inline: true })).structuredContent;
  ok(ex.tables >= 70 && JSON.parse(ex.text).activities.length === g.plan.activities, `solv.gen.export spider: ${ex.tables} non-empty Spider tables, the activities of the plan`);
  const sp = await call(h, 'solv.gen.export', { project: g.plan.id, format: 'sprj', inline: true }), spx = sp.structuredContent;
  if (sp.isError && /SOLVARIUM_PROJECT_DIR/.test(JSON.stringify(sp))) {
    ok(true, 'solv.gen.export sprj: skipped without external .sprj template (clean-room repo)');
  } else {
    const back = !sp.isError && sprjToSpiderJSON(new Uint8Array(Buffer.from(spx.base64, 'base64')));
    ok(back && back.activities.length === g.plan.activities, `solv.gen.export sprj: ${spx && spx.bytes} bytes; the app's .sprj reader reads ${back ? back.activities.length : 0} of ${g.plan.activities} activities back`);
  }
  const xr = (await call(h, 'solv.gen.export', { project: g.versions[2].id, format: 'xer', inline: true })).structuredContent;
  ok(/^ERMHDR/.test(xr.text), 'solv.gen.export xer: a version as P6 XER');
  const imp = (await call(h, 'solv.project.import', { dataset: 'construction' })).structuredContent;
  const en = (await call(h, 'solv.gen.enrich', { project: imp.id, apply: true })).structuredContent;
  ok(en.rows.length > 0 && en.staged && en.staged !== imp.id && en.rows.every(r => r.reason), 'solv.gen.enrich: rows with reasons; apply stages a copy, the source is untouched');
  const ev = (await call(h, 'solv.gen.evaluate', { project: imp.id })).structuredContent;
  ok(Number.isInteger(ev.score) && ev.metrics.some(m => m.key === 'dcma'), `solv.gen.evaluate on an imported project: score ${ev.score}`);
  const lr = await call(h, 'solv.gen.learn', { project: imp.id });
  ok(lr.isError && /^forbidden:/.test(lr.content[0].text), 'solv.gen.learn without SOLV_BRIDGE_WRITE: forbidden');
  const confirmed = async (name, args) => { const pre = (await call(hw, name, args)).structuredContent; return (await call(hw, name, { ...args, confirm_token: pre.confirm_token })).structuredContent; }; // bridge 1.7.0: a destructive tool runs only with its single-use token
  const lw = await confirmed('solv.gen.learn', { project: imp.id }), lw2 = await confirmed('solv.gen.learn', { project: imp.id });
  ok(lw.added && /^L[0-9a-f]{12}$/.test(lw.id) && !lw2.added, 'solv.gen.learn: added to the local corpus under a hash id; a second time it is already there');
  const tr = await confirmed('solv.gen.train', {});
  ok(tr.applied === false && typeof tr.gate.ok === 'boolean', 'solv.gen.train: returns the gate verdict and applies nothing without apply');
  const pg = await h.handle({ jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name: 'generate-realistic-schedule', arguments: { brief: '18-month hospital fit-out starting 3 Feb 2027' } } });
  ok(/solv\.gen\.generate/.test(pg.result.messages[0].content.text), 'prompt generate-realistic-schedule walks through solv.gen.industries, generate, export');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
