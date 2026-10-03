// Drag and drop rules (U07): what a drop would do, decided before it happens, as pure functions. The DOM layer (workspace/kit/DropLayer.jsx) only reads the
// pointer and the element under it; every outcome, every refusal and its reason is here and node-tested. Every accepted drop is a plan whose edited project
// goes through api.commit(edited, label): ONE undo step (the toast offers Undo; Ctrl+Z always works). Esc cancels natively: nothing is written.
//
//   MIME                           the drag types the app uses ('application/x-ws-row' rows, 'application/x-ws-res' a resource chip)
//   fileCheck(name)                -> { ok, fmt?, reason? }       the schedule files the importers read; anything else says what is accepted
//   rowDrop(project, ids, target, mods, o)       target = { kind: 'row', id, after } | { kind: 'phase', wbs }; mods = { shift, ctrl }
//                                  -> { ok, reason?, mode: 'move'|'copy', edited, label, text }   move = re-order / re-parent (WBS only), Shift = re-order only, Ctrl = copy
//   resourceDrop(project, cpm, aid, resId, mods, o)    -> { ok, reason?, plan, preview, text }     Alt = replace instead of add
//   resourceDropText(prev, t) / rowDropText(r, t)      the label under the pointer
import * as QE from './quickEdit.js';

export const MIME = Object.freeze({ row: 'application/x-ws-row', res: 'application/x-ws-res' });

const FORMATS = { xer: 'P6 XER', xml: 'P6 / MS Project XML', xlsx: 'Excel', xlsm: 'Excel', sm: 'PSPLIB', json: 'Spider JSON', sprj: 'Spider project' };
export const ACCEPTED = Object.keys(FORMATS).map(e => '.' + e);
export function fileCheck(name) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
  const ext = m ? m[1].toLowerCase() : '';
  return FORMATS[ext] ? { ok: true, ext, fmt: FORMATS[ext] } : { ok: false, ext, reason: 'type' };
}

const byId = (p) => new Map(p.activities.map(a => [a.id, a]));

export function rowDrop(project, ids, target, mods = {}, o = {}) {
  const m = byId(project), list = (ids || []).filter(i => m.has(i));
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!list.length) return { ok: false, reason: 'missing' };
  if (!target) return { ok: false, reason: 'target' };
  if (target.kind === 'row' && list.includes(target.id)) return { ok: false, reason: 'self' };
  if (target.kind === 'row' && !m.has(target.id)) return { ok: false, reason: 'missing' };
  if (target.kind === 'phase' && !project.activities.some(a => (a.wbs || '') === (target.wbs || ''))) return { ok: false, reason: 'phase' };
  if (mods.ctrl) {
    const at = target.kind === 'row' ? (target.after ? target.id : prevOf(project, target.id, list)) : lastOfPhase(project, target.wbs);
    const dup = QE.duplicateActivities(project, list, { role: o.role, after: at });
    if (!dup.ok) return dup;
    return { ok: true, mode: 'copy', edited: dup.edited, ids: dup.ids, label: dup.label, text: { ids: list, copy: true } };
  }
  let cur = project, first = null, last = null; const from = (m.get(list[0]).wbs || null);
  for (let i = 0; i < list.length; i++) {
    const tg = i === 0 ? (target.kind === 'row' ? (target.after ? { after: target.id } : { before: target.id }) : { wbs: target.wbs }) : { after: list[i - 1] };
    const r = QE.moveRow(cur, list[i], tg, { role: o.role, keepWbs: !!mods.shift });
    if (!r.ok) { if (r.reason === 'same' && list.length > 1) continue; return r; }
    cur = r.edited; if (!first) first = r; last = r;
  }
  if (!first) return { ok: false, reason: 'same' };
  const idx = cur.activities.findIndex(a => a.id === list[0]), after = cur.activities[idx - 1] || null, before = cur.activities[idx + list.length] || null;
  return {
    ok: true, mode: 'move', edited: cur, reparented: !mods.shift && first.reparented, from, to: first.wbs,
    label: list.length === 1 ? first.label : 'Move ' + list.length + ' activities', ids: list,
    text: { ids: list, from, to: mods.shift ? from : first.wbs, after: after ? after.id : '', before: before && !list.includes(before.id) ? before.id : '', reparented: !mods.shift && first.reparented },
  };
}
const prevOf = (p, id, skip) => { const i = p.activities.findIndex(a => a.id === id); for (let k = i - 1; k >= 0; k--) if (!skip.includes(p.activities[k].id)) return p.activities[k].id; return null; };
const lastOfPhase = (p, wbs) => { let at = null; for (const a of p.activities) if ((a.wbs || '') === (wbs || '')) at = a.id; return at; };

export function resourceDrop(project, cpm, aid, resId, mods = {}, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!aid) return { ok: false, reason: 'phase' };
  const a = project.activities.find(x => x.id === aid);
  if (!a) return { ok: false, reason: 'missing' };
  const pv = QE.assignPreview(project, cpm, [aid], resId, { replace: !!mods.alt, units: o.units || 1 });
  if (!pv.ok) return { ok: false, reason: pv.reason };
  return { ok: true, plan: pv.plan, edited: pv.plan.edited, label: pv.plan.label, preview: pv, text: { res: resId, units: pv.units, aid, name: a.name, replace: pv.replace, peakBefore: pv.peakBefore, peakAfter: pv.peakAfter, cap: pv.cap, overBefore: pv.overBefore, overAfter: pv.overAfter } };
}
