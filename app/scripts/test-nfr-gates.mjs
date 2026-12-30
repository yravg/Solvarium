// NFR-001 / 002 / 004 gates (PRD 19): bit-identical results on every machine, and the speed budgets that CI can hold.
//  1. determinism.golden.json carries the Spider minute CPM, a contended Spider RSC run, Optimization Plus and a seeded 300-activity Spider
//     levelling next to the day-grid hashes; the hashes of this machine equal the file (CI repeats that on ubuntu / windows / macos, Node 22 / 24).
//  2. the same hashes come out under other time zones and locales (a hash that moved with TZ would be a cross-OS failure waiting to happen),
//     the minute CPM does not depend on the order of the rows in the file, and the Spider engine modules use no clock, random or locale API.
//  3. budgets: 10k CPM <= 1 s, 100k CPM <= 10 s, a one-activity edit echo <= 50 ms (day grid at 5,000 and Spider minute CPM at 2,000, median),
//     RCS 5,000 x 100 <= 5 s on the day grid and on the Spider minute levelling.
//     The Spider edit-echo gate runs at 2,000 activities against the PRD's 50 ms, and at 5,000 against 4x that for the full re-solve (about 70 ms: the
//     PRD's 50 ms is NOT met by a full solve and the output says so). The incremental paths (SCH-014: engine.solveCPMFrom through commitEdit on the day
//     grid, timeCpm.solveTimeCpmFrom on the Spider profile) are gated at the PRD's 50 ms at 5,000. The budgets are
//     wall-clock, so they are not part of the OS/Node matrix: that job sets NFR_BUDGETS=off and the single-runner nfr-speed job runs them with NFR_SLACK=3.
// Usage: node scripts/test-nfr-gates.mjs      (on a slow or loaded machine, NFR_SLACK=3 widens every budget threefold; NFR_BUDGETS=off skips them)
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { synthDayProject, runBench } from '../src/workspace/logic/perfMonitor.ts';
import { levelJob, levelOptions } from '../src/analysis/parity/spiderLevel.ts';
import { networkFromSpider, solveTimeCpm } from '../src/analysis/parity/api.ts';
import { solveTimeCpmFrom } from '../src/analysis/parity/timeCpm.ts';
import { commitEdit } from '../src/state/commit.ts';
import { currentHashes, spiderFixture } from './test-determinism-x.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SLACK = Math.max(1, Number(process.env.NFR_SLACK) || 1);

// ---------------------------------------------------------------- 1. golden hashes
console.log('golden hashes');
const golden = JSON.parse(readFileSync(here('../determinism.golden.json'), 'utf8')), got = currentHashes();
for (const k of ['spiderCpm', 'spiderRsc', 'spiderOpt', 'spiderSynth']) ok(/^[0-9a-f]{8,}/.test(String(golden[k])), k + ' is in determinism.golden.json (' + golden[k] + ')');
ok(JSON.stringify(got) === JSON.stringify(golden), 'every hash of this machine equals the golden file' + (JSON.stringify(got) === JSON.stringify(golden) ? '' : ' ' + JSON.stringify(got)));
ok(new Set(['spiderCpm', 'spiderRsc', 'spiderOpt', 'spiderSynth', 'spider'].map(k => got[k])).size === 5, 'the five Spider hashes differ from each other (none is a constant)');

// ---------------------------------------------------------------- 2. OS independence
console.log('time zone and locale');
const probe = (env) => spawnSync(process.execPath, ['-e', 'process.stdout.write(String(new Date(2024,6,15,12).getTimezoneOffset()) + "|" + (1234.5).toLocaleString())'], { env: { ...process.env, ...env }, encoding: 'utf8' }).stdout;
for (const env of [{ TZ: 'Pacific/Auckland', LC_ALL: 'de_DE.UTF-8', LANG: 'de_DE.UTF-8' }, { TZ: 'America/Los_Angeles', LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' }, { TZ: 'Asia/Kolkata', LC_ALL: 'C', LANG: 'C' }]) {
  const zone = probe(env).split('|')[0];
  ok(zone !== probe({ TZ: 'UTC' }).split('|')[0], env.TZ + ' really moves the local clock here (offset ' + zone + ' min), so the run below is not vacuous');
  const r = spawnSync(process.execPath, [here('./test-determinism-x.mjs')], { env: { ...process.env, ...env }, encoding: 'utf8' });
  ok(r.status === 0, 'all hashes equal the golden file under TZ=' + env.TZ + ' LANG=' + env.LANG + (r.status === 0 ? '' : '\n' + r.stdout));
}
console.log('row order and forbidden APIs');
{
  const fx = spiderFixture(), rev = { ...fx, activities: fx.activities.slice().reverse(), links: fx.links.slice().reverse() };
  const dates = (spj) => { const net = networkFromSpider(spj, { unit: 60000 }), r = solveTimeCpm(net); return net.tasks.map((t, i) => t.code + ':' + [r.ES[i], r.EF[i], r.LS[i], r.LF[i], r.TF[i]]).sort().join('|'); };
  ok(dates(fx) === dates(rev), 'the Spider minute CPM gives the same dates when activities and links come in the reverse order');
}
{
  const banned = /Math\.random|Date\.now|new Date\(\)|toLocale|Intl\.|performance\.now|getTimezoneOffset|\.get(Hours|Minutes|Date|Day|FullYear|Month)\(/;
  for (const file of ['timeCpm.ts', 'network.ts', 'spiderRsc.ts', 'spiderLevel.ts', 'spiderFloats.ts', 'spiderOptimize.ts', 'rscDragCore.ts']) {
    const bad = readFileSync(here('../src/analysis/parity/' + file), 'utf8').split('\n').map((l, i) => [i + 1, l.replace(/\/\/.*$/, '')]).filter(([, l]) => banned.test(l));
    ok(!bad.length, file + ' uses no clock, random, locale or local-time API' + (bad.length ? ' (line ' + bad[0][0] + ')' : ''));
  }
}

// ---------------------------------------------------------------- 3. budgets
if (process.env.NFR_BUDGETS === 'off') console.log('budgets skipped (NFR_BUDGETS=off): the nfr-speed job holds them');
else {
  console.log('budgets');
  const med = (f, k = 21, warm = 3) => { for (let i = 0; i < warm; i++) f(); const a = []; for (let i = 0; i < k; i++) { const t = performance.now(); f(); a.push(performance.now() - t); } return a.sort((x, y) => x - y)[k >> 1]; };
  const within = (label, ms, budget) => ok(ms <= budget * SLACK, label + ': ' + Math.round(ms * 10) / 10 + ' ms, budget ' + budget * SLACK + ' ms');
  within('NFR-001 CPM 10,000 activities', runBench(E, 'cpm10k').ms.max, 1000);
  within('NFR-001 CPM 100,000 activities', runBench(E, 'cpm100k').ms.max, 10000);
  within('NFR-002 AIRL 5,000 activities x 100 resources', runBench(E, 'rcs5k100').ms.max, 5000);
  {
    const p = synthDayProject(E, 5000); let k = 0; E.solveCPM(p);
    within('edit echo, day grid 5,000 activities (median of 21)', med(() => { const i = (k++ * 7919) % p.activities.length; E.solveCPM({ ...p, activities: p.activities.map((a, j) => (j === i ? { ...a, dur: a.dur + 1 } : a)) }); }), 50);
  }
  {
    // SCH-014 / W-23: the incremental path of the edit echo, at 5,000 activities, against the PRD's 50 ms
    const p0 = synthDayProject(E, 5000), n = p0.activities.length;
    const app = { E, project: p0, baseline: E.solveCPM(p0), order: null, _undo: null, leveled: null, snapUndo() {}, toastUndo() {}, spiderRunOf: () => null, spiderOn: () => false, spiderSyncEdit: (p) => p, stopLoop() {}, setState() {}, parityStale() {}, pushUpdate() {}, spiderLevelRun() {} };
    let k = 0, bad = 0;
    const m = med(() => { const i = (k++ * 7919) % n, p = app.project, acts = p.activities.slice(); acts[i] = { ...acts[i], dur: Math.max(1, acts[i].dur + (k % 2 ? 1 : -1)) }; if (!commitEdit(app, 'Edit', { ...p, activities: acts }).ok) bad++; });
    ok(!bad && app.baseline.incremental, 'the commit path ran the dirty-set solve (incremental marker set, ' + bad + ' refused)');
    within('SCH-014 edit echo, day grid 5,000 activities, commitEdit incremental (median of 21)', m, 50);
    const net0 = networkFromSpider(SP.parseSpiderJSON(SP.projectToSpiderJSON(p0, null, { day0: '2024-07-15', hoursPerDay: 8 })), { unit: 1000 }), hour = 3600000 / net0.unit;
    let prev = solveTimeCpm(net0), cur = net0, j = 0;
    const ms = med(() => { const i = (j++ * 7919) % n, tasks = cur.tasks.slice(); tasks[i] = { ...tasks[i], dur: Math.max(hour, tasks[i].dur + (j % 2 ? hour : -hour)) }; cur = { ...cur, tasks }; prev = solveTimeCpmFrom(prev, cur); });
    ok(prev.incremental, 'the Spider re-solve ran the dirty-set pass');
    within('SCH-014 edit echo, Spider minute CPM with floats, 5,000 activities, solveTimeCpmFrom (median of 21)', ms, 50);
    console.log('  note SCH-014 at 5,000 activities: day grid commitEdit ' + Math.round(m * 10) / 10 + ' ms, Spider solveTimeCpmFrom ' + Math.round(ms * 10) / 10 + ' ms (net rebuild networkFromSpider and the spiderSummary recompute are outside this figure)');
  }
  {
    const text = SP.projectToSpiderJSON(synthDayProject(E, 2000), null, { day0: '2024-07-15', hoursPerDay: 8 }), src = SP.spiderToProject(text).project.spiderSource;
    within('edit echo, Spider minute CPM with floats, 2,000 activities (median of 21)', med(() => solveTimeCpm(networkFromSpider(src, { unit: 1000 }))), 50);
  }
  {
    // the net is rebuilt from the parsed source in memory: above ~2,000 activities the app does not keep the Spider source (io/spider.js reduceSpiderSource), so this is the engine path, not a screen
    const src = SP.parseSpiderJSON(SP.projectToSpiderJSON(synthDayProject(E, 5000), null, { day0: '2024-07-15', hoursPerDay: 8 }));
    const ms = med(() => solveTimeCpm(networkFromSpider(src, { unit: 1000 })));
    within('edit echo, Spider minute CPM with floats, 5,000 activities (median of 21; 4x the PRD 50 ms)', ms, 200);
    console.log('  note NFR-003 / SCH-014 at 5,000 Spider activities: ' + (ms <= 50 * SLACK ? 'PRD 50 ms met' : 'PRD 50 ms NOT met (full re-solve, ' + Math.round(ms) + ' ms)'));
  }
  {
    const text = SP.projectToSpiderJSON(synthDayProject(E, 5000, { resources: 100 }), null, { day0: '2024-07-15', hoursPerDay: 8 });
    const t0 = performance.now(), out = levelJob({ source: text, unit: 1000, options: levelOptions({}) }).out, ms = performance.now() - t0;
    ok(out.ok, 'Spider RSC levels 5,000 activities x 100 resources' + (out.ok ? '' : ': ' + out.error));
    within('NFR-002 Spider RSC 5,000 activities x 100 resources', ms, 5000);
  }
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
