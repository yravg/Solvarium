// The project page (PlanLab WS-003 / 004 / 006 / 007 / 010): the Schedules table of one project, the "Open" caret and the saved tags.
// Pure, no React. The F05 Versions tab renders it; scripts/test-pl2-shell.mjs proves it.
//   editorsOf(audit, code, label)        who edited that schedule and when, from the append-only audit trail (projects/auditLog.js)
//   baselineName(ref, projects, code)    the Baseline cell: the schedule a baseline reference points at
//   scheduleRows(row, o)                 one row per schedule, clones (scenarios) and tags as a tree under their source
//   openMenu(r, o)                       the caret beside Open: open in new tab, clone, set baseline, rename, delete (+ why an item is off)
//   tagProblem / saveTag / listTags / tagProject    Save as tag: the current state frozen under a name, kept as a record of its schedule
import { serializeProject, reviveProject } from '../../projects/store.ts';

export interface EditorsSummary {
  editors: string[];
  last: number | null;
}

export interface ScheduleTreeRow {
  key: string;
  kind: 'schedule' | 'clone' | 'tag';
  depth: number;
  id: any;
  ver?: number;
  cid?: any;
  name: string;
  from?: any;
  date: string;
  isOpen?: boolean;
  type?: 'cloned' | 'uploaded';
  outdated?: boolean;
  bookmarks?: number;
  baseline: string;
  editors: string[];
  last: number | null;
}

export interface OpenMenuItem {
  id: 'newtab' | 'clone' | 'baseline' | 'rename' | 'delete';
  disabled: boolean;
  reason: string;
}

const EDITS = new Set(['edit', 'accept', 'undo', 'redo', 'save', 'import']);
export function editorsOf(audit: any[] | null | undefined, code: string, label: string): EditorsSummary {
  const rows = (audit || []).filter(r => r.project === code && r.version === label && r.user && EDITS.has(r.action));
  return { editors: [...new Set<string>(rows.map(r => r.user))], last: rows.reduce((m, r) => Math.max(m, +r.at || 0), 0) || null };
}

export function baselineName(ref: any, projects: any[] | null | undefined, thisCode: string): string {
  if (!ref || !ref.version) return '';
  const code = ref.code || thisCode, p = (projects || []).find(x => x.code === code), c = p && p.cutoffs.find((x: any) => String(x.ver) === String(ref.version));
  return c ? code + ' · ' + c.label + (ref.tag != null ? ' · ' + ref.tagName : '') : code + ' · ' + ref.version + ' ?';
}

// o: { audit, projects, baselines: { cid: ref }, openCid, scenarios: [{ id, name, parent, createdAt, creator }], tags: { cid: [tag] } }
export function scheduleRows(row: any, o: Record<string, any> = {}): ScheduleTreeRow[] {
  const out: ScheduleTreeRow[] = [], sc: any[] = o.scenarios || [];
  const kids = (parent: any, depth: number): void => {
    for (const s of sc.filter(x => (x.parent || null) === parent)) {
      out.push({ key: 's' + s.id, kind: 'clone', depth, id: s.id, name: s.name, date: '', baseline: '', editors: [s.creator === 'agent' ? 'agent' : 'user'], last: s.createdAt || null });
      kids(s.id, depth + 1);
    }
  };
  const ids = new Set(row.cutoffs.map((c: any) => c.id)), newest = (a: any, b: any): number => b.ver - a.ver;
  const add = (c: any, depth: number): void => {
    const e = editorsOf(o.audit, row.code, c.label), isOpen = c.id === o.openCid;
    out.push({ key: 'v' + c.id, kind: 'schedule', depth, id: c.id, ver: c.ver, name: c.label, from: c.from || null, date: c.cutoff_date, isOpen, type: typeOf(c), outdated: outdatedOf(c, o.hashes), bookmarks: bookmarksOf(o.bookmarks, row.code, c.label), baseline: baselineName((o.baselines || {})[c.id], o.projects, row.code), editors: e.editors, last: e.last });
    for (const t of (o.tags || {})[c.id] || []) out.push({ key: 't' + c.id + '.' + t.id, kind: 'tag', depth: depth + 1, id: t.id, cid: c.id, name: t.name, date: c.cutoff_date, baseline: '', editors: t.by ? [t.by] : [], last: t.at || null });
    if (isOpen) kids(null, depth + 1); // scenarios are forks of the schedule on screen
    for (const k of row.cutoffs.filter((x: any) => x.from && x.from.id === c.id).sort(newest)) add(k, depth + 1); // clones from the stored source id
  };
  for (const c of row.cutoffs.filter((x: any) => !(x.from && ids.has(x.from.id))).sort(newest)) add(c, 0); // no stored source (older versions) or it was deleted
  return out;
}

export function openMenu(r: ScheduleTreeRow, { role = 'planner', versions = 1, locked = false }: { role?: string; versions?: number; locked?: boolean } = {}): OpenMenuItem[] {
  const ro = role === 'viewer';
  const it = (id: OpenMenuItem['id'], off: string | false | undefined): OpenMenuItem => ({ id, disabled: !!off, reason: off || '' });
  return [
    it('newtab', r.kind !== 'schedule' && 'schedule_only'),
    it('clone', ro ? 'viewer' : r.kind !== 'schedule' && 'schedule_only'),
    it('baseline', ro ? 'viewer' : r.kind !== 'schedule' ? 'schedule_only' : r.isOpen && 'self'),
    it('rename', ro ? 'viewer' : r.kind !== 'schedule' ? 'schedule_only' : locked && 'locked'),
    it('delete', ro ? 'viewer' : r.kind === 'clone' ? 'schedule_only' : r.kind === 'schedule' && (r.isOpen ? 'open' : versions <= 1 && 'last')),
  ];
}

export const TAG = 'tag';
export function tagProblem(tags: any[] | null | undefined, name: unknown): 'empty' | 'long' | 'duplicate' | null {
  const n = String(name || '').trim();
  return !n ? 'empty' : n.length > 60 ? 'long' : (tags || []).some(t => String(t.name).toLowerCase() === n.toLowerCase()) ? 'duplicate' : null;
}
export const listTags = (store: any, cid: any): any[] => store.loadRecords(cid, TAG).map(({ project: _p, ...t }: any) => t);
// ponytail: a tag is a full copy in the version's records (browser quota); move tags to the server store when schedules get large.
export function saveTag(store: any, cid: any, name: string, { project, startDate = null, by = '', at = Date.now() }: { project: any; startDate?: string | null; by?: string; at?: number }): any {
  const p = tagProblem(store.loadRecords(cid, TAG), name);
  if (p) throw Object.assign(new Error('Tag name: ' + p), { problem: p });
  const { project: _, ...t } = store.saveRecord(cid, TAG, { name: String(name).trim(), at, by, startDate, activities: project.activities.length, project: serializeProject(project) });
  return t;
}
/** The frozen schedule of a tag, engine-ready (null when the tag is gone). */
export function tagProject(store: any, E: any, cid: any, id: any): { project: any; startDate: string | null } | null {
  const t = store.loadRecords(cid, TAG).find((x: any) => x.id === id);
  return t ? { project: reviveProject(E, t.project), startDate: t.startDate } : null;
}

// ---- WS-003: the columns of PlanLab's Schedules table (PRD 5.1) and the right-hand Derived schedules panel
export const COLUMNS: readonly string[] = ['actions', 'name', 'date', 'type', 'editors', 'last', 'baseline', 'outdated', 'bookmarks'];
/** Type column: "Uploaded" unless the schedule was cloned from another */
export const typeOf = (c: any): 'cloned' | 'uploaded' => (c && c.from ? 'cloned' : 'uploaded');
/** Outdated column: a clone whose source changed since the clone was made (hashes are the logic hash, logic/refBooks.js projectHash) */
export const outdatedOf = (c: any, hashes?: Record<string, string> | null): boolean => !!(c && c.from && c.fromHash && hashes && hashes[c.from.id] && hashes[c.from.id] !== c.fromHash);
/** Bookmarks column: saved views (logic/viewState.js) that open this schedule of this project */
export const bookmarksOf = (list: any[] | null | undefined, code: string, label: string): number => (list || []).filter(b => b.view && b.view.project === code && b.view.version === label).length;
/** the Derived schedules panel: schedule rows cloned from `sourceId`, newest first (the empty list is the "No derived schedules found" state) */
export const derivedPanel = (rows: ScheduleTreeRow[], sourceId: any): ScheduleTreeRow[] => rows.filter(r => r.kind === 'schedule' && r.from && r.from.id === sourceId).sort((a, b) => (b.ver ?? 0) - (a.ver ?? 0));
