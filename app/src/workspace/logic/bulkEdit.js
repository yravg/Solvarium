// F26 bulk editing: search and replace with scope, group properties with "mixed" values, fill / propagate / distribute / drag-fill series,
// clipboard (rows with internal links, TSV text from Excel), new row / delete rows (bridging successor links) / new phase. Pure functions over
// the day-grid project: each returns an edited copy, so a window commits the whole operation with ONE api.commit (one undo step).
// Editing rules are the property dialog's (activityProps.applyProps through tableEngine.editCell): no bulk path can store what F01 refuses.
import { applyProps, propsOf } from './activityProps.js';
import { cloneProject, cloneAct, defaultNewActivity, nextActivityId } from './projectEdit.js';
import { catalog, editCell, editText, rowsOf } from './tableEngine.js';
import { extOf, setUserValue, changeApply } from './userFields.js';
import { applyStructural } from '../../agent/agent.js';

/** A typed selection: "A4..A9, A12" or "A4-A9" (ranges in project order) -> ids in project order; unknown ids are reported. */
export function parseIds(text, project) {
  const order = project.activities.map(a => a.id), pos = new Map(order.map((id, i) => [id, i])), out = new Set(), unknown = [];
  for (const part of String(text || '').split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(.+?)(?:\.\.|–|-(?=[^-]*$))(.+)$/.exec(part);
    if (m && pos.has(m[1]) && pos.has(m[2])) { const [a, b] = [pos.get(m[1]), pos.get(m[2])].sort((x, y) => x - y); for (let i = a; i <= b; i++) out.add(order[i]); }
    else if (pos.has(part)) out.add(part); else unknown.push(part);
  }
  return { ids: order.filter(id => out.has(id)), unknown };
}

// ------------------------------------------------------------------ search and replace (SP-17-36, SP-AA-07)
/** The text fields search / replace may change: name, short name, notes, activity code (soft code) and text user fields. Ids, durations, logic: never. */
export function textFields(project) {
  const out = [{ key: 'name', label: 'Name' }, { key: 'shortName', label: 'Short name' }, { key: 'notes', label: 'Notes' }, { key: 'codes', label: 'Activity code' }];
  for (const d of extOf(project).fields) if (d.type === 'text' && !d.byFormula) out.push({ key: 'uf.' + d.code, label: d.name });
  return out;
}
const getText = (project, a, key) => (key === 'codes' ? ((a.codes || [])[1] || (a.codes || [])[0] || '') : key.startsWith('uf.') ? String((extOf(project).values[a.id] || {})[key.slice(3)] ?? '') : String(a[key] ?? ''));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function pattern(find, o) {
  const body = esc(find), flags = o.matchCase ? 'g' : 'gi';
  if (o.whole === 'cell') return new RegExp('^' + body + '$', flags);
  if (o.whole === 'word') return new RegExp('(?<![A-Za-z0-9_])' + body + '(?![A-Za-z0-9_])', flags);
  return new RegExp(body, flags);
}
const sub = (text, o) => text.replace(pattern(o.find, o), o.replace == null ? '' : o.replace.replace(/\$/g, '$$$$'));
/**
 * Every match: opts = { find, replace, scope: 'column' | 'table' | 'project', field (the column for 'column'), ids (the table's rows for
 * 'column' / 'table'), matchCase, whole: 'none' | 'cell' | 'word' }. -> [{ id, field, before, after, count }]
 */
export function searchMatches(project, opts) {
  if (!opts.find) return [];
  const fields = opts.scope === 'column' ? textFields(project).filter(f => f.key === opts.field) : textFields(project);
  const want = opts.scope === 'project' || !opts.ids ? null : new Set(opts.ids), out = [];
  for (const a of project.activities) {
    if (want && !want.has(a.id)) continue;
    for (const f of fields) {
      const before = getText(project, a, f.key); if (!before) continue;
      const re = pattern(opts.find, opts), m = before.match(re);
      if (!m) continue;
      out.push({ id: a.id, field: f.key, label: f.label, before, after: sub(before, opts), count: m.length });
    }
  }
  return out;
}
/**
 * Search / replace and change values in ONE column of any table view (W-52): the cells of `ids` (null = every row) whose edit text matches `opts`
 * (find, replace, matchCase, whole 'cell' | 'word' | 'none'). Change values = whole 'cell'. Blank cells never match. -> [{ id, before, after }]
 */
export function columnMatches(view, project, key, ids, opts, ctx = {}) {
  const f = catalog(view, project, ctx).find(x => x.key === key);
  if (!f || !f.editable || !opts.find) return [];
  const want = ids ? new Set(ids) : null, out = [];
  for (const r of rowsOf(view, project, ctx)) {
    if (want && !want.has(r.id)) continue;
    const before = editText(f, r, project, ctx);
    if (before && pattern(opts.find, opts).test(before)) out.push({ id: r.id, before, after: sub(before, opts) });
  }
  return out;
}
/** Write the matches of columnMatches through the cell editor (its rules apply; a refused cell is reported and keeps its value). */
export function replaceColumn(view, project, key, ids, opts, ctx = {}) {
  const f = catalog(view, project, ctx).find(x => x.key === key);
  if (!f || !f.editable) return { project, changed: 0, errors: [(f ? f.name : key) + ' is computed: it cannot be changed'] };
  const ms = columnMatches(view, project, key, ids, opts, ctx);
  // Change values (whole cell) on a user field is SP-12-08: it honours the field's flag and, on an enum, retires the old option and adds the new one (changeApply), as the F49 tab does.
  if (view === 'activities' && f.uf && opts.whole === 'cell') {
    if (f.uf.changeInTables === false) return { project, changed: 0, errors: [f.name + ' is not open to Change values in tables'] };
    if (f.uf.type === 'enum') {
      const pairs = new Map(); for (const m of ms) { const k = m.before + '\u0000' + m.after; if (!pairs.has(k)) pairs.set(k, { m, ids: [] }); pairs.get(k).ids.push(m.id); }
      let p = project; for (const { m, ids } of pairs.values()) p = changeApply(p, f.uf.code, m.before, m.after, ids); // one call per from/to pair so the old option retires once nothing holds it
      return { project: p, changed: ms.length, errors: [] };
    }
  }
  return editAll(view, project, ms.map(c => [c.id, key, c.after]), ctx);
}
/** Replace the given matches (all of them, or one for Replace). Returns { project, changed, errors }. */
export function replaceMatches(project, matches) {
  let p = cloneProject(project); const errors = [];
  for (const m of matches) {
    const a = p.activities.find(x => x.id === m.id); if (!a) continue;
    if (m.field === 'name' && !m.after.trim()) { errors.push(m.id + ': a name cannot be empty'); continue; }
    if (m.field === 'codes') { const c = a.codes || []; a.codes = c.length > 1 ? [c[0], m.after] : [m.after]; }
    else if (m.field.startsWith('uf.')) p = setUserValue(p, m.id, m.field.slice(3), m.after);
    else if (m.after) a[m.field] = m.after; else delete a[m.field];
  }
  return { project: p, changed: matches.length - errors.length, errors };
}

// ------------------------------------------------------------------ group properties (SP-11-10, SP-17-06)
export const GROUP_FIELDS = ['dur', 'cal', 'priority', 'alap', 'dph', 'volUnit', 'wbs', 'color', 'shortName', 'notes', 'snet', 'fnlt'];
/** For N activities: each field's common value or mixed (the dialog shows a "mixed" placeholder). */
export function groupValues(project, ids, ctx = {}) {
  const forms = ids.map(id => propsOf(project, id, ctx)).filter(Boolean), out = {};
  for (const k of GROUP_FIELDS) { const vals = [...new Set(forms.map(f => String(f[k])))]; out[k] = { value: vals.length === 1 ? forms[0][k] : '', mixed: vals.length > 1 }; }
  for (const r of project.resources || []) { const vals = [...new Set(forms.map(f => String(f.req[r.id])))]; out['req.' + r.id] = { value: vals.length === 1 ? forms[0].req[r.id] : '', mixed: vals.length > 1 }; }
  return out;
}
/** Write only the edited fields to every selected activity. -> { project, rows: [{ id, before, after }], errors } (rows = the preview). */
export function applyGroup(project, ids, edits, ctx = {}) {
  let p = project; const rows = [], errors = [];
  for (const id of ids) {
    const f = propsOf(p, id, ctx); if (!f) continue;
    const next = { ...f, req: { ...f.req } };
    for (const [k, v] of Object.entries(edits)) { if (k.startsWith('req.')) next.req[k.slice(4)] = v; else next[k] = v; }
    const r = applyProps(p, id, next, ctx);
    if (r.errors.length) { errors.push(id + ': ' + r.errors[0].msg); continue; }
    if (!r.changed.length) continue;
    const show = (form) => Object.keys(edits).map(k => (k.startsWith('req.') ? form.req[k.slice(4)] : form[k])).join(' · ');
    rows.push({ id, before: show(f), after: show(next) });
    p = r.project;
  }
  return { project: errors.length ? project : p, rows, errors };
}

// ------------------------------------------------------------------ fill, propagate, distribute, drag-fill (SP-17-35)
const editAll = (view, project, cells, ctx) => {
  let p = project; const errors = []; let n = 0;
  for (const [id, key, text] of cells) { const r = editCell(view, p, id, key, text, ctx); if (r.error) errors.push(id + ': ' + r.error); else { p = r.project; n++; } }
  return { project: p, changed: n, errors };
};
/** Fill selection with one value (Ctrl+D). */
export const fill = (view, project, ids, key, value, ctx = {}) => editAll(view, project, ids.map(id => [id, key, value]), ctx);
/** Propagate downward: the first selected row's value to the others. */
export function propagateDown(view, project, ids, key, ctx = {}) {
  if (!ids.length) return { project, changed: 0, errors: [] };
  const f = catalog(view, project, ctx).find(x => x.key === key), first = rowsOf(view, project, ctx).find(r => r.id === ids[0]) || { id: ids[0] };
  return fill(view, project, ids.slice(1), key, editText(f, first, project, ctx), ctx);
}
/** Distribute a total over the selected rows (Alt+D): equal shares; whole-number fields use largest remainders so the parts add up exactly. */
export function distribute(view, project, ids, key, total, ctx = {}) {
  const t = Number(total); if (!Number.isFinite(t) || !ids.length) return { project, changed: 0, errors: ['Total must be a number'] };
  const f = catalog(view, project, ctx).find(x => x.key === key);
  const whole = f && (f.type === 'duration' || f.res || f.key === 'priority');
  let parts;
  if (whole) { const base = Math.floor(t / ids.length), left = Math.round(t - base * ids.length); parts = ids.map((_, i) => base + (i < left ? 1 : 0)); }
  else parts = ids.map(() => Math.round(t / ids.length * 1e6) / 1e6);
  return editAll(view, project, ids.map((id, i) => [id, key, String(parts[i])]), ctx);
}
/** The drag-fill series: numbers continue their step, text with a trailing number counts on, anything else repeats (mode 'repeat' forces it). */
export function series(seeds, n, mode = 'increment') {
  const s = seeds.map(x => String(x ?? ''));
  if (!s.length) return [];
  const num = s.map(x => (x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : null));
  if (mode === 'increment' && num.every(v => v != null)) {
    const step = num.length > 1 ? num[num.length - 1] - num[num.length - 2] : 1;
    return Array.from({ length: n }, (_, i) => String(Math.round((num[num.length - 1] + step * (i + 1)) * 1e6) / 1e6));
  }
  const tail = s.map(x => /^(.*?)(\d+)$/.exec(x));
  if (mode === 'increment' && tail.every(m => m && m[1] === tail[0][1])) {
    const vals = tail.map(m => +m[2]), step = vals.length > 1 ? vals[vals.length - 1] - vals[vals.length - 2] : 1, w = tail[tail.length - 1][2].length;
    return Array.from({ length: n }, (_, i) => tail[0][1] + String(vals[vals.length - 1] + step * (i + 1)).padStart(w, '0'));
  }
  return Array.from({ length: n }, (_, i) => s[i % s.length]);
}
export function dragFill(view, project, ids, key, seedCount, mode, ctx = {}) {
  const f = catalog(view, project, ctx).find(x => x.key === key), byId = new Map(rowsOf(view, project, ctx).map(r => [r.id, r]));
  const seeds = ids.slice(0, seedCount).map(id => editText(f, byId.get(id) || { id }, project, ctx));
  const vals = series(seeds, ids.length - seedCount, mode);
  return editAll(view, project, ids.slice(seedCount).map((id, i) => [id, key, vals[i]]), ctx);
}

// ------------------------------------------------------------------ clipboard (SP-17-42)
/** Copy rows: the activities and the links between them (links to rows outside the copy are not copied). */
export function copyRows(project, ids) {
  const set = new Set(ids), acts = project.activities.filter(a => set.has(a.id)).map(a => cloneAct(a));
  for (const a of acts) a.preds = a.preds.filter(l => set.has(l.id));
  return { kind: 'schedmate.rows', acts, values: Object.fromEntries(ids.map(id => [id, (extOf(project).values[id] || null)]).filter(([, v]) => v)) };
}
/** Cut (Ctrl+X, SP-17-42): the copy payload plus the project without those rows (successors bridged like Del). One commit, one undo step. */
export function cutRows(project, ids) {
  const payload = copyRows(project, ids), r = deleteRows(project, ids);
  return { payload, project: r.project, bridged: r.bridged };
}
/** TSV of rows for the system clipboard (Excel): the given field keys, header line first. */
export function rowsToTsv(project, ids, keys, ctx = {}) {
  const fields = catalog('activities', project, ctx), cols = keys.map(k => fields.find(f => f.key === k)).filter(Boolean);
  const lines = [cols.map(f => f.name).join('\t')];
  for (const id of ids) { const a = project.activities.find(x => x.id === id); if (a) lines.push(cols.map(f => editText(f, a, project, ctx).replace(/[\t\n]/g, ' ')).join('\t')); }
  return lines.join('\n');
}
/**
 * Paste copied rows after `afterId` with new ids of the project's pattern; links between pasted rows are kept (renamed), others dropped.
 * sameLevel (Ctrl+D): the pasted rows take the anchor row's phase. -> { project, ids, map }
 * recode (Spider "Change activity and phase codes"): { prefix, postfix, volK, durK, fromN, repl } - codes get the prefix / postfix, from the Nth symbol `repl` overwrites
 * that many characters, volume and duration are multiplied (a working duration stays at least 1, a milestone stays 0). A code that is already used or repeats: { error: 'dup' }, nothing changes.
 */
export function pasteRows(project, payload, afterId, opts = {}) {
  const p = cloneProject(project), map = new Map(), taken = [], rc = opts.recode;
  const recoded = (id) => { const n = Math.max(0, Math.floor(+rc.fromN || 0)), r = String(rc.repl || ''); const b = n > 0 && r ? id.slice(0, n - 1) + r + id.slice(n - 1 + r.length) : id; return String(rc.prefix || '') + b + String(rc.postfix || ''); };
  const used = new Set(project.activities.map(a => a.id));
  for (const a of payload.acts) {
    const id = rc ? recoded(a.id) : nextActivityId(project, taken);
    if (rc && (used.has(id) || taken.includes(id))) return { project, ids: [], map, error: 'dup' };
    taken.push(id); map.set(a.id, id);
  }
  const anchor = project.activities.find(a => a.id === afterId);
  const neu = payload.acts.map(a => ({ ...cloneAct(a), id: map.get(a.id), name: a.name + ' (copy)', preds: a.preds.filter(l => map.has(l.id)).map(l => ({ ...l, id: map.get(l.id) })), ...(opts.sameLevel && anchor ? { wbs: anchor.wbs } : {}) }));
  if (rc) for (const a of neu) { const k = +rc.durK, v = +rc.volK; if (k > 0 && a.dur > 0) a.dur = Math.max(1, Math.round(a.dur * k)); if (v > 0 && a.volume) a.volume = a.volume * v; }
  for (const a of neu) { delete a.status; delete a.actStart; delete a.actFinish; delete a.remain; }
  const idx = afterId ? p.activities.findIndex(a => a.id === afterId) : p.activities.length - 1;
  p.activities.splice(idx + 1, 0, ...neu);
  let out = p;
  for (const [old, id] of map) { const v = (payload.values || {})[old]; if (v) for (const [code, raw] of Object.entries(v)) out = setUserValue(out, id, code, raw); }
  return { project: out, ids: neu.map(a => a.id), map };
}
/** Paste text from Excel (tab / newline separated) into the cells from (rowIds[0], keys[0]) down and right; protected cells are skipped and counted. */
export function pasteText(view, project, rowIds, keys, text, ctx = {}) {
  const lines = String(text || '').replace(/\r/g, '').split('\n'); if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const fields = catalog(view, project, ctx);
  let p = project, filled = 0, skipped = 0; const errors = [];
  lines.forEach((line, i) => {
    const id = rowIds[i]; if (!id) { skipped += line.split('\t').length; return; }
    line.split('\t').forEach((cell, j) => {
      const f = fields.find(x => x.key === keys[j]);
      if (!f || !f.editable) { skipped++; return; }
      const r = editCell(view, p, id, f.key, cell, ctx);
      if (r.error) errors.push(id + ' ' + f.name + ': ' + r.error); else { p = r.project; filled++; }
    });
  });
  return { project: p, filled, skipped, errors };
}

// ------------------------------------------------------------------ rows and phases (SP-17-43)
/** Ins: a default new activity (5 wd, ASAP, next id) after `afterId`, in its phase. */
export function insertRow(project, afterId, opts = {}) {
  const p = cloneProject(project), anchor = project.activities.find(a => a.id === afterId);
  const a = defaultNewActivity(project, { wbs: opts.wbs !== undefined ? opts.wbs : anchor ? anchor.wbs : undefined });
  const idx = afterId ? p.activities.findIndex(x => x.id === afterId) : p.activities.length - 1;
  p.activities.splice(idx + 1, 0, a);
  return { project: p, id: a.id };
}
/** Insert > same level (help 141-147): a new activity at the level of the anchor's phase, i.e. in the phase one level up, after the last row of the anchor's phase. A top-level anchor has no phase above: refused. */
export function insertAtPhaseLevel(project, afterId) {
  const anchor = project.activities.find(a => a.id === afterId), parts = anchor && anchor.wbs ? anchor.wbs.split(' / ') : [];
  if (parts.length < 2) return { error: 'top' };
  const mine = (a) => (a.wbs || '') === anchor.wbs || String(a.wbs || '').startsWith(anchor.wbs + ' / ');
  const last = [...project.activities].reverse().find(mine);
  return insertRow(project, last.id, { wbs: parts.slice(0, -1).join(' / ') });
}
/** Del: remove rows; every successor is bridged to the removed activity's predecessors (the agent's remove rule), user-field values go too. */
export function deleteRows(project, ids) {
  let p = project; const bridged = [];
  for (const id of ids) {
    const a = p.activities.find(x => x.id === id); if (!a) continue;
    const succ = p.activities.filter(x => (x.preds || []).some(l => l.id === id)).map(x => x.id);
    p = applyStructural(p, { type: 'remove', id });
    bridged.push({ id, was: (a.preds || []).map(l => l.id), succ });
  }
  const ext = extOf(p);
  if (ids.some(id => ext.values[id])) { const values = { ...ext.values }; for (const id of ids) delete values[id]; p = { ...p, ext: { ...(p.ext || {}), F49: { ...ext, values } } }; }
  return { project: p, bridged };
}
/** Alt+Ins new phase at the same level, Ctrl+Alt+Ins one level below. On the day grid a phase is a WBS path, so the phase starts with one new activity. */
export function newPhase(project, afterId, mode = 'same', name) {
  const anchor = project.activities.find(a => a.id === afterId);
  const parts = anchor && anchor.wbs ? anchor.wbs.split(' / ') : [];
  const parent = mode === 'below' ? parts : parts.slice(0, -1);
  const used = new Set(project.activities.map(a => a.wbs).filter(Boolean));
  let label = name || 'New phase', k = 2;
  while (used.has([...parent, label].join(' / '))) label = (name || 'New phase') + ' ' + (k++);
  const wbs = [...parent, label].join(' / ');
  const lastInAnchorPhase = anchor ? [...project.activities].reverse().find(a => (a.wbs || '') === (anchor.wbs || '') || String(a.wbs || '').startsWith((anchor.wbs || '') + ' / ')) : null;
  return { ...insertRow(project, mode === 'below' ? afterId : (lastInAnchorPhase || anchor || {}).id, { wbs }), wbs };
}
