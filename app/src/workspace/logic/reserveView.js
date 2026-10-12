// The Spider reserve columns of the Gantt table for a project WITHOUT a Spider source (a day grid project): the same rows the Gantt table
// already reads from spiderAnalysis(project), computed on the minute net of the day grid schedule (floatReview.dayGridNet). Pure, cached
// per project object, so calling it from every render is cheap. The Gantt cells (analysis/gantt/spiderCols.js) do not know the difference.
//
//   daygridAnalysis(project, startDate)  -> { ok, a: { rows, byCode, net, res }, unmapped } | { ok: false }
//   daygridDrag(a, calendar)             -> Map code -> { h, d }   DRAG of every activity (re-solves the minute CPM once per activity)
import { solveTimeCpm } from '../../analysis/parity/timeCpm.js';
import { computeSpiderDrag } from '../../analysis/parity/spiderDrag.js';
import { dayGridNet, critTypes } from './floatReview.js';
import { effectiveReview } from './critThreshold.js';

const cache = new WeakMap();

export function daygridAnalysis(project, startDate) {
  if (!project || !project.activities || !project.activities.length) return { ok: false };
  const s = effectiveReview(project);
  const key = startDate + '|' + s.thresholdH + '|' + s.basis;
  const hit = cache.get(project);
  if (hit && hit.key === key) return hit.out;
  let out;
  try {
    const net = dayGridNet(project, startDate), res = solveTimeCpm(net);
    if (!res.ok) out = { ok: false, error: res.error };
    else {
      const flags = net.tasks.map((t, i) => { const f = res.floats[i]; return !!f && (s.basis === 'finish' ? f.finFloatH : f.tfH) <= s.thresholdH + 1e-9; });
      const types = critTypes(net, res, flags);
      const rows = [], byCode = new Map();
      net.tasks.forEach((t, i) => {
        const f = res.floats[i]; if (!f) return;
        const meta = net.calMeta[t.cal] || {};
        const row = { ...f, type: t.type, cal: t.cal, plainCal: t.cal, calName: meta.name || t.cal, status: t.status, dayH: meta.hoursPerDay || 8, critical: flags[i], critType: types.get(t.code) || null };
        rows.push(row); byCode.set(t.code, row);
      });
      out = { ok: true, a: { rows, byCode, net, res }, unmapped: net.unmapped };
    }
  } catch (e) { out = { ok: false, error: (e && e.message) || String(e) }; }
  cache.set(project, { key, out });
  return out;
}

export function daygridDrag(a, calendar = 'activity') {
  const r = computeSpiderDrag(a.net, { calendar, adjust: !!a.net.options.adjust }), m = new Map();
  a.net.tasks.forEach((t, i) => { if (r.hours[i] != null) m.set(t.code, { h: r.hours[i], d: r.days[i] }); });
  return m;
}
