// SCH-014 / W-23: the incremental day-grid CPM (engine.js solveCPMFrom) is BYTE-IDENTICAL to the full solveCPM.
// Property test: chains of random edits (duration, remaining work, calendar, demand, link added / removed / retyped / re-lagged, a status change,
// a date constraint, 1-3 activities at a time, now and then a cycle) on real fixtures (PSPLIB j301_1, j12051_2, the shipped Riverside Depot,
// the Spider exports named by AIRL_SPIDER_DIR + AIRL_SPIDER_MAP, spider-client-* ), on the seeded random networks of the Monte Carlo suites and on a
// 5,000 activity layered network. After every edit solveCPMFrom(prev, edited) is compared with solveCPM(edited) as a whole: every field, key order
// included (the JSON text of both is equal). The dirty-set pass must also have RUN on most edits (a fallback to the full solve is correct but proves nothing).
//   node scripts/test-cpm-incr-prop.mjs        (npm run test:cpm-incr-prop)
import { readFileSync, existsSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { randomProject, rngf } from './mc-lib.mjs';
import { prepare } from '../src/analysis/risk/mc.js';
import { synthDayProject } from '../src/workspace/logic/perfMonitor.js';
import { spiderToProject, parseSpiderJSON, projectToSpiderJSON } from '../src/io/spider.js';
import { networkFromSpider } from '../src/analysis/parity/network.js';
import { solveTimeCpm, solveTimeCpmFrom } from '../src/analysis/parity/timeCpm.js';
import { benchSpiderFile } from './spider-bench-synth.mjs';
import { SPIDER_KEYS, SPIDER_CPM_FLOAT_KEYS, spiderFixture } from './fixtures.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const sm = (f) => readFileSync(new URL('../public/uploads/' + f, import.meta.url), 'utf8');

// the whole result as text: typed arrays, the critical Set and the key order of every per-id object included
const text = (r) => JSON.stringify(r, (k, v) => (v instanceof Set ? ['Set', ...v] : ArrayBuffer.isView(v) ? ['Int16', ...v] : v));
const firstDiff = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) return k; return 'order of fields'; };

function edit(project, prev, r) {
  const acts = project.activities.slice(), n = acts.length, pickI = () => Math.floor(r() * n);
  const ids = Object.keys(project.calendars), pos = new Map((prev.order || []).map((id, k) => [id, k]));
  const how = [];
  for (let m = 1 + Math.floor(r() * 3), k = 0; k < m; k++) {
    const i = pickI(), a = acts[i], u = r();
    let b = a;
    if (u < 0.30) { b = { ...a, dur: Math.max(0, a.dur + Math.floor(r() * 9) - 4) }; how.push('dur'); }
    else if (u < 0.38 && a.status === 'Active') { b = { ...a, remain: Math.max(0, (a.remain ?? a.dur) + Math.floor(r() * 5) - 2) }; how.push('remain'); }
    else if (u < 0.45) { b = { ...a, cal: ids[Math.floor(r() * ids.length)] }; how.push('cal'); }
    else if (u < 0.52 && project.resources.length) { const rid = project.resources[Math.floor(r() * project.resources.length)].id; b = { ...a, req: { ...(a.req || {}), [rid]: Math.floor(r() * 3) } }; how.push('req'); }
    else if (u < 0.68) { // a new link, from an activity earlier in the topological order (a few from anywhere: a cycle, or a plain refusal)
      const wild = r() < 0.06, p = acts[wild ? pickI() : Math.floor(r() * (pos.get(a.id) ?? i))];
      if (p && p.id !== a.id && !a.preds.some(x => x.id === p.id)) { b = { ...a, preds: [...a.preds, { id: p.id, type: ['FS', 'SS', 'FF', 'SF'][Math.floor(r() * 4)], lag: Math.floor(r() * 7) - 2 }] }; how.push(wild ? 'link?' : 'link'); }
    } else if (u < 0.76 && a.preds.length) { const j = Math.floor(r() * a.preds.length); b = { ...a, preds: a.preds.filter((_, x) => x !== j) }; how.push('unlink'); }
    else if (u < 0.86 && a.preds.length) { const j = Math.floor(r() * a.preds.length); b = { ...a, preds: a.preds.map((p, x) => (x === j ? { ...p, type: ['FS', 'SS', 'FF', 'SF'][Math.floor(r() * 4)], lag: p.lag + Math.floor(r() * 5) - 2 } : p)) }; how.push('retype'); }
    else if (u < 0.90) { b = { ...a, status: ['NotStart', 'Active', 'Complete'][Math.floor(r() * 3)], actStart: Math.floor(r() * 6), remain: Math.floor(r() * 4) }; how.push('status'); }
    else if (u < 0.93) { b = { ...a, cstr: { type: 'SNET', day: Math.floor(r() * 30) } }; how.push('cstr'); }
    else { b = { ...a, dur: a.dur + 1 }; how.push('dur+1'); }
    acts[i] = b;
  }
  return { project: { ...project, activities: acts }, how };
}

function run(name, project0, reps, seed, { minShare = 0.5 } = {}) {
  const r = rngf(seed);
  let cur = project0, prev = E.solveCPM(cur), bad = null, inc = 0, n = 0, failed = 0;
  if (!prev.ok) { ok(false, name + ': the base project does not solve: ' + prev.error); return; }
  for (let rep = 0; rep < reps && !bad; rep++) {
    const { project, how } = edit(cur, prev, r);
    const a = E.solveCPMFrom(prev, project), b = E.solveCPM(project);
    n++;
    if (a.incremental) inc++;
    const ta = text(a), tb = text(b);
    if (ta !== tb) bad = `edit ${rep} (${how.join('+')}): differs in ${firstDiff(ta, tb)}`;
    if (!b.ok) { failed++; continue; } // a refused edit (a cycle): the chain goes on from the last good solve
    cur = project; prev = a;
  }
  ok(!bad, `${name}: ${n} chained edits, the incremental result equals the full solve${bad ? ' - ' + bad : ''}`);
  ok(inc >= n * minShare, `${name}: the dirty-set pass ran on ${inc} of ${n} edits (${failed} refused)`);
}

console.log('solveCPMFrom equals solveCPM, key for key');
run('j301_1 (PSPLIB, 32 activities)', E.buildFromSMText(sm('j30.sm/j301_1.sm'), 'j301_1.sm'), 300, 11);
run('j12051_2 (PSPLIB, 120 activities)', E.buildFromSMText(sm('j12051_2.sm'), 'j12051_2.sm'), 300, 12);
run('Riverside Depot', E.buildConstruction(), 200, 13);
for (const sd of [1, 2, 3, 4, 5, 6]) {
  const Pr = randomProject(sd, 80 + sd * 25, { progress: sd % 2 === 0, cstr: sd % 3 === 0 });
  run(`random network seed ${sd} (${Pr.activities.length} activities, ${sd % 2 ? 'no' : 'with'} progress, ${sd % 3 ? 'no' : 'with'} constraints)`, prepare(Pr, { inputs: {} }).project, 120, sd * 7, { minShare: sd % 3 === 0 ? 0 : 0.3 });
}
run('synthetic layered network, 5,000 activities', synthDayProject(E, 5000, { resources: 6 }), 60, 21);

// the same chain on the Spider exports, imported to the day grid
let spider = 0;
for (const key of SPIDER_KEYS) {
  const f = spiderFixture(key);
  if (!existsSync(f)) continue;
  let project;
  try { project = spiderToProject(readFileSync(f, 'utf8').replace(/^﻿/, '')).project; } catch (e) { ok(false, key + ': import: ' + e.message); continue; }
  spider++;
  run(key + ' (' + project.activities.length + ' activities)', project, 60, 31 + spider, { minShare: 0.2 });
}
if (!spider) console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');

// the contract that keeps the shortcut honest: a result that was not made by solveCPM, other options, another calendar book -> the full solve, same answer
console.log('what the dirty-set pass does not model solves in full');
{
  const p = E.buildFromSMText(sm('j30.sm/j301_1.sm'), 'j301_1.sm'), base = E.solveCPM(p);
  const q = { ...p, activities: p.activities.map((a, i) => (i === 3 ? { ...a, dur: a.dur + 2 } : a)) };
  const a = E.solveCPMFrom(base, q);
  ok(a.incremental === true && text(a) === text(E.solveCPM(q)), 'one duration edit: incremental, equal');
  ok(text(E.solveCPMFrom({ ...base }, q)) === text(E.solveCPM(q)) && !E.solveCPMFrom({ ...base }, q).incremental, 'a copied result (no state): full solve');
  ok(text(E.solveCPMFrom(base, q, { durOverride: { [p.activities[0].id]: 9 } })) === text(E.solveCPM(q, { durOverride: { [p.activities[0].id]: 9 } })), 'with options: full solve, equal');
  const q2 = { ...q, dataDate: 5 };
  ok(text(E.solveCPMFrom(base, q2)) === text(E.solveCPM(q2)) && !E.solveCPMFrom(base, q2).incremental, 'another data date: full solve, equal');
  const q3 = { ...q, activities: q.activities.slice(0, -1) };
  ok(text(E.solveCPMFrom(base, q3)) === text(E.solveCPM(q3)), 'an activity removed: full solve, equal');
  ok(E.solveCPMFrom(null, q).ok === true, 'no earlier result: full solve');
  ok(base.ES && Object.keys(base).includes('incremental') === false, 'the marker is not part of the result');
}

// ---------------------------------------------------------------- the Spider minute CPM (profile 'spider', timeCpm.js solveTimeCpmFrom + the float set of spiderFloats.js)
const U8 = (k, v) => (v instanceof Set ? ['Set', ...v] : ArrayBuffer.isView(v) ? ['T', ...v] : v);
const stext = (r) => JSON.stringify(r, U8);
function netEdit(net, prev, r) {
  const tasks = net.tasks.slice(), links = net.links.slice(), n = tasks.length, how = [], hour = 3600000 / net.unit, pos = new Map((prev.order || []).map((t, k) => [t, k]));
  const cals = Object.keys(net.cals), pick = (m) => Math.floor(r() * m);
  for (let m = 1 + pick(3), k = 0; k < m; k++) {
    const u = r(), i = pick(n), t = tasks[i];
    if (u < 0.34 && t.type !== 'hammock') { tasks[i] = { ...t, dur: Math.max(0, t.dur + (pick(9) - 4) * hour) }; how.push('dur'); }
    else if (u < 0.46 && links.length) { const j = pick(links.length); links[j] = { ...links[j], lag: links[j].lag + (pick(7) - 2) * hour }; how.push('lag'); }
    else if (u < 0.60 && n > 1) { // a link from earlier to later in the order (now and then from anywhere: a loop, refused)
      const a = pick(n), b = pick(n), wild = r() < 0.05, [x, y] = wild || (pos.get(a) ?? a) < (pos.get(b) ?? b) ? [a, b] : [b, a];
      if (x !== y && tasks[x].type !== 'hammock' && tasks[y].type !== 'hammock') { const tpl = links.length ? links[pick(links.length)] : {}; links.push({ ...tpl, from: x, to: y, type: ['FS', 'SS', 'FF', 'SF'][pick(4)], lag: 0, volK: undefined, fromRem: undefined }); how.push(wild ? 'link?' : 'link'); }
    } else if (u < 0.70 && links.length) { links.splice(pick(links.length), 1); how.push('unlink'); }
    else if (u < 0.78 && cals.length > 1 && t.type !== 'hammock') { const c = cals[pick(cals.length)]; tasks[i] = { ...t, cal: c, plainCal: c }; how.push('cal'); }
    else if (u < 0.86 && t.type !== 'hammock') { tasks[i] = { ...t, cstr: [...(t.cstr || []), { type: r() < 0.6 ? 'CS_MSOA' : 'CS_MEOB', t: net.dataDate + (1 + pick(40)) * 86400000 }] }; how.push('cstr'); }
    else if (u < 0.92 && t.type !== 'hammock') { tasks[i] = { ...t, continuous: !t.continuous }; how.push('continuous'); }
    else if (u < 0.97 && t.type !== 'hammock') { // progress: not started / in progress / complete (the instants are days before the data date)
      const st = ['NotStart', 'Active', 'Complete'][pick(3)], d0 = net.dataDate - (2 + pick(5)) * 86400000;
      tasks[i] = { ...t, status: st, actStart: st === 'NotStart' ? null : d0, actEnd: st === 'Complete' ? d0 + 86400000 : null }; how.push('status');
    }
    else if (t.type !== 'hammock') { tasks[i] = { ...t, dur: t.dur + hour }; how.push('dur+1'); }
  }
  return { net: { ...net, tasks, links }, how };
}
function srun(name, net0, reps, seed, { minShare = 0.5 } = {}) {
  const r = rngf(seed);
  let cur = { ...net0, _prep: undefined }, prev = solveTimeCpm(cur), bad = null, inc = 0, n = 0, refused = 0;
  if (!prev.ok) { console.log('  - SKIP ' + name + ': does not solve (' + prev.error + ')'); return; }
  for (let rep = 0; rep < reps && !bad; rep++) {
    const { net, how } = netEdit(cur, prev, r);
    const a = solveTimeCpmFrom(prev, net), b = solveTimeCpm({ ...net, _prep: undefined });
    n++; if (a.incremental) inc++;
    const ta = stext(a), tb = stext(b);
    if (ta !== tb) {
      const x = JSON.parse(ta), y = JSON.parse(tb), k = [...new Set([...Object.keys(x), ...Object.keys(y)])].find(q => JSON.stringify(x[q]) !== JSON.stringify(y[q]));
      let d = '';
      if (Array.isArray(x[k]) && Array.isArray(y[k])) { const m = x[k].findIndex((v, ii) => JSON.stringify(v) !== JSON.stringify(y[k][ii])); d = ' at task ' + m + ' (' + JSON.stringify(x[k][m]).slice(0, 90) + ' vs ' + JSON.stringify(y[k][m]).slice(0, 90) + ')'; }
      bad = 'edit ' + rep + ' (' + how.join('+') + '): differs in ' + k + d;
    }
    if (!b.ok) { refused++; continue; }
    cur = net; prev = a;
  }
  ok(!bad, name + ': ' + n + ' chained edits, the incremental Spider CPM equals the full solve' + (bad ? ' - ' + bad : ''));
  ok(inc >= n * minShare, name + ': the dirty-set pass ran on ' + inc + ' of ' + n + ' edits (' + refused + ' refused)');
}
console.log('solveTimeCpmFrom (Spider profile) equals solveTimeCpm, field for field');
{
  const mk = (project) => networkFromSpider(parseSpiderJSON(projectToSpiderJSON(project, null, { day0: '2024-07-15', hoursPerDay: 8 })), { unit: 1000 });
  for (const sd of [1, 2, 3, 4]) {
    const Pr = randomProject(sd, 60 + sd * 30, { progress: sd % 2 === 0, cstr: sd % 3 === 0 });
    let net; try { net = mk(prepare(Pr, { inputs: {} }).project); } catch (e) { console.log('  - SKIP random ' + sd + ': ' + e.message); continue; }
    srun('random network seed ' + sd + ' (' + net.tasks.length + ' tasks, ' + net.links.length + ' links)', net, 80, sd * 5, { minShare: 0.3 });
  }
  srun('synthetic layered network, 5,000 activities', mk(synthDayProject(E, 5000, { resources: 6 })), 40, 41);
  let n = 0;
  for (const key of new Set([...SPIDER_KEYS, ...SPIDER_CPM_FLOAT_KEYS])) {
    const f = spiderFixture(key);
    if (!existsSync(f)) continue;
    let net; try { net = networkFromSpider(parseSpiderJSON(readFileSync(f, 'utf8').replace(/^﻿/, '')), { unit: 1000 }); } catch (e) { ok(false, key + ': import: ' + e.message); continue; }
    n++; srun(key + ' (' + net.tasks.length + ' tasks)', net, 60, 50 + n, { minShare: 0.2 });
  }
  if (!n) console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');
}

// a loop that only runs through completed work is left out of the order; reopening one of those activities makes it a loop again: the full solve refuses it, so must the dirty-set pass
console.log('the Spider order left out completed-to-completed links');
{
  const net = networkFromSpider(benchSpiderFile(40), { unit: 60000 }), l = net.links[0], day = 86400000;
  const tasks = net.tasks.map((t, i) => (i === l.from || i === l.to ? { ...t, status: 'Complete', actStart: net.dataDate - 3 * day, actEnd: net.dataDate - 2 * day } : t));
  const done = { ...net, tasks, links: [...net.links, { ...l, from: l.to, to: l.from }], _prep: undefined }, r0 = solveTimeCpm(done);
  const open = { ...done, tasks: tasks.map((t, i) => (i === l.to ? { ...t, status: 'NotStart', actStart: null, actEnd: null } : t)), _prep: undefined };
  const a = solveTimeCpmFrom(r0, open), b = solveTimeCpm({ ...open, _prep: undefined });
  ok(r0.ok && !b.ok && !a.ok && a.error === b.error, 'reopening an activity of a loop through completed work: refused, as the full solve does');
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
