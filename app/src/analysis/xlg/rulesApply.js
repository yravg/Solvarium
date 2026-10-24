// XLG-196..203, 206 add-in standards as Rules (boards 68-70): engine bindings, checks, Apply / Unapply, the run over many sources, the evidence
// stamp, risk and LD under a standard, and the release gate of a client build. Pure: JSON in, JSON out, ISO dates, calendar days; the CDs come
// in worked out (cdRegister.js cdBook), the engines are named by a core manifest, nothing here reads the clock or a random source of its own.
//
// core: { version ('2026.10'), engines: { [engine]: { [setting]: [allowed] | 'number' | 'text' } }, schemes: { [name]: [metric name] } }
// binding: { id, rule (rule id | null), engine, value: { [setting]: v }, source } (rulesStd.effectiveBindings)
// resolveBindings(bindings, rules, core) -> { rows: [binding + { status: 'resolved' | 'draft' | 'unresolved', reason }], resolved, draft, unresolved, ok }
//   unresolved = engine missing, a setting the engine does not know or a value it does not allow, a scheme or metric missing; draft = an LD
//   (money) binding whose rule is not confirmed: it runs uncapped and flagged, never as a money total.
// optionsOf(rows, sources) -> { 'engine.setting': value } of the resolved / draft engine bindings (check bindings, custom checks and report formats
//   are not options); the risk run settings are one option 'risk.run'; the driver resolves to the latest approved source label.
// evalChecks(rules, { cds, facts, dataDate }) -> [{ id, label, kind, result: 'pass' | 'fail' | 'warn' | 'n/a', detail }]
//   cd: { key, required, stated, actual?, forecast? (driver; absent without one) }; facts: { [metric]: value } of the schedule's checks
// diffStates(before, after) -> { options: [{ key, now, after }], cds: [{ key, now, after, delta, term }], moved, of, fail: [check], pass: [check] }
// applyStandard({ std, tests, bindings, before, after, runAt }) -> { ok: false, step (1 vectors | 2 bindings), reason } | { ok: true, record }
//   record = { standard, state: after + stamps, saved: { label: 'before <name> <version>', state: before }, history }; unapply(record) -> { state, history }
// stampOf({ standard, cd, rule, extension, driver, forecast, options, dataDate, runAt, core }) -> { ...fields, text }
// riskRun({ cds: [{ key, required, forecast }], dataDate, iterations, seed, spread: { min, max } (% of remaining), p: [50, 80, 90] })
//   -> [{ key, p50, p80, p90, meet }] Acumen's sampler (.NET Random(seed), triangular, P-value = mean of the 1 % window): same seed, same run
// ldTotal({ lines: [{ key, days }], rate: rule, cap: rule }) -> { lines: [{ key, days, amount }], total, capApplied, flagged, reason }
// runRows(lib, std, sources) -> [{ id, label, cds, fail, result: 'ok' | 'error', note }] one row per source, an unsolvable source is its error
// bindsRow(rows) -> { [column]: 'bound' | 'draft' | null }; releaseGate(lib, build, core) -> { packs, vectors, bindings, foreign, contract, ok }
import { effectiveRules, effectiveBindings, findStd, runTests, ruleState } from './rulesStd.js';
import { dotnetRandom, acumenPValue } from '../risk/acumen.js';
import { inverse } from '../risk/sample.js';

const DAY = 86400000;
const dayOf = (iso) => { const t = Date.parse(iso + 'T00:00:00Z'); if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) || !Number.isFinite(t)) throw new Error(`not a date: ${iso}`); return Math.round(t / DAY); };
const isoOf = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDay = (iso) => (iso ? `${iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '');
const NOT_OPTIONS = new Set(['custom', 'report']);

export function resolveBindings(bindings, rules, core) {
  const ruleBy = new Map(rules.map((r) => [r.id, r]));
  const rows = bindings.map((b) => {
    const bad = (reason) => ({ ...b, status: 'unresolved', reason });
    if (b.rule && !ruleBy.has(b.rule)) return bad(`rule ${b.rule} is not in the standard`);
    if (b.engine === 'fuse') {
      const scheme = core.schemes[b.value.scheme];
      if (!scheme) return bad(`scheme "${b.value.scheme}" is not installed`);
      if (b.value.metric && !scheme.includes(b.value.metric)) return bad(`metric "${b.value.metric}" is not in scheme ${b.value.scheme}`);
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
    const rs = b.rule ? ruleState(ruleBy.get(b.rule)).state : 'confirmed';
    if (b.engine === 'ld' && rs !== 'confirmed') return { ...b, status: 'draft', reason: `${b.rule} is ${rs}: money results leave it out` };
    return { ...b, status: 'resolved', reason: '' };
  });
  const n = (s) => rows.filter((r) => r.status === s).length;
  return { rows, resolved: n('resolved'), draft: n('draft'), unresolved: n('unresolved'), ok: n('unresolved') === 0 };
}

export const resolveDriver = (sources) => (sources || []).filter((s) => s.approved).sort((a, b) => (a.approved < b.approved ? 1 : -1))[0] || null;

export function optionsOf(rows, sources) {
  const out = {};
  for (const b of rows) {
    if (b.status === 'unresolved' || NOT_OPTIONS.has(b.engine) || (b.engine === 'fuse' && b.value.metric) || b.engine === 'ld') continue;
    for (const [k, v] of Object.entries(b.value)) {
      if (b.engine === 'risk' && ['p', 'iterations', 'seed'].includes(k)) { out['risk.run'] = { ...(out['risk.run'] || {}), [k]: v }; continue; }
      if (b.engine === 'register' && k === 'driver') { const d = v === 'latest approved DWTS' ? resolveDriver(sources) : null; out['register.driver'] = d ? d.label : 'none'; continue; }
      out[b.engine + '.' + k] = v;
    }
  }
  return out;
}

// a CD falls in a seasonal window 'MM-DD'..'MM-DD' (the window may run over the new year)
const inWindow = (iso, from, to) => { const md = iso.slice(5); return from <= to ? md >= from && md <= to : md >= from || md <= to; };
export function evalChecks(rules, { cds = [], facts = {}, dataDate }) {
  const out = [];
  for (const r of rules.filter((x) => x.section === 'chk' && x.kind && x.kind !== 'param')) {
    let result = 'n/a', detail = {};
    if (r.kind === 'seasonal') {
      const hit = cds.filter((c) => inWindow(c.required, r.from, r.to)).map((c) => ({ key: c.key, date: c.required }));
      detail = { hit }; result = !hit.length ? 'pass' : r.value === 'error' ? 'fail' : 'warn';
    } else if (r.kind === 'cd-stated') {
      const differ = cds.filter((c) => c.stated && Math.abs(dayOf(c.required) - dayOf(c.stated)) > r.value).map((c) => ({ key: c.key, stated: c.stated, computed: c.required }));
      detail = { differ }; result = differ.length ? 'fail' : 'pass';
    } else if (r.kind === 'cd-float') {
      const open = cds.filter((c) => !c.actual && c.forecast);
      const short = open.map((c) => ({ key: c.key, forecast: c.forecast, required: c.required, float: dayOf(c.required) - dayOf(c.forecast) })).filter((c) => c.float < r.value);
      detail = { short }; result = !open.length ? 'n/a' : short.length ? 'fail' : 'pass';
    } else if (r.kind === 'cd-met') {
      const lo = dayOf(dataDate) - r.value, done = cds.filter((c) => c.actual && dayOf(c.actual) > lo && dayOf(c.actual) <= dayOf(dataDate));
      const met = done.map((c) => ({ key: c.key, actual: c.actual, required: c.required, early: dayOf(c.required) - dayOf(c.actual) }));
      detail = { met }; result = !met.length ? 'n/a' : met.some((c) => c.early < 0) ? 'fail' : 'pass';
    } else if (r.kind === 'metric') {
      const v = facts[r.metric];
      if (typeof v === 'number') { detail = { value: v, limit: r.value }; result = (r.min ? v < r.value : v > r.value) ? 'fail' : 'pass'; }
    }
    out.push({ id: r.id, label: r.label, kind: r.kind, result, detail });
  }
  return out;
}

export function diffStates(before, after) {
  const keys = [...new Set([...Object.keys(before.options || {}), ...Object.keys(after.options || {})])];
  const options = keys.filter((k) => JSON.stringify(before.options[k]) !== JSON.stringify(after.options[k])).map((k) => ({ key: k, now: before.options[k] ?? null, after: after.options[k] ?? null }));
  const was = new Map((before.cds || []).map((c) => [c.key, c]));
  const cds = (after.cds || []).filter((c) => was.has(c.key) && was.get(c.key).required !== c.required).map((c) => ({
    key: c.key, now: was.get(c.key).required, after: c.required, delta: dayOf(c.required) - dayOf(was.get(c.key).required),
    term: c.effective && c.statedEffective && c.effective !== c.statedEffective ? { what: 'chain', effective: c.effective, stated: c.statedEffective } : { what: 'adjustments' },
  }));
  const res = new Map((before.checks || []).map((c) => [c.id, c.result]));
  const isFail = (x) => x === 'fail';
  return { options, cds, moved: cds.length, of: (after.cds || []).length,
    fail: (after.checks || []).filter((c) => isFail(c.result) && !isFail(res.get(c.id))), pass: (after.checks || []).filter((c) => !isFail(c.result) && isFail(res.get(c.id))) };
}

export function stampOf({ standard, cd, rule, extension, driver, forecast, options, dataDate, runAt, core }) {
  const ext = extension || 'no extension';
  const text = [`${standard.name} ${standard.version}`, rule, ext, `${driver || 'no driver'}${forecast ? ' forecast ' + fmtDay(forecast) : ''}`, fmtDay(dataDate)].join(' / ');
  return { standard: `${standard.name} ${standard.version}`, cd, rule, extension: ext, driver: driver || null, forecast: forecast || null, options: options || '', dataDate, runAt, core, text };
}

export function applyStandard({ std, tests, bindings, before, after, runAt, core = '', rule = 'CD-07' }) {
  const failing = tests.filter((t) => !t.pass).map((t) => t.id);
  if (failing.length) return { ok: false, step: 1, reason: `test vectors failing: ${failing.join(', ')}` };
  if (!bindings.ok) return { ok: false, step: 2, reason: 'unresolved: ' + bindings.rows.filter((b) => b.status === 'unresolved').map((b) => `${b.id} (${b.reason})`).join('; ') };
  const standard = { id: std.id, name: std.name, version: std.version };
  const driver = after.options['register.driver'] && after.options['register.driver'] !== 'none' ? after.options['register.driver'] : null;
  const stamps = (after.cds || []).map((c) => stampOf({ standard, cd: c.key, rule, extension: c.extension, driver, forecast: c.forecast, options: after.stampOptions, dataDate: after.dataDate, runAt, core }));
  const label = `before ${std.name} ${std.version}`;
  const state = { ...after, standard, stamps };
  return { ok: true, record: { standard, state, saved: { label, state: before }, history: [...(before.history || []), { kind: 'saved', label, at: runAt }, { kind: 'applied', standard, at: runAt, state }] } };
}
export function unapply(record, at) {
  if (!record || !record.saved) throw new Error('nothing to unapply: no version was saved before Apply');
  return { state: record.saved.state, history: [...record.history, { kind: 'unapplied', standard: record.standard, at }] };
}

export function riskRun({ cds, dataDate, iterations, seed, spread, p = [50, 80, 90] }) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error(`iterations must be a whole number above 0: ${iterations}`);
  if (!Number.isInteger(seed)) throw new Error(`seed must be a whole number: ${seed}`);
  const rnd = dotnetRandom(seed), d0 = dayOf(dataDate), spec = { dist: 'tri', o: spread.min / 100, ml: 0, p: spread.max / 100 };
  const rows = cds.map((c) => ({ c, rem: Math.max(0, dayOf(c.forecast) - d0), s: [] }));
  for (let i = 0; i < iterations; i++) for (const r of rows) r.s.push(d0 + r.rem * (1 + inverse(spec, rnd())));
  return rows.map(({ c, s }) => {
    s.sort((x, y) => x - y);
    const req = dayOf(c.required) + 1; // finishing during the required day meets it
    return { key: c.key, ...Object.fromEntries(p.map((q) => ['p' + q, isoOf(Math.round(acumenPValue(s, q)))])), meet: s.filter((x) => x < req).length / s.length };
  });
}

export function ldTotal({ lines, rate, cap }) {
  if (ruleState(rate).state !== 'confirmed') return { lines: lines.map((l) => ({ ...l, amount: null })), total: null, capApplied: false, flagged: true, reason: `${rate.id} is not confirmed: no LD amount` };
  const ls = lines.map((l) => ({ ...l, amount: Math.max(0, l.days) * rate.value })), sum = ls.reduce((s, l) => s + l.amount, 0);
  const capOk = cap && ruleState(cap).state === 'confirmed';
  return { lines: ls, total: capOk ? Math.min(sum, cap.value) : sum, capApplied: !!capOk && sum > cap.value, flagged: !!cap && !capOk,
    reason: cap && !capOk ? `${cap.id} cap is ${ruleState(cap).state}: total printed uncapped` : '' };
}

export function runRows(lib, std, sources) {
  return sources.map((s) => {
    const row = { id: s.id, label: s.label, cds: null, fail: null, result: 'error', note: '' };
    if (s.field && std.field && s.field !== std.field) {
      const right = lib.find((x) => x.field === s.field && x.tenant === std.tenant);
      return { ...row, note: `wrong standard: ${s.field} projects take ${right ? right.name : 'their own standard'}` };
    }
    if (s.error) return { ...row, note: s.error };
    return { ...row, cds: s.cds, fail: s.fail, result: 'ok', note: s.note || '' };
  });
}

export const BIND_COLUMNS = { cpm: ['spider-cpm'], rsc: ['spider-rsc'], airl: ['airl'], p6: ['p6'], fuse: ['fuse', 'custom'], risk: ['risk'], ld: ['ld'], rpt: ['report'] };
export function bindsRow(rows) {
  return Object.fromEntries(Object.entries(BIND_COLUMNS).map(([col, engines]) => {
    const bs = rows.filter((b) => engines.includes(b.engine));
    return [col, !bs.length ? null : bs.some((b) => b.status !== 'resolved') ? 'draft' : 'bound'];
  }));
}

export function releaseGate(lib, build, core) {
  const refs = [build.base, ...build.packs], packs = [];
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
