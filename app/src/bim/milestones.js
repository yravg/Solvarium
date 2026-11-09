// G41 element milestones (ALICE M-05). Pure. Stored on the project as ext.F187.milestones.
// Lives here, next to links.js, because a milestone is a set of model elements and its day is the latest finish of the
// activities those elements are linked to. links is linksOf().byId (one activity per element) or a Map/object whose
// value may be a list when one element has several activities. An element with no entry is reported and never given
// an activity. ALICE elementsOf is the other model: it groups by recipe element or WBS, not by the express id the
// 3D view selects, so it is not the map this uses.
//   elementMilestones(project, links) -> [{ id, elements, activities, open, day, locked, late }]
//     day = max CPM finish (exclusive) of the linked activities, or null when none are linked.
//     late = days past the locked day (0 when unlocked or on time).
//   addMilestone(project, elements) -> { project, id }
//   lockMilestone(project, links, id) -> { project, ok }
//     writes Finish On or Before (FNLT) at that day into a free constraint slot and remembers the previous value.
//   unlockMilestone(project, id) -> { project, ok }
//     puts back only the slots lock wrote.
// The engine caps late dates with FNLT and does not move AIRL placement (FNLT is soft). A replay of the plan that
// set the day therefore finishes on that day; a later slip stays visible as late, with the late date still capped.
import { solveCPM } from '../engine/engine.js';

const elsOf = (list) => {
  const out = [], seen = new Set();
  for (const e of list || []) {
    if ((typeof e !== 'string' && typeof e !== 'number') || e === '' || seen.has(e)) continue;
    seen.add(e); out.push(e);
    if (out.length >= 200000) break;
  }
  return out;
};
const plain = (c) => (c && c.type ? { type: String(c.type), day: c.day | 0 } : null);

function listOf(project) {
  const raw = project && project.ext && project.ext.F187 && project.ext.F187.milestones;
  if (!Array.isArray(raw)) return [];
  const out = [], seen = new Set();
  for (const m of raw) {
    if (!m || typeof m.id !== 'string' || !m.id || seen.has(m.id)) continue;
    seen.add(m.id);
    const pins = (Array.isArray(m.pins) ? m.pins : []).filter(p => p && (p.slot === 'cstr' || p.slot === 'cstr2') && (typeof p.id === 'string' || typeof p.id === 'number')).slice(0, 200000);
    out.push({
      id: m.id.slice(0, 40), elements: elsOf(m.elements), locked: !!m.locked,
      at: m.at == null || !Number.isFinite(+m.at) ? null : +m.at,
      pins: pins.map(p => ({ id: p.id, slot: p.slot, prev: plain(p.prev) })),
    });
  }
  return out;
}

function put(project, milestones, activities) {
  const ext = { ...(project.ext || {}), F187: { ...((project.ext && project.ext.F187) || {}), milestones } };
  return activities ? { ...project, activities, ext } : { ...project, ext };
}

function actList(links, el) {
  const src = links && links.byId ? links.byId : links;
  if (!src) return [];
  let v;
  if (src instanceof Map) v = src.has(el) ? src.get(el) : src.has(String(el)) ? src.get(String(el)) : src.get(Number(el));
  else v = src[el] != null ? src[el] : src[String(el)];
  if (v == null || v === '') return [];
  return (Array.isArray(v) ? v : [v]).filter(x => x != null && x !== '');
}

const nextId = (list) => 'm' + (list.reduce((n, m) => Math.max(n, Number((/^m(\d+)$/.exec(m.id) || [])[1]) || 0), 0) + 1);

/** the milestone rows. `links` keys are the element ids (express id, or a GlobalId if that is what the caller stored). */
export function elementMilestones(project, links) {
  const list = listOf(project);
  if (!list.length) return [];
  const cpm = solveCPM(project), F = cpm && cpm.ok ? cpm.F : {};
  const known = new Set(((project && project.activities) || []).map(a => a.id));
  return list.map(m => {
    const activities = [], open = [];
    for (const e of m.elements) {
      const ids = actList(links, e).filter(id => known.has(id));
      if (!ids.length) open.push(e); else activities.push(...ids);
    }
    const uniq = [...new Set(activities)];
    let day = null;
    for (const id of uniq) { const f = F[id]; if (f == null || !Number.isFinite(+f)) continue; day = day == null ? +f : Math.max(day, +f); }
    const locked = !!(m.locked && m.at != null);
    return { id: m.id, elements: m.elements.slice(), activities: uniq, open, day, locked, late: locked && day != null && day > m.at ? day - m.at : 0 };
  });
}

export function addMilestone(project, elements) {
  const list = listOf(project), id = nextId(list);
  return { project: put(project, [...list, { id, elements: elsOf(elements), locked: false, at: null, pins: [] }]), id };
}

export function lockMilestone(project, links, id) {
  const list = listOf(project), m = list.find(x => x.id === id);
  if (!m || m.locked) return { project, ok: !!m && !!m.locked, id };
  const row = elementMilestones(project, links).find(r => r.id === id);
  if (!row || row.day == null) return { project, ok: false, id };
  const want = new Set(row.activities), pins = [];
  const activities = (project.activities || []).map(a => {
    if (!want.has(a.id)) return a;
    const mark = { type: 'FNLT', day: row.day };
    if (!plain(a.cstr)) { pins.push({ id: a.id, slot: 'cstr', prev: null }); return { ...a, cstr: mark }; }
    if (!plain(a.cstr2)) { pins.push({ id: a.id, slot: 'cstr2', prev: plain(a.cstr2) }); return { ...a, cstr2: mark }; }
    return a;
  });
  if (!pins.length) return { project, ok: false, id };
  const milestones = list.map(x => (x.id === id ? { ...x, locked: true, at: row.day, pins } : x));
  return { project: put(project, milestones, activities), ok: true, id };
}

export function unlockMilestone(project, id) {
  const list = listOf(project), m = list.find(x => x.id === id);
  if (!m || !m.locked) return { project, ok: false, id };
  const pins = new Map(m.pins.map(p => [p.id + '\0' + p.slot, p]));
  const activities = (project.activities || []).map(a => {
    let n = null;
    for (const slot of ['cstr', 'cstr2']) {
      const p = pins.get(a.id + '\0' + slot);
      if (!p) continue;
      n = n || { ...a };
      if (p.prev) n[slot] = { type: p.prev.type, day: p.prev.day | 0 };
      else delete n[slot];
    }
    return n || a;
  });
  const milestones = list.map(x => (x.id === id ? { ...x, locked: false, at: null, pins: [] } : x));
  return { project: put(project, milestones, activities), ok: true, id };
}
