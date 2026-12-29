// SchedGen enrichment: a sparse project (a P6 or Excel activity list: names, durations, maybe logic) -> a PROPOSAL that fills what is missing
// with a reason per field: work type, quantity, crew (resources), cost, three-point estimate, the automation a detailed project carries (user
// fields, formulas, filters, scripts with triggers) and, flagged but not applied unless accepted one by one, the logic that looks missing.
// A field the project already has is never proposed. Pure; applying is enrich/apply.ts (the chat Accept, one undo step).
//
// Contract
//   enrichProposal(project, { library, industry, minConf = 0.45, progress = 0, seed = 1 }) ->
//     { ok, industry, rows: [{ id, name, field: 'type' | 'qty' | 'crew' | 'cost' | 'tp' | 'link', before, after, reason, apply }],
//       resources: [{ id, name, cap, rate }] (new ones), ext: { SG, F49, F108, F24, F71 }, flags: [text], versions: [] , summary }
import { TYPES, ROLES, MATERIALS, crewOf, matsOf, industryOf } from '../knowledge.ts';
import { classify } from '../learn/classify.ts';
import { typeView, succView } from '../learn/library.ts';
import { roleOf } from '../learn/features.ts';
import { automation } from '../generate/rules.ts';
import { progressVersions } from '../generate/progress.ts';
import { rngOf } from '../rng.ts';
import type { EnrichmentProposal, EnrichmentRow } from './apply.ts';
import { wasmSchedgenEnrichMissingLinks } from '../../engine/analysisWasmBridge.ts';

export interface EnrichOptions {
  library?: any;
  industry?: string | null;
  minConf?: number;
  progress?: number;
  seed?: number;
}

const volOf = (a: any, sg: any): number | null => (a.volume != null ? a.volume : a.spider && a.spider.volPlan != null ? a.spider.volPlan : sg && sg.qty != null ? sg.qty : null);

export function enrichProposal(project: any, { library, industry = null, minConf = 0.45, progress = 0, seed = 1 }: EnrichOptions = {} as EnrichOptions): EnrichmentProposal {
  const acts: any[] = project.activities || [], sgOld: Record<string, any> = (project.ext && project.ext.SG && project.ext.SG.acts) || {};
  const ind = industry || industryOf((project.name || '') + ' ' + acts.slice(0, 80).map(a => a.name).join(' '));
  const hours = 8, rows: EnrichmentRow[] = [], newRes: Array<{ id: string; name: string; cap: number; rate: number; kind?: string }> = [], sgActs: Record<string, any> = {}, flags: string[] = [];
  const resByRole = new Map<string, string>();
  for (const r of project.resources || []) { const k = roleOf(r.name || r.id); if (k !== 'OTH' && !resByRole.has(k)) resByRole.set(k, r.id); }
  const ids = new Set<string>((project.resources || []).map((r: any) => r.id));
  const resFor = (role: string): string => {
    if (resByRole.has(role)) return resByRole.get(role)!;
    let id = 'SG_' + role; while (ids.has(id)) id += '_';
    ids.add(id); resByRole.set(role, id); newRes.push({ id, name: ROLES[role][0], cap: 1, rate: Math.round(ROLES[role][2] * hours), kind: ROLES[role][1] });
    return id;
  };
  const rateOf = (rid: string): number => { const r = (project.resources || []).find((x: any) => x.id === rid) || newRes.find(x => x.id === rid); return r ? r.rate || 0 : 0; };
  const typeOf = new Map<string, string>();
  for (const a of acts) {
    if (!(a.dur > 0)) continue;
    const c = classify(library.cls, a.name, a.dur), T = c.type ? TYPES[c.type] : null;
    if (!T || !c.type || c.conf < minConf) { if (a.name) flags.push(`${a.id}: no work type is clear from the name (best guess ${c.type || 'none'}, confidence ${c.conf}); nothing proposed`); continue; }
    typeOf.set(a.id, c.type);
    const v = typeView(library, ind, c.type), x: Record<string, any> = { type: c.type, cc: T.cc };
    const why = (what: string): string => `${what} for "${T.n}" (${v && v.n >= 3 ? 'learned from ' + v.n + ' activities' : 'seed knowledge'}); classified at confidence ${c.conf}`;
    if (!(sgOld[a.id] && sgOld[a.id].type)) rows.push({ id: a.id, name: a.name, field: 'type', before: null, after: c.type, reason: why('work type'), apply: true });
    let qty = volOf(a, sgOld[a.id]);
    if (qty == null && T.p > 0) {
      const prod = (v && v.n >= 3 && v.prod[T.u]) || T.p; qty = Math.round(prod * a.dur * 100) / 100;
      rows.push({ id: a.id, name: a.name, field: 'qty', before: null, after: { qty, unit: T.u }, reason: why(`${a.dur} working days x ${Math.round(prod * 100) / 100} ${T.u} per day`), apply: true });
    }
    x.qty = qty; x.unit = T.u;
    let req: Record<string, number> = a.req || {};
    if (!Object.values(req).some(n => n > 0)) {
      const base = v && v.n >= 3 && Object.keys(v.crew).some(r => ROLES[r]) ? Object.fromEntries(Object.entries(v.crew).filter(([r]) => ROLES[r])) : crewOf(T.c);
      req = Object.fromEntries(Object.entries(base).map(([r, n]) => [resFor(r), n as number]));
      rows.push({ id: a.id, name: a.name, field: 'crew', before: {}, after: req, reason: why('typical crew'), apply: true });
    }
    const costRes = Object.entries(req).reduce((s, [r, n]) => s + n * rateOf(r) * a.dur, 0), mats: Record<string, number> = {};
    let costMat = 0;
    if (qty != null) for (const [m, per] of Object.entries(matsOf(T.m))) { mats[m] = Math.round(per * qty * 100) / 100; costMat += mats[m] * MATERIALS[m][2]; }
    x.cost = Math.round(costRes + costMat); x.costRes = Math.round(costRes); x.costMat = Math.round(costMat); x.mats = mats;
    if (!(sgOld[a.id] && sgOld[a.id].cost != null)) rows.push({ id: a.id, name: a.name, field: 'cost', before: null, after: x.cost, reason: why('crew day rates x duration + materials x unit price'), apply: true });
    const [ro, rp] = v && v.tp && v.n >= 3 ? v.tp : T.tp, o = Math.max(1, Math.min(a.dur, Math.round(a.dur * ro))), p = Math.max(a.dur, Math.round(a.dur * rp));
    x.tp = { o, ml: a.dur, p, e: Math.round((o + 4 * a.dur + p) / 6) };
    if (!(sgOld[a.id] && sgOld[a.id].tp)) rows.push({ id: a.id, name: a.name, field: 'tp', before: null, after: x.tp, reason: why(`three-point range (x${Math.round(ro * 100) / 100} / x${Math.round(rp * 100) / 100})`), apply: true });
    sgActs[a.id] = x;
  }
  // missing logic: flagged with a suggestion, never applied silently
  const hasSucc = new Set<string>(acts.flatMap(a => (a.preds || []).map((p: any) => p.id)));
  const typeKeys = [...new Set(typeOf.values())];
  const typeIdx = new Map(typeKeys.map((k, idx) => [k, idx]));
  const nTypes = typeKeys.length;
  let wLinks: Int32Array | null = null;
  if (acts.length > 1 && nTypes > 0) {
    const hasPred = new Uint8Array(acts.length);
    const actType = new Int32Array(acts.length);
    for (let i = 0; i < acts.length; i++) {
      hasPred[i] = (acts[i].preds || []).length ? 1 : 0;
      const t = typeOf.get(acts[i].id);
      actType[i] = t != null ? (typeIdx.get(t) ?? -1) : -1;
    }
    const mat = new Uint32Array(nTypes * nTypes);
    for (let b = 0; b < nTypes; b++) {
      for (let a = 0; a < nTypes; a++) {
        const sv = succView(library, ind, typeKeys[b], typeKeys[a]);
        mat[b * nTypes + a] = sv ? sv.n : 0;
      }
    }
    wLinks = wasmSchedgenEnrichMissingLinks(hasPred, actType, nTypes, mat);
  }
  acts.forEach((a, i) => {
    if (i === 0 || (a.preds || []).length) return;
    let best: any = null, bn = 0;
    if (wLinks) {
      const bj = wLinks[i * 2];
      bn = wLinks[i * 2 + 1];
      if (bj >= 0) best = acts[bj];
    } else {
      const ta = typeOf.get(a.id);
      for (let j = 0; j < i; j++) { const tb = typeOf.get(acts[j].id), sv = tb && ta && succView(library, ind, tb, ta); if (sv && sv.n > bn) { bn = sv.n; best = acts[j]; } }
    }
    rows.push({ id: a.id, name: a.name, field: 'link', before: null, after: best ? { id: best.id, type: 'FS', lag: 0 } : null, reason: best ? `no predecessor; ${best.id} "${best.name}" -> this is the usual order (${bn} times in the corpus). Not applied unless you tick it.` : 'no predecessor and no learned order fits; add one by hand', apply: false });
  });
  for (const a of acts.slice(0, -1)) if (!hasSucc.has(a.id)) flags.push(`${a.id}: no successor (open end)`);
  const sg = { acts: sgActs, industry: ind, enriched: true }, auto = automation({ ...project, resources: [...(project.resources || []), ...newRes] }, { acts: sgActs, zones: null }, { lib: library });
  const out: EnrichmentProposal = { ok: true, industry: ind, rows, resources: newRes, ext: { SG: sg, F49: auto.F49, F108: auto.F108, F24: auto.F24, F71: auto.F71 }, flags, versions: [] };
  if (progress > 0 && project.calendars) {
    const meta = Object.fromEntries(Object.entries(sgActs).map(([k, v]) => [k, { type: v.type }]));
    out.versions = progressVersions(project, meta, { count: progress, rng: rngOf(seed) }).map(v => ({ no: v.no, dataDate: v.dataDate, done: v.done, active: v.active }));
  }
  const n = (f: string): number => rows.filter(r => r.field === f).length;
  out.summary = `${n('type')} work types, ${n('qty')} quantities, ${n('crew')} crews (${newRes.length} new resources), ${n('cost')} costs, ${n('tp')} three-point ranges, ${auto.F49.fields.length} user fields, ${auto.F108.rows.length} formulas, ${auto.F24.saved.length} filters, ${auto.F71.scripts.length} scripts; ${n('link')} missing links flagged`;
  return out;
}
