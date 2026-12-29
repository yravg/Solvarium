// ALICE placeholder model and re-zoning (G26, docs/roadmap/alice-parity.md; ETH talk 04:05 placeholder BIM "3 floors, each floor split into
// three sections", 21:24 breakdown as a generative parameter). When no BIM exists the elements come from a spec:
//   { levels, sections: count | [names], recipes: [recipe uid or name, in build order], quantities: { prop: total per level } }
// One element per level x section x recipe, id "L<k>-<section>-<recipe>", props { Level, Section, ...quantity / sections } (el.* in the
// formulas). Supports, ASSUMED (the sources show no rule): inside a level and section each recipe follows the one before it; the first
// recipe of a level follows the last recipe of the same section on the level below. Re-zoning rebuilds with another section count and keeps
// the level totals; zoneSweep scores each count with whatIf.evaluate (finish, cost).
import { recipeProject } from './recipeMatrix.ts';
import { evaluate } from './whatIf.ts';
import { wasmAliceZonesGrid } from '../../engine/analysisWasmBridge.ts';

export interface PlaceholderSpec {
  levels: number;
  sections: number | string | Array<string | number>;
  recipes?: Array<string | number>;
  quantities?: Record<string, number | string>;
}

export interface PlaceholderElement {
  id: string;
  recipe: string | number;
  props: { Level: number; Section: string; [k: string]: number | string };
  supports: string[];
}

export interface PlaceholderProjectOptions {
  hoursPerDay?: number;
  name?: string;
}

export interface ZoneProject {
  name?: string;
  alice?: {
    placeholder?: PlaceholderSpec;
    model?: unknown;
    hoursPerDay?: number;
  };
}

export interface ZoneSweepRow {
  sections: number | string | Array<string | number>;
  ok: boolean;
  finish?: number;
  cost?: number;
}

const names = (s: number | string | Array<string | number>): string[] =>
  (Array.isArray(s) ? s.map(String) : Array.from({ length: Math.max(0, (+s) | 0) }, (_, i) => 'S' + (i + 1)));
const tag = (s: string | number): string => String(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function placeholderElements(spec: PlaceholderSpec): PlaceholderElement[] {
  const levels = spec.levels | 0, secs = names(spec.sections), recs = spec.recipes || [];
  if (levels < 1) throw new Error('A placeholder model needs at least one level');
  if (!secs.length) throw new Error('A placeholder model needs at least one section per level');
  if (!recs.length) throw new Error('A placeholder model needs at least one recipe');
  const id = (k: number, s: string, r: string | number): string => `L${k}-${tag(s)}-${tag(r)}`, out: PlaceholderElement[] = [];
  const qEntries = Object.entries(spec.quantities || {});
  const w = wasmAliceZonesGrid(levels, secs.length, recs.length, new Float64Array(qEntries.map(([, total]) => +total || 0)));
  if (w) {
    const np = qEntries.length;
    const total = levels * secs.length * recs.length;
    const ids: string[] = new Array(total);
    for (let idx = 0; idx < total; idx++) {
      const off = np + idx * 4;
      ids[idx] = id(w[off], secs[w[off + 1]], recs[w[off + 2]]);
    }
    for (let idx = 0; idx < total; idx++) {
      const off = np + idx * 4;
      const k = w[off], s = secs[w[off + 1]], r = recs[w[off + 2]], sup = w[off + 3];
      const props: { Level: number; Section: string; [k: string]: number | string } = { Level: k, Section: s };
      for (let q = 0; q < np; q++) props[qEntries[q][0]] = w[q];
      out.push({ id: ids[idx], recipe: r, props, supports: sup >= 0 ? [ids[sup]] : [] });
    }
    return out;
  }
  for (let k = 1; k <= levels; k++) for (const s of secs) recs.forEach((r, i) => {
    const props: { Level: number; Section: string; [k: string]: number | string } = { Level: k, Section: s };
    for (const [q, total] of qEntries) props[q] = (+total || 0) / secs.length;
    const supports = i > 0 ? [id(k, s, recs[i - 1])] : k > 1 ? [id(k - 1, s, recs[recs.length - 1])] : [];
    out.push({ id: id(k, s, r), recipe: r, props, supports });
  });
  return out;
}

/** -> recipeProject result with project.alice.placeholder = spec */
export function placeholderProject(
  model: unknown,
  spec: PlaceholderSpec,
  { hoursPerDay = 8, name = 'Placeholder model' }: PlaceholderProjectOptions = {},
): { project: ZoneProject; warnings?: string[] } {
  const r = (recipeProject as (m: unknown, o: unknown) => { project: ZoneProject; warnings?: string[] })(model, { elements: placeholderElements(spec), hoursPerDay, name });
  r.project.alice = { ...r.project.alice, placeholder: spec };
  return r;
}

/** the project again with `sections` sections per level (a count, or names); null when it was not built from a placeholder spec */
export function rezone(project: ZoneProject, sections: number | string | Array<string | number>): ZoneProject | null {
  const a = project.alice || {};
  if (!a.placeholder || !a.model) return null;
  return placeholderProject(a.model, { ...a.placeholder, sections: names(sections) }, { hoursPerDay: a.hoursPerDay || 8, name: project.name }).project;
}

/** [{ sections, ok, finish, cost }] for each section count */
export const zoneSweep = (project: ZoneProject, counts: Array<number | string | Array<string | number>>): ZoneSweepRow[] =>
  counts.map((c) => {
    const p = rezone(project, c);
    const e = (p ? evaluate(p) : { ok: false }) as { ok: boolean; finish?: number; cost?: number };
    return { sections: c, ok: e.ok, finish: e.finish, cost: e.cost };
  });
