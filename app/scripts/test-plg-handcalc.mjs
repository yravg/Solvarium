// Engine-assurance hand computation (extensions wave, PRD docs/plans/extensions-community.prd.md 6.10): PLG-031 (a rule order replays
// through plain airl; Compare finish / peak / hash), PLG-032 (duration.model, risk.model, cost.rule, objective, import.format,
// export.format), PLG-033 (calc stamp on CSV / XER / report footer: rule id, version, hash, state; a version opened without the extension
// names it) and COM-010 (challenge ranking on a small hand board). Every expected number below was worked on paper from the PRD and the
// engine's documented rules BEFORE this script first ran; the code only runs the real paths (engine-rule host in a worker_threads
// stand-in, rulePoints, engineRules, stamp, ioActions, challenge.rankBoard) and compares. Synthetic data only.
//   node scripts/test-plg-handcalc.mjs
//
// ---- the network on paper. Calendar W = Mon-Fri, day 0 = Monday: working days 0-4, 7-11, 14-18. End days are exclusive.
// Resource R, capacity 2, rate 100 per unit-day.
//   A  dur 3  R1  wbs W1                 B  dur 2  R2  wbs W1  A FS
//   C  dur 4  R1  wbs W2  A FS           D  dur 3      wbs W2  B FS
// CPM forward: A 0-3 (days 0,1,2); B 3-5 (3,4); C 3-9 (3,4,7,8); D logic start 5 is Saturday, works 7,8,9 -> start 7, EF 10. Finish day 10.
// Field convention (found on the first run, engine.js cpmSolve lines 510-511 and 552): ES is the logic date (5 for D, not snapped) and S
// the snapped start (7); LF is the successor's late start (7 for B, not snapped back to 5). TF counts working days, so the floats are as
// on paper either way. The first paper table used ES = snapped start and LF = last working day + 1; the checks below test both fields.
// Backward from 10: D LS 7 LF 10. B must end before D's LS 7; the last working day before 7 is 4, two days back = 3,4 -> LS 3, LF 5.
//   C has no successor: LF 10, four working days back 9,8,7,4 -> LS 4. A LF = min(LS B 3, LS C 4) = 3, LS 0.
// TF in working days (ES -> LS): A 0, B 0, C 1 (day 3 -> 4), D 0. Working-day finish = working days before day 10 = 8 (0-4, 7, 8, 9).
// orderOf ties (keys equal): latest start, then earliest start, then id. LS: A 0, B 3, C 4, D 7 -> all-equal keys give A, B, C, D.
// makeOrder LST (same tie rule) also gives A, B, C, D. MTS: total successors A 3, B 1, C 0, D 0; C / D tie by LS 4 < 7 -> A, B, C, D.
//
// ---- levelled plans (airl: the first listed activity whose predecessors are placed, at the first start where R is free on all its days).
// Order A,B,C,D ("b first"): A 0-3 (R 1); B 3-5 (R 2, full on 3,4); C needs 1 more on 3,4 -> blocked, Sat/Sun skip -> 7-11 (7,8,9,10);
//   D after B: ES 5 -> 7, 7-10. Finish 11, working days before 11 = 9. Daily R load: 0-2: 1, 3-4: 2, 7-10: 1 -> peak 2.
// Order A,C,B,D ("c first"): A 0-3; C 3-9 (3,4,7,8, R 1); B needs 2 but 1 is free on 3,4,7,8 -> first two free days 9,10 -> 9-11;
//   D ES 11 -> days 11,14,15 -> 11-16. Finish 16, working days before 16 = 12. Load: 0-2: 1, 3,4,7,8: 1, 9,10: 2 -> peak 2.
import * as E from '../src/engine/engine.js';
import { nodeRuleWorker } from './lib-rule-worker.mjs';
import { rulePackage } from './lib-plg-rules.mjs';
import * as P from '../src/plugins/rulePoints.js';
import { runRule } from '../src/plugins/engineHost.js';
import { rulesOf, compareRules, usePriorityRule, runPoint, planHash } from '../src/plugins/engineRules.js';
import { setEngineRules, usedRules, missingRules } from '../src/plugins/engineList.js';
import { ruleStampItems } from '../src/analysis/parity/stamp.js';
import { spiderActions } from '../src/state/spider.js';
import { ioActions } from '../src/state/io.js';
import { levelWithOptions } from '../src/workspace/logic/engineOptions.js';
import { stamp, execHtml } from '../src/analysis/reports/pack.js';
import { rankBoard } from '../src/community/challenge.js';
import { tr } from '../src/i18n/index.js';

globalThis.Worker = function NodeWorker() { return nodeRuleWorker(); };

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' | engine ' + JSON.stringify(a) + ' hand ' + JSON.stringify(b));
const tick = () => new Promise(r => setTimeout(r, 0));

const H = 80;
const W = E.makeCalendar('W', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H);
const L = (id) => ({ id, type: 'FS', lag: 0 });
const act = (id, dur, preds, req, wbs) => ({ id, name: 'Act ' + id, dur, preds, req, wbs, cal: 'W', crash: null });
const NET = {
  key: 'custom', name: 'Hand net', unit: 'wd', horizon: H, defaultCal: 'W', calendars: { W }, resources: [{ id: 'R', name: 'Crew', cap: 2, rate: 100 }],
  activities: [act('A', 3, [], { R: 1 }, 'W1'), act('B', 2, [L('A')], { R: 2 }, 'W1'), act('C', 4, [L('A')], { R: 1 }, 'W2'), act('D', 3, [L('B')], {}, 'W2')],
  dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
};
const IDS = ['A', 'B', 'C', 'D'];

// independent FNV-1a 32 (the PRD's '#hash': 8 hex digits of the rule text, CRLF read as LF), written from the published algorithm
const fnv = (s) => { let h = 2166136261; for (const ch of s.replace(/\r\n/g, '\n')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };

// the hand rules (plain text, no clock / random)
const CODE = {
  cFirst: 'return { keys: { A: 0, C: 1, B: 2, D: 3 } };',
  ties: 'const keys = {}; for (const a of input.activities) keys[a.id] = 7; return { keys };',
  bFirst: 'return { order: ["A", "B", "C", "D"] };',
  // duration.model: 1.5 x duration, rounded up, for crewed work; D stays 3 (no row)
  longer: 'const durations = {}; for (const a of input.activities) durations[a.id] = Object.keys(a.req).length ? Math.ceil(a.dur * 1.5) : a.dur; return { durations };',
  // risk.model: a fixed range (o = ml = p): A becomes 5, the others keep their duration
  fixed: 'const inputs = {}; for (const a of input.activities) { const d = a.id === "A" ? 5 : a.dur; inputs[a.id] = { o: d, ml: d, p: d }; } return { inputs };',
  // cost.rule: duration x units x rate
  cost: 'const rate = {}; for (const r of input.resources) rate[r.id] = r.rate; const costs = {}; for (const a of input.activities) { let c = 0; for (const k in a.req) c += a.req[k] * rate[k]; costs[a.id] = a.dur * c; } return { costs };',
  // objective: 10 per finish day plus a tenth of the cost, low first
  score: 'const scores = {}; for (const s of input.strategies) scores[s.id] = s.finish * 10 + s.cost / 10; return { scores };',
  // export.format / import.format: "id;dur;preds" lines, preds joined by "+"
  exp: 'return { name: "hand.txt", text: input.activities.map(a => [a.id, a.dur, a.preds.map(p => p.id).join("+")].join(";")).join("\\n") + "\\n" };',
  imp: 'const activities = input.text.split("\\n").filter(Boolean).map(l => { const [id, dur, p] = l.split(";"); return { id, dur: Number(dur), preds: p ? p.split("+").map(x => ({ id: x, type: "FS", lag: 0 })) : [] }; }); return { project: { name: "back", activities } };',
};
const RULES = [
  { id: 'c-first', name: 'C first', point: 'priority.rule', code: CODE.cFirst },
  { id: 'ties', name: 'All equal', point: 'priority.rule', code: CODE.ties },
  { id: 'b-first', name: 'B first', point: 'priority.rule', code: CODE.bFirst },
  { id: 'longer', name: 'Longer', point: 'duration.model', code: CODE.longer },
  { id: 'fixed', name: 'Fixed range', point: 'risk.model', code: CODE.fixed },
  { id: 'cost', name: 'Crew cost', point: 'cost.rule', code: CODE.cost },
  { id: 'score', name: 'Score', point: 'objective', code: CODE.score },
  { id: 'exp', name: 'Plan text out', point: 'export.format', code: CODE.exp },
  { id: 'imp', name: 'Plan text in', point: 'import.format', code: CODE.imp },
];
const pkg = rulePackage(RULES, { key: 'hand.rules', version: '2.1.0', name: 'Hand rules' });
const record = { key: 'hand.rules', version: '2.1.0', enabled: true, manifest: pkg.manifest, files: pkg.files };
const rules = rulesOf([record]), R = (id) => rules.find(r => r.id === id);

// the stand-in app (the methods engineRules.js, spiderActions.ruleStamp and ioActions call; same shape as test-plg-engine-app)
function fakeApp(project) {
  const app = {
    E, project, baseline: E.solveCPM(project), order: E.makeOrder(project, 'LST'), orderRule: 'LST', state: { extRev: 0 }, leveled: null, toasts: [], files: [],
    setState(f) { this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; },
    safeLevel(order, p = this.project) { try { return levelWithOptions(E, p, order); } catch (e) { return { ok: false, error: e.message }; } },
    span(res) { return res.makespanWd; },
    runLevel(_a, res) { if (res && res.ok !== false) this.leveled = res; }, snapUndo() {}, pushUpdate() {},
    toastUndo(t) { this.toasts.push(t); }, downloadText(name, text) { this.files.push({ name, text }); },
    day0ISO: () => '2024-07-15', startUTC: () => Date.UTC(2024, 6, 15), exportBase: () => 'hand', minuteOut: () => null, calcProfile: () => 'day', calcState: () => ({ level: false }), _custom: null,
  };
  for (const k of ['ruleStamp', 'ruleMissNotify', 'onExportCSV', 'onExportXER', 'xerTextOpen', 'exportRes']) app[k] = (k.startsWith('rule') ? spiderActions : ioActions)[k].bind(app);
  app.calcStamp = () => ['Day grid', app.ruleStamp()].filter(Boolean).join(' · ');
  return app;
}
const plan = (res) => IDS.map(id => [id, res.S[id], res.F[id]]);

console.log('— network CPM on paper —');
const cpm = E.solveCPM(NET);
eq(IDS.map(id => [cpm.ES[id], cpm.S[id], cpm.EF[id], cpm.LS[id], cpm.LF[id], cpm.TF[id]]), [[0, 0, 3, 0, 3, 0], [3, 3, 5, 3, 7, 0], [3, 3, 9, 4, 10, 1], [5, 7, 10, 7, 10, 0]], 'ES / S / EF / LS / LF / TF of A..D');
eq([cpm.makespan, cpm.makespanWd], [10, 8], 'finish day 10 = 8 working days');

console.log('— PLG-031 priority rules: order, replay through plain airl, Compare —');
const HAND_B = { plan: [['A', 0, 3], ['B', 3, 5], ['C', 7, 11], ['D', 7, 10]], fin: 9, peak: 2 };
const HAND_C = { plan: [['A', 0, 3], ['B', 9, 11], ['C', 3, 9], ['D', 11, 16]], fin: 12, peak: 2 };
const hashOf = (rows) => fnv(JSON.stringify(rows)); // planHash on paper: FNV-1a of [[id, start, finish], ...]
{
  const app = fakeApp(NET);
  setEngineRules(rules, app);
  const rows = await compareRules(app, rules.filter(r => r.point === 'priority.rule'));
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  eq(rows.map(r => r.key), ['LST', 'MTS', 'x:hand.rules/c-first', 'x:hand.rules/ties', 'x:hand.rules/b-first'], 'Compare rows: LST, MTS, then the three rules');
  eq(by['x:hand.rules/c-first'].order, ['A', 'C', 'B', 'D'], 'c-first keys give A, C, B, D');
  eq(by['x:hand.rules/ties'].order, ['A', 'B', 'C', 'D'], 'equal keys break ties by latest start: A, B, C, D');
  eq(by.LST.order, ['A', 'B', 'C', 'D'], 'built-in LST order A, B, C, D');
  eq(by.MTS.order, ['A', 'B', 'C', 'D'], 'built-in MTS order A, B, C, D');
  for (const [k, h] of [['LST', HAND_B], ['MTS', HAND_B], ['x:hand.rules/ties', HAND_B], ['x:hand.rules/b-first', HAND_B], ['x:hand.rules/c-first', HAND_C]]) {
    eq([by[k].finish, by[k].peak, by[k].hash], [h.fin, h.peak, hashOf(h.plan)], 'Compare ' + k + ': finish (wd) / peak / hash');
  }
  for (const k of ['x:hand.rules/c-first', 'x:hand.rules/b-first']) {
    const order = by[k].order, a = E.airl(NET, order), b = E.airl(NET, order.slice());
    eq(plan(a), (k.includes('c-first') ? HAND_C : HAND_B).plan, k + ': plain airl(project, order) gives the hand plan');
    ok(planHash(NET, a) === by[k].hash && JSON.stringify(plan(a)) === JSON.stringify(plan(b)), k + ': replay equals the Compare plan and itself');
  }
  ok(by['x:hand.rules/c-first'].hash !== by.LST.hash, 'a different plan has a different hash');
  const again = await compareRules(app, rules.filter(r => r.point === 'priority.rule'));
  eq(again.map(r => r.hash), rows.map(r => r.hash), 'Compare twice: same hashes');
}

console.log('— PLG-032 the six other points through runPoint / the host —');
{
  const app = fakeApp(NET);
  setEngineRules(rules, app);
  // duration.model: A 3 -> ceil(4.5) = 5, B 2 -> 3, C 4 -> 6, D unchanged (no row). The proposal re-solves to A 0-5 (0-4), B 7-10 (5,6 are
  // the weekend; 7,8,9), C 7-15 (7,8,9,10,11,14), D after B 10-15 (10,11,14). Finish 15.
  const d = await runPoint(app, R('longer'));
  eq(d.view.rows.map(r => [r.id, r.before, r.after]), [['A', 3, 5], ['B', 2, 3], ['C', 4, 6]], 'duration.model rows (D unchanged is no row)');
  ok(d.project && usedRules(d.project).some(u => u.id === 'longer') && NET.activities[0].dur === 3, 'duration.model is a proposal (open project untouched), recorded on apply');
  const dc = E.solveCPM(d.project);
  eq(IDS.map(id => [dc.S[id], dc.EF[id]]), [[0, 5], [7, 10], [7, 15], [10, 15]], 'proposal CPM start / finish: A 0-5, B 7-10, C 7-15, D 10-15');
  // risk.model, fixed ranges: every iteration is A 0-5, B 7-9, C 7-11, D 9-12 -> finish day 12 = 10 working days; P50 = P80
  const r1 = await runPoint(app, R('fixed')), r2 = await runPoint(app, R('fixed'));
  eq([r1.view.risk.p50, r1.view.risk.p80, r1.view.risk.p50Wd, r1.view.risk.p80Wd, r1.view.modelled], [12, 12, 10, 10, 4], 'risk.model fixed ranges: P50 = P80 = day 12 = 10 wd, 4 modelled');
  eq(r2.view.risk, r1.view.risk, 'risk.model: same seed, same summary');
  // cost.rule: A 3x1x100 = 300, B 2x2x100 = 400, C 4x1x100 = 400, D 0 -> W1 700, W2 400, total 1100
  const c = await runPoint(app, R('cost'));
  eq(c.view.cost, { total: 1100, byWbs: [{ wbs: 'W1', total: 700 }, { wbs: 'W2', total: 400 }] }, 'cost.rule totals');
  // objective: s1 10/1000 -> 200, s2 12/500 -> 170, s3 11/700 -> 180, s4 13/400 -> 170 (ties s2, id order) -> s2, s4, s3, s1
  const strategies = [{ id: 's1', finish: 10, cost: 1000 }, { id: 's2', finish: 12, cost: 500 }, { id: 's3', finish: 11, cost: 700 }, { id: 's4', finish: 13, cost: 400 }];
  const oi = P.inputOf('objective', NET, { cpm, strategies });
  const o = await runRule({ code: CODE.score, point: 'objective', input: oi, seed: 1 });
  ok(o.ok, 'objective runs in the host (' + o.status + ')');
  eq(P.rankStrategies(strategies, o.output).map(s => [s.id, s.score, s.rank]), [['s2', 170, 1], ['s4', 170, 2], ['s3', 180, 3], ['s1', 200, 4]], 'objective ranking');
  // export.format: the exact text, then import.format reads it back to the same CPM (A 0-3, B 3-5, C 3-9, D 7-10)
  const ex = await runPoint(app, R('exp'));
  eq(ex.file, { name: 'hand.txt', mime: 'text/plain', text: 'A;3;\nB;2;A\nC;4;A\nD;3;B\n' }, 'export.format file');
  const im = await runPoint(app, R('imp'), { text: ex.file.text, name: 'hand.txt' });
  const ic = E.solveCPM(im.imported);
  eq(IDS.map(id => [ic.S[id], ic.EF[id], ic.TF[id]]), IDS.map(id => [cpm.S[id], cpm.EF[id], cpm.TF[id]]), 'import.format round trip: the same CPM as the source');
  eq(IDS.map(id => [ic.S[id], ic.EF[id]]), [[0, 3], [3, 5], [3, 9], [7, 10]], 'import.format round trip: the hand start / finish');
  ok(im.imported.name === 'back' && im.imported.activities.length === 4, 'import.format project shape');
}

console.log('— PLG-033 calc stamp —');
{
  const app = fakeApp(NET);
  setEngineRules(rules, app);
  const ref = 'x:hand.rules/c-first@2.1.0#' + fnv(CODE.cFirst);
  eq(R('c-first').hash, fnv(CODE.cFirst), 'rule hash = FNV-1a of the rule text');
  eq(R('c-first').hash, fnv(CODE.cFirst.replace(/\n/g, '\r\n')), 'CRLF reads as LF');
  ok(app.ruleStamp() === '', 'no rule on screen, none recorded: no stamp part');
  await usePriorityRule(app, R('c-first'), tr);
  eq(plan(app.leveled), HAND_C.plan, 'Use rule: the hand c-first plan on screen');
  eq(app.ruleStamp(), 'rule ' + ref, 'stamp names key, id, version and hash; verified (no suffix)');
  app.onExportCSV(); app.onExportXER();
  eq(app.files[0].text.split('\r\n')[0], '# Day grid · rule ' + ref, 'CSV first line');
  ok(app.files[1].text.includes('%E\r\n% rule ' + ref), 'XER: the ref after %E');
  const html = execHtml({ title: 'Hand', sections: [] }, [], stamp({ rev: 'Update 1', name: 'Hand', dataDate: '2024-07-15' }, null, Date.UTC(2026, 9, 25), false, '', app.calcStamp()));
  ok(html.includes(ref), 'report footer carries the ref');
  // a duration.model applied: recorded and stamped beside the order rule
  const d = await runPoint(app, R('longer'));
  app.project = d.project;
  const dref = 'x:hand.rules/longer@2.1.0#' + fnv(CODE.longer);
  eq(app.ruleStamp(), 'rule ' + ref + ', ' + dref, 'stamp lists the order rule and the applied duration model');
  // the fallback state
  const broken = { ...R('c-first'), id: 'broken', name: 'Broken', code: 'throw new Error("no")', hash: fnv('throw new Error("no")') };
  await usePriorityRule(app, broken, tr);
  ok(app.ruleStamp().startsWith('rule x:hand.rules/broken@2.1.0#' + fnv('throw new Error("no")') + ' (failed, LST used)'), 'a failed rule is stamped as failed | ' + app.ruleStamp());
  // opened on a computer without the extension
  const other = fakeApp(app.project);
  setEngineRules([], other);
  eq(missingRules(other.project).map(m => m.id).sort(), ['c-first', 'longer'], 'missing: both recorded rules');
  // paper first had only the duration model here (misread: "a recorded priority rule shows only while on screen" is the installed case;
  // stamp.js ruleStampItems names every MISSING recorded rule, which is what PRD PLG-033 asks: the stamp names what is not installed)
  eq(other.ruleStamp(), 'rule ' + ref + ' (not installed), ' + dref + ' (not installed)', 'stamp names both missing rules');
  other.ruleMissNotify(); await tick();
  eq(other.toasts.length, 1, 'one toast');
  ok(/Hand rules 2\.1\.0 \(C first\)/.test(other.toasts[0]) && /Hand rules 2\.1\.0 \(Longer\)/.test(other.toasts[0]), 'the toast names the extension and version to install | ' + other.toasts[0]);
  const used = usedRules(other.project);
  eq(ruleStampItems(null, used, null).map(i => i.state), ['unverified', 'unverified'], 'before the registry boots: unverified');
}

console.log('— COM-010 hand board —');
{
  // replay on paper: finish in working days of the hand plans above; an order of the wrong length is refused
  const fin = { 'A,B,C,D': 9, 'A,C,B,D': 12 };
  const rep = (_id, order) => (Array.isArray(order) && order.length === 4 ? ((r) => ({ ok: true, makespan: r.makespanWd }))(E.airl(NET, order)) : { ok: false, error: 'bad order' });
  const entries = [
    { id: 'e5', label: 'c first late', order: ['A', 'C', 'B', 'D'], at: '2026-01-01' },
    { id: 'e2', label: 'b first', order: ['A', 'B', 'C', 'D'], at: '2026-01-03' },
    { id: 'e1', label: 'b first same time', order: ['A', 'B', 'C', 'D'], at: '2026-01-03' },
    { id: 'e3', label: 'b first early', order: ['A', 'B', 'C', 'D'], at: '2026-01-02' },
    { id: 'e4', label: 'short', order: ['A', 'B'], at: '2026-01-01' },
  ];
  // hand ranking: three at 9 -> e3 (01-02) first, then e1 / e2 (same time, id order) -> ranks 1, 1, 1; e5 at 12 -> rank 4; e4 refused
  const b = rankBoard('hand', entries, rep);
  eq(b.rows.map(r => [r.id, r.rank, r.makespan]), [['e3', 1, fin['A,B,C,D']], ['e1', 1, 9], ['e2', 1, 9], ['e5', 4, fin['A,C,B,D']]], 'board ranking');
  eq(b.refused.map(r => r.id), ['e4'], 'short order refused');
  eq(b.hash, fnv(JSON.stringify([['e3', 9], ['e1', 9], ['e2', 9], ['e5', 12]])), 'board hash = FNV-1a of [id, finish] rows');
  eq(rankBoard('hand', entries.slice().reverse(), rep).hash, b.hash, 'shuffled input: same board hash');
}

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
