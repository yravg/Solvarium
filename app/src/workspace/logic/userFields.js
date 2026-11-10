// F49 user fields: definitions, values, formula evaluation per activity, phase roll-ups, batch fill, change values, the migration of soft
// activity codes, and standard-field renames. Everything lives in project.ext.F49 (api.setExt / api.commit), so it is saved with the version:
//
//   ext.F49 = {
//     fields: [{ code, name, type: 'text'|'number'|'date'|'enum'|'signal'|'color'|'link'|'note', options: [{ value, label, color }], byFormula, formula,
//                sumToPhase: ''|'sum'|'min'|'max', signal, monteCarlo, useInRisk, useInComparison, changeInTables, role: ''|'switch'|'cost' }],
//     values: { [activityId]: { [code]: raw } },     manual values (and the result of a batch fill)
//     renames: { [standardField]: { alt, short, enumLabels? } },  standard-field renaming (alternative name, short name)
//   }
// Formulas read the standard fields below and any user field by code; aggregates (Sum[Field], DurSum[Code, "Phase"]) read a column.
import { compile, evaluate, fieldCycles, evalOrder } from './formula.js';
import { freeFloats } from '../../analysis/gantt/layers.js';
import { pathChain } from '../../analysis/gantt/filters.js';

import { actFinishDay } from '../../util/finishDay.js';
export const TYPES = ['text', 'number', 'date', 'enum', 'signal', 'color', 'link', 'note']; // color / link / note: Spider's f_IsColor / f_IsLink / f_IsNote (FLD-002)
const UNSAFE_LINK = /^\s*(javascript|data|vbscript):/i; // a link is text and never runs script
const DAY = 86400000;
const iso = (d, day0) => (d == null ? '' : new Date(day0 + d * DAY).toISOString().slice(0, 10));
export const STANDARD = ['Code', 'Name', 'Duration', 'Start', 'Finish', 'TotalFloat', 'FreeFloat', 'Volume', 'Priority', 'WBS', 'Calendar', 'Critical', 'Cost'];

export const emptyExt = () => ({ fields: [], values: {}, renames: {} });
export const extOf = (project) => { const e = project && project.ext && project.ext.F49; return e ? { fields: e.fields || [], values: e.values || {}, renames: e.renames || {} } : emptyExt(); };
const withExt = (project, f49) => ({ ...project, ext: { ...(project.ext || {}), F49: f49 } });

/** Standard field values of one activity (the CPM the screens show: Spider under the Spider profile, else the day grid). */
export function standardValues(project, a, ctx = {}) {
  const cpm = ctx.cpm, day0 = ctx.day0 || 0, ff = ctx.ff || null;
  const cost = Object.entries(a.req || {}).reduce((s, [r, u]) => { const res = (project.resources || []).find(x => x.id === r); return s + u * ((res && res.rate) || 0) * (a.dur || 0); }, 0);
  return {
    Code: a.id, Name: a.name || '', Duration: a.dur || 0,
    Start: cpm && cpm.S && cpm.S[a.id] != null ? iso(cpm.S[a.id], day0) : '', Finish: cpm && cpm.F && cpm.F[a.id] != null ? iso(actFinishDay(a, cpm.F[a.id]), day0) : '',
    TotalFloat: cpm && cpm.TF && cpm.TF[a.id] != null ? cpm.TF[a.id] : '', FreeFloat: ff && ff[a.id] != null ? ff[a.id] : '',
    Volume: a.volume != null ? a.volume : a.spider && a.spider.volPlan != null ? a.spider.volPlan : '', Priority: a.priority != null ? a.priority : '',
    WBS: a.wbs || '', Calendar: a.cal || project.defaultCal || '', Critical: !!(cpm && cpm.critical && (cpm.critical.has ? cpm.critical.has(a.id) : cpm.critical[a.id])), Cost: cost,
  };
}

/** A stored value read as its type ('' when empty; a number field with text is an error the table shows). */
/** T-04: a colour typed as 3 or 6 hex digits (the # is optional) -> '#RRGGBB' upper case, else null. */
export function normColor(raw) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(raw == null ? '' : raw).trim());
  return m ? '#' + (m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1]).toUpperCase() : null;
}
/** T-04: how a link cell shows its text. ASSUMED (the layout is not documented): http, https and mailto become links, an address without a scheme gets https://, any other scheme stays text. */
export function linkOf(raw) {
  const t = String(raw == null ? '' : raw).trim();
  if (!t) return { kind: 'none' };
  if (/^(?:[a-z]:[\\/]|\\\\|\[[^\]]+\](?:\/|$))/i.test(t)) return { kind: 'path', text: t }; // a file path (C:\..., \\server\..., [Storage]/...) is a reference but not a web link
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(t);
  if (m && !/^(https?|mailto)$/i.test(m[1])) return { kind: 'unsafe', text: t };
  return { kind: 'link', text: t, href: m ? t : 'https://' + t };
}
export function coerce(def, raw) {
  if (raw == null || raw === '') return '';
  if (def.type === 'number' || def.type === 'signal') { const n = Number(String(raw).replace(',', '.')); return Number.isFinite(n) ? n : new Error(def.code + ': "' + raw + '" is not a number'); }
  if (def.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(String(raw)) ? String(raw) : new Error(def.code + ': "' + raw + '" is not a date');
  if (def.type === 'color') return normColor(raw) || new Error(def.code + ': "' + raw + '" is not a colour (#RRGGBB)');
  if (def.type === 'link') return UNSAFE_LINK.test(String(raw)) ? new Error(def.code + ': a link cannot start with javascript:, data: or vbscript:') : String(raw).trim();
  return String(raw); // text, note (kept whole), enum (a value such as "05" stays text; arithmetic reads it as 5)
}
/** Display of a value: enum label, signal label (with its colour), number rounded. */
export function display(def, v) {
  if (v instanceof Error) return '';
  if (v === '' || v == null) return '';
  if (def.type === 'enum' || def.type === 'signal') {
    const o = (def.options || []).find(x => String(x.value) === String(v) || (Number.isFinite(+x.value) && +x.value === +v));
    if (o) return def.type === 'signal' ? String(o.value) + ' ' + (o.label || '') : (o.label || String(o.value));
  }
  if (def.type === 'note') { const [first, ...more] = String(v).split('\n'); return more.length ? first + ' …' : first; }
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  return String(v);
}
export const signalOf = (def, v) => (def.type === 'signal' ? (def.options || []).find(x => +x.value === +v) || null : null);

const cmpEq = (a, b) => (a === b || String(a == null ? '' : a) === String(b == null ? '' : b) || (a !== '' && b !== '' && Number.isFinite(+a) && Number.isFinite(+b) && +a === +b));

/** Validate a field definition against the others (code shape, unique, not a standard name, enum options, formula compiles, no cycle). */
export function checkField(def, fields) {
  const e = [];
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(def.code || '')) e.push({ field: 'code', msg: 'Code: letters, digits and _, starting with a letter (it is used in formulas)' });
  else if (STANDARD.some(s => s.toLowerCase() === def.code.toLowerCase())) e.push({ field: 'code', msg: 'Code ' + def.code + ' is a standard field name' });
  else if (fields.some(f => f !== def && f.code === def.code && f._key !== def._key)) e.push({ field: 'code', msg: 'Code ' + def.code + ' is already used' });
  if (!String(def.name || '').trim()) e.push({ field: 'name', msg: 'A name is required' });
  if (!TYPES.includes(def.type)) e.push({ field: 'type', msg: 'Type must be one of ' + TYPES.join(', ') });
  if ((def.type === 'enum' || def.type === 'signal') && !(def.options || []).length) e.push({ field: 'options', msg: 'An ' + def.type + ' field needs at least one value' });
  if (def.byFormula) {
    const known = [...STANDARD, ...fields.map(f => f.code)];
    const c = compile(def.formula, { fields: known });
    if (!c.ok) e.push({ field: 'formula', msg: 'Error at position ' + c.error.pos + ': ' + c.error.message + '.', pos: c.error.pos });
    else {
      const defs = fields.filter(f => f.byFormula).map(f => (f.code === def.code ? { code: def.code, formula: def.formula } : { code: f.code, formula: f.formula }));
      if (!defs.some(d => d.code === def.code)) defs.push({ code: def.code, formula: def.formula });
      const found = fieldCycles(defs).find(p => p.includes(def.code));
      if (found) { const ring = found.slice(0, -1), i = ring.indexOf(def.code), cyc = [...ring.slice(i), ...ring.slice(0, i), def.code]; e.push({ field: 'formula', msg: 'Cycle: ' + cyc.join(' → ') + '. Not evaluated.', cycle: cyc }); }
    }
  }
  return e;
}

/**
 * Every user field of every activity: { values: Map(id -> { code: value|Error }), cycles, order }. Formula fields are evaluated column by column
 * in dependency order (so an aggregate over another formula column sees the whole column); a field on a cycle is an Error naming the path.
 */
/** #ProjCode / #ProjName / #ProjVersion / #DataDate / #TargetFinish / #CurrentDate: ctx.sysVars wins, then the project; empty when unknown. */
const sysVar = (project, ctx, k) => {
  const v = (ctx.sysVars || {})[k];
  if (v != null) return v;
  return ({ '#projname': project.name, '#projcode': project.code, '#projversion': project.version, '#datadate': project.dataDate, '#targetfinish': project.targetFinish, '#currentdate': new Date().toISOString().slice(0, 19).replace('T', ' ') })[k] ?? '';
};
export function computeTable(project, ctx = {}) {
  const ext = extOf(project), defs = ext.fields, byCode = new Map(defs.map(d => [d.code, d]));
  const acts = project.activities, out = new Map(), std = new Map();
  const ff = ctx.cpm && ctx.cpm.ES && ctx.cpm.EF ? freeFloats(project, ctx.cpm) : null;
  for (const a of acts) { std.set(a.id, standardValues(project, a, { ...ctx, ff })); const row = {}; for (const d of defs) if (!d.byFormula) row[d.code] = coerce(d, (ext.values[a.id] || {})[d.code]); out.set(a.id, row); }
  const fdefs = defs.filter(d => d.byFormula).map(d => ({ code: d.code, formula: d.formula }));
  const cycles = fieldCycles(fdefs), { order, inCycle } = evalOrder(fdefs);
  const cycleOf = (code) => cycles.find(p => p.includes(code));
  for (const d of defs) if (d.byFormula && inCycle.has(d.code)) for (const a of acts) out.get(a.id)[d.code] = new Error('Cycle: ' + cycleOf(d.code).join(' → '));
  const read = (id, name) => { const row = out.get(id); if (row && name in row) return row[name]; const s = std.get(id); return s && name in s ? s[name] : new Error('unknown field ' + name); };
  const known = [...STANDARD, ...defs.map(d => d.code)], rowOf = new Map(acts.map((x, i) => [x.id, i]));
  for (const code of order) {
    const d = byCode.get(code), c = compile(d.formula, { fields: known });
    for (const a of acts) {
      if (!c.ok) { out.get(a.id)[code] = new Error('Error at position ' + c.error.pos + ': ' + c.error.message); continue; }
      const env = {
        get: (name) => read(a.id, name),
        agg: (kind, field, scope) => {
          const inScope = acts.filter(x => (scope == null ? (x.wbs || '') === (a.wbs || '') : (x.wbs || '') === scope || String(x.wbs || '').startsWith(scope + ' / ')));
          const vals = []; for (const x of inScope) { const v = read(x.id, field); if (v instanceof Error) return v; if (v !== '' && v != null && Number.isFinite(+v)) vals.push(+v); }
          if (kind === 'Count') return vals.length;
          if (!vals.length) return 0;
          return kind === 'Sum' ? vals.reduce((s, v) => s + v, 0) : kind === 'Min' ? Math.min(...vals) : kind === 'Max' ? Math.max(...vals) : vals.reduce((s, v) => s + v, 0) / vals.length;
        },
        wd: ctx.wd,
        // Modifier field + #RowNumber / #LastRow: rows are the activities in project order, the first is row 1
        sys: (k) => (k === '#rownumber' ? rowOf.get(a.id) + 1 : k === '#lastrow' ? acts.length : sysVar(project, ctx, k)),
        cell: (name, off) => { const x = acts[rowOf.get(a.id) + off]; return x ? read(x.id, name) : ''; },
        find: (name, where, neg, value) => {
          const i0 = rowOf.get(a.id), N = acts.length;
          for (let j = 0; j < N; j++) {   // from the current row up, then from the last row up to the current one
            const x = acts[(i0 - j + N) % N], w = read(x.id, where);
            if (w instanceof Error) return w;
            if (cmpEq(w, value) !== neg) return read(x.id, name);
          }
          return '';
        },
      };
      const r = evaluate(c.ast, env);
      out.get(a.id)[code] = r.ok ? (d.type === 'number' || d.type === 'signal' ? (typeof r.value === 'boolean' ? (r.value ? 1 : 0) : r.value) : r.value) : new Error('Error at position ' + r.error.pos + ': ' + r.error.message);
    }
  }
  return { values: out, cycles, order, std };
}

/** Sum / min / max of a numeric user field per phase (every WBS path and its ancestors) - SP-12-02 roll-ups. */
export function rollup(project, table, code, mode = 'sum') {
  const out = new Map();
  for (const a of project.activities) {
    const v = (table.values.get(a.id) || {})[code];
    if (v === '' || v == null || v instanceof Error || !Number.isFinite(+v)) continue;
    for (const path of a.wbs ? pathChain(a.wbs) : []) {
      const cur = out.get(path);
      out.set(path, cur == null ? +v : mode === 'min' ? Math.min(cur, +v) : mode === 'max' ? Math.max(cur, +v) : cur + +v);
    }
  }
  return out;
}

/** The user fields of one activity for the property dialog (F01 page 9, switch / cost roles on page 10). */
export function userFieldRows(project, id, ctx = {}) {
  const ext = extOf(project);
  if (!ext.fields.length) return [];
  const t = computeTable(project, ctx), row = t.values.get(id) || {};
  return ext.fields.map(d => {
    const v = row[d.code];
    return { code: d.code, name: d.name, type: d.type, byFormula: !!d.byFormula, formula: d.formula || '', role: d.role || '', options: d.options || [],
      raw: (ext.values[id] || {})[d.code] ?? '', value: v instanceof Error ? null : v, display: display(d, v), error: v instanceof Error ? v.message : '' };
  });
}
export function setUserValue(project, id, code, raw) {
  const ext = extOf(project), values = { ...ext.values, [id]: { ...(ext.values[id] || {}) } };
  if (raw === '' || raw == null) delete values[id][code]; else values[id][code] = raw;
  if (!Object.keys(values[id]).length) delete values[id];
  return withExt(project, { ...ext, values });
}
export function saveField(project, def, prevCode) {
  const ext = extOf(project), clean = { code: def.code, name: def.name, type: def.type, options: (def.options || []).filter(o => String(o.value).trim() !== ''), byFormula: !!def.byFormula, formula: def.byFormula ? def.formula || '' : '',
    sumToPhase: def.sumToPhase || '', signal: !!def.signal, monteCarlo: !!def.monteCarlo, useInRisk: !!def.useInRisk, useInComparison: !!def.useInComparison, changeInTables: !!def.changeInTables, role: def.role || '' };
  const i = ext.fields.findIndex(f => f.code === (prevCode || def.code));
  const fields = i >= 0 ? ext.fields.map((f, j) => (j === i ? clean : f)) : [...ext.fields, clean];
  let values = ext.values;
  if (prevCode && prevCode !== def.code) values = Object.fromEntries(Object.entries(values).map(([id, row]) => { const r = { ...row }; if (prevCode in r) { r[def.code] = r[prevCode]; delete r[prevCode]; } return [id, r]; }));
  return withExt(project, { ...ext, fields, values });
}
export function removeField(project, code) {
  const ext = extOf(project);
  const values = Object.fromEntries(Object.entries(ext.values).map(([id, row]) => { const r = { ...row }; delete r[code]; return [id, r]; }).filter(([, r]) => Object.keys(r).length));
  return withExt(project, { ...ext, fields: ext.fields.filter(f => f.code !== code), values });
}
export function setRename(project, field, rename) {
  const ext = extOf(project), renames = { ...ext.renames };
  // enumLabels (SP-05-26): { standard value: project label } of an enumerated standard field (State, DPH, Alap); a blank label = the standard one
  const enumLabels = Object.fromEntries(Object.entries((rename && rename.enumLabels) || {}).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
  if (!rename || (!rename.alt && !rename.short && !Object.keys(enumLabels).length)) delete renames[field];
  else renames[field] = { alt: rename.alt || '', short: rename.short || '', ...(Object.keys(enumLabels).length ? { enumLabels } : {}) };
  return withExt(project, { ...ext, renames });
}

/** SP-12-08 batch fill: the formula's result for the given activities (the current filter), as a preview; apply writes the values. */
export function fillPreview(project, code, formula, ids, ctx = {}) {
  const ext = extOf(project), def = ext.fields.find(f => f.code === code);
  if (!def) return { ok: false, error: 'Unknown field ' + code, rows: [] };
  const known = [...STANDARD, ...ext.fields.map(f => f.code)], c = compile(formula, { fields: known });
  if (!c.ok) return { ok: false, error: 'Error at position ' + c.error.pos + ': ' + c.error.message, rows: [] };
  if (c.refs.includes(code)) return { ok: false, error: 'A batch fill of ' + code + ' cannot read ' + code, rows: [] };
  const tmp = withExt(project, { ...ext, fields: [...ext.fields.filter(f => f.code !== '__fill'), { code: '__fill', name: 'fill', type: def.type === 'date' || def.type === 'text' ? def.type : 'number', byFormula: true, formula }] });
  const t = computeTable(tmp, ctx), base = computeTable(project, ctx), want = new Set(ids || project.activities.map(a => a.id));
  const rows = project.activities.filter(a => want.has(a.id)).map(a => {
    const v = t.values.get(a.id).__fill, b = base.values.get(a.id)[code];
    return { id: a.id, name: a.name, before: b instanceof Error ? '' : b, after: v instanceof Error ? null : v, error: v instanceof Error ? v.message : '' };
  });
  return { ok: true, rows };
}
export function fillApply(project, code, rows) {
  let p = project;
  for (const r of rows) if (!r.error) p = setUserValue(p, r.id, code, r.after === '' || r.after == null ? '' : String(r.after));
  return p;
}
/** SP-12-08 change values in tables: every activity whose stored value of `code` equals `from` gets `to` (preview rows, then apply). */
export function changePreview(project, code, from, ids) {
  const ext = extOf(project), want = ids ? new Set(ids) : null;
  return project.activities.filter(a => (!want || want.has(a.id)) && String((ext.values[a.id] || {})[code] ?? '') === String(from)).map(a => ({ id: a.id, name: a.name, before: from }));
}
export function changeApply(project, code, from, to, ids) {
  let p = project;
  for (const r of changePreview(project, code, from, ids)) p = setUserValue(p, r.id, code, to);
  const ext = extOf(p), def = ext.fields.find(f => f.code === code);
  if (def && def.type === 'enum' && to !== '' && !(def.options || []).some(o => String(o.value) === String(to))) {
    const stillUsed = Object.values(ext.values).some(r => String(r[code] ?? '') === String(from));
    const options = def.options.filter(o => stillUsed || String(o.value) !== String(from)).concat([{ value: String(to), label: String(to) }]);
    p = withExt(p, { ...ext, fields: ext.fields.map(f => (f.code === code ? { ...f, options } : f)) });
  }
  return p;
}
/** SP-05-26 migration: the soft activity codes (a.codes = [name, short]) become one enumerated user field; a.codes stays (Gantt grouping). */
export function codesToMigrate(project) {
  const names = new Map();
  for (const a of project.activities) if ((a.codes || [])[0]) names.set(a.codes[0], (names.get(a.codes[0]) || 0) + 1);
  return { codes: [...names.keys()], activities: project.activities.filter(a => (a.codes || [])[0]).length };
}
export function migrateCodes(project, code = 'Discipline', name = 'Discipline') {
  const ext = extOf(project), { codes } = codesToMigrate(project);
  let c = code, k = 2; while (ext.fields.some(f => f.code === c)) c = code + (k++);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const def = { code: c, name, type: 'enum', options: codes.map(v => ({ value: cap(v), label: cap(v) })), byFormula: false, formula: '', sumToPhase: '', migrated: true };
  const values = { ...ext.values };
  for (const a of project.activities) if ((a.codes || [])[0]) values[a.id] = { ...(values[a.id] || {}), [c]: cap(a.codes[0]) };
  return withExt(project, { ...ext, fields: [...ext.fields, def], values });
}
