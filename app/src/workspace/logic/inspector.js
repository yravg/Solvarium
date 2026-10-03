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

// ---------- notes: project.ext.U04 = { notes: { <activityId>: [{ id, at, text }] } } ----------
export const notesOf = (ext, id) => ((ext && ext.notes && ext.notes[id]) || []).slice().sort((x, y) => y.at - x.at);
export function addNote(ext, id, text, now = Date.now(), by) {
  const t = String(text == null ? '' : text).trim().slice(0, MAX_NOTE);
  if (!t) return null;
  const cur = (ext && ext.notes) || {}, list = cur[id] || [];
  const nid = 'n' + now.toString(36) + list.length;
  return { ...(ext || {}), notes: { ...cur, [id]: [...list, { id: nid, at: now, text: t, ...(by ? { by: String(by).slice(0, 80) } : {}) }] } };
}
export function removeNote(ext, id, noteId) {
  const cur = (ext && ext.notes) || {};
  const list = (cur[id] || []).filter(n => n.id !== noteId);
  const notes = { ...cur }; if (list.length) notes[id] = list; else delete notes[id];
  return { ...(ext || {}), notes };
}
// 'Check #A12 with #"Site clearing"' -> text and chips. A chip is #Token or #"multi word"; known (an activity id or name) is flagged.
export function mentions(text, project, people = []) {
  const acts = (project && project.activities) || [], out = [];
  const re = /(?:#(?:"([^"]+)"|([A-Za-z0-9_.-]+)))|(?:(?<![\w.])@(?:"([^"]+)"|([A-Za-z0-9_.-]+)))/g;
  let last = 0, m;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    if (m[3] || m[4]) { out.push({ t: 'person', v: m[3] || m[4], known: people.some(p => p.toLowerCase() === (m[3] || m[4]).toLowerCase()) }); last = m.index + m[0].length; continue; }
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
  out.push({ key: 'agent', n: 0 });
  return out;
}

// ---------- Properties card rows (U04 SP-UX-04-01) ----------
const r2 = (x) => Math.round(x * 100) / 100;
/** Resource cost of one activity: units x rate x working days over its resources; null when no resource of it has a rate. */
export function activityCost(project, id) {
  const a = project && project.activities.find(x => x.id === id);
  if (!a) return null;
  let total = 0, rated = false;
  for (const [rid, q] of Object.entries(a.req || {})) { const r = (project.resources || []).find(x => x.id === rid); if (r && r.rate) { rated = true; total += q * r.rate * (a.dur || 0); } }
  return rated ? r2(total) : null;
}
/** { now, was } for the Cost row: `was` is the value before the last edit (prev = the undo snapshot's project), null when unchanged. */
export function costRow(project, prev, id) {
  const now = activityCost(project, id);
  if (now === null) return null;
  const was = prev ? activityCost(prev, id) : null;
  return { now, was: was !== null && was !== now ? was : null };
}
/** 'SNET 29-Jul-24 · FNLT 02-Aug-24' ('ALAP' has no date). */
export function constraintLine(a, fmtDay) {
  return [a && a.cstr, a && a.cstr2].filter(Boolean).map(c => (c.day == null ? c.type : c.type + ' ' + fmtDay(c.day))).join(' \u00b7 ');
}

// ---------- notes: '#' offers activities, '@' people (U04 SP-UX-04-04) ----------
export const initialsOf = (name) => {
  const n = String(name || '').trim();
  if (!n) return '?';
  if (n === 'local') return 'ME';
  const w = n.split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : n.slice(0, 2)).toUpperCase();
};
/** The picker for the word being typed at `caret`: { trigger, query, from, items } or null. `@` never fires inside an address (a@b.com). */
export function suggest(text, caret, project, people = []) {
  const s = String(text || '').slice(0, caret), m = /(^|[\s(])([#@])([^\s"#@]*)$/.exec(s);
  if (!m) return null;
  const trigger = m[2], query = m[3], q = query.toLowerCase(), from = s.length - query.length - 1;
  const items = trigger === '#'
    ? ((project && project.activities) || []).filter(a => !q || a.id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)).slice(0, 8).map(a => ({ kind: 'act', id: a.id, label: a.name }))
    : people.filter(p => !q || p.toLowerCase().includes(q)).slice(0, 8).map(p => ({ kind: 'person', id: p, label: p }));
  return { trigger, query, from, items };
}
/** Put the picked item in place of the typed word: #A12 or @"Full Name", then a space. */
export function applySuggestion(text, sug, item) {
  const s = String(text || ''), tail = s.slice(sug.from + 1 + sug.query.length);
  const token = sug.trigger + (item.kind === 'act' ? (/^[A-Za-z0-9_.-]+$/.test(item.id) ? item.id : '"' + item.id + '"') : '"' + item.id + '"');
  const out = s.slice(0, sug.from) + token + ' ' + tail.replace(/^\s/, '');
  return { text: out, caret: sug.from + token.length + 1 };
}
