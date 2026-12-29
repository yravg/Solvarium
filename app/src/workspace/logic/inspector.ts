// Inspector model (U04): quick edits of one activity (each returns an edited COPY of the project for api.commit: one undo step),
// the link rows, the Why? trace, date-stamped notes with #mention chips, and the empty-state hints. Pure: no React, no engine call
// (the CPM facts come in as arguments), so node tests check every number against the engine.
import { renameActivity } from './activityProps.ts';
import { syncActivityAsgFromReq } from './parityResCal.ts';

export const MAX_DUR = 9999, MAX_LAG = 999, MAX_QTY = 9999, MAX_NAME = 200, MAX_NOTE = 2000;

const intOf = (raw?: any) => {
  const s = String(raw == null ? '' : raw).trim();
  return /^-?\d+$/.test(s) ? parseInt(s, 10) : null;
};
const swap = (project?: any, id?: any, fn?: any) => ({ ...project, activities: project.activities.map((a?: any) => (a.id === id ? fn(a) : a)) });

// field: 'name' | 'id' | 'dur' | 'cal' | 'req:<resourceId>' | 'lag:<predIndex>'; raw: what the user typed.
// -> { ok: true, project, label, same } (same = nothing changed: do not commit) | { ok: false, error }.
export function editActivity(project?: any, id?: any, field?: any, raw?: any) {
  const a = project && project.activities.find((x?: any) => x.id === id);
  if (!a) return { ok: false, error: 'no such activity' };
  if (field === 'name') {
    const v = String(raw == null ? '' : raw).trim();
    if (!v) return { ok: false, error: 'name' };
    if (v.length > MAX_NAME) return { ok: false, error: 'name_long' };
    return { ok: true, same: v === a.name, project: swap(project, id, (x?: any) => ({ ...x, name: v })), label: id + ' name' };
  }
  if (field === 'id') {
    const v = String(raw == null ? '' : raw).trim();
    if (!v) return { ok: false, error: 'id' };
    if (v.length > 40) return { ok: false, error: 'id_long' };
    if (v === id) return { ok: true, same: true, project, label: id + ' id' };
    if (project.activities.some((x?: any) => x.id === v)) return { ok: false, error: 'id_dup' };
    return { ok: true, same: false, label: id + ' id to ' + v, project: renameActivity(project, id, v) };
  }
  if (field === 'dur') {
    const n = intOf(raw);
    if (n == null || n < 0 || n > MAX_DUR) return { ok: false, error: 'dur' };
    return { ok: true, same: n === a.dur, project: swap(project, id, (x?: any) => ({ ...x, dur: n })), label: id + ' duration ' + a.dur + ' to ' + n };
  }
  if (field === 'cal') {
    if (!project.calendars || !project.calendars[raw]) return { ok: false, error: 'cal' };
    const cur = a.cal || project.defaultCal;
    return { ok: true, same: raw === cur, project: swap(project, id, (x?: any) => ({ ...x, cal: raw })), label: id + ' calendar ' + cur + ' to ' + raw };
  }
  if (field.startsWith('req:')) {
    const rid = field.slice(4);
    if (!(project.resources || []).some((r?: any) => r.id === rid)) return { ok: false, error: 'res' };
    const n = intOf(raw);
    if (n == null || n < 0 || n > MAX_QTY) return { ok: false, error: 'qty' };
    const cur = (a.req || {})[rid] || 0;
    return { ok: true, same: n === cur, project: swap(project, id, (x?: any) => { const req = { ...(x.req || {}) }; if (n === 0) delete req[rid]; else req[rid] = n; return syncActivityAsgFromReq({ ...x, req }, rid, n); }), label: id + ' ' + rid + ' ' + cur + ' to ' + n };
  }
  if (field.startsWith('lag:')) {
    const i = parseInt(field.slice(4), 10), l = (a.preds || [])[i];
    if (!l) return { ok: false, error: 'link' };
    const n = intOf(raw);
    if (n == null || n < -MAX_LAG || n > MAX_LAG) return { ok: false, error: 'lag' };
    return { ok: true, same: n === (l.lag || 0), project: swap(project, id, (x?: any) => ({ ...x, preds: x.preds.map((p?: any, k?: any) => (k === i ? { ...p, lag: n } : p)) })), label: l.id + ' to ' + id + ' lag ' + (l.lag || 0) + ' to ' + n };
  }
  return { ok: false, error: 'field' };
}

// Links of one activity: predecessors (with the index editActivity('lag:i') needs) and successors.
export function linkRows(project?: any, id?: any) {
  const byId = new Map(project.activities.map((a?: any) => [a.id, a])), a = byId.get(id);
  if (!a) return { preds: [], succs: [] };
  const preds = ((a as any).preds || []).map((l?: any, idx?: any) => ({ idx, id: l.id, name: ((byId.get(l.id) || {}) as any).name || '', type: l.type || 'FS', lag: l.lag || 0 }));
  const succs: any[] = [];
  for (const b of project.activities) (b.preds || []).forEach((l?: any, idx?: any) => { if (l.id === id) succs.push({ idx, id: b.id, name: b.name, type: l.type || 'FS', lag: l.lag || 0 }); });
  return { preds, succs };
}

// Percent complete of one activity: the P6 physical percent when the file carries one, else its own pct. 0..100.
export const pctOf = (a?: any) => { const p = a.p6 && a.p6.phys != null ? +a.p6.phys : +a.pct; return Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : 0; };

export { stepsPct } from '../../analysis/gantt/progress.ts';

// ---------- notes: project.ext.U04 = { notes: { <activityId>: [{ id, at, text }] } } ----------
export const notesOf = (ext?: any, id?: any) => ((ext && ext.notes && ext.notes[id]) || []).slice().sort((x?: any, y?: any) => y.at - x.at);
export function addNote(ext?: any, id?: any, text?: any, now = Date.now(), by?: any) {
  const t = String(text == null ? '' : text).trim().slice(0, MAX_NOTE);
  if (!t) return null;
  const cur = (ext && ext.notes) || {}, list = cur[id] || [];
  const nid = 'n' + now.toString(36) + list.length;
  return { ...(ext || {}), notes: { ...cur, [id]: [...list, { id: nid, at: now, text: t, ...(by ? { by: String(by).slice(0, 80) } : {}) }] } };
}
export function removeNote(ext?: any, id?: any, noteId?: any) {
  const cur = (ext && ext.notes) || {};
  const list = (cur[id] || []).filter((n?: any) => n.id !== noteId);
  const notes = { ...cur }; if (list.length) notes[id] = list; else delete notes[id];
  return { ...(ext || {}), notes };
}
// 'Check #A12 with #"Site clearing"' -> text and chips. A chip is #Token or #"multi word"; known (an activity id or name) is flagged.
export function mentions(text?: any, project?: any, people: any = []) {
  const acts = (project && project.activities) || [], out: any[] = [];
  const re = /(?:#(?:"([^"]+)"|([A-Za-z0-9_.-]+)))|(?:(?<![\w.])@(?:"([^"]+)"|([A-Za-z0-9_.-]+)))/g;
  let last = 0, m: any;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    if (m[3] || m[4]) { out.push({ t: 'person', v: m[3] || m[4], known: people.some((p?: any) => p.toLowerCase() === (m[3] || m[4]).toLowerCase()) }); last = m.index + m[0].length; continue; }
    const tok = m[1] || m[2], a = acts.find((x?: any) => x.id.toLowerCase() === tok.toLowerCase()) || acts.find((x?: any) => x.name.toLowerCase() === tok.toLowerCase());
    out.push({ t: 'chip', v: tok, id: a ? a.id : null });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
  return out;
}

// Empty state: where the project stands and what to do next (every hint names the action it triggers).
export function nextSteps({ over = 0, problems = 0, critical = 0, selected = 0 }: any) {
  const out: any[] = [];
  if (!selected) out.push({ key: 'select', n: 0 });
  if (over > 0) out.push({ key: 'level', n: over });
  if (problems > 0) out.push({ key: 'problems', n: problems });
  if (critical > 0) out.push({ key: 'critical', n: critical });
  out.push({ key: 'agent', n: 0 });
  return out;
}

// ---------- Properties card rows (U04 SP-UX-04-01) ----------
const r2 = (x?: any) => Math.round(x * 100) / 100;
/** Resource cost of one activity: units x rate x working days over its resources; null when no resource of it has a rate. */
export function activityCost(project?: any, id?: any) {
  const a = project && project.activities.find((x?: any) => x.id === id);
  if (!a) return null;
  let total = 0, rated = false;
  for (const [rid, q] of (Object.entries(a.req || {}) as [string, any][])) { const r = (project.resources || []).find((x?: any) => x.id === rid); if (r && r.rate) { rated = true; total += q * r.rate * (a.dur || 0); } }
  return rated ? r2(total) : null;
}
/** { now, was } for the Cost row: `was` is the value before the last edit (prev = the undo snapshot's project), null when unchanged. */
export function costRow(project?: any, prev?: any, id?: any) {
  const now = activityCost(project, id);
  if (now === null) return null;
  const was = prev ? activityCost(prev, id) : null;
  return { now, was: was !== null && was !== now ? was : null };
}
/** 'SNET 29-Jul-24 · FNLT 02-Aug-24' ('ALAP' has no date). */
export function constraintLine(a?: any, fmtDay?: any) {
  return [a && a.cstr, a && a.cstr2].filter(Boolean).map((c?: any) => (c.day == null ? c.type : c.type + ' ' + fmtDay(c.day))).join(' \u00b7 ');
}

// ---------- notes: '#' offers activities, '@' people (U04 SP-UX-04-04) ----------
export const initialsOf = (name?: any) => {
  const n = String(name || '').trim();
  if (!n) return '?';
  if (n === 'local') return 'ME';
  const w = n.split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : n.slice(0, 2)).toUpperCase();
};
/** The picker for the word being typed at `caret`: { trigger, query, from, items } or null. `@` never fires inside an address (a@b.com). */
export function suggest(text?: any, caret?: any, project?: any, people: any = []) {
  const s = String(text || '').slice(0, caret), m = /(^|[\s(])([#@])([^\s"#@]*)$/.exec(s);
  if (!m) return null;
  const trigger = m[2], query = m[3], q = query.toLowerCase(), from = s.length - query.length - 1;
  const items = trigger === '#'
    ? ((project && project.activities) || []).filter((a?: any) => !q || a.id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)).slice(0, 8).map((a?: any) => ({ kind: 'act', id: a.id, label: a.name }))
    : people.filter((p?: any) => !q || p.toLowerCase().includes(q)).slice(0, 8).map((p?: any) => ({ kind: 'person', id: p, label: p }));
  return { trigger, query, from, items };
}
/** Put the picked item in place of the typed word: #A12 or @"Full Name", then a space. */
export function applySuggestion(text?: any, sug?: any, item?: any) {
  const s = String(text || ''), tail = s.slice(sug.from + 1 + sug.query.length);
  const token = sug.trigger + (item.kind === 'act' ? (/^[A-Za-z0-9_.-]+$/.test(item.id) ? item.id : '"' + item.id + '"') : '"' + item.id + '"');
  const out = s.slice(0, sug.from) + token + ' ' + tail.replace(/^\s/, '');
  return { text: out, caret: sug.from + token.length + 1 };
}

// ---------- Tags and Expectations tabs (PlanLab GNT-013) ----------
const DAY = 86400000;
/** 'YYYY-MM-DD' of a real day -> UTC ms, anything else -> null. */
export const utcOf = (iso?: any) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')), t = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  return m && new Date(t).toISOString().slice(0, 10) === m[0] ? t : null;
};
/** One activity in every saved tag of the open schedule (F05 Save as tag), newest first. tags: [{ id, name, at, by, act }], act = { dur, start, finish }
 *  of the activity in the tag's own CPM (dates in UTC ms), null when the tag does not hold it; now = the same three values of the schedule on screen.
 *  Differences are screen minus tag (duration in working days, dates in calendar days): positive = longer / later than when the tag was saved. */
export function tagRows(tags?: any, now?: any) {
  const d = (k?: any, t?: any, div?: any) => (t.act && now ? Math.round((now[k] - t.act[k]) / div) : null);
  return (tags || []).slice().sort((x?: any, y?: any) => y.at - x.at).map((t?: any) => ({ id: t.id, name: t.name, at: t.at, by: t.by || '', act: t.act || null, dDur: d('dur', t, 1), dStart: d('start', t, DAY), dFinish: d('finish', t, DAY) }));
}
// Expectations: project.ext.U04.expect = { <activityId>: { start, finish: 'YYYY-MM-DD', note } }. Shown and compared only: the CPM never reads them.
export const expectOf = (ext?: any, id?: any) => (ext && ext.expect && ext.expect[id]) || {};
/** field 'start' | 'finish' | 'note'; '' clears it. -> { ok: true, ext, same } | { ok: false, error: 'date' | 'order' | 'name_long' | 'field' }. */
export function setExpect(ext?: any, id?: any, field?: any, raw?: any) {
  const v = String(raw == null ? '' : raw).trim(), cur = (ext && ext.expect) || {}, one = { ...(cur[id] || {}) };
  if (field !== 'start' && field !== 'finish' && field !== 'note') return { ok: false, error: 'field' };
  if (field === 'note' ? v.length > MAX_NAME : v && utcOf(v) == null) return { ok: false, error: field === 'note' ? 'name_long' : 'date' };
  const same = v === (one[field] || '');
  if (v) one[field] = v; else delete one[field];
  if (one.start && one.finish && one.finish < one.start) return { ok: false, error: 'order' };
  const expect = { ...cur };
  if (Object.keys(one).length) expect[id] = one; else delete expect[id];
  return { ok: true, same, ext: { ...(ext || {}), expect } };
}
/** Unit word of the bottom panel's tables, strip and report as the mock draws it: "d" everywhere, except on a Spider project, which keeps its own unit. */
export const bpUnit = (app?: any, own?: any) => (app.calcProfile && app.calcProfile() === 'spider' ? own : 'd');
/** Expected against scheduled (now = { start, finish } in UTC ms): days = scheduled minus expected in calendar days, positive = later than expected. */
export function expectRows(exp?: any, now?: any) {
  return ['start', 'finish'].map((k?: any) => { const want = utcOf(exp && exp[k]); return { k, want: (exp && exp[k]) || '', have: now ? now[k] : null, days: want == null || !now ? null : Math.round((now[k] - want) / DAY) }; });
}
/** The calendar's name as the dock's mock words it: the app's built-in Mon-Fri calendar is "5-day work week", the built-in every-day one "7-day".
 *  Decided by the real working days; any other calendar (an imported, a shift, a 24 h one) keeps its own name. */
export function calName(cal?: any) {
  if (!cal) return '';
  const w = Array.isArray(cal.week) ? cal.week.map((x?: any) => (x ? 1 : 0)).join('') : '';
  if (cal.name === '5-day week' && w === '1111100') return '5-day work week';
  if ((cal.name === '24/7' || cal.name === 'Continuous') && w === '1111111') return '7-day';
  return cal.name || cal.id || '';
}
