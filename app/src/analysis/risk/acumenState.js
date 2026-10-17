// The Acumen Risk run of a project (ACC-RISK.2): the imported Acumen files (read, not raw) and the run settings, kept per
// Projects-store version as two 'acumen-risk' records (id 'files', id 'settings'), carried into every saved version like the
// O/ML/P inputs (runState.js saveInputs). Outside the store (demo, loose files) they live in localStorage per project name.
// The run result is not stored: it is re-run from these on demand (traces for the drivers are too large to keep).
import { baseOf, records } from '../timecost/model.js';
import { networkFromXer } from '../parity/network.js';
import { acumenModel, simulateAcumen, acumenSummary, acumenDrivers, acumenHistogram } from './acumen.js';

export const ACUMEN_KIND = 'acumen-risk';
export const ACUMEN_FILES = ['unc', 'register', 'utpl', 'matrix'];
export const SCENARIOS = ['uncertainty', 'none', 'excl', 'incl'];
export const ACUMEN_DEFAULTS = { iterations: 1000, fixedSeed: true, seed: 1, scenario: 'none', track: '', utplPick: '', pValue: 80, topN: 10, unit: 'd', probMode: 'bernoulli' };

const cidOf = ctx => (ctx.isDemo ? null : baseOf(ctx).cid);
export const acumenKey = ctx => cidOf(ctx) || 'schedmate.acumen-risk.' + (ctx.isDemo ? 'demo' : (ctx.meta && ctx.meta.name) || 'project');

const arr = v => Array.isArray(v);
/** Settings from an untrusted saved row: known keys only, each clamped to what the run accepts. */
export function normalizeSettings(s) {
  const r = s && typeof s === 'object' ? s : {}, d = ACUMEN_DEFAULTS;
  const int = (v, lo, hi, def) => (Number.isFinite(+v) && v !== '' && v != null ? Math.min(hi, Math.max(lo, Math.round(+v))) : def);
  return {
    iterations: int(r.iterations, 1, 100000, d.iterations), fixedSeed: r.fixedSeed !== false, seed: int(r.seed, 1, 2147483647, d.seed),
    scenario: SCENARIOS.includes(r.scenario) ? r.scenario : r.mitigated ? 'excl' : d.scenario,
    track: typeof r.track === 'string' ? r.track.slice(0, 2000) : d.track, utplPick: r.utplPick == null ? '' : String(r.utplPick).slice(0, 20),
    pValue: int(r.pValue, 0, 100, d.pValue), topN: int(r.topN, 0, 1000, d.topN), unit: r.unit === 'h' ? 'h' : 'd',
    probMode: r.probMode === 'multiply' ? 'multiply' : 'bernoulli',
  };
}
/** Files from an untrusted saved row: each kept only when it has the shape the readers give. */
export function normalizeFiles(f) {
  const r = f && typeof f === 'object' ? f : {};
  return {
    unc: r.unc && arr(r.unc.rows) ? r.unc : null,
    register: r.register && arr(r.register.events) && arr(r.register.links) ? { steps: [], ...r.register } : null,
    utpl: r.utpl && arr(r.utpl.items) ? r.utpl : null,
    matrix: r.matrix && r.matrix.tpl && arr(r.matrix.tpl.probs) ? r.matrix : null,
  };
}

function readAll(ctx) {
  const cid = cidOf(ctx);
  try {
    if (cid) { const rows = records().loadRecords(cid, ACUMEN_KIND); return { files: (rows.find(r => r.id === 'files') || {}).files, settings: (rows.find(r => r.id === 'settings') || {}).settings }; }
    const s = localStorage.getItem(acumenKey(ctx)); return s ? JSON.parse(s) : {};
  } catch { return {}; }
}
/** The saved files and settings of the open version (defaults when none). */
export function loadAcumen(ctx) {
  const { files, settings } = readAll(ctx);
  return { ...normalizeFiles(files), ...normalizeSettings(settings) };
}
/**
 * Save the files (what: 'files') or the settings (what: 'settings') of bag A. -> null, or the error message (storage full,
 * read-only version): nothing was written then, the session keeps the change.
 */
export function saveAcumen(ctx, A, what) {
  const cid = cidOf(ctx);
  const files = Object.fromEntries(ACUMEN_FILES.map(k => [k, A[k] || null])), settings = normalizeSettings(A);
  try {
    if (cid) records().saveRecord(cid, ACUMEN_KIND, what === 'files' ? { id: 'files', files } : { id: 'settings', settings }, { carry: true });
    else {
      const prev = readAll(ctx);
      localStorage.setItem(acumenKey(ctx), JSON.stringify(what === 'files' ? { ...prev, files } : { ...prev, settings }));
    }
    return null;
  } catch (e) { return e && e.message ? e.message : String(e); }
}

/**
 * One Acumen run of bag A on the P6 file's minute CPM, shaped for the views (no traces kept):
 * -> { live: { net, model, run } (for drivers at another P-value, session only), result: { scenario, n, seed, p, unc, events, missing,
 *    rows: [{ i, code, name, ...acumenSummary, hist, drv }] } }. Times in ms, contributions in minutes (net units).
 * The template rows of the Uncertainty Factor Editor (A.utplPick) fill every remaining task without its own row.
 */
export function runAcumen(xer, A, { seed = A.fixedSeed === false ? 1 + Math.floor(Math.random() * 2147483646) : A.seed } = {}) {
  const S = normalizeSettings({ ...A, seed }), net = networkFromXer(xer, { unit: 60000 });
  const rows = A.unc ? A.unc.rows : [], it = A.utpl && A.utpl.items.find(x => String(x.index) === String(S.utplPick));
  const has = new Set(rows.map(r => r.id));
  const unc = !it ? rows : [...rows, ...net.tasks.filter(t => t.status !== 'Complete' && t.type === 'task' && !has.has(t.code))
    .map(t => ({ id: t.code, shape: it.shape, minPct: it.min / 100, mlPct: it.mode / 100, maxPct: it.max / 100, meanPct: it.mean / 100, sd: it.sd != null ? it.sd / 100 * t.dur : null, rem: t.dur, poe: 1 }))];
  const model = acumenModel(net, { unc, register: A.register || null, template: A.matrix && A.matrix.tpl, scenario: S.scenario, hourUnits: 60,
    track: S.track.split(/[\s,]+/).filter(Boolean), probMode: S.probMode });
  const run = simulateAcumen(net, model, { iterations: S.iterations, seed: S.seed, trace: true });
  if (!run) return null;
  const live = { net, model, run, inputs: { unc, register: A.register || null, template: A.matrix && A.matrix.tpl, hourUnits: 60, probMode: S.probMode, track: run.track.map(i => net.tasks[i].code) } };
  const ps = [...new Set([50, 75, S.pValue])].filter(q => q > 0 && q < 100);
  return { live, result: { scenario: S.scenario, n: run.iterations, seed: S.seed, unc: model.unc.size, events: model.events.length, missing: model.missing.length,
    p: S.pValue, rows: run.track.map((i, k) => ({ i, code: net.tasks[i].code, name: net.tasks[i].name, ...acumenSummary(run.samples[k], run.det[k], ps, run.detStart[k]),
      hist: acumenHistogram(run.samples[k]), drv: driversOf(live, k, S.pValue, A.register) })) } };
}
/** acumenDrivers of tracked task k at P-value p with codes and names (top 200 activities, every event, criticality top 200). */
export function driversOf(live, k, p, register) {
  const { net, run } = live, d = acumenDrivers(run, k, p), names = new Map(((register && register.events) || []).map(e => [e.id, e.name]));
  const ev = ei => run.events[ei].id; // run.events: the model's events that still have an activity to delay
  return {
    p,
    acts: d.acts.slice(0, 200).map(a => ({ code: net.tasks[a.i].code, name: net.tasks[a.i].name, unc: a.unc, risk: a.risk, total: a.total, crit: a.crit, events: [...a.events].map(([ei, v]) => [ev(ei), v]) })),
    events: d.events.map(e => ({ id: ev(e.ei), name: names.get(ev(e.ei)) || '', total: e.total, acts: e.acts, upTo: e.upTo })),
    crit: [...d.crit].map((v, i) => [i, v]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 200).map(([i, v]) => ({ code: net.tasks[i].code, name: net.tasks[i].name, crit: v })),
  };
}
