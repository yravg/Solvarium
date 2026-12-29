// XLG-187..195, 204, 205 add-in standards as Rules (boards 66, 67, 70): the library, inheritance, validation and test vectors. Pure: JSON in,
// JSON out, ISO dates, calendar days; nothing here reads a schedule. Engine bindings, Apply and builds are in rulesApply.ts.
// Throws on a missing parent, an inheritance cycle, an unknown rule or a malformed rule (imported files are a trust boundary).

import { edate, cdFromNtp, ntpChain } from './cdRules.ts';
import {
  wasmRulesStdKmQtyBatch,
  wasmRulesStdSectionCounts,
  wasmRulesStdValidateBatch,
} from '../../engine/analysisWasmBridge.ts';

export type RuleSection = 'cd' | 'adj' | 'kd' | 'sub' | 'chk' | 'eng' | 'risk' | 'rpt';
export type StandardLevel = 'company' | 'client' | 'project' | 'shipped';

export interface RuleReading {
  party: string;
  days: number;
  ref: string;
  default?: boolean;
}

export interface StandardRule {
  id: string;
  section: RuleSection | string;
  label: string;
  value: number | string;
  unit: string;
  range: [number, number] | string[] | null;
  clause: string;
  draft?: string;
  code?: string;
  phase?: string;
  round?: 'nearest' | 'up';
  readings?: RuleReading[];
  effect?: string;
  kind?: string;
  from?: string;
  to?: string;
  metric?: string;
  min?: boolean;
  seed?: number | null;
  money?: boolean;
  cap?: boolean;
  [k: string]: unknown;
}

export interface ResolvedRule extends StandardRule {
  origin: 'inherited' | 'overridden' | 'own';
  from: string;
  fromVersion: string;
  replaces?: { name: string; version: string; value: number | string };
}

export interface StandardBinding {
  id: string;
  rule: string | null;
  engine: string;
  value: Record<string, unknown>;
  source: string;
  [k: string]: unknown;
}

export interface ResolvedBinding extends StandardBinding {
  origin: 'inherited' | 'overridden' | 'own';
  from: string;
  fromVersion: string;
  replaces?: { name: string; version: string; value: unknown };
}

export interface StandardTestVector {
  id: string;
  kind: 'edate' | 'cd' | 'chain' | 'km' | 'rule' | string;
  input: Record<string, unknown>;
  expected: unknown;
  note?: string;
}

export interface StandardDef {
  id: string;
  name: string;
  level: StandardLevel | string;
  tenant: string;
  version: string;
  effective: string;
  owner: string;
  folder?: string;
  field?: string;
  kind?: string;
  origin?: string;
  pins?: string;
  parent?: { id: string; version: string };
  sources?: string[];
  importedFrom?: unknown;
  rights?: { editors?: string[]; viewers?: string[] };
  state?: string;
  rules?: StandardRule[];
  bindings?: StandardBinding[];
  tests?: StandardTestVector[];
  [k: string]: unknown;
}

export interface TestVectorResult {
  id: string;
  note: string;
  expected: unknown;
  got: unknown;
  pass: boolean;
  error?: string;
}

export const SECTIONS: readonly RuleSection[] = ['cd', 'adj', 'kd', 'sub', 'chk', 'eng', 'risk', 'rpt'];
const ID = /^[A-Z]{2,4}-[A-Z0-9]{1,3}$/;

export function semverCmp(a: string, b: string): -1 | 0 | 1 {
  const p = (v: string): [number, number, number, number] => { const m = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(String(v)); if (!m) throw new Error(`not a version: ${v}`); return [+m[1], +m[2], +m[3], m[4] ? 0 : 1]; };
  const x = p(a), y = p(b);
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
export const findStd = (lib: StandardDef[], id: string, version: string): StandardDef | null => lib.find((s) => s.id === id && s.version === version) || null;
export const newerOf = (lib: StandardDef[], id: string, version: string): StandardDef | null =>
  lib.filter((s) => s.id === id && s.state !== 'superseded' && semverCmp(s.version, version) > 0).sort((a, b) => semverCmp(b.version, a.version))[0] || null;

function chainOf(lib: StandardDef[], std: StandardDef): StandardDef[] {
  const out = [std];
  for (let s = std; s.parent;) {
    const p = findStd(lib, s.parent.id, s.parent.version);
    if (!p) throw new Error(`${s.name} ${s.version}: parent ${s.parent.id} ${s.parent.version} is not in the library`);
    if (out.includes(p)) throw new Error(`${std.name}: inheritance cycle`);
    out.unshift(p); s = p;
  }
  return out;
}
function merge<T extends { id: string; value?: unknown }>(lib: StandardDef[], std: StandardDef, field: 'rules' | 'bindings') {
  const chain = chainOf(lib, std), byId = new Map<string, T & { origin: 'inherited' | 'overridden' | 'own'; from: string; fromVersion: string; replaces?: { name: string; version: string; value: unknown } }>();
  for (const s of chain) for (const r of ((s[field] || []) as unknown as T[])) {
    const prev = byId.get(r.id);
    byId.set(r.id, { ...r, origin: prev ? 'overridden' : s === std ? 'own' : 'inherited', from: s.name, fromVersion: s.version,
      ...(prev ? { replaces: prev.replaces || { name: prev.from, version: prev.fromVersion, value: prev.value } } : {}) });
  }
  return { chain, items: [...byId.values()] };
}
export function effectiveRules(lib: StandardDef[], std: StandardDef) {
  const { chain, items } = merge<StandardRule>(lib, std, 'rules');
  const rules = (items as ResolvedRule[]).sort((a, b) => SECTIONS.indexOf(a.section as RuleSection) - SECTIONS.indexOf(b.section as RuleSection) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const n = (o: ResolvedRule['origin']): number => rules.filter((r) => r.origin === o).length;
  return { chain: chain.map((s) => ({ id: s.id, name: s.name, version: s.version, level: s.level })), rules,
    counts: { inherited: n('inherited'), overridden: n('overridden'), own: n('own'), total: rules.length } };
}
export const effectiveBindings = (lib: StandardDef[], std: StandardDef): ResolvedBinding[] => merge<StandardBinding>(lib, std, 'bindings').items as ResolvedBinding[];
export const sectionCounts = (rules: StandardRule[]): Record<string, number> => {
  if (rules.length > 0) {
    const secMap = new Map<string, number>(SECTIONS.map((s, i) => [s, i]));
    const secIds = new Uint8Array(rules.length);
    for (let i = 0; i < rules.length; i++) secIds[i] = secMap.get(String(rules[i].section)) ?? 255;
    const w = wasmRulesStdSectionCounts(secIds, SECTIONS.length);
    if (w) return Object.fromEntries(SECTIONS.map((s, i) => [s, w[i]]));
  }
  return Object.fromEntries(SECTIONS.map((s) => [s, rules.filter((r) => r.section === s).length]));
};

function checkRule(r: StandardRule): StandardRule {
  if (!r || typeof r !== 'object' || !ID.test(String(r.id))) throw new Error(`not a rule id: ${r && r.id}`);
  if (!(SECTIONS as readonly string[]).includes(r.section)) throw new Error(`${r.id}: unknown section ${r.section}`);
  if (typeof r.value !== 'number' && typeof r.value !== 'string') throw new Error(`${r.id}: value must be a number or text`);
  if (r.range != null && !Array.isArray(r.range)) throw new Error(`${r.id}: range must be [lo, hi] or a list of options`);
  return r;
}
export function ruleState(r: StandardRule): { state: 'confirmed' | 'draft' | 'out'; reason: string } {
  checkRule(r);
  const g = r.range;
  if (g && g.length === 2 && typeof g[0] === 'number' && typeof g[1] === 'number') {
    if (typeof r.value !== 'number' || r.value < g[0] || r.value > g[1]) return { state: 'out', reason: `${r.value} outside ${g[0]}-${g[1]}` };
  } else if (g && g.length && !(g as Array<string | number>).includes(r.value)) return { state: 'out', reason: `${r.value} not one of ${g.join(', ')}` };
  if (r.draft) return { state: 'draft', reason: r.draft };
  if (!r.clause) return { state: 'draft', reason: 'no clause' };
  return { state: 'confirmed', reason: '' };
}
export function validate(rules: StandardRule[]) {
  const n = rules.length;
  if (n > 0) {
    const valNums = new Float64Array(n);
    const hasNumRange = new Uint8Array(n);
    const rangeLo = new Float64Array(n);
    const rangeHi = new Float64Array(n);
    const enumOk = new Uint8Array(n);
    const hasDraft = new Uint8Array(n);
    const hasClause = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = checkRule(rules[i]);
      valNums[i] = typeof r.value === 'number' ? r.value : NaN;
      const g = r.range;
      if (g && g.length === 2 && typeof g[0] === 'number' && typeof g[1] === 'number') {
        hasNumRange[i] = 1; rangeLo[i] = g[0]; rangeHi[i] = g[1]; enumOk[i] = 1;
      } else if (g && g.length) {
        enumOk[i] = (g as Array<string | number>).includes(r.value) ? 1 : 0;
      } else {
        enumOk[i] = 1;
      }
      hasDraft[i] = r.draft ? 1 : 0;
      hasClause[i] = r.clause ? 1 : 0;
    }
    const w = wasmRulesStdValidateBatch(valNums, hasNumRange, rangeLo, rangeHi, enumOk, hasDraft, hasClause);
    if (w) {
      let confirmed = 0, draft = 0, out = 0;
      const rows = rules.map((r, i) => {
        const code = w[i];
        if (code === 0) { confirmed++; return { id: r.id, state: 'confirmed' as const, reason: '' }; }
        if (code === 1) { draft++; return { id: r.id, state: 'draft' as const, reason: r.draft || '' }; }
        if (code === 2) { draft++; return { id: r.id, state: 'draft' as const, reason: 'no clause' }; }
        out++;
        const g = r.range;
        const reason = code === 3 && g ? `${r.value} outside ${g[0]}-${g[1]}` : `${r.value} not one of ${(g || []).join(', ')}`;
        return { id: r.id, state: 'out' as const, reason };
      });
      return { confirmed, draft, out, blocked: out > 0, rows };
    }
  }
  const rows = rules.map((r) => ({ id: r.id, ...ruleState(r) }));
  const nOf = (s: 'confirmed' | 'draft' | 'out'): number => rows.filter((x) => x.state === s).length;
  return { confirmed: nOf('confirmed'), draft: nOf('draft'), out: nOf('out'), blocked: nOf('out') > 0, rows };
}

const ruleOf = (rules: StandardRule[], id: string): StandardRule => { const r = rules.find((x) => x.id === id); if (!r) throw new Error(`unknown rule: ${id}`); return r; };
export function catalogueOf(rules: StandardRule[], { reading = null }: { reading?: string | null } = {}): Record<string, { label: string; days: number | string; unit: string }> {
  const cat: Record<string, { label: string; days: number | string; unit: string }> = {};
  for (const r of rules) if (r.code) {
    const rd = r.readings && (r.readings.find((x) => x.party === reading) || r.readings.find((x) => x.default));
    cat[r.code] = { label: r.label, days: rd ? rd.days : r.value, unit: r.unit };
  }
  return cat;
}
export const monthsOf = (rules: StandardRule[]): Record<string, number> => Object.fromEntries(rules.filter((r) => r.section === 'cd' && r.phase).map((r) => [r.phase!, Number(r.value)]));
export function kmQty(rules: StandardRule[], km: number): number {
  const r = ruleOf(rules, 'ADJ-01');
  const w = wasmRulesStdKmQtyBatch(Float64Array.of(km), r.round === 'up');
  if (w) return w[0];
  const over = Math.max(0, km - 7);
  return r.round === 'up' ? Math.ceil(over - 1e-9) : Math.round(over);
}

function runOne(rules: StandardRule[], v: StandardTestVector): unknown {
  const months = (m: unknown): number => (typeof m === 'string' ? Number(ruleOf(rules, m).value) : Number(m));
  const items = (list: unknown, struck: number[] = []) => ((list as Array<[string, number]>) || []).map(([code, qty], i) => ({ code, qty, ...(struck.includes(i) ? { struck: 'struck' } : {}) }));
  const i = v.input || {};
  if (v.kind === 'edate') return edate(i.date, months(i.months));
  if (v.kind === 'chain') return (ntpChain([{ id: 'a', stated: i.stated, interval: i.interval }, { id: 'b', interval: 0 }]) as Array<{ computed: string }>)[1].computed;
  if (v.kind === 'km') return kmQty(rules, Number(i.km));
  if (v.kind === 'rule') return ruleOf(rules, String(i.rule)).value;
  if (v.kind === 'cd') {
    const ph = monthsOf(rules)[String(i.phase)];
    if (ph == null) throw new Error(`no CD base months for phase ${i.phase}`);
    const r = cdFromNtp({ effective: i.effective, months: ph, first: items(i.first), further: items(i.further, i.struck as number[] | undefined) }, catalogueOf(rules) as Parameters<typeof cdFromNtp>[1]) as Record<string, unknown>;
    return Object.fromEntries(Object.keys(v.expected as Record<string, unknown>).map((k) => [k, r[k]]));
  }
  throw new Error(`unknown vector kind: ${v.kind}`);
}
export function runTests(rules: StandardRule[], tests?: StandardTestVector[]): TestVectorResult[] {
  return (tests || []).map((v) => {
    try { const got = runOne(rules, v); return { id: v.id, note: v.note || '', expected: v.expected, got, pass: JSON.stringify(got) === JSON.stringify(v.expected) }; }
    catch (e) { return { id: v.id, note: v.note || '', expected: v.expected, got: null, pass: false, error: e instanceof Error ? e.message : String(e) }; }
  });
}
export const chainTests = (lib: StandardDef[], std: StandardDef): StandardTestVector[] => chainOf(lib, std).flatMap((s) => s.tests || []);

export const canEdit = (std: StandardDef, user: string): boolean => !!(std.rights && (std.rights.editors || []).includes(user));
export function editRule(lib: StandardDef[], std: StandardDef, ruleId: string, patch: Partial<StandardRule>, user: string) {
  if (!canEdit(std, user)) return { ok: false as const, error: `${user} is a viewer of ${std.name} and cannot edit a rule` };
  const base = effectiveRules(lib, std).rules.find((r) => r.id === ruleId);
  if (!base) return { ok: false as const, error: `unknown rule: ${ruleId}` };
  const { origin: _o, from: _f, fromVersion: _fv, replaces: _rep, ...plainBase } = base;
  const own = (std.rules || []).find((r) => r.id === ruleId);
  let rule = checkRule({ ...(own || plainBase), ...patch } as StandardRule);
  const next = (r: StandardRule): StandardDef => ({ ...std, rules: [...(std.rules || []).filter((x) => x.id !== ruleId), r] });
  const swap = (x: StandardDef): StandardDef => (x === std ? next(rule) : x);
  const tests = runTests(effectiveRules(lib.map(swap), next(rule)).rules, chainTests(lib.map(swap), next(rule)));
  const failing = tests.filter((t) => !t.pass).map((t) => t.id);
  if (failing.length) rule = { ...rule, draft: `${failing.join(', ')} fails` };
  else if (own && own.draft && /fails$/.test(own.draft)) { const { draft: _d, ...rest } = rule; rule = rest; }
  const out = next(rule);
  return { ok: true as const, std: out, rule, tests, validation: validate(effectiveRules(lib.map((x) => (x === std ? out : x)), out).rules) };
}
export function canSave(lib: StandardDef[], std: StandardDef): { ok: boolean; out: string[]; failing: string[] } {
  const v = validate(effectiveRules(lib, std).rules), t = runTests(effectiveRules(lib, std).rules, chainTests(lib, std));
  const out = v.rows.filter((r) => r.state === 'out').map((r) => r.id), failing = t.filter((x) => !x.pass).map((x) => x.id);
  return { ok: !out.length && !failing.length, out, failing };
}

export function listFor(lib: StandardDef[], tenant: string): { rows: StandardDef[]; hidden: number } {
  const rows = lib.filter((s) => s.tenant === tenant || s.tenant === 'shipped');
  return { rows, hidden: lib.length - rows.length };
}
export function overridesOf(lib: StandardDef[], std: StandardDef) {
  return effectiveRules(lib, std).rules.filter((r) => r.origin === 'overridden' && r.from === std.name)
    .map((r) => ({ id: r.id, label: r.label, parent: r.replaces, value: r.value, effect: r.effect || '' }));
}
export const removeOverride = (std: StandardDef, ruleId: string): StandardDef => ({ ...std, rules: (std.rules || []).filter((r) => r.id !== ruleId) });

const plain = <T extends { origin?: unknown; from?: unknown; fromVersion?: unknown; replaces?: unknown }>({ origin: _o, from: _f, fromVersion: _fv, replaces: _rep, ...r }: T) => r;
export function rulesChanged(lib: StandardDef[], a: StandardDef, b: StandardDef) {
  const x = new Map(effectiveRules(lib, a).rules.map((r) => [r.id, plain(r)])), y = new Map(effectiveRules(lib, b).rules.map((r) => [r.id, plain(r)]));
  return [...new Set([...x.keys(), ...y.keys()])].filter((id) => JSON.stringify(x.get(id)) !== JSON.stringify(y.get(id)))
    .map((id) => ({ id, label: (y.get(id) || x.get(id))!.label, from: x.get(id) || null, to: y.get(id) || null }));
}
export const upgradePin = <T extends { project: string; pinned: string }>(pins: T[], project: string, version: string): T[] =>
  pins.map((p) => (p.project === project ? { ...p, pinned: version } : p));

export const SOLSTD = 'solvarium.standard';
export function toSolstd(lib: StandardDef[], std: StandardDef) {
  return { format: SOLSTD, version: 1, standard: { id: std.id, name: std.name, level: std.level, kind: std.kind || '', field: std.field || '', version: std.version, effective: std.effective, owner: std.owner,
    sources: std.sources || [], from: { tenant: std.tenant, chain: effectiveRules(lib, std).chain.map((c) => `${c.name} ${c.version}`) } },
  rules: effectiveRules(lib, std).rules.map(plain), bindings: effectiveBindings(lib, std).map(plain), tests: chainTests(lib, std) };
}
export function fromSolstd(obj: Record<string, unknown> | null | undefined, tenant: string, user?: string): StandardDef {
  if (!obj || obj.format !== SOLSTD || obj.version !== 1) throw new Error('not a Solvarium standard file (format solvarium.standard, version 1)');
  const s = (obj.standard || {}) as Record<string, unknown>;
  if (!s.id || !s.name || typeof s.id !== 'string' || typeof s.name !== 'string') throw new Error('standard without id or name');
  if (s.sources != null && !(Array.isArray(s.sources) && s.sources.every((x) => typeof x === 'string'))) throw new Error('sources must be a list of text');
  semverCmp(String(s.version), '0.0.0');
  if (!Array.isArray(obj.rules) || !Array.isArray(obj.bindings) || !Array.isArray(obj.tests)) throw new Error('rules, bindings and tests must be lists');
  const ids = new Set<string>();
  for (const r of obj.rules as StandardRule[]) { checkRule(r); if (ids.has(r.id)) throw new Error(`rule ${r.id} twice`); ids.add(r.id); }
  for (const x of [...obj.bindings, ...obj.tests] as Array<Record<string, unknown>>) if (!x || typeof x !== 'object' || typeof x.id !== 'string') throw new Error(`not a binding or test: ${x && x.id}`);
  return { id: s.id, name: s.name, level: (s.level as StandardLevel) || 'project', ...(s.kind ? { kind: String(s.kind) } : {}), ...(s.field ? { field: String(s.field) } : {}), tenant, version: String(s.version), effective: String(s.effective || ''), owner: String(s.owner || ''), sources: (s.sources as string[]) || [],
    importedFrom: s.from || null, rights: { editors: user ? [user] : [], viewers: [] }, rules: obj.rules as StandardRule[], bindings: obj.bindings as StandardBinding[], tests: obj.tests as StandardTestVector[] };
}
