// RS-WASM.1: one door to the CPM. engineApi.cpm(project, opts) is solveCPM (engine.js), unless the runtime flag is on
// (?engine=wasm in the URL, or localStorage 'airl.engine' === 'wasm'): then a plain project is solved by the Rust port
// (engine-rs/crates/solvarium-wasm, built by scripts/build-engine-wasm.mjs into src/engine/wasm/pkg/, gitignored).
// Anything else falls back to JS: the package missing or not loaded yet, solver options, a calendar the Rust constructor
// cannot rebuild, a refusal (progress, constraints, LOE, ...) or any error. lastEngine / lastFallbackReason say which ran.
// The WASM result has solveCPM's shape and key order, field for field (scripts/test-engine-wasm.mjs).
import { solveCPM, makeCalendarWithExceptions } from './engine.js';

let pkg = {}; // Vite turns this into a lazy importer, or {} when the package was never built; plain Node has no import.meta.glob
try { pkg = import.meta.glob('./wasm/pkg/solvarium_wasm.js'); } catch { /* Node: engineApi.load(mod) instead */ }

let wasm = null, loading = null, loadError = null;

function flagOn() {
  try { if (new URLSearchParams(globalThis.location?.search || '').get('engine') === 'wasm') return true; } catch {}
  try { return globalThis.localStorage?.getItem('airl.engine') === 'wasm'; } catch { return false; }
}

// the input solvarium-wasm reads (gen-engine-golden.mjs shape); null + why when a calendar is not its constructor's output
function toInput(p) {
  const calendars = [];
  for (const [id, c] of Object.entries(p.calendars || {})) {
    const nw = c.exceptions || [], wk = c.workExceptions || [];
    let same = Array.isArray(c.week) && c.week.length === 7 && c.isWork;
    if (same) {
      const r = makeCalendarWithExceptions(id, c.name, c.week, c.day0, c.horizon, nw, wk).isWork;
      same = r.length === c.isWork.length && r.every((w, t) => w === c.isWork[t]);
    }
    if (!same) return { why: `calendar ${id} is not rebuildable from week / day0 / exceptions` };
    calendars.push({ id, name: c.name || '', week: c.week.map(w => (w ? 1 : 0)), day0: c.day0, horizon: c.horizon, nonWorkDays: nw, workDays: wk });
  }
  return {
    input: {
      horizon: p.horizon, defaultCal: p.defaultCal, dataDate: p.dataDate, calendars,
      resources: (p.resources || []).map(r => ({ id: r.id, cap: r.cap })),
      // the fields Rust refuses travel too, so a non-plain project is refused there instead of solved wrong
      activities: p.activities.map(({ id, dur, cal, preds, req, status, cstr, cstr2, kind, intr }) => ({ id, dur, cal, preds, req, status, cstr, cstr2, kind, intr })),
    },
  };
}

// the golden-shaped Rust output as solveCPM returns it: maps keyed by id (forward values in topological order,
// backward ones in reverse, like cpmSolve fills them), critical a Set in activity order, usage Int16Arrays
function toResult(p, o) {
  if (!o.ok) return { ok: false, error: o.error, cycle: o.cycle };
  const idx = new Map(p.activities.map((a, i) => [a.id, i])), back = [...o.order].reverse();
  const map = (k, ids) => { const r = {}; for (const id of ids) r[id] = o[k][idx.get(id)]; return r; };
  const usage = {};
  p.resources.forEach((r, i) => { usage[r.id] = Int16Array.from(o.usage[i]); });
  return {
    ok: true, mode: 'cpm', S: map('S', o.order), F: map('F', o.order), ES: map('ES', o.order), EF: map('EF', o.order),
    LS: map('LS', back), LF: map('LF', back), TF: map('TF', back), critical: new Set(o.critical), makespan: o.makespan,
    makespanWd: o.makespanWd, usage, overloads: o.overloads, order: o.order, dataDate: 0, RS: map('RS', o.order), REM: map('REM', o.order),
    loeDur: {}, violations: [],
  };
}

export const engineApi = {
  lastEngine: 'js',
  lastFallbackReason: null,
  flag: null, // true / false overrides the URL / localStorage flag (tests)
  // mod: an initialised solvarium_wasm module (Node); else the built package, fetched once
  load(mod) {
    if (mod) { wasm = mod; return Promise.resolve(true); }
    if (!loading) {
      const imp = Object.values(pkg)[0];
      loading = !imp ? Promise.reject(new Error('package not built (node scripts/build-engine-wasm.mjs)'))
        : imp().then(async m => { await m.default(); wasm = m; return true; });
      loading = loading.catch(e => { loadError = e.message || String(e); return false; });
    }
    return loading;
  },
  cpm(project, opts = {}) {
    const js = (why) => { this.lastEngine = 'js'; this.lastFallbackReason = why; return solveCPM(project, opts); };
    if (!(this.flag ?? flagOn())) return js(null);
    if (!wasm) { this.load(); return js(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading'); }
    if (Object.keys(opts).length) return js('solver options');
    try {
      const { input, why } = toInput(project);
      if (!input) return js(why);
      const out = JSON.parse(wasm.solve_cpm(JSON.stringify(input)));
      if (out.unsupported || out.ok === undefined) return js(out.error || 'wasm returned no result');
      this.lastEngine = 'wasm'; this.lastFallbackReason = null;
      return toResult(project, out);
    } catch (e) { return js(`wasm error: ${e.message || e}`); }
  },
};
if (flagOn()) engineApi.load(); // start fetching at import, so the first solve after start-up finds it ready more often
