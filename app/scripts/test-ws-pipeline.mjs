// F207 Pipeline (option E): the pure part behind the pipeline canvas (app/src/workspace/logic/pipeline.js), run on the
// Riverside Depot demo sample from engine.js. Run: node scripts/test-ws-pipeline.mjs
import * as P from '../src/workspace/logic/pipeline.js';
import { buildConstruction, solveCPM } from '../src/engine/engine.js';
import { runHealth } from '../src/agent/dcma.js';
import * as E from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import strings from '../src/i18n/ws/pipeline.js';
import { readFileSync } from 'node:fs';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const used = new Set();
const t = (k, v) => { used.add(k); let s = strings.en[k]; if (s == null) return k; for (const [a, b] of Object.entries(v || {})) s = s.split('{' + a + '}').join(String(b)); return s; };

// the sample and its facts (engine.js is the trusted math; the screen only reads it)
const project = buildConstruction();
const cpm = solveCPM(project);
const health = runHealth(project, cpm);
const facts = P.factsOf(project, cpm, { startISO: '2024-07-15', health, sample: true });
ok(facts.ok && facts.acts === 30 && facts.resources === 6, 'factsOf: Riverside has 30 activities and 6 resources');
ok(facts.makespanWd === cpm.makespanWd && facts.makespanWd === 93, 'factsOf: the finish in working days is the CPM one (93)');
ok(facts.finishISO > facts.start && /^\d{4}-\d\d-\d\d$/.test(facts.finishISO), 'factsOf: finish date after the start');
ok(facts.overloads === cpm.overloads.length && facts.overloads > 0 && facts.overRes.length > 0, 'factsOf: overloads come from the CPM');
ok(facts.bac > 0 && facts.currency === project.currency, 'factsOf: budget at completion from rates x units x days');
ok(facts.dcmaChecks > 0 && facts.dcmaFail + facts.dcmaWarn > 0, 'factsOf: DCMA findings counted (Riverside has a lags failure)');
ok(P.factsOf(null, null).ok === false && P.factsOf(null, null).acts === 0, 'factsOf: no project and no CPM gives an empty, not-ok fact set');

// charts
const charts = P.chartsOf(project, cpm, facts, health);
ok(charts.RH && charts.RH.t === 'hist' && charts.RH.vals.length === charts.RH.cats.length && charts.RH.limit > 0, 'crewChart: weekly peaks against a limit');
ok(charts.RH.over === charts.RH.vals.filter((v) => v > charts.RH.limit).length, 'crewChart: weeks over the limit counted');
ok(charts.FD && charts.FD.vals.reduce((a, b) => a + b, 0) === project.activities.filter((a) => a.status !== 'Complete').length, 'floatChart: every open activity in one bucket');
ok(charts.DR && charts.DR.t === 'radar' && charts.DR.thr === 95 && charts.DR.vals.every((v) => v >= 0 && v <= 100), 'dcmaChart: pass rates 0-100 against 95');
ok(charts.SC && charts.SC.t === 'line' && charts.SC.ser[0][1].every((v, i, a) => i === 0 || v >= a[i - 1]), 'sCurveChart: cumulative, never falls');
ok(P.sCurveChart(project, cpm, { ...facts, bac: 0 }) === null, 'sCurveChart: no rates, no curve');
const days = Array.from({ length: 200 }, (_, i) => facts.finishDay - 5 + (i % 20));
const mc = P.mcChart(days, facts);
ok(mc && mc.n === 200 && mc.vals.reduce((a, b) => a + b, 0) === 200, 'mcChart: every iteration in one bin');
ok(mc.p50ISO <= mc.p80ISO && mc.marks.map((m) => m[1]).join() === 'plan,P50,P80' && mc.onPlan >= 0 && mc.onPlan <= 100, 'mcChart: P50 <= P80, marks plan/P50/P80');
ok(P.mcChart([], facts) === null, 'mcChart: no iterations, no chart');

// the graph
const g = P.buildGraph(facts, t, undefined, charts);
const ids = g.nodes.map((n) => n.id);
ok(g.stages.length === 6 && ['SRC', 'UPD', 'RES', 'CAL', 'LOGIC', 'MS', 'CPM', 'LEV', 'COST', 'DCMA', 'GANTT', 'SC', 'LA', 'SNAP', 'RH', 'FD', 'DR', 'MC', 'REP'].every((i) => ids.includes(i)), 'buildGraph: 19 cards in 6 stages');
ok(g.edges.every(([a, b]) => ids.includes(a) && ids.includes(b)), 'buildGraph: every wire joins two cards');
ok(g.nodes.every((n) => n.l && !n.l.startsWith('ws.pl.') && n.why && !n.why.startsWith('ws.pl.')), 'buildGraph: every card has a name and a why from the strings');
ok(g.nodes.find((n) => n.id === 'LEV').f === 'warn' && g.nodes.find((n) => n.id === 'DCMA').f === 'warn', 'buildGraph: overloads and DCMA findings flag their cards');
ok(same(g.todo, ['LEV', 'MC', 'SNAP']), 'buildGraph: levelling, Monte Carlo and snapshot are not built yet');
ok(P.ups(g, 'REP').has('SRC') && P.dns(g, 'SRC').has('REP') && !P.ups(g, 'SRC').size, 'ups / dns walk the wires');
ok(P.chain(g, 'LEV').has('RES') && P.chain(g, 'LEV').has('REP') && !P.chain(g, 'LEV').has('DR'), 'chain: the selected card, what feeds it and what it feeds');
const noDl = P.buildGraph({ ...facts, deadlineWd: null }, t, undefined, {});
ok(!noDl.nodes.some((n) => n.id === 'MS' || n.id === 'RH') && noDl.edges.every(([a, b]) => a !== 'MS' && b !== 'MS'), 'buildGraph: no target, no target card; no chart, no chart card');
const late = P.buildGraph({ ...facts, deadlineWd: 80 }, t, undefined, charts);
ok(late.nodes.find((n) => n.id === 'MS').f === 'late' && late.edges.find(([a, b]) => a === 'MS' && b === 'CPM')[3] === 'gap', 'buildGraph: past the target flags the target and its wire');
ok(P.buildGraph({ ...facts, ok: false, error: 'loop' }, t).cpmFailed, 'buildGraph: a CPM that failed marks the run failed');

// run model: precedence and states
let rs = P.newRunState(g);
ok(P.status(g, rs, 'LEV') === 'todo' && P.status(g, rs, 'CPM') === 'done', 'status: not built before done');
ok(P.badge(g, rs, g.nodes.find((n) => n.id === 'DCMA')) === 'warn', 'badge: done with a warning flag reads warn');
rs = P.markChanged(rs, ['UPD']);
ok(P.status(g, rs, 'UPD') === 'changed' && P.status(g, rs, 'CPM') === 'stale' && P.status(g, rs, 'REP') === 'stale' && P.status(g, rs, 'RES') === 'done', 'markChanged: the card edited, its downstream re-run, the rest done');
const rr = P.rerunSet(g, rs).map((n) => n.id);
ok(rr.includes('UPD') && rr.includes('CPM') && rr.includes('LEV') && !rr.includes('RES'), 'rerunSet: changed, stale and not-built cards');
const prec = { ...rs, bypass: ['CPM'], failed: ['CPM'], changed: ['CPM'] };
ok(P.status(g, prec, 'CPM') === 'bypass', 'status: bypass wins over failed and changed');
ok(P.status(g, { ...rs, failed: ['CPM'], changed: ['CPM'] }, 'CPM') === 'failed', 'status: failed wins over changed');
ok(P.status(g, { ...P.newRunState(g), failed: ['CPM'] }, 'GANTT') === 'skip', 'status: below a failed card reads skipped');

// run what changed: one id, per-card records, cache for the rest; levelling fails when a crew is short
let clk = 0;
const clock = () => (clk += 3);
const exec = (n) => ({ ok: true, sum: n.l + ' ok' });
const g2 = { ...g, fail: { LEV: 'short' } };
const r1 = P.doRun(g2, rs, exec, clock, '10:00');
ok(r1.sum.id === 'R-0001' && r1.rs.runId === 2 && r1.rs.runs.length === 1, 'doRun: run id R-0001, history kept');
ok(r1.sum.failed.includes('LEV') && P.status(g2, r1.rs, 'LEV') === 'failed', 'doRun: a failing step is failed');
ok(r1.sum.skipped.includes('GANTT') && P.status(g2, r1.rs, 'GANTT') === 'skip' && P.status(g2, r1.rs, 'REP') === 'skip', 'doRun: everything below the failure is skipped, the report included');
ok(r1.rs.rec.CPM && r1.rs.rec.CPM.ms > 0 && r1.rs.rec.CPM.run === 1 && r1.rs.rec.LEV.error, 'doRun: per-card records with time, run id and error');
ok(r1.sum.cached === g2.nodes.length - P.rerunSet(g2, rs).length, 'doRun: the rest come from cache');
ok(P.status(g2, r1.rs, 'CPM') === 'done' && P.status(g2, r1.rs, 'UPD') === 'done', 'doRun: the edited card and its run are done');
const rep1 = P.reportOf(g2, r1.rs, facts, t, r1.sum);
ok(rep1.gap.includes(g.nodes.find((n) => n.id === 'LEV').l) && rep1.run.includes('R-0001'), 'reportOf: the report notes the failed step and the run');
// bypass the failing step: inputs pass through, downstream re-runs, report rebuilt
let rs2 = P.toggleBypass(r1.rs, 'LEV');
ok(P.status(g2, rs2, 'LEV') === 'bypass' && P.status(g2, rs2, 'GANTT') === 'stale', 'toggleBypass: bypassed, its downstream re-runs');
const r2 = P.doRun(g2, rs2, exec, clock, '10:01');
ok(r2.sum.id === 'R-0002' && !r2.sum.failed.length && P.status(g2, r2.rs, 'REP') === 'done', 'doRun after bypass: nothing fails, the report is built');
const rep2 = P.reportOf(g2, r2.rs, facts, t, r2.sum);
ok(!rep2.gap && rep2.bypassed.includes(g.nodes.find((n) => n.id === 'LEV').l), 'reportOf: the report notes the bypassed step');
ok(P.status(g2, P.toggleBypass(r2.rs, 'LEV'), 'LEV') === 'changed', 'toggleBypass twice: back on, counts as edited');
// run everything / run up to here
const ra = P.runAll(g, P.newRunState(g), exec, clock);
ok(ra.sum.n === g.nodes.length && ra.sum.cached === 0 && P.rerunSet(g, ra.rs).length === 0, 'runAll: every card ran, nothing left to re-run');
const rsb = P.markChanged(ra.rs, ['RES']);
const rb = P.runBranch(g, rsb, 'LEV', exec, clock);
ok(rb.sum.upTo === 'LEV' && rb.sum.ran.includes('RES') && rb.sum.ran.includes('LEV') && !rb.sum.ran.includes('COST'), 'runBranch: only the branch up to the card runs');
ok(P.status(g, rb.rs, 'COST') === 'stale' && P.status(g, rb.rs, 'RH') === 'stale', 'runBranch: what the edit reaches outside the branch stays to re-run');
ok(P.runBranch(g, ra.rs, 'LEV', exec, clock).rs === ra.rs, 'runBranch: nothing to run leaves the state as it was');
// change detection
const fp = P.fpParts(project);
const p2 = JSON.parse(JSON.stringify(project)); p2.activities[3].dur += 2;
ok(same(P.changedParts(fp, P.fpParts(p2)), ['SRC']) && same(P.changedParts(null, fp), []), 'fpParts / changedParts: a duration edit marks the schedule card only');
const p3 = JSON.parse(JSON.stringify(project)); p3.dataDate = (p3.dataDate | 0) + 7;
ok(P.changedParts(fp, P.fpParts(p3)).includes('UPD'), 'changedParts: a new data date marks the progress update');

// layout
const pos = P.tidy(g);
ok(Object.keys(pos).length === g.nodes.length && pos.SRC.x === P.colX(0) && pos.REP.x === P.colX(5), 'tidy: every card in its stage column');
ok(pos.UPD.y > pos.SRC.y && pos.UPD.y - pos.SRC.y === P.CARD_H + 28, 'tidy: cards stack down the column');
const fv = P.fitView(pos, 900, 600);
ok(fv.z >= P.Z_MIN && fv.z <= 1, 'fitView: zoom within 0.3 and 1');
const z = P.zoomAt({ x: 0, y: 0, z: 1 }, 10, 100, 100);
ok(z.z === P.Z_MAX && P.zoomAt({ x: 0, y: 0, z: 1 }, 0.01, 0, 0).z === P.Z_MIN, 'zoomAt: clamped to 0.3-2');
ok(P.snapTo(33, true) === 40 && P.snapTo(33, false) === 33, 'snapTo: 20 px grid when on');
const fs = P.freeSpot(pos, pos.CPM.x, pos.CPM.y, 'X');
ok(fs.x === pos.CPM.x && fs.y > pos.CPM.y, 'freeSpot: lands below the cards it would cover');
const nd = P.nudge(pos, ['SRC', 'UPD'], [1, 0], true);
ok(nd.SRC.x === pos.SRC.x + P.GRID && nd.UPD.x === pos.UPD.x + P.GRID && nd.RES.x === pos.RES.x, 'nudge: one grid step for the picked cards only');
const al = P.align({ a: { x: 10, y: 0 }, b: { x: 50, y: 100 }, c: { x: 30, y: 400 } }, ['a', 'b', 'c'], 'left');
ok(al.a.x === 10 && al.b.x === 10 && al.c.x === 10, 'align left');
const at = P.align({ a: { x: 10, y: 30 }, b: { x: 300, y: 10 } }, ['a', 'b'], 'top');
ok(at.a.y === 10 && at.b.y === 10, 'align top');
const ds = P.align({ a: { x: 0, y: 0 }, b: { x: 0, y: 50 }, c: { x: 0, y: 300 } }, ['a', 'b', 'c'], 'dist');
ok(ds.b.y === 150, 'align dist: space evenly');
ok(/^M[\d.]+,[\d.]+ C/.test(P.edgePath({ x: 0, y: 0, w: 176, h: 76 }, { x: 300, y: 100, w: 176, h: 76 })), 'edgePath: a curve from one card to the next');
ok(P.edgePath({ x: 0, y: 0, w: 176, h: 76 }, { x: 0, y: 200, w: 176, h: 76 }).startsWith('M0,'), 'edgePath: same column loops on the left');
const mr = P.mmRect(pos, { x: 0, y: 0, z: 1 }, 600, 400);
ok(mr.w > 0 && mr.h > 0 && mr.x >= 0 && mr.w <= P.MM_W, 'mmRect: the visible area inside the minimap');
const mj = P.mmJump(pos, { x: 0, y: 0, z: 1 }, 600, 400, 75, 48);
ok(Number.isFinite(mj.x) && Number.isFinite(mj.y) && mj.z === 1, 'mmJump: click moves the view');
ok(P.centreOn(pos, { x: 0, y: 0, z: 0.5 }, 600, 400, 'CPM').z === 0.8, 'centreOn: at least 80 % zoom');

// undo / redo, 50 steps
let h = P.newHist();
for (let i = 0; i < 60; i++) h = P.pushUndo(h, i);
ok(h.u.length === P.UNDO_CAP && h.u[0] === 10, 'pushUndo: capped at 50 steps');
const u1 = P.undo(h, 'cur');
ok(u1.snap === 59 && u1.h.r.at(-1) === 'cur', 'undo: back one step, redo kept');
const r1b = P.redo(u1.h, 59);
ok(r1b.snap === 'cur' && P.redo(P.newHist(), 0) === null && P.undo(P.newHist(), 0) === null, 'redo; nothing to undo or redo gives null');

// added cards: charts land in free space, templates, remove only what was added
const ac = P.addChart({ n: [], e: [], t: [] }, g.nodes.find((n) => n.id === 'CPM'), 'hist', charts.FD, pos, 'Float', 'why');
ok(ac.id === 'X1' && ac.added.n[0].user && ac.added.e[0][0] === 'CPM', 'addChart: a user card wired from the selected card');
ok(!Object.entries(pos).some(([k, p]) => Math.abs(p.x - ac.pos.X1.x) < P.CARD_W && Math.abs(p.y - ac.pos.X1.y) < P.CARD_H), 'addChart: lands in free space');
ok(P.removable(ac.added, 'X1') && !P.removable(ac.added, 'CPM'), 'removable: only cards the user added');
ok(P.removeCard(ac.added, 'X1').n.length === 0 && P.removeCard(ac.added, 'X1').e.length === 0, 'removeCard: the card and its wires go');
const tp = P.addTemplate({ n: [], e: [], t: [] }, P.tplSteps(P.TEMPLATES[0], t), pos, () => charts.SC, { why: (i) => 'step ' + i, head: 'H', text: 'T' });
ok(tp.ids.length === P.TEMPLATES[0].steps.length && tp.added.e.length === tp.ids.length - 1 && tp.added.t.length === 1, 'addTemplate: a chain of steps with a note');
ok(tp.ids.every((i) => tp.pos[i].y > Math.max(...Object.values(pos).map((p) => p.y))), 'addTemplate: placed below the canvas');
ok(P.TEMPLATES.every((x) => P.TEMPLATE_CATS.includes(x.cat)) && P.TEMPLATES.filter((x) => x.featured).length === 3, 'TEMPLATES: every template in a category, 3 featured');
const g3 = P.buildGraph(facts, t, tp.added, charts);
ok(g3.nodes.length === g.nodes.length + tp.ids.length && P.tidy(g3, tp.pos)['N1'], 'buildGraph with added cards; tidy keeps notes');

// filters, search, tabs
ok(g.nodes.filter((n) => P.vfOk(g, P.newRunState(g), n, 'charts')).every((n) => n.k === 'chart'), 'vfOk charts: charts only');
ok(P.vfOk(g, P.newRunState(g), g.nodes.find((n) => n.id === 'LEV'), 'att') && !P.vfOk(g, P.newRunState(g), g.nodes.find((n) => n.id === 'SRC'), 'att'), 'vfOk att: needs attention only');
ok(P.vfOk(g, rs, g.nodes.find((n) => n.id === 'CPM'), 'edit') && !P.vfOk(g, rs, g.nodes.find((n) => n.id === 'RES'), 'edit'), 'vfOk edit: edited or re-run only');
ok(P.findCards(g, 'crew')[0].id === 'RH' && P.findCards(g, '').length === 8 && P.findCards(g, 'zzz').length === 0, 'findCards: by name, at most 8');
let nav = P.newNav();
nav = P.navPush(nav, 'REP'); nav = P.navPush(nav, 'MC');
const bk = P.navGo(nav, -1, () => true);
ok(bk.cur === 'REP' && P.navGo(bk, 1, () => true).cur === 'MC', 'navGo: back and forward');
ok(P.navGo(nav, -1, (x) => x !== 'REP').cur === 'pipe' && P.navGo(P.newNav(), -1, () => true) === null, 'navGo: skips closed tabs; nowhere to go is null');
ok(P.truncate('Monthly progress report for the depot', 22).length === 22 && P.truncate('Short') === 'Short', 'truncate: long names cut to 22 with an ellipsis');
ok(P.tracePath(g, 'REP')[0].id === 'REP' && P.tracePath(g, 'REP').length === P.ups(g, 'REP').size + 1, 'tracePath: the card then everything upstream');

// Issue gate, report, trace
const fl = P.flagged(g, P.newRunState(g));
ok(fl.some((n) => n.id === 'LEV') && fl.some((n) => n.id === 'DCMA'), 'flagged: warning cards count');
ok(!P.issueGate(g, P.newRunState(g), []).ok && P.issueGate(g, P.newRunState(g), fl.map((n) => n.id)).ok, 'issueGate: locked until every flagged card is reviewed');
const html = P.reportHtml(P.reportOf(g, ra.rs, facts, t, ra.sum), g, t('ws.pl.sample'));
ok(html.startsWith('<!DOCTYPE html>') && html.includes(t('ws.pl.r_crit')) && html.includes('Sample data') && !/<script/i.test(html), 'reportHtml: one file, the sections, labelled sample, no script');
const csv = P.traceCsv(g, ra.rs, t('ws.pl.trace_head').split(','));
ok(csv.split('\n').length === g.nodes.length + 2 && csv.startsWith('Card,Stage'), 'traceCsv: one row per card with a header');
ok(P.reportHtml({ title: '<x>', run: '', secs: [] }, g, '').includes('&lt;x&gt;'), 'reportHtml escapes');

// what the screen keeps
const sv = P.cleanSaved({ pos, view: { x: 1, y: 2, z: 9 }, mode: 'lanes', snap: false, revd: ['LEV', 3], cmt: { LEV: [{ text: 'check crane', at: '2026-12-11' }, { text: '  ' }] }, added: ac.added }, ids);
ok(sv.pos && sv.view.z === P.Z_MAX && sv.mode === 'lanes' && sv.snap === false, 'cleanSaved: layout, zoom (clamped), lanes, snap kept');
ok(same(sv.revd, ['LEV']) && sv.cmt.LEV.length === 1 && sv.added.n.length === 1, 'cleanSaved: review marks, comments (blank dropped), added cards kept');
ok(!P.cleanSaved({ pos: { SRC: { x: 1, y: 1 } } }, ids).pos && same(P.cleanSaved('junk', ids), {}), 'cleanSaved: a layout that misses a card is dropped');
ok(P.cleanSaved({ cmt: { A: Array.from({ length: 30 }, (_, i) => ({ text: 'c' + i })) } }, []).cmt.A.length === 20, 'cleanSaved: at most 20 comments per card');
ok(P.cleanMode('full') === 'full' && P.cleanMode(undefined) === 'simple' && P.cleanMode('x') === 'simple', 'cleanMode: Simple is the default');

// what the cards do when they run: engine.js levelling, mc.js Monte Carlo (seeded), a snapshot checksum
const ex = P.makeExec(project, cpm, facts, t, { E, simulate, charts });
const lev = ex(g.nodes.find((n) => n.id === 'LEV'));
ok(lev.ok && /0 overloads left/.test(lev.sum), 'makeExec LEV: levelling leaves no overloads on the sample (' + lev.sum + ')');
const mcr = ex(g.nodes.find((n) => n.id === 'MC'));
ok(mcr.ok && mcr.ch && mcr.ch.t === 'mc' && mcr.ch.n >= 200 && mcr.ch.p50ISO >= facts.start, 'makeExec MC: seeded Monte Carlo gives a finish histogram with P50 / P80');
ok(same(ex(g.nodes.find((n) => n.id === 'MC')).ch, mcr.ch), 'makeExec MC: same seed, same result');
ok(/checksum [0-9A-Z]{6}/.test(ex(g.nodes.find((n) => n.id === 'SNAP')).sum), 'makeExec SNAP: a checksum of the dates');
ok(ex(g.nodes.find((n) => n.id === 'RH')).ch === charts.RH && ex(g.nodes.find((n) => n.id === 'CPM')).ok, 'makeExec: charts and CPM');
ok(Object.values(P.riskInputs(project)).every((r) => r.o <= r.ml && r.ml <= r.p), 'riskInputs: optimistic <= most likely <= pessimistic');
const rsMc = P.doRun(g, P.newRunState(g), ex, clock).rs;
ok(P.chartOf(rsMc, g.nodes.find((n) => n.id === 'MC')).t === 'mc' && P.chartOf(P.newRunState(g), g.nodes.find((n) => n.id === 'MC')) === null, 'chartOf: Monte Carlo drawn only after a run');
ok(P.reportOf(g, rsMc, facts, t, null).secs.some((s) => s[2].includes('MC')), 'reportOf: the risk section appears once Monte Carlo ran');

// the rows a card's tab lists
for (const id of ['SRC', 'RES', 'CAL', 'LOGIC', 'MS', 'CPM', 'LEV', 'COST', 'DCMA', 'LA', 'SNAP', 'FD']) {
  const r = P.rowsOf(id, project, cpm, facts, health, t);
  ok(r.head.length > 0 && r.rows.length > 0 && r.rows.every((row) => row.length === r.head.length) && r.head.every((h) => !h.startsWith('ws.pl.')), 'rowsOf ' + id + ': ' + r.total + ' rows, columns named');
}
ok(P.rowsOf('SRC', project, cpm, facts, health, t).total === 30 && P.rowsOf('LEV', project, cpm, facts, health, t).total === cpm.overloads.length, 'rowsOf: every activity, every overload');
ok(P.rowsOf('LOGIC', project, cpm, facts, health, t).rows.length <= 60 && P.rowsOf('LOGIC', project, cpm, facts, health, t).total === facts.links, 'rowsOf: at most 60 rows, the total counted');
ok(P.rowsOf('REP', project, cpm, facts, health, t).head.length === 0, 'rowsOf: the report has its own view, no rows');

// the 26 fixes and the strings
ok(P.FIXES.length === 26 && P.FIXES.every(([n], i) => n === i + 1), 'FIXES: the 26 review fixes in order');
for (let i = 1; i <= 26; i++) t('ws.pl.fx' + i);
const en = Object.keys(strings.en), idk = Object.keys(strings.id);
ok(en.length === idk.length && en.every((k) => k.startsWith('ws.pl.') && strings.id[k] && strings.en[k]), 'strings: every key in English and Indonesian');
const missing = [...used].filter((k) => !(k in strings.en));
ok(!missing.length, 'strings: every key the logic uses exists' + (missing.length ? ' (missing ' + missing.join(', ') + ')' : ''));
// every ws.pl key the window and the logic name in code exists
const src = ['../src/workspace/windows/F207Window.jsx', '../src/workspace/windows/F207Canvas.jsx', '../src/workspace/windows/F207Side.jsx', '../src/workspace/windows/F207Chart.jsx']
  .map((f) => { try { return readFileSync(new URL(f, import.meta.url), 'utf8'); } catch { return ''; } }).join('\n');
const named = [...src.matchAll(/['"`](ws\.pl\.[a-z0-9_]+)['"`]/g)].map((m) => m[1]);
const lost = [...new Set(named)].filter((k) => !k.endsWith('_') && k !== 'ws.pl.fx' && !(k in strings.en));
const fam = [ // the keys the window builds from a prefix
  ...P.TEMPLATES.flatMap((x) => ['tp_' + x.id, 'td_' + x.id, ...x.steps.map((st) => st[1])]), ...P.TEMPLATE_CATS.map((c) => 'tc_' + c),
  ...P.RUN_STATES.flatMap((st) => ['rs_' + st, 'st_' + st]), ...P.FILTERS.map((f) => 'f_' + f), ...['warn', 'late', 'done'].map((f) => 'flag_' + f),
  ...P.CHART_MENU.map((m) => m[2]), ...['source', 'rule', 'run', 'check', 'view', 'snap', 'chart', 'report', 'link', 'note'].map((k) => 'k_' + k),
  ...['in_pane', 'trace_pane', 'quick', 'open_tab', 'run_here', 'bypass', 'unbypass', 'rev_mark', 'rev_unmark', 'comment', 'remove', 'copy_ref'],
  ...['search', 'run', 'undo', 'shift', 'arrows', 'delete', 'dbl', 'ctx', 'esc', 'help'].map((k) => 'key_' + k),
].map((k) => 'ws.pl.' + k).filter((k) => !(k in strings.en));
ok(!fam.length, 'strings: every key built from a prefix exists' + (fam.length ? ' (missing ' + fam.join(', ') + ')' : ''));
ok(!lost.length, 'strings: every ws.pl key the window names exists' + (lost.length ? ' (missing ' + lost.join(', ') + ')' : ''));

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
