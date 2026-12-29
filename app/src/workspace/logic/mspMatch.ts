// I-04 (IMP-002): re-import of an MS Project XML file into the open schedule.
//   matchPlan(cur, file, key, ids)   which file task is which open activity: by Activity ID, by MSP UID or by name + WBS
//   applyMatch(A, cur, plan, opts)   the analysed import A with the matched ids, the UID field, the WBS code set and the kept activities
// Pure; the F16 window shows the plan before anything is written. The plan never edits the open project.
// ASSUMED (Spider's F12 MSP import layout is undocumented, the mock is the proposal): key "Activity ID" is today's behaviour (no renumbering,
// the file replaces the schedule); the key "UID" or "name" renumbers the file's activities to the matched open ids and keeps the open
// activities the file no longer has, flagged in the user field MSP_STATUS; the UID is stored in a text user field (F49) named MSP_UID;
// the WBS code set is an activity code type of the kept import data (ext.F16) filled from the summary-task path of each activity.
import { keptCounts } from '../../agent/agent.ts';

export const UID_FIELD = 'MSP_UID', ABSENT_FIELD = 'MSP_STATUS', NEW_SET = 'WBS-MSP';
const norm = (s?: any) => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
const segs = (a?: any) => String(a.wbs || '').split(' / ').map((s?: any) => s.trim()).filter(Boolean);

/** UIDs of the open schedule: the ones kept by an MSP import (ext.F16.uids) and the ones stored in the user field MSP_UID */
export function openUids(project?: any, field = UID_FIELD) {
  const out = { ...((project.ext && project.ext.F16 && project.ext.F16.uids) || {}) };
  const v = project.ext && project.ext.F49 && project.ext.F49.values;
  if (v) for (const [id, row] of (Object.entries(v) as [string, any][])) if (row[field] != null && row[field] !== '') out[id] = String(row[field]);
  return out;
}
const keyOf = (key?: any, a?: any, uids?: any) => key === 'id' ? a.id : key === 'uid' ? (uids[a.id] == null ? null : String(uids[a.id])) : norm(a.name) + '|' + norm(a.wbs);

/**
 * cur = the open project, file = the analysed file's project, fileUids = { activityId: UID } of the file.
 * Rows: one per file activity { act, uid, wbs, name, state: 'matched' | 'new' | 'conflict', target, reason, curName }.
 * counts: matched (incl. the ones with a different name), new, absent (open activities the file has not), conflicts.
 * Conflict reasons (row.reason, counted in conflicts): 'name' (matched, names differ), 'dup-file' / 'dup-open' (the key is not unique; state 'conflict', the task is
 * imported as new), 'id' (a new task's id is taken by a kept activity: it gets a free suffix, state stays 'new').
 */
export function matchPlan(cur?: any, file?: any, key?: any, fileUids: any = {}) {
  const curUids = openUids(cur), idx = new Map<any, any>(), seenFile = new Map<any, any>();
  for (const a of cur.activities) { const k = keyOf(key, a, curUids); if (k == null || k === '') continue; (idx.get(k) || idx.set(k, []).get(k)).push(a); }
  const rows: any[] = [], used = new Set<any>(), byId = new Map(cur.activities.map((a?: any) => [a.id, a]));
  for (const a of file.activities) {
    const k = keyOf(key, a, fileUids), base = { act: a.id, uid: fileUids[a.id] == null ? '' : String(fileUids[a.id]), wbs: a.wbs || '', name: a.name, target: a.id, reason: '', curName: '' };
    let hits = k == null || k === '' ? [] : idx.get(k) || [];
    if (key === 'uid' && (k == null || k === '')) { const h = byId.get(a.id); hits = h && !used.has((h as any).id) ? [h] : []; } // I-04: a task without a UID matches by Activity ID
    if (k != null && k !== '') seenFile.set(k, (seenFile.get(k) || 0) + 1);
    if (!hits.length) rows.push({ ...base, state: 'new' });
    else if (hits.length > 1) rows.push({ ...base, state: 'conflict', reason: 'dup-open' });
    else if (seenFile.get(k) > 1) rows.push({ ...base, state: 'conflict', reason: 'dup-file' });
    else { const h = hits[0]; used.add(h.id); rows.push({ ...base, state: 'matched', target: h.id, curName: h.name, reason: norm(h.name) !== norm(a.name) ? 'name' : '' }); }
  }
  // a new task keeps its own id unless a kept (absent) open activity already has it: then it gets a free suffix
  const keep = key === 'id' ? new Set<any>() : new Set(cur.activities.filter((a?: any) => !used.has(a.id)).map((a?: any) => a.id));
  const taken = new Set([...rows.filter((r?: any) => r.state === 'matched').map((r?: any) => r.target), ...keep]);
  for (const r of rows) {
    if (r.state === 'matched') continue;
    if (taken.has(r.target)) { let n = 2; while (taken.has(r.act + '~' + n)) n++; r.target = r.act + '~' + n; if (!r.reason) r.reason = 'id'; }
    taken.add(r.target);
  }
  const absent = cur.activities.filter((a?: any) => !used.has(a.id)).map((a?: any) => a.id);
  const conflicts = rows.filter((r?: any) => r.reason).length;
  return { key, rows, absent, counts: { matched: rows.filter((r?: any) => r.state === 'matched').length, new: rows.filter((r?: any) => r.state === 'new').length, absent: absent.length, conflicts, rows: rows.length } };
}

/** the code value of an activity's summary-task path: the first `levels` segments (0 = all), joined with `sep`; a dotted code that already holds its parent's code is not joined */
export function wbsCode(a?: any, levels?: any, sep?: any) {
  let s = segs(a); if (levels > 0) s = s.slice(0, levels);
  if (!s.length) return '';
  return s.every((x?: any, i?: any) => i === 0 || x.startsWith(s[i - 1])) ? s[s.length - 1] : s.join(sep == null ? '.' : sep);
}
/** the names of the summary-task path (the first `levels` levels, 0 = all), from the project's path -> name map, for the preview breadcrumb */
export function wbsPath(a?: any, names?: any, levels?: any) {
  let s = segs(a); if (levels > 0) s = s.slice(0, levels);
  return s.map((_?: any, i?: any) => (names || {})[s.slice(0, i + 1).join(' / ')]).filter(Boolean);
}
export const wbsDepth = (activities?: any) => activities.reduce((m?: any, a?: any) => Math.max(m, segs(a).length), 0);

const textField = (code?: any, name?: any) => ({ code, name, type: 'text', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, changeInTables: false });

/**
 * opts: { keepNames, uid: { on, code }, wbs: { on, set, sep, levels } }. Returns { A, plan } with A.project renumbered and merged; A itself is not changed.
 * Key 'id' only adds the UID field and the WBS code set; the other keys also renumber and keep the absent activities.
 */
export function applyMatch(A?: any, cur?: any, plan?: any, opts: any = {}) {
  const file = A.project, fileUids = (A.userData && A.userData.uids) || {}, renumber = plan.key !== 'id';
  const to = new Map(plan.rows.map((r?: any) => [r.act, renumber || r.state !== 'matched' ? r.target : r.act]));
  const mapId = (id?: any) => (to.has(id) ? to.get(id) : id);
  const byAct = new Map(plan.rows.map((r?: any) => [r.act, r]));
  const acts = file.activities.map((a?: any) => {
    const r = byAct.get(a.id), keepName = opts.keepNames && r && (r as any).state === 'matched' && (r as any).curName;
    return { ...a, id: mapId(a.id), name: keepName ? (r as any).curName : a.name, preds: (a.preds || []).map((l?: any) => ({ ...l, id: mapId(l.id) })), req: { ...a.req } };
  });
  const remapKeys = (m?: any) => (m ? Object.fromEntries((Object.entries(m) as [string, any][]).map(([k, v]: any) => [mapId(k), v])) : m);
  let ext = { ...(file.ext || {}) };
  if (ext.F49) ext.F49 = { ...ext.F49, values: remapKeys(ext.F49.values) };
  let f16 = ext.F16 ? { ...ext.F16, uids: remapKeys(ext.F16.uids), codes: remapKeys(ext.F16.codes), values: remapKeys(ext.F16.values), ...(ext.F16.risks ? { risks: ext.F16.risks.map((x?: any) => ({ ...x, acts: (x.acts || []).map(mapId) })) } : {}) } : null;
  const uids: Record<string, any> = {}; for (const [id, u] of (Object.entries(fileUids) as [string, any][])) uids[mapId(id)] = u;
  const firstBy = (list?: any, key?: any) => { const m = new Map<any, any>(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, x); } return m; };   // one pass, not a find() per activity
  const curById = firstBy(cur.activities, (x?: any) => x.id);

  if (renumber) { // the open activities the file does not have stay, flagged
    const ids = new Set(acts.map((a?: any) => a.id)), calOk = (c?: any) => file.calendars && file.calendars[c], rOk = new Set((file.resources || []).map((r?: any) => r.id));
    const cu = openUids(cur);
    const f49 = ext.F49 ? { ...ext.F49, fields: [...ext.F49.fields], values: { ...ext.F49.values } } : { fields: [], values: {}, renames: {} };
    if (!f49.fields.some((f?: any) => f.code === ABSENT_FIELD)) f49.fields.push(textField(ABSENT_FIELD, 'MSP status'));
    const kept = new Set<any>();
    for (const id of plan.absent) {
      const o = curById.get(id); if (!o || ids.has(id)) continue;
      acts.push({ ...o, preds: [], req: Object.fromEntries((Object.entries(o.req || {}) as [string, any][]).filter(([k]: any) => rOk.has(k))), cal: calOk(o.cal) ? o.cal : file.defaultCal });
      ids.add(id); kept.add(id);
      f49.values[id] = { ...(f49.values[id] || {}), ...((cur.ext && cur.ext.F49 && cur.ext.F49.values && cur.ext.F49.values[id]) || {}), [ABSENT_FIELD]: 'not in file' };
      if (cu[id] != null) uids[id] = cu[id];
    }
    for (const a of acts) { const o = kept.has(a.id) ? curById.get(a.id) : null; if (o) a.preds = (o.preds || []).filter((l?: any) => ids.has(l.id)).map((l?: any) => ({ ...l })); }
    ext.F49 = f49;
  }
  if (opts.uid && opts.uid.on) {
    const code = opts.uid.code || UID_FIELD, f49 = ext.F49 ? { ...ext.F49, fields: [...ext.F49.fields], values: { ...ext.F49.values } } : { fields: [], values: {}, renames: {} };
    if (!f49.fields.some((f?: any) => f.code === code)) f49.fields.push(textField(code, code === UID_FIELD ? 'MSP UID' : code));
    for (const [id, u] of (Object.entries(uids) as [string, any][])) f49.values[id] = { ...(f49.values[id] || {}), [code]: String(u) };
    ext.F49 = f49;
  }
  if (opts.wbs && opts.wbs.on) {
    const set = (opts.wbs.set || NEW_SET).trim() || NEW_SET, k = f16 || { v: 1, source: 'MSP', userFields: [], values: {}, codeTypes: [], codes: {}, uids: {}, counts: {} };
    const codes = { ...k.codes }, vals = new Set<any>();
    const srcByTarget = firstBy(file.activities, (x?: any) => mapId(x.id));
    for (const a of acts) { const src = srcByTarget.get(a.id); if (!src) continue; const v = wbsCode(src, +opts.wbs.levels || 0, opts.wbs.sep); if (v) { codes[a.id] = { ...(codes[a.id] || {}), [set]: v }; vals.add(v); } }
    const types = (k.codeTypes || []).filter((t?: any) => t.name !== set), old = (k.codeTypes || []).find((t?: any) => t.name === set);
    f16 = keptCounts({ ...k, codes, codeTypes: [...types, { id: set, name: set, values: [...new Set([...(old ? old.values : []), ...vals])] }] });
  }
  if (f16) f16 = keptCounts({ ...f16, uids: { ...(f16.uids || {}), ...uids } });
  if (f16) ext.F16 = f16;
  // the file's own tables (parity source) no longer carry the open ids once they are renumbered, so they are not kept
  return { A: { ...A, project: { ...file, activities: acts, ext }, counts: { ...A.counts, activities: acts.length }, ...(renumber ? { xerText: '' } : {}) }, plan };
}
