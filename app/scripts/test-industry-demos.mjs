// Industry demo projects (src/demos/industry, io/sprjWrite.js): eight invented projects x five progress updates x four scenario files (160 .sprj),
// generated on demand from plain-data specs and written on a shipped Spider sample. Gates:
//   writer   decode(encode(x)) carries every field x has (zero mismatches, numbers to 1e-9) for every generated file; decode(encode(decode(f)))
//            equals decode(f) for every shipped Spider sample (Spider's own files: a writer that cannot round-trip them is not done)
//   output   the same spec, version, scenario and seed give the same bytes (hash per industry pinned below)
//   schedule the engine schedules every version; data dates increase; actuals only before the data date; opt <= exp <= pes remaining work;
//            the Monte Carlo on the three scenario siblings (analysis/risk/scenarioSiblings.js) puts P50 between the optimistic and pessimistic finish
//   tables   every table the Spider samples fill (and the reference project, counts only, when SPIDER_REF_DIR names it) is filled in every demo,
//            but the listed exceptions with their reason; the formula cost components evaluate (workspace/logic/costFormula.js)
// Usage: node scripts/test-industry-demos.mjs [--update-hashes]   (env SPIDER_REF_DIR: a local folder of reference .sprj files, never committed)
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { encodeSprj, withDonorTables } from '../src/io/sprjWrite.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { INDUSTRY_SPECS, buildIndustryProject, industryFileName, industryFileBytes, industryFiles, parseIndustryFile, DEMO_TEMPLATE, DEMO_DONOR } from '../src/demos/industry/index.js';
import { threePointInputs } from '../src/analysis/risk/scenarioSiblings.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { evaluate } from '../src/workspace/logic/costFormula.js';
import { trendOverUpdates } from '../src/analysis/reports/controlKpis.js';
import { revisionFromRead } from '../src/analysis/forensics/rev.js';
import { spiderParity } from '../src/analysis/parity/spiderParity.js';
import KNOW from '../src/io/sprjKnowledge.js';
import * as E from '../src/engine/engine.js';

let fail = 0, pass = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
import { officialDemoDir } from './fixtures.mjs';
const DIR = officialDemoDir('spider/sprj');
const hasSprjCorpus = !!(DIR && existsSync(join(DIR, DEMO_TEMPLATE.name)) && existsSync(join(DIR, DEMO_DONOR.name)));
const T = hasSprjCorpus ? readFileSync(join(DIR, DEMO_TEMPLATE.name)) : null;
const D = hasSprjCorpus ? readFileSync(join(DIR, DEMO_DONOR.name)) : null;
const TD = hasSprjCorpus ? withDonorTables(T, D) : null;
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);

// every field of x (not the private _ keys, not project.Notes: the decoder does not read the project notes) equals y
function carried(x, y, path = '', out = []) {
  if (out.length > 20) return out;
  if (Array.isArray(x)) { if (!Array.isArray(y) || x.length !== y.length) out.push(`${path} rows ${x.length} vs ${y ? y.length : 'none'}`); else x.forEach((v, i) => carried(v, y[i], `${path}[${i}]`, out)); return out; }
  if (x && typeof x === 'object') { for (const k of Object.keys(x)) if (k[0] !== '_' && path + '.' + k !== '.project.Notes') carried(x[k], y == null ? undefined : y[k], path + '.' + k, out); return out; }
  const a = Number(x), b = Number(y);
  if (x !== '' && y !== '' && y != null && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))) return out;
  if (String(x) !== String(y)) out.push(`${path}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
  return out;
}
const strip = (j) => { const { _decoder, _sprj, ...r } = j; return { ...r, _sprj: { ..._sprj, file: '' } }; };
function same(a, b, path = '', out = []) { // both ways, numbers to 1e-12 relative (a derived Total re-adds rounded parts)
  if (out.length > 20) return out;
  if (Array.isArray(a) || Array.isArray(b)) { if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) out.push(`${path} rows ${a && a.length} vs ${b && b.length}`); else a.forEach((v, i) => same(v, b[i], `${path}[${i}]`, out)); return out; }
  if (a && typeof a === 'object' && b && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) same(a[k], b[k], path + '.' + k, out); return out; }
  const x = Number(a), y = Number(b);
  if (a !== '' && b !== '' && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1e-12 * Math.max(1, Math.abs(x))) return out;
  if (String(a) !== String(b)) out.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  return out;
}

console.log('writer on Spider sample files');
if (!hasSprjCorpus) {
  console.log('  SKIP official Spider .sprj round-trip (set SOLVARIUM_PROJECT_DIR to run)');
} else {
  for (const n of readdirSync(DIR).filter((f) => f.endsWith('.sprj')).sort()) {
    const b = readFileSync(join(DIR, n)), x = sprjToSpiderJSON(b, { name: n }), y = sprjToSpiderJSON(encodeSprj(x, b), { name: n }), d = same(strip(x), strip(y));
    check(!d.length && y._decoder.errors.length === x._decoder.errors.length, `${n}: decode(encode(decode)) = decode${d.length ? ' — ' + d.slice(0, 3).join(' | ') : ''}`);
  }
}

const PINNED = {
  tower: '45a928a7d6480290', bridge: 'deecb95efca7a448', offshore: '7e5cf18f99eec5e2', refinery: 'b170cba9e00910b7', solar: 'cab4791c84a3f6ef', pipeline: '01d28859dac481e7', mining: '767e365dbba2805f', hospital: 'b56cbf84a37ba4d1',
};
const decoded = new Map(), digests = {};
console.log('generated files');
for (const spec of INDUSTRY_SPECS) {
  const h = createHash('sha256');
  let worst = [], files = 0;
  for (const f of industryFiles(spec, hasSprjCorpus ? 'sprj' : 'json')) {
    const x = buildIndustryProject(spec, { version: f.version, scenario: f.scenario });
    if (hasSprjCorpus) {
      const bytes = encodeSprj(x, TD), y = sprjToSpiderJSON(bytes, { name: f.name });
      const d = carried(x, y); if (d.length && !worst.length) worst = [f.name, ...d.slice(0, 3)];
      if (y._decoder.errors.length) worst = [f.name, ...y._decoder.errors];
      h.update(bytes); files++;
      decoded.set(f.name, { x, y, bytes });
    } else {
      const bytes = new TextEncoder().encode(JSON.stringify(x));
      h.update(bytes); files++;
      decoded.set(f.name, { x, y: x, bytes });
    }
  }
  digests[spec.id] = h.digest('hex').slice(0, 16);
  check(!worst.length && files === 20, `${spec.id}: ${files} files clean${worst.length ? ' — ' + worst.join(' | ') : ''}`);
  if (hasSprjCorpus) {
    const again = industryFileBytes(industryFileName(spec, 5, 'pes', 'sprj'), T, D);
    check(sha(again) === sha(decoded.get(industryFileName(spec, 5, 'pes', 'sprj')).bytes), `${spec.id}: industryFileBytes gives the same bytes again (${sha(again)})`);
    if (PINNED[spec.id]) check(PINNED[spec.id] === digests[spec.id], `${spec.id}: output hash ${digests[spec.id]} = pinned ${PINNED[spec.id]}`);
  }
}
if (process.argv.includes('--update-hashes')) console.log('PINNED = ' + JSON.stringify(digests));
check(parseIndustryFile('Harbourview_Tower_pes.003.sprj')?.scenario === 'pes' && parseIndustryFile('Harbourview_Tower_pes.003.json')?.scenario === 'pes' && parseIndustryFile('1km_road.001.sprj') === null, 'parseIndustryFile reads a demo name and refuses another');

const ext = hasSprjCorpus ? 'sprj' : 'json';
check(INDUSTRY_SPECS.every((spec) => { const cap = new Map(spec.resources.map((r) => [r.code, r.number])); return decoded.get(industryFileName(spec, 1, 'base', ext)).x.assigns.every((a) => Number(a.Number) <= cap.get(a.ResCode)); }),
  'no assignment books more units than its resource has (else the levelling can never place it)');

console.log('schedules, progress and risk');
const read = async (name) => (await readSchedule(decoded.get(name).bytes, name, {}));
const table = [];
for (const spec of INDUSTRY_SPECS) {
  const revs = [], cur = [];
  let engineOk = true, actualsOk = true, order = true, parity = [];
  for (let v = 1; v <= 5; v++) {
    const name = industryFileName(spec, v, 'base', ext), r = await read(name), cpm = E.solveCPM(r.project);
    if (!cpm.ok) engineOk = false;
    const pa = spiderParity(r.project); if (!pa || !['passed', 'nothing'].includes(pa.state)) parity.push(`.00${v} ${pa ? pa.state + ' ' + pa.activities.join('/') : 'no source'}`);
    revs.push(revisionFromRead(r, name));
    const y = decoded.get(name).y, dd = Number(y.project.CurTime); cur.push(dd);
    const t = (s) => { const m = /(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):(\d\d)/.exec(s); return Date.UTC(2000 + +m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) / 1000; };
    for (const a of y.activities) if ((a.FactStart && t(a.FactStart) > dd) || (a.FactFin && t(a.FactFin) > dd)) actualsOk = false;
    for (const p of y.performance) if (t(p.Fin) > dd) actualsOk = false;
    if (v === 1 && (y.performance.length || y.activities.some((a) => a.FactStart))) actualsOk = false;
    const s = Object.fromEntries(['opt', 'exp', 'pes'].map((w) => [w, new Map(decoded.get(industryFileName(spec, v, w, ext)).y.activities.map((a) => [a.Code, Number(a.DurPlan || 0)]))]));
    for (const a of y.activities) if (!(s.opt.get(a.Code) <= s.exp.get(a.Code) && s.exp.get(a.Code) <= s.pes.get(a.Code))) order = false;
  }
  check(engineOk, `${spec.id}: the engine schedules versions .001-.005`);
  check(!parity.length, `${spec.id}: the Spider minute CPM reproduces the dates the files carry (actual Start / Fin of finished work)${parity.length ? ' — ' + parity.join(', ') : ''}`);
  check(cur.every((c, i) => !i || c > cur[i - 1]), `${spec.id}: data dates increase over the versions`);
  check(actualsOk, `${spec.id}: actuals (FactStart / FactFin / performance) only before the data date, none in the baseline`);
  check(order, `${spec.id}: remaining work opt <= exp <= pes on every activity of every version`);
  const tr = trendOverUpdates(revs);
  check(tr.ok && tr.value.rows.length === 5, `${spec.id}: trend over the five updates (${tr.ok ? tr.value.rows.map((r) => r.finish).join(' > ') : tr.code})`);
  // Monte Carlo on the .005 siblings, the way the Risk screen loads them
  const p5 = (await read(industryFileName(spec, 5, 'base', ext))).project, sib = {};
  for (const w of ['opt', 'exp', 'pes']) sib[w] = (await read(industryFileName(spec, 5, w, ext))).project;
  const inputs = threePointInputs(p5, sib), res = simulate(p5, { inputs, events: [], groups: [], cost: null, mode: 'pre' }, { iterations: 1000, seed: 7 });
  const fin = res.ok === false ? [] : [...res.finish[0]].sort((a, b) => a - b), pc = (q) => fin[Math.floor(q * (fin.length - 1))];
  const finOf = (p) => { const c = E.solveCPM(p); return Math.max(...p.activities.map((a) => c.F[a.id])); };
  const o = finOf(sib.opt), pz = finOf(sib.pes);
  check(Object.keys(inputs).length > 0 && pc(0.5) >= o && pc(0.5) <= pz, `${spec.id}: Monte Carlo P50 ${pc(0.5)} within [opt ${o}, pes ${pz}] (P10 ${pc(0.1)}, P90 ${pc(0.9)}, ${Object.keys(inputs).length} three-point inputs)`);
  table.push({ id: spec.id, acts: p5.activities.length, o, p10: pc(0.1), p50: pc(0.5), p90: pc(0.9), pz });
  // the formula cost components evaluate
  const y5 = decoded.get(industryFileName(spec, 5, 'base', ext)).y, comps = y5.costs.map((c) => ({ id: c.Code, code: c.Code, name: c.Name }));
  check(y5.costs.filter((c) => c.ByFormula === 'Yes').every((c) => evaluate(c.Formula, comps, () => 1).ok) && y5.costs.some((c) => c.ByFormula === 'Yes'), `${spec.id}: formula cost components read back and evaluate`);
}

// ---- 4. table coverage against the Spider samples (and the reference project, counts only)
console.log('table coverage');
const filled = (j) => new Set(KNOW.keys.filter((k) => Array.isArray(j[k]) && j[k].length));
const want = new Set();
if (hasSprjCorpus) {
  for (const n of readdirSync(DIR).filter((f) => f.endsWith('.sprj'))) for (const k of filled(sprjToSpiderJSON(readFileSync(join(DIR, n))))) want.add(k);
} else {
  console.log('SKIP  official Spider .sprj table coverage (SOLVARIUM_PROJECT_DIR not set)');
}
const REF = process.env.SPIDER_REF_DIR;
if (REF && existsSync(REF)) for (const n of readdirSync(REF).filter((f) => f.endsWith('.sprj'))) { try { for (const k of filled(sprjToSpiderJSON(readFileSync(join(REF, n))))) want.add(k); } catch { /* an unreadable reference file adds nothing */ } }
else console.log('SKIP  reference project (SPIDER_REF_DIR not set)');
const EXCEPT = {
  fieldsEnumerableValues: 'enumerated user field values live in dictionary entries of user fields; the template has two numeric user fields and the writer does not add dictionary entries',
};
if (want.size) {
  for (const spec of INDUSTRY_SPECS) {
    const have = filled(decoded.get(industryFileName(spec, 5, 'base', ext)).y), miss = [...want].filter((k) => !have.has(k));
    const bad = miss.filter((k) => !EXCEPT[k]);
    check(!bad.length, `${spec.id}: ${[...want].filter((k) => have.has(k)).length} of ${want.size} sample tables filled${miss.length ? '; empty: ' + miss.map((k) => k + (EXCEPT[k] ? ' (excepted)' : '')).join(', ') : ''}`);
  }
}

console.log('\nindustry   acts   opt   P10   P50   P90   pes   (finish, working days from the project start)');
for (const r of table) console.log(`${r.id.padEnd(10)} ${String(r.acts).padStart(4)} ${[r.o, r.p10, r.p50, r.p90, r.pz].map((v) => String(v).padStart(5)).join(' ')}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
