// Intelligent Scheduling S3 (PRD rev B SOLIS-046, board IS20): the generator as read-only tools a chat assistant can call. Nothing here writes:
// generating stays a user click (the wizard's Generate), so these are list / preview / explain only.
//   listTemplates(lib) -> [{ id, name, methodology, rules }]
//   previewGeneration(lib, boq, idOrName) -> { ok, template, counts, cycles, warnings } | { ok: false, error }
//   explainLink(input, g, key) -> { ok, origin, text } | { ok: false, error }   key = from + '>' + to + ':' + type (gen_key of a link)
import { generate } from './generate.ts';
import type { GenerateInput, GenerateResult, GeneratedCounts } from './generate.ts';
import { buildInput } from './template.ts';
import type { GenLibrary } from './library.ts';
import type { BoqInput } from './costVersions.ts';

export interface TemplateSummary {
  id: string;
  name: string;
  methodology: string;
  rules: number;
}

export type PreviewGenerationResult =
  | { ok: true; template: string; counts: GeneratedCounts; cycles: number; warnings: string[] }
  | { ok: false; error: string };

export type ExplainLinkResult =
  | { ok: true; origin: string; text: string }
  | { ok: false; error: string };

export function listTemplates(lib: GenLibrary): TemplateSummary[] {
  return (lib.templates || []).map((t) => ({ id: t.id, name: t.name, methodology: t.methodology, rules: (t.rules || []).length }));
}

export function previewGeneration(lib: GenLibrary, boq: BoqInput | null | undefined, idOrName: string): PreviewGenerationResult {
  const t = (lib.templates || []).find((x) => x.id === idOrName || String(x.name).toLowerCase() === String(idOrName || '').toLowerCase());
  if (!t) return { ok: false, error: 'no template "' + idOrName + '"' };
  const input = buildInput(lib, boq, t.id);
  if ('error' in input) return { ok: false, error: input.error };
  const g = generate(input);
  return { ok: true, template: t.name, counts: g.counts, cycles: g.cycles.length, warnings: g.warnings };
}

export function explainLink(input: GenerateInput, g: GenerateResult, key: string): ExplainLinkResult {
  const l = g.links.find((x) => x.key === key);
  if (!l) return { ok: false, error: 'no generated link ' + key };
  const leaf = new Map(g.leaves.map((x) => [x.key, x])), a = leaf.get(l.from)!, b = leaf.get(l.to)!;
  const item = new Map(((input.methodology || {}).items || []).map((i) => [i.id, i.name]));
  const zsets = ((input.template && input.template.rules) || []).filter((r): r is { kind: 'zone'; set: string } => r.kind === 'zone').map((r) => (input.zoneSets || []).find((z) => z.id === r.set));
  const lag = l.lagPct != null ? ', lag ' + l.lagPct + ' % of the predecessor (' + l.lagH + ' h)' : l.lagH ? ', lag ' + l.lagH + ' h' : '';
  const i = a.path.findIndex((z, k) => z !== b.path[k]), zs = i >= 0 ? zsets[i] : null;
  const zname = (id: string): string => ((zs && zs.items.find((z) => z.id === id)) || { name: '' }).name || id;
  let text: string;
  if (l.origin === 'constructive') {
    const pos = (id: string): number => zs!.items.findIndex((z) => z.id === id), k = pos(b.path[i]) - pos(a.path[i]);
    text = 'constructive ' + (k > 0 ? '+' : '') + k + ' from the methodology link ' + item.get(a.meth) + ' → ' + item.get(b.meth) + ' on zone set ' + zs!.name;
  } else if (l.origin === 'zone') text = 'zone relation ' + zname(a.path[i]) + ' → ' + zname(b.path[i]) + ' of zone set ' + zs!.name + ', copied to ' + item.get(a.meth);
  else if (l.origin === 'relink') text = 'relink: ' + item.get(a.meth) + ' → ' + item.get(b.meth) + ' bridges methodology items this zone path does not have';
  else text = 'methodology ' + l.type + ' ' + item.get(a.meth) + ' → ' + item.get(b.meth) + ', inside the zone path';
  return { ok: true, origin: l.origin, text: text + lag };
}
