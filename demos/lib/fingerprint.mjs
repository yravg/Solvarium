// T-DEMO-02 (docs/plans/demo-recreation.prd.md section 6): the pure fingerprints of a schedule file, shared by Run A (demos/spec/) and Run B.
// No I/O. Only node:crypto. Every output is a count, a schema enumeration code, a table / field name or a SHA-256 hex digest.
//
// Generic shape: { wbs: [{ id, parent }], acts: [{ id }], links: [{ from, to, type }], strings: [text] }
//   normaliseString(s)   trim, lower case, collapse whitespace
//   stringHashes(g)      sorted unique SHA-256 of every normalised text of 6+ characters that is not a bare number / date
//   wbsSignatures(wbs)   per tree (root = a node whose parent is not in the set): sorted "depth:childCount" of its nodes, joined by ","
//   wbsShape(wbs)        sorted SHA-256 of each tree signature
//   networkWL(acts, links, rounds = 3)  Weisfeiler-Lehman hash of the directed network, edges labelled by link type
// Adapters: xerProjects(parsed) / xerProfile(parsed) for a parseXER result, sprjProject(decoded) / sprjProfile(decoded) for a sprjToSpiderJSON result.
import { createHash } from 'node:crypto';

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const HEX64 = /^[0-9a-f]{64}$/;
// P6 schema enumeration codes (TT_Task, PR_FS, CS_MSOA, ...) and the Y / N flags
export const P6_ENUM = /^(?:[A-Z]{1,6}_[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*|Y|N)$/;
// Spider's own enumeration labels (the decoder's and sprjKnowledge defaults): a field is an enumeration only when every value it holds is one of these
export const SPIDER_ENUM = new Set(['Yes', 'No', 'ASAP', 'ALAP', 'Duration', 'Productivity', 'Milestone', 'Hammock', 'Minute', 'Hour', 'Day', 'Week', 'Month', 'Year',
  'Finish-Start', 'Start-Start', 'Finish-Finish', 'Start-Finish', 'Time', 'Volume', '% of volume', 'Unit of volume', 'Not earlier than', 'Strict', 'Always',
  'Happened', 'Parallel', 'Numerical', 'Text', 'Date', 'Enumerable', 'O', 'R', 'M', 'C', 'Main', 'By weeks', 'By days', 'By months', 'Object - Date, Parameter',
  'No (whole project)', 'By template', 'By default', 'Left', 'Center', 'Right', 'Histogram', 'Assignment itself', 'Material', 'Link itself', 'On every page',
  'Every', 'None', 'Down right', 'Manual setup', 'Absent', 'Template', 'Total']);

export const normaliseString = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const BARE = /^[\d\s.,:;+\-/]*$/; // numbers, ids, dates, times: no text of their own
export function stringHashes(g) {
  const out = new Set();
  for (const s of g.strings || []) { const n = normaliseString(s); if (n.length >= 6 && !BARE.test(n)) out.add(sha256(n)); }
  return [...out].sort();
}

function forest(wbs) {
  const ids = new Set(wbs.map((w) => String(w.id))), kids = new Map();
  for (const w of wbs) { const p = w.parent == null ? null : String(w.parent); if (p != null && ids.has(p) && p !== String(w.id)) (kids.get(p) || kids.set(p, []).get(p)).push(String(w.id)); }
  const roots = wbs.map((w) => String(w.id)).filter((id, i) => { const p = wbs[i].parent; return p == null || !ids.has(String(p)) || String(p) === id; });
  return { roots, kids };
}
export function wbsSignatures(wbs) {
  const { roots, kids } = forest(wbs), seen = new Set(), sigs = [];
  for (const r of roots) {
    if (seen.has(r)) continue;
    const parts = [], stack = [[r, 0]];
    while (stack.length) { const [id, d] = stack.pop(); if (seen.has(id)) continue; seen.add(id); const k = kids.get(id) || []; parts.push(d + ':' + k.length); for (const c of k) stack.push([c, d + 1]); }
    sigs.push(parts.sort().join(','));
  }
  return sigs.sort();
}
export const wbsShape = (wbs) => wbsSignatures(wbs).map(sha256).sort();

export function networkWL(acts, links, rounds = 3) {
  const nodes = new Set(acts.map((a) => String(a.id)));
  for (const l of links) { nodes.add(String(l.from)); nodes.add(String(l.to)); }
  const out = new Map(), inn = new Map();
  for (const n of nodes) { out.set(n, []); inn.set(n, []); }
  for (const l of links) { out.get(String(l.from)).push([String(l.type), String(l.to)]); inn.get(String(l.to)).push([String(l.type), String(l.from)]); }
  let lab = new Map([...nodes].map((n) => [n, '']));
  for (let r = 0; r < rounds; r++) {
    const next = new Map();
    for (const n of nodes) {
      const o = out.get(n).map(([t, m]) => '>' + t + ':' + lab.get(m)).sort().join(','), i = inn.get(n).map(([t, m]) => '<' + t + ':' + lab.get(m)).sort().join(',');
      next.set(n, sha256(lab.get(n) + '|' + o + '|' + i));
    }
    lab = next;
  }
  return sha256([...lab.values()].sort().join(','));
}

export const shapeOf = (g) => ({ acts: g.acts.length, links: g.links.length, wbs: g.wbs.length, wbsShape: wbsShape(g.wbs), network: networkWL(g.acts, g.links) });

// ------------------------------------------------------------------ table profile (shared by both kinds)
// rows: array of plain rows. -> { rows, fields: [names carrying a value], enums: { field: [codes] } } with enumOk(field, values) deciding the enumeration fields
function profileRows(rows, enumOk) {
  const vals = new Map();
  for (const r of rows) for (const [k, v] of Object.entries(r || {})) {
    if (v === '' || v == null || typeof v === 'object') continue;
    (vals.get(k) || vals.set(k, new Set()).get(k)).add(String(v));
  }
  const fields = [...vals.keys()].sort(), enums = {};
  for (const f of fields) { const s = [...vals.get(f)]; if (enumOk(f, s)) enums[f] = s.sort(); }
  return { rows: rows.length, fields, enums };
}

// ------------------------------------------------------------------ P6 XER (parseXER result: { header, tables: { T: { fields, rows } } })
const P6_NOT_ENUM = /(_id|_code|_name|_descr|guid|_notes|_label|_text|_memo|_content)$|^udf_/;
const P6_LABEL = new Set(['cost_type', 'curr_type', 'memo_type', 'proj_catg_type', 'rsrc_catg_type', 'actv_code_type', 'risk_type', 'doc_status_code']); // user-named type labels
const p6EnumField = (f, vals) => (f === 'status_code' || !P6_NOT_ENUM.test(f)) && !P6_LABEL.has(f) && vals.every((v) => P6_ENUM.test(v));
// text fields hashed into `strings`: names, descriptions, codes, ids, notes (the enumeration fields are left out)
const P6_TEXT = /(name|_code|descr|_title|_label|notes|_memo|_text|_content|guid|_number|email_addr|phone|_loc|_prefix|_type)$/;
const P6_SCHEMA_TEXT = new Set(['table_name', 'thresh_field_name']); // they hold P6 table / field names, not text

export function xerProjects(px) {
  const T = (n) => (px.tables[n] || { rows: [] }).rows;
  const wbsBy = new Map(), actsBy = new Map(), projOf = new Map();
  for (const w of T('PROJWBS')) (wbsBy.get(w.proj_id) || wbsBy.set(w.proj_id, []).get(w.proj_id)).push({ id: w.wbs_id, parent: w.parent_wbs_id || null });
  for (const t of T('TASK')) { (actsBy.get(t.proj_id) || actsBy.set(t.proj_id, []).get(t.proj_id)).push({ id: t.task_id }); projOf.set(t.task_id, t.proj_id); }
  const linksBy = new Map();
  for (const l of T('TASKPRED')) { const p = projOf.get(l.task_id); if (p != null && projOf.get(l.pred_task_id) === p) (linksBy.get(p) || linksBy.set(p, []).get(p)).push({ from: l.pred_task_id, to: l.task_id, type: l.pred_type }); }
  return T('PROJECT').map((p) => ({ wbs: wbsBy.get(p.proj_id) || [], acts: actsBy.get(p.proj_id) || [], links: linksBy.get(p.proj_id) || [] }));
}
export function xerFile(px) {
  const T = (n) => (px.tables[n] || { rows: [] }).rows, strings = [];
  for (const k of ['user', 'db', 'dbName']) strings.push(px.header?.[k]);
  for (const t of Object.values(px.tables)) {
    const prof = profileRows(t.rows, p6EnumField);
    const text = t.fields.filter((f) => P6_TEXT.test(f) && !(f in prof.enums) && !P6_SCHEMA_TEXT.has(f));
    for (const r of t.rows) for (const f of text) if (r[f]) strings.push(r[f]);
  }
  return { wbs: T('PROJWBS').map((w) => ({ id: w.wbs_id, parent: w.parent_wbs_id || null })), acts: T('TASK').map((t) => ({ id: t.task_id })),
    links: T('TASKPRED').map((l) => ({ from: l.pred_task_id, to: l.task_id, type: l.pred_type })), strings };
}
export function xerProfile(px) {
  const T = (n) => (px.tables[n] || { rows: [] }).rows, tables = {};
  for (const name of Object.keys(px.tables).sort()) if (px.tables[name].rows.length) tables[name] = profileRows(px.tables[name].rows, p6EnumField);
  const udfByTable = {};
  for (const u of T('UDFTYPE')) if (/^[A-Z][A-Z0-9_]*$/.test(u.table_name) && P6_ENUM.test(u.logical_data_type)) (udfByTable[u.table_name] ||= new Set()).add(u.logical_data_type);
  for (const k of Object.keys(udfByTable)) udfByTable[k] = [...udfByTable[k]].sort();
  const n = (t, f) => T(t).filter(f).length, has = (v) => v !== '' && v != null;
  const features = {
    projects: T('PROJECT').length, activities: T('TASK').length, links: T('TASKPRED').length, wbs: T('PROJWBS').length,
    calendarsWithExceptions: n('CALENDAR', (c) => { const s = String(c.clndr_data || ''), i = s.indexOf('Exceptions'); return i >= 0 && /\(d\|\d+\)/.test(s.slice(i)); }),
    resourceCurves: T('RSRCCURVDATA').length, assignmentsWithCurve: n('TASKRSRC', (r) => has(r.curv_id)), udfTypes: T('UDFTYPE').length, udfValues: T('UDFVALUE').length, udfByTable,
    baselineProjects: n('PROJECT', (p) => has(p.orig_proj_id)), projectsWithBaseline: n('PROJECT', (p) => has(p.sum_base_proj_id)),
    activitiesWithTarget: n('TASK', (t) => has(t.target_start_date)), steps: T('TASKPROC').length, wbsSteps: T('WBSSTEP').length, expenses: T('PROJCOST').length,
    activityCodeTypes: T('ACTVTYPE').length, activityCodes: T('ACTVCODE').length, projectCodes: T('PCATVAL').length, resourceCodes: T('RCATVAL').length,
    risks: T('PROJRISK').length, issues: T('PROJISSU').length, thresholds: T('PROJTHRS').length, documents: T('DOCUMENT').length,
    notebooks: T('TASKMEMO').length + T('WBSMEMO').length, feedback: T('TASKFDBK').length + T('TASKNOTE').length,
    activitiesStarted: n('TASK', (t) => has(t.act_start_date)), activitiesFinished: n('TASK', (t) => has(t.act_end_date)), periodActuals: T('TASKFIN').length + T('TRSRCFIN').length,
    constraints: n('TASK', (t) => has(t.cstr_type)), levellingOptions: T('SCHEDOPTIONS').length, roles: T('ROLES').length, roleAssignments: n('TASKRSRC', (r) => has(r.role_id)),
    resourceAssignments: T('TASKRSRC').length, crossProjectLinks: n('TASKPRED', (l) => l.pred_proj_id !== l.proj_id), funding: T('PROJFUND').length,
    financialPeriods: T('FINDATES').length, budgetChanges: T('BUDGCHNG').length, nonZeroLags: n('TASKPRED', (l) => has(l.lag_hr_cnt) && Number(l.lag_hr_cnt) !== 0),
  };
  return { tables, features };
}

// ------------------------------------------------------------------ Spider .sprj (sprjToSpiderJSON result)
const SP_NOT_ENUM = /(Code|Name|Codes|Names)$/;
const spEnumField = (f, vals) => !SP_NOT_ENUM.test(f) && vals.every((v) => SPIDER_ENUM.has(v));
const SP_TEXT = /(Code|Name|Codes|Names|Notes|Title|Formula|Source|Person|ComputerName|Unit|^Address\w*|^Corner\w*|^Except|^Calen|^Value)$/;
const SP_SYNTH = new Set(['wbs', 'rbs', 'obs', 'mbs']); // one decoder-made row each
const spTables = (d) => Object.keys(d).filter((k) => k[0] !== '_' && Array.isArray(d[k]));

export function sprjProject(d) {
  const wbs = [], stack = [];
  (d.wbsCont || []).forEach((w, i) => {
    const level = Number(w.Level) || 1, id = 'w' + i;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    wbs.push({ id, parent: stack.length ? stack[stack.length - 1].id : null }); stack.push({ id, level });
  });
  const strings = [d.project?.Code, d.project?.Name];
  for (const k of spTables(d)) {
    if (SP_SYNTH.has(k)) continue;
    for (const r of d[k]) if (r && typeof r === 'object') for (const [f, v] of Object.entries(r)) if (SP_TEXT.test(f) && f !== 'ActionName' && typeof v !== 'object' && !SPIDER_ENUM.has(String(v))) strings.push(v);
  }
  return { wbs, acts: (d.activities || []).map((a) => ({ id: a.Code })), links: (d.links || []).map((l) => ({ from: l.PredCode, to: l.SuccCode, type: l.TypeSF })), strings };
}
export function sprjProfile(d) {
  const tables = {}, T = (k) => d[k] || [];
  for (const k of spTables(d).sort()) if (T(k).length && !SP_SYNTH.has(k)) tables[k] = profileRows(T(k), spEnumField);
  if (d.project) tables.project = profileRows([d.project], spEnumField);
  const n = (k, f) => T(k).filter(f).length, has = (v) => v !== '' && v != null;
  const features = {
    formatVersion: Number(d._sprj?.format_version) || 0, scenarioRefs: (d._sprj?.scenario_projects || []).length, dataDate: d._sprj?.data_date ? 1 : 0,
    activities: T('activities').length, links: T('links').length, wbs: T('wbsCont').length,
    calendarsWithExceptions: new Set(T('calendarsExcepts').map((r) => r.Calen)).size, exceptions: T('excepts').length,
    crews: T('resourcesMults').length, pools: T('resourcesSkills').length, teams: T('teams').length, materials: T('materials').length,
    costComponents: T('costs').length, costFormulas: n('costs', (r) => has(r.Formula)), activityFormulas: n('activities', (r) => has(r.Formula)),
    costCenters: T('costCenters').length, resourceCenters: T('resCenters').length, performanceArchive: T('performance').length, monteCarlo: T('monteCarlo').length,
    trendsProbability: T('trendsProbability').length, modes: T('layouts').length, reports: T('reports').length, printTemplates: T('printTemplates').length,
    userFields: T('userFields').length, userFieldValues: T('userFieldsValues').length, areas: T('areas').length, users: T('users').length,
    activitiesStarted: n('activities', (r) => has(r.FactStart)), activitiesFinished: n('activities', (r) => has(r.FactFin)),
    volumeLags: n('links', (r) => r.LagType === 'Volume'), doubleLinks: n('links', (r) => r.f_Double === 'Yes'), levellingLinks: n('links', (r) => r.f_ResourLink === 'Yes'),
    structures: spTables(d).filter((k) => /^structure_\d+$/.test(k) && T(k).length).length, decoderErrors: (d._decoder?.errors || []).length,
  };
  return { tables, features };
}
