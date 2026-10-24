// XLG-187..195, 204, 205 add-in standards as Rules (boards 66, 67, 70): the library, inheritance, validation and test vectors. Pure: JSON in,
// JSON out, ISO dates, calendar days; nothing here reads a schedule. Engine bindings, Apply and builds are in rulesApply.js.
//
// standard: { id, name, level ('company' | 'client' | 'project' | 'shipped'), tenant, version (semver), effective, owner, parent?: { id, version },
//   sources: [text], rights: { editors: [user], viewers: [user] }, state? ('superseded' | ...), rules: [rule], bindings: [binding], tests: [vector] }
//   A standard stores only its own rules and the ones it overrides; the rules in effect are the chain company > client > project, the lowest wins.
// rule: { id ('CD-05'), section (SECTIONS), label, value (number | text), unit, range ([lo, hi] | [option] | null), clause, draft? (reason),
//   code? (cdRules adjustment code), phase? (CD base months of a phase), round? ('nearest' | 'up', ADJ-01 km), readings?: [{ party, days, ref, default? }] }
// vector: { id, kind: 'edate' | 'cd' | 'chain' | 'km' | 'rule', input, expected, note }: a worked example; months given as a rule id read that rule.
//
// effectiveRules(lib, std)  -> { chain: [{ id, name, version, level }], rules: [rule + { origin ('inherited' | 'overridden' | 'own'), from (standard name),
//   replaces?: { name, version, value } }], counts: { inherited, overridden, own, total } }
// effectiveBindings(lib, std) -> bindings merged the same way (by id, the lowest level wins)
// sectionCounts(rules) -> { [section]: n }
// ruleState(rule) -> { state: 'confirmed' | 'draft' | 'out', reason }: out = value outside its range or options (blocks save); draft = no clause or a
//   draft reason (draft rules run, money results that use them are left out); validate(rules) -> { confirmed, draft, out, blocked, rows }
// catalogueOf(rules, { reading? }) -> cdRules catalogue { [code]: { label, days, unit } } (a disputed rule takes its default reading, or `reading`)
// monthsOf(rules) -> { [phase]: months }; kmQty(rules, km) -> whole units of ADJ-01 for a pipeline length
// runTests(rules, tests) -> [{ id, note, expected, got, pass, error? }]; chainTests(lib, std) -> the vectors of the standard and its parents
// editRule(lib, std, ruleId, patch, user) -> { ok, std, rule, tests, validation } | { ok: false, error }: an edit that fails a vector keeps the rule draft
// canSave(lib, std) -> { ok, out: [id], failing: [id] }
// listFor(lib, tenant) -> { rows: [standard] of that tenant plus the shipped packs, hidden: n }; canEdit(std, user)
// overridesOf(lib, std) -> [{ id, label, parent: { name, version, value }, value, effect }]; removeOverride(std, ruleId) -> std without that rule
// rulesChanged(lib, from, to) -> [{ id, label, from: rule | null, to: rule | null }]; upgradePin(pins, project, version) -> new pins (only that project moves)
// toSolstd(lib, std) / fromSolstd(obj, tenant) -> the sharing file's JSON part; an import is a flat copy owned by the importing tenant.
// semverCmp(a, b) -> -1 | 0 | 1; newerOf(lib, id, version) -> the newest version above, or null
// Throws on a missing parent, an inheritance cycle, an unknown rule or a malformed rule (imported files are a trust boundary).

import { edate, cdFromNtp, ntpChain } from './cdRules.js';

export const SECTIONS = ['cd', 'adj', 'kd', 'sub', 'chk', 'eng', 'risk', 'rpt'];
const ID = /^[A-Z]{2,4}-[A-Z0-9]{1,3}$/;

export function semverCmp(a, b) {
  const p = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(String(v)); if (!m) throw new Error(`not a version: ${v}`); return [+m[1], +m[2], +m[3], m[4] ? 0 : 1]; };
  const x = p(a), y = p(b);
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
export const findStd = (lib, id, version) => lib.find((s) => s.id === id && s.version === version) || null;
export const newerOf = (lib, id, version) => lib.filter((s) => s.id === id && s.state !== 'superseded' && semverCmp(s.version, version) > 0)
  .sort((a, b) => semverCmp(b.version, a.version))[0] || null;

function chainOf(lib, std) {
  const out = [std];
  for (let s = std; s.parent;) {
    const p = findStd(lib, s.parent.id, s.parent.version);
    if (!p) throw new Error(`${s.name} ${s.version}: parent ${s.parent.id} ${s.parent.version} is not in the library`);
    if (out.includes(p)) throw new Error(`${std.name}: inheritance cycle`);
    out.unshift(p); s = p;
  }
  return out;
}
function merge(lib, std, field) {
  const chain = chainOf(lib, std), byId = new Map();
  for (const s of chain) for (const r of s[field] || []) {
    const prev = byId.get(r.id);
    byId.set(r.id, { ...r, origin: prev ? 'overridden' : s === std ? 'own' : 'inherited', from: s.name, fromVersion: s.version,
      ...(prev ? { replaces: prev.replaces || { name: prev.from, version: prev.fromVersion, value: prev.value } } : {}) });
  }
  return { chain, items: [...byId.values()] };
}
export function effectiveRules(lib, std) {
  const { chain, items } = merge(lib, std, 'rules');
  const rules = items.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const n = (o) => rules.filter((r) => r.origin === o).length;
  return { chain: chain.map((s) => ({ id: s.id, name: s.name, version: s.version, level: s.level })), rules,
    counts: { inherited: n('inherited'), overridden: n('overridden'), own: n('own'), total: rules.length } };
}
export const effectiveBindings = (lib, std) => merge(lib, std, 'bindings').items;
export const sectionCounts = (rules) => Object.fromEntries(SECTIONS.map((s) => [s, rules.filter((r) => r.section === s).length]));

function checkRule(r) {
  if (!r || typeof r !== 'object' || !ID.test(String(r.id))) throw new Error(`not a rule id: ${r && r.id}`);
  if (!SECTIONS.includes(r.section)) throw new Error(`${r.id}: unknown section ${r.section}`);
  if (typeof r.value !== 'number' && typeof r.value !== 'string') throw new Error(`${r.id}: value must be a number or text`);
  if (r.range != null && !Array.isArray(r.range)) throw new Error(`${r.id}: range must be [lo, hi] or a list of options`);
  return r;
}
export function ruleState(r) {
  checkRule(r);
  const g = r.range;
  if (g && g.length === 2 && typeof g[0] === 'number' && typeof g[1] === 'number') {
    if (typeof r.value !== 'number' || r.value < g[0] || r.value > g[1]) return { state: 'out', reason: `${r.value} outside ${g[0]}-${g[1]}` };
  } else if (g && g.length && !g.includes(r.value)) return { state: 'out', reason: `${r.value} not one of ${g.join(', ')}` };
  if (r.draft) return { state: 'draft', reason: r.draft };
  if (!r.clause) return { state: 'draft', reason: 'no clause' };
  return { state: 'confirmed', reason: '' };
}
export function validate(rules) {
  const rows = rules.map((r) => ({ id: r.id, ...ruleState(r) }));
  const n = (s) => rows.filter((x) => x.state === s).length;
  return { confirmed: n('confirmed'), draft: n('draft'), out: n('out'), blocked: n('out') > 0, rows };
}

const ruleOf = (rules, id) => { const r = rules.find((x) => x.id === id); if (!r) throw new Error(`unknown rule: ${id}`); return r; };
export function catalogueOf(rules, { reading = null } = {}) {
  const cat = {};
  for (const r of rules) if (r.code) {
    const rd = r.readings && (r.readings.find((x) => x.party === reading) || r.readings.find((x) => x.default));
    cat[r.code] = { label: r.label, days: rd ? rd.days : r.value, unit: r.unit };
  }
  return cat;
}
export const monthsOf = (rules) => Object.fromEntries(rules.filter((r) => r.section === 'cd' && r.phase).map((r) => [r.phase, r.value]));
export function kmQty(rules, km) {
  const r = ruleOf(rules, 'ADJ-01'), over = Math.max(0, km - 7);
  return r.round === 'up' ? Math.ceil(over - 1e-9) : Math.round(over);
}

function runOne(rules, v) {
  const months = (m) => (typeof m === 'string' ? ruleOf(rules, m).value : m);
  const items = (list, struck = []) => (list || []).map(([code, qty], i) => ({ code, qty, ...(struck.includes(i) ? { struck: 'struck' } : {}) }));
  const i = v.input || {};
  if (v.kind === 'edate') return edate(i.date, months(i.months));
  if (v.kind === 'chain') return ntpChain([{ id: 'a', stated: i.stated, interval: i.interval }, { id: 'b', interval: 0 }])[1].computed;
  if (v.kind === 'km') return kmQty(rules, i.km);
  if (v.kind === 'rule') return ruleOf(rules, i.rule).value;
  if (v.kind === 'cd') {
    const ph = monthsOf(rules)[i.phase];
    if (ph == null) throw new Error(`no CD base months for phase ${i.phase}`);
    const r = cdFromNtp({ effective: i.effective, months: ph, first: items(i.first), further: items(i.further, i.struck) }, catalogueOf(rules));
    return Object.fromEntries(Object.keys(v.expected).map((k) => [k, r[k]]));
  }
  throw new Error(`unknown vector kind: ${v.kind}`);
}
export function runTests(rules, tests) {
  return (tests || []).map((v) => {
    try { const got = runOne(rules, v); return { id: v.id, note: v.note || '', expected: v.expected, got, pass: JSON.stringify(got) === JSON.stringify(v.expected) }; }
    catch (e) { return { id: v.id, note: v.note || '', expected: v.expected, got: null, pass: false, error: e.message }; }
  });
}
export const chainTests = (lib, std) => chainOf(lib, std).flatMap((s) => s.tests || []);

export const canEdit = (std, user) => !!(std.rights && (std.rights.editors || []).includes(user));
export function editRule(lib, std, ruleId, patch, user) {
  if (!canEdit(std, user)) return { ok: false, error: `${user} is a viewer of ${std.name} and cannot edit a rule` };
  const base = effectiveRules(lib, std).rules.find((r) => r.id === ruleId);
  if (!base) return { ok: false, error: `unknown rule: ${ruleId}` };
  const { origin, from, fromVersion, replaces, ...plain } = base;
  const own = (std.rules || []).find((r) => r.id === ruleId);
  let rule = checkRule({ ...(own || plain), ...patch });
  const next = (r) => ({ ...std, rules: [...(std.rules || []).filter((x) => x.id !== ruleId), r] });
  const swap = (x) => (x === std ? next(rule) : x);
  const tests = runTests(effectiveRules(lib.map(swap), next(rule)).rules, chainTests(lib.map(swap), next(rule)));
  const failing = tests.filter((t) => !t.pass).map((t) => t.id);
  if (failing.length) rule = { ...rule, draft: `${failing.join(', ')} fails` };
  else if (own && own.draft && /fails$/.test(own.draft)) { const { draft, ...rest } = rule; rule = rest; }
  const out = next(rule);
  return { ok: true, std: out, rule, tests, validation: validate(effectiveRules(lib.map((x) => (x === std ? out : x)), out).rules) };
}
export function canSave(lib, std) {
  const v = validate(effectiveRules(lib, std).rules), t = runTests(effectiveRules(lib, std).rules, chainTests(lib, std));
  const out = v.rows.filter((r) => r.state === 'out').map((r) => r.id), failing = t.filter((x) => !x.pass).map((x) => x.id);
  return { ok: !out.length && !failing.length, out, failing };
}

export function listFor(lib, tenant) {
  const rows = lib.filter((s) => s.tenant === tenant || s.tenant === 'shipped');
  return { rows, hidden: lib.length - rows.length };
}
export function overridesOf(lib, std) {
  return effectiveRules(lib, std).rules.filter((r) => r.origin === 'overridden' && r.from === std.name)
    .map((r) => ({ id: r.id, label: r.label, parent: r.replaces, value: r.value, effect: r.effect || '' }));
}
export const removeOverride = (std, ruleId) => ({ ...std, rules: (std.rules || []).filter((r) => r.id !== ruleId) });

const plain = ({ origin, from, fromVersion, replaces, ...r }) => r;
export function rulesChanged(lib, a, b) {
  const x = new Map(effectiveRules(lib, a).rules.map((r) => [r.id, plain(r)])), y = new Map(effectiveRules(lib, b).rules.map((r) => [r.id, plain(r)]));
  return [...new Set([...x.keys(), ...y.keys()])].filter((id) => JSON.stringify(x.get(id)) !== JSON.stringify(y.get(id)))
    .map((id) => ({ id, label: (y.get(id) || x.get(id)).label, from: x.get(id) || null, to: y.get(id) || null }));
}
export const upgradePin = (pins, project, version) => pins.map((p) => (p.project === project ? { ...p, pinned: version } : p));

export const SOLSTD = 'solvarium.standard';
export function toSolstd(lib, std) {
  return { format: SOLSTD, version: 1, standard: { id: std.id, name: std.name, level: std.level, kind: std.kind || '', field: std.field || '', version: std.version, effective: std.effective, owner: std.owner,
    sources: std.sources || [], from: { tenant: std.tenant, chain: effectiveRules(lib, std).chain.map((c) => `${c.name} ${c.version}`) } },
  rules: effectiveRules(lib, std).rules.map(plain), bindings: effectiveBindings(lib, std).map(plain), tests: chainTests(lib, std) };
}
export function fromSolstd(obj, tenant, user) {
  if (!obj || obj.format !== SOLSTD || obj.version !== 1) throw new Error('not a Solvarium standard file (format solvarium.standard, version 1)');
  const s = obj.standard || {};
  if (!s.id || !s.name || typeof s.id !== 'string' || typeof s.name !== 'string') throw new Error('standard without id or name');
  if (s.sources != null && !(Array.isArray(s.sources) && s.sources.every((x) => typeof x === 'string'))) throw new Error('sources must be a list of text');
  semverCmp(s.version, '0.0.0');
  if (!Array.isArray(obj.rules) || !Array.isArray(obj.bindings) || !Array.isArray(obj.tests)) throw new Error('rules, bindings and tests must be lists');
  const ids = new Set();
  for (const r of obj.rules) { checkRule(r); if (ids.has(r.id)) throw new Error(`rule ${r.id} twice`); ids.add(r.id); }
  for (const x of [...obj.bindings, ...obj.tests]) if (!x || typeof x !== 'object' || typeof x.id !== 'string') throw new Error(`not a binding or test: ${x && x.id}`);
  return { id: s.id, name: s.name, level: s.level || 'project', ...(s.kind ? { kind: String(s.kind) } : {}), ...(s.field ? { field: String(s.field) } : {}), tenant, version: s.version, effective: s.effective || '', owner: s.owner || '', sources: s.sources || [],
    importedFrom: s.from || null, rights: { editors: user ? [user] : [], viewers: [] }, rules: obj.rules, bindings: obj.bindings, tests: obj.tests };
}
