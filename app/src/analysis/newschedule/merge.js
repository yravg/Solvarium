// New schedule wizard (docs/requirements/new-schedule.prd.md NS-S4, D2, D3): merge a dropped file's activities into a template project.
// Pure: no React, no DOM, no storage, no clock, no engine. The caller re-solves CPM on the result (engine stays trusted math).
//
// Contract
//   normKey(s)                    -> lower-case letters and digits only (matching key for names and WBS)
//   mergePlan(base, file, opts)   -> { matched, added, kept, dropped, warnings, counts }
//       base, file: projects { activities: [{ id, name, wbs, dur, preds: [{ id, type, lag }], ... }] } (file may be null)
//       opts.keepUnmatched (default true): template rows with no file match stay (kept) or go (dropped)
//       Match order (D3): same id, then same normalised WBS + name (only when exactly one candidate). A base row matches once.
//       matched: [{ id: base id, fileId, by: 'id' | 'wbsname', changes: { dur?, name?, wbs?, preds? } }]; only real differences are listed.
//           preds: the file row's links mapped to result ids; a file row with no resolvable links leaves the template logic alone. A link may name a template id the file does not hold.
//       added: file rows with no match, links already mapped to result ids; a row with a bad duration is skipped and reported.
//       warnings: { kind: 'duplicate_file_id' | 'bad_duration' | 'missing_pred' | 'loop', id, pred? }
//   applyMerge(base, plan)        -> a new project (input untouched): base rows in order (dropped removed, changes applied), then added rows.
// shortcut: no fuzzy name matching, upgrade when a planner asks for it (label the rows "fuzzy" in the review screen).

export const normKey = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const idKey = (s) => String(s ?? '').trim();
const validDur = (d) => Number.isInteger(d) && d >= 0;
const samePreds = (a, b) => JSON.stringify((a || []).map(p => [p.id, p.type || 'FS', p.lag || 0])) === JSON.stringify((b || []).map(p => [p.id, p.type || 'FS', p.lag || 0]));

function loopMembers(acts) {
  const preds = new Map(acts.map(a => [a.id, (a.preds || []).map(p => p.id)])), state = new Map(), bad = new Set();
  const visit = (id, stack) => {
    state.set(id, 1); stack.push(id);
    for (const p of preds.get(id) || []) {
      if (!preds.has(p)) continue;
      if (state.get(p) === 1) stack.slice(stack.indexOf(p)).forEach(x => bad.add(x));
      else if (!state.get(p)) visit(p, stack);
    }
    stack.pop(); state.set(id, 2);
  };
  for (const id of preds.keys()) if (!state.get(id)) visit(id, []);
  return [...bad];
}

export function mergePlan(base, file, opts = {}) {
  const keepUnmatched = opts.keepUnmatched !== false;
  const baseActs = (base && base.activities) || [];
  const warnings = [], seen = new Set(), rows = [];
  for (const f of (file && file.activities) || []) {
    const id = idKey(f.id);
    if (seen.has(id)) { warnings.push({ kind: 'duplicate_file_id', id }); continue; }
    seen.add(id); rows.push({ ...f, id });
  }
  const byId = new Map(baseActs.map(a => [idKey(a.id), a]));
  const byWn = new Map();
  for (const a of baseActs) { const k = normKey(a.wbs) + '|' + normKey(a.name); byWn.set(k, byWn.has(k) ? null : a); } // null = ambiguous
  const taken = new Set(), pair = new Map(); // file id -> { base, by }
  for (const f of rows) { const b = byId.get(f.id); if (b && !taken.has(b)) { taken.add(b); pair.set(f.id, { base: b, by: 'id' }); } }
  for (const f of rows) {
    if (pair.has(f.id)) continue;
    const b = byWn.get(normKey(f.wbs) + '|' + normKey(f.name));
    if (b && !taken.has(b)) { taken.add(b); pair.set(f.id, { base: b, by: 'wbsname' }); }
  }
  const resultId = (fid) => (pair.has(fid) ? idKey(pair.get(fid).base.id) : fid);
  const mapPreds = (f) => {
    const out = [];
    for (const p of f.preds || []) {
      const pid = idKey(p.id);
      const rid = seen.has(pid) ? resultId(pid) : byId.has(pid) ? pid : null; // a link to a template id the file does not hold stays valid
      if (!rid) { warnings.push({ kind: 'missing_pred', id: f.id, pred: pid }); continue; }
      out.push({ id: rid, type: p.type || 'FS', lag: p.lag || 0 });
    }
    return out;
  };
  const matched = [], added = [];
  for (const f of rows) {
    const m = pair.get(f.id);
    if (m) {
      const changes = {}, b = m.base;
      if (f.dur != null && f.dur !== b.dur) { if (validDur(f.dur)) changes.dur = f.dur; else warnings.push({ kind: 'bad_duration', id: f.id }); }
      if (f.name && normKey(f.name) !== normKey(b.name)) changes.name = String(f.name);
      if (f.wbs && normKey(f.wbs) !== normKey(b.wbs)) changes.wbs = String(f.wbs);
      if ((f.preds || []).length) { const p = mapPreds(f); if (p.length && !samePreds(p, b.preds)) changes.preds = p; } // all links unresolved: template logic stays
      matched.push({ id: idKey(b.id), fileId: f.id, by: m.by, changes });
    } else if (!validDur(f.dur)) warnings.push({ kind: 'bad_duration', id: f.id });
    else added.push({ id: f.id, name: String(f.name || f.id), wbs: f.wbs ? String(f.wbs) : undefined, dur: f.dur, preds: mapPreds(f) });
  }
  const left = baseActs.filter(a => !taken.has(a)).map(a => idKey(a.id));
  const plan = { matched, added, kept: keepUnmatched ? left : [], dropped: keepUnmatched ? [] : left, warnings };
  for (const id of loopMembers(applyMerge(base || { activities: [] }, plan).activities)) warnings.push({ kind: 'loop', id });
  plan.counts = { matched: matched.length, added: added.length, kept: plan.kept.length, dropped: plan.dropped.length };
  return plan;
}

export function applyMerge(base, plan) {
  const drop = new Set(plan.dropped || []), change = new Map((plan.matched || []).map(m => [m.id, m.changes]));
  const keepLinks = (preds) => (preds || []).filter(p => !drop.has(p.id));
  const acts = (base.activities || []).filter(a => !drop.has(idKey(a.id))).map(a => {
    const c = change.get(idKey(a.id)) || {};
    return { ...a, ...c, preds: keepLinks(c.preds || a.preds) };
  });
  const cal = base.defaultCal || 'main';
  for (const a of plan.added || []) acts.push({ ...a, preds: keepLinks(a.preds), req: {}, cal, fromFile: true });
  return { ...base, activities: acts };
}
