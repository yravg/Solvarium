// P6 Activity Details wave W4: codes, notebook, steps, user fields, summary.
// Schedule edits return a copy for api.commit. Notebook, templates and imported memos sit on ext.P6BP (api.setExt).
// TASKMEMO topics and TASKPROC descriptions are applied in io/p6Memo.js so the importer does not import this file.
import { applyW4Import, p6bpExt, safeMemo } from '../../io/p6Memo.ts';
import { stepsPct, unitsOf } from '../../analysis/gantt/progress.ts';
import { extOf, setUserValue, userFieldRows } from '../logic/userFields.js';

export { applyW4Import, p6bpExt, safeMemo };

const num = (v?: any) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const r6 = (n?: any) => Math.round(n * 1e6) / 1e6;

export function pickedActivity(project?: any, ids?: any) {
  if (!project || !ids || ids.length !== 1) return null;
  return (project.activities || []).find((a?: any) => a.id === ids[0]) || null;
}

export function codeDescription(project?: any, type?: any, value?: any) {
  if (!value) return '';
  const types = (((project || {}).ext || {}).F16 || {}).codeTypes || [];
  const t = types.find((x?: any) => x.name === type);
  const d = t && t.desc && t.desc[value];
  return d ? String(d) : '';
}

export function notebookOf(project?: any, id?: any) {
  const ext = p6bpExt(project);
  if (ext.memos && ext.memos[id]) return ext.memos[id];
  const notes = ((((project || {}).ext || {}).U04 || {}).notes || {})[id] || [];
  return notes.map((n?: any) => {
    const parts = String(n.text || '').split('\n');
    return { id: n.id || parts[0], topic: parts[0] || '', text: parts.slice(1).join('\n') };
  });
}

export function withMemos(ext?: any, id?: any, rows?: any) {
  return { ...(ext || {}), memos: { ...((ext && ext.memos) || {}), [id]: rows } };
}

export function addTopic(rows?: any, topic?: any, id?: any) {
  const name = String(topic || '').trim();
  if (!name || (rows || []).some((r?: any) => r.topic === name)) return rows || [];
  return [...(rows || []), { id: id || name, topic: name, text: '' }];
}

export function deleteTopic(rows?: any, id?: any) {
  return (rows || []).filter((r?: any) => r.id !== id);
}

export function setTopicText(rows?: any, id?: any, text?: any) {
  return (rows || []).map((r?: any) => (r.id === id ? { ...r, text: String(text == null ? '' : text) } : r));
}

export function physicalFromSteps(a?: any) {
  if (!a || !(a.steps && a.steps.length)) return null;
  const t = (a.p6 && a.p6.pctType) || a.pctType || '';
  if (t !== 'CP_Phys' && t !== 'Physical') return null;
  return stepsPct(a);
}

const cleanStep = (s?: any) => ({ name: String((s && s.name) || ''), weight: num(s && s.weight) || 1, pct: Math.max(0, Math.min(100, num(s && s.pct))), desc: String((s && s.desc) || '') });

export function withSteps(project?: any, id?: any, steps?: any) {
  const list = (steps || []).map(cleanStep);
  const activities = (project.activities || []).map((a?: any) => {
    if (a.id !== id) return a;
    const next = { ...a };
    if (list.length) next.steps = list; else delete next.steps;
    const pct = physicalFromSteps(next);
    if (pct == null) return next;
    return { ...next, p6: { ...(a.p6 || {}), phys: pct } };
  });
  return { ...project, activities };
}

export function setStepDone(steps?: any, i?: any, done?: any) {
  return (steps || []).map((s?: any, k?: any) => (k === i ? { ...s, pct: done ? 100 : 0 } : s));
}

export function moveItem(list?: any, i?: any, dir?: any) {
  const j = i + dir;
  if (!list || i < 0 || j < 0 || j >= list.length) return list || [];
  const next = list.slice();
  const [x] = next.splice(i, 1);
  next.splice(j, 0, x);
  return next;
}

export function weightPercent(steps?: any, i?: any) {
  const w = (steps || []).reduce((t?: any, s?: any) => t + (num(s.weight) > 0 ? num(s.weight) : 0), 0);
  const x = num(steps && steps[i] && steps[i].weight);
  return w > 0 ? Math.round(x * 1000 / w) / 10 : 0;
}

export function copySteps(steps?: any) {
  return (steps || []).map((s?: any) => ({ ...cleanStep(s) }));
}

export function pasteSteps(steps?: any, clip?: any) {
  if (!clip || !clip.length) return steps || [];
  return [...(steps || []), ...clip.map((s?: any) => cleanStep(s))];
}

export function saveTemplate(ext?: any, name?: any, steps?: any) {
  const title = String(name || '').trim();
  if (!title) return ext || {};
  return { ...(ext || {}), templates: { ...((ext && ext.templates) || {}), [title]: (steps || []).map(cleanStep) } };
}

export function templateSteps(ext?: any, name?: any) {
  const rows = ext && ext.templates && ext.templates[name];
  return rows ? rows.map((s?: any) => ({ ...s })) : null;
}

export function udfRows(project?: any, id?: any) {
  const f49 = extOf(project);
  const rows: any[] = [];
  if (f49.fields.length) {
    for (const r of userFieldRows(project, id)) rows.push({ key: 'f49:' + r.code, source: 'f49', code: r.code, name: r.name, type: r.type, value: r.value == null ? '' : (r.display || r.raw), raw: r.raw, editable: !r.byFormula });
  }
  const f16 = ((project || {}).ext || {}).F16 || {};
  const vals = (f16.values || {})[id] || {};
  const have = new Set(rows.map((r?: any) => r.name));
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

export function visibleUdf(rows?: any, hide?: any) {
  return hide ? (rows || []).filter((r?: any) => String(r.value ?? '') !== '') : (rows || []);
}

export function f49Value(project?: any, id?: any, code?: any, raw?: any) {
  return setUserValue(project, id, code, raw).ext.F49;
}

export function f16Value(f16?: any, id?: any, label?: any, raw?: any) {
  const base = f16 || {};
  const values = { ...(base.values || {}), [id]: { ...((base.values || {})[id] || {}) } };
  if (raw === '' || raw == null) delete values[id][label]; else values[id][label] = String(raw);
  if (!Object.keys(values[id]).length) delete values[id];
  return { ...base, values };
}

const COLS = ['budget', 'actual', 'remain', 'pct', 'at', 'var'];

function pack(budget?: any, actual?: any, remain?: any) {
  const b = r6(budget), act = r6(actual), rem = r6(remain), at = r6(act + rem);
  const pct = at > 0 ? Math.round(act / at * 100) : 0;
  return [b, act, rem, pct, at, r6(at - b)];
}

function kindOf(row?: any) {
  const t = String((row && (row.type || row.rsrcType || row.rsrc_type)) || '');
  if (/mat|equip|non/i.test(t)) return 'nonlabor';
  return 'labor';
}

function bucket(project?: any, a?: any, kind?: any, money?: any) {
  let budget = 0, actual = 0, remain = 0;
  const take = (k?: any, b?: any, act?: any, rem?: any) => { if (k !== kind) return; budget += b; actual += act; remain += rem; };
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
    const res = ((project && project.resources) || []).find((x?: any) => x.id === rid) || {};
    const u = unitsOf(a, rid) || num(units);
    const actU = (a.actQty && num(a.actQty[rid])) || 0;
    if (money) {
      const rate = num(res.rate), dur = num(a.dur);
      take(kindOf(res), u * rate * dur, actU * rate * dur, Math.max(0, u - actU) * rate * dur);
    } else take(kindOf(res), u, actU, Math.max(0, u - actU));
  }
  return pack(budget, actual, remain);
}

function durRow(a?: any) {
  const budget = num(a.dur);
  const remain = a.remain != null ? num(a.remain) : (a.status === 'Complete' ? 0 : budget);
  const actual = a.actDur != null ? num(a.actDur) : Math.max(0, budget - remain);
  return { id: 'duration', cells: pack(budget, actual, remain) };
}

const day = (v?: any) => (v == null || v === '' ? null : v);

function dateRows(a?: any) {
  const startRem = a.remainStart != null ? a.remainStart : (a.actStart == null ? a.tgtStart : null);
  const finRem = a.remainFinish != null ? a.remainFinish : (a.actFinish == null ? a.tgtFinish : null);
  return [
    { id: 'start', cells: [day(a.tgtStart), day(a.actStart), day(startRem)] },
    { id: 'finish', cells: [day(a.tgtFinish), day(a.actFinish), day(finRem)] },
  ];
}

// W2's status box and W3's assignment rows are not on this branch. Units and cost come from a.asg when it is present, otherwise from a.req, a.actQty and resource rate.
export function summaryTable(project?: any, a?: any, mode = 'units') {
  const act = a || {};
  if (mode === 'dates') return { mode, columns: ['planned', 'actual', 'remaining'], rows: dateRows(act) };
  if (mode === 'cost') return { mode, columns: COLS, rows: [{ id: 'laborCost', cells: bucket(project, act, 'labor', true) }, { id: 'nonlaborCost', cells: bucket(project, act, 'nonlabor', true) }] };
  return { mode, columns: COLS, rows: [{ id: 'labor', cells: bucket(project, act, 'labor', false) }, { id: 'nonlabor', cells: bucket(project, act, 'nonlabor', false) }, durRow(act)] };
}
