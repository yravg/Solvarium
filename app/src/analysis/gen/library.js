// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-025 library exchange, SOLIS-072 scope update; boards IS15, IS16).
// Pure. Owner Q5 (2026-11-09, PRD proposal): a library lives on the project (ext.F194) and travels as a JSON package file between projects / people.
//   exportPackage(lib, pick, { withCodes }) -> package   pick = { methodologies: [id], zoneSets: [id], templates: [id] }; without codes the cost item
//        codes and daily outputs are left out
//   checkPackage(pkg, lib) -> { ok, errors }   kind and version, ids, methodology loops, a template whose methodology or zone set is in neither the
//        package nor the project
//   importPlan(lib, pkg, costCodes) -> { rows: [{ kind, id, name, exists, action }], missingCodes }   action default: 'add', or 'skip' when it exists
//   applyImport(lib, pkg, actions) -> lib   per row: 'add' | 'both' (keep both: a new id and "Name 2") | 'replace' | 'skip'
//   matchScope(oldScope, newScope) -> { pairs: [[old, new]], changed: [[old, new]], added: [new], missing: [old] }   by code + zone tags, in order
//   updateScope(oldScope, newScope, policy) -> scope   policy for missing rows: 'delete' | 'keep' | 'tag' (kept with tags.status = 'removed')
import { checkMethodology } from './methodology.js';

export const KIND = 'solvarium-generator-library';
const KINDS = ['methodologies', 'zoneSets', 'templates'];

export function exportPackage(lib, pick, { withCodes = true } = {}) {
  const sel = (k) => (lib[k] || []).filter(x => (pick[k] || []).includes(x.id)).map(x => (x.fromBoq ? (({ fromBoq, ...y }) => y)(x) : x));
  const methodologies = sel('methodologies').map(m => (withCodes ? m : { ...m, items: m.items.map(({ codes, dailyOutput, ...i }) => ({ ...i, codes: [] })) }));
  return { kind: KIND, v: 1, methodologies, zoneSets: sel('zoneSets'), templates: sel('templates') };
}

export function checkPackage(pkg, lib = {}) {
  const errors = [];
  if (!pkg || pkg.kind !== KIND) return { ok: false, errors: ['not a generator library package'] };
  if (pkg.v !== 1) errors.push('unknown package version ' + pkg.v);
  for (const k of KINDS) if (!Array.isArray(pkg[k] || [])) errors.push(k + ' is not a list');
  if (errors.length) return { ok: false, errors };
  for (const k of KINDS) { const ids = (pkg[k] || []).map(x => x && x.id); if (ids.some(i => typeof i !== 'string' || !i)) errors.push(k + ': an object without an id'); if (new Set(ids).size !== ids.length) errors.push(k + ': an id appears twice'); }
  for (const m of pkg.methodologies || []) { const c = checkMethodology(m); if (!c.ok) errors.push('methodology ' + (m.name || m.id) + ': ' + c.errors.join('; ')); }
  const has = (k, id) => (pkg[k] || []).some(x => x.id === id) || (lib[k] || []).some(x => x.id === id);
  for (const t of pkg.templates || []) {
    if (!has('methodologies', t.methodology)) errors.push('template ' + t.name + ': methodology ' + t.methodology + ' is in neither the package nor this project');
    for (const r of t.rules || []) if (r.kind === 'zone' && !has('zoneSets', r.set)) errors.push('template ' + t.name + ': zone set ' + r.set + ' is missing');
  }
  return { ok: !errors.length, errors };
}

export function importPlan(lib, pkg, costCodes = []) {
  const rows = [];
  for (const k of KINDS) for (const x of pkg[k] || []) { const exists = (lib[k] || []).some(y => y.id === x.id); rows.push({ kind: k, id: x.id, name: x.name, exists, action: exists ? 'skip' : 'add' }); }
  const have = new Set(costCodes), need = new Set((pkg.methodologies || []).flatMap(m => m.items.flatMap(i => i.codes || [])));
  return { rows, missingCodes: [...need].filter(c => !have.has(c)).sort() };
}

export function applyImport(lib, pkg, actions) {
  const out = { ...lib }, renamed = { methodologies: new Map(), zoneSets: new Map() };
  for (const k of KINDS) {
    let list = [...(lib[k] || [])];
    for (const x of pkg[k] || []) {
      const act = actions[k + ':' + x.id] || 'skip';
      if (act === 'skip') continue;
      if (act === 'replace') { list = list.filter(y => y.id !== x.id); list.push(x); continue; }
      if (act === 'both' || list.some(y => y.id === x.id)) {
        let n = 2, id = x.id + '-' + n; while (list.some(y => y.id === id)) id = x.id + '-' + ++n;
        if (renamed[k]) renamed[k].set(x.id, id);
        list.push({ ...x, id, name: x.name + ' ' + n }); continue;
      }
      list.push(x);
    }
    out[k] = list;
  }
  // a template imported with a methodology or zone set that was kept both follows the copy it came with
  out.templates = out.templates.map(t => ((pkg.templates || []).some(x => x.id === t.id || t.id.startsWith(x.id + '-'))
    ? { ...t, methodology: renamed.methodologies.get(t.methodology) || t.methodology, rules: t.rules.map(r => (r.kind === 'zone' && renamed.zoneSets.has(r.set) ? { ...r, set: renamed.zoneSets.get(r.set) } : r)) } : t));
  return out;
}

const keyOf = (s) => s.code + '|' + Object.entries(s.tags || {}).filter(([k]) => k !== 'status').sort().map(([k, v]) => k + '=' + v).join('|');

export function matchScope(oldScope, newScope) {
  const pool = new Map();
  for (const s of oldScope) { const k = keyOf(s); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(s); }
  const pairs = [], added = [];
  for (const s of newScope) { const l = pool.get(keyOf(s)); if (l && l.length) pairs.push([l.shift(), s]); else added.push(s); }
  return { pairs, changed: pairs.filter(([a, b]) => +a.qty !== +b.qty), added, missing: [...pool.values()].flat() };
}

export function updateScope(oldScope, newScope, policy = 'delete') {
  const m = matchScope(oldScope, newScope);
  const kept = policy === 'delete' ? [] : m.missing.map(s => (policy === 'tag' ? { ...s, tags: { ...(s.tags || {}), status: 'removed' } } : s));
  const ids = new Set(newScope.map(s => s.id));
  return [...newScope, ...kept.map(s => (ids.has(s.id) ? { ...s, id: s.id + '-old' } : s))];
}
