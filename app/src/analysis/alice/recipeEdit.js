// ALICE recipe editing (docs/roadmap/alice-parity.md G2, G3, G22, G23), pure over the model of recipeMatrix.js ({ recipes, pool, warnings }).
// Every function returns a new model and leaves its input alone. Status as ALICE's recipe list: "Incomplete" when an operation has no
// duration or a precedence that does not read, "Warning" for exact-tie links (FaS / SaS / FaF / SaF, ALICE flags them) and other soft issues.
// Selective import: the selected recipes of another book; an existing name is updated in place (identifier kept), a new one appended; pool
// entries with the same name are overridden ("the new data will override the existing"). Library: recipes kept by name across projects.
import { parsePrecedence, recipeProject } from './recipeMatrix.js';
import { findCycle } from '../../engine/engine.js';
import { parseFormula } from './formula.js';
import { roundInterval } from './roundUp.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const nextUid = (model) => model.recipes.reduce((m, r) => Math.max(m, r.uid), 0) + 1;
const freeName = (model, name) => { let s = name, i = 2; while (model.recipes.some(r => r.name === s)) s = `${name} (${i++})`; return s; };

export function recipeStatus(recipe) {
  const incomplete = [], warnings = [], nums = new Set(recipe.ops.map(o => o.num));
  for (const o of recipe.ops) {
    if (!o.duration) incomplete.push(`#${o.num} ${o.name}: no duration`);
    else if (!parseFormula(o.duration).ok) incomplete.push(`#${o.num} ${o.name}: duration "${o.duration}" is #VALUE`);
    const p = parsePrecedence(o.precedence);
    for (const e of p.errors) incomplete.push(`#${o.num}: precedence "${e}" does not read`);
    for (const l of p.links) {
      if (typeof l.ref === 'number' && !nums.has(l.ref)) incomplete.push(`#${o.num}: precedence ${l.ref}${l.type} names no operation`);
      if (/a/.test(l.type)) warnings.push(`#${o.num}: exact link ${l.ref}${l.type} (no gap allowed)`);
    }
    if (o.min > o.max) warnings.push(`#${o.num}: Min. Crews ${o.min} > Max. Crews ${o.max}`);
  }
  return { state: incomplete.length ? 'incomplete' : warnings.length ? 'warning' : 'ok', warnings: [...incomplete, ...warnings] };
}

export function copyRecipe(model, uid) {
  const src = model.recipes.find(r => r.uid === uid);
  if (!src) return model;
  return { ...model, recipes: [...model.recipes, { ...clone(src), uid: nextUid(model), name: freeName(model, src.name + ' (copy)') }] };
}

/** -> { model, warnings }: warns when another recipe's external links name the deleted one. */
export function deleteRecipe(model, uid) {
  const warnings = model.recipes.filter(r => r.uid !== uid && r.ops.some(o => parsePrecedence(o.external, true).links.some(l => l.uid === uid))).map(r => `${r.name} links to the deleted recipe`);
  return { model: { ...model, recipes: model.recipes.filter(r => r.uid !== uid) }, warnings };
}

export function updateOp(model, uid, num, patch) {
  return { ...model, recipes: model.recipes.map(r => (r.uid !== uid ? r : { ...r, ops: r.ops.map(o => (o.num === num ? { ...o, ...patch } : o)) })) };
}

export function mergeRecipes(model, incoming, names) {
  let out = clone(model);
  for (const r of incoming.recipes.filter(x => names.includes(x.name))) {
    const i = out.recipes.findIndex(x => x.name === r.name);
    if (i >= 0) out.recipes[i] = { ...clone(r), uid: out.recipes[i].uid };
    else out.recipes.push({ ...clone(r), uid: nextUid(out) });
  }
  for (const t of ['crews', 'equipment', 'cranes', 'materials', 'rateList']) {
    for (const e of incoming.pool[t] || []) { const i = out.pool[t].findIndex(x => x.name === e.name); if (i >= 0) out.pool[t][i] = clone(e); else out.pool[t].push(clone(e)); }
  }
  out.pool.rates = Object.fromEntries(out.pool.rateList.map(r => [String(r.name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), r.value]));
  return out;
}

export const libraryAdd = (lib, recipe) => [...lib.filter(r => r.name !== recipe.name), clone(recipe)];
export function fromLibrary(model, lib, name) {
  const r = lib.find(x => x.name === name);
  return r ? { ...model, recipes: [...model.recipes, { ...clone(r), uid: nextUid(model), name: freeName(model, r.name) }] } : model;
}

/** Layered graph of one recipe: '^' (Previous Elements), the operations, '$' (Next Elements); layer = longest path from '^'. */
export function recipeGraph(recipe) {
  const edges = [];
  for (const o of recipe.ops) for (const l of parsePrecedence(o.precedence).links) {
    const label = `${l.type} ${l.lagH}`;
    if (l.ref === '$') edges.push({ from: o.num, to: '$', label }); else edges.push({ from: l.ref, to: o.num, label });
  }
  const layer = new Map([['^', 0]]), ids = ['^', ...recipe.ops.map(o => o.num)];
  for (let k = 0; k <= ids.length; k++) for (const e of edges) if (layer.has(e.from) && e.to !== '$') layer.set(e.to, Math.max(layer.get(e.to) || 0, layer.get(e.from) + 1));
  for (const id of ids) if (!layer.has(id)) layer.set(id, 1);
  const last = Math.max(...[...layer.values()]) + 1;
  return { nodes: [...ids.map(id => ({ id, layer: layer.get(id), name: id === '^' ? 'Previous Elements' : recipe.ops.find(o => o.num === id).name })), { id: '$', layer: last, name: 'Next Elements' }], edges };
}

const PROGRESS = ['status', 'actStart', 'actFinish', 'remain'];

// G16 kept sequences: [[elementId, ...]], each element after the one before it (added as supports, hard logic every search keeps). The stored
// elements keep their own supports, so a sequence can be removed; recipeProject's "<el>.^" node turns a support into links.
const withSequences = (els, seqs) => (!els || !(seqs || []).length ? els : els.map(e => {
  const extra = seqs.flatMap(s => { const i = s.indexOf(e.id); return i > 0 ? [s[i - 1]] : []; });
  return extra.length ? { ...e, supports: [...new Set([...(e.supports || []), ...extra])] } : e;
}));

/** -> { ok, project } with project.alice.sequences = seqs and the schedule rebuilt, or { ok: false, error } (unknown element, repeat, loop). */
export function setSequences(project, seqs) {
  const a = project.alice || {}, ids = new Set((a.elements || []).map(e => e.id));
  if (!a.model || !a.elements) return { ok: false, error: 'sequences need a schedule opened from a Recipe Matrix' };
  for (const s of seqs) {
    const bad = s.filter(x => !ids.has(x)); if (bad.length) return { ok: false, error: 'no element ' + bad.join(', ') };
    if (new Set(s).size !== s.length) return { ok: false, error: 'an element appears twice in ' + s.join(' > ') };
  }
  const r = rebuild({ ...project, alice: { ...a, sequences: seqs } }, a.model);
  return findCycle(r.project.activities) ? { ok: false, error: 'these sequences loop with each other or with the recipe logic' } : { ok: true, project: r.project };
}

/** The schedule again from an edited model, keeping its elements, hours per day, adjacency groups and progress (G27 manage update: status,
 *  actual dates and remaining days by activity id, and the data date, so only the work left is re-planned). */
export function rebuild(project, model) {
  const a = project.alice || {}, step = roundInterval(project.ext && project.ext.ALICE_ROUND);
  const r = recipeProject(model, { elements: withSequences(a.elements, a.sequences), hoursPerDay: a.hoursPerDay || 8, name: project.name, roundUp: step });
  if (a.elements) r.project.alice.elements = a.elements;
  if ((a.sequences || []).length) r.project.alice.sequences = a.sequences;
  const was = new Map(project.activities.map(x => [x.id, x]));
  r.project.activities = r.project.activities.map(x => { const o = was.get(x.id); if (!o || !o.status) return x; const y = { ...x }; for (const k of PROGRESS) if (o[k] != null) y[k] = o[k]; return y; });
  if (project.dataDate != null) r.project.dataDate = project.dataDate;
  r.project.alice = { ...r.project.alice, adjacency: a.adjacency || [] };
  if (step !== 1) r.project.ext = { ...(r.project.ext || {}), ALICE_ROUND: step };
  return r;
}
