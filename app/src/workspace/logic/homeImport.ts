// Home tab step 6 (docs/requirements/home-tab.prd.md HOM-022, 023, 060, 061, 063, 080; boards HM03, HM04, HM07): import errors and the
// import check inside the composer, as plain data. Pure: no React, no DOM, no storage, no clock. The import itself is state/io.js
// (importFile, importPreview, previewConfirm), unchanged; this module only says what the composer shows.
//
// Contract
//   failPanel({ name, message }) -> { title: { key, vals: { name } }, message, note }   HOM-060. message is the reader / guard text
//       unchanged; importFileCore returns "<name>: <text>", so a leading "<name>: " of the file's own name is cut, nothing else.
//   copyDetails({ name, message }) -> string   "<name>\n<message as the panel shows it>" (Copy details)
//   sizeText(bytes) -> { key: 'ws.home.imp_kb', vals: { n: whole KB, at least 1 } } under 1 MiB, else { key: 'ws.home.imp_mb',
//       vals: { n: MiB with one decimal, as text } }   (the same 1024-based units as the upload guard)
//   previewProjects(meta) -> [{ id, shortName, tasks }]   the projects of a multi-project XER worth picking: tasks > 0 and either the
//       subject (meta.projId), one of meta.otherSubjects, or (without that list) not an external-link stub (meta.stubProjects)
//   checkModel(preview) -> null | { kind, badge, name, size, activities, links, dataDate, warnings, lines, more, projects, projId }   HOM-023,
//       from state.importPreview { kind, name, project, meta, file }. links = sum of preds; dataDate = meta.dataDate (its day: an XER's time is cut), else meta.day0, else '—';
//       warnings = count, lines = the first 5, more = the rest; size = sizeText(file.size) or null; projId as text or null;
//       list (WF-T09, an activity list without dates, meta.list of io/activityList.js): { start, finish (the engine's), refused, mapping }, absent otherwise
//   homeView({ narrow, over, phase, preview }) -> { slot, drop, recent }   phase: null | 'reading' | 'failed' (state.homeImport);
//       slot: what sits in the composer: 'drop' (a drag while no Dropzone shows: narrow, HOM-080, or folded by a failure), else 'reading'
//       (narrow only: wide, the progress is the Dropzone row, HM03), else 'fail' (HM04), else 'check' (HM03 Checked), else null.
//       drop: the Dropzone shows (folds while the error panel shows, HOM-060). recent: Recent shows (folds while a file is read, HOM-022)
//   FORMATS: the format list of the HM07 Drop view
//   modelDown(chat, msgs) -> bool   HOM-063: a connected model (chat.value not 'rules') whose last agent reply is marked down: true
//       (state/agentChat.js marks the reply that falls back to the rules after a provider error)
// Refusals: nothing throws; missing input gives the empty answer.

import { mappingText } from '../../io/activityList.ts';

export const FORMATS = ['.xer', '.xml', '.p6xml', '.json', '.sprj', '.xlsx', '.xlsm', '.csv', '.sm'] as const;

export interface FailPanelResult {
  title: { key: 'ws.home.imp_fail_title'; vals: { name: string } };
  message: string;
  note: 'ws.home.imp_fail_kept';
}

export interface SizeTextResult {
  key: 'ws.home.imp_kb' | 'ws.home.imp_mb';
  vals: { n: number | string };
}

export interface PreviewProjectItem {
  id: string | number;
  shortName?: string;
  tasks: number;
  [key: string]: unknown;
}

export interface ImportPreviewMeta {
  stubProjects?: Array<{ id: string | number }>;
  otherSubjects?: Array<{ id: string | number }>;
  projects?: PreviewProjectItem[];
  projId?: string | number | null;
  dataDate?: string;
  day0?: string;
  warnings?: string[];
  list?: { start: unknown; finish: unknown; refused: unknown[]; [key: string]: unknown };
}

export interface ImportPreviewInput {
  kind?: string;
  name?: string;
  project?: { activities?: Array<{ preds?: unknown[] }> } | null;
  meta?: ImportPreviewMeta;
  file?: { size?: number | null } | null;
  [key: string]: unknown;
}

export interface CheckModelResult {
  kind: string;
  badge: string;
  name: string;
  size: SizeTextResult | null;
  activities: number;
  links: number;
  dataDate: string;
  warnings: number;
  lines: string[];
  more: number;
  projects: PreviewProjectItem[];
  projId: string | null;
  list?: { start: unknown; finish: unknown; refused: number; mapping: string };
}

export interface HomeViewResult {
  slot: 'drop' | 'reading' | 'fail' | 'check' | null;
  drop: boolean;
  recent: boolean;
}

const text = (s: unknown): string => (s == null ? '' : String(s));
const own = (name: unknown, message: unknown): string => { const n = text(name), m = text(message); return n && m.startsWith(n + ': ') ? m.slice(n.length + 2) : m; };

export function failPanel(f: { name?: unknown; message?: unknown } | null | undefined): FailPanelResult {
  const name = text(f && f.name);
  return { title: { key: 'ws.home.imp_fail_title', vals: { name } }, message: own(name, f && f.message), note: 'ws.home.imp_fail_kept' };
}

export function copyDetails(f: { name?: unknown; message?: unknown } | null | undefined): string {
  const name = text(f && f.name);
  return name + '\n' + own(name, f && f.message);
}

export function sizeText(bytes: unknown): SizeTextResult {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1048576) return { key: 'ws.home.imp_kb', vals: { n: Math.max(1, Math.round(b / 1024)) } };
  return { key: 'ws.home.imp_mb', vals: { n: (b / 1048576).toFixed(1) } };
}

export function previewProjects(meta: ImportPreviewMeta | null | undefined): PreviewProjectItem[] {
  const m = meta || {};
  const stubIds = new Set((m.stubProjects || []).map(s => String(s.id)));
  const subjIds = m.otherSubjects ? new Set(m.otherSubjects.map(s => String(s.id))) : null;
  return (m.projects || []).filter(x => x.tasks > 0 && (String(x.id) === String(m.projId) || (subjIds ? subjIds.has(String(x.id)) : !stubIds.has(String(x.id)))));
}

export function checkModel(p: ImportPreviewInput | null | undefined): CheckModelResult | null {
  if (!p || !p.project) return null;
  const meta = p.meta || {}, acts = p.project.activities || [], warn = meta.warnings || [];
  return {
    kind: String(p.kind || ''), badge: 'import.fmt_' + String(p.kind || ''), name: text(p.name), size: p.file && p.file.size != null ? sizeText(p.file.size) : null,
    activities: acts.length, links: acts.reduce((n, a) => n + (a.preds ? a.preds.length : 0), 0),
    dataDate: String(meta.dataDate || meta.day0 || '—').replace(/^(\d{4}-\d{2}-\d{2})T.*$/, '$1'), warnings: warn.length, lines: warn.slice(0, 5), more: Math.max(0, warn.length - 5),
    projects: previewProjects(meta), projId: meta.projId == null ? null : String(meta.projId),
    ...(meta.list ? { list: { start: meta.list.start, finish: meta.list.finish, refused: meta.list.refused.length, mapping: mappingText(meta.list as never) } } : {}),
  };
}

export function homeView({ narrow = false, over = false, phase = null, preview = false }: { narrow?: boolean; over?: boolean; phase?: string | null; preview?: unknown } = {}): HomeViewResult {
  const reading = phase === 'reading', drop = phase !== 'failed';
  const slot: HomeViewResult['slot'] = over && (narrow || !drop) ? 'drop' : reading ? (narrow ? 'reading' : null) : !drop ? 'fail' : preview ? 'check' : null;
  return { slot, drop, recent: !reading };
}

export function modelDown(chat: { value?: string } | null | undefined, msgs: Array<{ role?: string; down?: boolean } | null> | null | undefined): boolean {
  if (!chat || !chat.value || chat.value === 'rules' || !Array.isArray(msgs)) return false;
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i] && msgs[i]!.role === 'agent') return msgs[i]!.down === true;
  return false;
}
