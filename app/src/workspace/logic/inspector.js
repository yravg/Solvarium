// Inspector model (U04): quick edits of one activity (each returns an edited COPY of the project for api.commit: one undo step),
// the link rows, the Why? trace, date-stamped notes with #mention chips, and the empty-state hints. Pure: no React, no engine call
// (the CPM facts come in as arguments), so node tests check every number against the engine.
export const MAX_DUR = 9999, MAX_LAG = 999, MAX_QTY = 9999, MAX_NAME = 200, MAX_NOTE = 2000;

const intOf = (raw) => {
  const s = String(raw == null ? '' : raw).trim();
  return /^-?\d+$/.test(s) ? parseInt(s, 10) : null;
};
const swap = (project, id, fn) => ({ ...project, activities: project.activities.map(a => (a.id === id ? fn(a) : a)) });

// field: 'name' | 'dur' | 'cal' | 'req:<resourceId>' | 'lag:<predIndex>'; raw: what the user typed.
// -> { ok: true, project, label, same } (same = nothing changed: do not commit) | { ok: false, error }.
export function editActivity(project, id, field, raw) {
  const a = project && project.activities.find(x => x.id === id);
  if (!a) return { ok: false, error: 'no such activity' };
  if (field === 'name') {
    const v = String(raw == null ? '' : raw).trim();
    if (!v) return { ok: false, error: 'name' };
    if (v.length > MAX_NAME) return { ok: false, error: 'name_long' };
    return { ok: true, same: v === a.name, project: swap(project, id, x => ({ ...x, name: v })), label: id + ' name' };
  }
  if (field === 'dur') {
    const n = intOf(raw);
    if (n == null || n < 0 || n > MAX_DUR) return { ok: false, error: 'dur' };
    return { ok: true, same: n === a.dur, project: swap(project, id, x => ({ ...x, dur: n })), label: id + ' duration ' + a.dur + ' to ' + n };
  }
  if (field === 'cal') {
    if (!project.calendars || !project.calendars[raw]) return { ok: false, error: 'cal' };
    const cur = a.cal || project.defaultCal;
    return { ok: true, same: raw === cur, project: swap(project, id, x => ({ ...x, cal: raw })), label: id + ' calendar ' + cur + ' to ' + raw };
  }
  if (field.startsWith('req:')) {
    const rid = field.slice(4);
    if (!(project.resources || []).some(r => r.id === rid)) return { ok: false, error: 'res' };
    const n = intOf(raw);
    if (n == null || n < 0 || n > MAX_QTY) return { ok: false, error: 'qty' };
    const cur = (a.req || {})[rid] || 0;
    return { ok: true, same: n === cur, project: swap(project, id, x => { const req = { ...(x.req || {}) }; if (n === 0) delete req[rid]; else req[rid] = n; return { ...x, req }; }), label: id + ' ' + rid + ' ' + cur + ' to ' + n };
  }
  if (field.startsWith('lag:')) {
    const i = parseInt(field.slice(4), 10), l = (a.preds || [])[i];
    if (!l) return { ok: false, error: 'link' };
    const n = intOf(raw);
    if (n == null || n < -MAX_LAG || n > MAX_LAG) return { ok: false, error: 'lag' };
    return { ok: true, same: n === (l.lag || 0), project: swap(project, id, x => ({ ...x, preds: x.preds.map((p, k) => (k === i ? { ...p, lag: n } : p)) })), label: l.id + ' to ' + id + ' lag ' + (l.lag || 0) + ' to ' + n };
  }
  return { ok: false, error: 'field' };
}

// Links of one activity: predecessors (with the index editActivity('lag:i') needs) and successors.
export function linkRows(project, id) {
  const byId = new Map(project.activities.map(a => [a.id, a])), a = byId.get(id);
  if (!a) return { preds: [], succs: [] };
  const preds = (a.preds || []).map((l, idx) => ({ idx, id: l.id, name: (byId.get(l.id) || {}).name || '', type: l.type || 'FS', lag: l.lag || 0 }));
  const succs = [];
  for (const b of project.activities) (b.preds || []).forEach((l, idx) => { if (l.id === id) succs.push({ idx, id: b.id, name: b.name, type: l.type || 'FS', lag: l.lag || 0 }); });
  return { preds, succs };
}

// The Why? trace: what holds this activity where it is. driving = ids of the driving predecessors, wait = { by, res, days } when a
// levelled plan delayed it for a resource, critical / tf from the plan on screen. constraint = the activity's own date constraints.
export function whyTrace({ project, id, driving = [], wait = null, critical = false }) {
  const byId = new Map(project.activities.map(a => [a.id, a])), a = byId.get(id);
  if (!a) return null;
  const cons = [a.cstr, a.cstr2].filter(c => c && c.type && c.type !== 'ALAP').map(c => ({ type: c.type, day: c.day }));
  return {
    id, critical,
    driving: driving.filter(p => byId.has(p)).map(p => ({ id: p, name: byId.get(p).name })),
    constraints: cons, wait: wait ? { by: wait.by, byName: (byId.get(wait.by) || {}).name || '', res: wait.res || '', days: wait.days == null ? null : wait.days } : null,
    free: !driving.length && !cons.length && !wait,
  };
}

// ---------- notes: project.ext.U04 = { notes: { <activityId>: [{ id, at, text }] } } ----------
export const notesOf = (ext, id) => ((ext && ext.notes && ext.notes[id]) || []).slice().sort((x, y) => y.at - x.at);
export function addNote(ext, id, text, now = Date.now()) {
  const t = String(text == null ? '' : text).trim().slice(0, MAX_NOTE);
  if (!t) return null;
  const cur = (ext && ext.notes) || {}, list = cur[id] || [];
  const nid = 'n' + now.toString(36) + list.length;
  return { ...(ext || {}), notes: { ...cur, [id]: [...list, { id: nid, at: now, text: t }] } };
}
export function removeNote(ext, id, noteId) {
  const cur = (ext && ext.notes) || {};
  const list = (cur[id] || []).filter(n => n.id !== noteId);
  const notes = { ...cur }; if (list.length) notes[id] = list; else delete notes[id];
  return { ...(ext || {}), notes };
}
// 'Check #A12 with #"Site clearing"' -> text and chips. A chip is #Token or #"multi word"; known (an activity id or name) is flagged.
export function mentions(text, project) {
  const acts = (project && project.activities) || [], out = [];
  const re = /#(?:"([^"]+)"|([A-Za-z0-9_.-]+))/g;
  let last = 0, m;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    const tok = m[1] || m[2], a = acts.find(x => x.id.toLowerCase() === tok.toLowerCase()) || acts.find(x => x.name.toLowerCase() === tok.toLowerCase());
    out.push({ t: 'chip', v: tok, id: a ? a.id : null });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
  return out;
}

// Empty state: where the project stands and what to do next (every hint names the action it triggers).
export function nextSteps({ over = 0, problems = 0, critical = 0, selected = 0 }) {
  const out = [];
  if (!selected) out.push({ key: 'select', n: 0 });
  if (over > 0) out.push({ key: 'level', n: over });
  if (problems > 0) out.push({ key: 'problems', n: problems });
  if (critical > 0) out.push({ key: 'critical', n: critical });
  return out;
}
