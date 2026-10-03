// Shared helpers for the Monte Carlo test suites (test:montecarlo, test:mc-benchmark, test:uncertainty): a seeded
// generator of random projects (all four link types, lags both ways, three calendars with exceptions, progress,
// date constraints), matching risk configurations, a node worker_threads stand-in for the browser Web Worker, and a
// comparison that ignores only the fields that name the engine. Every name and number comes from the generator.
import { Worker } from 'node:worker_threads';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeCalendar } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';

const here = dirname(fileURLToPath(import.meta.url));

export const rngf = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

/** A random DAG of n activities. opt: { progress, cstr, types }. One terminal milestone 'END'. */
export function randomProject(seed, n, opt = {}) {
  const r = rngf(seed), pick = xs => xs[Math.floor(r() * xs.length)];
  const horizon = n * 12 + 200;
  const nonWork = []; for (let k = 0; k < 30; k++) nonWork.push(Math.floor(r() * horizon));
  const calendars = {
    wd5: makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, horizon, { nonWorkDays: nonWork }),
    all7: makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, horizon),
    wd6: makeCalendar('wd6', '6-day week', [1, 1, 1, 1, 1, 1, 0], 2, horizon, { nonWorkDays: nonWork.slice(5, 12), workDays: [10, 11] }),
  };
  const DD = opt.progress ? 6 + Math.floor(r() * 10) : 0;
  const types = opt.types || ['FS', 'FS', 'FS', 'SS', 'FF', 'SF'];
  const acts = [];
  for (let i = 0; i < n; i++) {
    const preds = [];
    if (i > 0) for (let k = 0, m = 1 + Math.floor(r() * 3); k < m; k++) {
      const p = acts[Math.max(0, i - 1 - Math.floor(r() * 8))].id;
      if (!preds.some(x => x.id === p)) preds.push({ id: p, type: pick(types), lag: r() < 0.3 ? Math.floor(r() * 9) - 3 : 0 });
    }
    const a = { id: 'A' + i, name: 'activity ' + i, dur: r() < 0.08 ? 0 : 1 + Math.floor(r() * 14), preds, req: {}, cal: pick(['wd5', 'wd5', 'all7', 'wd6']) };
    if (opt.progress && i < n * 0.25) {
      if (r() < 0.6) { a.status = 'Complete'; a.actStart = Math.floor(r() * DD); a.actFinish = a.actStart + Math.floor(r() * 5); if (r() < 0.3) delete a.actFinish; }
      else { a.status = 'Active'; a.actStart = Math.floor(r() * DD); a.remain = r() < 0.9 ? Math.floor(r() * 8) : undefined; }
    }
    if (opt.cstr && r() < 0.12) {
      a.cstr = { type: pick(['SNET', 'SNLT', 'FNET', 'FNLT', 'SO', 'FO', 'MSO', 'MFO']), day: Math.floor(r() * horizon * 0.15) };
      if (r() < 0.2) a.cstr2 = { type: pick(['SNET', 'FNLT', 'MSO']), day: Math.floor(r() * horizon * 0.2) };
    }
    acts.push(a);
  }
  const succ = new Set(); for (const a of acts) for (const p of a.preds) succ.add(p.id);
  acts.push({ id: 'END', name: 'end', dur: 0, preds: acts.filter(a => !succ.has(a.id)).map(a => ({ id: a.id, type: 'FS', lag: 0 })), req: {}, cal: 'wd5' });
  return { key: 'custom', name: 'random ' + seed, unit: 'd', horizon, defaultCal: 'wd5', calendars, dataDate: DD, dayCost: 0, resources: [], activities: acts };
}

/** A risk configuration for P: ranges on 70 % of the live activities, plus (opt) events, groups, a branch, weather, cost. */
export function randomCfg(P, seed, opt = {}) {
  const r = rngf(seed + 77), live = P.activities.filter(a => a.status !== 'Complete' && a.dur > 0);
  const inputs = {};
  for (const a of live) if (r() < 0.7) { const b = a.status === 'Active' ? (a.remain ?? a.dur) : a.dur; inputs[a.id] = { o: Math.round(b * 0.8), ml: b, p: Math.ceil(b * 1.5) + 1, dist: ['tri', 'pert', 'uni', 'logn'][Math.floor(r() * 4)] }; }
  const cfg = { inputs };
  if (opt.events) cfg.events = [0, 1, 2].map(k => ({ id: 'E' + k, acts: [0, 1, 2].map(() => live[Math.floor(r() * live.length)].id), prob: 0.3 + 0.2 * k, o: 1, ml: 2, p: 5, cost: 100 * (k + 1), postProb: 0.1, postO: 1, postMl: 1, postP: 3, postCost: 50 }));
  if (opt.groups) cfg.groups = [{ id: 'G1', name: 'g', acts: live.slice(3, 9).map(a => a.id), rho: 0.7 }, { id: 'G2', name: 'g2', acts: live.slice(12, 16).map(a => a.id), rho: -0.5 }];
  if (opt.branches) cfg.branches = [{ id: 'B1', name: 'br', prob: 0.4, after: live[5].id, o: 1, ml: 3, p: 8, steps: [{ name: 's', o: 1, ml: 2, p: 4 }] }];
  if (opt.weather) cfg.weather = { acts: live.slice(2, 12).map(a => a.id), monthly: [0.6, 0.7, 0.8, 0.9, 0.95, 1, 1, 0.95, 0.9, 0.8, 0.7, 0.6], allowanceWd: 3, treatment: 'claimable', day0Month: 3 };
  if (opt.cost) cfg.cost = { items: Object.fromEntries(live.slice(0, 40).map((a, i) => [a.id, { timeDep: 1000 + i, fixed: i % 3 ? 0 : 500 }])) };
  return cfg;
}

/** A result as plain JSON values (typed arrays to arrays), without the fields that name the engine or the run. */
export const plainResult = (r, drop = ['engine', 'engineWhy', 'runInfo']) => {
  const o = JSON.parse(JSON.stringify(r, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)));
  for (const k of drop) delete o[k];
  return o;
};
/** The first key where two plain results differ, or '' when they are identical. */
export function firstDiff(a, b) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return k;
  return '';
}

/** The same run on the typed kernel and on solveCPM: { ok, why }. */
export function kernelEqualsEngine(P, cfg, opts) {
  const a = simulate(P, cfg, { ...opts }), b = simulate(P, cfg, { ...opts, engine: 'solveCPM' });
  if (!a.ok || !b.ok) return { ok: false, why: 'run failed: ' + (a.error || b.error) };
  if (a.engine !== 'kernel') return { ok: false, why: 'kernel not used: ' + a.engineWhy };
  const d = firstDiff(plainResult(a), plainResult(b));
  return d ? { ok: false, why: 'differs in ' + d } : { ok: true, fingerprint: a.fingerprint };
}

/**
 * Node stand-in for the Web Worker: a worker_threads Worker running mcWorkerCore's handler, wrapped in the
 * { postMessage, onmessage, onerror, terminate } shape mcPool.js expects. Returns { spawn, cleanup }.
 */
export function nodeWorkers() {
  const dir = mkdtempSync(join(tmpdir(), 'mc-worker-')), file = join(dir, 'worker.mjs');
  writeFileSync(file, `import { parentPort } from 'node:worker_threads';
import { makeWorkerHandler } from ${JSON.stringify(pathToFileURL(join(here, '../src/analysis/risk/mcWorkerCore.js')).href)};
const handle = makeWorkerHandler((m, t) => parentPort.postMessage(m, t || []));
parentPort.on('message', handle);
`);
  const live = new Set();
  const spawn = () => {
    const w = new Worker(file); live.add(w);
    const a = { postMessage: m => w.postMessage(m), terminate: () => { live.delete(w); return w.terminate(); } };
    Object.defineProperty(a, 'onmessage', { set(f) { w.on('message', m => f({ data: m })); } });
    Object.defineProperty(a, 'onerror', { set(f) { w.on('error', f); } });
    return a;
  };
  return { spawn, cleanup: () => { for (const w of live) w.terminate(); rmSync(dir, { recursive: true, force: true }); } };
}
