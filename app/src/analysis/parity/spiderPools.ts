// Skill pools for the Spider leveller (spiderRsc.js readSpiderResourceModel).
// Spider: "Skill priority order: the resource's priority within the skill -> an additional field -> the cheaper resource/assignment"; "Try alternates: other skill
// members by priority". The additional field is applied where the pool is written (crews.js setSkillOrder rewrites ContentCodes in that order), so here: Prior, then cost, then file order.
// ASSUMED: a member without Prior ranks after those with one and keeps the file order (crews.js writes the pick order, cost included); "cheaper" = the sum of the hourly rates (resourcesCosts.Hour) of the resource; no rate = no preference.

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
  const rate = new Map<string, number>();
  for (const r of sp.resourcesCosts || []) { const h = num(r.Hour); if (h != null) rate.set(String(r.ResCode), (rate.get(String(r.ResCode)) || 0) + h); }
  return rate;
}

// items [{ code, prior? }] (file order) -> codes in pick order: Prior ascending (blank last), cheaper first, file order
export function orderPoolMembers(items: PoolMemberItem[], rates: Map<string, number>): string[] {
  const at = (x: PoolMemberItem): number => (x.prior == null ? Infinity : x.prior);
  const rt = (x: PoolMemberItem): number => (x.prior != null && rates.has(x.code) ? rates.get(x.code)! : Infinity);
  return items.map((x, i) => ({ x, i })).sort((a, b) => at(a.x) - at(b.x) || rt(a.x) - rt(b.x) || a.i - b.i).map(o => o.x.code);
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
