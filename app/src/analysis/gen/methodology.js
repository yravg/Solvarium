// Intelligent Scheduling S3 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-020 methodology editor, 021 typed relations, 022 copy to children,
// 023 constructive offset; board IS03). Pure: the methodology as tables (the graph canvas comes later). Shape read by generate():
//   methodology = { id, name, items: [{ id, name, level: 1 | 2, parent?, codes: [cost item code], hours?, dailyOutput?, crew?, noScope? }],
//                   links: [{ pred, succ, type: FS | SS | FF | SF, lag, lagType: 'hours' | 'pct', copyToChildren?, constructive?: k }] }
//   costItemList(scope, costItems) -> [{ code, desc, unit, qty, rows, unitCost }] in BoQ order
//   fromCostItems(list, { mode: 'each' | 'one', name?, group? }) -> items (level 2; under a new level-1 group when `group` names one)
//   checkMethodology(m) -> { ok, errors }   unknown or repeated ids, a third level, bad type / lag / offset, a loop of plain links
//   setLink(m, link) / removeLink(m, i) -> m   one relation per (pred, succ, type, offset); setLink replaces the same one
//   methCounts(m) -> { items, groups, relations, copy, constructive }
import { findCycle } from '../../engine/engine.js';

export const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
const slugId = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

export function costItemList(scope = [], costItems = {}) {
  const by = new Map();
  for (const s of scope) {
    if (!by.has(s.code)) by.set(s.code, { code: s.code, desc: s.desc || '', unit: s.unit || '', qty: 0, rows: 0, unitCost: (costItems[s.code] || {}).unitCost ?? null });
    const c = by.get(s.code); c.qty += +s.qty || 0; c.rows++;
  }
  return [...by.values()];
}

export function fromCostItems(list, { mode = 'each', name = '', group = '' } = {}) {
  const g = group ? { id: 'g-' + slugId(group), name: group, level: 1, codes: [] } : null;
  const under = g ? { parent: g.id } : {};
  const items = mode === 'one'
    ? [{ id: slugId(name || list.map(c => c.code).join('-')), name: name || list.map(c => c.desc || c.code).join(', '), level: 2, codes: list.map(c => c.code), ...under }]
    : list.map(c => ({ id: c.code, name: c.desc || c.code, level: 2, codes: [c.code], ...under }));
  return g ? [g, ...items] : items;
}

const linkKey = (l) => [l.pred, l.succ, l.type || 'FS', l.constructive | 0].join('|');

export function setLink(m, link) {
  const l = { type: 'FS', lag: 0, lagType: 'hours', copyToChildren: true, ...link };
  const links = (m.links || []).filter(x => linkKey(x) !== linkKey(l));
  return { ...m, links: [...links, l] };
}

export function removeLink(m, i) { return { ...m, links: (m.links || []).filter((_, k) => k !== i) }; }

export function checkMethodology(m) {
  const errors = [], items = m.items || [], ids = new Map();
  for (const it of items) { if (ids.has(it.id)) errors.push('item ' + it.id + ' appears twice'); ids.set(it.id, it); }
  for (const it of items) if (it.parent) {
    const p = ids.get(it.parent);
    if (!p) errors.push('item ' + it.id + ': no group ' + it.parent);
    else if (p.parent) errors.push('item ' + it.id + ': a group inside a group (two levels only)');
  }
  const groups = new Set(items.filter(i => i.parent).map(i => i.parent));
  (m.links || []).forEach((l, i) => {
    const n = 'relation ' + (i + 1) + ' (' + l.pred + ' -> ' + l.succ + ')';
    if (!ids.has(l.pred) || !ids.has(l.succ)) errors.push(n + ': unknown item');
    else if (l.pred === l.succ && !l.constructive) errors.push(n + ': an item cannot follow itself');
    if (!LINK_TYPES.includes(l.type || 'FS')) errors.push(n + ': type ' + l.type + ' is not FS, SS, FF or SF');
    if (!Number.isFinite(+(l.lag ?? 0))) errors.push(n + ': the lag is not a number');
    if (l.constructive != null && !Number.isInteger(+l.constructive)) errors.push(n + ': the constructive offset is not a whole number');
    if (groups.has(l.pred) || groups.has(l.succ)) errors.push(n + ': links between level-1 groups are not generated yet');
  });
  const plain = (m.links || []).filter(l => !l.constructive && ids.has(l.pred) && ids.has(l.succ));
  const acts = items.map(it => ({ id: it.id, preds: plain.filter(l => l.succ === it.id).map(l => ({ id: l.pred })) }));
  const cyc = findCycle(acts);
  if (cyc) errors.push('the relations loop: ' + (Array.isArray(cyc) ? cyc.join(' -> ') : String(cyc)));
  return { ok: !errors.length, errors };
}

export function methCounts(m) {
  const items = m.items || [], links = m.links || [], groups = new Set(items.filter(i => i.parent).map(i => i.parent));
  return { items: items.filter(i => !groups.has(i.id)).length, groups: groups.size, relations: links.length,
    copy: links.filter(l => !l.constructive && l.copyToChildren !== false).length, constructive: links.filter(l => l.constructive).length };
}
