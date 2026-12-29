// TASKMEMO topics and TASKPROC step descriptions, applied after xerToProject.
// Lives under io/ so readSchedule and the import wizard do not import workspace/.

import { parseXER, memoText } from './xer.js';

import { wasmP6SafeMemo } from '../engine/ioWasmBridge.ts';

export interface P6MemoItem {
  id: string;
  topic: string;
  text: string;
}

export interface P6BpExt {
  memos?: Record<string, P6MemoItem[]>;
  topics?: string[];
  [key: string]: unknown;
}

export interface XerParsedLike {
  tables?: Record<string, { rows?: Record<string, any>[] }>;
}

export interface W4ImportResult {
  project?: {
    activities?: Array<{ id: string; steps?: Array<Record<string, unknown>>; [key: string]: unknown }>;
    ext?: Record<string, unknown>;
    [key: string]: unknown;
  };
  meta?: {
    taskIdMap?: Record<string, string>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

const num = (v: unknown): number => { const n = +(v as number | string); return Number.isFinite(n) ? n : 0; };

export function safeMemo(html: unknown): string {
  const w = wasmP6SafeMemo(String(html == null ? '' : html));
  if (w !== null) return w;
  const raw = String(html == null ? '' : html)
    .replace(/<script\b[^>]*>[\s\S]*?(?:<\/script>|$)/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?(?:<\/style>|$)/gi, '');
  return memoText(raw);
}

export function p6bpExt(project: { ext?: Record<string, unknown> } | null | undefined): P6BpExt {
  const e = project && project.ext && project.ext.P6BP;
  return e && typeof e === 'object' ? (e as P6BpExt) : {};
}

function tables(px: XerParsedLike | null | undefined): Record<string, { rows?: Record<string, any>[] }> {
  return (px && px.tables) || {};
}
const rowsOf = (px: XerParsedLike | null | undefined, name: string): Record<string, any>[] => (tables(px)[name] && tables(px)[name].rows) || [];

export function applyW4Import<T extends W4ImportResult | null | undefined>(result: T, textOrPx: string | XerParsedLike | null | undefined): T {
  if (!result || !result.project) return result;
  const px: XerParsedLike | null = textOrPx && typeof textOrPx === 'object' && textOrPx.tables
    ? textOrPx
    : (typeof textOrPx === 'string' ? parseXER(textOrPx) : null);
  if (!px) return result;
  const idOf: Record<string, string> = (result.meta && result.meta.taskIdMap) || {};
  const project = result.project;
  const byId = new Map((project.activities || []).map(a => [a.id, a]));
  let activities = project.activities;
  let stepped = false;
  const procBy: Record<string, Record<string, any>[]> = {};
  for (const r of rowsOf(px, 'TASKPROC')) {
    const id = idOf[r.task_id];
    if (!id || !byId.has(id)) continue;
    (procBy[id] || (procBy[id] = [])).push(r);
  }
  if (Object.keys(procBy).length) {
    const next = new Map<string, { id: string; steps?: Array<Record<string, unknown>>; [key: string]: unknown }>();
    for (const [id, rows] of Object.entries(procBy)) {
      rows.sort((x, y) => num(x.seq_num) - num(y.seq_num) || num(x.proc_id) - num(y.proc_id));
      const a = byId.get(id)!;
      const steps = (a.steps || []).map((s, i) => {
        const d = safeMemo(rows[i] && rows[i].proc_descr);
        return d ? { ...s, desc: d } : s;
      });
      if (steps.some((s, i) => s !== (a.steps || [])[i])) { next.set(id, { ...a, steps }); stepped = true; }
    }
    if (stepped) activities = (project.activities || []).map(a => next.get(a.id) || a);
  }
  const topic: Record<string, string> = {};
  for (const m of rowsOf(px, 'MEMOTYPE')) topic[m.memo_type_id] = m.memo_type || '';
  const topics: string[] = [];
  for (const name of Object.values(topic)) if (name && !topics.includes(name)) topics.push(name);
  const memos: Record<string, P6MemoItem[]> = {};
  let n = 0;
  for (const m of rowsOf(px, 'TASKMEMO')) {
    const id = idOf[m.task_id];
    if (!id || !byId.has(id)) continue;
    const text = safeMemo(m.task_memo);
    const head = String(topic[m.memo_type_id] || '').trim();
    if (!head && !text) continue;
    (memos[id] || (memos[id] = [])).push({ id: 'p6' + (m.memo_id || n), topic: head, text });
    n++;
  }
  if (!stepped && !n) return result;
  const ext = n ? { ...(project.ext || {}), P6BP: { ...p6bpExt(project), memos, topics } } : project.ext;
  return { ...result, project: { ...project, activities, ...(ext !== project.ext ? { ext } : {}) } };
}
