// Public API of the parity area: analysis dates for the open project, for every other area.
//
//   analysisDates(ctx, { unit })  -> {
//     source: 'xer' | 'project' | 'demo' | null,
//     parity: { state: 'passed'|'failed'|'rejected'|'loop'|'unknown', mismatches, reason },
//     unit, net, res,                       // timeCpm network + raw result (moments in UTC ms, units of work)
//     rows: [{ code, name, cal, calName, status, ES, EF, LS, LF, TF, TFh, TFwd, critical }],
//     finish,                               // latest early finish (ms)
//     byCode: Map(code -> row),
//   }
//   parityFor(xerText)            -> runParity result, cached on the text (one entry)
//
// Source order: the XER text the project was imported from (full P6 options, parity checkable),
// else the engine project on its day calendars (08:00 + hours per day; parity 'unknown').
// Cached per (project object, source text, unit), so calling it from every render is cheap.
import { networkFromXer, networkFromProject } from './network.js';
import { solveTimeCpm } from './timeCpm.js';
import { runParity } from './parity.js';

let lastParity = { key: null, val: null };
export function parityFor(xerText, unit = 60000) {
  if (!xerText) return null;
  if (lastParity.key === xerText && lastParity.unit === unit) return lastParity.val;
  let val;
  try { val = runParity(xerText, { unit }); } catch (e) { val = { state: 'rejected', mismatches: null, reason: 'could not read the file: ' + e.message }; }
  lastParity = { key: xerText, unit, val };
  return val;
}

const cache = new WeakMap();
export function analysisDates(ctx, { unit = 60000 } = {}) {
  const project = ctx && ctx.project;
  const xer = ctx && ctx.source && ctx.source.xer;
  if (ctx && ctx.isDemo && !xer) return { source: 'demo', parity: { state: 'passed', mismatches: 0 }, unit, net: null, res: null, rows: [], finish: null, byCode: new Map() };
  if (!project && !xer) return { source: null, parity: { state: 'unknown', mismatches: null }, unit, net: null, res: null, rows: [], finish: null, byCode: new Map() };
  const key = project || ctx.source;
  const hit = cache.get(key);
  if (hit && hit.xer === xer && hit.unit === unit && hit.startDate === ctx.startDate) return hit.out;
  let out;
  if (xer) {
    const p = parityFor(xer, unit);
    const net = p && p.net ? p.net : null;
    out = build('xer', net, p && p.res, { state: p ? p.state : 'unknown', mismatches: p ? p.mismatches : null, reason: p ? p.reason || null : null }, unit);
  } else {
    const net = networkFromProject(project, ctx.startDate || '2024-01-01', { unit });
    out = build('project', net, solveTimeCpm(net), { state: 'unknown', mismatches: null, reason: 'no P6 file to compare against' }, unit);
  }
  cache.set(key, { xer, unit, startDate: ctx.startDate, out });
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

export { networkFromXer, networkFromProject, solveTimeCpm, runParity };
