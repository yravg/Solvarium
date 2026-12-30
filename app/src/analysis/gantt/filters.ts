// Hierarchy and filters (SPG-22..25 / F51): expand to level, hide levels, open-ends filters that share the DCMA
// exclusions, dangling filters (F05 task 7), uses-resource filter, invert, show/hide selected, structure switch.
import { openEndInfo } from '../../agent/dcma.js';

export const levelOf = (path: any = undefined) => (path ? String(path).split(' / ').length : 1);

/** Group key of an activity for the chosen row structure: WBS path, first activity code, main resource (OBS) or its site canvas block (blockOf = blockKeys(project)). */
export function groupKeyOf(structure: any = undefined, a: any = undefined, blockOf: any = undefined): any {
  if (structure === 'code') return (a.codes || [])[0] || 'No code';
  if (structure === 'obs') { const k = Object.keys(a.req || {}).sort((x: any, y: any) => (a.req[y] || 0) - (a.req[x] || 0))[0]; return k || 'Unassigned'; }
  if (structure === 'block') return (blockOf && blockOf.get(a.id)) || 'No block';
  return a.wbs || 'Other';
}
/** Activity id -> the name of its site canvas block (project.ext.F193). A task on two blocks takes the first block in drawing order, so the bands stay a partition. */
export function blockKeys(project: any = undefined): any {
  const out = new Map(), blocks = project && project.ext && project.ext.F193 && project.ext.F193.blocks;
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || typeof b.id !== 'string' || !Array.isArray(b.tasks)) continue;
    for (const t of b.tasks) if (typeof t === 'string' && !out.has(t)) out.set(t, (typeof b.name === 'string' && b.name.trim()) || b.id);
  }
  return out;
}
/** Which structures the data can drive. */
export function structuresAvailable(project: any = undefined): any {
  const acts = project.activities;
  return { wbs: acts.some((a: any = undefined) => a.wbs), code: acts.some((a: any = undefined) => (a.codes || []).length), obs: acts.some((a: any = undefined) => Object.keys(a.req || {}).length), block: blockKeys(project).size > 0 };
}

/** Does a group row show, and do its activities? level = depth of the group. */
export function groupVisibility(level: any = undefined, s: any = undefined, collapsedByUser: any = undefined): any {
  const showRow = !((s.hideFrom != null && level >= s.hideFrom) || (s.hideUpTo != null && level <= s.hideUpTo));
  const tooDeep = s.expandLevel != null && level > s.expandLevel;
  const collapsedByLevel = s.expandLevel != null && level === s.expandLevel;
  return { showRow, hidden: tooDeep, collapsed: tooDeep || collapsedByLevel || !!collapsedByUser };
}
/** Ancestors of a WBS path, shallowest first: 'A / B / C' -> ['A','A / B','A / B / C']. */
export const pathChain = (path: any = undefined) => { const parts = String(path).split(' / '); return parts.map((_: any = undefined, i: any = undefined) => parts.slice(0, i + 1).join(' / ')); };
/** A WBS group's name: the P6 WBS name (project.wbsNames) when the import kept one, else the last path segment. */
export const wbsLabel = (project: any = undefined, path: any = undefined) => (project && project.wbsNames && project.wbsNames[path]) || String(path).split(' / ').pop();
/** WBS paths in the tree order of the import (project.wbsOrder: P6 seq_num), paths it does not know keep their order at the end. */
export function sortWbsPaths(project: any = undefined, paths: any = undefined): any {
  const o = project && project.wbsOrder; if (!o) return paths;
  const rank = new Map(o.map((k: any = undefined, i: any = undefined) => [k, i]));
  return paths.map((k: any = undefined, i: any = undefined) => [k, i, rank.has(k) ? rank.get(k) : o.length]).sort((x: any, y: any) => x[2] - y[2] || x[1] - y[1]).map((x: any = undefined) => x[0]);
}
/** Shift-click: expand `key` one level only (its direct children stay collapsed). */
export function expandOneLevel(collapsed: any = undefined, key: any = undefined, allKeys: any = undefined): any {
  const next = { ...collapsed, [key]: false };
  for (const k of allKeys) if (k.startsWith(key + ' / ') && levelOf(k) === levelOf(key) + 1) next[k] = true;
  return next;
}

/**
 * Open-ends sets. noPred / noSucc use the DCMA exclusions (one project start, one project sink are badged,
 * not counted) so counts equal the Validation tab. dangling* are looser and labelled "Dangling":
 * dangling start = no FS/SS predecessor, dangling finish = no FS/SF successor (F05 task 7).
 */
export function openEndSets(project: any = undefined, cpm: any = undefined): any {
  const info = openEndInfo(project, cpm);
  const acts = project.activities;
  const hasPred = new Set(), hasSucc = new Set();
  for (const a of acts) for (const l of a.preds || []) { const t = l.type || 'FS'; if (t === 'FS' || t === 'SS') hasPred.add(a.id); if (t === 'FS' || t === 'SF') hasSucc.add(l.id); }
  return {
    noPred: new Set(info.openStarts.map((a: any = undefined) => a.id)), noSucc: new Set(info.openEnds.map((a: any = undefined) => a.id)),
    start: info.start ? info.start.id : null, sink: info.sink ? info.sink.id : null,
    danglingStart: new Set(acts.filter((a: any = undefined) => !hasPred.has(a.id) && a.dur >= 0).map((a: any = undefined) => a.id)),
    danglingFinish: new Set(acts.filter((a: any = undefined) => !hasSucc.has(a.id)).map((a: any = undefined) => a.id)),
  };
}
export const OPEN_LABEL: Record<string, any> = { none: 'All activities', normal: 'Normal', noPred: 'No predecessor', noSucc: 'No successor', danglingStart: 'Dangling start', danglingFinish: 'Dangling finish' };

/** Filtered activity list. selected = Set of ids for show-only / hide selected. */
export function filterActivities(project: any = undefined, cpm: any = undefined, s: any = undefined, selected: any = undefined): any {
  let list = project.activities;
  const keep = new Set(list.map((a: any = undefined) => a.id));
  if (s.openFilter !== 'none' && s.openFilter !== 'normal') { const sets = openEndSets(project, cpm); const m = sets[s.openFilter] || new Set(); for (const id of [...keep]) if (!m.has(id)) keep.delete(id); }
  if (s.filterRes) for (const a of list) if (!((a.req || {})[s.filterRes] > 0)) keep.delete(a.id);
  if (s.selMode !== 'all' && selected && selected.size) for (const id of [...keep]) { const sel = selected.has(id); if (s.selMode === 'only' ? !sel : sel) keep.delete(id); }
  const active = (s.openFilter !== 'none' && s.openFilter !== 'normal') || !!s.filterRes || (s.selMode !== 'all' && selected && selected.size > 0);
  if (active && s.invertFilter) { const all = new Set(list.map((a: any = undefined) => a.id)); const inv = new Set([...all].filter((id: any = undefined) => !keep.has(id))); return list.filter((a: any = undefined) => inv.has(a.id)); }
  return list.filter((a: any = undefined) => keep.has(a.id));
}
