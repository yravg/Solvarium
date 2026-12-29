// SchedGen realism score: how close a generated project is to the corpus the library learned, plus the checks every output must pass. Pure.
// Each metric scores 0..1 (a Gaussian of its distance to the corpus mean in corpus standard deviations, floored so a tiny corpus is not
// over-strict); the score is their weighted mean x 100. Metrics with no corpus reference are reported and left out of the score.
//
// Contract
//   realism(gen, { lib, spider, mc }) -> {   gen: a generate() result, or { project, spec: { industry }, versions: [] } for any project score, metrics: [{ key, label, value, ref, score, weight }], dcma: { score, failing: [no] },
//     coverage: { have, richest, missing: [key] }, rules: { formulas: [ok, n], filters: [ok, n], scripts: [ok, n] }, risk: { p50, p80, opt, pes, inRange } }
//   ruleChecks(project, cpm)          -> the rules part alone (user-field formulas, formula table, saved filters, scripts through the app's evaluators)
//   coverageOf(spider, lib)           -> { have, richest, missing } non-empty tables of the file against the richest corpus project (counts only)
import { solveCPM } from '../../engine/engine.js';
import { engineApi } from '../../engine/engineApi.js';
import { wasmSchedgenRealismDurFit } from '../../engine/analysisWasmBridge.ts';
import { runHealth, dcmaHealthScore } from '../../agent/dcma.js';
import { DEFAULT_SCHEME } from '../../analysis/quality/metrics.js';
import { computeTable } from '../../workspace/logic/userFields.js';
import { preview as formulaPreview } from '../../workspace/logic/formulaTable.js';
import { evalFilter } from '../../workspace/logic/filterBuilder.js';
import { bestEffort } from '../../util/safe.ts';
import { scriptModel } from '../../workspace/logic/scriptRun.ts';
import { typeView, netView, spiderView } from '../learn/library.ts';
import { extractFeatures } from '../learn/features.ts';

export interface RealismMetric {
  key: string;
  label: string;
  value: number | null;
  ref: number | null;
  score: number | null;
  weight: number;
}

export interface RuleChecksResult {
  formulas: [number, number];
  filters: [number, number];
  scripts: [number, number];
}

export interface CoverageResult {
  have: number;
  richest: number;
  missing: string[];
}

export interface RealismResult {
  score: number | null;
  metrics: RealismMetric[];
  dcma: { score: number | null; failing: Array<number | string> };
  coverage: CoverageResult;
  rules: RuleChecksResult;
  risk: { p50: number; p80: number; opt: number; pes: number; inRange: boolean } | null;
}

const gauss = (x: number, mean: number, sd: number | null | undefined, floor: number): number => Math.exp(-(((x - mean) / Math.max(sd || 0, floor)) ** 2) / 2);
const r3 = (x: number | null | undefined): number | null => (x != null && Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);

export function ruleChecks(project: any, cpm: any): RuleChecksResult {
  const ctx = { cpm }, t = computeTable(project, ctx), fields = ((project.ext || {}).F49 || {}).fields || [];
  let fOk = 0, fN = 0;
  for (const d of fields.filter((f: any) => f.byFormula)) { fN++; if (![...t.values.values()].some((row: any) => row[d.code] instanceof Error)) fOk++; }
  for (const r of (((project.ext || {}).F108 || {}).rows || [])) { fN++; const pv = formulaPreview(project, r.formula, { ctx }); if (pv.ok && !pv.rows.some((x: any) => x.error)) fOk++; }
  let lOk = 0, lN = 0;
  for (const s of (((project.ext || {}).F24 || {}).saved || [])) { lN++; try { const r = evalFilter(project, s.def, ctx); if (r && r.count >= 0) lOk++; } catch (e) { bestEffort('schedgen realism: a saved filter that does not evaluate counts as a failure')(e); } }
  let sOk = 0, sN = 0;
  for (const s of (((project.ext || {}).F71 || {}).scripts || [])) { sN++; const m = scriptModel(s.text); if (!m.problems.length && !m.stops.length && !m.parseErrors && m.count > 0) sOk++; }
  return { formulas: [fOk, fN], filters: [lOk, lN], scripts: [sOk, sN] };
}

export function coverageOf(spider: Record<string, any> | null | undefined, lib: any): CoverageResult {
  const sv = spiderView(lib), corpus = Object.entries(sv.tables || {}).filter(([, t]: [string, any]) => t.n > 0).map(([k]) => k);
  const have = spider ? Object.entries(spider).filter(([, v]) => Array.isArray(v) && v.length).map(([k]) => k) : [];
  return { have: have.length, richest: sv.richest || corpus.length, missing: corpus.filter(k => !have.includes(k)).sort() };
}

export function computeRealismDurFit(
  acts: Array<{ type: string; dur: number }>,
  lib: any,
  ind: string,
): number | null {
  if (engineApi.enabled() && acts.length > 0) {
    const typeList: string[] = [];
    const typeIdMap = new Map<string, number>();
    const refDursArr: number[] = [];
    const refSigsArr: number[] = [];
    const refNsArr: number[] = [];

    const n = acts.length;
    const typeIds = new Int32Array(n);
    const durs = new Float64Array(n);
    let valid = 0;

    for (let i = 0; i < n; i++) {
      const a = acts[i];
      if (!a.type || a.type === 'MS' || a.type === 'UNK' || !(a.dur > 0)) continue;
      let tid = typeIdMap.get(a.type);
      if (tid === undefined) {
        tid = typeList.length;
        typeList.push(a.type);
        typeIdMap.set(a.type, tid);
        const v = typeView(lib, ind, a.type);
        refDursArr.push(v && v.dur ? v.dur : 0);
        refSigsArr.push(v && v.durSig != null ? v.durSig : 0);
        refNsArr.push(v ? v.n : 0);
      }
      typeIds[valid] = tid;
      durs[valid] = a.dur;
      valid++;
    }
    if (!valid || !typeList.length) return null;

    const wRes = wasmSchedgenRealismDurFit(
      typeIds.subarray(0, valid),
      durs.subarray(0, valid),
      Float64Array.from(refDursArr),
      Float64Array.from(refSigsArr),
      Int32Array.from(refNsArr),
    );
    if (wRes) return Number.isNaN(wRes[0]) ? null : wRes[0];
  }

  const byType: Record<string, number[]> = {};
  for (const a of acts) if (a.type && a.type !== 'MS' && a.type !== 'UNK' && a.dur > 0) (byType[a.type] ||= []).push(a.dur);
  let ds = 0, dw = 0;
  for (const [t, ds0] of Object.entries(byType)) {
    const v = typeView(lib, ind, t); if (!v || !v.dur || v.n < 2) continue;
    const med = [...ds0].sort((a, b) => a - b)[ds0.length >> 1];
    ds += gauss(Math.log(med), Math.log(v.dur), v.durSig, 0.35) * ds0.length; dw += ds0.length;
  }
  return dw ? ds / dw : null;
}

export function realism(gen: any, { lib, spider = null, mc = null }: { lib: any; spider?: Record<string, any> | null; mc?: any } = {} as any): RealismResult {
  const p = gen.project, cpm = solveCPM(p), ind = gen.spec.industry, metrics: RealismMetric[] = [];
  const add = (key: string, label: string, value: number | null, ref: number | null | undefined, score: number | null, weight: number): void => {
    metrics.push({ key, label, value: r3(value), ref: ref == null ? null : r3(ref), score: score == null ? null : r3(score), weight });
  };
  // durations per work type against the learned lognormal (types read by the library's classifier, so any project can be scored)
  const f = extractFeatures({ project: p, cls: lib.cls, industry: ind }), nv = netView(lib, ind);
  const durFit = computeRealismDurFit(f.acts, lib, ind);
  add('durFit', 'Durations per work type vs corpus', durFit, null, durFit, 3);
  // network shape
  const NET: [string, string, number][] = [['linksPerAct', 'Links per activity', 0.35], ['fsShare', 'Finish-to-start share', 0.05], ['lagShare', 'Links with a lag', 0.04], ['critShare', 'Critical share', 0.12], ['floatRatio', 'Median float / duration', 0.06], ['smooth', 'Resource curve roughness', 0.25]];
  for (const [k, label, floor] of NET) { const x = (f.net as Record<string, any>)[k], ref = nv[k]; add(k, label, x, ref && ref.mean, ref && ref.n >= 2 && ref.mean != null && Number.isFinite(x) ? gauss(x, ref.mean, ref.sd, floor) : null, 1); }
  // DCMA on the plan
  const health = runHealth(p, cpm, DEFAULT_SCHEME), dscore = dcmaHealthScore(health);
  add('dcma', 'DCMA 14 health (plan)', dscore, 100, dscore != null ? dscore / 100 : null, 3);
  // progress: data dates increase, actuals only before the data date, the done share rises
  const vs = gen.versions || [];
  let okP = vs.length > 0, last = -1, lastDone = -1;
  for (const v of vs) {
    if (!(v.dataDate > last)) okP = false;
    if (v.done < lastDone) okP = false;
    for (const a of v.project.activities) { if (a.actStart != null && a.actStart >= v.dataDate && a.dur > 0) okP = false; if (a.actFinish != null && a.actFinish > v.dataDate) okP = false; }
    last = v.dataDate; lastDone = v.done;
  }
  add('progress', 'Progress history consistent', okP ? 1 : 0, 1, vs.length ? (okP ? 1 : 0) : null, 2);
  // tables
  const cov = coverageOf(spider, lib);
  add('tables', 'Spider tables filled vs richest corpus project', cov.have, cov.richest, cov.richest ? Math.min(1, cov.have / cov.richest) : null, 2);
  // rules
  const rules = ruleChecks(p, cpm), rt = rules.formulas[1] + rules.filters[1] + rules.scripts[1], ro = rules.formulas[0] + rules.filters[0] + rules.scripts[0];
  add('rules', 'Formulas, filters and scripts that run', ro, rt, rt ? ro / rt : null, 2);
  // risk
  let risk: RealismResult['risk'] = null;
  if (mc && mc.pct && gen.scenarios) {
    const opt = solveCPM(gen.scenarios.opt).makespan, pes = solveCPM(gen.scenarios.pes).makespan;
    risk = { p50: mc.pct[50], p80: mc.pct[80], opt, pes, inRange: mc.pct[50] >= opt && mc.pct[50] <= pes };
    add('risk', 'Monte Carlo P50 between optimistic and pessimistic', risk.inRange ? 1 : 0, 1, risk.inRange ? 1 : 0, 1);
  }
  const scored = metrics.filter(m => m.score != null), W = scored.reduce((s, m) => s + m.weight, 0);
  return { score: W ? Math.round((100 * scored.reduce((s, m) => s + (m.score as number) * m.weight, 0)) / W) : null, metrics, dcma: { score: dscore, failing: health.filter((h: any) => h.status === 'fail').map((h: any) => h.no ?? h.code) }, coverage: cov, rules, risk };
}
