// F09 object tables (W-14, W-52): materials (F59), cost components (F32) and cost centres (F58) as table views. Rows are read from
// project.ext[...] through each model's normaliser; an edit goes through the model's own update function (its rules and error texts), and the
// edited model is written back with withExt, so a table can never store what the owning window would refuse. Pure; tableEngine dispatches here.
// ASSUMED: Spider documents no field codes for these object tables, so the alternative name is the field name.
import { normalizeMaterials, updateMaterial, TYPES } from './materials.js';
import { normalizeModel, updateComponent, BASES } from './costModel.js';
import { normalizeCentres, updateCentre } from './costCentres.js';
import { withExt, extOf } from './resModel.js';

const opt = (list) => list.map(v => ({ value: v, label: v }));
// field = [key, name, type, extra]; a field without `editable` is computed or a flag (booleans stay in their own windows)
const OBJECTS = {
  materials: {
    ext: 'F59', norm: normalizeMaterials, list: (m) => m.materials, update: updateMaterial,
    cols: ['code', 'name', 'unit', 'type', 'price', 'opening'],
    fields: [['code', 'Code', 'text', { editable: true, w: 80, frozen: true }], ['name', 'Material', 'text', { editable: true, w: 200, frozen: true }], ['unit', 'Unit', 'text', { editable: true, w: 60 }],
      ['type', 'Type', 'enum', { editable: true, w: 90, options: opt(TYPES) }], ['price', 'Price', 'number', { editable: true, w: 70 }], ['opening', 'Opening stock', 'number', { editable: true, w: 90 }], ['flag', 'Flag', 'text', { editable: true, w: 80 }]],
  },
  components: {
    ext: 'F32', norm: normalizeModel, list: (m) => m.components, update: updateComponent,
    cols: ['code', 'name', 'basis', 'unitCost', 'quantity', 'discount'],
    fields: [['code', 'Code', 'text', { editable: true, w: 80, frozen: true }], ['name', 'Cost component', 'text', { editable: true, w: 220, frozen: true }], ['basis', 'Basis', 'enum', { editable: true, w: 80, options: opt(BASES) }],
      ['unitCost', 'Unit cost', 'number', { editable: true, w: 80 }], ['quantity', 'Quantity', 'number', { editable: true, w: 80 }], ['discount', 'Discount %', 'number', { editable: true, w: 80 }],
      ['formula', 'Formula', 'text', { editable: true, w: 200 }], ['currency', 'Currency', 'text', { editable: true, w: 70 }], ['capital', 'Capital', 'bool', { w: 60 }], ['funding', 'Funding', 'bool', { w: 60 }], ['sched', 'Cost-constrained', 'bool', { w: 90 }], ['risk', 'In cost risk', 'bool', { w: 80 }]],
  },
  centres: {
    ext: 'F58', norm: normalizeCentres, list: (m) => m.centres, update: updateCentre,
    cols: ['code', 'name', 'short', 'incSpend', 'incProfit', 'members'],
    fields: [['code', 'Code', 'text', { editable: true, w: 80, frozen: true }], ['name', 'Cost centre', 'text', { editable: true, w: 220, frozen: true }], ['short', 'Short name', 'text', { editable: true, w: 90 }],
      ['incSpend', 'In spend', 'bool', { w: 70 }], ['incProfit', 'In profit', 'bool', { w: 70 }], ['members', 'Members', 'number', { w: 70, get: (c) => (c.members || []).length }]],
  },
};
export const OBJECT_VIEWS = Object.keys(OBJECTS);
export const objectCols = (view) => OBJECTS[view].cols;

/** The fields of an object view; `F` is tableEngine's field maker. */
export const objectFields = (view, F) => OBJECTS[view].fields.map(([key, name, type, o]) => F(key, name, name, 'primary', type, o));

/** The rows (the model's own objects, each with its id); a project that never opened the owning window shows the same defaults the window does. */
export const objectRows = (view, project) => { const d = OBJECTS[view]; return d.list(d.norm(extOf(project, d.ext), project)); };

/** Write one cell: a number field must be a number, code and name are required, the rest is the model's own rule. -> { project, error } */
export function editObject(view, project, id, key, text) {
  const d = OBJECTS[view], f = d.fields.find(x => x[0] === key), fail = (error) => ({ project, error });
  if (!f || !f[3].editable) return fail((f ? f[1] : key) + ' is computed: it cannot be edited here');
  let v = String(text == null ? '' : text).trim();
  if (f[2] === 'number') { const n = Number(v); if (v === '' || !Number.isFinite(n)) return fail(f[1] + ' must be a number'); v = n; }
  else if ((key === 'code' || key === 'name') && !v) return fail(f[1] + ' is required');
  const r = d.update(d.norm(extOf(project, d.ext), project), id, { [key]: v });
  return r.ok ? { project: withExt(project, d.ext, r.model), error: '' } : fail(r.error);
}
