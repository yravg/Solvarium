export type GridFieldKey =
  | 'name'
  | 'dur'
  | 'pct'
  | 'actualStart'
  | 'actualFinish'
  | 'preds'
  | 'notes';

export type GridColumnKind = 'text' | 'number' | 'percent' | 'date';

export interface GridColumnSpec {
  key: GridFieldKey;
  label: string;
  kind: GridColumnKind;
  align?: 'left' | 'right';
}

export interface GridCoord {
  row: number;
  col: number;
}

export type GridNavAction =
  | { type: 'move'; coord: GridCoord }
  | { type: 'start-edit'; coord: GridCoord; initialChar?: string }
  | { type: 'commit-edit'; coord: GridCoord; moveNext: GridCoord | null }
  | { type: 'cancel-edit'; coord: GridCoord }
  | { type: 'noop' };

export interface GridKeyLike {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

export interface EditableActivityLike {
  id: string;
  name?: string;
  dur?: number;
  remDur?: number;
  pct?: number;
  pctComplete?: number;
  percentComplete?: number;
  status?: string;
  actualStart?: string | number | null;
  actualFinish?: string | number | null;
  notes?: string;
  code?: string;
  wbs?: string;
  cal?: string;
  preds?: Array<{ id: string; type?: string; lag?: number }>;
  req?: Record<string, number>;
  [k: string]: unknown;
}

export interface ScheduleProjectLike {
  activities: EditableActivityLike[];
  horizon?: number;
  defaultCal?: string;
  calendars?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface InlineEditApplyResult {
  ok: boolean;
  project?: ScheduleProjectLike;
  label?: string;
  changed?: boolean;
  error?: string;
}

export const P6_EDITABLE_COLUMNS: readonly GridColumnSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', align: 'left' },
  { key: 'dur', label: 'Duration', kind: 'number', align: 'right' },
  { key: 'pct', label: '% Complete', kind: 'percent', align: 'right' },
  { key: 'actualStart', label: 'Start', kind: 'date', align: 'left' },
  { key: 'actualFinish', label: 'Finish', kind: 'date', align: 'left' },
  { key: 'preds', label: 'Predecessors', kind: 'text', align: 'left' },
  { key: 'notes', label: 'Notes / Code', kind: 'text', align: 'left' },
];

export const PERT_EDITABLE_COLUMNS: readonly GridColumnSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', align: 'left' },
  { key: 'dur', label: 'Duration', kind: 'number', align: 'right' },
  { key: 'preds', label: 'Predecessors', kind: 'text', align: 'left' },
  { key: 'notes', label: 'Notes / Code', kind: 'text', align: 'left' },
];

export function clampCoord(coord: GridCoord, rowCount: number, colCount: number): GridCoord {
  if (rowCount <= 0 || colCount <= 0) return { row: 0, col: 0 };
  return {
    row: Math.max(0, Math.min(rowCount - 1, coord.row)),
    col: Math.max(0, Math.min(colCount - 1, coord.col)),
  };
}

export function moveGridCoord(
  current: GridCoord,
  key: string,
  shiftKey: boolean,
  rowCount: number,
  colCount: number,
): GridCoord | null {
  if (rowCount <= 0 || colCount <= 0) return null;
  const cur = clampCoord(current, rowCount, colCount);
  if (key === 'ArrowUp') return { row: Math.max(0, cur.row - 1), col: cur.col };
  if (key === 'ArrowDown') return { row: Math.min(rowCount - 1, cur.row + 1), col: cur.col };
  if (key === 'ArrowLeft') return { row: cur.row, col: Math.max(0, cur.col - 1) };
  if (key === 'ArrowRight') return { row: cur.row, col: Math.min(colCount - 1, cur.col + 1) };
  if (key === 'Home') return { row: cur.row, col: 0 };
  if (key === 'End') return { row: cur.row, col: colCount - 1 };
  if (key === 'Tab') {
    if (!shiftKey) {
      if (cur.col + 1 < colCount) return { row: cur.row, col: cur.col + 1 };
      if (cur.row + 1 < rowCount) return { row: cur.row + 1, col: 0 };
      return cur;
    }
    if (cur.col > 0) return { row: cur.row, col: cur.col - 1 };
    if (cur.row > 0) return { row: cur.row - 1, col: colCount - 1 };
    return cur;
  }
  return null;
}

export function isDirectEditKey(e: GridKeyLike): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key.length !== 1) return false;
  return e.key !== ' ';
}

export function resolveGridKeyDown(
  state: {
    coord: GridCoord;
    editing: boolean;
    rowCount: number;
    colCount: number;
    canEdit: boolean;
  },
  event: GridKeyLike,
): GridNavAction {
  const { coord, editing, rowCount, colCount, canEdit } = state;
  if (editing) {
    if (event.key === 'Escape') {
      return { type: 'cancel-edit', coord };
    }
    if (event.key === 'Enter') {
      const nextRow = Math.min(Math.max(0, rowCount - 1), coord.row + 1);
      return { type: 'commit-edit', coord, moveNext: { row: nextRow, col: coord.col } };
    }
    if (event.key === 'Tab') {
      const next = moveGridCoord(coord, 'Tab', Boolean(event.shiftKey), rowCount, colCount);
      return { type: 'commit-edit', coord, moveNext: next };
    }
    return { type: 'noop' };
  }

  if (event.key === 'Enter' || event.key === 'F2') {
    if (!canEdit) return { type: 'noop' };
    return { type: 'start-edit', coord };
  }

  if (
    event.key === 'ArrowUp' ||
    event.key === 'ArrowDown' ||
    event.key === 'ArrowLeft' ||
    event.key === 'ArrowRight' ||
    event.key === 'Tab' ||
    event.key === 'Home' ||
    event.key === 'End'
  ) {
    if (event.ctrlKey || event.metaKey || event.altKey) return { type: 'noop' };
    const next = moveGridCoord(coord, event.key, Boolean(event.shiftKey), rowCount, colCount);
    return next ? { type: 'move', coord: next } : { type: 'noop' };
  }

  if (canEdit && isDirectEditKey(event)) {
    return { type: 'start-edit', coord, initialChar: event.key };
  }

  return { type: 'noop' };
}

export function normalizePercentInput(raw: string): number | null {
  const cleaned = String(raw ?? '').replace(/%/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function normalizeDurationInput(raw: string): number | null {
  const cleaned = String(raw ?? '').replace(/d$/i, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

export function normalizeDateInput(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s || s === '—' || s === '-') return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}

export function parseSimplePreds(
  raw: string,
  selfId: string,
  validIds: Set<string>,
): { ok: boolean; links: Array<{ id: string; type: string; lag: number }>; error?: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: true, links: [] };
  const parts = s
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const links: Array<{ id: string; type: string; lag: number }> = [];
  for (const token of parts) {
    const m = /^([A-Za-z0-9._-]+?)(?:(FS|SS|FF|SF))?(?:([+-]\d+))?$/i.exec(token);
    if (!m) return { ok: false, links: [], error: `Invalid predecessor "${token}"` };
    const id = m[1];
    const type = (m[2] || 'FS').toUpperCase();
    const lag = m[3] ? Number(m[3]) : 0;
    if (id === selfId) return { ok: false, links: [], error: `${selfId} cannot depend on itself` };
    if (validIds.size > 0 && !validIds.has(id)) {
      return { ok: false, links: [], error: `Unknown predecessor "${id}"` };
    }
    links.push({ id, type, lag });
  }
  return { ok: true, links };
}

export function applyInlineCellEdit(
  project: ScheduleProjectLike | null | undefined,
  activityId: string,
  field: GridFieldKey,
  rawValue: string,
): InlineEditApplyResult {
  if (!project || !Array.isArray(project.activities)) {
    return { ok: false, error: 'No schedule loaded' };
  }
  const idx = project.activities.findIndex((a) => String(a.id) === String(activityId));
  if (idx < 0) {
    return { ok: false, error: `Activity ${activityId} not found` };
  }
  const oldAct = project.activities[idx];
  const nextAct: EditableActivityLike = { ...oldAct };
  let label = `Edit ${activityId}`;
  let changed = false;

  if (field === 'name') {
    const trimmed = String(rawValue ?? '').trim();
    if (!trimmed) return { ok: false, error: 'Activity name cannot be empty' };
    changed = trimmed !== String(oldAct.name ?? '');
    nextAct.name = trimmed;
    label = `${activityId} name → ${trimmed}`;
  } else if (field === 'dur') {
    const parsed = normalizeDurationInput(rawValue);
    if (parsed == null) return { ok: false, error: `Invalid duration "${rawValue}"` };
    changed = parsed !== Number(oldAct.dur ?? 0);
    nextAct.dur = parsed;
    const pct = Number(oldAct.pctComplete ?? oldAct.percentComplete ?? oldAct.pct ?? 0);
    if (Number.isFinite(pct) && pct > 0 && pct < 100) {
      nextAct.remDur = Math.round(parsed * (1 - pct / 100) * 10) / 10;
    } else if (pct >= 100) {
      nextAct.remDur = 0;
    }
    label = `${activityId} duration → ${parsed}d`;
  } else if (field === 'pct') {
    const pct = normalizePercentInput(rawValue);
    if (pct == null) return { ok: false, error: `Invalid % complete "${rawValue}"` };
    const prevPct = Number(oldAct.pctComplete ?? oldAct.percentComplete ?? oldAct.pct ?? 0);
    changed = pct !== Math.round(prevPct);
    nextAct.pct = pct;
    nextAct.pctComplete = pct;
    nextAct.percentComplete = pct;
    nextAct.phys = pct;
    const dur = Number(oldAct.dur ?? 0);
    const rem = pct >= 100 ? 0 : Math.round(dur * (1 - pct / 100) * 10) / 10;
    nextAct.remDur = rem;
    nextAct.remain = Math.round(rem);
    nextAct.status = pct >= 100 ? 'Complete' : pct > 0 ? 'Active' : 'NotStart';
    nextAct.p6 = { ...((oldAct.p6 as Record<string, unknown>) || {}), phys: pct, remain: Math.round(rem) };
    label = `${activityId} progress → ${pct}%`;
  } else if (field === 'actualStart') {
    const iso = normalizeDateInput(rawValue);
    if (iso == null) return { ok: false, error: 'Use YYYY-MM-DD date format' };
    changed = iso !== String(oldAct.actualStart ?? '');
    if (iso) {
      nextAct.actualStart = iso;
      if (typeof project.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(project.startDate)) {
        const d0 = Date.parse(project.startDate + 'T00:00:00Z');
        const d1 = Date.parse(iso + 'T00:00:00Z');
        if (Number.isFinite(d0) && Number.isFinite(d1)) nextAct.actStart = Math.max(0, Math.round((d1 - d0) / 86400000));
      }
      if (nextAct.status !== 'Complete') nextAct.status = 'Active';
    } else {
      delete nextAct.actualStart;
      delete nextAct.actStart;
    }
    label = `${activityId} actual start → ${iso || 'cleared'}`;
  } else if (field === 'actualFinish') {
    const iso = normalizeDateInput(rawValue);
    if (iso == null) return { ok: false, error: 'Use YYYY-MM-DD date format' };
    changed = iso !== String(oldAct.actualFinish ?? '');
    if (iso) {
      nextAct.actualFinish = iso;
      if (typeof project.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(project.startDate)) {
        const d0 = Date.parse(project.startDate + 'T00:00:00Z');
        const d1 = Date.parse(iso + 'T00:00:00Z');
        if (Number.isFinite(d0) && Number.isFinite(d1)) nextAct.actFinish = Math.max(0, Math.round((d1 - d0) / 86400000));
      }
      nextAct.pct = 100;
      nextAct.pctComplete = 100;
      nextAct.percentComplete = 100;
      nextAct.phys = 100;
      nextAct.remDur = 0;
      nextAct.remain = 0;
      nextAct.status = 'Complete';
      nextAct.p6 = { ...((oldAct.p6 as Record<string, unknown>) || {}), phys: 100, remain: 0 };
    } else {
      delete nextAct.actualFinish;
      delete nextAct.actFinish;
    }
    label = `${activityId} actual finish → ${iso || 'cleared'}`;
  } else if (field === 'preds') {
    const validIds = new Set(project.activities.map((a) => String(a.id)));
    const parsed = parseSimplePreds(rawValue, String(oldAct.id), validIds);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const prevSer = JSON.stringify(
      (oldAct.preds || []).map((p) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })),
    );
    const nextSer = JSON.stringify(parsed.links);
    changed = prevSer !== nextSer;
    nextAct.preds = parsed.links;
    label = `${activityId} predecessors updated`;
  } else if (field === 'notes') {
    const trimmed = String(rawValue ?? '').trim();
    const prevNote = String(oldAct.notes ?? oldAct.code ?? '');
    changed = trimmed !== prevNote;
    nextAct.notes = trimmed;
    nextAct.code = trimmed;
    label = `${activityId} notes updated`;
  }

  if (!changed) {
    return { ok: true, project, label, changed: false };
  }

  const nextActivities = project.activities.slice();
  nextActivities[idx] = nextAct;
  const totalDur = nextActivities.reduce((sum, a) => sum + Number(a.dur || 0), 0);
  const nextHorizon = Math.max(Number(project.horizon || 0), Math.ceil(totalDur * 1.6) + 20);
  const nextProject: ScheduleProjectLike = {
    ...project,
    horizon: nextHorizon,
    activities: nextActivities,
  };
  return { ok: true, project: nextProject, label, changed: true };
}
