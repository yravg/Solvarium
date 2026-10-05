// Engine benchmark harness (OPT-022): the pieces that must not drift, on synthetic data so CI needs no dataset.
//   node scripts/test-bench-engines.mjs
import { readFileSync, existsSync, writeFileSync, unlinkSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { p6Result, summarize, gate, toTSV, readTSV, optimise, COLS, listInstances, listSpider, SEED, ITERS, TOL } from './bench-engines.mjs';

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL ' + msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);

// 1. P6 dates read back as a schedule and audited: the engine's own XER export of a levelled plan is feasible; the CPM dates of a tight project are not
const j30 = E.buildJ30(); const cpm = E.solveCPM(j30), lev = E.airl(j30, E.makeOrder(j30, 'LST'));
for (const [res, label, feasible] of [[lev, 'levelled', true], [cpm, 'cpm', false]]) {
  const { project: px, meta } = xerToProject(E.toXER(j30, res, { start: '2024-07-15', hoursPerDay: 24, cpm }));
  const r = p6Result(px, meta);
  ok(r && r.makespan === res.makespan, `${label}: P6 makespan read from early dates = ${res.makespan} (got ${r && r.makespan})`);
  const au = E.auditSchedule(px, r);
  eq(au.ok, feasible, `${label}: auditSchedule feasible`);
}

// 2. optimiser result is replay-verified and deterministic for the seed
const a = optimise(j30, { seed: SEED, iters: 300 }), b = optimise(j30, { seed: SEED, iters: 300 });
ok(a.ok && a.makespan === b.makespan && a.makespan >= 43, `optimise deterministic and feasible (${a.makespan}, ${b.makespan})`);

// 3. summary from rows only: the PlanLab figure counts feasible P6 rows only, infeasible ones are counted, not compared
const rows = [
  { id: 'j301_1', set: 'j30', n: 32, cpm_lb: 38, p6: 50, p6_feasible: 1, airl: 45, airl_ok: 1, best_known: 43, best_kind: 'optimal', airl_lst: 47, d_p6_airl_pct: (50 - 45) / 45 * 100, d_airl_lb_pct: 7 / 38 * 100, d_airl_bk_pct: 2 / 43 * 100 },
  { id: 'j301_2', set: 'j30', n: 32, cpm_lb: 40, p6: 40, p6_feasible: 0, airl: 46, airl_ok: 1, best_known: 46, best_kind: 'optimal', airl_lst: 48, d_p6_airl_pct: null, d_airl_lb_pct: 15, d_airl_bk_pct: 0 },
  { id: 'j301_3', set: 'j30', n: 32, cpm_lb: 40, airl: null, note: 'skip: sm parse' },
  { id: 'sp', set: 'spider', n: 5, cpm_lb: 10, spider: 12, airl: 11, airl_ok: 1, d_spider_airl_pct: 1 / 11 * 100 },
];
const S = summarize(rows);
eq([S.sets.j30.instances, S.sets.j30.skipped, S.sets.j30.p6_feasible, S.sets.j30.p6_infeasible, S.sets.j30.p6_equals_cpm], [2, 1, 1, 1, 1], 'counts');
ok(Math.abs(S.sets.j30.p6_longer_than_airl_mean_pct - 5 / 45 * 100) < 1e-9, 'P6 longer than AIRL: feasible rows only');
eq([S.sets.j30.airl_le_p6, S.sets.j30.airl_eq_p6, S.sets.j30.airl_gt_p6], [1, 0, 0], 'win / tie / loss on feasible rows');
eq([S.sets.j30.airl_at_best_known, S.sets.j30.with_best_known], [1, 2], 'at best-known');
ok(Math.abs(S.spider.spider_longer_than_airl_mean_pct - 1 / 11 * 100) < 1e-9 && S.spider.airl_le_spider === 1, 'spider summary');

// 4. gate: > 1 % worse mean fails, equal passes, infeasible fails, fresh set passes
const quick = rows.filter(r => r.set === 'j30' && r.airl != null);
ok(gate(quick, { j30: { airl_mean: 45.5 } }).failed.length === 0, 'gate passes within 1 %');
ok(gate(quick, { j30: { airl_mean: 44 } }).failed.length === 1, 'gate fails when > 1 % worse');
ok(gate(quick.map(r => ({ ...r, airl_ok: 0 })), { j30: { airl_mean: 45.5 } }).failed[0].includes('infeasible'), 'infeasible plan fails the gate');
ok(gate(quick, {}).fresh.includes('j30') && gate(quick, {}).failed.length === 0, 'no stored best = fresh, passes');

// 5. TSV round trip keeps every column and numeric types
const tmp = new URL('../bench/.tsv-roundtrip.tmp', import.meta.url); writeFileSync(tmp, toTSV(rows));
const back = readTSV(tmp); unlinkSync(tmp);
eq(COLS.length, 20, 'column count');
ok(toTSV(rows).split('\n')[0] === COLS.join('\t'), 'TSV header');
eq([back.length, back[0].p6, back[0].d_p6_airl_pct, back[2].airl, back[3].set], [4, 50, 11.111, null, 'spider'], 'TSV round trip (numbers to 3 decimals, blanks null)');

// 6. wiring: npm scripts, workflow, committed results exist and the quick gate file matches the run parameters
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
ok(pkg.scripts['bench:engines'] === 'node scripts/bench-engines.mjs' && pkg.scripts['bench:engines-html'] === 'node scripts/bench-engines-html.mjs', 'npm scripts');
const wf = readFileSync(new URL('../../.github/workflows/bench.yml', import.meta.url), 'utf8');
ok(wf.includes('bench:engines -- --quick --gate') && wf.includes('AIRL_PSPLIB_XER_DIR'), 'bench.yml runs the gate with the dataset env var');
const BEST = new URL('../bench/engines-best.json', import.meta.url), RES = new URL('../bench/engines-results.tsv', import.meta.url);
ok(existsSync(BEST) && JSON.parse(readFileSync(BEST, 'utf8')).seed === SEED && JSON.parse(readFileSync(BEST, 'utf8')).iters === ITERS, 'stored best matches SEED / ITERS');
const committed = readTSV(RES);
ok(committed.length > 1500 && committed.some(r => r.id === 'j12051_2' && r.airl > 0), `committed results: ${committed.length} rows incl. j12051_2`);
const CS = summarize(committed);
ok(CS.sets.j30 && CS.sets.j30.airl_dev_bk_mean_pct < 1 && CS.sets.j30.airl_infeasible === 0, 'committed j30: AIRL within 1 % of the proven optima, every plan feasible');
ok(TOL === 0.01, 'tolerance 1 %');
// dataset-present only: listing is sorted and the quick spread is the bench-optim one
if (listInstances('j30').length) { const q = listInstances('j30', { quick: true }); eq(q.map(r => r.id).slice(0, 3), ['j301_1', 'j305_1', 'j309_1'], 'quick spread'); ok(listInstances('j30').length === 480, 'j30 full set'); }
else console.log('SKIP dataset listing (AIRL_PSPLIB_XER_DIR absent)');
if (!listSpider().length) console.log('SKIP spider listing (AIRL_SPIDER_BENCH_DIR absent)');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
