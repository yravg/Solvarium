// Knowledge network over the Projects store plus lessons (accepted proposals).
// Pure data: nodes and edges built from schedule structure; the engine is never called.
// Node ids: p:<code>, v:<code>/<version>, w:<code>/<wbs>, a:<code>/<actId>,
// r:<resource name lower> (shared across projects), n:<scope name lower> (shared), l:<lessonId>.
import { STORAGE_KEYS } from '../ids.ts';
import { requireAgentWasm, wasmAgentBrain } from '../engine/agentWasmBridge.ts';
const LKEY = STORAGE_KEYS.lessons;

export interface Lesson {
  id?: string;
  when?: number;
  nodes?: string[];
  project?: string;
  request?: string;
  session?: string;
  impact?: string;
  kind?: string;
  record?: { key?: string };
}

export interface LessonStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createLessons(storage: LessonStore, now: () => number = () => Date.now()) {
  const read = (): Lesson[] => { try { return JSON.parse(storage.getItem(LKEY) || '[]') || []; } catch { return []; } };
  const write = (l: Lesson[]) => { try { storage.setItem(LKEY, JSON.stringify(l.slice(-500))); } catch { /* storage full or blocked: lessons are an aid, not data */ } };
  return {
    list: read,
    add(lesson: Partial<Lesson>) { const l: Lesson = { id: now().toString(36) + Math.random().toString(36).slice(2, 6), when: now(), ...lesson }; write([...read(), l]); return l; },
    forNodes(ids: string[]) { const set = new Set(ids); return read().filter(l => (l.nodes || []).some(n => set.has(n))); },
  };
}

export interface Chip {
  kind?: string;
  id?: string;
  label?: string;
}

export function chipNodeIds(code: string, chips?: Chip[] | null): string[] {
  return requireAgentWasm('chipNodeIds', wasmAgentBrain<string[]>({ fn: 'chip_node_ids', code: String(code || ''), chips: chips || [] }), () => []);
}

export interface BrainResource {
  id?: string;
  name?: string;
}

export interface BrainActivity {
  id?: string;
  name?: string;
  wbs?: string;
  req?: Record<string, unknown>;
  preds?: Array<{ id?: string }>;
}

export interface BrainProject {
  resources?: BrainResource[];
  activities?: BrainActivity[];
}

export interface BrainEntry {
  code?: string;
  name?: string;
  version?: string;
  project?: BrainProject;
  [k: string]: any;
}

export interface BrainNode {
  id: string;
  kind: string;
  label: string;
  degree: number;
}

export interface BrainEdge {
  s: string;
  t: string;
}

export interface Brain {
  nodes: BrainNode[];
  edges: BrainEdge[];
}

export function buildBrain(entries: any[] = [], lessons: any[] = []): Brain {
  return requireAgentWasm('buildBrain', wasmAgentBrain<Brain>({ fn: 'build_brain', entries, lessons }), () => ({ nodes: [], edges: [] }));
}

export function localGraph(brain: Brain, focus: string, hops = 1) {
  return requireAgentWasm('localGraph', wasmAgentBrain<Brain>({ fn: 'local_graph', brain, focus: String(focus || ''), hops }), () => ({ nodes: [], edges: [] }));
}

export interface RefTag {
  project?: string;
  version?: string;
  dataDate?: string;
}

export function refsFor({ tag, chips = [], lessons = [], text = '' }: { tag: RefTag; chips?: Chip[]; lessons?: Lesson[]; text?: string }) {
  return requireAgentWasm(
    'refsFor',
    wasmAgentBrain<Array<{ kind: string; id?: string; label: string; session?: string }>>({ fn: 'refs_for', tag, chips, lessons, text }),
    () => [],
  );
}

export function scopeLessons(lessons: Lesson[] | null | undefined, { code, activities = [], limit = 3 }: { code: string; activities?: BrainActivity[]; limit?: number }) {
  return requireAgentWasm(
    'scopeLessons',
    wasmAgentBrain<Lesson[]>({ fn: 'scope_lessons', lessons: lessons || [], code: String(code || ''), activities, limit }),
    () => [],
  );
}
// One line per lesson as the model brief and the Copy prompt print it: date · project · request → impact.
export const lessonLine = (l: Lesson) => `${new Date(l.when || 0).toISOString().slice(0, 10)} · ${l.project || '—'} · ${String(l.request || '').slice(0, 60)} → ${l.impact || ''}`.trim();
