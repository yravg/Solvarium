// Scoring of the Spider float set against what Spider itself exported (ProjTabJSONExport of a project calculated with the drag /
// negative float / super and flex options). Used by test-spider-floats.mjs; never copies or names a client file.
//
//   scoreFloatSet(spj, { mode })   mode 'cpm'      the CPM of the export (networkFromSpider + solveTimeCpm)
//                                  mode 'levelled' a resource-constrained export: the DATES are the ones Spider exported (levelled start / finish and the
//                                                  late dates of its network), the resource dependencies join the logic as FS links, and the float
//                                                  set is evaluated on them: an independent check of the rules on schedules the CPM does not produce
//                                                  (genDeps: the file exports none, use those our levelling generates when it reproduces the file's dates)
//   -> { ok, n, cnt: { name: [matching, total] }, miss: [..], finish }
//
// A family is scored only when the file carries it (super / flex: FinSuperAlap, negative floats, calendar days, critical type); an absent
// exported value counts as 0, which is how Spider writes a zero. Tolerances: 0.05 h, 0.01 day, 1 s for dates; exact for day counts.
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { solveSpiderRsc, readSpiderResourceModel, PRIORITY_FIELDS } from '../src/analysis/parity/spiderRsc.js';
import { spiderFloatSet,spiderExportFields, spiderSummary, wbsSummaries } from '../src/analysis/parity/spiderFloats.js';
import { parseSpiderDate, spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';

const TOL_H = 0.05, TOL_D = 0.01;
const val = (a, k) => (a[k] === undefined || a[k] === null || a[k] === '' ? 0 : +a[k]);
const has = (a, k) => a[k] !== undefined && a[k] !== null && a[k] !== '';
const ms = (s) => { const d = parseSpiderDate(s); return d ? d.getTime() : null; };
const iso = (v) => (v == null ? 'null' : new Date(v).toISOString().slice(0, 16).replace('T', ' '));

const H_FIELDS = ['Reserv', 'ReservFinH', 'f_ReservNegFinH', 'f_ReservNegStartH', 'f_FreeReservH'];
const SUPER_H = ['ReservSuperH', 'f_ReservSuperNegH', 'f_FlexFinH', 'f_FlexStartH'];
const D_FIELDS = { Reserv: 'ReservD', ReservFinH: 'ReservFinD', ReservSuperH: 'ReservSuperD', f_ReservSuperNegH: 'f_ReservSuperNegD', f_FreeReservH: 'f_FreeReservD', f_FlexFinH: 'f_FlexFinD', f_FlexStartH: 'f_FlexStartD' };

export function scoreFloatSet(spj, { mode = 'cpm', genDeps = false } = {}) {
  const net = NW.networkFromSpider(spj, { unit: 1000 });
  const act = new Map(spj.activities.map(a => [String(a.Code), a]));
  const miss = [], cnt = {};
  const tally = (name, good, why) => { const c = (cnt[name] = cnt[name] || [0, 0]); c[1]++; if (good) c[0]++; else if (miss.length < 400) miss.push(`${name}: ${why}`); };
  let rows, base, ok = true, finish = null;
  if (mode === 'levelled') {
    const ix = {}; net.tasks.forEach((t, i) => { ix[t.code] = i; });
    let nDep = 0;
    for (const l of spj.links || []) {
      if (String(l.f_ResourLink) !== 'Yes') continue;
      const a = ix[String(l.PredCode)], b = ix[String(l.SuccCode)];
      if (a != null && b != null) { net.links.push({ from: a, to: b, type: 'FS', lag: 0, cal: net.options.projCal }); nDep++; }
    }
    // genDeps: an RSC export without the "with resource dependencies" option carries none, yet Spider's float set counts the resource that holds an activity
    // as a predecessor (Project 1_easy: activity 1 holds 3, so 1 has no super / flex reserve). Use the dependencies of OUR levelling, of a priority variant
    // that reproduces every levelled start and finish of the file (1 s). Opt-in per file (SPIDER_LEVELLED_GENDEP_KEYS): an Optimization Plus file can carry
    // dates our variant reproduces with other dependencies than Spider's (Thesis_ALICE_RSC_optimization plus_fix: 46/46 without, 44/46 with).
    if (!nDep && genDeps) {
      const model = readSpiderResourceModel(spj);
      const same = (res) => net.tasks.every((t, i) => { const a = act.get(t.code), s = ms(a.AsapStart || a.Start), f = ms(a.AsapFin || a.Fin); return s == null || f == null || (Math.abs(res.S[i] - s) <= 1000 && Math.abs(res.F[i] - f) <= 1000); });
      const variants = PRIORITY_FIELDS.filter(f => !/^exported/.test(f)).flatMap(field => ['asc', 'desc'].map(direction => ({ field, direction })));
      let gen = null;
      for (const v of variants) { const g = solveSpiderRsc(net, model, v); if (g.ok && same(g)) { gen = g; break; } }
      if (gen) for (const l of gen.links) net.links.push({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal });
      delete net._prep;
    }
    const n = net.tasks.length, ES = [], EF = [], LS = [], LF = [];
    net.tasks.forEach((t, i) => { const a = act.get(t.code); ES[i] = ms(a.AsapStart || a.Start); EF[i] = ms(a.AsapFin || a.Fin); LS[i] = ms(a.AlapStart); LF[i] = ms(a.AlapFin); });
    finish = Math.max(...EF.filter((v, i) => v != null && net.tasks[i].type !== 'hammock'));
    base = { ES, EF, LS, LF, finish };
    rows = spiderFloatSet(net, base).rows;
  } else {
    const res = solveTimeCpm(net);
    ok = res.ok;
    if (!ok) return { ok, n: 0, cnt, miss, finish: null };
    finish = res.finish; base = { ES: res.ES, EF: res.EF, LS: res.LS, LF: res.LF, finish };
    rows = res.floats;
  }
  const acts = [...act.values()];
  const fam = {
    super: acts.some(a => has(a, 'FinSuperAlap') || has(a, 'ReservSuperH')),
    neg: acts.some(a => has(a, 'f_ReservNegStartH')),
    days: acts.some(a => has(a, 'f_ReservNumDays')),
    type: acts.some(a => has(a, 'f_CritType')),
  };
  let n = 0;
  net.tasks.forEach((t, i) => {
    const a = act.get(t.code), r = rows[i]; if (!r) return;
    n++;
    const x = spiderExportFields(r);
    const hs = [...(mode === 'levelled' ? [] : H_FIELDS.filter(k => fam.neg || !/^f_ReservNeg/.test(k))), ...(fam.super ? SUPER_H : [])];
    if (mode === 'levelled') hs.push('Reserv', 'f_FreeReservH'); // total and free float on the levelled dates
    for (const k of hs) {
      const got = x[k], exp = val(a, k);
      tally(k, Math.abs(got - exp) <= TOL_H, `${t.code} ${got.toFixed(3)} vs ${exp}`);
      const dk = D_FIELDS[k];
      if (dk && !(exp !== 0 && !has(a, dk)) && mode !== 'levelled') tally(dk, Math.abs(x[dk] - val(a, dk)) <= TOL_D, `${t.code} ${x[dk].toFixed(4)} vs ${val(a, dk)}`);
    }
    if (mode !== 'levelled') {
      tally('critical', (x.f_Critical === '1') === (String(a.f_Critical) === '1'), `${t.code} ${x.f_Critical || '0'} vs ${a.f_Critical || '0'}`);
      if (fam.type) tally('critical type', (x.f_CritType || '') === String(a.f_CritType || ''), `${t.code} ${x.f_CritType || '-'} vs ${a.f_CritType || '-'}`);
      tally('NumDays', x.NumDays === val(a, 'NumDays'), `${t.code} ${x.NumDays} vs ${val(a, 'NumDays')}`);
      if (fam.days) {
        tally('f_ReservNumDays', x.f_ReservNumDays === val(a, 'f_ReservNumDays'), `${t.code} ${x.f_ReservNumDays} vs ${val(a, 'f_ReservNumDays')}`);
        tally('f_ReservFinNumDays', x.f_ReservFinNumDays === val(a, 'f_ReservFinNumDays'), `${t.code} ${x.f_ReservFinNumDays} vs ${val(a, 'f_ReservFinNumDays')}`);
      }
    }
  });
  // project (obsCont) and WBS nodes: duration = union of working time, days touched, reserve
  {
    const o = spj.obsCont && spj.obsCont[0], nodes = [];
    if (o && has(o, 'DurPlan')) nodes.push({ code: 'project', exp: o, sum: spiderSummary(net, base) });
    const struct = String((spj.wbs && spj.wbs[0] && spj.wbs[0].Code) || (spj.wbsCont && spj.wbsCont[0] && spj.wbsCont[0].StructCode) || '');
    for (const w of wbsSummaries(net, base, spj)) {
      const exp = (spj.wbsCont || []).find(r => String(r.Code) === w.code && String(r.StructCode) === struct);
      if (w.summary && exp && has(exp, 'DurPlan')) nodes.push({ code: w.code, exp, sum: w.summary });
    }
    for (const { code, exp, sum } of nodes) {
      tally('summary DurPlan', Math.abs(sum.durPlanH - val(exp, 'DurPlan')) <= TOL_H, `${code} ${sum.durPlanH.toFixed(3)} vs ${exp.DurPlan}`);
      tally('summary DurPlanD', Math.abs(sum.durPlanD - val(exp, 'DurPlanD')) <= TOL_D, `${code} ${sum.durPlanD.toFixed(4)} vs ${exp.DurPlanD}`);
      tally('summary NumDays', sum.numDays === val(exp, 'NumDays'), `${code} ${sum.numDays} vs ${exp.NumDays}`);
      if (sum.reservH != null) tally('summary Reserv', Math.abs(sum.reservH - val(exp, 'Reserv')) <= TOL_H, `${code} ${sum.reservH.toFixed(3)} vs ${val(exp, 'Reserv')}`);
    }
  }
  return { ok, n, cnt, miss, finish };
}

export function formatScore(r) {
  return `N=${r.n}  ` + Object.entries(r.cnt).map(([k, [g, t]]) => `${k} ${g}/${t}`).join('  ');
}

// the whole path the app takes: import -> reduced source on the project -> spiderAnalysis(project); must equal the full-file CPM float set,
// and the kept source must stay small. -> { same, n, kb, miss }
export function viaProject(spj) {
  const net = NW.networkFromSpider(spj, { unit: 1000 }), res = solveTimeCpm(net);
  const { project } = spiderToProject(spj);
  const a = spiderAnalysis(project);
  const miss = [];
  if (!a || !a.ok) return { same: false, n: 0, kb: 0, miss: ['spiderAnalysis returned ' + (a ? a.error : 'null')] };
  let n = 0;
  net.tasks.forEach((t, i) => {
    const r = a.byCode.get(t.code); if (!res.floats[i] || !r) return; n++;
    const f = res.floats[i];
    for (const k of ['tf', 'finFloat', 'free', 'flexStart', 'flexFin', 'super', 'superOwn', 'numDays', 'reservNumDays', 'reservFinNumDays']) if (r[k] !== f[k]) miss.push(`${t.code}.${k} ${r[k]} vs ${f[k]}`);
    if (r.ES !== res.ES[i] || r.EF !== res.EF[i] || r.LS !== res.LS[i] || r.LF !== res.LF[i]) miss.push(`${t.code} dates differ`);
  });
  const p = a.project, q = res.project;
  if (!q || Math.abs(p.durPlanH - q.durPlanH) > 1e-9) miss.push('project duration differs');
  return { same: !miss.length && n === res.floats.filter(Boolean).length, n, kb: Math.round(JSON.stringify(project.spiderSource).length / 1024), kbFull: Math.round(JSON.stringify(spj).length / 1024), miss };
}
