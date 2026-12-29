// SchedGen generation: a spec -> a complete project at 1 km road detail (WBS, zones, quantities, productivity, crews and resources, materials,
// costs and cost centres, calendar with holidays and weather, logic with lags, baseline), its progress versions and its optimistic / expected /
// pessimistic siblings. Pure and deterministic: one seeded RNG, forked per purpose; same spec + library -> byte-identical JSON.
//
// Contract
//   resolveSpec(spec)  -> { industry, size, start, region, week?, hours, detail, seed, name, versions, budget? }  defaults filled, ranges clamped
//     spec: { industry | brief, size | budget (money) , start 'YYYY-MM-DD', region, calendar '5x8' | '6x10' | '7x12', detail 'summary' | 'standard' | 'detailed',
//             seed, name, versions (0..12, default 5) }
//   generateProject(spec, { library }) -> { ok, spec, project, versions, scenarios: { opt, exp, pes }, tp, meta, problems: [text] }
//     project: engine project; ext.SG = { spec, model, acts: { id: { type, qty, unit, crews, prod, cost, cc, tp } }, materials, costCentres, baseline: true }
//     activities carry blStart / blFinish (the baseline = the CPM plan) and cal 'SG1'; resources are the crew roles with caps and day rates
import { TYPES, ROLES, MATERIALS, INDUSTRIES, industryOf, matsOf } from '../knowledge.ts';
import { rngOf, hash32 } from '../rng.ts';
import { typeView, progressView } from '../learn/library.ts';
import type { PatternLibrary } from '../learn/library.ts';
import { buildNetwork, tightenFloat } from './network.ts';
import type { NetworkMeta } from './network.ts';
import { buildCalendar } from './calendar.ts';
import { progressVersions, threePoint, scenarioProjects } from './progress.ts';
import type { ProgressVersionEntry, ThreePointEstimate } from './progress.ts';
import { solveCPM, findCycle } from '../../engine/engine.js';
import { validateProject, issueText } from '../../engine/validate.ts';
import { wasmSchedgenGeneratePeakCaps } from '../../engine/analysisWasmBridge.ts';

export interface GenerateSpecInput {
  industry?: string;
  brief?: string;
  size?: number;
  budget?: number;
  start?: string;
  region?: string;
  calendar?: string;
  detail?: string;
  seed?: number;
  name?: string;
  versions?: number;
  months?: number;
}

export interface ResolvedSpec {
  industry: string;
  size: number;
  start: string;
  region: string;
  week: number[] | undefined;
  hours: number;
  weekDefault: number[];
  detail: 'summary' | 'standard' | 'detailed';
  seed: number;
  name: string;
  versions: number;
  budget?: number;
}

export interface GeneratedProjectResult {
  ok: boolean;
  spec: ResolvedSpec;
  project?: any;
  versions?: ProgressVersionEntry[];
  scenarios?: { opt: any; exp: any; pes: any };
  tp?: Record<string, ThreePointEstimate>;
  meta?: Record<string, NetworkMeta>;
  problems: string[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CAL: Record<string, [number[], number]> = { '5x8': [[1, 1, 1, 1, 1, 0, 0], 8], '6x10': [[1, 1, 1, 1, 1, 1, 0], 10], '7x12': [[1, 1, 1, 1, 1, 1, 1], 12], '5x10': [[1, 1, 1, 1, 1, 0, 0], 10], '6x8': [[1, 1, 1, 1, 1, 1, 0], 8] };
const COLORS = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5523B', '#2A8C8C', '#8C6D2A', '#5B6B7D'];

export function resolveSpec(spec: GenerateSpecInput = {}): ResolvedSpec {
  const industry = spec.industry && INDUSTRIES[spec.industry] ? spec.industry : industryOf(spec.brief || spec.name || '');
  const ind = INDUSTRIES[industry], d = ind.driver;
  const fromBudget = Number(spec.budget) > 0 ? (Number(spec.budget) / 1e6) * d.perMillion : null;
  const size = Math.min(d.max, Math.max(d.min, Number(spec.size) > 0 ? Number(spec.size) : fromBudget || d.dflt));
  const cal = spec.calendar ? CAL[spec.calendar] || null : null;
  return {
    industry, size: Math.round(size * 100) / 100, start: ISO.test(spec.start || '') ? spec.start! : '2027-01-04', region: spec.region || (industry === 'offshore' ? 'ns' : 'generic'),
    week: cal ? cal[0] : undefined, hours: cal ? cal[1] : ind.cal.hours, weekDefault: ind.cal.week, detail: (['summary', 'standard', 'detailed'].includes(spec.detail || '') ? spec.detail : 'detailed') as 'summary' | 'standard' | 'detailed',
    seed: Number.isInteger(spec.seed) ? (spec.seed as number) >>> 0 : 1, name: String(spec.name || `${ind.label}, ${Math.round(size * 100) / 100} ${d.unit}`).slice(0, 120),
    versions: Math.max(0, Math.min(12, Number.isInteger(spec.versions) ? (spec.versions as number) : 5)), ...(spec.budget ? { budget: Number(spec.budget) } : {}),
  };
}

const tpOfLib = (lib: PatternLibrary | null | undefined, ind: string) => (type: string | undefined): [number, number] => { const v = type ? typeView(lib, ind, type) : null; return v && v.tp && v.n >= 3 ? v.tp : (type && TYPES[type] ? TYPES[type].tp : [0.85, 1.4]); };

export function generateProject(spec: GenerateSpecInput, { library }: { library?: PatternLibrary | null } = {}): GeneratedProjectResult {
  const s = resolveSpec(spec), ind = INDUSTRIES[s.industry], rng = rngOf(hash32(JSON.stringify([s.industry, s.size, s.start, s.region, s.week, s.hours, s.detail, s.seed]))); // the plan's inputs only: the version count or the name never reshuffle the plan
  const problems: string[] = [];
  const net = buildNetwork({ ind, indId: s.industry, size: s.size, detail: s.detail, lib: library, rng: rng.fork('net') });
  const sumDur = net.acts.reduce((t, a) => t + a.dur, 0), horizon = Math.min(12000, Math.ceil(sumDur * 1.6) + 400);
  const cal = buildCalendar({ start: s.start, week: s.week || (s.region === 'me' ? undefined : s.weekDefault), hours: s.hours, region: s.region, weather: ind.weather, horizon, rng: rng.fork('cal') });
  const roles = [...new Set(net.acts.flatMap(a => Object.keys(a.req)))].sort();
  const resources = roles.map((r, i) => ({ id: r, name: ROLES[r][0], cap: 1, rate: Math.round(ROLES[r][2] * s.hours), color: COLORS[i % COLORS.length], kind: ROLES[r][1] }));
  const project: any = { key: 'schedgen', name: s.name, unit: 'd', horizon, defaultCal: 'SG1', calendars: { SG1: cal }, resources, activities: net.acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: ind.currency, startDate: s.start };
  const cyc = findCycle(project.activities);
  if (cyc) return { ok: false, spec: s, problems: ['logic loop: ' + cyc.join(' -> ')] };
  const added = tightenFloat(project, net.meta, 40); // DCMA #6 reads total float against 44: keep a margin
  const cpm: any = solveCPM(project);
  if (!cpm || cpm.ok === false) return { ok: false, spec: s, problems: ['the network does not schedule: ' + ((cpm && cpm.error) || 'no result')] };
  const nr = project.resources.length, na = project.activities.length;
  const resIdx = new Map<string, number>(project.resources.map((r: any, idx: number) => [r.id, idx]));
  const actEs = new Int32Array(na), actEf = new Int32Array(na), actDur = new Float64Array(na);
  const reqOff = new Uint32Array(na + 1), matCost = new Float64Array(na), isMs = new Uint8Array(na);
  const reqResList: number[] = [], reqQtyList: number[] = [];
  for (let i = 0; i < na; i++) {
    const a = project.activities[i];
    actEs[i] = cpm.ES[a.id] | 0;
    actEf[i] = cpm.EF[a.id] | 0;
    actDur[i] = a.dur;
    reqOff[i] = reqResList.length;
    for (const [r, n] of Object.entries(a.req) as [string, number][]) {
      const ri = resIdx.get(r);
      if (ri != null) { reqResList.push(ri); reqQtyList.push(n); }
    }
    const m = net.meta[a.id], T = TYPES[m.type];
    isMs[i] = T ? 0 : 1;
    if (T) {
      let mat = 0;
      for (const [k, per] of Object.entries(matsOf(T.m))) mat += (Math.round(per * (m.qty || 0) * 100) / 100) * MATERIALS[k][2];
      matCost[i] = mat;
    }
  }
  reqOff[na] = reqResList.length;
  const resRates = Float64Array.from(project.resources, (r: any) => r.rate);
  const wPeak = nr > 0 && na > 0 ? wasmSchedgenGeneratePeakCaps(nr, cpm.makespan | 0, actEs, actEf, actDur, reqOff, Uint32Array.from(reqResList), Float64Array.from(reqQtyList), resRates, matCost, isMs) : null;
  if (wPeak) {
    for (let r = 0; r < nr; r++) project.resources[r].cap = wPeak[2 + r];
  } else {
    const peak: Record<string, Float64Array> = {}, single: Record<string, number> = {};
    for (const a of project.activities) for (const [r, n] of Object.entries(a.req) as [string, number][]) {
      single[r] = Math.max(single[r] || 0, n);
      const d = peak[r] || (peak[r] = new Float64Array(cpm.makespan + 2));
      for (let t = cpm.ES[a.id]; t < cpm.ES[a.id] + Math.max(1, cpm.EF[a.id] - cpm.ES[a.id]) && t < d.length; t++) d[t] += n;
    }
    for (const r of project.resources) r.cap = Math.max(single[r.id] || 1, Math.ceil(Math.max(...(peak[r.id] || [1])) * 0.85));
  }
  // costs, materials, cost centres, three-point estimates
  const rate = new Map<string, number>(project.resources.map((r: any) => [r.id, r.rate])), tpOf = tpOfLib(library, s.industry), tp = threePoint(project, net.meta, tpOf), acts: Record<string, any> = {}, mats: Record<string, number> = {}, centres: Record<string, number> = {};
  let direct = 0;
  for (const a of project.activities) {
    const m = net.meta[a.id], T = TYPES[m.type];
    if (!T) { acts[a.id] = { type: 'MS' }; continue; }
    const res = (Object.entries(a.req) as [string, number][]).reduce((t, [r, n]) => t + n * (rate.get(r) || 0) * a.dur, 0);
    let mat = 0; const used: Record<string, number> = {};
    for (const [k, per] of Object.entries(matsOf(T.m))) { const q = Math.round(per * (m.qty || 0) * 100) / 100; used[k] = q; mat += q * MATERIALS[k][2]; mats[k] = (mats[k] || 0) + q; }
    const cost = Math.round(res + mat);
    direct += cost; centres[T.cc] = (centres[T.cc] || 0) + cost;
    acts[a.id] = { type: m.type, qty: m.qty, unit: m.unit, crews: m.crews, prod: m.prod, zone: m.zone, cost, costRes: Math.round(res), costMat: Math.round(mat), mats: used, cc: T.cc, tp: tp[a.id] || null };
  }
  project.dayCost = Math.round((direct * 0.12) / Math.max(1, cpm.makespan)); // site indirects about 12 % of direct cost, as a cost per day
  for (const a of project.activities) { a.blStart = cpm.ES[a.id]; a.blFinish = cpm.EF[a.id]; }
  Object.assign(project.activities.find((a: any) => a.id === net.milestones[0]), { status: 'Complete', actStart: 0, actFinish: 0 }); // notice to proceed is given on day 0
  project.ext = { SG: { spec: s, model: library ? library.model + '/' + (library.sources || []).length : 'prior', acts, materials: Object.fromEntries(Object.entries(mats).map(([k, q]) => [k, Math.round(q * 100) / 100])),
    costCentres: centres, direct, indirectPerDay: project.dayCost, floatLinks: added, zones: net.zones.map(z => z.label), milestones: net.milestones, baseline: true } };
  const v = validateProject(project, { cpm });
  if (!v.ok) problems.push('not valid: ' + issueText(v.errors, 3, v.nErrors));
  const pv = progressView(library, s.industry);
  const versions = s.versions ? progressVersions(project, net.meta, { count: s.versions, ratio: pv.n >= 5 && pv.ratio != null ? pv.ratio : 1.05, sig: pv.n >= 5 ? Math.min(0.4, pv.sig || 0.15) : 0.15, rng: rng.fork('progress') }) : [];
  for (const x of versions) { const c: any = solveCPM(x.project); if (!c || c.ok === false) problems.push('version ' + x.no + ' does not schedule'); }
  return { ok: !problems.length, spec: s, project, versions, scenarios: scenarioProjects(project, tp), tp, meta: net.meta, problems };
}
