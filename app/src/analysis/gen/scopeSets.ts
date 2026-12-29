// Intelligent Scheduling S3 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-004 scope sets by rule, SOLIS-005 location check; board IS05).
// Pure. A scope set is a rule over scope items (BoQ rows from gen/boq.js); it is evaluated again on every read, so a new BoQ gives new members.
//   rule = { any?: bool (any of, else all of), not?: bool, conds: [{ field, op, value, not? }], groups?: [rule] }
//     field: 'code' | 'desc' | 'unit' | 'qty' | 'tag:<name>';  op: 'is' | 'contains' | 'after' | 'before' | 'gte' | 'lte' | 'empty'
//     'after' / 'before' on a tag compare positions in the order the BoQ first lists the values (Level after L03); on a number, the value.
//   evalRule(rule, item, ctx) -> bool          ctx = orderCtx(scope)
//   matchSet(set, scope, costItems) -> { ids, n, qty, cost }
//   setMembers(sets, scope, costItems) -> Map(set id -> Set(scope item id))   (what the generator reads for a zone item { set: id })
//   setsFromTag(scope, tag) -> one set per value of the tag, in BoQ order
//   chainage(v) -> number | null               '0+180' -> 180, '1+250.5' -> 1250.5, '12.5' -> 12.5
//   locationCheck(scope, zoneSets, sets?, costItems?) -> { rows, counts }   items with no zone or more than one zone in a set, each with a fix
//   applyFixes(scope, rows) -> { scope, applied, left }   a 'none' row takes the tag value of the nearest row above; a 'many' row is pinned
//                                                         to its first zone (scope item .zone[set] = zone item id, which the generator honours)
// ASSUMED: text compares ignore case and outer spaces; a chainage range that crosses two zones is reported as 'many' and pinned to the first,
// not split by length (split: open, see docs/handoff/intelligent-scheduling.md).

import { wasmGenScopeSetsRangeMatch } from '../../engine/analysisWasmBridge.ts';

export interface ScopeItem {
  id: string;
  code: string;
  desc?: string;
  unit?: string;
  qty?: number | string;
  tags?: Record<string, string | number | null | undefined>;
  zone?: Record<string, string>;
  [k: string]: unknown;
}

export interface ScopeRuleCond {
  field?: string;
  op?: 'is' | 'contains' | 'after' | 'before' | 'gte' | 'lte' | 'empty' | string;
  value?: unknown;
  not?: boolean;
}

export interface ScopeRule {
  any?: boolean;
  not?: boolean;
  conds?: ScopeRuleCond[];
  groups?: ScopeRule[];
}

export interface ScopeSetDef {
  id: string;
  name?: string;
  rule?: ScopeRule;
}

export interface ZoneItem {
  id: string;
  name: string;
  match?: Record<string, string | number>;
  range?: { tag: string; from: number | string; to: number | string };
  set?: string;
}

export interface ZoneSetDef {
  id: string;
  name: string;
  items: ZoneItem[];
}

export interface OrderContext {
  order: Map<string, Map<string, number>>;
}

export interface MatchSetResult {
  ids: string[];
  n: number;
  qty: number;
  cost: number;
}

export type LocationFix =
  | { pin: string; label: string }
  | { tag: string; value: string; label: string };

export interface LocationCheckRow {
  id: string;
  code: string;
  desc: string;
  set: string;
  setName: string;
  problem: 'none' | 'many';
  zones: string[];
  fix: LocationFix | null;
}

export interface LocationCheckResult {
  rows: LocationCheckRow[];
  counts: { items: number; none: number; many: number; fine: number };
}

const low = (v: unknown): string => String(v ?? '').trim().toLowerCase();
const num = (v: unknown): number | null => (v === '' || v == null || !Number.isFinite(+(v as number | string)) ? null : +(v as number | string));

export function chainage(v: unknown): number | null {
  if (v == null || v === '') return null;
  const s = String(v).trim().replace(/^km\s*/i, ''), m = /^(\d+)\+(\d+(?:\.\d+)?)$/.exec(s);
  if (m) return +m[1] * 1000 + +m[2];
  return num(s);
}

export function orderCtx(scope: ScopeItem[]): OrderContext {
  const order = new Map<string, Map<string, number>>();
  for (const s of scope) for (const [k, v] of Object.entries(s.tags || {})) {
    if (!order.has(k)) order.set(k, new Map());
    const o = order.get(k)!, key = low(v);
    if (!o.has(key)) o.set(key, o.size);
  }
  return { order };
}

const valueOf = (s: ScopeItem, field: string): unknown => (field.startsWith('tag:') ? (s.tags || {})[field.slice(4)] : s[field]);

function cond(c: ScopeRuleCond, s: ScopeItem, ctx: OrderContext): boolean {
  const v = valueOf(s, c.field || 'code');
  let r: boolean;
  if (c.op === 'empty') r = v == null || String(v).trim() === '';
  else if (c.op === 'contains') r = low(v).includes(low(c.value));
  else if (c.op === 'after' || c.op === 'before') {
    let a: number | null | undefined, b: number | null | undefined;
    if (String(c.field).startsWith('tag:')) {
      const o = ctx.order.get(c.field!.slice(4)) || new Map<string, number>();
      a = o.get(low(v)); b = o.get(low(c.value));
    } else { a = num(v); b = num(c.value); }
    r = a != null && b != null && (c.op === 'after' ? a > b : a < b);
  } else if (c.op === 'gte' || c.op === 'lte') { const a = num(v), b = num(c.value); r = a != null && b != null && (c.op === 'gte' ? a >= b : a <= b); }
  else r = low(v) === low(c.value); // 'is'
  return c.not ? !r : r;
}

export function evalRule(rule: ScopeRule, s: ScopeItem, ctx: OrderContext): boolean {
  const parts = [...(rule.conds || []).map((c) => cond(c, s, ctx)), ...(rule.groups || []).map((g) => evalRule(g, s, ctx))];
  const r = !parts.length ? false : rule.any ? parts.some(Boolean) : parts.every(Boolean);
  return rule.not ? !r : r;
}

export function matchSet(
  set: ScopeSetDef,
  scope: ScopeItem[],
  costItems: Record<string, { unitCost?: number | string } | undefined> = {},
  ctx: OrderContext = orderCtx(scope),
): MatchSetResult {
  const hit = scope.filter((s) => evalRule(set.rule || {}, s, ctx));
  if (hit.length > 0) {
    const ones = new Float64Array(hit.length).fill(1);
    const qtys = Float64Array.from(hit, (s) => +(s.qty ?? 0) || 0);
    const ucs = Float64Array.from(hit, (s) => +(costItems[s.code]?.unitCost ?? 0) || 0);
    const w = wasmGenScopeSetsRangeMatch(ones, qtys, ucs, new Float64Array([0]), new Float64Array([2]));
    if (w) return { ids: hit.map((s) => s.id), n: w[0] | 0, qty: w[1], cost: w[2] };
  }
  return {
    ids: hit.map((s) => s.id), n: hit.length,
    qty: hit.reduce((t, s) => t + (+(s.qty ?? 0) || 0), 0),
    cost: hit.reduce((t, s) => t + (+(s.qty ?? 0) || 0) * (+(costItems[s.code]?.unitCost ?? 0) || 0), 0),
  };
}

export function setMembers(
  sets: ScopeSetDef[] | null | undefined,
  scope: ScopeItem[],
  costItems: Record<string, { unitCost?: number | string } | undefined> = {},
): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  if (!sets || !sets.length) return out;
  const ctx = orderCtx(scope);
  for (const set of sets) out.set(set.id, new Set(matchSet(set, scope, costItems, ctx).ids));
  return out;
}

export function setsFromTag(scope: ScopeItem[], tag: string): ScopeSetDef[] {
  const vals = [...new Set(scope.map((s) => (s.tags || {})[tag]).filter((v) => v != null && String(v).trim() !== '').map(String))];
  return vals.map((v) => ({ id: 'set:' + tag + ':' + v, name: v, rule: { conds: [{ field: 'tag:' + tag, op: 'is', value: v }] } }));
}

// the zone items of a set that hold a scope item (same rules as generate(): range, scope set, tag match)
export function zonesOf(zs: ZoneSetDef, s: ScopeItem, members: Map<string, Set<string>>): ZoneItem[] {
  const tags = s.tags || {};
  return zs.items.filter((z) => {
    if (z.range) { const v = chainage(tags[z.range.tag]); return v != null && v >= +z.range.from && v < +z.range.to; }
    if (z.set) return !!(members.get(z.set) || new Set()).has(s.id);
    return Object.entries(z.match || {}).every(([k, v]) => String(tags[k]) === String(v));
  });
}

const tagOfSet = (zs: ZoneSetDef): string | null => {
  const ks = new Set(zs.items.flatMap((z) => Object.keys(z.match || {})));
  return ks.size === 1 && zs.items.every((z) => z.match) ? [...ks][0] : null;
};

export function locationCheck(
  scope: ScopeItem[],
  zoneSets: ZoneSetDef[],
  sets: ScopeSetDef[] = [],
  costItems: Record<string, { unitCost?: number | string } | undefined> = {},
): LocationCheckResult {
  const members = setMembers(sets, scope, costItems), rows: LocationCheckRow[] = [];
  for (const zs of zoneSets) {
    const tag = tagOfSet(zs);
    scope.forEach((s, i) => {
      if (s.zone && s.zone[zs.id]) return; // pinned by an earlier fix
      const hit = zonesOf(zs, s, members);
      if (hit.length === 1) return;
      let fix: LocationFix | null = null;
      if (hit.length > 1) fix = { pin: hit[0].id, label: hit[0].name };
      else if (tag) {
        for (let k = i - 1; k >= 0 && !fix; k--) {
          const v = (scope[k].tags || {})[tag];
          if (v != null && String(v) !== '' && zs.items.some((z) => String(z.match![tag]) === String(v))) fix = { tag, value: String(v), label: String(v) };
        }
      }
      rows.push({ id: s.id, code: s.code, desc: s.desc || '', set: zs.id, setName: zs.name, problem: hit.length ? 'many' : 'none', zones: hit.map((z) => z.name), fix });
    });
  }
  const bad = new Set(rows.map((r) => r.id));
  return { rows, counts: { items: scope.length, none: rows.filter((r) => r.problem === 'none').length, many: rows.filter((r) => r.problem === 'many').length, fine: scope.length - bad.size } };
}

export function applyFixes(scope: ScopeItem[], rows: LocationCheckRow[]): { scope: ScopeItem[]; applied: number; left: LocationCheckRow[] } {
  const by = new Map(scope.map((s) => [s.id, { ...s, tags: { ...(s.tags || {}) }, ...(s.zone ? { zone: { ...s.zone } } : {}) }]));
  let applied = 0; const left: LocationCheckRow[] = [];
  for (const r of rows) {
    const s = by.get(r.id);
    if (!s || !r.fix) { left.push(r); continue; }
    if ('pin' in r.fix) s.zone = { ...(s.zone || {}), [r.set]: r.fix.pin };
    else s.tags![r.fix.tag] = r.fix.value;
    applied++;
  }
  return { scope: scope.map((s) => by.get(s.id)!), applied, left };
}
