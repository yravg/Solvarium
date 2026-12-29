// Skill pools for the Spider leveller (spiderRsc.js readSpiderResourceModel).
// Spider: "Skill priority order: the resource's priority within the skill -> an additional field -> the cheaper resource/assignment"; "Try alternates: other skill
// members by priority". The additional field is applied where the pool is written (crews.js setSkillOrder rewrites ContentCodes in that order), so here: Prior, then cost, then file order.
// ASSUMED: a member without Prior ranks after those with one and keeps the file order (crews.js writes the pick order, cost included); "cheaper" = the sum of the hourly rates (resourcesCosts.Hour) of the resource; no rate = no preference.

import {
  requireAnalysisWasm,
  wasmParitySpiderPoolOrder,
  wasmParitySpiderResRates,
} from '../../engine/analysisWasmBridge.ts';

export interface SpiderResourceCostRow {
  ResCode: unknown;
  Hour?: unknown;
}

export interface SpiderSkillAssignRow {
  OperCode: unknown;
  ResMultCode?: unknown;
  [key: string]: unknown;
}

export interface SpiderPoolSource {
  resourcesCosts?: SpiderResourceCostRow[];
  assignsResourcesSkills?: SpiderSkillAssignRow[];
}

export interface PoolMemberItem {
  code: string;
  prior?: number | null;
}

const num = (v: unknown): number | null => { const n = parseFloat(String(v)); return Number.isFinite(n) ? n : null; };

// resource code -> hourly rate (sum of the Hour of its cost components), only for resources that carry one
export function resourceRates(sp: SpiderPoolSource): Map<string, number> {
  const rows = sp.resourcesCosts || [];
  const rate = new Map<string, number>();
  if (rows.length === 0) return rate;
  const keys: string[] = [];
  const kIdx = new Map<string, number>();
  const rIds = new Uint32Array(rows.length);
  const rHrs = new Float64Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const k = String(rows[i].ResCode);
    let id = kIdx.get(k);
    if (id === undefined) { id = keys.length; kIdx.set(k, id); keys.push(k); }
    rIds[i] = id;
    const h = num(rows[i].Hour);
    rHrs[i] = h == null ? NaN : h;
  }
  const w = requireAnalysisWasm('resourceRates', wasmParitySpiderResRates(keys.length, rIds, rHrs), new Float64Array(0));
  for (let i = 0; i < keys.length; i++) if (!Number.isNaN(w[i])) rate.set(keys[i], w[i]);
  return rate;
}

// items [{ code, prior? }] (file order) -> codes in pick order: Prior ascending (blank last), cheaper first, file order
export function orderPoolMembers(items: PoolMemberItem[], rates: Map<string, number>): string[] {
  if (items.length === 0) return [];
  const priors = new Float64Array(items.length);
  const rts = new Float64Array(items.length);
  for (let i = 0; i < items.length; i++) {
    const p = items[i].prior;
    priors[i] = p == null ? NaN : p;
    rts[i] = p != null && rates.has(items[i].code) ? rates.get(items[i].code)! : NaN;
  }
  const ord = requireAnalysisWasm('orderPoolMembers', wasmParitySpiderPoolOrder(priors, rts), new Uint32Array(0));
  return Array.from(ord, (idx) => items[idx].code);
}

// activity code -> [{ skill, number, load }]: the skills assigned straight to an activity (assignrespool). A row with ResMultCode is what a crew that contains the skill
// produced; the crew expansion already books it.
export function directSkillAssigns(sp: SpiderPoolSource): Map<string, SpiderSkillAssignRow[]> {
  const out = new Map<string, SpiderSkillAssignRow[]>();
  for (const r of sp.assignsResourcesSkills || []) {
    if (r.ResMultCode !== undefined && String(r.ResMultCode).trim() !== '') continue;
    const k = String(r.OperCode); if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(r);
  }
  return out;
}
