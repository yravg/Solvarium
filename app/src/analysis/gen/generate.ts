// Intelligent Scheduling generator, stage S1 (docs/roadmap/intelligent-scheduling.md; PRD rev B 8.1 expansion, 8.2 links, 8.3 % lag, 8.4a units).
// Pure: scope items + a methodology + ordered zone sets + a creation template -> leaves and links in working hours, each with a stable gen_key;
// toDayProject writes them as a normal day-grid project (whole working days), so CPM, Level, Optimize, risk and export run on it unchanged.
//   generate(input) -> { ok, leaves: [{ key, meth, path, name, qty, cost, hours, wbs, rows: [scope item id] }], links: [{ key, from, to, type, lagH, lagPct?, origin }],
//                        cycles: [{ keys, rules }], counts: { tasks, links, skipped }, warnings, hoursPerDay }
//   input = { scope: [{ id, code, qty, tags }], costItems: { code: { unitCost } }, settings: { defaultHours = 40, hoursPerDay = 8 },
//             methodology: { items: [{ id, name, level, parent?, codes, hours?, dailyOutput?, crew?, noScope? }],
//                            links: [{ pred, succ, type, lag, lagType: 'hours' | 'pct', constructive?: offset }] },
//             zoneSets: [{ id, constructive?, items: [{ id, name, match: { tag: value } }], links: [{ pred, succ, type, lag, lagType, copyToChildren? }] }],
//             template: { rules: [{ kind: 'zone', set } | { kind: 'meth', level }], allowEmpty? },
//             scopeSets?: [{ id, rule }] (gen/scopeSets.js), dropLinks?: [link key] (a link the user removed to break a cycle, S3 preview) }
// A zone item matches a scope item by tag value (match: { tag: value }), by a numeric range of a tag (range: { tag, from, to }, from <= v < to; chainage
// "0+180" reads as 180) or by a scope set (set: id). settings.nameJoiner (default ' – ') joins zone and item names.
// gen_key: leaf = meth item id + '|' + zone item ids in template order; link = from + '>' + to + ':' + type.
// ASSUMED (PRD 8.2 / open question 9): relink crosses any number of missing items with the type of the link into the first missing one and the
// largest lag on the way; a constructive offset k links (A, level i) to (B, level i + k) inside the same other zones; a % DUR lag is computed from
// the predecessor's hours at generation (S4 recomputes it on regeneration). Not yet (warned): links between level-1 groups, zone links that are not
// copy-to-children.
import { makeCalendar } from '../../engine/engine.js';
import { pctLagHours, toDays, lagToDays } from './units.ts';
import { setMembers, chainage } from './scopeSets.ts';
import type { ScopeItem, ScopeSetDef, ZoneItem, ZoneSetDef } from './scopeSets.ts';
import { wasmGenGenerateTarjanScc } from '../../engine/analysisWasmBridge.ts';

export interface GenMethodologyItem {
  id: string;
  name: string;
  level?: number;
  parent?: string;
  codes?: string[];
  hours?: number;
  dailyOutput?: number;
  crew?: number;
  noScope?: boolean;
  [k: string]: unknown;
}

export interface GenRelationLink {
  pred: string;
  succ: string;
  type?: string;
  lag?: number | string;
  lagType?: 'hours' | 'pct' | string;
  copyToChildren?: boolean;
  constructive?: number | null;
}

export interface GenMethodology {
  id?: string;
  name?: string;
  items?: GenMethodologyItem[];
  links?: GenRelationLink[];
}

export interface GenZoneSet extends ZoneSetDef {
  constructive?: boolean;
  links?: GenRelationLink[];
}

export type GenTemplateRule =
  | { kind: 'zone'; set: string }
  | { kind: 'meth'; level: number };

export interface GenTemplateInput {
  rules: GenTemplateRule[];
  allowEmpty?: boolean;
}

export interface GenSettingsInput {
  defaultHours?: number;
  hoursPerDay?: number;
  nameJoiner?: string;
  colourBy?: string;
}

export interface GenerateInput {
  scope?: ScopeItem[];
  costItems?: Record<string, { unitCost?: number | string } | undefined>;
  methodology?: GenMethodology;
  zoneSets?: GenZoneSet[];
  template?: GenTemplateInput;
  settings?: GenSettingsInput;
  scopeSets?: ScopeSetDef[];
  dropLinks?: string[];
}

export interface GeneratedLeaf {
  key: string;
  meth: string;
  path: string[];
  name: string;
  qty: number;
  cost: number;
  hours: number;
  wbs: string;
  rows: string[];
}

export interface GeneratedLink {
  key: string;
  from: string;
  to: string;
  type: string;
  lagH: number;
  lagPct?: number;
  origin: string;
}

export interface GeneratedCycle {
  keys: string[];
  rules: string[];
}

export interface GeneratedCounts {
  tasks: number;
  links: number;
  skipped: number;
  leaves: number;
  summaries: number;
  maxLevel: number;
  relinks: number;
  duplicates: number;
  dropped: number;
}

export interface GenerateResult {
  ok: boolean;
  leaves: GeneratedLeaf[];
  links: GeneratedLink[];
  cycles: GeneratedCycle[];
  warnings: string[];
  hoursPerDay: number;
  counts: GeneratedCounts;
}

export interface DayProjectPred {
  id: string;
  type: string;
  lag: number;
  gen?: { key: string; origin: string; lagH: number; lagPct?: number };
}

export interface DayProjectActivity {
  id: string;
  name: string;
  dur: number;
  volume: number;
  preds: DayProjectPred[];
  req: Record<string, number>;
  cal: string;
  crash: null;
  wbs: string;
  gen: {
    key: string;
    meth: string;
    path: string[];
    qty: number;
    cost: number;
    hours: number;
    name: string;
    dur: number;
    rows: string[];
  };
}

export interface GeneratedDayProject {
  key: string;
  name: string;
  unit: string;
  horizon: number;
  defaultCal: string;
  calendars: Record<string, unknown>;
  resources: unknown[];
  activities: DayProjectActivity[];
  dayCost: number;
  deadlineWd: null;
  penaltyPerDay: number;
  currency: string;
  gen: { hoursPerDay: number; counts: GeneratedCounts; template?: string; at?: string };
}

export function generate(input: GenerateInput): GenerateResult {
  const { scope = [], costItems = {}, methodology = { items: [], links: [] }, zoneSets = [], template = { rules: [] }, settings = {}, scopeSets = [], dropLinks = [] } = input;
  const joiner = settings.nameJoiner ?? ' – ', drop = new Set(dropLinks), members = setMembers(scopeSets, scope, costItems);
  const hpd = settings.hoursPerDay || 8, defH = settings.defaultHours ?? 40, warnings: string[] = [];
  const setById = new Map(zoneSets.map((z) => [z.id, z]));
  const zones = template.rules.filter((r): r is { kind: 'zone'; set: string } => r.kind === 'zone').map((r) => setById.get(r.set)).filter((z): z is GenZoneSet => Boolean(z));
  const items = methodology.items || [], byItem = new Map(items.map((i) => [i.id, i]));
  const hasChild = new Set(items.filter((i) => i.parent).map((i) => i.parent!));
  const leafItems = items.filter((i) => !hasChild.has(i.id));
  const byCode = new Map<string, ScopeItem[]>();
  for (const s of scope) { if (!byCode.has(s.code)) byCode.set(s.code, []); byCode.get(s.code)!.push(s); }
  const has = (z: ZoneItem, s: ScopeItem): boolean => {
    const tags = s.tags || {};
    if (z.range) { const v = chainage(tags[z.range.tag]); return v != null && v >= +z.range.from && v < +z.range.to; }
    if (z.set) return !!(members.get(z.set) || new Set()).has(s.id);
    return Object.entries(z.match || {}).every(([k, v]) => String(tags[k]) === String(v));
  };
  // a scope item pinned to one zone of a set (location check fix, gen/scopeSets.js) sits only there
  const fits = (s: ScopeItem, path: ZoneItem[]): boolean => path.every((z, i) => (s.zone && s.zone[zones[i].id] ? s.zone[zones[i].id] === z.id : has(z, s)));
  const keyOf = (mId: string, ids: string[]): string => [mId, ...ids].join('|');

  // 8.1 expansion: every zone path (cartesian product in template order) x every leaf item, where the scope intersection is not empty
  let paths: ZoneItem[][] = [[]];
  for (const zs of zones) paths = paths.flatMap((p) => zs.items.map((z) => [...p, z]));
  const leaves: GeneratedLeaf[] = [], byKey = new Map<string, GeneratedLeaf>();
  for (const path of paths) for (const m of leafItems) {
    const q = (m.codes || []).flatMap((c) => byCode.get(c) || []).filter((s) => fits(s, path));
    if (!q.length && !(template.allowEmpty && m.noScope)) continue;
    const qty = q.reduce((t, s) => t + (+(s.qty ?? 0) || 0), 0);
    const cost = q.reduce((t, s) => t + (+(s.qty ?? 0) || 0) * (+(costItems[s.code]?.unitCost ?? 0) || 0), 0);
    const hours = (m.dailyOutput ?? 0) > 0 ? (qty / m.dailyOutput! / (m.crew || 1)) * hpd : m.hours ?? defH;
    const parent = m.parent ? byItem.get(m.parent) : null;
    const wbs = template.rules.map((r) => (r.kind === 'zone' ? (path[zones.indexOf(setById.get(r.set)!)] || ({} as ZoneItem)).name : r.level === 1 && parent ? parent.name : null)).filter(Boolean).join(' / ');
    const leaf: GeneratedLeaf = { key: keyOf(m.id, path.map((z) => z.id)), meth: m.id, path: path.map((z) => z.id), name: [...path.map((z) => z.name), m.name].join(joiner), qty, cost, hours, wbs, rows: q.map((s) => s.id) };
    leaves.push(leaf); byKey.set(leaf.key, leaf);
  }

  // 8.2 links; duplicates (same from, to, type) keep the larger lag
  const links = new Map<string, GeneratedLink | null>(), tally = { duplicates: 0, dropped: 0 };
  const lagOf = (rel: GenRelationLink, fromKey: string): { lagH: number; lagPct?: number } =>
    (rel.lagType === 'pct' ? { lagH: pctLagHours(+(rel.lag ?? 0) || 0, byKey.get(fromKey)!.hours), lagPct: +(rel.lag ?? 0) || 0 } : { lagH: +(rel.lag ?? 0) || 0 });
  const add = (from: string, to: string, type: string, lag: { lagH: number; lagPct?: number }, origin: string): void => {
    const key = from + '>' + to + ':' + type, cur = links.get(key);
    if (drop.has(key)) { if (!cur) tally.dropped++; links.set(key, null); return; }
    if (cur !== undefined) tally.duplicates++;
    if (cur === undefined || (cur && lag.lagH > cur.lagH)) links.set(key, { key, from, to, type, ...lag, origin });
  };
  const isGroup = (id: string): boolean => hasChild.has(id);
  const plain = (methodology.links || []).filter((r) => !r.constructive && r.copyToChildren !== false);
  for (const r of (methodology.links || []).filter((x) => !x.constructive && x.copyToChildren === false)) warnings.push('methodology link ' + r.pred + ' -> ' + r.succ + ' is not copy-to-children: not generated yet');
  if (plain.some((r) => isGroup(r.pred) || isGroup(r.succ))) warnings.push('links between level-1 groups are not generated yet');
  const succOf = new Map<string, GenRelationLink[]>();
  for (const r of plain) if (!isGroup(r.pred) && !isGroup(r.succ)) { if (!succOf.has(r.pred)) succOf.set(r.pred, []); succOf.get(r.pred)!.push(r); }
  for (const leaf of leaves) {
    // methodology links inside the path; a missing successor is skipped over to the ones after it (relink)
    const walk = (rel: GenRelationLink, type: string, lag: { lagH: number; lagPct?: number }, hop: boolean, seen: Set<string>): void => {
      if (seen.has(rel.succ)) return;
      seen.add(rel.succ);
      const to = keyOf(rel.succ, leaf.path);
      if (byKey.has(to)) { add(leaf.key, to, type, lag, hop ? 'relink' : 'methodology'); return; }
      for (const r2 of succOf.get(rel.succ) || []) { const l2 = lagOf(r2, leaf.key); walk(r2, type, l2.lagH > lag.lagH ? l2 : lag, true, seen); }
    };
    for (const rel of succOf.get(leaf.meth) || []) walk(rel, rel.type || 'FS', lagOf(rel, leaf.key), false, new Set());
  }
  zones.forEach((zs, i) => {
    const pos = new Map(zs.items.map((z, k) => [z.id, k]));
    for (const rel of zs.links || []) {
      if (rel.copyToChildren === false) { warnings.push('zone link ' + rel.pred + ' -> ' + rel.succ + ' is not copy-to-children: not generated yet'); continue; }
      for (const leaf of leaves) if (leaf.path[i] === rel.pred) {
        const to = keyOf(leaf.meth, leaf.path.map((z, k) => (k === i ? rel.succ : z)));
        if (byKey.has(to)) add(leaf.key, to, rel.type || 'FS', lagOf(rel, leaf.key), 'zone');
      }
    }
    if (!zs.constructive) return;
    for (const rel of (methodology.links || []).filter((r) => r.constructive)) for (const leaf of leaves) if (leaf.meth === rel.pred) {
      const j = pos.get(leaf.path[i])! + ((rel.constructive as number) | 0);
      if (j < 0 || j >= zs.items.length) continue;
      const to = keyOf(rel.succ, leaf.path.map((z, k) => (k === i ? zs.items[j].id : z)));
      if (byKey.has(to)) add(leaf.key, to, rel.type || 'FS', lagOf(rel, leaf.key), 'constructive');
    }
  });
  const out = [...links.values()].filter((l): l is GeneratedLink => Boolean(l));

  const cycles: GeneratedCycle[] = [];
  const leafIdx = new Map<string, number>(leaves.map((l, i) => [l.key, i]));
  const lFrom = new Uint32Array(out.length), lTo = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    lFrom[i] = leafIdx.get(out[i].from) ?? 0;
    lTo[i] = leafIdx.get(out[i].to) ?? 0;
  }
  const wScc = leaves.length > 0 ? wasmGenGenerateTarjanScc(leaves.length, lFrom, lTo) : null;
  if (wScc) {
    const nCyc = wScc[0];
    let pos = 1;
    for (let c = 0; c < nCyc; c++) {
      const len = wScc[pos++];
      const comp: string[] = new Array(len);
      for (let j = 0; j < len; j++) comp[j] = leaves[wScc[pos++]].key;
      const inside = new Set(comp);
      cycles.push({ keys: comp, rules: [...new Set(out.filter((l) => inside.has(l.from) && inside.has(l.to)).map((l) => (l.origin === 'relink' ? 'methodology' : l.origin)))] });
    }
  } else {
    const adj = new Map<string, GeneratedLink[]>(leaves.map((l) => [l.key, []]));
    for (const l of out) adj.get(l.from)!.push(l);
    const index = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], on = new Set<string>();
    let n = 0;
    const strong = (v: string): void => {
      const work: Array<[string, number]> = [[v, 0]];
      index.set(v, n); low.set(v, n); n++; stack.push(v); on.add(v);
      while (work.length) {
        const top = work[work.length - 1], [u, k] = top, es = adj.get(u)!;
        if (k < es.length) {
          top[1]++;
          const w = es[k].to;
          if (!index.has(w)) { index.set(w, n); low.set(w, n); n++; stack.push(w); on.add(w); work.push([w, 0]); }
          else if (on.has(w)) low.set(u, Math.min(low.get(u)!, index.get(w)!));
          continue;
        }
        work.pop();
        if (work.length) { const p = work[work.length - 1][0]; low.set(p, Math.min(low.get(p)!, low.get(u)!)); }
        if (low.get(u) === index.get(u)) {
          const comp: string[] = []; let w: string;
          do { w = stack.pop()!; on.delete(w); comp.push(w); } while (w !== u);
          const inside = new Set(comp), self = adj.get(u)!.some((l) => l.to === u);
          if (comp.length > 1 || self) cycles.push({ keys: comp.reverse(), rules: [...new Set(out.filter((l) => inside.has(l.from) && inside.has(l.to)).map((l) => (l.origin === 'relink' ? 'methodology' : l.origin)))] });
        }
      }
    };
    for (const l of leaves) if (!index.has(l.key)) strong(l.key);
  }

  // WBS nodes above the leaves (the summary rows the Gantt shows), so "tasks" counts what the schedule will list
  const nodes = new Set<string>(); let depth = 0;
  for (const l of leaves) { const parts = l.wbs ? l.wbs.split(' / ') : []; depth = Math.max(depth, parts.length); parts.forEach((_, i) => nodes.add(parts.slice(0, i + 1).join(' / '))); }
  return {
    ok: cycles.length === 0, leaves, links: out, cycles, warnings, hoursPerDay: hpd,
    counts: {
      tasks: leaves.length + nodes.size, links: out.length, skipped: paths.length * leafItems.length - leaves.length, leaves: leaves.length, summaries: nodes.size,
      maxLevel: depth + 1, relinks: out.filter((l) => l.origin === 'relink').length, duplicates: tally.duplicates, dropped: tally.dropped,
    },
  };
}

/** The generated leaves and links as a day-grid project (PRD 8.4a: whole working days, rounded up). Each activity keeps gen { key, hours } so a
 *  later switch to Spider converts from the hours, not from the rounded days. */
export function toDayProject(g: GenerateResult, { name = 'Generated schedule' }: { name?: string } = {}): GeneratedDayProject {
  const hpd = g.hoursPerDay || 8, id = new Map(g.leaves.map((l, i) => [l.key, 'G' + (i + 1)]));
  // gen.name / gen.dur are what the generator wrote: a later regeneration (gen/regen.js) tells a hand edit from a generated value by them
  const activities: DayProjectActivity[] = g.leaves.map((l) => ({
    id: id.get(l.key)!, name: l.name, dur: toDays(l.hours, hpd), volume: l.qty, preds: [], req: {}, cal: 'wd5', crash: null, wbs: l.wbs,
    gen: { key: l.key, meth: l.meth, path: l.path, qty: l.qty, cost: l.cost, hours: l.hours, name: l.name, dur: toDays(l.hours, hpd), rows: l.rows },
  }));
  const byId = new Map(activities.map((a) => [a.id, a]));
  for (const l of g.links) byId.get(id.get(l.to)!)!.preds.push({ id: id.get(l.from)!, type: l.type, lag: lagToDays(l.lagH, hpd), gen: { key: l.key, origin: l.origin, lagH: l.lagH, ...(l.lagPct != null ? { lagPct: l.lagPct } : {}) } });
  const horizon = Math.max(200, 2 * activities.reduce((s, a) => s + a.dur + a.preds.reduce((t, p) => t + Math.max(0, p.lag), 0), 0) + 60);
  return {
    key: 'custom', name, unit: 'd', horizon, defaultCal: 'wd5', calendars: { wd5: makeCalendar('wd5', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, horizon) },
    resources: [], activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD', gen: { hoursPerDay: hpd, counts: g.counts },
  };
}
