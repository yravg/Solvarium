// Public API of the parity area: analysis dates for the open project, for every other area.
//
//   analysisDates(ctx, { unit })  -> {
//     source: 'xer' | 'spider' | 'project' | 'demo' | null,
//     parity: { state: 'passed'|'failed'|'rejected'|'loop'|'unknown', mismatches, reason },
//     unit, net, res,                       // timeCpm network + raw result (moments in UTC ms, units of work)
//     rows: [{ code, name, cal, calName, status, ES, EF, LS, LF, TF, TFh, TFwd, critical }],
//     finish,                               // latest early finish (ms)
//     byCode: Map(code -> row),
//   }
//   parityFor(xerText, unit)      -> runParity result, cached on the text (last file per unit)
//
// Source order: the XER text the project was imported from (full P6 options, parity checkable),
// else the engine project on its day calendars (08:00 + hours per day; parity 'unknown').
// Cached per (project object, source text, unit), so calling it from every render is cheap.
import { networkFromXer, networkFromProject, networkFromSpider } from './network.js';
import { solveTimeCpm } from './timeCpm.js';
import { runParity } from './parity.js';
import { RESOLUTIONS } from './units.js';

const lastParity = new Map(); // unit -> { key: text, val }: the last file per resolution
export function parityFor(xerText, unit = 60000) {
  if (!xerText) return null;
  const hit = lastParity.get(unit);
  if (hit && hit.key === xerText) return hit.val;
  let val;
  try { val = runParity(xerText, { unit }); } catch (e) { val = { state: 'rejected', mismatches: null, reason: 'could not read the file: ' + e.message }; }
  lastParity.set(unit, { key: xerText, val });
  return val;
}

const cache = new WeakMap();
export function analysisDates(ctx, o = {}) {
  const res = ctx && ctx.an && ctx.an.parity && ctx.an.parity.units && ctx.an.parity.units.resolution;
  const unit = o.unit || RESOLUTIONS[res] || 60000; // Setup · time units, minute by default
  const project = ctx && ctx.project;
  const xer = ctx && ctx.source && ctx.source.xer;
  const spider = ctx && ctx.source && ctx.source.spider; // a Spider export (object or text): Spider's own CPM semantics, no P6 parity to check
  if (ctx && ctx.isDemo && !xer && !spider) return { source: 'demo', parity: { state: 'passed', mismatches: 0 }, unit, net: null, res: null, rows: [], finish: null, byCode: new Map() };
  if (!project && !xer && !spider) return { source: null, parity: { state: 'unknown', mismatches: null }, unit, net: null, res: null, rows: [], finish: null, byCode: new Map() };
  const key = project || ctx.source;
  const hit = cache.get(key);
  if (hit && hit.xer === xer && hit.spider === spider && hit.unit === unit && hit.startDate === ctx.startDate) return hit.out;
  let out;
  if (!xer && spider) {
    const net = networkFromSpider(spider, { unit });
    out = build('spider', net, solveTimeCpm(net), { state: 'unknown', mismatches: null, reason: 'Spider export: dates are Spider CPM, there is no P6 file to compare against' }, unit);
  } else if (xer) {
    const p = parityFor(xer, unit);
    const net = p && p.net ? p.net : null;
    out = build('xer', net, p && p.res, { state: p ? p.state : 'unknown', mismatches: p ? p.mismatches : null, reason: p ? p.reason || null : null }, unit);
  } else {
    const net = networkFromProject(project, ctx.startDate || '2024-01-01', { unit });
    out = build('project', net, solveTimeCpm(net), { state: 'unknown', mismatches: null, reason: 'no P6 file to compare against' }, unit);
  }
  cache.set(key, { xer, spider, unit, startDate: ctx.startDate, out });
  return out;
}

function build(source, net, res, parity, unit) {
  const rows = [], byCode = new Map();
  if (net && res && res.ok) {
    const perH = 3600000 / unit;
    net.tasks.forEach((t, i) => {
      const cal = net.cals[t.cal];
      const tf = res.TF[i];
      const row = {
        i, code: t.code, name: t.name, type: t.type, cal: t.cal, calName: (net.calMeta[t.cal] || {}).name || t.cal, status: t.status,
        ES: res.ES[i], EF: res.EF[i], LS: res.LS[i], LF: res.LF[i], TF: tf,
        TFh: tf == null ? null : tf / perH, TFwd: tf == null ? null : tf / cal.unitsPerDay(), critical: !!res.critical[i],
      };
      rows.push(row); byCode.set(t.code, row);
    });
  }
  return { source, parity, unit, net, res, rows, byCode, finish: res && res.ok ? res.finish : null };
}

export { networkFromXer, networkFromProject, networkFromSpider, solveTimeCpm, runParity };
