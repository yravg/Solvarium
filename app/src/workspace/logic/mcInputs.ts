// F66 Monte Carlo setup reader: the stored setup (ext.F66) normalised and the three-point inputs per activity. mcSetup.js re-exports it;
// its own module so the Spider risk fields (spiderFields/risk.js, in the Gantt table engine) do not pull the simulation into the entry (bundle plan step 5).
import { expandTemplate } from '../../analysis/risk/uncertainty.ts';
import { clampIterations, DEFAULT_ITERATIONS } from '../../analysis/risk/mcLimits.ts';
import { finishTriples } from './riskScenarios.js';

export type McMode = 'sched' | 'rcs' | 'none';
export type McDist = 'tri' | 'pert' | 'logn' | 'uni';
export type McField = 'duration' | 'cost' | 'volume' | 'productivity';
export type McPoint = 'o' | 'ml' | 'p';
export type McBase = 'scenarios' | 'template' | 'manual';

export interface McInputRow {
  o: number;
  ml: number;
  p: number;
  dist?: McDist;
  basis?: string;
}

export interface McSetup {
  mode: McMode;
  basic: McPoint;
  base: McBase;
  tpl: { lo: number; hi: number; minDur: number };
  dist: McDist;
  iterations: number;
  seed: number;
  corr: { fields: boolean; groups: boolean; resources: boolean };
  fieldDist: Partial<Record<McField, McDist>>;
  select: string[] | null;
  inputs: Record<string, McInputRow>;
  events: Array<Record<string, any>>;
  groups: Array<Record<string, any>>;
  limits: { upper: number; average: number };
  classes: number[];
  runs: any[];
  trends: any[];
  stop: { on: boolean; tolWd: number };
}

export interface McInputsResult {
  inputs: Record<string, McInputRow & { dist: McDist }>;
  skipped: Array<{ id: string; reason: string }>;
}

export const MODES: readonly McMode[] = ['sched', 'rcs', 'none'];
export const DIST_LABELS: Record<McDist, string> = { tri: 'Triangle', pert: 'Beta (PERT)', logn: 'Log-normal', uni: 'Uniform' };
export const FIELDS: readonly McField[] = ['duration', 'cost', 'volume', 'productivity'];
export const THREE: readonly McPoint[] = ['o', 'ml', 'p'];

// ------------------------------------------------------------------ stored setup
export const DEFAULT: McSetup = {
  mode: 'sched', basic: 'ml', base: 'scenarios', tpl: { lo: 0.9, hi: 1.4, minDur: 3 }, dist: 'tri', iterations: DEFAULT_ITERATIONS, seed: 42,
  corr: { fields: true, groups: true, resources: false }, fieldDist: {}, select: null, inputs: {}, events: [], groups: [],
  limits: { upper: 20, average: 8 }, classes: [80, 60, 40, 20], runs: [], trends: [],
  stop: { on: false, tolWd: 1 },   // QSR-002: end the run when P80 has converged (mc.js Aggregator); off = the run ends at the iteration cap
};
/** ext.F66 normalised (every field present, numbers clamped). */
export function setupOf(project: any): McSetup {
  const x = (project.ext && project.ext.F66) || {};
  const s: McSetup = { ...DEFAULT, ...x, tpl: { ...DEFAULT.tpl, ...x.tpl }, corr: { ...DEFAULT.corr, ...x.corr }, limits: { ...DEFAULT.limits, ...x.limits }, stop: { ...DEFAULT.stop, ...x.stop } };
  if (!MODES.includes(s.mode)) s.mode = 'sched';
  if (!THREE.includes(s.basic)) s.basic = 'ml';
  if (!['scenarios', 'template', 'manual'].includes(s.base)) s.base = 'scenarios';
  if (!DIST_LABELS[s.dist]) s.dist = 'tri';
  s.fieldDist = Object.fromEntries(Object.entries(s.fieldDist || {}).filter(([f, d]) => FIELDS.includes(f as McField) && DIST_LABELS[d as McDist])) as Partial<Record<McField, McDist>>;
  s.iterations = clampIterations(s.iterations) || DEFAULT_ITERATIONS;
  s.seed = Number.isFinite(+s.seed) ? Math.trunc(+s.seed) : DEFAULT.seed;
  s.events = (s.events || []).map((e: any) => ({ ...e })); s.groups = (s.groups || []).map((g: any) => ({ ...g })); s.runs = [...(s.runs || [])]; s.trends = [...(s.trends || [])];
  return s;
}

// ------------------------------------------------------------------ inputs and configuration
/** One three-point input per activity: { id: { o, ml, p, dist, basis } }, and why an activity was left out. */
export function inputsOf(project: any, setup: McSetup = setupOf(project)): McInputsResult {
  let raw: Record<string, McInputRow> = {}; const skipped: Array<{ id: string; reason: string }> = [];
  if (setup.base === 'template') raw = expandTemplate(project, setup.tpl);
  else if (setup.base === 'manual') raw = { ...setup.inputs };
  else {
    const tr: Record<string, any> = finishTriples(project).acts;
    for (const a of project.activities) {
      const d = tr[a.id] && tr[a.id].dur;
      if (!d || d.o == null || d.p == null || a.status === 'Complete' || a.kind === 'LOE') continue;
      if (d.o > d.ml || d.p < d.ml) { skipped.push({ id: a.id, reason: 'order' }); continue; }
      if (d.p > d.o) raw[a.id] = { o: d.o, ml: d.ml, p: d.p, dist: 'tri', basis: 'scenarios' };
    }
  }
  const sel = setup.select ? new Set(setup.select) : null, out: Record<string, McInputRow & { dist: McDist }> = {};
  for (const [id, r] of Object.entries(raw)) if (!sel || sel.has(id)) out[id] = { ...r, dist: r.dist && DIST_LABELS[r.dist] ? r.dist : setup.dist };
  return { inputs: out, skipped };
}
