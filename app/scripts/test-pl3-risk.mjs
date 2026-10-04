// PlanLab PRD wave 3, risk cluster (docs/prds/planlabai.prd.md): the F66 post-mitigation pass and the removal runs through the worker pool, clearing
// "% after mitigation" on a stored risk, removal influence per risk / per group / All Threats, pre and post (QSR-006). Pure logic against the real
// modules plus static wiring checks of the screens. No DOM, no client data.
import fs from 'fs';
import * as E from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { pct } from '../src/analysis/risk/sample.js';
import * as Q from '../src/analysis/risk/qsra.js';
import * as MS from '../src/workspace/logic/mcSetup.js';
import { nodeWorkers } from './mc-lib.mjs';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const NW = nodeWorkers();
const counted = () => { const c = { n: 0, spawn: () => { c.n++; return NW.spawn(); } }; return c; };

const p = E.datasets.construction(), cpm = E.solveCPM(p);
const crit = p.activities.filter(a => a.dur > 2 && cpm.TF[a.id] === 0);
const evs = [
  { id: 'R-01', type: 'Supply', acts: [crit[0].id], prob: 60, postProb: 10, o: 2, ml: 6, p: 12 },
  { id: 'R-02', type: 'Ground', acts: [crit[1].id], prob: 50, o: 2, ml: 5, p: 9 },
  { id: 'R-03', type: 'Supply', acts: [crit[2].id], prob: 40, postProb: 0, o: 1, ml: 4, p: 8 },
  { id: 'R-04', acts: [crit[crit.length - 1].id], prob: 30, o: 1, ml: 3, p: 6 },
];
const withSetup = (patch) => ({ ...p, ext: { F66: { base: 'template', iterations: 1000, seed: 42, events: evs, ...patch } } });
const pl = MS.payloadOf(withSetup({}));
const scr = read('../src/workspace/windows/F66Qsra.jsx'), win = read('../src/workspace/windows/F66Window.jsx');
const p90 = (r, k = 0) => { const s = Array.from(r.finish[k]).sort((a, b) => a - b); return r.wdIdx[s[Math.max(0, Math.ceil(0.9 * s.length) - 1)]]; };

section('Wave 2 finding: the F66 post-mitigation pass runs in the worker pool, not on the page');
{
  const c = counted(), both = await MS.runPrePost(pl, { spawn: c.spawn, workers: 2 });
  const ref = simulate(pl.project, { ...pl.cfg, mode: 'post' }, pl.opts), refPre = simulate(pl.project, pl.cfg, pl.opts);
  ok(both.res.fingerprint === refPre.fingerprint && both.post && both.post.fingerprint === ref.fingerprint, 'pre and post come back from the pool and equal the in-process runs (same inputs, same seed)', both.post && both.post.fingerprint + ' ' + ref.fingerprint);
  ok(c.n === 4 && both.res.runInfo.mode === 'workers' && both.post.runInfo.mode === 'workers', 'both passes ran on workers (2 each)', c.n);
  ok(p90(both.post) < p90(both.res), 'mitigation brings P90 forward');
  const c2 = counted(), one = await MS.runPrePost(MS.payloadOf(withSetup({ events: evs.map(({ postProb, ...e }) => e) })), { spawn: c2.spawn, workers: 1 });
  ok(one.post === null && c2.n === 1, 'no risk with a value after mitigation: no post pass is started');
  const prog = []; await MS.runPrePost(pl, { spawn: NW.spawn, workers: 1, onProgress: (d, n) => prog.push(d / n) });
  ok(prog.length > 1 && prog.every((x, i) => !i || x >= prog[i - 1]) && prog[prog.length - 1] === 1 && prog.some(x => x > 0 && x <= 0.5), 'one progress bar covers both passes and only moves forward', prog.join(' '));
  ok(!/from '\.\.\/\.\.\/analysis\/risk\/mc\.js'/.test(scr) && !/\bsimulate\(/.test(scr) && !/removalSteps/.test(scr), 'the results screen no longer simulates on the page: no mc.js import, no synchronous removal generator');
  ok(/runPrePost\(pl,/.test(win) && /post = view\.post/.test(scr), 'the window runs both passes through runPrePost and the read-outs take the post run from the view');
}

section('Wave 2 finding: "% after mitigation" can be cleared on a stored risk');
{
  const kit = read('../src/workspace/windows/c09kit.jsx');
  ok(/nullable/.test(kit) && /nullable && v\.trim\(\) === ''/.test(kit), 'the number field has a nullable mode: an empty field is a value (none), not a typing error');
  ok(/testid=\{'f66-ev-post-' \+ e\.id\}/.test(win) && /nullable/.test(win.split("'f66-ev-post-' + e.id")[0].slice(-400)), 'every stored risk has its own editable, clearable "% after mitigation" field');
  const cleared = MS.buildCfg(withSetup({ events: evs.map(e => ({ ...e, postProb: null })) }));
  ok(!Q.hasPost(cleared) && cleared.events.every(e => !('postProb' in e)), 'cleared on every risk: the run has no post-mitigation pass');
  ok(MS.buildCfg(withSetup({})).events[2].postProb === 0, '0 % stays a value (the risk is removed by its mitigation), different from cleared');
}

section('QSR-006 removal influence: per risk, per group and All Threats, pre and post, in working days of P90 shift, streamed');
{
  const types = Object.fromEntries(evs.map(e => [e.id, e.type || '']));
  const plan = Q.removalPlan(pl.cfg, types);
  ok(plan.map(s => s.id).join() === 'R-01,R-02,R-03,R-04,G:Supply,ALL' && plan.map(s => s.kind).join() === 'risk,risk,risk,risk,group,all', 'the plan: one run per risk, one per risk type with two risks or more, All Threats last', plan.map(s => s.id).join());
  ok(plan[4].events.map(e => e.id).join() === 'R-02,R-04' && plan[4].type === 'Supply' && plan[5].events.length === 0 && plan[0].events.length === 3, 'a group run leaves out every risk of the type; All Threats leaves out all');
  const c = counted(), run = (cfg) => MS.runPayload({ ...pl, cfg }, { spawn: c.spawn, workers: 1 });
  const both = await MS.runPrePost(pl, { spawn: NW.spawn, workers: 1 });
  const seen = [], rows = await Q.removalRun(pl.cfg, both.res, run, { types, post: both.post, onStep: s => seen.push([s.done, s.total, s.row.id]) });
  ok(seen.map(s => s[0] + '/' + s[1]).join() === '1/6,2/6,3/6,4/6,5/6,6/6' && seen.map(s => s[2]).join() === plan.map(s => s.id).join(), 'rows stream in one by one with "n of 6"', JSON.stringify(seen));
  ok(c.n === 12, 'every row is two pool runs (pre and post), none on the page', c.n);
  const ref = (events, mode) => p90(simulate(pl.project, { ...pl.cfg, events, mode }, pl.opts));
  ok(rows.every((r, i) => r.p90Wd === ref(plan[i].events, 'pre') && r.shiftWd === p90(both.res) - r.p90Wd), 'pre: P90 without the risk(s) and the shift against the base run, in working days', JSON.stringify(rows.map(r => r.shiftWd)));
  ok(rows.every((r, i) => r.post && r.post.p90Wd === ref(plan[i].events, 'post') && r.post.shiftWd === p90(both.post) - r.post.p90Wd), 'post: the same against the post-mitigation run', JSON.stringify(rows.map(r => r.post && r.post.shiftWd)));
  ok(rows[5].shiftWd > 0 && rows[5].shiftWd >= rows[4].shiftWd - 2 && rows[4].shiftWd >= Math.max(rows[0].shiftWd, rows[2].shiftWd) - 2 && rows[5].post.shiftWd < rows[5].shiftWd, 'All Threats saves the most, a group about as much as its risks or more; after mitigation there is less left to remove', JSON.stringify(rows.map(r => [r.id, r.shiftWd, r.post.shiftWd])));
  ok(rows.every(r => r.curve && r.curve.length > 1) && Q.overlayFor(both.res, rows, 'G:Supply').shiftWd === rows[4].shiftWd, 'every row keeps its curve for the hover overlay, group rows too');
  const again = await Q.removalRun(pl.cfg, both.res, run, { types, post: both.post });
  ok(JSON.stringify(again) === JSON.stringify(rows), 'same seed, same rows');
  const pre = await Q.removalRun(pl.cfg, both.res, run, { types });
  ok(pre.every(r => !r.post) && pre.map(r => r.shiftWd).join() === rows.map(r => r.shiftWd).join(), 'without a post run the rows carry the pre values only');
  let n = 0; const cut = await Q.removalRun(pl.cfg, both.res, run, { types, stopped: () => ++n > 2 });
  ok(cut.length === 2, 'a new run of the window stops the removal runs between rows', cut.length);
  const bad = await Q.removalRun(pl.cfg, both.res, () => Promise.reject(new Error('boom')), { types });
  ok(bad.length === 6 && bad.every(r => r.error === 'boom'), 'a failed run is a row with its error, not a silent gap');
  const g = Q.groupRemoval(rows, evs, 'type');
  ok(g.map(x => x.type).join('|') === 'Ground|Supply||' && g[1].group && g[1].group.id === 'G:Supply' && !g[0].group && g[1].rows.map(r => r.id).join() === 'R-01,R-03' && Q.groupRemoval(rows, evs, 'none')[0].rows.map(r => r.id).join() === plan.map(s => s.id).join(), 'by type: the group row sits on its header, the risks under it; no grouping: every row in run order', JSON.stringify(g.map(x => [x.type, x.group && x.group.id, x.rows.map(r => r.id)])));
  ok(/removalRun\(/.test(scr) && scr.includes('"f66-removal-prog"') && scr.includes("'f66-rm-bar-' +") && /groupRemoval\(rows, view\.setup\.events, group\)/.test(scr) && scr.includes("'f66-rm-post-' +"), 'the screen streams the rows with "n of total", draws a bar per row and shows the post column');
}

section('QSR-002 stop rule: convergence or the iteration cap; iterations, runtime and precision shown');
{
  const cap = MS.payloadOf(withSetup({ iterations: 20000 })), on = MS.payloadOf(withSetup({ iterations: 20000, stop: { on: true, tolWd: 0 } }));
  ok(!('stop' in cap.opts) && on.opts.stop.tolWd === 0 && MS.setupOf(p).stop.on === false, 'the rule is off by default; switched on, the tolerance (working days of P80) goes to the run');
  const full = simulate(cap.project, cap.cfg, cap.opts), r = simulate(on.project, on.cfg, on.opts);
  ok(full.iterations === 20000 && !full.converged && !full.cancelled, 'rule off: the run ends at the cap');
  const c = r.converged;
  ok(c && c.at === r.iterations && c.of === 20000 && c.at < 20000 && c.at >= 3000 && c.at % 1000 === 0 && !r.cancelled, 'rule on: the run ends when P80 held over three checks of 1,000 iterations, and says so (not "cancelled")', JSON.stringify(c));
  ok(c && JSON.stringify(r.finish[0]) === JSON.stringify(full.finish[0].slice(0, c.at)), 'the converged run is the first n iterations of the full run (same seed, same draws)');
  const at80 = (n) => full.wdIdx[pct(full.finish[0].slice(0, n).sort((a, b) => a - b), 0.8)];
  ok(c && at80(c.at) === at80(c.at - 1000) && at80(c.at) === at80(c.at - 2000) && (c.at === 3000 || at80(c.at - 3000) !== at80(c.at)),'at the stop the last three checks agree within the tolerance');
  const pool = [];
  for (const w of [1, 4, 8]) pool.push(await MS.runPayload(on, { spawn: NW.spawn, workers: w }));
  ok(pool.every(x => x.fingerprint === r.fingerprint && x.converged && x.converged.at === c.at && x.runInfo.mode === 'workers'), 'in-process = 1 = 4 = 8 workers: the same stop point and the same result hash', pool.map(x => x.iterations + ' ' + x.fingerprint).join(' | '));
  const short = MS.payloadOf(withSetup({ iterations: 2000, stop: { on: true, tolWd: 0 } })), s2 = simulate(short.project, short.cfg, short.opts);
  ok(s2.iterations === 2000 && !s2.converged, 'a cap below three checks: the cap ends the run');
  const st = MS.runStats(pool[0]), stCap = MS.runStats({ ...full, runInfo: { ms: 12 } });
  ok(st.iterations === c.at && st.of === 20000 && st.converged && st.ms >= 0 && st.precisionWd >= 0 && stCap.of === 20000 && !stCap.converged && stCap.ms === 12, 'the read-out: iterations of the cap, converged or not, runtime, precision (P80 drift, working days)', JSON.stringify(st));
  ok(win.includes('"f66-stop"') && win.includes('"f66-stop-tol"') && win.includes('"f66-runstats"'), 'Setup has the stop rule and its tolerance; Results show iterations, runtime and precision');
}

section('QSR-003 subject selector (whole project or any milestone) and metric selector (finish; cost when loaded)');
{
  const end = p.activities.find(a => a.id === 'A30');
  const pm = { ...p, activities: [...p.activities, ...crit.slice(0, 5).map((a, i) => ({ ...end, id: 'M' + (i + 1), name: 'Milestone ' + (i + 1), preds: [{ ...end.preds[0], id: a.id }] }))] };
  const f66 = (patch) => ({ ...pm, ext: { F66: { base: 'template', iterations: 1000, seed: 42, events: evs, ...patch } } });
  const base = MS.payloadOf(f66({})), r0 = simulate(base.project, base.cfg, base.opts), subs = MS.subjectsOf(r0, pm);
  ok(subs[0].id === r0.tracked[0] && subs[0].project && subs[0].k === 0 && subs.filter(s => !s.project).map(s => s.id).sort().join() === 'A1,A30,M1,M2,M3,M4,M5', 'subjects: the whole project first, then every milestone of the schedule', JSON.stringify(subs));
  const out = subs.filter(s => s.k < 0), inRun = subs.filter(s => s.k > 0);
  ok(inRun.length === 3 && out.length === 4 && inRun.every(s => r0.tracked[s.k] === s.id), 'a milestone the run kept has its place in the run; one it did not keep is marked for a new run', JSON.stringify(subs.map(s => [s.id, s.k])));
  const pick = 'M1', withS = MS.payloadOf(f66({ subject: pick })), r1 = simulate(withS.project, withS.cfg, withS.opts), k1 = MS.subjectsOf(r1, pm).find(s => s.id === pick).k;
  ok(k1 === 4 && r1.tracked.slice(0, 4).join() === r0.tracked.join() && JSON.stringify(r1.finish.slice(0, 4)) === JSON.stringify(r0.finish), 'choosing it runs again with the milestone added; the project and the other milestones keep their draws', k1);
  ok(!('alsoTrack' in base.cfg) && MS.payloadOf(f66({ subject: 'nope' })).cfg.alsoTrack.join() === 'nope' && simulate(pm, { ...base.cfg, alsoTrack: ['nope', r0.tracked[0]] }, base.opts).fingerprint === r0.fingerprint, 'no subject chosen: the run is the run it was (same hash); an unknown id is ignored');
  const fin = MS.readout(r1, { k: k1 }), finP = MS.readout(r1, {}), sm = MS.summary(r1, k1);
  ok(fin.metric === 'finish' && fin.unit === 'wd' && fin.p[80] === sm.p[80] && fin.det === sm.det && fin.p[80] < finP.p[80], 'finish of the milestone: its own P-values and deterministic date, earlier than the project', fin.p[80] + ' ' + finP.p[80]);
  ok(r1.hasCost && MS.metricsOf(r1, 0).join() === 'finish,cost' && MS.metricsOf(r1, k1).join() === 'finish' && MS.metricsOf({ ...r1, hasCost: false }, 0).join() === 'finish', 'metric: finish always; cost only when the run carries cost, for the whole project');
  const cost = MS.readout(r1, { metric: 'cost' }), cs = r1.cost.slice().sort((a, b) => a - b);
  ok(cost.metric === 'cost' && cost.unit === 'cost' && cost.p[80] === pct(cs, 0.8) && cost.p[10] <= cost.p[50] && cost.p[50] <= cost.p[90] && MS.readout(r1, { k: k1, metric: 'cost' }).metric === 'finish', 'cost read-out: P10 to P90 of the run cost; asked for a milestone it falls back to finish');
  ok(win.includes('"f66-subject"') && win.includes('"f66-metric"') && /<F66Qsra t=\{t\} view=\{view\} k=\{k\}/.test(win) && /cdfChart\(res, post, \{ k, zoom: cv\.zoom \}\)/.test(scr) && /detectShape\(res, k\)/.test(scr) && /tailAnalysis\(res, \{ k \}\)/.test(scr) && /removalRun\([^\n]*\{ k, types/.test(scr), 'the Results tab has both selectors and every read-out (P-values, histogram, S-curve, shape, tail, removal) follows the subject');
}

section('QSR-014 every run is stored with its inputs snapshot and outputs, and compares with the previous assessment');
{
  const st = MS.setupOf(withSetup({})), snap = MS.snapshotOf(pl, st), r = simulate(pl.project, pl.cfg, pl.opts);
  ok(snap.hash && snap.schedule && Object.keys(snap.inputs).length === Object.keys(pl.cfg.inputs).length && snap.events.length === 4 && snap.events[0].postProb === 0.1 && snap.settings.seed === 42 && snap.settings.iterations === 1000 && snap.settings.mode === 'sched', 'the snapshot: settings, the three-point inputs, the risks and groups as run, the schedule signature', JSON.stringify(snap.settings));
  ok(MS.snapshotOf(MS.payloadOf(withSetup({})), st).hash === snap.hash && JSON.parse(JSON.stringify(snap)).hash === snap.hash, 'same inputs, same snapshot hash; it is plain data (saved with the version)');
  const rec = MS.runRecord(r, st, { at: '2026-10-04T08:00:00.000Z', inputs: snap });
  ok(rec.at === '2026-10-04T08:00:00.000Z' && rec.inputs.hash === snap.hash && rec.fingerprint === r.fingerprint && [10, 50, 80, 90].every(q => rec.p[q] === MS.summary(r).p[q]) && rec.cost && rec.cost[80] > 0, 'the record: when, inputs snapshot, outputs (P-values, cost), run hash');
  const st2 = MS.setupOf(withSetup({ seed: 7, events: evs.filter(e => e.id !== 'R-02').map(e => (e.id === 'R-01' ? { ...e, prob: 90 } : e)) }));
  const pl2 = MS.payloadOf({ ...withSetup({}), ext: { F66: st2 }, activities: p.activities.map(a => (a.id === crit[3].id ? { ...a, dur: a.dur + 5 } : a)) }), r2 = simulate(pl2.project, pl2.cfg, pl2.opts);
  const rec2 = MS.runRecord(r2, st2, { at: '2026-10-05T08:00:00.000Z', inputs: MS.snapshotOf(pl2, st2) }), cmp = MS.compareRuns(rec, rec2);
  ok(cmp.sameInputs === false && cmp.changed.settings.join() === 'seed' && cmp.changed.schedule === true && cmp.changed.events.sort().join() === 'R-01,R-02' && cmp.changed.inputs.join() === crit[3].id && cmp.changed.groups.length === 0, 'against the previous run: which settings, activity inputs and risks changed, and whether the schedule did', JSON.stringify(cmp.changed));
  ok(cmp.p[80] === rec2.p[80] - rec.p[80] && cmp.p[50] === rec2.p[50] - rec.p[50] && cmp.cost80 === rec2.cost[80] - rec.cost[80], 'and how far P50 / P80 and the P80 cost moved');
  const same = MS.compareRuns(rec, MS.runRecord(r, st, { inputs: MS.snapshotOf(pl, st) }));
  ok(same.sameInputs === true && same.p[80] === 0 && !same.changed.schedule && !same.changed.settings.length, 'the same inputs again: nothing changed, nothing moved');
  const old = MS.compareRuns({ seed: 1, p: { 50: 100, 80: 110 } }, rec);
  ok(old.sameInputs === null && old.changed === null && old.p[80] === rec.p[80] - 110, 'a run stored before snapshots still compares its P-values');
  const big = MS.snapshotOf({ ...pl, cfg: { ...pl.cfg, inputs: Object.fromEntries(Array.from({ length: 6000 }, (_, i) => ['X' + i, { o: 1, ml: 2, p: 3, dist: 'tri', basis: 'template' }])) } }, st);
  ok(big.truncated && big.hash && big.counts.inputs === 6000 && !big.inputs && JSON.stringify(big).length < 1000 && MS.compareRuns(rec, { ...rec2, inputs: big }).changed.inputs === undefined, 'a very large snapshot keeps its hash and counts only, so the version stays small');
  ok(/runRecord\(res, st, \{ at: new Date\(\)\.toISOString\(\), inputs: snapshotOf\(pl, st\) \}\)/.test(win) && /\.slice\(-20\)/.test(win) && win.includes("'f66-run-json-' +") && win.includes('"f66-run-cmp"'), 'the window stores the record of every run (the last 20 stay with the version), shows the comparison and downloads a record');
}

section('Strings: English and Indonesian');
{
  const S = (await import('../src/i18n/ws/pl3k.js')).default, used = [...new Set([...(win + scr).matchAll(/'(ws\.k3\.[a-z0-9_]+)'/g)].map(m => m[1]))];
  const dyn = ['how_conv', 'how_cap', 'm_finish', 'm_cost'].map(x => 'ws.k3.' + x), all = [...used.filter(x => !x.endsWith('_')), ...dyn];
  ok(used.length > 3 && all.every(x => S.en[x] && S.id[x]) && Object.keys(S.en).join() === Object.keys(S.id).join() && Object.keys(S.en).every(x => all.includes(x)), 'every string the screens use has both languages, and none is left over', all.filter(x => !S.en[x] || !S.id[x]).join() + ' / ' + Object.keys(S.en).filter(x => !all.includes(x)).join());
}

NW.cleanup();
console.log(`\ntest-pl3-risk: ${fails ? fails + ' failed' : 'all passed'}`);
process.exit(fails ? 1 : 0);
