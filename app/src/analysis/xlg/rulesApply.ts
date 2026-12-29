// XLG-196..203, 206 add-in standards as Rules (boards 68-70): engine bindings, checks, Apply / Unapply, the run over many sources, the evidence
// stamp, risk and LD under a standard, and the release gate of a client build. Pure: JSON in, JSON out, ISO dates, calendar days; the CDs come
// in worked out (cdRegister.ts cdBook), the engines are named by a core manifest, nothing here reads the clock or a random source of its own.
import { effectiveRules, effectiveBindings, findStd, runTests, ruleState, type StandardBinding, type StandardDef, type StandardRule, type TestVectorResult } from './rulesStd.ts';
import { dotnetRandom, acumenPValue } from '../risk/acumen.ts';
import { inverse } from '../risk/sample.js';

export interface CoreManifest {
  version: string;
  engines: Record<string, Record<string, unknown[] | 'number' | 'text'>>;
  schemes: Record<string, string[]>;
}

export interface CheckedBinding extends StandardBinding {
  status: 'resolved' | 'draft' | 'unresolved';
  reason: string;
}

export interface BindingsResolution {
  rows: CheckedBinding[];
  resolved: number;
  draft: number;
  unresolved: number;
  ok: boolean;
}

export interface DriverSource {
  id?: string;
  label: string;
  approved?: string;
  [k: string]: unknown;
}

export interface CheckCdItem {
  key: string;
  required: string;
  stated?: string;
  actual?: string | null;
  forecast?: string | null;
  effective?: string;
  statedEffective?: string;
  extension?: string;
}

export interface StandardCheckResult {
  id: string;
  label: string;
  kind: string;
  result: 'pass' | 'fail' | 'warn' | 'n/a';
  detail: Record<string, unknown>;
}

export interface AppliedState {
  options: Record<string, unknown>;
  cds?: CheckCdItem[];
  checks?: StandardCheckResult[];
  dataDate?: string;
  stampOptions?: string;
  standard?: { id: string; name: string; version: string };
  stamps?: Array<Record<string, unknown>>;
  history?: Array<Record<string, unknown>>;
  [k: string]: unknown;
}

export interface ApplyRecord {
  standard: { id: string; name: string; version: string };
  state: AppliedState;
  saved: { label: string; state: AppliedState };
  history: Array<Record<string, unknown>>;
}

export interface BuildSpec {
  id: string;
  name: string;
  core: string;
  tenant: string;
  base: { id: string; version: string };
  packs: Array<{ id: string; version: string }>;
  [k: string]: unknown;
}

const DAY = 86400000;
const dayOf = (iso: string): number => { const t = Date.parse(iso + 'T00:00:00Z'); if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) || !Number.isFinite(t)) throw new Error(`not a date: ${iso}`); return Math.round(t / DAY); };
const isoOf = (d: number): string => new Date(d * DAY).toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDay = (iso?: string | null): string => (iso ? `${iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '');
const NOT_OPTIONS = new Set(['custom', 'report']);

export function resolveBindings(bindings: StandardBinding[], rules: StandardRule[], core: CoreManifest): BindingsResolution {
  const ruleBy = new Map(rules.map((r) => [r.id, r]));
  const rows: CheckedBinding[] = bindings.map((b) => {
    const bad = (reason: string): CheckedBinding => ({ ...b, status: 'unresolved', reason });
    if (b.rule && !ruleBy.has(b.rule)) return bad(`rule ${b.rule} is not in the standard`);
    if (b.engine === 'fuse') {
      const scheme = core.schemes[String(b.value.scheme)];
      if (!scheme) return bad(`scheme "${b.value.scheme}" is not installed`);
      if (b.value.metric && !scheme.includes(String(b.value.metric))) return bad(`metric "${b.value.metric}" is not in scheme ${b.value.scheme}`);
    } else {
      const eng = core.engines[b.engine];
      if (!eng) return bad(`engine ${b.engine} is not in core ${core.version}`);
      for (const [k, v] of Object.entries(b.value || {})) {
        const spec = eng[k];
        if (spec == null) return bad(`${b.engine} has no setting ${k}`);
        if (Array.isArray(spec) ? !spec.includes(v) : spec === 'number' ? !(typeof v === 'number' && Number.isFinite(v)) : typeof v !== 'string')
          return bad(`${b.engine} ${k} = ${v} is not allowed`);
      }
    }
    const rs = b.rule ? ruleState(ruleBy.get(b.rule)!).state : 'confirmed';
    if (b.engine === 'ld' && rs !== 'confirmed') return { ...b, status: 'draft', reason: `${b.rule} is ${rs}: money results leave it out` };
    return { ...b, status: 'resolved', reason: '' };
  });
  const n = (s: CheckedBinding['status']): number => rows.filter((r) => r.status === s).length;
  return { rows, resolved: n('resolved'), draft: n('draft'), unresolved: n('unresolved'), ok: n('unresolved') === 0 };
}

export const resolveDriver = (sources?: DriverSource[] | null): DriverSource | null =>
  (sources || []).filter((s) => Boolean(s.approved)).sort((a, b) => (a.approved! < b.approved! ? 1 : -1))[0] || null;

export function optionsOf(rows: CheckedBinding[], sources?: DriverSource[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const b of rows) {
    if (b.status === 'unresolved' || NOT_OPTIONS.has(b.engine) || (b.engine === 'fuse' && b.value.metric) || b.engine === 'ld') continue;
    for (const [k, v] of Object.entries(b.value)) {
      if (b.engine === 'risk' && ['p', 'iterations', 'seed'].includes(k)) { out['risk.run'] = { ...((out['risk.run'] as Record<string, unknown>) || {}), [k]: v }; continue; }
      if (b.engine === 'register' && k === 'driver') { const d = v === 'latest approved DWTS' ? resolveDriver(sources) : null; out['register.driver'] = d ? d.label : 'none'; continue; }
      out[b.engine + '.' + k] = v;
    }
  }
  return out;
}

// a CD falls in a seasonal window 'MM-DD'..'MM-DD' (the window may run over the new year)
const inWindow = (iso: string, from: string, to: string): boolean => { const md = iso.slice(5); return from <= to ? md >= from && md <= to : md >= from || md <= to; };
export function evalChecks(rules: StandardRule[], { cds = [], facts = {}, dataDate }: { cds?: CheckCdItem[]; facts?: Record<string, number>; dataDate?: string }): StandardCheckResult[] {
  const out: StandardCheckResult[] = [];
  for (const r of rules.filter((x) => x.section === 'chk' && x.kind && x.kind !== 'param')) {
    let result: StandardCheckResult['result'] = 'n/a', detail: Record<string, unknown> = {};
    if (r.kind === 'seasonal') {
      const hit = cds.filter((c) => inWindow(c.required, r.from || '', r.to || '')).map((c) => ({ key: c.key, date: c.required }));
      detail = { hit }; result = !hit.length ? 'pass' : r.value === 'error' ? 'fail' : 'warn';
    } else if (r.kind === 'cd-stated') {
      const differ = cds.filter((c) => c.stated && Math.abs(dayOf(c.required) - dayOf(c.stated)) > Number(r.value)).map((c) => ({ key: c.key, stated: c.stated, computed: c.required }));
      detail = { differ }; result = differ.length ? 'fail' : 'pass';
    } else if (r.kind === 'cd-float') {
      const open = cds.filter((c) => !c.actual && c.forecast);
      const short = open.map((c) => ({ key: c.key, forecast: c.forecast, required: c.required, float: dayOf(c.required) - dayOf(c.forecast!) })).filter((c) => c.float < Number(r.value));
      detail = { short }; result = !open.length ? 'n/a' : short.length ? 'fail' : 'pass';
    } else if (r.kind === 'cd-met' && dataDate) {
      const lo = dayOf(dataDate) - Number(r.value), done = cds.filter((c) => c.actual && dayOf(c.actual) > lo && dayOf(c.actual) <= dayOf(dataDate));
      const met = done.map((c) => ({ key: c.key, actual: c.actual, required: c.required, early: dayOf(c.required) - dayOf(c.actual!) }));
      detail = { met }; result = !met.length ? 'n/a' : met.some((c) => c.early < 0) ? 'fail' : 'pass';
    } else if (r.kind === 'metric' && r.metric) {
      const v = facts[r.metric];
      if (typeof v === 'number') { detail = { value: v, limit: r.value }; result = (r.min ? v < Number(r.value) : v > Number(r.value)) ? 'fail' : 'pass'; }
    }
    out.push({ id: r.id, label: r.label, kind: r.kind!, result, detail });
  }
  return out;
}

export function diffStates(before: AppliedState, after: AppliedState) {
  const keys = [...new Set([...Object.keys(before.options || {}), ...Object.keys(after.options || {})])];
  const options = keys.filter((k) => JSON.stringify(before.options[k]) !== JSON.stringify(after.options[k])).map((k) => ({ key: k, now: before.options[k] ?? null, after: after.options[k] ?? null }));
  const was = new Map((before.cds || []).map((c) => [c.key, c]));
  const cds = (after.cds || []).filter((c) => was.has(c.key) && was.get(c.key)!.required !== c.required).map((c) => ({
    key: c.key, now: was.get(c.key)!.required, after: c.required, delta: dayOf(c.required) - dayOf(was.get(c.key)!.required),
    term: c.effective && c.statedEffective && c.effective !== c.statedEffective ? { what: 'chain', effective: c.effective, stated: c.statedEffective } : { what: 'adjustments' },
  }));
  const res = new Map((before.checks || []).map((c) => [c.id, c.result]));
  const isFail = (x: string | undefined): boolean => x === 'fail';
  return { options, cds, moved: cds.length, of: (after.cds || []).length,
    fail: (after.checks || []).filter((c) => isFail(c.result) && !isFail(res.get(c.id))), pass: (after.checks || []).filter((c) => !isFail(c.result) && isFail(res.get(c.id))) };
}

export function stampOf({ standard, cd, rule, extension, driver, forecast, options, dataDate, runAt, core }: {
  standard: { name: string; version: string };
  cd: string;
  rule: string;
  extension?: string | null;
  driver?: string | null;
  forecast?: string | null;
  options?: string;
  dataDate?: string;
  runAt: string;
  core: string;
}) {
  const ext = extension || 'no extension';
  const text = [`${standard.name} ${standard.version}`, rule, ext, `${driver || 'no driver'}${forecast ? ' forecast ' + fmtDay(forecast) : ''}`, fmtDay(dataDate)].join(' / ');
  return { standard: `${standard.name} ${standard.version}`, cd, rule, extension: ext, driver: driver || null, forecast: forecast || null, options: options || '', dataDate, runAt, core, text };
}

export function applyStandard({ std, tests, bindings, before, after, runAt, core = '', rule = 'CD-07' }: {
  std: Pick<StandardDef, 'id' | 'name' | 'version'>;
  tests: TestVectorResult[];
  bindings: BindingsResolution;
  before: AppliedState;
  after: AppliedState;
  runAt: string;
  core?: string;
  rule?: string;
}): { ok: false; step: 1 | 2; reason: string } | { ok: true; record: ApplyRecord } {
  const failing = tests.filter((t) => !t.pass).map((t) => t.id);
  if (failing.length) return { ok: false, step: 1, reason: `test vectors failing: ${failing.join(', ')}` };
  if (!bindings.ok) return { ok: false, step: 2, reason: 'unresolved: ' + bindings.rows.filter((b) => b.status === 'unresolved').map((b) => `${b.id} (${b.reason})`).join('; ') };
  const standard = { id: std.id, name: std.name, version: std.version };
  const driver = after.options['register.driver'] && after.options['register.driver'] !== 'none' ? String(after.options['register.driver']) : null;
  const stamps = (after.cds || []).map((c) => stampOf({ standard, cd: c.key, rule, extension: c.extension, driver, forecast: c.forecast, options: after.stampOptions, dataDate: after.dataDate, runAt, core }));
  const label = `before ${std.name} ${std.version}`;
  const state: AppliedState = { ...after, standard, stamps };
  return { ok: true, record: { standard, state, saved: { label, state: before }, history: [...(before.history || []), { kind: 'saved', label, at: runAt }, { kind: 'applied', standard, at: runAt, state }] } };
}
export function unapply(record: ApplyRecord | null | undefined, at: string): { state: AppliedState; history: Array<Record<string, unknown>> } {
  if (!record || !record.saved) throw new Error('nothing to unapply: no version was saved before Apply');
  return { state: record.saved.state, history: [...record.history, { kind: 'unapplied', standard: record.standard, at }] };
}

export function riskRun({ cds, dataDate, iterations, seed, spread, p = [50, 80, 90] }: {
  cds: Array<{ key: string; required: string; forecast: string }>;
  dataDate: string;
  iterations: number;
  seed: number;
  spread: { min: number; max: number };
  p?: number[];
}) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error(`iterations must be a whole number above 0: ${iterations}`);
  if (!Number.isInteger(seed)) throw new Error(`seed must be a whole number: ${seed}`);
  const rnd = dotnetRandom(seed), d0 = dayOf(dataDate), spec = { dist: 'tri', o: spread.min / 100, ml: 0, p: spread.max / 100 };
  const rows = cds.map((c) => ({ c, rem: Math.max(0, dayOf(c.forecast) - d0), s: [] as number[] }));
  for (let i = 0; i < iterations; i++) for (const r of rows) r.s.push(d0 + r.rem * (1 + (inverse(spec, rnd()) as number)));
  return rows.map(({ c, s }) => {
    s.sort((x, y) => x - y);
    const req = dayOf(c.required) + 1; // finishing during the required day meets it
    return { key: c.key, ...Object.fromEntries(p.map((q) => ['p' + q, isoOf(Math.round(acumenPValue(s, q)))])), meet: s.filter((x) => x < req).length / s.length };
  });
}

export function ldTotal({ lines, rate, cap }: { lines: Array<{ key: string; days: number }>; rate: StandardRule; cap?: StandardRule | null }) {
  if (ruleState(rate).state !== 'confirmed') return { lines: lines.map((l) => ({ ...l, amount: null as number | null })), total: null as number | null, capApplied: false, flagged: true, reason: `${rate.id} is not confirmed: no LD amount` };
  const ls = lines.map((l) => ({ ...l, amount: Math.max(0, l.days) * Number(rate.value) })), sum = ls.reduce((s, l) => s + l.amount, 0);
  const capOk = Boolean(cap && ruleState(cap).state === 'confirmed');
  return { lines: ls, total: capOk && cap ? Math.min(sum, Number(cap.value)) : sum, capApplied: capOk && !!cap && sum > Number(cap.value), flagged: !!cap && !capOk,
    reason: cap && !capOk ? `${cap.id} cap is ${ruleState(cap).state}: total printed uncapped` : '' };
}

export function runRows(lib: StandardDef[], std: StandardDef, sources: Array<{ id: string; label: string; field?: string; error?: string; cds?: number; fail?: number; note?: string }>) {
  return sources.map((s) => {
    const row = { id: s.id, label: s.label, cds: null as number | null, fail: null as number | null, result: 'error' as 'ok' | 'error', note: '' };
    if (s.field && std.field && s.field !== std.field) {
      const right = lib.find((x) => x.field === s.field && x.tenant === std.tenant);
      return { ...row, note: `wrong standard: ${s.field} projects take ${right ? right.name : 'their own standard'}` };
    }
    if (s.error) return { ...row, note: s.error };
    return { ...row, cds: s.cds ?? null, fail: s.fail ?? null, result: 'ok' as const, note: s.note || '' };
  });
}

export const BIND_COLUMNS: Record<string, string[]> = { cpm: ['spider-cpm'], rsc: ['spider-rsc'], airl: ['airl'], p6: ['p6'], fuse: ['fuse', 'custom'], risk: ['risk'], ld: ['ld'], rpt: ['report'] };
export function bindsRow(rows: CheckedBinding[]): Record<string, 'bound' | 'draft' | null> {
  return Object.fromEntries(Object.entries(BIND_COLUMNS).map(([col, engines]) => {
    const bs = rows.filter((b) => engines.includes(b.engine));
    return [col, !bs.length ? null : bs.some((b) => b.status !== 'resolved') ? 'draft' : 'bound'];
  })) as Record<string, 'bound' | 'draft' | null>;
}

export function releaseGate(lib: StandardDef[], build: BuildSpec, core: CoreManifest) {
  const refs = [build.base, ...build.packs];
  const packs: Array<{ id: string; name: string; version: string; kind: string; tenant: string; tests: number; pass: number; unresolved: string[] }> = [];
  for (const ref of refs) {
    const std = findStd(lib, ref.id, ref.version);
    if (!std) throw new Error(`${build.name}: ${ref.id} ${ref.version} is not in the library`);
    const rules = effectiveRules(lib, std).rules, b = resolveBindings(effectiveBindings(lib, std), rules, core), t = runTests(rules, std.tests);
    packs.push({ id: std.id, name: std.name, version: std.version, kind: std.kind || std.level, tenant: std.tenant, tests: t.length, pass: t.filter((x) => x.pass).length, unresolved: b.rows.filter((x) => x.status === 'unresolved').map((x) => x.id) });
  }
  const vectors = { pass: packs.reduce((s, p) => s + p.pass, 0), total: packs.reduce((s, p) => s + p.tests, 0) };
  const unresolved = packs.flatMap((p) => p.unresolved.map((id) => `${p.name} ${id}`));
  const foreign = packs.filter((p) => p.tenant !== build.tenant && p.tenant !== 'shipped').map((p) => p.name);
  return { packs, vectors, bindings: { ok: !unresolved.length, unresolved }, foreign, contract: packs.some((p) => p.kind === 'contract'),
    ok: vectors.pass === vectors.total && !unresolved.length && !foreign.length };
}
