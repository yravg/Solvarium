// COM-002 (composer F176): what a repro pack will hold, shown before it leaves the computer. The scopes (driving path, selection, whole
// project), a preview of the first rows with names and codes replaced (A31 Activity 31, M40 Milestone 40) or real, the check that no original
// name survives, the result hash of the dates and the summary posted with the question. Pure: node tests import it.
// shortcut: the summary carries counts, the calc stamp, the hash and the first rows, not the whole anonymised network; COM-003
// (community/repro.js) builds the full pack for Open in sandbox and plugs in through the composer's buildPack seam.

const dur0 = (a) => !(+a.dur > 0);
/** Neutral labels by position in the project (stable for every scope): A<n> Activity n, M<n> Milestone n. */
function labels(project) {
  const m = new Map();
  (project.activities || []).forEach((a, i) => m.set(a.id, dur0(a) ? { code: 'M' + (i + 1), name: 'Milestone ' + (i + 1) } : { code: 'A' + (i + 1), name: 'Activity ' + (i + 1) }));
  return m;
}
const tfOf = (cpm, id) => (cpm && cpm.TF && cpm.TF[id] != null ? cpm.TF[id] : null);
const num = (x) => String(Math.round(x * 10) / 10);

/** The activity ids of each scope: path = critical set (or the least total float), sel = the selection, all = every activity. */
export function scopeIds(project, cpm, selection = []) {
  const acts = project.activities || [], all = acts.map(a => a.id);
  let path = cpm && cpm.critical && cpm.critical.size ? all.filter(id => cpm.critical.has(id)) : [];
  if (!path.length && cpm && cpm.TF) {
    const tfs = all.map(id => tfOf(cpm, id)).filter(v => v != null);
    const min = tfs.length ? Math.min(...tfs) : null;
    path = min == null ? [] : all.filter(id => tfOf(cpm, id) === min);
  }
  const want = new Set((selection || []).map(String));
  return { path, sel: all.filter(id => want.has(String(id))), all };
}

/** The first rows of the pack as the composer previews them: code, name, duration, first link, total float. */
export function packPreview(project, ids, { names = true } = {}, cpm = null, n = 4, unit = 'd') {
  const lab = labels(project), byId = new Map((project.activities || []).map(a => [a.id, a]));
  const show = (id) => (names ? lab.get(id) : { code: String(id), name: (byId.get(id) || {}).name || '' }) || { code: String(id), name: '' };
  return ids.slice(0, n).map(id => {
    const a = byId.get(id) || {}, l = show(id), p = (a.preds || [])[0], tf = tfOf(cpm, id);
    return [l.code, l.name, num(+a.dur || 0) + ' ' + unit, p ? (p.type || 'FS') + ' ' + show(p.id).code : '', tf == null ? '' : 'TF ' + num(tf) + ' ' + unit].filter(Boolean).join('  ');
  });
}

/** True when a line still carries a real activity name, code or resource name of the project (the test:no-client-codes idea, on the pack). */
export function leaksNames(lines, project) {
  const text = lines.join('\n').toLowerCase(), neutral = /^[am]\d+$/i;
  const real = [...(project.activities || []).flatMap(a => [a.name, neutral.test(String(a.id)) ? '' : a.id]), ...(project.resources || []).map(r => r.name)];
  return real.some(s => s && String(s).length >= 3 && text.includes(String(s).toLowerCase()));
}

const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
/** 12 hex digits over the dates of the scope (by position, so names never enter it): 'c41f 9a02 77be'. */
export function resultHash(cpm, ids) {
  const s = ids.map((id, k) => k + ':' + (cpm && cpm.ES ? cpm.ES[id] : '') + ':' + (cpm && cpm.EF ? cpm.EF[id] : '') + ':' + tfOf(cpm, id)).join('|');
  const a = fnv(s, 2166136261), b = fnv(s + '#' + a, 16777619);
  const hex = (a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')).slice(0, 12);
  return hex.slice(0, 4) + ' ' + hex.slice(4, 8) + ' ' + hex.slice(8, 12);
}
export const estimateKb = (n, o = {}) => Math.round(n * (1.1 + (o.res ? 0.6 : 0) + (o.cost ? 0.3 : 0)) + (o.cal ? 3 : 0));

/** What goes with the post: counts inside the scope, the calc stamp, the hash, the first rows (anonymised unless names is off) and the options. */
export function packSummary(project, cpm, ids, opts, meta = {}) {
  const set = new Set(ids), acts = (project.activities || []).filter(a => set.has(a.id));
  return {
    scope: meta.scope || 'all', activities: acts.length,
    links: acts.reduce((n, a) => n + (a.preds || []).filter(p => set.has(p.id)).length, 0),
    calendars: new Set(acts.map(a => a.cal).filter(Boolean)).size,
    profile: meta.profile || 'day', engine: meta.engine || 'js', dataDate: meta.dataDate || null, stamp: meta.stamp || '',
    hash: resultHash(cpm, ids), lines: packPreview(project, ids, opts, cpm, 4, meta.unit || 'd'),
    options: { names: opts.names !== false, cal: !!opts.cal, res: !!opts.res, cost: !!opts.cost, notes: !!opts.notes },
  };
}
