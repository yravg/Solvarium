// Drag and drop everywhere (U07): the pure rules behind the drag layer (workspace/quick/DndLayer.jsx). A drop is one edit through the one commit
// path, so it is one undo step; each rule says why a drop is refused (viewer role, a milestone cannot carry a crew, a loop) so the cursor and the
// tooltip can say it. Nothing here touches the DOM or the engine's maths: durations and links reuse logic/selectionOps.js and the engine's calendars.
import { addLink } from './selectionOps.js';
import { detectFormat as sniffFormat } from '../../io/readSchedule.js';

// ---------- files ----------
// What a dropped schedule file is, from its name and first bytes (the one sniffer, io/readSchedule.js detectFormat, that the import itself
// reads): the toast names it right after the drop, the import preview then shows the same badge. head = the first bytes as a Uint8Array.
export interface MoveRowsResult {
  project: any;
  changed: number;
  note: string;
}

export interface DropRuleInput {
  kind: 'res' | 'rows' | 'file' | string;
  canEdit: boolean;
  target?: { id?: string; group?: string; milestone?: boolean };
  sourceIds?: string[];
}

export interface DropRuleResult {
  ok: boolean;
  reason: string;
}

export const FORMATS: Record<string, string> = {
  SLV: 'Solvarium container (.slv)',
  YRM: 'Milestonium schedule (.yrm)',
  XLSX: 'Excel workbook (.xlsx / .xlsm)',
  CSV: 'CSV table (.csv)',
  XER: 'Classic Layout XER',
  P6XML: 'Classic Layout XML',
  MSPXML: 'Microsoft Project XML',
  SPJ: 'SDPM Layout JSON',
  SM: 'PSPLIB .sm',
};
export function detectFormat(name: string, head?: Uint8Array | null): { kind: string; label: string | undefined; ext: string | undefined } {
  const { kind } = sniffFormat(head || new Uint8Array(0), name);
  return { kind, label: FORMATS[kind], ext: String(name || '').toLowerCase().split('.').pop() };
}

// ---------- rows: re-order and re-parent ----------
const unchanged = (project: any, note: string): MoveRowsResult => ({ project, changed: 0, note });
const orderOf = (p: any, ids: string[]): any[] => { const s = new Set(ids); return p.activities.filter((a: any) => s.has(a.id)); };

// Move the rows `ids` before / after the row `targetId`; they join the target's WBS phase (re-parent) when it differs.
// where: 'before' | 'after'. Refused when the target is one of the moved rows.
export function moveRows(project: any, ids: string[], targetId: string, where: 'before' | 'after' = 'before'): MoveRowsResult {
  const moved = orderOf(project, ids);
  if (!moved.length) return unchanged(project, 'none');
  if (moved.some((a: any) => a.id === targetId)) return unchanged(project, 'self');
  const target = project.activities.find((a: any) => a.id === targetId);
  if (!target) return unchanged(project, 'missing');
  const rest = project.activities.filter((a: any) => !moved.includes(a));
  const at = rest.indexOf(target) + (where === 'after' ? 1 : 0);
  const wbs = target.wbs;
  const placed = moved.map((a: any) => (wbs !== undefined && (a.wbs || '') !== (wbs || '') ? { ...a, wbs } : a));
  const acts = [...rest.slice(0, at), ...placed, ...rest.slice(at)];
  const same = acts.every((a: any, i: number) => a === project.activities[i] || (a.id === project.activities[i].id && a.wbs === project.activities[i].wbs));
  return same ? unchanged(project, 'same') : { project: { ...project, activities: acts }, changed: moved.length, note: '' };
}

// Drop rows onto a phase: they take its WBS name and go to the end of that phase.
export function reparentRows(project: any, ids: string[], wbs: unknown): MoveRowsResult {
  const moved = orderOf(project, ids);
  if (!moved.length) return unchanged(project, 'none');
  const name = String(wbs || '');
  if (!name) return unchanged(project, 'nophase');
  const rest = project.activities.filter((a: any) => !moved.includes(a));
  let last = -1; rest.forEach((a: any, i: number) => { if ((a.wbs || '') === name) last = i; });
  const placed = moved.map((a: any) => ((a.wbs || '') === name ? a : { ...a, wbs: name }));
  const acts = last < 0 ? [...rest, ...placed] : [...rest.slice(0, last + 1), ...placed, ...rest.slice(last + 1)];
  const same = acts.every((a: any, i: number) => a.id === project.activities[i].id && (a.wbs || '') === (project.activities[i].wbs || ''));
  return same ? unchanged(project, 'same') : { project: { ...project, activities: acts }, changed: moved.length, note: '' };
}

// The keyboard alternative of a row drag: one row up (-1) or down (+1) past its nearest unselected neighbour.
export function stepRows(project: any, ids: string[], dir: number): MoveRowsResult {
  const sel = new Set(ids), acts = project.activities;
  const idx: number[] = acts.map((a: any, i: number) => (sel.has(a.id) ? i : -1)).filter((i: number) => i >= 0);
  if (!idx.length) return unchanged(project, 'none');
  let nb: any = null;
  if (dir < 0) { for (let i = idx[0] - 1; i >= 0; i--) if (!sel.has(acts[i].id)) { nb = acts[i]; break; } } else { for (let i = idx[idx.length - 1] + 1; i < acts.length; i++) if (!sel.has(acts[i].id)) { nb = acts[i]; break; } }
  if (!nb) return unchanged(project, 'edge');
  return moveRows(project, ids, nb.id, dir < 0 ? 'before' : 'after');
}

// ---------- the drop rules ----------
// kind: 'res' (a resource chip), 'rows' (rows being moved), 'file'. target: { id?, group?, milestone? }.  -> { ok, reason }
export function dropRule({ kind, canEdit, target = {}, sourceIds = [] }: DropRuleInput): DropRuleResult {
  if (!canEdit) return { ok: false, reason: 'viewer' };
  if (kind === 'file') return { ok: true, reason: '' };
  if (kind === 'res') {
    if (target.group) return { ok: false, reason: 'phase' };
    if (!target.id) return { ok: false, reason: 'notarget' };
    if (target.milestone) return { ok: false, reason: 'milestone' };
    return { ok: true, reason: '' };
  }
  if (kind === 'rows') {
    if (target.id && sourceIds.includes(target.id)) return { ok: false, reason: 'self' };
    if (!target.id && !target.group) return { ok: false, reason: 'notarget' };
    return { ok: true, reason: '' };
  }
  return { ok: false, reason: 'notarget' };
}

// Which half of a row the pointer is in decides before / after.
export const halfOf = (y: number, top: number, height: number): 'before' | 'after' => (y < top + height / 2 ? 'before' : 'after');

// ---------- bar edge drag (duration) ----------
// The new duration in working days when the finish edge of `id` is dragged `dxDays` calendar days (day grid): the working days of the
// activity's own calendar between its early start and the new finish. At least 1 (a milestone stays a milestone: dur 0 is not draggable).
export function durationFromDrag(project: any, E: any, cpm: any, id: string, dxDays: number): number | null {
  const a = project.activities.find((x: any) => x.id === id);
  if (!a || !(a.dur > 0) || !cpm || cpm.ES[id] == null) return null;
  const cal = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
  const target = Math.round(cpm.EF[id] + dxDays);
  return Math.max(1, E.wdBetween(cal, cpm.ES[id], target));
}

// ---------- link handle drag ----------
// Modifier -> link type: none FS, Shift SS, Alt FF, Shift+Alt SF.
export const linkTypeFor = (m: { shift?: boolean; alt?: boolean } = {}): 'SF' | 'SS' | 'FF' | 'FS' => (m.shift && m.alt ? 'SF' : m.shift ? 'SS' : m.alt ? 'FF' : 'FS');
// The link a handle drop would make, or the reason it is refused ('same' | 'exists' | 'loop' | 'missing').
export function linkPreview(project: any, from: string, to: string, type: string): { ok: boolean; reason: string; project: any } {
  const r = addLink(project, from, to, type, 0);
  return r.ok ? { ok: true, reason: '', project: r.project } : { ok: false, reason: r.reason, project };
}
