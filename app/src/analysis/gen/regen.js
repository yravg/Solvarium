// Intelligent Scheduling S4 (docs/roadmap/intelligent-scheduling.md; PRD rev B 8.5 regeneration, SOLIS-073; board IS09). Pure.
// A schedule written by the generator (activities with gen.key) meets a new generation (generate() on the changed scope): rows are matched by
// gen_key, so ids, progress and hand edits stay; quantities, cost and generated durations follow the new scope; % DUR lags are recomputed from the
// new predecessor hours (generate() does that); manual tasks and manual links are never touched.
//   regenerate(project, g, { removeUnstarted = true }) -> { ok, project, rows, counts } | { ok: false, error }
//     rows: [{ kind: 'added' | 'removed' | 'flagged' | 'changed' | 'manual' | 'kept', id, name, what: [text], why }]
//     counts: { added, removed, flagged, changed, kept, manual, linksAdded, linksRemoved, lagChanged }
// Rules (owner 2026-11-09, PRD Q6): started work is never deleted: a started activity whose scope is gone stays, flagged gen.removed (with its
// links); one without progress goes when removeUnstarted (the board's tick, on by default), else it stays flagged. A duration that differs from
// gen.dur (what the generator wrote) is a hand edit and is kept; so is a name that differs from gen.name. A manual link (no gen) stays while both
// ends exist; one into a removed activity goes with it and is counted.
import { toDays, lagToDays } from './units.js';

export const started = (a) => a.actStart != null || a.actFinish != null || /active|progress|complete/i.test(String(a.status || ''));
const fmt = (v) => (Math.round((+v || 0) * 100) / 100).toLocaleString('en-GB');

export function regenerate(project, g, { removeUnstarted = true } = {}) {
  if (!g || !g.ok) return { ok: false, error: 'the new generation has a cycle: fix it first' };
  const acts = (project && project.activities) || [];
  if (!acts.some(a => a.gen && a.gen.key)) return { ok: false, error: 'this schedule was not generated: use Generate from template' };
  const hpd = g.hoursPerDay || 8, byKey = new Map(acts.filter(a => a.gen && a.gen.key).map(a => [a.gen.key, a])), leaf = new Map(g.leaves.map(l => [l.key, l]));
  const rows = [], used = new Set(acts.map(a => a.id)), idOf = new Map();
  let n = 0;
  const out = [];
  for (const a of acts) {
    if (!a.gen || !a.gen.key) { out.push(a); rows.push({ kind: 'manual', id: a.id, name: a.name, what: [], why: 'manual task' }); continue; }
    const l = leaf.get(a.gen.key);
    if (!l) {
      if (started(a) || !removeUnstarted) { out.push({ ...a, gen: { ...a.gen, removed: true } }); idOf.set(a.gen.key, a.id); rows.push({ kind: 'flagged', id: a.id, name: a.name, what: ['kept, flagged "scope removed"'], why: started(a) ? 'started' : 'kept by choice' }); }
      else rows.push({ kind: 'removed', id: a.id, name: a.name, what: ['removed'], why: 'scope gone' });
      continue;
    }
    idOf.set(l.key, a.id);
    const dur = toDays(l.hours, hpd), handDur = a.gen.dur != null ? a.dur !== a.gen.dur : a.dur !== toDays(a.gen.hours, hpd), handName = a.gen.name != null && a.name !== a.gen.name;
    const next = { ...a, volume: l.qty, gen: { ...a.gen, meth: l.meth, path: l.path, qty: l.qty, cost: l.cost, hours: l.hours, name: l.name, dur, rows: l.rows, removed: undefined } };
    if (!handDur) next.dur = dur;
    if (!handName) next.name = l.name;
    if (a.wbs !== l.wbs) next.wbs = l.wbs;
    const what = [];
    if (+a.gen.qty !== +l.qty) what.push('qty ' + fmt(a.gen.qty) + ' → ' + fmt(l.qty));
    if (+a.gen.cost !== +l.cost) what.push('cost ' + fmt(a.gen.cost) + ' → ' + fmt(l.cost));
    if (!handDur && a.dur !== dur) what.push('duration ' + a.dur + ' → ' + dur + ' d');
    if (handDur && (a.gen.dur ?? toDays(a.gen.hours, hpd)) !== dur) what.push('duration kept ' + a.dur + ' d (manual)');
    out.push(next);
    rows.push(what.length ? { kind: 'changed', id: a.id, name: next.name, what, why: what.some(w => w.includes('manual')) ? 'manual override' : 'scope change' } : { kind: 'kept', id: a.id, name: next.name, what: [], why: '' });
  }
  for (const l of g.leaves) if (!idOf.has(l.key)) {
    let id; do id = 'G' + ++n; while (used.has(id)); used.add(id); idOf.set(l.key, id);
    const tmpl = acts.find(a => a.gen && a.gen.key) || {};
    out.push({ id, name: l.name, dur: toDays(l.hours, hpd), volume: l.qty, preds: [], req: {}, cal: tmpl.cal || project.defaultCal, crash: null, wbs: l.wbs,
      gen: { key: l.key, meth: l.meth, path: l.path, qty: l.qty, cost: l.cost, hours: l.hours, name: l.name, dur: toDays(l.hours, hpd), rows: l.rows } });
    rows.push({ kind: 'added', id, name: l.name, what: ['added'], why: 'new scope' });
  }
  // links: generated ones come from g (lags recomputed); manual ones stay while both ends exist; a flagged (removed) activity keeps its old ones
  const alive = new Set(out.map(a => a.id)), gin = new Map();
  for (const l of g.links) { const to = idOf.get(l.to); if (!gin.has(to)) gin.set(to, []); gin.get(to).push({ id: idOf.get(l.from), type: l.type, lag: lagToDays(l.lagH, hpd), gen: { key: l.key, origin: l.origin, lagH: l.lagH, ...(l.lagPct != null ? { lagPct: l.lagPct } : {}) } }); }
  let linksAdded = 0, linksRemoved = 0, lagChanged = 0;
  const final = out.map(a => {
    const old = a.preds || [], keepOld = !!(a.gen && a.gen.removed);
    const manual = old.filter(p => (!p.gen || keepOld) && alive.has(p.id));
    linksRemoved += old.filter(p => (!p.gen || keepOld) && !alive.has(p.id)).length;
    const fresh = keepOld ? [] : gin.get(a.id) || [], oldGen = new Map(old.filter(p => p.gen && p.gen.key).map(p => [p.gen.key, p]));
    if (!keepOld) {
      for (const p of fresh) { const o = oldGen.get(p.gen.key); if (!o) linksAdded++; else if (o.lag !== p.lag || o.gen.lagH !== p.gen.lagH) { lagChanged++; const r = rows.find(x => x.id === a.id); if (r && r.kind === 'kept') { r.kind = 'changed'; r.why = 'predecessor duration changed'; } if (r) r.what.push('lag ' + fmt(o.gen.lagH) + ' h → ' + fmt(p.gen.lagH) + ' h' + (p.gen.lagPct != null ? ' (' + p.gen.lagPct + ' % of the predecessor)' : '')); } }
      linksRemoved += [...oldGen.keys()].filter(k => !fresh.some(p => p.gen.key === k)).length;
    }
    return { ...a, preds: [...manual, ...fresh] };
  });
  const c = (k) => rows.filter(r => r.kind === k).length;
  return { ok: true, project: { ...project, activities: final }, rows,
    counts: { added: c('added'), removed: c('removed'), flagged: c('flagged'), changed: c('changed'), kept: c('kept'), manual: c('manual'), linksAdded, linksRemoved, lagChanged } };
}

/** the diff as sheet rows for the xlsx export (header first) */
export const diffRows = (rows) => [['Kind', 'Id', 'Task', 'What changes', 'Why'], ...rows.map(r => [r.kind, r.id, r.name, r.what.join('; '), r.why])];
