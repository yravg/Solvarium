// Agent memory (agent/memory/) as the chat uses it: the App is passed in, so state/agentChat.ts stays small. Every function is safe: a memory failure never breaks a turn.
import * as Agent from './agent.js';
import { chipNodeIds } from './brain.js';
import { recall, recordOutcome, migrateLessons } from './memory/index.js';

export type MemoryEngineKind = 'spider' | 'airl' | 'none';

export const memEngine = (app: Record<string, any>): MemoryEngineKind => (app.leveled && app.leveled.ok ? (app.spiderRunOf(app.leveled) && app.spiderOn() ? 'spider' : 'airl') : 'none');

/** the 3 best earlier edits on similar projects for this message; the lessons "Earlier on this scope" already shows are left out */
export function memFor(app: Record<string, any>, p: Record<string, any>, msg: string): Record<string, any>[] {
  try {
    if (!app._memLessons && app.lessons) { app._memLessons = true; migrateLessons(app.lessons.list()); } // once: lessons from before the memory become memories (idempotent)
    const tag = app.agentProjectTag(), shown = app.lessons ? app.lessons.forNodes(chipNodeIds(tag.project, Agent.collectChips(p, msg))).map((l: { id: string }) => l.id) : [];
    return recall({ project: p, engine: memEngine(app) }, msg, 3, { exclude: shown });
  } catch { return []; }
}

/** one Accept / Reject of the proposal at ag.msgs[idx]; returns the stored record (with its id) or null */
export function memRecordFor(app: Record<string, any>, prop: Record<string, any>, ag: Record<string, any>, idx: number, outcome: string, kpi?: Record<string, any>, lessonId?: string): Record<string, any> | null {
  try {
    const userMsg = ag.msgs.slice(0, idx).reverse().find((m: { role: string }) => m.role === 'user');
    return recordOutcome({
      project: app.project, engine: memEngine(app), message: userMsg ? userMsg.text : prop.summary, scope: (ag.msgs[idx].chips || []).map((c: { label?: string; id?: string }) => c.label || c.id),
      edit: { op: prop.kind || 'edit', value: Number.isFinite(prop.value) ? prop.value : undefined, scope: prop.summary, summary: prop.summary }, kpi, outcome, source: 'chat', lessonId,
    });
  } catch { return null; }
}

/** the Accept's step on the undo timeline carries the memory id, so taking the step back marks the memory 'undone' (state/history.ts histMove) */
export function memLink(app: Record<string, any>, rec: { id?: string } | null | undefined, label: string): void {
  const h = app._hist, top = h && h.cursor ? h.steps[h.cursor - 1] : null;
  if (rec && top && !top.memId && top.label === label) top.memId = rec.id;
}
