// WF-T01: a second schedule file in the same Home drop (homeDrop.planBatch `compare`) is not left out: it waits as a composer chip that offers
// "Compare with the open schedule". This module runs that compare on the existing version machinery, then answers in the thread:
//   - a later revision of the open project (state/projects.js projUpdateMatch: activity-ID overlap with the open project, not blocked) ->
//     saved as "Update N" of it (projAddAsUpdate, dated by the file's data date), opened, and the question asked of it ("what changed since
//     last update" by default: the WF-T03 period update between the two saved versions);
//   - anything else (another project, the open schedule not saved as a project) -> the two schedules are compared as they stand (the same
//     WF-T03 period-update answer, older data date first), and the dropped file then opens as its own project.
// Nothing is applied to the open schedule; every number in the answer comes from the period update / CPM (agent/answersApp.js).
//
// Contract
//   compareRoute({ active, match }) -> 'update' | 'apart'   pure. active: projActive() or null; match: projUpdateMatch() or null
//   byDataDate(a, b) -> [older, newer]                      pure. a / b: { dataDate: 'yyyy-mm-dd…' | '' }; a stays first on a tie or no date
//   compareDropped(app, entry, question = '', refs = []) -> Promise<{ ok, route?, reason? }>
//     entry: state.homeCompare { file, name }. Sets homeCompare.phase 'working', clears the chip on success, 'failed' + message on a refusal.
//     A file waiting in the import check is imported first (previewConfirm) and its filing awaited (app.projAfterFiling: the parent prompt too).
// Refusals: an unreadable or empty file, or a save the store refuses, ends as { ok: false, reason } and the chip says why; nothing throws.
import { readSchedule } from '../io/readSchedule.js';
import { guardUpload } from '../io/uploadGuard.ts';
import { requireAgentWasm, wasmAgentCompareDrop } from '../engine/agentWasmBridge.ts';

export const DEFAULT_Q = 'What changed since last update?';

export interface ActiveProjectInfo {
  project?: { id?: string | number; code?: string };
}

export interface ProjectUpdateMatch {
  projectId: string | number;
  code?: string;
  blocked?: boolean;
  shared?: number;
  total?: number;
}

export type CompareRouteKind = 'update' | 'apart';

export interface DatedRevision {
  dataDate?: string | null;
  [key: string]: unknown;
}

export interface DroppedFileEntry {
  file: { arrayBuffer: () => Promise<ArrayBuffer> };
  name: string;
}

export interface CompareDroppedApp {
  project?: { name?: string; activities?: unknown[]; [key: string]: unknown };
  _custom?: { meta?: { dataDate?: string } } | null;
  state: {
    homeCompare?: { file?: unknown; phase?: string; message?: string } | null;
    importPreview?: unknown;
    projUi?: { error?: string } | null;
    projRows?: Array<{ id: string | number; cutoffs?: Array<{ id: string | number }> }>;
    startDate?: string;
  };
  setState: (updater: (s: CompareDroppedApp['state']) => unknown, cb?: () => void) => void;
  previewConfirm?: () => void;
  projAfterFiling?: (cb: () => void) => void;
  projActive?: () => ActiveProjectInfo | null;
  projUpdateMatch?: (project: unknown) => Promise<ProjectUpdateMatch | null>;
  projAddAsUpdate: (projectId: string | number, payload: { project: unknown; meta: unknown }) => Promise<{ id: string | number; label?: string } | null>;
  projOpen: (row: unknown, cutoffId: string | number) => Promise<boolean>;
  agentPush: (msg: Record<string, unknown>) => void;
  agentSend: (q: string, who: string, opts?: { refs?: unknown[] }) => Promise<unknown>;
  importFile: (file: unknown, opts?: { toProject?: boolean }) => Promise<unknown>;
}

export type CompareDroppedResult =
  | { ok: true; route: CompareRouteKind }
  | { ok: false; reason: string };

export function compareRoute({ active = null, match = null }: { active?: ActiveProjectInfo | null; match?: ProjectUpdateMatch | null } = {}): CompareRouteKind {
  return requireAgentWasm(
    'compareRoute',
    wasmAgentCompareDrop<CompareRouteKind>({
      fn: 'compare_route',
      active: active ? { id: active.project?.id != null ? String(active.project.id) : null, code: active.project?.code ?? null } : null,
      match: match ? { projectId: String(match.projectId), code: match.code ?? null, blocked: Boolean(match.blocked), shared: match.shared ?? 0, total: match.total ?? 0 } : null,
    }),
    () => 'apart',
  );
}

export function byDataDate<T extends DatedRevision>(a: T, b: T): [T, T] {
  const swap = requireAgentWasm(
    'byDataDate',
    wasmAgentCompareDrop<boolean>({
      fn: 'by_data_date',
      a: { key: 'a', dataDate: a?.dataDate ?? null },
      b: { key: 'b', dataDate: b?.dataDate ?? null },
    }),
    () => false,
  );
  return swap ? [b, a] : [a, b];
}

const iso = (s: unknown): string => (/^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(0, 10) : '');

export async function compareDropped(
  app: CompareDroppedApp,
  entry: DroppedFileEntry,
  question = '',
  refs: unknown[] = [],
): Promise<CompareDroppedResult> {
  const set = (x: { phase: string; message: string } | null): void => app.setState(s => ({ homeCompare: s.homeCompare && s.homeCompare.file === entry.file ? (x ? { ...s.homeCompare, ...x } : null) : s.homeCompare }));
  const fail = (reason: string): CompareDroppedResult => { set({ phase: 'failed', message: reason }); return { ok: false, reason }; };
  set({ phase: 'working', message: '' });
  let read: { project?: { activities?: unknown[] }; meta?: { dataDate?: string; day0?: string } } | null;
  try {
    const buf = await entry.file.arrayBuffer(), bad = guardUpload(new Uint8Array(buf), entry.name) as string | null;
    if (bad) return fail(bad);
    read = readSchedule(buf, entry.name, {}) as { project?: { activities?: unknown[] }; meta?: { dataDate?: string; day0?: string } } | null;
  } catch (e) { return fail((e instanceof Error && e.message) || String(e)); }
  if (!read || !read.project || !(read.project.activities || []).length) return fail('no activities to compare');
  if (app.state.importPreview && app.previewConfirm) app.previewConfirm(); // the first file of the drop is imported before it is compared
  await new Promise<void>(res => (app.projAfterFiling ? app.projAfterFiling(res) : res())); // the first file is filed as a project first (state/io.js finishImport), after the parent prompt when one opens
  await new Promise<void>(res => app.setState(st => st, res)); // the filed project's rows and the open dataset are committed before projActive reads them
  const q = String(question || '').trim() || DEFAULT_Q, active = app.projActive ? app.projActive() : null;
  const match = active && app.projUpdateMatch ? await app.projUpdateMatch(read.project) : null;
  if (compareRoute({ active, match }) === 'update' && match) {
    const v = await app.projAddAsUpdate(match.projectId, { project: read.project, meta: read.meta });
    if (!v) return fail((app.state.projUi && app.state.projUi.error) || 'the version was not saved');
    await new Promise<void>(res => app.setState(st => st, res)); // the rows with the new version are committed (projOpen falls back to the latest cutoff it knows)
    const row = (app.state.projRows || []).find(r => r.id === match.projectId && (r.cutoffs || []).some(c => c.id === v.id));
    if (!row || !(await app.projOpen(row, v.id))) return fail((app.state.projUi && app.state.projUi.error) || 'the new version did not open');
    set(null);
    app.agentPush({ role: 'agent', text: `**${entry.name}** is a later update of ${match.code}: saved as **${v.label}** (data date ${iso(read.meta && read.meta.dataDate) || '—'}) and opened. ${match.shared} of ${match.total} activity IDs match.`, chips: [], mode: 'rules' });
    await app.agentSend(q, 'planner', { refs });
    return { ok: true, route: 'update' };
  }
  // not a later update of the open project: the two schedules as they stand, older data date first, then the dropped file opens on its own
  const open = { key: 'open', label: String((app.project && app.project.name) || 'open schedule'), project: app.project, startDate: app.state.startDate, dataDate: iso(app._custom && app._custom.meta && app._custom.meta.dataDate) };
  const dropped = { key: 'dropped', label: entry.name, project: read.project, startDate: iso(read.meta && read.meta.day0) || app.state.startDate, dataDate: iso(read.meta && read.meta.dataDate) };
  const { answerTurn } = await import('./answersApp.ts');
  const r = (await answerTurn(app, DEFAULT_Q, { revs: byDataDate(open, dropped) })) as { reply: { text: string; [key: string]: unknown } } | null;
  const why = !active ? 'The open schedule is not saved as a project, so the dropped file cannot be its next update.'
    : match && match.blocked ? `It matches ${match.code}, which is read-only here.`
    : `It is not a later update of ${active.project?.code}${match ? '' : ' (too few activity IDs match)'}.`;
  set(null);
  await app.importFile(entry.file, { toProject: true }); // opening a schedule starts its own thread (state/schedule.js initDataset), so the answer lands after it
  app.agentPush({ role: 'user', text: q });
  app.agentPush(r ? { ...r.reply, text: `**${entry.name}** compared with **${open.label}**. ${why} It is now open as its own project.\n\n${r.reply.text}` }
    : { role: 'agent', text: `**${entry.name}** could not be compared with the open schedule. ${why} It is now open as its own project.`, chips: [], mode: 'rules' });
  return { ok: true, route: 'apart' };
}
