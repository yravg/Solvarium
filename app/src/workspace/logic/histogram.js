// Resource loading series for the inspector's Loading tab and the bottom panel's Resources tab. Reads the usage of the plan on screen
// (engine usage arrays: units in use per day index, as the Gantt histogram does) against the resource limit. Pure.
export function usageSeries(usage, rid, makespan) {
  const u = (usage && usage[rid]) || [];
  const n = Math.max(0, makespan | 0), out = [];
  for (let t = 0; t < n; t++) out.push(u[t] | 0);
  return out;
}

// One row per resource: limit, peak, overloaded days (days above the limit) and the series.
export function resourceLoad(project, usage, makespan) {
  return ((project && project.resources) || []).map(r => {
    const series = usageSeries(usage, r.id, makespan);
    let peak = 0, over = 0;
    for (const x of series) { if (x > peak) peak = x; if (x > r.cap) over++; }
    return { id: r.id, name: r.name || r.id, color: r.color || '#2F5347', cap: r.cap, peak, over, series };
  });
}

// SVG geometry of one histogram: bars (x, y, w, h, over) in a width x height box with the limit line.
export function histogramGeometry(series, cap, width, height, pad = 2) {
  const n = series.length || 1, top = Math.max(cap, ...series, 1), bw = (width - pad * 2) / n, sc = (height - pad * 2) / top;
  const bars = series.map((u, i) => ({ x: pad + i * bw, w: Math.max(0.8, bw - 0.4), h: u * sc, y: height - pad - u * sc, over: u > cap, t: i, u }));
  return { bars, capY: height - pad - cap * sc, top };
}

// Usage of every resource on one day (the Gantt cursor date), from the series the histogram draws; [] outside the project.
export function usageAtDay(rows, day) {
  const d = Math.floor(day);
  if (!rows.length || !(d >= 0) || d >= rows[0].series.length) return [];
  return rows.map(r => ({ id: r.id, name: r.name, color: r.color, cap: r.cap, use: r.series[d], over: r.series[d] > r.cap }));
}

// The resources whose peak is above the limit (the report's "warnings by resource").
export const overloaded = (rows) => rows.filter(r => r.over > 0 && r.peak > r.cap);
