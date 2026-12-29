// Knowledge network over the Projects store plus lessons (accepted proposals).
// Pure data: nodes and edges built from schedule structure; the engine is never called.
// Node ids: p:<code>, v:<code>/<version>, w:<code>/<wbs>, a:<code>/<actId>,
// r:<resource name lower> (shared across projects), n:<scope name lower> (shared), l:<lessonId>.
import { STORAGE_KEYS } from '../ids.js';
const LKEY = STORAGE_KEYS.lessons;
const low = (s: any) => String(s || '').toLowerCase();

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

// Chips from agent.js: { kind: 'wbs'|'activity'|'resource'|'name'|'code', id, label }.
// Every chip also yields a project-free "n:" node so the same scope name links projects.
export function chipNodeIds(code: string, chips?: Chip[] | null) {
  const out: string[] = [];
  for (const c of chips || []) {
    const k = c.kind === 'wbs' ? 'w' : c.kind === 'activity' ? 'a' : c.kind === 'resource' ? 'r' : null;
    if (k === 'r') out.push('r:' + low(c.label || c.id));
    else if (k) out.push(k + ':' + code + '/' + c.id);
    out.push('n:' + low(c.label || c.id));
  }
  return [...new Set(out)];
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
  const nodes = new Map<string, BrainNode>(); const edges: BrainEdge[] = []; const seen = new Set<string>();
  const node = (id: string, kind: string, label: string) => { if (!nodes.has(id)) nodes.set(id, { id, kind, label, degree: 0 }); return id; };
  const edge = (s: string, t: string) => { const k = s + '>' + t; if (seen.has(k)) return; seen.add(k); edges.push({ s, t }); const sn = nodes.get(s); const tn = nodes.get(t); if (sn) sn.degree++; if (tn) tn.degree++; };
  for (const { code, name, version, project } of entries) {
    const p = node('p:' + (code || ''), 'project', name || code || '');
    const v = node('v:' + (code || '') + '/' + version, 'version', version || 'current'); edge(p, v);
    const resName = (rid: string) => { const r = ((project || {}).resources || []).find((x: any) => x.id === rid); return r ? (r.name || r.id) : rid; };
    for (const r of (project || {}).resources || []) node('r:' + low(r.name || r.id), 'resource', r.name || r.id || '');
    for (const a of (project || {}).activities || []) {
      const aid = node('a:' + code + '/' + a.id, 'activity', a.id + ' ' + a.name);
      if (a.wbs) { const w = node('w:' + code + '/' + a.wbs, 'wbs', a.wbs); edge(v, w); edge(w, aid); edge(w, node('n:' + low(a.wbs), 'scope', a.wbs)); }
      else edge(v, aid);
      for (const rid of Object.keys(a.req || {})) edge(aid, node('r:' + low(resName(rid)), 'resource', resName(rid) || ''));
    }
    for (const a of (project || {}).activities || []) for (const pr of a.preds || []) if (nodes.has('a:' + code + '/' + pr.id)) edge('a:' + code + '/' + pr.id, 'a:' + code + '/' + a.id);
  }
  for (const l of lessons) {
    const id = node('l:' + l.id, 'lesson', (l.project ? l.project + ' · ' : '') + (l.request || '').slice(0, 40));
    for (const n of l.nodes || []) { if (!nodes.has(n)) node(n, n.startsWith('n:') ? 'scope' : n.startsWith('r:') ? 'resource' : n.startsWith('w:') ? 'wbs' : 'activity', n.slice(n.indexOf(':') + 1)); edge(id, n); }
  }
  return { nodes: [...nodes.values()], edges };
}

export function localGraph(brain: Brain, focus: string, hops = 1) {
  const keep = new Set([focus]);
  for (let h = 0; h < hops; h++) {
    const add: string[] = [];
    for (const e of brain.edges) { if (keep.has(e.s)) add.push(e.t); if (keep.has(e.t)) add.push(e.s); }
    add.forEach(id => keep.add(id));
  }
  return { nodes: brain.nodes.filter(n => keep.has(n.id)), edges: brain.edges.filter(e => keep.has(e.s) && keep.has(e.t)) };
}

export interface RefTag {
  project?: string;
  version?: string;
  dataDate?: string;
}

export function refsFor({ tag, chips = [], lessons = [], text = '' }: { tag: RefTag; chips?: Chip[]; lessons?: Lesson[]; text?: string }) {
  const refs: Array<{ kind: string; id?: string; label: string; session?: string }> = [{ kind: 'version', label: [tag.project, tag.version, tag.dataDate ? 'dd ' + tag.dataDate : ''].filter(Boolean).join(' · ') }];
  for (const c of chips) refs.push({ kind: c.kind || 'chip', id: c.id, label: c.label || c.id || '' });
  for (const l of lessons) refs.push({ kind: 'lesson', id: l.id, session: l.session, label: `${l.project} · ${String(l.request || '').slice(0, 32)} → ${l.impact}` });
  if (/\bDCMA\b/.test(text)) refs.push({ kind: 'check', label: 'DCMA 11 checks' });
  return refs;
}

// "Earlier on this scope" for a set of activities of the open project (risk identification): the lessons whose
// nodes touch one of the activities, their WBS phase, or the scope name of that phase (the project-free n: node,
// so a lesson learned on another project with the same phase name surfaces too). A lesson that is itself a
// 'risks' analysis run is left out (the next run is compared with it separately). Newest first, at most `limit`.
export function scopeLessons(lessons: Lesson[] | null | undefined, { code, activities = [], limit = 3 }: { code: string; activities?: BrainActivity[]; limit?: number }) {
  const want = new Set<string>();
  for (const a of activities) {
    want.add('a:' + code + '/' + a.id);
    if (a.wbs) { want.add('w:' + code + '/' + a.wbs); want.add('n:' + low(a.wbs)); }
  }
  return (lessons || [])
    .filter(l => !(l.kind === 'analysis' && l.record && l.record.key === 'risks') && (l.nodes || []).some(n => want.has(n)))
    .sort((a, b) => (b.when || 0) - (a.when || 0) || String(a.id).localeCompare(String(b.id)))
    .slice(0, limit);
}
// One line per lesson as the model brief and the Copy prompt print it: date · project · request → impact.
export const lessonLine = (l: Lesson) => `${new Date(l.when || 0).toISOString().slice(0, 10)} · ${l.project || '—'} · ${String(l.request || '').slice(0, 60)} → ${l.impact || ''}`.trim();
