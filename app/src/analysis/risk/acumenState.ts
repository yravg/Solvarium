// The Acumen Risk run of a project (ACC-RISK.2): the imported Acumen files (read, not raw) and the run settings, kept per
// Projects-store version as two 'acumen-risk' records (id 'files', id 'settings'), carried into every saved version like the
// O/ML/P inputs (runState.js saveInputs). Outside the store (demo, loose files) they live in localStorage per project name.
// The run result is not stored: it is re-run from these on demand (traces for the drivers are too large to keep).
import { baseOf, records } from '../timecost/model.js';
import { networkFromXer } from '../parity/network.js';
import { acumenModel, simulateAcumen, acumenSummary, acumenDrivers, acumenHistogram } from './acumen.js';

export type AcumenFileKey = 'unc' | 'register' | 'utpl' | 'matrix';
export type AcumenScenario = 'uncertainty' | 'none' | 'excl' | 'incl';
export type AcumenUnit = 'd' | 'h';
export type AcumenProbMode = 'bernoulli' | 'multiply';

export interface AcumenSettings {
  iterations: number;
  fixedSeed: boolean;
  seed: number;
  scenario: AcumenScenario;
  track: string;
  utplPick: string;
  pValue: number;
  topN: number;
  unit: AcumenUnit;
  probMode: AcumenProbMode;
}

export interface AcumenUncFile {
  rows: Array<{ id: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface AcumenRegisterFile {
  events: Array<{ id: string; name?: string; [key: string]: unknown }>;
  links: unknown[];
  steps?: unknown[];
  [key: string]: unknown;
}

export interface AcumenUtplItem {
  index: string | number;
  shape: string;
  min: number;
  mode: number;
  max: number;
  mean: number;
  sd?: number | null;
}

export interface AcumenUtplFile {
  items: AcumenUtplItem[];
  [key: string]: unknown;
}

export interface AcumenMatrixFile {
  tpl: { probs: unknown[]; [key: string]: unknown };
  [key: string]: unknown;
}

export interface AcumenFiles {
  unc: AcumenUncFile | null;
  register: AcumenRegisterFile | null;
  utpl: AcumenUtplFile | null;
  matrix: AcumenMatrixFile | null;
}

export type AcumenBag = AcumenFiles & AcumenSettings;

export interface AcumenContext {
  isDemo?: boolean;
  meta?: { name?: string };
  [key: string]: unknown;
}

export interface AcumenDriversOutput {
  p: number;
  acts: Array<{ code: string; name: string; unc: number; risk: number; total: number; crit: number; events: Array<[string, number]> }>;
  events: Array<{ id: string; name: string; total: number; acts: number; upTo: number }>;
  crit: Array<{ code: string; name: string; crit: number }>;
}

export interface AcumenLiveHandle {
  net: { tasks: Array<{ code: string; name: string; status?: string; type?: string; dur: number }> };
  model: { unc: Map<unknown, unknown>; events: unknown[]; missing: unknown[] };
  run: { iterations: number; track: number[]; samples: unknown[]; det: unknown[]; detStart: unknown[]; events: Array<{ id: string }> };
  inputs: { unc: unknown[]; register: AcumenRegisterFile | null; template: unknown; hourUnits: number; probMode: AcumenProbMode; track: string[] };
}

export interface AcumenRunOutput {
  live: AcumenLiveHandle;
  result: {
    scenario: AcumenScenario;
    n: number;
    seed: number;
    unc: number;
    events: number;
    missing: number;
    p: number;
    rows: Array<Record<string, unknown>>;
  };
}

export const ACUMEN_KIND = 'acumen-risk';
export const ACUMEN_FILES: readonly AcumenFileKey[] = ['unc', 'register', 'utpl', 'matrix'];
export const SCENARIOS: readonly AcumenScenario[] = ['uncertainty', 'none', 'excl', 'incl'];
export const ACUMEN_DEFAULTS: AcumenSettings = { iterations: 1000, fixedSeed: true, seed: 1, scenario: 'none', track: '', utplPick: '', pValue: 80, topN: 10, unit: 'd', probMode: 'bernoulli' };

const cidOf = (ctx: AcumenContext): string | null => (ctx.isDemo ? null : (baseOf(ctx).cid as string | null));
export const acumenKey = (ctx: AcumenContext): string => cidOf(ctx) || 'schedmate.acumen-risk.' + (ctx.isDemo ? 'demo' : (ctx.meta && ctx.meta.name) || 'project');

const arr = (v: unknown): v is unknown[] => Array.isArray(v);
/** Settings from an untrusted saved row: known keys only, each clamped to what the run accepts. */
export function normalizeSettings(s: unknown): AcumenSettings {
  const r = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>, d = ACUMEN_DEFAULTS;
  const int = (v: unknown, lo: number, hi: number, def: number): number =>
    (Number.isFinite(Number(v)) && v !== '' && v != null ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : def);
  return {
    iterations: int(r.iterations, 1, 100000, d.iterations), fixedSeed: r.fixedSeed !== false, seed: int(r.seed, 1, 2147483647, d.seed),
    scenario: SCENARIOS.includes(r.scenario as AcumenScenario) ? (r.scenario as AcumenScenario) : r.mitigated ? 'excl' : d.scenario,
    track: typeof r.track === 'string' ? r.track.slice(0, 2000) : d.track, utplPick: r.utplPick == null ? '' : String(r.utplPick).slice(0, 20),
    pValue: int(r.pValue, 0, 100, d.pValue), topN: int(r.topN, 0, 1000, d.topN), unit: r.unit === 'h' ? 'h' : 'd',
    probMode: r.probMode === 'multiply' ? 'multiply' : 'bernoulli',
  };
}
/** Files from an untrusted saved row: each kept only when it has the shape the readers give. */
export function normalizeFiles(f: unknown): AcumenFiles {
  const r = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
  const unc = r.unc as AcumenUncFile | null | undefined;
  const reg = r.register as AcumenRegisterFile | null | undefined;
  const utpl = r.utpl as AcumenUtplFile | null | undefined;
  const matrix = r.matrix as AcumenMatrixFile | null | undefined;
  return {
    unc: unc && arr(unc.rows) ? unc : null,
    register: reg && arr(reg.events) && arr(reg.links) ? { steps: [], ...reg } : null,
    utpl: utpl && arr(utpl.items) ? utpl : null,
    matrix: matrix && matrix.tpl && arr(matrix.tpl.probs) ? matrix : null,
  };
}

function readAll(ctx: AcumenContext): { files?: unknown; settings?: unknown } {
  const cid = cidOf(ctx);
  try {
    if (cid) {
      const rows = records().loadRecords(cid, ACUMEN_KIND) as Array<{ id: string; files?: unknown; settings?: unknown }>;
      return { files: (rows.find(r => r.id === 'files') || {}).files, settings: (rows.find(r => r.id === 'settings') || {}).settings };
    }
    const s = localStorage.getItem(acumenKey(ctx)); return s ? (JSON.parse(s) as { files?: unknown; settings?: unknown }) : {};
  } catch { return {}; }
}
/** The saved files and settings of the open version (defaults when none). */
export function loadAcumen(ctx: AcumenContext): AcumenBag {
  const { files, settings } = readAll(ctx);
  return { ...normalizeFiles(files), ...normalizeSettings(settings) };
}
/**
 * Save the files (what: 'files') or the settings (what: 'settings') of bag A. -> null, or the error message (storage full,
 * read-only version): nothing was written then, the session keeps the change.
 */
export function saveAcumen(ctx: AcumenContext, A: Partial<AcumenBag>, what: 'files' | 'settings'): string | null {
  const cid = cidOf(ctx);
  const files = Object.fromEntries(ACUMEN_FILES.map(k => [k, A[k] || null])), settings = normalizeSettings(A);
  try {
    if (cid) records().saveRecord(cid, ACUMEN_KIND, what === 'files' ? { id: 'files', files } : { id: 'settings', settings }, { carry: true });
    else {
      const prev = readAll(ctx);
      localStorage.setItem(acumenKey(ctx), JSON.stringify(what === 'files' ? { ...prev, files } : { ...prev, settings }));
    }
    return null;
  } catch (e) { return e && typeof e === 'object' && 'message' in e && (e as { message: unknown }).message ? String((e as { message: unknown }).message) : String(e); }
}

/**
 * One Acumen run of bag A on the P6 file's minute CPM, shaped for the views (no traces kept):
 * -> { live: { net, model, run } (for drivers at another P-value, session only), result: { scenario, n, seed, p, unc, events, missing,
 *    rows: [{ i, code, name, ...acumenSummary, hist, drv }] } }. Times in ms, contributions in minutes (net units).
 * The template rows of the Uncertainty Factor Editor (A.utplPick) fill every remaining task without its own row.
 */
export function runAcumen(
  xer: unknown,
  A: Partial<AcumenBag>,
  { seed = A.fixedSeed === false ? 1 + Math.floor(Math.random() * 2147483646) : A.seed }: { seed?: number } = {},
): AcumenRunOutput | null {
  const S = normalizeSettings({ ...A, seed });
  const net = networkFromXer(xer, { unit: 60000 }) as AcumenLiveHandle['net'];
  const rows = A.unc ? A.unc.rows : [];
  const it = A.utpl && A.utpl.items.find(x => String(x.index) === String(S.utplPick));
  const has = new Set(rows.map(r => r.id));
  const unc = !it ? rows : [...rows, ...net.tasks.filter(t => t.status !== 'Complete' && t.type === 'task' && !has.has(t.code))
    .map(t => ({ id: t.code, shape: it.shape, minPct: it.min / 100, mlPct: it.mode / 100, maxPct: it.max / 100, meanPct: it.mean / 100, sd: it.sd != null ? it.sd / 100 * t.dur : null, rem: t.dur, poe: 1 }))];
  const model = (acumenModel as (n: unknown, o: Record<string, unknown>) => AcumenLiveHandle['model'])(net, {
    unc, register: A.register || null, template: A.matrix && A.matrix.tpl, scenario: S.scenario, hourUnits: 60,
    track: S.track.split(/[\s,]+/).filter(Boolean), probMode: S.probMode,
  });
  const run = simulateAcumen(net, model, { iterations: S.iterations, seed: S.seed, trace: true }) as AcumenLiveHandle['run'] | null;
  if (!run) return null;
  const live: AcumenLiveHandle = { net, model, run, inputs: { unc, register: A.register || null, template: A.matrix && A.matrix.tpl, hourUnits: 60, probMode: S.probMode, track: run.track.map(i => net.tasks[i].code) } };
  const ps = [...new Set([50, 75, S.pValue])].filter(q => q > 0 && q < 100);
  return {
    live,
    result: {
      scenario: S.scenario, n: run.iterations, seed: S.seed, unc: model.unc.size, events: model.events.length, missing: model.missing.length,
      p: S.pValue,
      rows: run.track.map((i, k) => ({
        i, code: net.tasks[i].code, name: net.tasks[i].name, ...(acumenSummary(run.samples[k], run.det[k], ps, run.detStart[k]) as Record<string, unknown>),
        hist: acumenHistogram(run.samples[k]), drv: driversOf(live, k, S.pValue, A.register),
      })),
    },
  };
}
/** acumenDrivers of tracked task k at P-value p with codes and names (top 200 activities, every event, criticality top 200). */
export function driversOf(live: AcumenLiveHandle, k: number, p: number, register?: AcumenRegisterFile | null): AcumenDriversOutput {
  const { net, run } = live;
  const d = acumenDrivers(run, k, p) as {
    acts: Array<{ i: number; unc: number; risk: number; total: number; crit: number; events: Iterable<[number, number]> }>;
    events: Array<{ ei: number; total: number; acts: number; upTo: number }>;
    crit: Iterable<number>;
  };
  const names = new Map(((register && register.events) || []).map(e => [e.id, e.name || '']));
  const ev = (ei: number): string => run.events[ei].id; // run.events: the model's events that still have an activity to delay
  return {
    p,
    acts: d.acts.slice(0, 200).map(a => ({ code: net.tasks[a.i].code, name: net.tasks[a.i].name, unc: a.unc, risk: a.risk, total: a.total, crit: a.crit, events: [...a.events].map(([ei, v]) => [ev(ei), v] as [string, number]) })),
    events: d.events.map(e => ({ id: ev(e.ei), name: names.get(ev(e.ei)) || '', total: e.total, acts: e.acts, upTo: e.upTo })),
    crit: [...d.crit].map((v, i) => [i, v] as [number, number]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 200).map(([i, v]) => ({ code: net.tasks[i].code, name: net.tasks[i].name, crit: v })),
  };
}
