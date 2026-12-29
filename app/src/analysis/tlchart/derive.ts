// AI time-location chart creation, the deterministic part (TLC-004, 005, 007, 011). Dates stay CPM's; positions are DERIVED from where the schedule
// records them: UDFs first, then codes, then names. The mapping used is returned so it can be shown; nothing is invented: with no position data the
// result is { ok: false, needsGeometry: true } and the planner gives the geometry once in a sentence (parseGeometry). A chart is saved to the library
// as a NEW chart, never over another. The chart is chart-internal until the planner asks for write-back (writeBackUdfs, through api.commit).
// A chart doc: { id, name, dataSource: 'chart-internal' | 'udf', activities: [{ id, xs, xf, type }], bands, legend, mapping, excluded }.
import { wasmTlchartDeriveGeometryBands } from '../../engine/analysisWasmBridge.ts';

const PALETTE = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B04A5A', '#4A8C8C'];
const POS = /(chain|chainage|tc_|tl_|loc|position|station|km)/i, STARTK = /(start|from|begin|_s$)/i, FINK = /(finish|end|to$|_f$|_e$)/i;
const RANGE = /\b([A-Za-z]{1,3})(\d{1,3})\s*[-–]\s*(\d{1,3})\b/, SINGLE = /\b(pier|span|zone|bay|block|level|floor|section)\s*-?\s*(\d{1,4})\b/i;
const GROUP = /\b(south|north|east|west|left|right|up|down)\b/i;
const num = (v: any = undefined) => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
const slug = (s: any = undefined) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Position of one activity from its UDFs, or null: { xs, xf, source, token }. userData: optional { values: { id: { label: value } } } carried by an import. */
function fromUdf(a: any = undefined, userData: any = undefined, keys: any = undefined) {
  const uf = { ...((userData && userData.values && userData.values[a.id]) || {}), ...(a.uf || {}) };
  const ks = Object.keys(uf);
  const sk = keys.start || ks.find((k: any = undefined) => POS.test(k) && STARTK.test(k) && !FINK.test(k)), fk = keys.finish || ks.find((k: any = undefined) => POS.test(k) && FINK.test(k));
  const xs = num(uf[sk]), xf = num(uf[fk]);
  return sk && fk && xs != null && xf != null ? { xs, xf, source: 'udf', token: sk + ' / ' + fk } : null;
}
/** Position from codes or the name: "S11-12" is pier 11 to pier 12, "Span 4" is unit 4 to 5 (or the band given in geometry). */
function fromText(a: any = undefined, geometry: any = undefined) {
  const texts = [...(a.codes || []).map((c: any = undefined) => ['code', String(c)]), ['name', a.name || '']];
  for (const [src, t] of texts) {
    let m = RANGE.exec(t);
    if (m) return { xs: +m[2], xf: +m[3], source: src, token: m[0] };
    m = SINGLE.exec(t);
    if (m) { const lab = m[1].toLowerCase(), n = +m[2], band = geometry && geometry.bands.find((b: any = undefined) => b.label === lab && b.n === n); return { xs: band ? band.xs : n, xf: band ? band.xf : n + 1, source: src, token: m[0] }; }
  }
  return null;
}

/** "The works run from chainage 0 to 1200 in 12 spans" -> { from, to, count, label, bands: [{ label, n, xs, xf }] } or null. */
export function parseGeometry(sentence: any = undefined): any {
  const m = /from\s+(?:\w+\s+)?(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)\s+in\s+(\d+)\s+(pier|span|zone|bay|block|level|floor|section)s?\b/i.exec(String(sentence || ''));
  if (!m) return null;
  const from = +m[1], to = +m[2], count = +m[3], label = m[4].toLowerCase();
  if (!(to > from) || !(count >= 1) || count > 500) return null;
  const wBands = wasmTlchartDeriveGeometryBands(from, to, count);
  if (wBands) {
    const bands = Array.from({ length: count }, (_: any, i: number) => ({ label, n: i + 1, xs: wBands[i * 2], xf: wBands[i * 2 + 1] }));
    return { from, to, count, label, bands };
  }
  const w = (to - from) / count;
  return { from, to, count, label, bands: Array.from({ length: count }, (_: any, i: any) => ({ label, n: i + 1, xs: from + i * w, xf: from + (i + 1) * w })) };
}

/** Make a chart from a project. opts: { name, keys: { start, finish }, geometry, userData, id }. */
export function deriveChart(project: any = undefined, opts: any = {}) {
  const mapping: any[] = [], excluded = [];
  for (const a of project.activities) {
    const why = a.kind === 'LOE' ? 'level of effort' : a.kind === 'WBS' ? 'summary' : a.kind === 'hammock' || a.hammock ? 'hammock' : !(a.dur > 0) ? 'milestone (no length)' : null;
    if (why) { excluded.push({ id: a.id, name: a.name, reason: why }); continue; }
    const pos = fromUdf(a, opts.userData, opts.keys || {}) || fromText(a, opts.geometry);
    if (!pos) { excluded.push({ id: a.id, name: a.name, reason: 'no position data' }); continue; }
    mapping.push({ id: a.id, name: a.name, ...pos, type: a.wbs || (a.codes && a.codes[0]) || 'Work', group: ((GROUP.exec((a.wbs || '') + ' ' + (a.name || '')) || [])[1] || '').replace(/^./, c => c.toUpperCase()) });
  }
  if (!mapping.length) return { ok: false, needsGeometry: true, excluded, message: 'This schedule records no position for its work (no UDF, code or name that says where). Say where the work is once, for example: "the works run from chainage 0 to 1200 in 12 spans". I have not drawn a chart, because spacing the activities on an invented axis would look authoritative and be fiction.' };
  const edges = new Map();
  for (const m of mapping) { const lo = Math.min(m.xs, m.xf), hi = Math.max(m.xs, m.xf), k = lo + ':' + hi; if (!edges.has(k)) edges.set(k, { xs: lo, xf: hi, groups: new Set() }); edges.get(k).groups.add(m.group); }
  const bands = [...edges.values()].map((b: any = undefined) => ({ xs: b.xs, xf: b.xf, group: [...b.groups].filter(Boolean).join('/') })).filter((b: any = undefined) => b.xf > b.xs).sort((p: any, q: any) => p.xs - q.xs || p.xf - q.xf).slice(0, 200);
  const types = [...new Set(mapping.map((m: any = undefined) => m.type))].sort();
  const dataSource = mapping.every((m: any = undefined) => m.source === 'udf') ? 'udf' : 'chart-internal';
  const name = opts.name || (project.name || 'Project') + ' - time-location chart';
  return {
    ok: true, id: opts.id || 'tlc-' + slug(name), name, dataSource, bands, legend: types.map((t: any = undefined, i: any = undefined) => ({ type: t, color: PALETTE[i % PALETTE.length] })),
    activities: mapping.map((m: any = undefined) => ({ id: m.id, xs: m.xs, xf: m.xf, type: m.type })), mapping, excluded,
    summary: `${mapping.length} of ${project.activities.length} activities, ${bands.length} location bands, ${excluded.length} left off`,
  };
}

// ------------------------------------------------------------------------------------------------ library (TLC-011), stored in project.ext.TLC
export const libraryOf = (ext: any = undefined) => { const l = ext && ext.TLC; return { charts: Array.isArray(l && l.charts) ? l.charts.filter((c: any = undefined) => c && typeof c.id === 'string' && typeof c.name === 'string') : [] }; };
/** Add a chart as a NEW entry: an id or a name already in the library gets " (2)" and so on; nothing existing is replaced. */
export function addChart(lib: any = undefined, chart: any = undefined): any {
  const charts = libraryOf({ TLC: lib }).charts, ids = new Set(charts.map((c: any = undefined) => c.id)), names = new Set(charts.map((c: any = undefined) => c.name));
  let id = chart.id, name = chart.name, n = 1;
  while (ids.has(id) || names.has(name)) { n++; id = chart.id + '-' + n; name = chart.name + ' (' + n + ')'; }
  return { lib: { charts: [...charts, { ...chart, id, name }] }, id, name };
}
export const removeChart = (lib: any = undefined, id: any = undefined) => ({ charts: libraryOf({ TLC: lib }).charts.filter((c: any = undefined) => c.id !== id) });
export const renameChart = (lib: any = undefined, id: any = undefined, name: any = undefined) => ({ charts: libraryOf({ TLC: lib }).charts.map((c: any = undefined) => (c.id === id && String(name || '').trim() ? { ...c, name: String(name).trim().slice(0, 80) } : c)) });

/** A library chart as the F72 setup, so the existing time-location window draws it: ext.F72. */
export function toF72(chart: any = undefined): any {
  const f: any = { xs: { name: 'start position', values: {} }, xf: { name: 'finish position', values: {} }, wtype: { name: 'work type', text: true, values: {} } };
  for (const a of chart.activities) { f.xs.values[a.id] = a.xs; f.xf.values[a.id] = a.xf; f.wtype.values[a.id] = a.type; }
  const seriesStyle = Object.fromEntries(chart.legend.map((l: any = undefined) => [l.type, { color: l.color }]));
  return { fields: f, xStart: 'xs', xFinish: 'xf', xMin: Math.min(...chart.bands.map((b: any = undefined) => b.xs)), xMax: Math.max(...chart.bands.map((b: any = undefined) => b.xf)), series: 'wtype', seriesStyle, points: chart.bands.map((b: any = undefined) => ({ x: b.xf, caption: b.group || '' })) };
}

// ------------------------------------------------------------------------------------------------ write-back (TLC-007)
/** A copy of the project with each charted activity's start / finish position written as UDFs. The caller commits it with api.commit, so it is one named, undoable change that exports in the XER. */
export function writeBackUdfs(project: any = undefined, chart: any = undefined, { startKey = 'TL_START_LOC', finishKey = 'TL_FINISH_LOC' }: any = {}) {
  const by = new Map(chart.activities.map((a: any = undefined) => [a.id, a]));
  const activities = project.activities.map((a: any = undefined) => (by.has(a.id) ? { ...a, uf: { ...(a.uf || {}), [startKey]: (by.get(a.id) as any).xs, [finishKey]: (by.get(a.id) as any).xf } } : a));
  return { project: { ...project, activities }, written: by.size, label: `Write ${by.size} physical locations to ${startKey} / ${finishKey}` };
}
