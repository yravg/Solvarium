// G41 element milestones (ALICE M-05). Pure. Stored on the project as ext.F187.milestones.
import { solveCPM } from '../engine/engine.js';

export interface MilestoneConstraint {
  type: string;
  day: number;
}

export interface MilestonePin {
  id: string | number;
  slot: 'cstr' | 'cstr2';
  prev: MilestoneConstraint | null;
}

export interface StoredMilestone {
  id: string;
  elements: Array<string | number>;
  locked: boolean;
  at: number | null;
  pins: MilestonePin[];
}

export interface ElementMilestoneRow {
  id: string;
  elements: Array<string | number>;
  activities: string[];
  open: Array<string | number>;
  day: number | null;
  locked: boolean;
  late: number;
}

export interface MilestoneActivity {
  id: string;
  cstr?: MilestoneConstraint;
  cstr2?: MilestoneConstraint;
  [k: string]: unknown;
}

export interface MilestoneProject {
  activities?: MilestoneActivity[];
  ext?: {
    F187?: {
      milestones?: unknown;
      [k: string]: unknown;
    };
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export type LinksInput = any;

const elsOf = (list: unknown): Array<string | number> => {
  const out: Array<string | number> = [], seen = new Set<string | number>();
  for (const e of (Array.isArray(list) ? list : []) as unknown[]) {
    if ((typeof e !== 'string' && typeof e !== 'number') || e === '' || seen.has(e)) continue;
    seen.add(e); out.push(e);
    if (out.length >= 200000) break;
  }
  return out;
};
const plain = (c: unknown): MilestoneConstraint | null => {
  const o = c as { type?: unknown; day?: unknown } | null | undefined;
  return o && o.type ? { type: String(o.type), day: (Number(o.day) | 0) } : null;
};

function listOf(project: MilestoneProject | null | undefined): StoredMilestone[] {
  const raw = project && project.ext && project.ext.F187 && project.ext.F187.milestones;
  if (!Array.isArray(raw)) return [];
  const out: StoredMilestone[] = [], seen = new Set<string>();
  for (const m of raw as Array<Record<string, unknown>>) {
    if (!m || typeof m.id !== 'string' || !m.id || seen.has(m.id)) continue;
    seen.add(m.id);
    const pins = (Array.isArray(m.pins) ? m.pins : [])
      .filter((p): p is { id: string | number; slot: 'cstr' | 'cstr2'; prev?: unknown } =>
        !!p && typeof p === 'object' && ((p as Record<string, unknown>).slot === 'cstr' || (p as Record<string, unknown>).slot === 'cstr2') && (typeof (p as Record<string, unknown>).id === 'string' || typeof (p as Record<string, unknown>).id === 'number'))
      .slice(0, 200000);
    out.push({
      id: m.id.slice(0, 40),
      elements: elsOf(m.elements),
      locked: !!m.locked,
      at: m.at == null || !Number.isFinite(Number(m.at)) ? null : Number(m.at),
      pins: pins.map((p) => ({ id: p.id, slot: p.slot, prev: plain(p.prev) })),
    });
  }
  return out;
}

function put<T extends MilestoneProject>(project: T, milestones: StoredMilestone[], activities?: MilestoneActivity[]): T {
  const ext = { ...(project.ext || {}), F187: { ...((project.ext && project.ext.F187) || {}), milestones } };
  return (activities ? { ...project, activities, ext } : { ...project, ext }) as T;
}

function actList(links: LinksInput, el: string | number): string[] {
  const src = links && typeof links === 'object' && 'byId' in links && links.byId ? links.byId : links;
  if (!src) return [];
  let v: unknown;
  if (src instanceof Map) v = src.has(el) ? src.get(el) : src.has(String(el)) ? src.get(String(el)) : src.get(Number(el));
  else {
    const rec = src as Record<string, unknown>;
    v = rec[el as string] != null ? rec[el as string] : rec[String(el)];
  }
  if (v == null || v === '') return [];
  return (Array.isArray(v) ? v : [v]).filter((x): x is string => x != null && x !== '').map(String);
}

const nextId = (list: StoredMilestone[]): string =>
  'm' + (list.reduce((n, m) => Math.max(n, Number((/^m(\d+)$/.exec(m.id) || [])[1]) || 0), 0) + 1);

export function elementMilestones(project: any, links: LinksInput): ElementMilestoneRow[] {
  const list = listOf(project);
  if (!list.length) return [];
  const cpm = solveCPM(project) as { ok?: boolean; F?: Record<string, number> } | null;
  const F = cpm && cpm.ok && cpm.F ? cpm.F : {};
  const known = new Set<string>(((project && project.activities) || []).map((a: any) => a.id));
  return list.map((m) => {
    const activities: string[] = [], open: Array<string | number> = [];
    for (const e of m.elements) {
      const ids = actList(links, e).filter((id) => known.has(id));
      if (!ids.length) open.push(e); else activities.push(...ids);
    }
    const uniq = [...new Set(activities)];
    let day: number | null = null;
    for (const id of uniq) {
      const f = F[id];
      if (f == null || !Number.isFinite(+f)) continue;
      day = day == null ? +f : Math.max(day, +f);
    }
    const locked = !!(m.locked && m.at != null);
    return {
      id: m.id,
      elements: m.elements.slice(),
      activities: uniq,
      open,
      day,
      locked,
      late: locked && day != null && m.at != null && day > m.at ? day - m.at : 0,
    };
  });
}

export function addMilestone(project: any, elements: Array<string | number>): { project: any; id: string } {
  const list = listOf(project), id = nextId(list);
  return { project: put(project, [...list, { id, elements: elsOf(elements), locked: false, at: null, pins: [] }]), id };
}

export function lockMilestone(project: any, links: LinksInput, id: string): { project: any; ok: boolean; id: string } {
  const list = listOf(project), m = list.find((x) => x.id === id);
  if (!m || m.locked) return { project, ok: !!m && !!m.locked, id };
  const row = elementMilestones(project, links).find((r) => r.id === id);
  if (!row || row.day == null) return { project, ok: false, id };
  const want = new Set(row.activities), pins: MilestonePin[] = [];
  const activities = (project.activities || []).map((a: any) => {
    if (!want.has(a.id)) return a;
    const mark: MilestoneConstraint = { type: 'FNLT', day: row.day as number };
    if (!plain(a.cstr)) { pins.push({ id: a.id, slot: 'cstr', prev: null }); return { ...a, cstr: mark }; }
    if (!plain(a.cstr2)) { pins.push({ id: a.id, slot: 'cstr2', prev: plain(a.cstr2) }); return { ...a, cstr2: mark }; }
    return a;
  });
  if (!pins.length) return { project, ok: false, id };
  const milestones = list.map((x) => (x.id === id ? { ...x, locked: true, at: row.day, pins } : x));
  return { project: put(project, milestones, activities), ok: true, id };
}

export function unlockMilestone(project: any, id: string): { project: any; ok: boolean; id: string } {
  const list = listOf(project), m = list.find((x) => x.id === id);
  if (!m || !m.locked) return { project, ok: false, id };
  const pins = new Map(m.pins.map((p) => [p.id + '\0' + p.slot, p]));
  const activities = (project.activities || []).map((a: any) => {
    let n: MilestoneActivity | null = null;
    for (const slot of ['cstr', 'cstr2'] as const) {
      const p = pins.get(a.id + '\0' + slot);
      if (!p) continue;
      if (!n) n = { ...a };
      if (p.prev) n![slot] = { type: p.prev.type, day: p.prev.day | 0 };
      else delete n![slot];
    }
    return n || a;
  });
  const milestones = list.map((x) => (x.id === id ? { ...x, locked: false, at: null, pins: [] } : x));
  return { project: put(project, milestones, activities), ok: true, id };
}
