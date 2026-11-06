// P6 Activity Details wave W4: codes, notebook, steps, user fields, summary.
// Schedule edits return a copy for api.commit. Notebook, templates and imported memos sit on ext.P6BP (api.setExt).
// shortcut: TASKMEMO topic and TASKPROC description are applied after xerToProject, because io/xer.js is held by W3; move the zip into xerToProject when that claim lifts.
import { parseXER, memoText } from '../../io/xer.js';
import { stepsPct, unitsOf } from '../../analysis/gantt/progress.js';
import { extOf, setUserValue, userFieldRows } from '../logic/userFields.js';

const num = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const r6 = (n) => Math.round(n * 1e6) / 1e6;

export function pickedActivity(project, ids) {
  if (!project || !ids || ids.length !== 1) return null;
  return (project.activities || []).find(a => a.id === ids[0]) || null;
}

export function codeDescription(project, type, value) {
  if (!value) return '';
  const types = (((project || {}).ext || {}).F16 || {}).codeTypes || [];
  const t = types.find(x => x.name === type);
  const d = t && t.desc && t.desc[value];
  return d ? String(d) : '';
}

export function safeMemo(html) {
  const raw = String(html == null ? '' : html)
    .replace(/<script\b[^>]*>[\s\S]*?(?:<\/script>|$)/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?(?:<\/style>|$)/gi, '');
  return memoText(raw);
}

export function p6bpExt(project) {
  const e = project && project.ext && project.ext.P6BP;
  return e && typeof e === 'object' ? e : {};
}

export function notebookOf(project, id) {
  const ext = p6bpExt(project);
  if (ext.memos && ext.memos[id]) return ext.memos[id];
  const notes = ((((project || {}).ext || {}).U04 || {}).notes || {})[id] || [];
  return notes.map(n => {
    const parts = String(n.text || '').split('\n');
    return { id: n.id || parts[0], topic: parts[0] || '', text: parts.slice(1).join('\n') };
  });
}

export function withMemos(ext, id, rows) {
  return { ...(ext || {}), memos: { ...((ext && ext.memos) || {}), [id]: rows } };
}

export function addTopic(rows, topic, id) {
  const name = String(topic || '').trim();
  if (!name || (rows || []).some(r => r.topic === name)) return rows || [];
  return [...(rows || []), { id: id || name, topic: name, text: '' }];
}

export function deleteTopic(rows, id) {
  return (rows || []).filter(r => r.id !== id);
}

export function setTopicText(rows, id, text) {
  return (rows || []).map(r => (r.id === id ? { ...r, text: String(text == null ? '' : text) } : r));
}

export function physicalFromSteps(a) {
  if (!a || !(a.steps && a.steps.length)) return null;
  const t = (a.p6 && a.p6.pctType) || a.pctType || '';
  if (t !== 'CP_Phys' && t !== 'Physical') return null;
  return stepsPct(a);
}

const cleanStep = (s) => ({ name: String((s && s.name) || ''), weight: num(s && s.weight) || 1, pct: Math.max(0, Math.min(100, num(s && s.pct))), desc: String((s && s.desc) || '') });

export function withSteps(project, id, steps) {
  const list = (steps || []).map(cleanStep);
  const activities = (project.activities || []).map(a => {
    if (a.id !== id) return a;
    const next = { ...a };
    if (list.length) next.steps = list; else delete next.steps;
    const pct = physicalFromSteps(next);
    if (pct == null) return next;
    return { ...next, p6: { ...(a.p6 || {}), phys: pct } };
  });
  return { ...project, activities };
}

export function setStepDone(steps, i, done) {
  return (steps || []).map((s, k) => (k === i ? { ...s, pct: done ? 100 : 0 } : s));
}

export function moveItem(list, i, dir) {
  const j = i + dir;
  if (!list || i < 0 || j < 0 || j >= list.length) return list || [];
  const next = list.slice();
  const [x] = next.splice(i, 1);
  next.splice(j, 0, x);
  return next;
}

export function weightPercent(steps, i) {
  const w = (steps || []).reduce((t, s) => t + (num(s.weight) > 0 ? num(s.weight) : 0), 0);
  const x = num(steps && steps[i] && steps[i].weight);
  return w > 0 ? Math.round(x * 1000 / w) / 10 : 0;
}

export function copySteps(steps) {
  return (steps || []).map(s => ({ ...cleanStep(s) }));
}

export function pasteSteps(steps, clip) {
  if (!clip || !clip.length) return steps || [];
  return [...(steps || []), ...clip.map(s => cleanStep(s))];
}

export function saveTemplate(ext, name, steps) {
  const title = String(name || '').trim();
  if (!title) return ext || {};
  return { ...(ext || {}), templates: { ...((ext && ext.templates) || {}), [title]: (steps || []).map(cleanStep) } };
}

export function templateSteps(ext, name) {
  const rows = ext && ext.templates && ext.templates[name];
  return rows ? rows.map(s => ({ ...s })) : null;
}

export function udfRows(project, id) {
  const f49 = extOf(project);
  const rows = [];
  if (f49.fields.length) {
    for (const r of userFieldRows(project, id)) rows.push({ key: 'f49:' + r.code, source: 'f49', code: r.code, name: r.name, type: r.type, value: r.value == null ? '' : (r.display || r.raw), raw: r.raw, editable: !r.byFormula });
  }
  const f16 = ((project || {}).ext || {}).F16 || {};
  const vals = (f16.values || {})[id] || {};
  const have = new Set(rows.map(r => r.name));
  for (const f of f16.userFields || []) {
    if (have.has(f.label)) continue;
    have.add(f.label);
    rows.push({ key: 'f16:' + f.label, source: 'f16', name: f.label, type: f.type || '', value: vals[f.label] == null ? '' : String(vals[f.label]), raw: vals[f.label] == null ? '' : String(vals[f.label]), editable: true });
  }
  for (const [label, value] of Object.entries(vals)) {
    if (have.has(label)) continue;
    rows.push({ key: 'f16:' + label, source: 'f16', name: label, type: '', value: value == null ? '' : String(value), raw: value == null ? '' : String(value), editable: true });
  }
  return rows;
}

export function visibleUdf(rows, hide) {
  return hide ? (rows || []).filter(r => String(r.value ?? '') !== '') : (rows || []);
}

export function f49Value(project, id, code, raw) {
  return setUserValue(project, id, code, raw).ext.F49;
}

export function f16Value(f16, id, label, raw) {
  const base = f16 || {};
  const values = { ...(base.values || {}), [id]: { ...((base.values || {})[id] || {}) } };
  if (raw === '' || raw == null) delete values[id][label]; else values[id][label] = String(raw);
  if (!Object.keys(values[id]).length) delete values[id];
  return { ...base, values };
}

const COLS = ['budget', 'actual', 'remain', 'pct', 'at', 'var'];

function pack(budget, actual, remain) {
  const b = r6(budget), act = r6(actual), rem = r6(remain), at = r6(act + rem);
  const pct = at > 0 ? Math.round(act / at * 100) : 0;
  return [b, act, rem, pct, at, r6(at - b)];
}

function kindOf(row) {
  const t = String((row && (row.type || row.rsrcType || row.rsrc_type)) || '');
  if (/mat|equip|non/i.test(t)) return 'nonlabor';
  return 'labor';
}

function bucket(project, a, kind, money) {
  let budget = 0, actual = 0, remain = 0;
  const take = (k, b, act, rem) => { if (k !== kind) return; budget += b; actual += act; remain += rem; };
  if (Array.isArray(a.asg)) {
    for (const row of a.asg) {
      if (money) {
        const b = num(row.cost != null ? row.cost : row.costBudget);
        const act = num(row.costActual != null ? row.costActual : row.actCost);
        const rem = row.costRemain != null ? num(row.costRemain) : Math.max(0, b - act);
        take(kindOf(row), b, act, rem);
      } else {
        const b = num(row.budget != null ? row.budget : (row.targetQty != null ? row.targetQty : row.units));
        const act = num(row.actual != null ? row.actual : row.actQty);
        const rem = row.remain != null ? num(row.remain) : Math.max(0, b - act);
        take(kindOf(row), b, act, rem);
      }
    }
    return pack(budget, actual, remain);
  }
  for (const [rid, units] of Object.entries(a.req || {})) {
    const res = ((project && project.resources) || []).find(x => x.id === rid) || {};
    const u = unitsOf(a, rid) || num(units);
    const actU = (a.actQty && num(a.actQty[rid])) || 0;
    if (money) {
      const rate = num(res.rate), dur = num(a.dur);
      take(kindOf(res), u * rate * dur, actU * rate * dur, Math.max(0, u - actU) * rate * dur);
    } else take(kindOf(res), u, actU, Math.max(0, u - actU));
  }
  return pack(budget, actual, remain);
}

function durRow(a) {
  const budget = num(a.dur);
  const remain = a.remain != null ? num(a.remain) : (a.status === 'Complete' ? 0 : budget);
  const actual = a.actDur != null ? num(a.actDur) : Math.max(0, budget - remain);
  return { id: 'duration', cells: pack(budget, actual, remain) };
}

const day = (v) => (v == null || v === '' ? null : v);

function dateRows(a) {
  const startRem = a.remainStart != null ? a.remainStart : (a.actStart == null ? a.tgtStart : null);
  const finRem = a.remainFinish != null ? a.remainFinish : (a.actFinish == null ? a.tgtFinish : null);
  return [
    { id: 'start', cells: [day(a.tgtStart), day(a.actStart), day(startRem)] },
    { id: 'finish', cells: [day(a.tgtFinish), day(a.actFinish), day(finRem)] },
  ];
}

// W2's status box and W3's assignment rows are not on this branch. Units and cost come from a.asg when it is present, otherwise from a.req, a.actQty and resource rate.
export function summaryTable(project, a, mode = 'units') {
  const act = a || {};
  if (mode === 'dates') return { mode, columns: ['planned', 'actual', 'remaining'], rows: dateRows(act) };
  if (mode === 'cost') return { mode, columns: COLS, rows: [{ id: 'laborCost', cells: bucket(project, act, 'labor', true) }, { id: 'nonlaborCost', cells: bucket(project, act, 'nonlabor', true) }] };
  return { mode, columns: COLS, rows: [{ id: 'labor', cells: bucket(project, act, 'labor', false) }, { id: 'nonlabor', cells: bucket(project, act, 'nonlabor', false) }, durRow(act)] };
}

function tables(px) {
  return (px && px.tables) || {};
}
const rowsOf = (px, name) => (tables(px)[name] && tables(px)[name].rows) || [];

export function applyW4Import(result, textOrPx) {
  if (!result || !result.project) return result;
  const px = textOrPx && textOrPx.tables ? textOrPx : (typeof textOrPx === 'string' ? parseXER(textOrPx) : null);
  if (!px) return result;
  const idOf = (result.meta && result.meta.taskIdMap) || {};
  const project = result.project;
  const byId = new Map((project.activities || []).map(a => [a.id, a]));
  let activities = project.activities;
  let stepped = false;
  const procBy = {};
  for (const r of rowsOf(px, 'TASKPROC')) {
    const id = idOf[r.task_id];
    if (!id || !byId.has(id)) continue;
    (procBy[id] || (procBy[id] = [])).push(r);
  }
  if (Object.keys(procBy).length) {
    const next = new Map();
    for (const [id, rows] of Object.entries(procBy)) {
      rows.sort((x, y) => num(x.seq_num) - num(y.seq_num) || num(x.proc_id) - num(y.proc_id));
      const a = byId.get(id);
      const steps = (a.steps || []).map((s, i) => {
        const d = safeMemo(rows[i] && rows[i].proc_descr);
        return d ? { ...s, desc: d } : s;
      });
      if (steps.some((s, i) => s !== (a.steps || [])[i])) { next.set(id, { ...a, steps }); stepped = true; }
    }
    if (stepped) activities = (project.activities || []).map(a => next.get(a.id) || a);
  }
  const topic = {};
  for (const m of rowsOf(px, 'MEMOTYPE')) topic[m.memo_type_id] = m.memo_type || '';
  const topics = [];
  for (const name of Object.values(topic)) if (name && !topics.includes(name)) topics.push(name);
  const memos = {};
  let n = 0;
  for (const m of rowsOf(px, 'TASKMEMO')) {
    const id = idOf[m.task_id];
    if (!id || !byId.has(id)) continue;
    const text = safeMemo(m.task_memo);
    const head = String(topic[m.memo_type_id] || '').trim();
    if (!head && !text) continue;
    (memos[id] || (memos[id] = [])).push({ id: 'p6' + (m.memo_id || n), topic: head, text });
    n++;
  }
  if (!stepped && !n) return result;
  const ext = n ? { ...(project.ext || {}), P6BP: { ...p6bpExt(project), memos, topics } } : project.ext;
  return { ...result, project: { ...project, activities, ...(ext !== project.ext ? { ext } : {}) } };
}
