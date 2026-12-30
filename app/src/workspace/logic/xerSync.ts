// G31 (ALICE I-05 / W12): re-import an analysed XER into the open schedule. Pure; the F16 card shows the plan before anything is written.
//
// Why this is not mergePlan or matchPlan: mergePlan (analysis/newschedule/merge.js) matches id then WBS+name, but a duplicate id is a
// skipped warning and an ambiguous WBS+name becomes a new row, and its changes omit dates and progress. matchPlan is one key and starts
// from the file, so it drops ext.OPT. This module uses merge's normKey and writes the preview mspMatch shows (matched / new / absent / conflict).
//
// Contract
//   canSync(project) -> bool          an open project (an empty activity list still counts)
//   syncPlan(cur, file) -> plan       rows, absent, counts. error 'no-project' | 'empty' writes nothing.
//       Match: Activity ID, then normalised WBS + name when exactly one open activity is free. A repeated file id is 'dup-file'
//       (the first row still matches). More than one open candidate is 'dup-open' and matches nothing.
//       row: { act, name, wbs, state: 'matched'|'new'|'conflict', target, reason, by: 'id'|'wbsname'|'', curName }
//   preview(cur, file) -> { state: 'no-project'|'empty'|'conflicts'|'ready', plan }
//   suggestSync(plan) -> bool     the file has rows and at least half match. Below that it is a different schedule.
//   chosenSync(choice, plan) -> bool   a tick (true/false) wins; an untouched tick uses suggestSync.
//   importRoute(syncOn, applySync, loadImport)   importNow calls applySync only when the re-import tick is on.
//   applySync(cur, file, plan, { keep }) -> project (inputs untouched)
//       From the file, on a match: name, duration, WBS, calendar, logic, and the date / progress fields below.
//       Kept from the open activity: req, alice (materials, rates), ext, codes, uf, volume, durFixed, and every project.ext bag
//       the file does not carry (OPT crew ranges, ALICE_RATES, F49 formulas and values, F59, F108, alice). F16 codes and values
//       merge per key: a file key updates, an app-only key stays. Absent activities stay, flagged in F49 XER_STATUS, unless keep is false.
//       Date / progress fields taken from the file and cleared when the file has none:
//       status, actStart, actFinish, remain, phys, pctType, p6Type, durType, expFinish, suspendDay, resumeDay,
//       tgtStart, tgtFinish, blStart, blFinish, cstr, cstr2, p6, kind.
import { normKey } from '../../analysis/newschedule/merge.ts';

export const ABSENT_FIELD = 'XER_STATUS';
const ABSENT_TEXT = 'not in file';
const idKey = (s?: any) => String(s ?? '').trim();
const wnKey = (a?: any) => { const w = normKey(a.wbs), n = normKey(a.name); return w || n ? w + '|' + n : ''; };
const CLEAR = ['status', 'actStart', 'actFinish', 'remain', 'phys', 'pctType', 'p6Type', 'durType', 'expFinish', 'suspendDay', 'resumeDay', 'tgtStart', 'tgtFinish', 'blStart', 'blFinish', 'cstr', 'cstr2', 'p6', 'kind'];

const countsOf = (rows?: any, absent?: any) => ({
  matched: rows.filter((r?: any) => r.state === 'matched').length,
  new: rows.filter((r?: any) => r.state === 'new').length,
  absent: absent.length,
  conflicts: rows.filter((r?: any) => r.state === 'conflict').length,
  rows: rows.length,
});
const blank = (error?: any, absent: any = []) => ({ error, rows: [], absent, counts: countsOf([], absent) });

export const canSync = (project?: any) => !!(project && Array.isArray(project.activities));

export function suggestSync(plan?: any) {
  const rows = plan && plan.counts && plan.counts.rows;
  if (!rows) return false;
  return plan.counts.matched >= rows / 2;
}
export const chosenSync = (choice?: any, plan?: any) => (typeof choice === 'boolean' ? choice : suggestSync(plan));
export const importRoute = (syncOn?: any, applySync?: any, loadImport?: any) => (syncOn ? applySync() : loadImport());

export function syncPlan(cur?: any, file?: any) {
  if (!canSync(cur)) return blank('no-project');
  const fileActs = (file && file.activities) || [];
  if (!fileActs.length) return blank('empty', cur.activities.map((a?: any) => a.id));
  const byId = new Map<any, any>();
  for (const a of cur.activities) { const k = idKey(a.id); if (!k) continue; const list = byId.get(k) || []; list.push(a); byId.set(k, list); }
  const byWn = new Map<any, any>();
  for (const a of cur.activities) { const k = wnKey(a); if (!k) continue; const list = byWn.get(k) || []; list.push(a); byWn.set(k, list); }
  const seen = new Map<any, any>();
  for (const a of fileActs) { const k = idKey(a.id); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
  const rows: any[] = [], used = new Set<any>(), pending: any[] = [];
  const base = (a?: any) => ({ act: idKey(a.id) || a.id, name: a.name, wbs: a.wbs || '', target: idKey(a.id) || a.id, reason: '', by: '', curName: '' });
  const seenN = new Map<any, any>();
  for (const a of fileActs) {
    const k = idKey(a.id), n = k ? (seenN.get(k) || 0) + 1 : 0;
    if (k) seenN.set(k, n);
    if (k && seen.get(k) > 1 && n > 1) { rows.push({ ...base(a), state: 'conflict', reason: 'dup-file' }); continue; }
    const hits = k ? (byId.get(k) || []) : [];
    if (hits.length > 1) { rows.push({ ...base(a), state: 'conflict', reason: 'dup-open' }); continue; }
    if (hits.length === 1 && !used.has(hits[0].id)) {
      used.add(hits[0].id);
      rows.push({ ...base(a), state: 'matched', by: 'id', target: hits[0].id, curName: hits[0].name });
      continue;
    }
    pending.push(a);
  }
  for (const a of pending) {
    const k = wnKey(a), hits = (k ? (byWn.get(k) || []) : []).filter((x?: any) => !used.has(x.id));
    if (hits.length > 1) rows.push({ ...base(a), state: 'conflict', reason: 'dup-open' });
    else if (hits.length === 1) { used.add(hits[0].id); rows.push({ ...base(a), state: 'matched', by: 'wbsname', target: hits[0].id, curName: hits[0].name }); }
    else rows.push({ ...base(a), state: 'new' });
  }
  const absent = cur.activities.filter((a?: any) => !used.has(a.id)).map((a?: any) => a.id);
  const taken = new Set([...rows.filter((r?: any) => r.state === 'matched').map((r?: any) => r.target), ...absent]);
  for (const r of rows) {
    if (r.state !== 'new') continue;
    let id = idKey(r.target) || idKey(r.act) || 'NEW';
    if (taken.has(id)) { let n = 2; while (taken.has(id + '~' + n)) n++; id = id + '~' + n; }
    r.target = id; taken.add(id);
  }
  return { rows, absent, counts: countsOf(rows, absent) };
}

export function preview(cur?: any, file?: any) {
  if (!canSync(cur)) return { state: 'no-project', plan: null };
  const plan = syncPlan(cur, file);
  if ((plan as any).error === 'empty') return { state: 'empty', plan };
  const c = plan.counts;
  if (c.rows > 0 && c.matched === 0 && c.new === 0) return { state: 'conflicts', plan };
  return { state: 'ready', plan };
}

const textField = (code?: any, name?: any) => ({ code, name, type: 'text', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, changeInTables: false });
const firstOf = (list?: any) => { const m = new Map<any, any>(); for (const a of list || []) { const k = idKey(a.id); if (k && !m.has(k)) m.set(k, a); } return m; };
const mapPreds = (preds?: any, to?: any, live?: any) => (preds || []).map((p?: any) => { const id = to.has(p.id) ? to.get(p.id) : (live.has(idKey(p.id)) ? idKey(p.id) : null); return id ? { ...p, id } : null; }).filter(Boolean);

function overlay(open?: any, f?: any, preds?: any) {
  const a = { ...open, id: open.id, preds, req: { ...(open.req || {}) } };
  if (f.name != null && f.name !== '') a.name = f.name;
  if (f.dur != null) a.dur = f.dur;
  if (f.wbs != null) a.wbs = f.wbs;
  if (f.cal) a.cal = f.cal;
  for (const k of CLEAR) { if (f[k] !== undefined) a[k] = f[k]; else delete a[k]; }
  if (open.alice || f.alice) a.alice = { ...(f.alice || {}), ...(open.alice || {}) };
  if (open.ext || f.ext) a.ext = { ...(f.ext || {}), ...(open.ext || {}) };
  if (open.uf || f.uf) a.uf = { ...(f.uf || {}), ...(open.uf || {}) };
  if (open.codes) a.codes = [...open.codes];
  return a;
}

const perAct = (openT?: any, fileT?: any) => {
  const ids = new Set([...Object.keys(openT || {}), ...Object.keys(fileT || {})]);
  const out: Record<string, any> = {};
  for (const id of ids) out[id] = { ...(openT && openT[id] || {}), ...(fileT && fileT[id] || {}) };
  return out;
};
const remap = (table?: any, to?: any) => { const out: Record<string, any> = {}; for (const [id, v] of Object.entries(table || {})) out[to.get(id) || id] = v; return out; };
function mergeF16(openF?: any, fileF?: any, to?: any) {
  const file = fileF ? { ...fileF, codes: remap(fileF.codes, to), values: remap(fileF.values, to), uids: remap(fileF.uids, to) } : null;
  if (!openF) return file;
  if (!file) return { ...openF, codes: { ...(openF.codes || {}) }, values: { ...(openF.values || {}) } };
  const names = new Set((openF.codeTypes || []).map((t?: any) => t.name));
  const codes = perAct(openF.codes, file.codes), values = perAct(openF.values, file.values);
  const sum = (m?: any) => Object.values(m).reduce((s?: any, o?: any) => s + Object.keys(o || {}).length, 0);
  return {
    ...openF, ...file, codes, values, uids: { ...(openF.uids || {}), ...(file.uids || {}) },
    codeTypes: [...(openF.codeTypes || []), ...(file.codeTypes || []).filter((t?: any) => !names.has(t.name))],
    counts: { ...((openF.counts || {})), ...((file.counts || {})), udfValues: sum(values), activityCodes: sum(codes) },
  };
}

export function applySync(cur?: any, file?: any, plan?: any, opts: any = {}) {
  if (!canSync(cur) || !plan || plan.error) return cur;
  const keep = opts.keep !== false;
  const fileBy = firstOf(file && file.activities);
  const to = new Map<any, any>();
  for (const r of plan.rows) if (r.state === 'matched' || r.state === 'new') to.set(r.act, r.target);
  const absent = new Set(plan.absent || []);
  const live = new Set([...plan.rows.filter((r?: any) => r.state === 'matched' || r.state === 'new').map((r?: any) => r.target), ...(keep ? absent : [])]);
  const matchOf = new Map(plan.rows.filter((r?: any) => r.state === 'matched').map((r?: any) => [r.target, r]));
  const acts: any[] = [];
  for (const a of cur.activities) {
    const row = matchOf.get(a.id);
    if (row) { const f = fileBy.get((row as any).act) || {}; acts.push(overlay(a, f, mapPreds(f.preds, to, live))); continue; }
    if (absent.has(a.id) && keep) acts.push({ ...a, preds: mapPreds(a.preds, to, live), req: { ...(a.req || {}) } });
  }
  for (const r of plan.rows) {
    if (r.state !== 'new') continue;
    const f = fileBy.get(r.act) || {};
    const cal = f.cal && ((cur.calendars && cur.calendars[f.cal]) || (file.calendars && file.calendars[f.cal])) ? f.cal : (cur.defaultCal || f.cal);
    acts.push({ ...f, id: r.target, preds: mapPreds(f.preds, to, live), req: { ...(f.req || {}) }, ...(cal ? { cal } : {}) });
  }
  const resBy = new Map((cur.resources || []).map((r?: any) => [r.id, r]));
  for (const r of (file && file.resources) || []) if (!resBy.has(r.id)) resBy.set(r.id, r);
  const ext = { ...(cur.ext || {}) };
  if ((cur.ext && cur.ext.F49) || keep) {
    const f49 = ext.F49 ? { ...ext.F49, fields: [...(ext.F49.fields || [])], values: { ...(ext.F49.values || {}) } } : { fields: [], values: {}, renames: {} };
    for (const id of matchOf.keys()) if (f49.values[(id as any)] && f49.values[(id as any)][ABSENT_FIELD] != null) { const row = { ...f49.values[(id as any)] }; delete row[ABSENT_FIELD]; f49.values[(id as any)] = row; }
    if (keep && absent.size) {
      if (!f49.fields.some((f?: any) => f.code === ABSENT_FIELD)) f49.fields.push(textField(ABSENT_FIELD, 'XER status'));
      for (const id of absent) f49.values[(id as any)] = { ...(f49.values[(id as any)] || {}), [ABSENT_FIELD]: ABSENT_TEXT };
    }
    if (f49.fields.length || Object.keys(f49.values).length) ext.F49 = f49;
  }
  const f16 = mergeF16(cur.ext && cur.ext.F16, file && file.ext && file.ext.F16, to);
  if (f16) ext.F16 = f16;
  return {
    ...cur,
    activities: acts,
    resources: [...resBy.values()],
    calendars: { ...((file && file.calendars) || {}), ...(cur.calendars || {}) },
    ext,
    ...(cur.alice ? { alice: cur.alice } : (file && file.alice ? { alice: file.alice } : {})),
    ...(file && file.dataDate != null ? { dataDate: file.dataDate } : {}),
  };
}
