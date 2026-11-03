// ALICE placeholder model and re-zoning (G26, docs/roadmap/alice-parity.md; ETH talk 04:05 placeholder BIM "3 floors, each floor split into
// three sections", 21:24 breakdown as a generative parameter). When no BIM exists the elements come from a spec:
//   { levels, sections: count | [names], recipes: [recipe uid or name, in build order], quantities: { prop: total per level } }
// One element per level x section x recipe, id "L<k>-<section>-<recipe>", props { Level, Section, ...quantity / sections } (el.* in the
// formulas). Supports, ASSUMED (the sources show no rule): inside a level and section each recipe follows the one before it; the first
// recipe of a level follows the last recipe of the same section on the level below. Re-zoning rebuilds with another section count and keeps
// the level totals; zoneSweep scores each count with whatIf.evaluate (finish, cost).
import { recipeProject } from './recipeMatrix.js';
import { evaluate } from './whatIf.js';

const names = (s) => (Array.isArray(s) ? s.map(String) : Array.from({ length: Math.max(0, s | 0) }, (_, i) => 'S' + (i + 1)));
const tag = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function placeholderElements(spec) {
  const levels = spec.levels | 0, secs = names(spec.sections), recs = spec.recipes || [];
  if (levels < 1) throw new Error('A placeholder model needs at least one level');
  if (!secs.length) throw new Error('A placeholder model needs at least one section per level');
  if (!recs.length) throw new Error('A placeholder model needs at least one recipe');
  const id = (k, s, r) => `L${k}-${tag(s)}-${tag(r)}`, out = [];
  for (let k = 1; k <= levels; k++) for (const s of secs) recs.forEach((r, i) => {
    const props = { Level: k, Section: s };
    for (const [q, total] of Object.entries(spec.quantities || {})) props[q] = (+total || 0) / secs.length;
    const supports = i > 0 ? [id(k, s, recs[i - 1])] : k > 1 ? [id(k - 1, s, recs[recs.length - 1])] : [];
    out.push({ id: id(k, s, r), recipe: r, props, supports });
  });
  return out;
}

/** -> recipeProject result with project.alice.placeholder = spec */
export function placeholderProject(model, spec, { hoursPerDay = 8, name = 'Placeholder model' } = {}) {
  const r = recipeProject(model, { elements: placeholderElements(spec), hoursPerDay, name });
  r.project.alice = { ...r.project.alice, placeholder: spec };
  return r;
}

/** the project again with `sections` sections per level (a count, or names); null when it was not built from a placeholder spec */
export function rezone(project, sections) {
  const a = project.alice || {};
  if (!a.placeholder || !a.model) return null;
  return placeholderProject(a.model, { ...a.placeholder, sections: names(sections) }, { hoursPerDay: a.hoursPerDay || 8, name: project.name }).project;
}

/** [{ sections, ok, finish, cost }] for each section count */
export const zoneSweep = (project, counts) => counts.map(c => { const p = rezone(project, c); const e = p ? evaluate(p) : { ok: false }; return { sections: c, ok: e.ok, finish: e.finish, cost: e.cost }; });
