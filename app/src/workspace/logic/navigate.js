// Go to (Ctrl+G), Find (Ctrl+F), the breadcrumb and the back / forward history (U06 SP-UX-06-03 / 04 / 05). Pure: no DOM; the overlay and the bars live in
// workspace/kit/.
//
//   gotoMatches(project, cpm, query, o)    -> [{ id, name, wbs, res, dur, S, F, tf, crit, score }]   id, name, WBS and resource; empty query = recent first
//   findMatches(project, query, o)         -> ids in project order     o.mode: 'all' | 'names' | 'ids' | 'res'
//   findStep(cur, n, dir)                  -> next index (wraps)       label: findLabel(cur, n) = '3 of 7'
//   phasesOf(project, critical)            -> [{ name, count, crit, ids }]   the WBS phases in order (the breadcrumb's sibling menu)
//   siblingsOf(project, id)                -> the activities of the same phase
//   createNavHistory(max)                  back / forward stack of { kind, tab, id?, label, at }; list(now) for the history menu
const norm = (s) => String(s == null ? '' : s).toLowerCase();

export function gotoMatches(project, cpm, query, o = {}) {
  const q = norm(query).trim(), limit = o.limit || 8, recent = o.recent || [];
  const row = (a, score) => ({
    id: a.id, name: a.name, wbs: a.wbs || '', res: Object.keys(a.req || {}), dur: a.dur, S: cpm && cpm.S ? cpm.S[a.id] : null, F: cpm && cpm.F ? cpm.F[a.id] : null,
    tf: cpm && cpm.TF ? cpm.TF[a.id] : null, crit: !!(cpm && cpm.critical && cpm.critical.has(a.id)), score,
  });
  if (!q) {
    const byId = new Map(project.activities.map(a => [a.id, a]));
    const rec = recent.map(id => byId.get(id)).filter(Boolean).map(a => row(a, 1));
    return [...rec, ...project.activities.filter(a => !recent.includes(a.id)).map(a => row(a, 0))].slice(0, limit);
  }
  const out = [];
  for (const a of project.activities) {
    const id = norm(a.id), name = norm(a.name), wbs = norm(a.wbs), res = Object.keys(a.req || {}).map(norm);
    let s = 0;
    if (id === q) s = 1000; else if (id.startsWith(q)) s = 800; else if (name.startsWith(q)) s = 700;
    else if (new RegExp('(^|[^a-z0-9])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(name)) s = 600;
    else if (name.includes(q)) s = 400; else if (wbs.includes(q)) s = 300; else if (res.some(r => r === q)) s = 350; else if (res.some(r => r.includes(q))) s = 250;
    if (s) out.push(row(a, s + (recent.includes(a.id) ? 50 : 0)));
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function findMatches(project, query, o = {}) {
  const q = norm(query).trim(), mode = o.mode || 'all';
  if (!q) return [];
  return project.activities.filter(a => {
    const id = norm(a.id).includes(q), name = norm(a.name).includes(q), res = Object.keys(a.req || {}).some(r => norm(r).includes(q));
    return mode === 'ids' ? id : mode === 'names' ? name : mode === 'res' ? res : id || name || res;
  }).map(a => a.id);
}
export const findStep = (cur, n, dir = 1) => (n <= 0 ? -1 : ((cur < 0 ? (dir > 0 ? -1 : 0) : cur) + (dir >= 0 ? 1 : -1) + n) % n);
export const findLabel = (cur, n) => (n <= 0 ? '0' : (cur + 1) + ' / ' + n);

export function phasesOf(project, critical) {
  const order = [], by = new Map();
  for (const a of project.activities) {
    const k = a.wbs || '';
    if (!by.has(k)) { by.set(k, { name: k, count: 0, crit: 0, ids: [] }); order.push(k); }
    const p = by.get(k); p.count++; p.ids.push(a.id); if (critical && critical.has(a.id)) p.crit++;
  }
  return order.map(k => by.get(k));
}
export const siblingsOf = (project, id) => { const a = project.activities.find(x => x.id === id); return a ? project.activities.filter(x => (x.wbs || '') === (a.wbs || '')) : []; };

export function createNavHistory(max = 40) {
  let stack = [], i = -1;
  const same = (a, b) => a && b && a.kind === b.kind && a.tab === b.tab && (a.id || '') === (b.id || '');
  return {
    push(e, at = Date.now()) {
      const entry = { ...e, at };
      if (same(stack[i], entry)) { stack[i] = { ...stack[i], label: entry.label || stack[i].label }; return false; }
      stack = stack.slice(0, i + 1); stack.push(entry);
      if (stack.length > max) stack = stack.slice(stack.length - max);
      i = stack.length - 1; return true;
    },
    back() { if (i <= 0) return null; i--; return stack[i]; },
    forward() { if (i >= stack.length - 1) return null; i++; return stack[i]; },
    go(k) { if (k < 0 || k >= stack.length) return null; i = k; return stack[i]; },
    canBack: () => i > 0, canForward: () => i < stack.length - 1,
    current: () => stack[i] || null, index: () => i, size: () => stack.length,
    list: (now = Date.now()) => stack.map((e, k) => ({ ...e, k, now: k === i, ago: Math.max(0, Math.round((now - e.at) / 60000)) })).reverse(),
  };
}
