import data from './templatePack.json' with { type: 'json' };
// Planner-job template pack: ready-made prompts grouped by what a planner is trying to do (change the schedule, ask what if, level resources, read the
// critical path, price risk and cost, recover, check health, report, support a claim), the way PlanLab's solution areas are grouped
// (docs/references/planlab-templates.md). It EXTENDS the one catalogue: templates.js appends PACK_TEMPLATES to QUERY_TEMPLATES, so the Templates
// popover, templateGroups() and allTemplateIds() show it without a second list. No cues of its own: classifyQuery() on a typed prompt is unchanged.
//
// Each template: id, category, title, text (the prompt, with {placeholders}), route, description.
//   route = where agentSend (state/agentChat.js) sends the filled prompt:
//     query       matchQuery answers it (read-only; Level / Optimize replan what is on screen)
//     edit        resolveEditIntent / parseStructural make a proposal card, the planner Accepts
//     generative  resolveGenerativeIntent / chatWire make a scenario (what-if) or a strategy table
//     analysis    detectAnalysisIntent -> agent/analysisTools.js (needs a prompt without '#')
//   placeholders: {wbs} busiest WBS phase (#mention)  {act} longest activity (#mention)  {actId} / {actName} the same activity, plain text
//                 {res} the most-used resource, plain name  {pct} 10
// scripts/test-agent-templates.mjs sends every template, filled on seven synthetic projects, Riverside and a Spider road, and checks the route.

export type TemplateRoute = 'query' | 'edit' | 'generative' | 'analysis';

export interface PackTemplate {
  id: string;
  category: string;
  priority: number;
  title: string;
  text: string;
  route: TemplateRoute;
  description: string;
  mapsTo: string;
  scopeRules: string;
  intentKind: null;
  examples: string[];
  cues: string[];
}

export interface TemplateRef {
  kind: 'wbs' | 'activity' | 'resource';
  id: string;
  label: string;
}

export interface PackStarter {
  id: string;
  category: string;
  title: string;
  route: TemplateRoute;
  text: string;
}

export const PACK_CATEGORIES: Record<string, string> = data.PACK_CATEGORIES;
export const PACK_TEMPLATES: PackTemplate[] = data.PACK_TEMPLATES as PackTemplate[];

const hash = (s: string): string => (/\s/.test(s) ? '#"' + s + '"' : '#' + s);
const by = <T>(list: readonly T[], score: (x: T) => number): T | null => list.reduce<T | null>((m, x) => (score(x) > (m ? score(m) : -Infinity) ? x : m), null); // first of the highest

/** a template -> { text, refs }: the placeholders pointed at real entities of the open project (the same refs shape as presets.fillPreset) */
export function fillTemplate(template: { text: string }, project: Record<string, any>): { text: string; refs: TemplateRef[] } {
  const acts: Array<Record<string, any>> = project.activities || [], res: Array<Record<string, any>> = project.resources || [];
  const span: Record<string, number> = {}, uses: Record<string, number> = {};
  for (const a of acts) { if (a.wbs) span[a.wbs] = (span[a.wbs] || 0) + (a.dur || 0); for (const r of Object.keys(a.req || {})) uses[r] = (uses[r] || 0) + 1; }
  const phase = by(Object.keys(span), (w) => span[w]) || (acts[0] ? String(acts[0].id) : '');
  const act = by(acts, (a) => Number(a.dur || 0)) || { id: '', name: '' };
  const crew = by(res.filter((r) => uses[r.id]), (r) => uses[r.id]) || res[0] || { id: '', name: '' };
  const refs: TemplateRef[] = [];
  const text = template.text.replace(/\{(wbs|act|actId|actName|res|pct)\}/g, (_m, k: string) => {
    if (k === 'pct') return '10';
    if (k === 'wbs') { refs.push({ kind: span[phase] != null ? 'wbs' : 'activity', id: phase, label: phase }); return hash(phase); }
    if (k === 'res') { refs.push({ kind: 'resource', id: crew.id, label: crew.name }); return crew.name; }
    refs.push({ kind: 'activity', id: act.id, label: act.id + ' ' + act.name });
    return k === 'act' ? hash(act.id) : k === 'actId' ? act.id : act.name;
  });
  return { text, refs };
}

/** one filled starter per category (the first template of each), for a starter list in a chat panel: [{ id, category, title, route, text }] */
export function packStarters(project: Record<string, any>): PackStarter[] {
  return Object.keys(PACK_CATEGORIES)
    .map((c) => PACK_TEMPLATES.find((x) => x.category === c)!)
    .map((x) => ({ id: x.id, category: x.category, title: x.title, route: x.route, text: fillTemplate(x, project).text }));
}
