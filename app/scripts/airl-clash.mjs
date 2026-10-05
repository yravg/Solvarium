// PSPLIB clash check (owner standing rule 1). AIRL levelling is the reference engine; any option-gated change must leave these
// makespans identical with every new option OFF.
//   node scripts/airl-clash.mjs --freeze   write ../docs/references/airl-baseline.json (only when AIRL itself is meant to change)
//   node scripts/airl-clash.mjs            compare; exit 1 on ANY difference (makespan, feasibility, activity count)
//   node scripts/airl-clash.mjs --on='{"opt":1}'  (hook for Track 2) options object passed to airl() as the 3rd argument to report its effect; never fails
// What is measured, per PSPLIB instance (every .sm of j30, j60, j120 in public/uploads): the one-shot AIRL plan
// airl(project, makeOrder(project, rule)) for the five priority rules LST LFT SLK ES MTS (default options), plus the seeded ordering
// search (createOptimizer, objective time, seed 12, 1500 evaluations) on the 37 bench-optim instances, plus the built-in datasets.
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';

const UP = new URL('../public/uploads/', import.meta.url);
export const BASELINE = new URL('../../docs/references/airl-baseline.json', import.meta.url);
export const RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
const SETS = [['j30', 'j30.sm'], ['j60', 'j60.sm'], ['j120', 'j1201_j12050']];
const GROUPS = [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45];
const OPT = { seed: 12, iters: 1500 };

export function oneShot(project, rule, opts) {
  const r = E.airl(project, E.makeOrder(project, rule), opts || {});
  return r.ok && !(r.overloads || []).length ? r.makespan : -r.makespan; // negative = infeasible, never silently equal
}
export function searched(project) {
  const opt = E.createOptimizer(project, { objective: 'time', seed: OPT.seed, iters: OPT.iters }), total = opt.total ?? OPT.iters;
  while (opt.iter < total) opt.step();
  return opt.best.res.makespan;
}
export function listInstances() {
  const out = [];
  for (const [set, dir] of SETS) {
    const d = new URL(dir + '/', UP);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter(f => /^j\d+_\d+\.sm$/.test(f))) out.push({ id: f.replace('.sm', ''), set, file: new URL(f, d) });
  }
  const hl = new URL('j12051_2.sm', UP); // the PlanLab blog instance (headline case)
  if (existsSync(hl)) out.push({ id: 'j12051_2', set: 'j120', file: hl });
  return out.sort((a, b) => (a.set === b.set ? a.id.localeCompare(b.id, 'en', { numeric: true }) : 0));
}
export const searchSubset = (id) => id === 'j12051_2' || GROUPS.some(g => id === `j30${g}_1` || id === `j60${g}_1` || id === `j120${g}_1`);

export function measure(opts) {
  const res = { psplib: {}, optimizer: {}, datasets: {} };
  for (const inst of listInstances()) {
    const p = E.buildFromSMText(readFileSync(inst.file, 'utf8'), inst.id);
    res.psplib[inst.id] = RULES.map(r => oneShot(p, r, opts));
    if (!opts && searchSubset(inst.id)) res.optimizer[inst.id] = searched(p);
  }
  for (const k of Object.keys(E.datasets)) { const p = E.datasets[k](); res.datasets[k] = { n: p.activities.length, makespan: oneShot(p, 'LST', opts) }; }
  return res;
}

export function diff(base, cur) {
  const bad = [];
  for (const sec of ['psplib', 'optimizer', 'datasets']) {
    for (const id of Object.keys(base[sec] || {})) {
      const a = JSON.stringify(base[sec][id]), b = JSON.stringify((cur[sec] || {})[id]);
      if (a !== b) bad.push(`${sec}/${id}: baseline ${a} now ${b ?? 'missing'}`);
    }
  }
  return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv.find(a => a.startsWith('--on='));
  const t0 = Date.now();
  if (arg) {
    const opts = JSON.parse(arg.slice(5)), base = JSON.parse(readFileSync(BASELINE, 'utf8')), cur = measure(opts);
    const ids = Object.keys(base.psplib); let worse = 0, better = 0, same = 0, sumB = 0, sumC = 0;
    for (const id of ids) for (let i = 0; i < RULES.length; i++) { const b = base.psplib[id][i], c = cur.psplib[id][i]; sumB += b; sumC += c; if (c < b) better++; else if (c > b) worse++; else same++; }
    console.log(`options ${JSON.stringify(opts)}: ${better} shorter, ${same} equal, ${worse} longer of ${better + same + worse} one-shot plans; sum ${sumB} -> ${sumC}`);
  } else if (process.argv.includes('--freeze')) {
    const m = measure();
    writeFileSync(BASELINE, JSON.stringify({ about: 'Frozen AIRL makespans, default options. Written by scripts/airl-clash.mjs --freeze. psplib: id -> [LST, LFT, SLK, ES, MTS] one-shot; optimizer: seed 12, 1500 evaluations; datasets: LST. A negative value is an infeasible plan.', rules: RULES, optimizer_params: OPT, ...m }) + '\n');
    console.log(`baseline written: ${Object.keys(m.psplib).length} instances x ${RULES.length} rules, ${Object.keys(m.optimizer).length} searched, ${Object.keys(m.datasets).length} datasets (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } else {
    if (!existsSync(BASELINE)) { console.error('no baseline: run with --freeze'); process.exit(1); }
    const base = JSON.parse(readFileSync(BASELINE, 'utf8')), bad = diff(base, measure());
    const n = Object.keys(base.psplib).length;
    if (bad.length) { console.error(`CLASH: ${bad.length} makespan(s) changed with options off\n` + bad.slice(0, 30).join('\n')); process.exit(1); }
    console.log(`airl-clash OK: ${n} instances x ${RULES.length} rules + ${Object.keys(base.optimizer).length} searched + ${Object.keys(base.datasets).length} datasets identical (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  }
}
