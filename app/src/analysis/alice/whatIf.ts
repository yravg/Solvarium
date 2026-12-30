// ALICE What If (G25) and the solution card (G12), docs/roadmap/alice-parity.md (Production rates video, Intelligent Sequencing p3).
// A scenario sets LABOR / EQUIPMENT counts (caps by resource id), MATERIALS stock (reusable qty by name), RATES (production rate values by
// name: the schedule is rebuilt from the recipes, so every duration formula that reads pr.<rate> moves), or Saturate all resources (each cap
// = the sum of every activity's demand, except locked ids, which keep the cap they have). Scored with AIRL: finish in working days and cost = direct
// (unit-days in use x rate) + engine.computeCosts total (time cost, idle, penalty), the same split as the cost report.
import { airl, makeOrder, computeCosts } from '../../engine/engine.js';
import { costReport } from './costReport.ts';
import { rebuild } from './recipeEdit.ts';
import { resolveStock } from './materials.ts';
import { slug } from './recipeMatrix.ts';
import { saturateCaps } from '../saturateLock.ts';
import { requireAnalysisWasm, wasmAliceWhatifCapValidate, wasmAliceWhatifCompareBatch } from '../../engine/analysisWasmBridge.ts';

const r2 = (x: any = undefined) => Math.round(x * 100) / 100;

/** -> { ok, finish, cost, direct, idle, res } of one project (LST order, levelled). */
export function evaluate(project: any = undefined): any {
  const res: any = airl(project, makeOrder(project, 'LST'));
  if (!res.ok) return { ok: false };
  const rep = costReport(project, res), e = computeCosts(project, res);
  return { ok: true, finish: res.makespanWd, cost: r2(rep.total.direct + e.total), direct: r2(rep.total.direct), idle: r2(rep.total.idle), res };
}

/** levers: { caps: { resId: n }, materials: { name: qty }, rates: { name: value }, saturate, locked: [resId] } -> { ok, project, finish, cost, ..., warnings } */
export function whatIf(project: any = undefined, levers: any = {}) {
  const warnings: any[] = [];
  let p = project;
  const rates = (Object.entries(levers.rates || {}) as [string, any][]);
  if (rates.length) {
    const model = p.alice && p.alice.model;
    if (!model) warnings.push('production rates need a schedule opened from a Recipe Matrix');
    else {
      const known = new Set(model.pool.rateList.map((r: any = undefined) => r.name));
      for (const [name] of rates) if (!known.has(name)) warnings.push(`no production rate named ${name}`);
      const rateList = model.pool.rateList.map((r: any = undefined) => (levers.rates[r.name] != null && Number.isFinite(+levers.rates[r.name]) ? { ...r, value: +levers.rates[r.name] } : r));
      p = rebuild(p, { ...model, pool: { ...model.pool, rateList, rates: Object.fromEntries(rateList.map((r: any = undefined) => [slug(r.name), r.value])) } }).project;
    }
  }
  const mats = (Object.entries(levers.materials || {}) as [string, any][]);
  if (mats.length) {
    const have = new Set(((p.alice && p.alice.materials) || []).map((m: any = undefined) => m.name));
    for (const [name] of mats) if (!have.has(name)) warnings.push(`no material named ${name}`);
    p = { ...p, alice: { ...p.alice, materials: (p.alice.materials || []).map((m: any = undefined) => (levers.materials[m.name] != null ? { ...m, qty: Math.max(0, +levers.materials[m.name] || 0) } : m)) } };
  }
  const caps: Record<string, any> = {};
  const capEntries = (Object.entries(levers.caps || {}) as [string, any][]);
  const wVal = capEntries.length
    ? requireAnalysisWasm(
        'whatIf',
        wasmAliceWhatifCapValidate(
          new Uint8Array(capEntries.map(([id]) => (p.resources.some((r: any = undefined) => r.id === id) ? 1 : 0))),
          new Float64Array(capEntries.map(([, v]) => +v)),
        ),
        new Int32Array(capEntries.length),
      )
    : null;
  for (let i = 0; i < capEntries.length; i++) {
    const [id, v] = capEntries[i];
    const code = wVal![i];
    if (code === 1) warnings.push(`no resource ${id}`);
    else if (code === 2) warnings.push(`${id}: ${v} is not a whole count of 1 or more`);
    else caps[id] = +v;
  }
  if (levers.saturate) { const sat = saturateCaps(p.resources, p.activities, levers.locked, caps); Object.assign(caps, sat.caps); warnings.push(...sat.warnings); }
  p = { ...p, resources: p.resources.map((r: any = undefined) => (caps[r.id] != null ? { ...r, cap: caps[r.id] } : r)) };
  if ((p.alice && p.alice.materials || []).some((m: any = undefined) => /^reusable$/i.test(m.type || ''))) { const s = resolveStock(p); if (s.ok) p = s.project; else warnings.push('material stock: ' + s.why); }
  return { ...evaluate(p), project: p, warnings };
}

/** the card deltas of a scenario against the base: days and cost (negative = sooner / cheaper). */
export const compare = (base: any = undefined, s: any = undefined) => {
  const w = requireAnalysisWasm('compare', wasmAliceWhatifCompareBatch(base.finish, base.cost, new Float64Array([s.finish]), new Float64Array([s.cost])), new Float64Array(2));
  return { days: w[0], cost: w[1] };
};
