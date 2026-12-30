// RS-WASM.1: one door to the CPM. engineApi.cpm(project, opts) solves a plain project with the Rust port (engine-rs/crates/solvarium-wasm,
// built by scripts/build-engine-wasm.mjs into src/engine/wasm/pkg/, gitignored; the Docker image and CI build it before vite), the
// default since RS-WASM.3; ?engine=js in the URL or localStorage 'airl.engine' === 'js' opts out to solveCPM (engine.js).
// Anything else falls back to JS: the package missing or not loaded yet, solver options, a calendar the Rust constructor
// cannot rebuild, a refusal (progress, constraints, LOE, ...) or any error. lastEngine / lastFallbackReason say which ran.
// The WASM result has solveCPM's shape and key order, field for field (scripts/test-engine-wasm.mjs).
import { solveCPM, makeCalendarWithExceptions, createOptimizer, isFastProject, airl } from './engine.js';
import { hasResourceDemand, shortCircuitZeroDemand } from './resourceDemand.ts';
import { solveRcpspRlJs } from './rcpspRl.ts';
import { spiderFloatSet, spiderSummary, spiderExportFields, wbsSummaries } from '../analysis/parity/spiderFloats.ts';
import { mainWbsCode } from '../workspace/logic/wbsCodes.ts';
import { effectiveActualCost, effectivePct, normalizeStatus } from '../analysis/progress/progressModel.ts';

let pkg = {}; // Vite turns this into a lazy importer, or {} when the package was never built; plain Node has no import.meta.glob
try { pkg = import.meta.glob('./wasm/pkg/solvarium_wasm.js'); } catch { /* Node: engineApi.load(mod) instead */ }

let wasm = null, loading = null, loadError = null;
let floatStores = new WeakMap(); // RS-FLD.7: net.cals -> { store: wasm FloatCals, at: Map(WorkCalendar -> index) }, so the segments cross once per network
let analysisSessions = new WeakMap();
let yrmSessions = new WeakMap();

// RS-WASM.3: on unless opted out; ?engine=js|wasm in the URL wins over localStorage 'airl.engine'. Node and a Web Worker have neither, so
// they are on too: Node solves in JS until engineApi.load(mod), the worker gets the page's choice (engineJob.js runSearch)
function flagOn() {
  const pick = (get) => { try { const v = get(); return v === 'js' ? false : v === 'wasm' ? true : null; } catch { return null; } };
  return pick(() => new URLSearchParams(globalThis.location?.search || '').get('engine')) ?? pick(() => globalThis.localStorage?.getItem('airl.engine')) ?? pick(() => globalThis.process?.env?.SOLV_ENGINE) ?? true;
}

let nodeIoWasm = null;
let nodeSyncTried = false;
function trySyncNodeIoWasm() {
  if (wasm) return wasm;
  if (nodeIoWasm) return nodeIoWasm;
  if (nodeSyncTried || typeof globalThis.window !== 'undefined') return null;
  nodeSyncTried = true;
  const proc = globalThis.process;
  if (!proc?.versions?.node || typeof proc.getBuiltinModule !== 'function') return null;
  try {
    const fs = proc.getBuiltinModule('node:fs');
    const path = proc.getBuiltinModule('node:path');
    const mod = proc.getBuiltinModule('node:module');
    const url = proc.getBuiltinModule('node:url');
    const dirs = [
      path.join(path.dirname(url.fileURLToPath(import.meta.url)), 'wasm', 'pkg'),
      path.join(proc.cwd(), 'src', 'engine', 'wasm', 'pkg'),
      path.join(proc.cwd(), 'app', 'src', 'engine', 'wasm', 'pkg'),
    ];
    const pkgDir = dirs.find((d) => fs.existsSync(path.join(d, 'solvarium_wasm_bg.wasm')) && fs.existsSync(path.join(d, 'solvarium_wasm.js')));
    if (!pkgDir) return null;
    const wasmPath = path.join(pkgDir, 'solvarium_wasm_bg.wasm');
    const jsPath = path.join(pkgDir, 'solvarium_wasm.js');
    const m = mod.createRequire(import.meta.url)(jsPath);
    if (typeof m?.initSync === 'function') {
      m.initSync({ module: fs.readFileSync(wasmPath) });
      nodeIoWasm = m;
      return m;
    }
  } catch { /* fall through */ }
  return null;
}

// the input solvarium-wasm reads (gen-engine-golden.mjs shape); null + why when a calendar is not its constructor's output
// JSON.stringify rounds an integer past 2^53 and writes NaN / Infinity as null, so Rust would solve other numbers than JS
const unsafe = (x) => typeof x === 'number' && !(Math.abs(x) <= Number.MAX_SAFE_INTEGER);
function toInput(p) {
  for (const a of p.activities) {
    if (!Array.isArray(a.preds)) return { why: `activity ${a.id}: preds is not a list` };
    if (unsafe(a.dur) || a.preds.some(l => unsafe(l?.lag)) || Object.values(a.req || {}).some(unsafe)) return { why: `activity ${a.id}: a number that is not a safe integer` };
  }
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
    makespanWd: o.makespanWd, usage, overloads: o.overloads.map(({ res, from, to, peak }) => ({ res, from, to, peak })), order: o.order, dataDate: 0, RS: map('RS', o.order), REM: map('REM', o.order),
    loeDur: {}, violations: [],
  };
}

// RS-FLD.7: the network spiderFloatSet reads (solvarium-fields floats.rs FloatNet): calendar keys as indices, each key's calendar as
// ref(calendar) = its index in the WASM calendar store; durOf, the first FinDir, the Spider DPH and lagCal resolved as spiderFloats.js resolves
// them. Throws on a number JSON would carry differently (NaN, Infinity).
const finite = (x, what) => { if (x != null && !Number.isFinite(x)) throw new Error(`${what} is not a finite number`); return x ?? null; };
export function floatNetInput(net, base, ref) {
  const { tasks, cals } = net, o = net.options || {}, keys = [], at = new Map();
  const cal = (k) => {
    const s = String(k);
    if (!at.has(s)) { if (!cals[k]) throw new Error(`calendar ${s} is missing`); at.set(s, keys.length); keys.push(k); }
    return at.get(s);
  };
  const day = (k) => { const m = net.calMeta && net.calMeta[k]; return m && m.hoursPerDay > 0 ? m.hoursPerDay : 8; };
  const input = {
    unit: net.unit, lite: o.withoutFloat === true, criticalUnits: finite(o.criticalUnits, 'criticalUnits'), hammockCritical: o.hammockCritical !== false,
    dataDate: finite(net.dataDate, 'dataDate'), projCal: cals[o.projCal] ? cal(o.projCal) : null, projDay: day(o.projCal),
    tasks: tasks.map((t, i) => ({
      code: t.code, name: t.name, cal: cal(t.cal), plain: cal(t.plainCal || t.cal), ham: t.type === 'hammock',
      dur: finite((base.dur && i in base.dur ? base.dur[i] : t.dur) || 0, 'duration'), durType: !!t.spider && String(t.spider.dph) === 'Duration',
      finDir: finite((t.cstr || []).find(k => k.type === 'CS_MEOB' && k.t != null)?.t, 'FinDir'), done: t.status === 'Complete',
    })),
    links: net.links.map(l => ({
      from: l.from, to: l.to, type: l.type, lag: finite(l.lag || 0, 'lag'), cal: cal(l.cal && cals[l.cal] ? l.cal : cals[o.projCal] ? o.projCal : tasks[l.from].cal),
      volK: typeof l.volK === 'number' && !Number.isNaN(l.volK) ? finite(l.volK, 'volume lag') : null,
    })),
  };
  input.cals = keys.map(k => ({ cal: ref(cals[k]), day: day(k) }));
  return input;
}
export function floatBaseInput(base) {
  const dates = (a, what) => { if (!Array.isArray(a)) throw new Error(`${what} is not an array`); return Array.from(a, x => finite(x, what)); };
  return { ES: dates(base.ES, 'ES'), EF: dates(base.EF, 'EF'), LS: dates(base.LS, 'LS'), LF: dates(base.LF, 'LF'), finish: finite(base.finish, 'finish'), es0: base.es0 ? dates(base.es0, 'es0') : null };
}
// the main WBS structure's rows as wbsSummaries reads them (floats.rs WbsInput)
export function wbsInput(net, source) {
  if (!source || !Array.isArray(source.wbsCont) || !source.wbsCont.length) return [];
  const struct = mainWbsCode(source), idx = new Map(net.tasks.map((t, i) => [t.code, i])), own = {};
  for (const ob of source.wbsObjects || []) if (String(ob.StructCode) === struct) (own[String(ob.ParentCode)] = own[String(ob.ParentCode)] || []).push(String(ob.ObjCode));
  return source.wbsCont.filter(w => String(w.StructCode) === struct).map(w => {
    const lv = +w.Level;
    return { code: String(w.Code), name: String(w.Name || w.Code), level: Number.isNaN(lv) ? null : finite(lv, 'Level'), bsc: w.BSC === undefined ? null : String(w.BSC), objs: (own[String(w.Code)] || []).map(c => idx.get(c)).filter(v => v != null) };
  });
}

export const engineApi = {
  lastEngine: 'js',
  lastFallbackReason: null,
  flag: null, // true / false overrides the URL / localStorage flag (tests)
  enabled() { return this.flag ?? flagOn(); },
  isLoaded() { return !!wasm; },
  isIoLoaded() { return !!(wasm || nodeIoWasm); },
  loadNodeSync() { return this.enabled() ? !!trySyncNodeIoWasm() : false; },
  ioRawCall(fnName, args) {
    if (!this.enabled()) return { ok: false, fallback: true, value: null };
    const m = wasm || trySyncNodeIoWasm();
    if (!m || typeof m[fnName] !== 'function') {
      if (!m) this.load();
      return { ok: false, fallback: true, value: null };
    }
    try {
      return { ok: true, fallback: false, value: m[fnName](...args) };
    } catch {
      return { ok: false, fallback: true, value: null };
    }
  },
  // mod: an initialised solvarium_wasm module (Node); else the built package, fetched once
  load(mod) {
    if (mod) { wasm = mod; floatStores = new WeakMap(); analysisSessions = new WeakMap(); yrmSessions = new WeakMap(); return Promise.resolve(true); }
    if (!loading) {
      const imp = Object.values(pkg)[0];
      loading = !imp ? Promise.reject(new Error('package not built (node scripts/build-engine-wasm.mjs)'))
        : imp().then(async m => {
          const embedded = globalThis.__SOLVARIUM_OFFLINE_WASM__;
          if (embedded) await m.default({ module_or_path: await embedded() });
          else await m.default();
          wasm = m;
          return true;
        });
      loading = loading.catch(e => { loadError = e.message || String(e); return false; });
    }
    return loading;
  },
  cpm(project, opts = {}) {
    const js = (why) => { this.lastEngine = 'js'; this.lastFallbackReason = why; return solveCPM(project, opts); };
    if (!this.enabled()) return js(null);
    if (!wasm) { this.load(); return js(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading'); }
    if (Object.keys(opts).length) return js('solver options');
    let why, res; // the JS fallback runs outside the try, so its own throw reaches the caller as it does without the flag
    try {
      const t = toInput(project);
      if (!t.input) why = t.why;
      else {
        const out = JSON.parse(wasm.solve_cpm(JSON.stringify(t.input)));
        if (out.unsupported || out.ok === undefined) why = out.error || 'wasm returned no result';
        else res = toResult(project, out);
      }
    } catch (e) { why = `wasm error: ${e.message || e}`; }
    if (!res) return js(why);
    this.lastEngine = 'wasm'; this.lastFallbackReason = null;
    return res;
  },
  // RS-FLD.6: a Spider field family over its JSON input (spiderFields/<family>.js <family>Input), batch over every activity: the Rust port
  // (solvarium-wasm fields_<family>) or js(input), the family's JS rules, on the same fallback rule as cpm(); a number that is not finite has no JSON
  fieldsVia(fn, input, js, ...pre) { // pre: arguments before the JSON text (xlg's core name)
    const fall = (why) => { try { return js(input); } finally { this.lastEngine = 'js'; this.lastFallbackReason = why; } };
    if (!this.enabled()) return fall(null);
    if (!wasm) { this.load(); return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading'); }
    let why, rows;
    try {
      let bad = null;
      const text = JSON.stringify(input, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad = k; return v; });
      if (bad != null) why = `${fn}: a number that is not finite (${bad})`;
      else { const o = JSON.parse(wasm[fn](...pre, text)); if (Array.isArray(o.rows) || o.rows === null) rows = o.rows; else why = o.error || 'wasm returned no rows'; }
    } catch (e) { why = `wasm error: ${e.message || e}`; }
    if (rows === undefined) return fall(why);
    this.lastEngine = 'wasm'; this.lastFallbackReason = null;
    return rows;
  },
  fieldsAttrs(input, js) { return this.fieldsVia('fields_attrs', input, js); },
  // RS-FLD.7: a solvarium-fields float request (FloatCals.run, JSON in / out) with the JS fallback; make(ref) builds it, ref(calendar) puts a
  // calendar of `cals` (net.cals) in the store kept for that object. out = the parsed answer, else why = the reason JS answers
  fieldsFloats(make, cals = null) {
    if (!this.enabled()) return { why: null };
    if (!wasm) { this.load(); return { why: loadError ? `wasm load failed: ${loadError}` : 'wasm still loading' }; }
    try {
      let st = cals && floatStores.get(cals);
      if (!st) { st = { store: new wasm.FloatCals(), at: new Map() }; if (cals) floatStores.set(cals, st); }
      const ref = (c) => { let k = st.at.get(c); if (k === undefined) { k = st.store.add(c.starts, c.ends, c.unit); st.at.set(c, k); } return k; };
      const out = JSON.parse(st.store.run(JSON.stringify(make(ref))));
      return out.unsupported || out.error ? { why: out.error || 'wasm returned no result' } : { out };
    } catch (e) { return { why: `wasm error: ${e.message || e}` }; }
  },
  ran(why) { this.lastEngine = why === undefined ? 'wasm' : 'js'; this.lastFallbackReason = why ?? null; },
  // spiderFloatSet + spiderSummary of one Spider CPM solve (timeCpm.js), one call; the incremental path (inc) stays JS
  spiderFloats(net, base, inc = null) {
    const r = inc ? { why: 'incremental float set' } : this.fieldsFloats((ref) => ({ op: 'set', net: floatNetInput(net, base, ref), base: floatBaseInput(base) }), net.cals);
    if (!r.out) {
      try { const set = spiderFloatSet(net, base, inc); return { set, project: set.rows ? spiderSummary(net, base) : null }; }
      finally { this.ran(r.why); }
    }
    this.ran(r.why);
    const set = { rows: r.out.rows, finish: r.out.finish };
    if (r.out.slf) Object.defineProperty(set, 'st', { value: { SLF: r.out.slf, NLF: r.out.nlf } }); // (not enumerable, as spiderFloatSet keeps it)
    return { set, project: r.out.project };
  },
  // wbsSummaries(net, base, source)
  spiderWbs(net, base, source) {
    const wbs = wbsInput(net, source);
    if (!wbs.length) return wbsSummaries(net, base, source);
    const r = this.fieldsFloats((ref) => ({ op: 'wbs', net: floatNetInput(net, base, ref), base: floatBaseInput(base), wbs }), net.cals);
    this.ran(r.why);
    return r.out ? r.out.wbs : wbsSummaries(net, base, source);
  },
  // spiderExportFields of every row (null rows stay null)
  spiderExportFields(rows) {
    const r = this.fieldsFloats(() => ({ op: 'export', rows }));
    this.ran(r.why);
    return r.out ? r.out.fields : rows.map(spiderExportFields);
  },
  fieldsAssign(input, js) { return this.fieldsVia('fields_assign', input, js); },
  // RS-FLD.4: cost (spiderCostRows input, rows null = no cost components), per-activity finance (activityCashFlows -> activityFinance values in acts order), EVA (evaActivities)
  fieldsCost(input, js) { return this.fieldsVia('fields_cost', input, js); },
  fieldsFinance(input, js) { return this.fieldsVia('fields_finance', input, js); },
  fieldsEva(input, js) { return this.fieldsVia('fields_eva', input, js); },
  fieldsRisk(input, js) { return this.fieldsVia('fields_risk', input, js); },
  // RS-FUSE.2: Acumen Fuse metrics { metrics, rows, project, vars } -> one evalMetric result per metric (js = fuse.js evalMetrics, so the Fuse
  // library stays out of this chunk). A row value that is undefined has no JSON (and `k in row` sees it), so JS answers. ponytail: an array
  // result keeps NaN in JS and reads null from Rust (shown only by a formula that returns a list; Fuse metrics return one number)
  fuseMetrics(input, js) {
    if (input.rows.some(r => Object.values(r).includes(undefined))) { this.ran('fuse_metrics: a row value that is undefined'); return js(input); }
    return this.fieldsVia('fuse_metrics', input, js);
  },
  // RS-XLG.5: an Excel Gantt Studio core by its JS name (sequenceCheck / remapNames / evalNtp) on the same input; js = that JS function
  xlg(name, input, js) { return this.fieldsVia('xlg', input, (i) => [js(i)], name)[0]; },
  // RS-XLG.4: vessel tracks (analysis/xlg/tracks.ts vesselTracks input) in Rust (solvarium-wasm xlg_tracks, the output in rows[0]), else js(input)
  xlgTracks(input, js) { return this.fieldsVia('xlg_tracks', input, (i) => [js(i)])[0]; },
  // RS-WASM.2: createOptimizer (engine.js) with the same flag: a fast-path time search (isFastProject, not a domain dataset) steps in Rust
  // (SearchRun), draw for draw the JS fast optimizer; anything else, or a Rust refusal / error, is E.createOptimizer as before
  createOptimizer(project, opts = {}, jsCreate = createOptimizer) { // jsCreate: the page's engine (app.E), so its tests can count it
    if (opts.shortCircuitZeroDemand && !project.domain && !hasResourceDemand(project)) {
      this.lastEngine = 'js'; this.lastFallbackReason = 'zero resource demand';
      return shortCircuitZeroDemand(project, opts);
    }
    const js = (why) => { this.lastEngine = 'js'; this.lastFallbackReason = why; return jsCreate(project, opts); };
    if (!this.enabled()) return js(null);
    if (!wasm) { this.load(); return js(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading'); }
    if ((opts.objective || 'time') !== 'time' || project.domain || !isFastProject(project)) return js('not the fast search path');
    const { seed = 12, iters = 90000, samples, warmStarts } = opts, whole = (x) => Number.isSafeInteger(x) && x >= 0;
    if (!Number.isSafeInteger(seed) || !whole(iters) || !(samples == null || whole(samples))) return js('search options');
    let why, run;
    try {
      const t = toInput(project);
      if (!t.input) why = t.why;
      else run = new wasm.SearchRun(JSON.stringify(t.input), JSON.stringify({ seed: seed >>> 0, iters, samples, warmStarts: (warmStarts || []).filter(Array.isArray) }));
    } catch (e) { why = `wasm error: ${e.message || e}`; }
    if (!run) return js(why);
    this.lastEngine = 'wasm'; this.lastFallbackReason = null;
    return wasmOptimizer(project, run);
  },
  solveAuto(project, opts = {}) {
    const schedules = Math.min(200000, Math.max(1, Math.round(+(opts.schedules ?? 2000) || 2000)));
    const seed = Number.isInteger(opts.seed) ? (opts.seed >>> 0) : 12;
    const reqEngine = opts.engine || 'auto';
    const zero = !hasResourceDemand(project);
    const usedCals = new Set((project.activities || []).map(a => a.cal || project.defaultCal).filter(Boolean));
    const hasCalNonWork = [...usedCals].some(cid => {
      const c = project.calendars && project.calendars[cid];
      return c && ((Array.isArray(c.week) && c.week.some(w => !w)) || (c.exceptions && c.exceptions.length > 0));
    });
    const hasSpecialAct = (project.activities || []).some(a =>
      a.cstr || a.cstr2 || (a.status && a.status !== 'NotStart' && a.status !== 'Not Started') ||
      (a.kind && a.kind !== 'Task' && a.kind !== 'task') ||
      (a.preds || []).some(l => (l.type && l.type !== 'FS') || (l.lag && l.lag !== 0))
    );
    const airlFallback = (reason) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = reason;
      if (!zero && reqEngine === 'rcpsp-rl' && !hasCalNonWork && !hasSpecialAct) {
        const rlOut = solveRcpspRlJs(project, { schedules, seed });
        if (rlOut && rlOut.ok) return { ...rlOut, zeroDemand: false, reason: `${rlOut.reason} (${reason})` };
      }
      const c = solveCPM(project);
      if (!c || c.ok === false) return { ok: false, error: (c && c.error) || 'CPM failed' };
      let bestOrder = [...c.order].sort((a, b) => (c.LF[a] ?? 0) - (c.LF[b] ?? 0));
      let bestRes = airl(project, bestOrder);
      if (!bestRes || bestRes.ok === false) return { ok: false, error: (bestRes && bestRes.error) || 'AIRL failed' };
      let used = 1, toBest = 1;
      if (!zero && schedules > 1 && bestRes.makespan > c.makespan) {
        try {
          const budget = Math.min(schedules, 20000);
          const opt = createOptimizer(project, { objective: 'time', seed, iters: budget });
          const lim = Math.min(budget - 1, opt.total || (budget - 1));
          if (opt.best && opt.best.res && opt.best.res.ok && opt.best.res.makespan < bestRes.makespan) {
            bestRes = opt.best.res; bestOrder = opt.best.order.slice(); toBest = 1;
          }
          for (let i = 0; i < lim && bestRes.makespan > c.makespan; i++) {
            opt.step(); used++;
            if (opt.best.res.ok && opt.best.res.makespan < bestRes.makespan) {
              bestRes = opt.best.res; bestOrder = opt.best.order.slice(); toBest = used;
            }
          }
        } catch (_e) { bestOrder = bestOrder.slice(); }
      }
      const start = {}, finish = {};
      for (const a of project.activities || []) {
        start[a.id] = bestRes.S[a.id];
        finish[a.id] = bestRes.F[a.id];
      }
      return {
        ok: true, engine: 'airl-opt', reason: zero ? 'zero resource demand (CPM earliest-start schedule is proven optimal)' : reason,
        verified: true, zeroDemand: zero,
        makespan: bestRes.makespan, lowerBound: c.makespan, cpm: c.makespan,
        provenOptimal: bestRes.makespan === c.makespan, schedules: used, schedulesToBest: toBest,
        features: { n: (project.activities || []).length, k: (project.resources || []).length, disjunctive: false },
        order: bestOrder, start, finish,
      };
    };
    if (reqEngine === 'airl') return airlFallback('requested day-grid airl engine');
    if (hasCalNonWork || hasSpecialAct) return airlFallback('calendars, lags, constraints, or progress present (day-grid engine)');
    if (!this.enabled()) return airlFallback('wasm engine disabled by flag');
    const wasmFn = wasm && (typeof wasm.solve_auto === 'function' ? wasm.solve_auto : typeof wasm.solve_rcpsp_auto === 'function' ? wasm.solve_rcpsp_auto : null);
    if (!wasmFn) {
      this.load();
      return airlFallback(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const payload = {
        resources: (project.resources || []).map(r => ({ id: r.id, cap: r.cap })),
        activities: (project.activities || []).map(a => ({ id: a.id, dur: a.dur, preds: a.preds || [], req: a.req || {} })),
        schedules, seed, engine: reqEngine,
      };
      const out = JSON.parse(wasmFn(JSON.stringify(payload)));
      if (!out || !out.ok || out.unsupported) return airlFallback((out && out.error) || 'wasm rcpsp declined');
      if (!zero && reqEngine === 'rcpsp-rl' && out.engine !== 'rcpsp-rl') return airlFallback('wasm missing rcpsp-rl');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      if (out.zeroDemand === undefined) out.zeroDemand = zero;
      if (!Array.isArray(out.order)) {
        const c = solveCPM(project);
        out.order = c && c.ok ? [...c.order].sort((a, b) => (out.start[a] - out.start[b]) || 0) : (project.activities || []).map(a => a.id);
      }
      return out;
    } catch (e) {
      return airlFallback(`wasm error: ${e.message || e}`);
    }
  },
  rcpspAuto(project, opts = {}) { return this.solveAuto(project, opts); },
  p6Cpm(net, over, jsSolve) {
    const o = (net && net.options) || {};
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsSolve(net, over);
    };
    if (o.profile === 'spider') return fall('spider profile uses JS timeCpm');
    if (!this.enabled()) return fall('wasm engine disabled by flag');
    if (!wasm || typeof wasm.solve_p6_cpm !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const { payload } = packP6Net(net, over);
      const out = JSON.parse(wasm.solve_p6_cpm(JSON.stringify(payload)));
      if (!out || out.unsupported) return fall((out && out.error) || 'wasm p6 cpm declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      if (!out.ok) return { ok: false, error: out.error || 'loop in logic', loops: out.loops || [] };
      out.critical = Uint8Array.from(out.critical, b => (b ? 1 : 0));
      out.longestPath = Uint8Array.from(out.longestPath, b => (b ? 1 : 0));
      out.startDriven = Uint8Array.from(out.startDriven, b => (b ? 1 : 0));
      return out;
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  p6Level(input, jsSolve) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsSolve(input);
    };
    if (!this.enabled()) return fall('wasm engine disabled by flag');
    if (!wasm || typeof wasm.level_p6_resources !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const { payload: netPayload, refCal, finishCals } = packP6Net(input.net, null);
      const resources = (input.resources || []).map(r => ({
        id: String(r.id), name: String(r.name || r.id),
        cal: refCal(r.cal), maxUnitsPerHour: Number(r.maxUnitsPerHour ?? 1),
      }));
      netPayload.cals = finishCals();
      const curves = (input.curves || []).map(c => ({
        id: String(c.id), name: String(c.name || c.id), points: Array.from(c.points || []),
      }));
      const assignments = (input.assignments || []).map(a => ({
        task: a.task, resource: a.resource, unitsPerHour: Number(a.unitsPerHour ?? 1),
        budgetedUnits: Number(a.budgetedUnits ?? 0), remainingUnits: Number(a.remainingUnits ?? 0),
        curve: a.curve ?? null, lag: a.lag ?? 0,
      }));
      const lo = input.levelOptions || {};
      const levelOptions = {
        resourcesToLevel: lo.resourcesToLevel || [], withinTotalFloat: !!lo.withinTotalFloat,
        preserveEarlyLate: !!lo.preserveEarlyLate, sortCriteria: lo.sortCriteria || [],
        maxOverAllocPct: Number(lo.maxOverAllocPct ?? 0),
      };
      const out = JSON.parse(wasm.level_p6_resources(JSON.stringify({ net: netPayload, resources, curves, assignments, levelOptions })));
      if (!out || out.unsupported) return fall((out && out.error) || 'wasm p6 level declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      if (out.cpm && out.cpm.ok) {
        out.cpm.critical = Uint8Array.from(out.cpm.critical, b => (b ? 1 : 0));
        out.cpm.longestPath = Uint8Array.from(out.cpm.longestPath, b => (b ? 1 : 0));
        out.cpm.startDriven = Uint8Array.from(out.cpm.startDriven, b => (b ? 1 : 0));
      }
      return out;
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  preserveXerTables(baseXer, exportedXer, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback ? jsFallback(baseXer, exportedXer) : exportedXer;
    };
    if (!this.enabled()) return fall('wasm engine disabled by flag');
    if (!wasm || typeof wasm.preserve_xer_tables !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.preserve_xer_tables(String(baseXer || ''), String(exportedXer || '')));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm xer preserve declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.text;
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  parseXer(text, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(text);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.parse_xer_tables !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.parse_xer_tables(String(text)));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm xer parse declined');
      const tables = Object.create(null);
      for (const tbl of out.tables || []) {
        tables[tbl.name] = {
          fields: tbl.fields || [],
          rows: (tbl.rows || []).map(r => Object.assign(Object.create(null), r)),
        };
      }
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return { header: out.header, tables };
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  writeXer(px, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(px);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.serialize_xer_tables !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const payload = {
        header: px && px.header,
        tables: Object.entries((px && px.tables) || {}).map(([name, tbl]) => ({ name, fields: tbl.fields, rows: tbl.rows })),
      };
      const out = JSON.parse(wasm.serialize_xer_tables(JSON.stringify(payload)));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm xer write declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.text;
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  validateXer(text) {
    if (!this.enabled() || !wasm || typeof wasm.validate_xer_text !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return null;
    }
    try {
      const out = JSON.parse(wasm.validate_xer_text(String(text || '')));
      if (!out || !out.ok || out.unsupported) return null;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch { return null; }
  },
  parseXml(text, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(text);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.parse_xml_tree !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.parse_xml_tree(String(text)));
      if (!out || !out.ok || out.unsupported || !out.root) return fall((out && out.error) || 'wasm xml parse declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.root;
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  preserveXml(baseXml, exportedXml) {
    if (!this.enabled() || !wasm || typeof wasm.preserve_interchange_xml !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return exportedXml;
    }
    try {
      const out = JSON.parse(wasm.preserve_interchange_xml(String(baseXml || ''), String(exportedXml || '')));
      if (!out || !out.ok || out.unsupported) return exportedXml;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.text;
    } catch { return exportedXml; }
  },
  validateXml(text) {
    if (!this.enabled() || !wasm || typeof wasm.validate_interchange_xml !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return null;
    }
    try {
      const out = JSON.parse(wasm.validate_interchange_xml(String(text || '')));
      if (!out || !out.ok || out.unsupported) return null;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.report;
    } catch { return null; }
  },
  decodeMppProgress(bytes) { return wasm?.decode_mpp_progress?.(bytes); },
  inspectMpp(bytes) {
    if (!this.enabled() || !wasm || typeof wasm.inspect_mpp_bytes !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return null;
    }
    try {
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      const out = JSON.parse(wasm.inspect_mpp_bytes(u8));
      if (!out || !out.ok || out.unsupported) return null;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.probe;
    } catch { return null; }
  },
  sprjLayout(bytes, opts, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(bytes, opts);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.parse_sprj_layout !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const enc = (opts && opts.encoding) || 'windows-1252';
      const out = JSON.parse(wasm.parse_sprj_layout(u8, enc));
      if (!out || !out.ok || out.unsupported || !out.layout) return fall((out && out.error) || 'wasm sprj parse declined');
      const L = out.layout;
      const userfields = {};
      for (const e of L.entries || []) if (e.tag >= 0xFC00 || ((e.typ & 0xFF) === 5 && (e.typ >> 8) === 1)) userfields[e.tag] = e;
      const project = {
        signature: L.project.signature,
        formatVersion: L.project.formatVersion,
        projectName: L.project.projectName,
        tags: (L.project.tags || []).map(tg => [tg.tag, tg.typ, tg.val]),
        ...(L.project.at != null ? { at: L.project.at } : {}),
      };
      const tables = (L.tables || []).map(t => ({
        off: t.off, n: t.n, start: t.start, kind: t.kind,
        dict: L.dicts[t.dictIndex],
        records: (t.records || []).map(r => ({
          off: r.off,
          tags: (r.tags || []).map(tg => [tg.tag, tg.typ, tg.val]),
          marker: Uint8Array.from(r.marker || []),
          blobOff: r.blobOff,
          end: r.end ?? null,
          lastBlobFound: !!r.lastBlobFound,
          blob: Uint8Array.from(r.blob || []),
        })),
      }));
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return { project, dicts: L.dicts, entries: L.entries, userfields, tables, diagnostics: L.diagnostics || [] };
    } catch (e) {
      return fall(`wasm error: ${e.message || e}`);
    }
  },
  preserveSprj(baseBytes, exportedBytes, encoding = 'windows-1252') {
    if (!this.enabled() || !wasm || typeof wasm.preserve_sprj_bytes !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return exportedBytes;
    }
    try {
      const b = baseBytes instanceof Uint8Array ? baseBytes : new Uint8Array(baseBytes);
      const e = exportedBytes instanceof Uint8Array ? exportedBytes : new Uint8Array(exportedBytes);
      const res = wasm.preserve_sprj_bytes(b, e, encoding);
      if (!res || !res.length) return exportedBytes;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return res;
    } catch { return exportedBytes; }
  },
  validateSprj(bytes, encoding = 'windows-1252') {
    if (!this.enabled() || !wasm || typeof wasm.validate_sprj_bytes !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return null;
    }
    try {
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const out = JSON.parse(wasm.validate_sprj_bytes(u8, encoding));
      if (!out || !out.ok || out.unsupported) return null;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.report;
    } catch { return null; }
  },
  analyzeTabularGrid(grid, opts = {}) {
    if (!this.enabled() || !wasm || typeof wasm.io_analyze_tabular_grid !== 'function') {
      if (this.enabled() && !wasm) this.load();
      return null;
    }
    try {
      const out = JSON.parse(wasm.io_analyze_tabular_grid(JSON.stringify(grid), JSON.stringify(opts || {})));
      if (!out || out.unsupported) return null;
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch { return null; }
  },
  airl(project, order, jsFallback = airl) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(project, order);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.solve_airl !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    let why, res;
    try {
      const t = toInput(project);
      if (!t.input) why = t.why;
      else {
        const out = JSON.parse(wasm.solve_airl(JSON.stringify(t.input), JSON.stringify(order)));
        if (!out || !out.ok || out.unsupported) why = (out && out.error) || 'wasm airl declined';
        else {
          const idx = new Map(project.activities.map((a, i) => [a.id, i]));
          const map = (k) => { const r = {}; for (const id of out.order) r[id] = out[k][idx.get(id)]; return r; };
          const usage = {};
          project.resources.forEach((r, i) => { usage[r.id] = Int16Array.from(out.usage[i]); });
          res = {
            ok: true, mode: 'airl', S: map('S'), F: map('F'), makespan: out.makespan, makespanWd: out.makespanWd,
            usage, overloads: out.overloads, events: out.events, order: out.order,
          };
        }
      }
    } catch (e) { why = `wasm error: ${e.message || e}`; }
    if (!res) return fall(why);
    this.lastEngine = 'wasm';
    this.lastFallbackReason = null;
    return res;
  },
  computeCosts(project, plan, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(project, plan);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.compute_costs_wasm !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    let why, res;
    try {
      const t = toInput(project);
      if (!t.input) why = t.why;
      else {
        const pIn = {
          ...t.input,
          dayCost: project.dayCost ?? 0,
          deadlineWd: project.deadlineWd ?? null,
          penaltyPerDay: project.penaltyPerDay ?? 0,
          resources: (project.resources || []).map(r => ({ id: r.id, cap: r.cap, rate: r.rate ?? 0 })),
        };
        const uArr = (project.resources || []).map(r => Array.from((plan.usage && plan.usage[r.id]) || []));
        const out = JSON.parse(wasm.compute_costs_wasm(JSON.stringify(pIn), JSON.stringify({ makespan: plan.makespan, makespanWd: plan.makespanWd, usage: uArr })));
        if (!out || !out.ok || out.unsupported) why = (out && out.error) || 'wasm costs declined';
        else res = { timeCost: out.timeCost, idleCost: out.idleCost, penalty: out.penalty, total: out.total, idleByRes: out.idleByRes, lateWd: out.lateWd };
      }
    } catch (e) { why = `wasm error: ${e.message || e}`; }
    if (!res) return fall(why);
    this.lastEngine = 'wasm';
    this.lastFallbackReason = null;
    return res;
  },
  dragTable(project, opts = {}, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(project, opts);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.compute_drag_table_wasm !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    let why, res;
    try {
      const t = toInput(project);
      if (!t.input) why = t.why;
      else {
        const pIn = {
          ...t.input,
          dayCost: project.dayCost ?? 0,
          deadlineWd: project.deadlineWd ?? null,
          penaltyPerDay: project.penaltyPerDay ?? 0,
          resources: (project.resources || []).map(r => ({ id: r.id, cap: r.cap, rate: r.rate ?? 0 })),
        };
        const out = JSON.parse(wasm.compute_drag_table_wasm(JSON.stringify(pIn), opts.mode || 'cpm', JSON.stringify(opts.order || null)));
        if (!out || !out.ok || out.unsupported) why = (out && out.error) || 'wasm drag declined';
        else res = out.rows;
      }
    } catch (e) { why = `wasm error: ${e.message || e}`; }
    if (!res) return fall(why);
    this.lastEngine = 'wasm';
    this.lastFallbackReason = null;
    return res;
  },
  dcma14(input, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(input);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.check_schedule_dcma14 !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.check_schedule_dcma14(JSON.stringify(input)));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm dcma14 declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out.report;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  baselineDiff(baseline, current, options, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(baseline, current, options);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.preview_baseline_diff !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.preview_baseline_diff(JSON.stringify({ baseline, current, options })));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm baseline diff declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  globalChange(input, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(input);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.evaluate_global_change !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.evaluate_global_change(JSON.stringify(input)));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm global change declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  spreadCurves(req, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return jsFallback(req);
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.spread_resource_curves !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm.spread_resource_curves(JSON.stringify(req)));
      if (!out || !out.ok || out.unsupported) return fall((out && out.error) || 'wasm curves declined');
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  field(name, input, js) { return this.fieldsVia('field_core', input, (i) => [js(i)], name)[0]; },
  xlgFamily(family, name, input, js) { return this.fieldsVia('xlg', input, (i) => [js(i)], `${family}:${name}`)[0]; },
  slvCall(fnName, args, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return typeof jsFallback === 'function' ? jsFallback(...args) : { ok: false, error: why || 'wasm unavailable', fallback: true };
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm[fnName] !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const out = JSON.parse(wasm[fnName](...args));
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  slvDetectFormat(bytes, jsFallback) { return this.slvCall('slv_detect_format', [bytes], jsFallback); },
  slvEncode(doc, jsFallback) { return this.slvCall('slv_encode', [typeof doc === 'string' ? doc : JSON.stringify(doc)], jsFallback); },
  slvDecode(bytes, jsFallback) { return this.slvCall('slv_decode', [bytes], jsFallback); },
  slvValidate(bytes, jsFallback) { return this.slvCall('slv_validate', [bytes], jsFallback); },
  slvImportForeign(format, bytes, filename = '', jsFallback) { return this.slvCall('slv_import_foreign', [format, bytes, filename], jsFallback); },
  slvExportForeign(doc, format, jsFallback) { return this.slvCall('slv_export_foreign', [typeof doc === 'string' ? doc : JSON.stringify(doc), format], jsFallback); },
  slvFromJsProject(project, jsFallback) { return this.slvCall('slv_from_js_project', [typeof project === 'string' ? project : JSON.stringify(project)], jsFallback); },
  slvToJsProject(doc, jsFallback) { return this.slvCall('slv_to_js_project', [typeof doc === 'string' ? doc : JSON.stringify(doc)], jsFallback); },
  slvMergePreview(existing, incoming, policy = {}, jsFallback) { return this.slvCall('slv_merge_preview', [typeof existing === 'string' ? existing : JSON.stringify(existing), typeof incoming === 'string' ? incoming : JSON.stringify(incoming), typeof policy === 'string' ? policy : JSON.stringify(policy)], jsFallback); },
  slvMergeApply(existing, incoming, policy = {}, jsFallback) { return this.slvCall('slv_merge_apply', [typeof existing === 'string' ? existing : JSON.stringify(existing), typeof incoming === 'string' ? incoming : JSON.stringify(incoming), typeof policy === 'string' ? policy : JSON.stringify(policy)], jsFallback); },
  slvDiffXlsx(beforeWb, afterWb, jsFallback) { return this.slvCall('slv_diff_xlsx', [typeof beforeWb === 'string' ? beforeWb : JSON.stringify(beforeWb), typeof afterWb === 'string' ? afterWb : JSON.stringify(afterWb)], jsFallback); },
  slvSolveCpm(docOrProj, jsFallback) { return this.slvCall('slv_solve_cpm', [typeof docOrProj === 'string' ? docOrProj : JSON.stringify(docOrProj)], jsFallback); },
  slvLevel(docOrProj, opts = {}, jsFallback) { return this.slvCall('slv_level', [typeof docOrProj === 'string' ? docOrProj : JSON.stringify(docOrProj), typeof opts === 'string' ? opts : JSON.stringify(opts)], jsFallback); },
  slvCostRollup(docOrProj, asOfMin = 0, jsFallback) { return this.slvCall('slv_cost_rollup', [typeof docOrProj === 'string' ? docOrProj : JSON.stringify(docOrProj), asOfMin], jsFallback); },
  slvRunAdapter(doc, engine, jsFallback) { return this.slvCall('slv_run_adapter', [typeof doc === 'string' ? doc : JSON.stringify(doc), engine], jsFallback); },
  slvBenchCpmOnly(nActivities, seed = 42, jsFallback) { return this.slvCall('slv_bench_cpm_only', [nActivities, seed], jsFallback); },
  slvBenchScale(nActivities, seed = 42, jsFallback) { return this.slvCall('slv_bench_scale', [nActivities, seed], jsFallback); },
  analysisProjectInput(project) { return packAnalysisProject(project); },
  analysisSession(project) {
    if (!this.enabled() || !wasm || typeof wasm.AnalysisSession !== 'function') return null;
    let s = analysisSessions.get(project);
    if (!s) {
      s = new wasm.AnalysisSession(JSON.stringify(packAnalysisProject(project)));
      analysisSessions.set(project, s);
    }
    return s;
  },
  analysisCall(fnName, payload, jsFallback) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return typeof jsFallback === 'function' ? jsFallback(payload) : { ok: false, error: why || 'wasm unavailable', fallback: true };
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm[fnName] !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
      const out = JSON.parse(wasm[fnName](json));
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  analysisRawCall(fnName, args) {
    if (!this.enabled()) {
      this.lastEngine = 'js';
      this.lastFallbackReason = null;
      return { ok: false, fallback: true, value: null };
    }
    if (!wasm || typeof wasm[fnName] !== 'function') {
      this.load();
      this.lastEngine = 'js';
      this.lastFallbackReason = loadError ? `wasm load failed: ${loadError}` : 'wasm still loading';
      return { ok: false, fallback: true, value: null };
    }
    try {
      const value = wasm[fnName](...args);
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return { ok: true, fallback: false, value };
    } catch (e) {
      this.lastEngine = 'js';
      this.lastFallbackReason = `wasm error: ${e.message || e}`;
      return { ok: false, fallback: true, value: null };
    }
  },
  analysisDcma(project, thresholds = null, jsFallback = null) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return typeof jsFallback === 'function' ? jsFallback(project, thresholds) : { ok: false, error: why || 'wasm unavailable', fallback: true };
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.analysis_dcma !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const sess = this.analysisSession(project);
      const raw = sess ? sess.dcma(thresholds ? JSON.stringify(thresholds) : '') : wasm.analysis_dcma(JSON.stringify({ project: packAnalysisProject(project), thresholds }));
      const out = JSON.parse(raw);
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  analysisRisk(project, cfg = {}, opts = {}, jsFallback = null) {
    return this.analysisCall('analysis_risk', {
      project: packAnalysisProject(project),
      inputs: cfg.inputs || {},
      events: cfg.events || [],
      iterations: opts.iterations ?? 1000,
      seed: opts.seed ?? 42,
      topDrivers: opts.topDrivers ?? 15,
      includeSamples: !!opts.includeSamples,
    }, jsFallback);
  },
  analysisEva(req, jsFallback = null) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return typeof jsFallback === 'function' ? jsFallback(req) : { ok: false, error: why || 'wasm unavailable', fallback: true };
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.analysis_eva !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const matAc = req.materialActualCost ?? (req.project?.ext?.F59?.actuals || []).reduce((t, a) => t + (Number.isFinite(+a.cost) ? +a.cost : 0), 0);
      const simple = !req.baseline && req.pf == null && !req.scope && !(matAc > 0);
      const sess = simple ? this.analysisSession(req.project) : null;
      const raw = sess
        ? sess.eva(req.dd ?? null, req.includeCurve !== false)
        : wasm.analysis_eva(JSON.stringify({
            project: packAnalysisProject(req.project),
            baseline: req.baseline ? packAnalysisProject(req.baseline) : null,
            dd: req.dd ?? null,
            pf: req.pf ?? null,
            scope: req.scope ?? null,
            materialActualCost: matAc,
            includeCurve: req.includeCurve !== false,
          }));
      const out = JSON.parse(raw);
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  analysisForensicsDiff(baseRev, compareRev, jsFallback = null) {
    return this.analysisCall('analysis_forensics_diff', {
      base: { label: baseRev.label || 'A', startDate: baseRev.startDate || '2024-07-15', project: packAnalysisProject(baseRev.project) },
      compare: { label: compareRev.label || 'B', startDate: compareRev.startDate || '2024-07-15', project: packAnalysisProject(compareRev.project) },
    }, jsFallback);
  },
  analysisForensicsTia(req, jsFallback = null) {
    return this.analysisCall('analysis_forensics_tia', {
      revisions: (req.revisions || []).map(r => ({ label: r.label || '', startDate: r.startDate || '2024-07-15', project: packAnalysisProject(r.project) })),
      events: req.events || [],
      milestones: req.milestones || [],
      mode: req.mode || 'sequential',
      into: req.into ?? null,
    }, jsFallback);
  },
  analysisVerify(req, jsFallback = null) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return typeof jsFallback === 'function' ? jsFallback(req) : { ok: false, error: why || 'wasm unavailable', fallback: true };
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm.analysis_verify !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const simple = !req.starts && !req.finishes && !req.weights;
      const sess = simple ? this.analysisSession(req.project) : null;
      const raw = sess
        ? sess.verify()
        : wasm.analysis_verify(JSON.stringify({
            project: packAnalysisProject(req.project),
            starts: req.starts || {},
            finishes: req.finishes || {},
            weights: req.weights || undefined,
          }));
      const out = JSON.parse(raw);
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return out;
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  // Wave 2B (Item #140): solvarium-io & solvarium-schedgen WASM doors with graceful JS fallback
  ioCall(fnName, args, jsFallback = null, rawText = false) {
    const fall = (why) => {
      this.lastEngine = 'js';
      this.lastFallbackReason = why;
      return typeof jsFallback === 'function' ? jsFallback() : { ok: false, error: why || 'wasm unavailable', fallback: true };
    };
    if (!this.enabled()) return fall(null);
    if (!wasm || typeof wasm[fnName] !== 'function') {
      this.load();
      return fall(loadError ? `wasm load failed: ${loadError}` : 'wasm still loading');
    }
    try {
      const raw = wasm[fnName](...args);
      this.lastEngine = 'wasm';
      this.lastFallbackReason = null;
      return rawText ? raw : JSON.parse(raw);
    } catch (e) { return fall(`wasm error: ${e.message || e}`); }
  },
  ioMspXmlParse(xmlText, jsFallback = null) {
    return this.ioCall('io_mspxml_parse', [String(xmlText || '')], jsFallback);
  },
  ioMspXmlWrite(px, opts = {}, jsFallback = null) {
    return this.ioCall('io_mspxml_write_raw', [JSON.stringify({ px, opts })], jsFallback, true);
  },
  ioYrmParse(yrmText, opts = {}, jsFallback = null) {
    return this.ioCall('io_yrm_parse', [String(yrmText || ''), JSON.stringify(opts || {})], jsFallback);
  },
  ioYrmSession(writeInput) {
    if (!wasm || typeof wasm.YrmSession !== 'function' || !writeInput || typeof writeInput !== 'object') return null;
    let sess = yrmSessions.get(writeInput);
    if (!sess) {
      sess = new wasm.YrmSession(JSON.stringify(writeInput));
      yrmSessions.set(writeInput, sess);
    }
    return sess;
  },
  ioYrmWrite(writeInput, jsFallback = null) {
    const sess = this.enabled() ? this.ioYrmSession(writeInput) : null;
    if (sess) {
      try {
        const raw = sess.write();
        this.lastEngine = 'wasm';
        this.lastFallbackReason = null;
        return raw;
      } catch (e) { this.lastFallbackReason = `wasm session error: ${e.message || e}`; }
    }
    return this.ioCall('io_yrm_write', [JSON.stringify(writeInput)], jsFallback, true);
  },
  ioYrmRoundtrip(writeInput, opts = {}, jsFallback = null) {
    const sess = this.enabled() ? this.ioYrmSession(writeInput) : null;
    if (sess) {
      try {
        const raw = sess.roundtrip(JSON.stringify(opts || {}));
        this.lastEngine = 'wasm';
        this.lastFallbackReason = null;
        return JSON.parse(raw);
      } catch (e) { this.lastFallbackReason = `wasm session error: ${e.message || e}`; }
    }
    const yrm = this.ioYrmWrite(writeInput, jsFallback);
    return this.ioYrmParse(yrm, opts, jsFallback);
  },
  ioCsvActivityList(csvText, opts = {}, jsFallback = null) {
    return this.ioCall('io_csv_activity_list', [String(csvText || ''), JSON.stringify(opts || {})], jsFallback);
  },
  ioUniversalNormalize(sheets, jsFallback = null) {
    return this.ioCall('io_universal_normalize', [JSON.stringify(sheets)], jsFallback);
  },
  ioDetectFormat(bytes, name = '', jsFallback = null) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this.ioCall('io_detect_format', [u8, String(name || '')], jsFallback);
  },
  ioPrecheck(bytes, name = '', jsFallback = null) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this.ioCall('io_precheck', [u8, String(name || '')], jsFallback);
  },
  ioXmlProblem(xmlText, jsFallback = null) {
    return this.ioCall('io_xml_problem', [String(xmlText || '')], jsFallback);
  },
  ifc43Export(input, jsFallback = null) {
    return this.ioCall('io_ifc43_export', [JSON.stringify(input || {})], jsFallback);
  },
  ifc43Parse(ifcText, jsFallback = null) {
    return this.ioCall('io_ifc43_parse', [String(ifcText || '')], jsFallback);
  },
  ifcModelParse(bytes, filename = '', jsFallback = null) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this.ioCall('io_ifc_model_parse', [b, String(filename || '')], jsFallback);
  },
  ifcModelWrite(input, jsFallback = null) {
    return this.ioCall('io_ifc_model_write', [JSON.stringify(input || {})], jsFallback);
  },
  ifcxParse(bytes, filename = '', jsFallback = null) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this.ioCall('io_ifcx_parse', [b, String(filename || '')], jsFallback);
  },
  ifcxWrite(input, jsFallback = null) {
    return this.ioCall('io_ifcx_write', [JSON.stringify(input || {})], jsFallback);
  },
  ifcValidate(bytes, jsFallback = null) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this.ioCall('io_ifc_validate', [b], jsFallback);
  },
  ifcxValidate(bytes, jsFallback = null) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this.ioCall('io_ifcx_validate', [b], jsFallback);
  },
  p6ProfileDefaults(profileId = 'solvarium', jsFallback = null) {
    return this.ioCall('p6_profile_defaults', [String(profileId || 'solvarium')], jsFallback);
  },
  p6SolveWithProfile(input, profileCfg, jsFallback = null) {
    return this.ioCall('p6_solve_with_profile', [JSON.stringify(input || {}), JSON.stringify(profileCfg || {})], jsFallback);
  },
  schedgenGenerate(spec = {}, jsFallback = null) {
    return this.ioCall('schedgen_generate', [JSON.stringify(spec || {})], jsFallback);
  },
  schedgenEvaluate(project, jsFallback = null) {
    return this.ioCall('schedgen_evaluate', [JSON.stringify(project)], jsFallback);
  },
};

function packAnalysisProject(p) {
  if (!p) return p;
  if (Array.isArray(p.calendars)) return p;
  const calendars = Object.entries(p.calendars || {}).map(([id, c]) => ({
    id: c.id || id,
    name: c.name || '',
    week: Array.isArray(c.week) ? c.week.map(w => (w ? 1 : 0)) : [1, 1, 1, 1, 1, 0, 0],
    day0: c.day0 | 0,
    horizon: c.horizon ?? p.horizon ?? 365,
    hoursPerDay: c.hoursPerDay ?? 8,
    exceptions: c.exceptions || c.nonWorkDays || [],
    workExceptions: c.workExceptions || c.workDays || [],
  }));
  const resources = (p.resources || []).map(r => ({ id: r.id, name: r.name || r.id, cap: +r.cap || 0, rate: +r.rate || 0 }));
  const archAc = new Map();
  for (const period of (p.ext?.F34?.archive || [])) {
    for (const row of (period.rows || [])) {
      archAc.set(row.id, Math.round(((archAc.get(row.id) || 0) + (+row.actualCost || 0)) * 100) / 100);
    }
  }
  const activities = (p.activities || []).map(a => {
    const normStatus = normalizeStatus(a);
    const ac = archAc.has(a.id) ? archAc.get(a.id) : effectiveActualCost(a, null);
    return {
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || '',
      dur: a.dur | 0,
      remain: a.remain ?? a.remDur ?? null,
      cal: a.cal ?? null,
      kind: a.kind ?? null,
      status: normStatus,
      preds: (a.preds || []).map(l => ({ id: l.id, type: l.type || 'FS', lag: l.lag | 0 })),
      req: a.req || {},
      cstr: a.cstr && a.cstr.type ? { type: a.cstr.type, day: a.cstr.day ?? null } : null,
      cstr2: a.cstr2 && a.cstr2.type ? { type: a.cstr2.type, day: a.cstr2.day ?? null } : null,
      actStart: a.actStart ?? null,
      actFinish: a.actFinish ?? null,
      blStart: a.blStart ?? null,
      blFinish: a.blFinish ?? null,
      cost: +a.cost || 0,
      actCost: ac,
      pctComplete: normStatus === 'Complete' ? 100 : (a.p6 && a.p6.phys != null ? +a.p6.phys : effectivePct(a)),
      start: a.start ?? null,
      finish: a.finish ?? null,
    };
  });
  const oosMode = p.ext?.F19?.p6?.progress === 'Progress override' ? 'progressOverride' : 'retained';
  return {
    horizon: p.horizon ?? 365,
    defaultCal: p.defaultCal || (calendars[0] && calendars[0].id) || 'wd5',
    dataDate: p.dataDate | 0,
    startDate: p.startDate || null,
    deadlineWd: p.deadlineWd ?? null,
    dayCost: +p.dayCost || 0,
    penaltyPerDay: +p.penaltyPerDay || 0,
    outOfSequence: oosMode,
    calendars,
    resources,
    activities,
  };
}

function packP6Net(net, over) {
  const o = (net && net.options) || {}, calKeys = [], calIdx = new Map();
  const isArr = Array.isArray(net.cals);
  const refCal = (k) => {
    const s = String(k);
    if (!calIdx.has(s)) { calIdx.set(s, calKeys.length); calKeys.push(k); }
    return calIdx.get(s);
  };
  const durOver = (over && over.dur) || null;
  const tasks = (net.tasks || []).map((t, i) => ({
    code: String(t.code ?? i), type: t.type || 'task', status: t.status || 'NotStart',
    cal: refCal(t.cal), rsrcCal: t.rsrcCal != null ? refCal(t.rsrcCal) : null, priority: t.priority ?? 3,
    dur: durOver && i in durOver ? durOver[i] : (t.dur || 0),
    actStart: t.actStart ?? null, actEnd: t.actEnd ?? null, expEnd: t.expEnd ?? null,
    suspend: t.suspend ?? null, resume: t.resume ?? null,
    cstr: (t.cstr || []).map(k => ({ type: k.type, t: k.t ?? null })),
    extES: t.extES ?? null, extLF: t.extLF ?? null, extSucc: t.extSucc || [], members: t.members || [],
  }));
  const hasCal = (k) => k != null && (isArr ? net.cals[k] != null : net.cals && net.cals[k] != null);
  const projCal = hasCal(o.projCal) ? refCal(o.projCal) : null;
  const cal24 = hasCal(o.cal24) ? refCal(o.cal24) : null;
  const finishCals = () => calKeys.map(k => {
    const c = net.cals[k];
    if (c && c.kind) return c;
    return { kind: 'segments', starts: c.starts, ends: c.ends };
  });
  const progressMode = o.actualDates || o.progress === 'Actual dates' ? 'Actual dates'
    : o.override || o.progress === 'Progress override' ? 'Progress override' : 'Retained logic';
  const payload = {
    unit: net.unit || 60000, dataDate: net.dataDate || 0, cals: finishCals(), tasks,
    links: (net.links || []).map(l => ({ from: l.from, to: l.to, type: l.type || 'FS', lag: l.lag || 0 })),
    options: {
      progress_mode: progressMode, lagCal: o.lagCal || 'rcal_Predecessor', projCal, cal24,
      floatType: o.floatType || 'FT_FF', useProjectEnd: !!o.useProjectEnd, projectEnd: o.projectEnd ?? null,
      planStart: o.planStart ?? null, openCritical: !!o.openCritical, outer: o.outer || 'SD_None',
      criticalType: o.criticalType || 'CT_TotFloat', criticalUnits: o.criticalUnits || 0,
      useExpectEnd: !!o.useExpectEnd, multiPath: !!o.multiPath,
      floatPathOrder: o.floatPathOrder || 'TotalFloat', floatPathCount: o.floatPathCount ?? null,
      floatPathTarget: o.floatPathTarget ?? null,
    },
  };
  return { payload, refCal, finishCals };
}

// the JS fast optimizer's surface over a SearchRun; best.res / cur.res are airl(project, order) (= its buildRes), once per step
function wasmOptimizer(project, run) {
  const ids = project.activities.map(a => a.id), MOVES = ['sample', 'restock', 'cross', 'elite'];
  const named = (ix) => Array.from(ix, i => ids[i]);
  const plan = (order) => engineApi.airl(project, order, airl);
  let bestAt = -1, best = null, curAt = -1, cur = null;
  return {
    step() {
      const [iter, T, mv, ai, makespan, accepted, isBest, bestMakespan, acceptRate] = run.step(), a = ids[ai];
      return {
        iter, T, moveType: MOVES[mv], a, b: a, i: 0, j: 0, makespan, makespanWd: makespan, score: makespan, accepted: !!accepted, isBest: !!isBest,
        curScore: makespan, bestScore: bestMakespan, bestMakespan, bestMakespanWd: bestMakespan, acceptRate, curOrder: named(run.cur_order()),
      };
    },
    fast: true, total: run.total(), objective: 'time', seedEvals: [], engine: 'wasm',
    get phase() { return run.phase(); },
    get gen() { return run.generation(); },
    get best() {
      if (bestAt !== run.iter()) { bestAt = run.iter(); best = plan(named(run.best_order())); }
      return { order: best.order, res: best, score: run.best_makespan(), rule: 'GA·DJ' };
    },
    get cur() {
      if (curAt !== run.iter()) { curAt = run.iter(); cur = plan(named(run.cur_order())); }
      return { order: cur.order, res: cur, score: cur.makespan };
    },
    get iter() { return run.iter(); },
    get T() { return run.stall(); },
  };
}
if (flagOn()) engineApi.load(); // start fetching at import, so the first solve after start-up finds it ready more often
