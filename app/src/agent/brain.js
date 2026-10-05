// Knowledge network over the Projects store plus lessons (accepted proposals).
// Pure data: nodes and edges built from schedule structure; the engine is never called.
// Node ids: p:<code>, v:<code>/<version>, w:<code>/<wbs>, a:<code>/<actId>,
// r:<resource name lower> (shared across projects), n:<scope name lower> (shared), l:<lessonId>.
import { STORAGE_KEYS } from '../ids.js';
const LKEY = STORAGE_KEYS.lessons;
const low = (s) => String(s || '').toLowerCase();

export function createLessons(storage, now = () => Date.now()) {
  const read = () => { try { return JSON.parse(storage.getItem(LKEY) || '[]') || []; } catch { return []; } };
  const write = (l) => { try { storage.setItem(LKEY, JSON.stringify(l.slice(-500))); } catch { /* storage full or blocked: lessons are an aid, not data */ } };
  return {
    list: read,
    add(lesson) { const l = { id: now().toString(36) + Math.random().toString(36).slice(2, 6), when: now(), ...lesson }; write([...read(), l]); return l; },
    forNodes(ids) { const set = new Set(ids); return read().filter(l => (l.nodes || []).some(n => set.has(n))); },
  };
}

// Chips from agent.js: { kind: 'wbs'|'activity'|'resource'|'name'|'code', id, label }.
// Every chip also yields a project-free "n:" node so the same scope name links projects.
export function chipNodeIds(code, chips) {
  const out = [];
  for (const c of chips || []) {
    const k = c.kind === 'wbs' ? 'w' : c.kind === 'activity' ? 'a' : c.kind === 'resource' ? 'r' : null;
    if (k === 'r') out.push('r:' + low(c.label || c.id));
    else if (k) out.push(k + ':' + code + '/' + c.id);
    out.push('n:' + low(c.label || c.id));
  }
  return [...new Set(out)];
}

export function buildBrain(entries, lessons = []) {
  const nodes = new Map(); const edges = []; const seen = new Set();
  const node = (id, kind, label) => { if (!nodes.has(id)) nodes.set(id, { id, kind, label, degree: 0 }); return id; };
  const edge = (s, t) => { const k = s + '>' + t; if (seen.has(k)) return; seen.add(k); edges.push({ s, t }); nodes.get(s).degree++; nodes.get(t).degree++; };
  for (const { code, name, version, project } of entries) {
    const p = node('p:' + code, 'project', name || code);
    const v = node('v:' + code + '/' + version, 'version', version || 'current'); edge(p, v);
    const resName = (rid) => { const r = (project.resources || []).find(x => x.id === rid); return r ? (r.name || r.id) : rid; };
    for (const r of project.resources || []) node('r:' + low(r.name || r.id), 'resource', r.name || r.id);
    for (const a of project.activities || []) {
      const aid = node('a:' + code + '/' + a.id, 'activity', a.id + ' ' + a.name);
      if (a.wbs) { const w = node('w:' + code + '/' + a.wbs, 'wbs', a.wbs); edge(v, w); edge(w, aid); edge(w, node('n:' + low(a.wbs), 'scope', a.wbs)); }
      else edge(v, aid);
      for (const rid of Object.keys(a.req || {})) edge(aid, node('r:' + low(resName(rid)), 'resource', resName(rid)));
    }
    for (const a of project.activities || []) for (const pr of a.preds || []) if (nodes.has('a:' + code + '/' + pr.id)) edge('a:' + code + '/' + pr.id, 'a:' + code + '/' + a.id);
  }
  for (const l of lessons) {
    const id = node('l:' + l.id, 'lesson', (l.project ? l.project + ' · ' : '') + (l.request || '').slice(0, 40));
    for (const n of l.nodes || []) { if (!nodes.has(n)) node(n, n.startsWith('n:') ? 'scope' : n.startsWith('r:') ? 'resource' : n.startsWith('w:') ? 'wbs' : 'activity', n.slice(n.indexOf(':') + 1)); edge(id, n); }
  }
  return { nodes: [...nodes.values()], edges };
}

export function localGraph(brain, focus, hops = 1) {
  const keep = new Set([focus]);
  for (let h = 0; h < hops; h++) {
    const add = [];
    for (const e of brain.edges) { if (keep.has(e.s)) add.push(e.t); if (keep.has(e.t)) add.push(e.s); }
    add.forEach(id => keep.add(id));
  }
  return { nodes: brain.nodes.filter(n => keep.has(n.id)), edges: brain.edges.filter(e => keep.has(e.s) && keep.has(e.t)) };
}

export function refsFor({ tag, chips = [], lessons = [], text = '' }) {
  const refs = [{ kind: 'version', label: [tag.project, tag.version, tag.dataDate ? 'dd ' + tag.dataDate : ''].filter(Boolean).join(' · ') }];
  for (const c of chips) refs.push({ kind: c.kind, id: c.id, label: c.label || c.id });
  for (const l of lessons) refs.push({ kind: 'lesson', id: l.id, session: l.session, label: `${l.project} · ${String(l.request || '').slice(0, 32)} → ${l.impact}` });
  if (/\bDCMA\b/.test(text)) refs.push({ kind: 'check', label: 'DCMA 11 checks' });
  return refs;
}

// "Earlier on this scope" for a set of activities of the open project (risk identification): the lessons whose
// nodes touch one of the activities, their WBS phase, or the scope name of that phase (the project-free n: node,
// so a lesson learned on another project with the same phase name surfaces too). A lesson that is itself a
// 'risks' analysis run is left out (the next run is compared with it separately). Newest first, at most `limit`.
export function scopeLessons(lessons, { code, activities = [], limit = 3 }) {
  const want = new Set();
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
export const lessonLine = (l) => `${new Date(l.when || 0).toISOString().slice(0, 10)} · ${l.project || '—'} · ${String(l.request || '').slice(0, 60)} → ${l.impact || ''}`.trim();
