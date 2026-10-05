// FEAT-15 fixture: the Riverside construction demo with a two-level WBS (1 Groundworks & foundations > 1.1 Excavation, 1.2 Piling, 1.3 Concrete),
// a location user field (Zone A / Zone B), a saved filter, and a method library (A: as planned crew, B: CFA piling rig x0.6, C: precast, D: excavation
// night shift) with assignments on WBS, code, resource, field, filter and activity scopes. Shared by test-methods.mjs and the owner's demo.
import * as E from '../src/engine/engine.js';

const G = 'Groundworks & foundations';
export function buildMethodsDemo({ assign = true } = {}) {
  const p = E.buildConstruction();
  const sub = { A4: 'Excavation', A5: 'Excavation', A6: 'Excavation', A11: 'Excavation', A7: 'Piling', A8: 'Piling', A9: 'Concrete', A10: 'Concrete', A12: 'Concrete', A13: 'Concrete' };
  const zone = { A4: 'Zone A', A7: 'Zone A', A9: 'Zone A', A12: 'Zone A', A14: 'Zone A', A18: 'Zone A', A5: 'Zone B', A8: 'Zone B', A10: 'Zone B', A13: 'Zone B', A15: 'Zone B', A19: 'Zone B' };
  p.activities = p.activities.map(a => ({ ...a, ...(sub[a.id] ? { wbs: G + ' / ' + sub[a.id] } : {}), ...(zone[a.id] ? { fields: { ...(a.fields || {}), location: zone[a.id] } } : {}) }));
  const codes = { [G]: '1', [G + ' / Excavation']: '1.1', [G + ' / Piling']: '1.2', [G + ' / Concrete']: '1.3' };
  const library = [
    { id: 'mA', name: 'A', factor: 1 },
    { id: 'mB', name: 'B', factor: 0.6, crew: { PIL: 1, LAB: 3 }, cost: 4000, simops: 'CFA rig: no piling within 10 m of an open excavation' },
    { id: 'mC', name: 'Precast', days: 4, crewFactor: 1, cost: 6500 },
    { id: 'mD', name: 'Night shift', factor: 0.75, crewFactor: 1, cost: 1500 },
  ];
  const assignList = assign ? [
    { id: 'sW', scope: { kind: 'wbs', path: G }, method: 'mA', alts: ['mD'] },
    { id: 'sP', scope: { kind: 'wbs', path: G + ' / Piling' }, method: 'mA', alts: ['mB', 'mC'] },
    { id: 'sZ', scope: { kind: 'field', field: 'location', value: 'Zone B' }, method: 'mD' },
    { id: 'sX', scope: { kind: 'activity', ids: ['A8'] }, method: 'mC' },
  ] : [];
  p.ext = { ...(p.ext || {}), F21: { codes }, F24: { saved: [{ name: 'Slabs', def: { name: 'Slabs', sel: { mode: 'only', ids: ['A12', 'A13'] } } }] }, OPT: { methods: { library, assign: assignList } } };
  return p;
}
