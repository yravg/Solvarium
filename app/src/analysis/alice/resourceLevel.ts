// Resource tagging level (ALICE R-12, G38). How well one schedule is resource-loaded.
//
// resourceLevel(project) -> { level: 'L1'|'L2'|'L3'|'L4', counts: { L1, L2, L3, L4 }, hint, activities: [{ id, level }] }
//   hint is the level code. The screen turns it into the one line that says how to reach the next level.
//   The schedule level is the weakest counted activity. An empty schedule (nothing counted) is L1.
//
// Counted activity: dur > 0. ASSUMED: a zero-duration activity is a milestone and is not resource-loaded work.
//
// One assignment: a row of a.asg with a resource and (unitsPerDay > 0 or budgeted > 0), when a.asg names any
// resource; otherwise a positive a.req entry. ASSUMED: when the assignment grid has rows, a.req is only the
// engine sum and is not a second set of assignments.
//
// Placeholder: resource.placeholder === true, or the resource's name or id, as a whole word in lower case, is
// one of labor, labour, crew, trade, resource, placeholder, generic, tbd, unassigned.
// ASSUMED: ALICE does not publish this list. "Concrete crew" is not a placeholder; the word must be the whole name.
//
// Trade: not a placeholder, and (resource.trade is non-empty, or kind is crew or equipment, or type is
// RT_Labor / RT_Equip / RT_Nonlabor, or role is set).
// ASSUMED: equipment counts as a trade-level assignment. A resource that is neither a placeholder nor a trade
// (an id with no type) is treated as a placeholder stand-in.
//
// WBS-level: L3, not a separate code. ASSUMED: a named trade on an activity is L3, including when every
// counted activity in the same wbs carries that same single trade (the package is loaded once).
//
// Budgeted labour units: assignment.budgeted is a finite number > 0. ASSUMED: a.req units are a crew count,
// not budgeted labour; L4 needs the assignment grid's budgeted field. L4 also needs at least one trade, so a
// placeholder with a budget is L3 (units recorded, resource still not detailed).
//
// Level of one activity:
//   L1  no assignments
//   L2  exactly one assignment, no budgeted units, and the resource is not a trade
//   L4  every assignment has budgeted units, and at least one resource is a trade
//   L3  every other loaded activity (a trade, several resources, or budgeted units on a placeholder)

import { wasmAliceResourceLevel } from '../../engine/analysisWasmBridge.ts';

export type ResourceTagLevel = 'L1' | 'L2' | 'L3' | 'L4';

export interface ResourceLevelResource {
  id: string;
  name?: string;
  placeholder?: boolean;
  trade?: string;
  kind?: string;
  type?: string;
  role?: string;
}

export interface ResourceLevelAssignment {
  rsrc?: string;
  unitsPerDay?: number | string;
  budgeted?: number | string;
}

export interface ResourceLevelActivity {
  id: string;
  dur: number;
  asg?: Array<ResourceLevelAssignment | null | undefined>;
  req?: Record<string, number | string>;
}

export interface ResourceLevelProject {
  resources?: ResourceLevelResource[];
  activities?: ResourceLevelActivity[];
}

export interface ResourceLevelCounts {
  L1: number;
  L2: number;
  L3: number;
  L4: number;
}

export interface ResourceLevelResult {
  level: ResourceTagLevel;
  counts: ResourceLevelCounts;
  hint: ResourceTagLevel;
  activities: Array<{ id: string; level: ResourceTagLevel }>;
}

const PLACEHOLDER = new Set(['labor', 'labour', 'crew', 'trade', 'resource', 'placeholder', 'generic', 'tbd', 'unassigned']);
const RANK: Record<ResourceTagLevel, number> = { L1: 1, L2: 2, L3: 3, L4: 4 };

function word(resource: ResourceLevelResource | undefined): string {
  return String((resource && (resource.name || resource.id)) || '').trim().toLowerCase();
}

function isPlaceholder(resource: ResourceLevelResource | undefined): boolean {
  if (!resource) return true;
  return resource.placeholder === true || PLACEHOLDER.has(word(resource));
}

function isTrade(resource: ResourceLevelResource | undefined): boolean {
  if (!resource || isPlaceholder(resource)) return false;
  if (String(resource.trade || '').trim()) return true;
  if (resource.kind === 'crew' || resource.kind === 'equipment') return true;
  if (/^RT_(Labor|Equip|Nonlabor)/i.test(resource.type || '')) return true;
  if (resource.role) return true;
  return false;
}

function assignmentsOf(a: ResourceLevelActivity): Array<{ id: string; budgeted: number }> {
  if (Array.isArray(a.asg) && a.asg.some((g) => g && g.rsrc)) {
    return a.asg
      .filter((g): g is ResourceLevelAssignment & { rsrc: string } => !!(g && g.rsrc && ((+(g.unitsPerDay ?? 0) > 0) || (+(g.budgeted ?? 0) > 0))))
      .map((g) => ({
        id: g.rsrc, budgeted: +(g.budgeted ?? 0) > 0 ? +(g.budgeted ?? 0) : 0,
      }));
  }
  return Object.entries(a.req || {}).filter(([, u]) => +u > 0).map(([id]) => ({ id, budgeted: 0 }));
}

function levelOf(a: ResourceLevelActivity, byId: Map<string, ResourceLevelResource>): ResourceTagLevel {
  const rows = assignmentsOf(a);
  if (!rows.length) return 'L1';
  const trade = rows.some((g) => isTrade(byId.get(g.id)));
  if (rows.every((g) => g.budgeted > 0) && trade) return 'L4';
  if (rows.length === 1 && !isTrade(byId.get(rows[0].id)) && !(rows[0].budgeted > 0)) return 'L2';
  return 'L3';
}

const LEVEL_CODES: readonly ResourceTagLevel[] = ['L1', 'L1', 'L2', 'L3', 'L4'];

export function resourceLevel(project: ResourceLevelProject | null | undefined): ResourceLevelResult {
  const rawRes = (project && project.resources) || [];
  const rawActs = (project && project.activities) || [];
  const n = rawActs.length;
  if (n > 0) {
    const rLen = rawRes.length;
    const rIdxMap = new Map<string, number>();
    const rsrcIsTrade = new Uint8Array(rLen);
    for (let r = 0; r < rLen; r++) {
      rIdxMap.set(rawRes[r].id, r);
      rsrcIsTrade[r] = isTrade(rawRes[r]) ? 1 : 0;
    }
    const durs = new Float64Array(n);
    const asgOffsets = new Uint32Array(n + 1);
    let cap = Math.max(16, n * 2);
    let rsrcBuf = new Int32Array(cap);
    let budBuf = new Float64Array(cap);
    let len = 0;
    const pushAsg = (ridx: number, b: number): void => {
      if (len >= cap) {
        cap *= 2;
        const nr = new Int32Array(cap);
        nr.set(rsrcBuf);
        rsrcBuf = nr;
        const nb = new Float64Array(cap);
        nb.set(budBuf);
        budBuf = nb;
      }
      rsrcBuf[len] = ridx;
      budBuf[len] = b;
      len++;
    };
    for (let i = 0; i < n; i++) {
      const a = rawActs[i];
      durs[i] = a.dur;
      if (a.dur > 0) {
        const asg = a.asg;
        let hasAsgRsrc = false;
        if (asg && asg.length > 0) {
          for (let k = 0; k < asg.length; k++) {
            const g = asg[k];
            if (g && g.rsrc) { hasAsgRsrc = true; break; }
          }
        }
        if (hasAsgRsrc && asg) {
          for (let k = 0; k < asg.length; k++) {
            const g = asg[k];
            if (!g || !g.rsrc) continue;
            const u = +(g.unitsPerDay ?? 0);
            const b = +(g.budgeted ?? 0);
            if (u > 0 || b > 0) {
              const ridx = rIdxMap.get(g.rsrc);
              pushAsg(ridx === undefined ? -1 : ridx, b > 0 ? b : 0);
            }
          }
        } else if (a.req) {
          for (const id in a.req) {
            if (+a.req[id] > 0) {
              const ridx = rIdxMap.get(id);
              pushAsg(ridx === undefined ? -1 : ridx, 0);
            }
          }
        }
      }
      asgOffsets[i + 1] = len;
    }
    const w = wasmAliceResourceLevel(durs, asgOffsets, rsrcBuf.subarray(0, len), budBuf.subarray(0, len), rsrcIsTrade);
    if (w) {
      const overall = LEVEL_CODES[w[0]] || 'L1';
      const counts: ResourceLevelCounts = { L1: w[1], L2: w[2], L3: w[3], L4: w[4] };
      const activities: Array<{ id: string; level: ResourceTagLevel }> = [];
      for (let i = 0; i < n; i++) {
        const lv = w[5 + i];
        if (lv >= 1 && lv <= 4) activities.push({ id: rawActs[i].id, level: LEVEL_CODES[lv] });
      }
      return { level: overall, counts, hint: overall, activities };
    }
  }
  const byId = new Map(rawRes.map((r) => [r.id, r]));
  const counts: ResourceLevelCounts = { L1: 0, L2: 0, L3: 0, L4: 0 };
  const activities: Array<{ id: string; level: ResourceTagLevel }> = [];
  for (const a of rawActs) {
    if (!(a.dur > 0)) continue;
    const level = levelOf(a, byId);
    counts[level] += 1;
    activities.push({ id: a.id, level });
  }
  const level: ResourceTagLevel = activities.reduce<ResourceTagLevel>((m, a) => (RANK[a.level] < RANK[m] ? a.level : m), 'L4');
  return { level: activities.length ? level : 'L1', counts, hint: activities.length ? level : 'L1', activities };
}
