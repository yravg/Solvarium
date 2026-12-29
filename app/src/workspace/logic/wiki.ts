// Workspace wiki and knowledge base (KB-001..006). One plain-JSON store (kept per user in localStorage by the KB window: loadWiki / saveWiki), pure functions
// over it, node-testable. Pages (workspace and personal spaces, tree, comments, history), facts with citations, conflicts that keep every version and
// never pick a winner, an errata index keyed by the wrong string, and links from specification facts to activities. Skills are wiki pages too (skills.js).
//
// ponytail: facts come from "Key: value" lines (and "[hh:mm:ss] Speaker: Key: value" in minutes), not from language models; a connector (SharePoint, mail)
// would feed ingestDocument the same { name, revision, text } shape.
import { STORAGE_KEYS } from '../../ids.ts';
export const SPACES = ['workspace', 'personal'];
export const KEY = STORAGE_KEYS.wiki;

export const newWiki = (now = new Date().toISOString()) => {
  const w: any = { v: 1, seq: 0, pages: [], comments: [], facts: [], decisions: {}, errata: [], links: [], pending: [], routines: [], routineRuns: [] };
  const add = (space: string, title: string, kind: string, body: string, parent: string | null = null) => addPage(w, { space, title, kind, body, parent }, { type: 'system', name: 'Solvarium' }, now);
  add('workspace', 'Agent instructions', 'instructions', 'Instructions the agent reads before it acts on this workspace. Write rules in plain sentences.');
  add('workspace', 'Skills', 'folder', 'Skills are wiki pages: When to use, Not for, What it decides, Scoring, Configuration, plus code that runs in the sandbox.');
  add('workspace', 'How this wiki works with the agent', 'page', 'The agent reads the instruction pages and the matching skill page before it acts. Every answer that uses a fact cites its document and revision. When two sources disagree it asks you; it never picks one.');
  add('personal', 'My agent instructions', 'instructions', 'Instructions for you only.');
  add('personal', 'My skills', 'folder', 'Skills only you can see and run.');
  return w;
};

const nid = (w: any, p: string) => p + (++w.seq);
const byId = (list: any[], id: string) => list.find(x => x.id === id) || null;
const actorOf = (a: any) => a || { type: 'human', name: 'user' };

// ---------------------------------------------------------------- pages (KB-001)
export function addPage(w: any, d: any, actor?: any, now?: any) {
  if (!d || !String(d.title || '').trim()) throw new Error('a page needs a title');
  if (!SPACES.includes(d.space || 'workspace')) throw new Error('space is workspace or personal');
  if (d.parent && !byId(w.pages, d.parent)) throw new Error('parent page not found');
  const a = actorOf(actor);
  const p = { id: nid(w, 'p'), space: d.space || 'workspace', parent: d.parent || null, title: d.title.trim(), kind: d.kind || 'page', body: d.body || '', rev: 1, by: a.name, at: now, history: [] as any[], skill: d.skill || null };
  w.pages.push(p);
  return p;
}
export function editPage(w: any, id: string, patch: any, actor?: any, now?: any) {
  const p = byId(w.pages, id); if (!p) throw new Error('page not found');
  const a = actorOf(actor);
  p.history.push({ rev: p.rev, title: p.title, body: p.body, by: p.by, at: p.at }); // the old revision is kept, never overwritten
  if (patch.title != null) p.title = String(patch.title).trim() || p.title;
  if (patch.body != null) p.body = String(patch.body);
  if (patch.parent !== undefined) p.parent = patch.parent;
  p.rev++; p.by = a.name; p.at = now;
  return p;
}
export function restoreRevision(w: any, id: string, rev: number, actor?: any, now?: any) {
  const p = byId(w.pages, id), h = p && p.history.find((x: any) => x.rev === rev);
  if (!h) throw new Error('revision not found');
  return editPage(w, id, { title: h.title, body: h.body }, actor, now); // a restore is a new revision, so history stays linear
}
export const getPage = (w: any, id: string) => byId(w.pages, id);
export const pageHistory = (w: any, id: string) => { const p = byId(w.pages, id); return p ? [...p.history, { rev: p.rev, title: p.title, body: p.body, by: p.by, at: p.at, current: true }].sort((a: any, b: any) => b.rev - a.rev) : []; };
export function tree(w: any, space: string) {
  const kids = (parent: string | null): any[] => w.pages.filter((p: any) => p.space === space && p.parent === parent).map((p: any) => ({ page: p, children: kids(p.id) }));
  return kids(null);
}
export function deletePage(w: any, id: string) {
  const gone = new Set([id]); let grew = true;
  while (grew) { grew = false; for (const p of w.pages) if (p.parent && gone.has(p.parent) && !gone.has(p.id)) { gone.add(p.id); grew = true; } }
  w.pages = w.pages.filter((p: any) => !gone.has(p.id)); w.comments = w.comments.filter((c: any) => !gone.has(c.page));
  return gone.size;
}
export function search(w: any, q: any, space?: string) {
  const t = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!t.length) return [];
  return w.pages.filter((p: any) => !space || p.space === space).map((p: any) => {
    const hay = (p.title + ' ' + p.body).toLowerCase();
    return { page: p, score: t.reduce((s, k) => s + (p.title.toLowerCase().includes(k) ? 3 : 0) + (hay.includes(k) ? 1 : 0), 0) };
  }).filter((r: any) => r.score >= t.length).sort((a: any, b: any) => b.score - a.score).map((r: any) => r.page);
}
export function addComment(w: any, pageId: string, text: any, actor?: any, now?: any) {
  if (!byId(w.pages, pageId)) throw new Error('page not found');
  if (!String(text || '').trim()) throw new Error('a comment needs text');
  const c = { id: nid(w, 'c'), page: pageId, text: String(text).trim(), by: actorOf(actor).name, at: now };
  w.comments.push(c); return c;
}
export const commentsOf = (w: any, pageId: string) => w.comments.filter((c: any) => c.page === pageId);

// ---------------------------------------------------------------- facts with citations (KB-002)
const norm = (s: any) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normVal = (s: any) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/[.,;]+$/, '').trim();

/** doc: { id?, name, revision, kind: 'upload'|'sharepoint'|'minutes'|'schedule', text, meeting? }. Returns the new facts (each with its citation). */
export function ingestDocument(w: any, doc: any, now?: any) {
  if (!doc || !doc.name || !doc.revision || typeof doc.text !== 'string') throw new Error('a document needs name, revision and text');
  const out: any[] = [];
  doc.text.split(/\r?\n/).forEach((raw: string, i: number) => {
    let line = raw.trim(), ts: string | null = null;
    const m = /^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(?:[^:]{1,40}:\s*)?(.*)$/.exec(line);
    if (m && doc.kind === 'minutes') { ts = m[1]; line = m[2]; }
    const kv = /^([A-Za-z][^:]{1,60}):\s*(\S.*)$/.exec(line);
    if (!kv) return;
    const f = { id: nid(w, 'f'), key: norm(kv[1]), label: kv[1].trim(), value: kv[2].trim(), cite: { doc: doc.name, revision: String(doc.revision), loc: ts ? 'at ' + ts : 'line ' + (i + 1), kind: doc.kind || 'upload', ...(doc.meeting ? { meeting: doc.meeting } : {}), ...(ts ? { timestamp: ts } : {}) }, at: now };
    if (w.facts.some((x: any) => x.key === f.key && normVal(x.value) === normVal(f.value) && x.cite.doc === f.cite.doc && x.cite.revision === f.cite.revision && x.cite.loc === f.cite.loc)) return; // re-ingesting the same revision adds nothing
    w.facts.push(f); out.push(f);
  });
  return out;
}
export const citeText = (f: any) => `${f.cite.doc} rev ${f.cite.revision}, ${f.cite.loc}${f.cite.meeting ? ', ' + f.cite.meeting : ''}`;

// ---------------------------------------------------------------- conflicts: keep every version, label each, attach the settling question (KB-003)
export function conflicts(w: any) {
  const groups = new Map<string, any[]>();
  for (const f of w.facts) { if (!groups.has(f.key)) groups.set(f.key, []); groups.get(f.key)!.push(f); }
  const out: any[] = [];
  for (const [key, fs] of groups) {
    const vals = new Set(fs.map(f => normVal(f.value)));
    if (vals.size < 2) continue;
    const dec = w.decisions[key] || null;
    out.push({ key, label: fs[0].label, versions: fs.map(f => ({ factId: f.id, value: f.value, label: citeText(f), cite: f.cite })),
      question: `${fs[0].label}: ${[...new Set(fs.map(f => f.value))].join(' or ')}? Which document governs, ${fs.map(f => f.cite.doc + ' rev ' + f.cite.revision).join(' or ')}?`, decision: dec });
  }
  return out;
}
/** A human records which version governs; every version stays listed (nothing is deleted or merged). */
export function decideConflict(w: any, key: string, factId: string | number, actor?: any, now?: any) {
  const a = actorOf(actor);
  if (a.type !== 'human') throw new Error('only a person settles a conflict');
  const c = conflicts(w).find(x => x.key === key); if (!c) throw new Error('no conflict on that key');
  if (!c.versions.some((v: any) => v.factId === factId)) throw new Error('that version is not part of the conflict');
  w.decisions[key] = { factId, by: a.name, at: now };
  return w.decisions[key];
}

// ---------------------------------------------------------------- errata (KB-004)
/** Corrects a typo inline and files the wrong string in the errata index. */
export function correctFact(w: any, factId: string, right: any, actor?: any, now?: any, note = '') {
  const f = byId(w.facts, factId); if (!f) throw new Error('fact not found');
  const e = { id: nid(w, 'e'), wrong: f.value, right: String(right), fact: f.id, key: f.key, cite: f.cite, note, by: actorOf(actor).name, at: now };
  f.value = String(right); w.errata.push(e); return e;
}
export function addErratum(w: any, d: any, actor?: any, now?: any) {
  if (!d || !d.wrong || d.right == null) throw new Error('an erratum needs the wrong and the right string');
  const e = { id: nid(w, 'e'), wrong: String(d.wrong), right: String(d.right), fact: null, key: null, cite: d.cite || null, note: d.note || '', by: actorOf(actor).name, at: now };
  w.errata.push(e); return e;
}
export const searchErrata = (w: any, q: any) => { const s = String(q || '').toLowerCase().trim(); return s ? w.errata.filter((e: any) => e.wrong.toLowerCase().includes(s)) : []; };

// ---------------------------------------------------------------- specification -> activity links (KB-006)
export function linkSpec(w: any, d: any, project: any) {
  if (!d || !d.activityId) throw new Error('a link needs an activity');
  if (!project.activities.some((a: any) => a.id === d.activityId)) throw new Error('activity ' + d.activityId + ' is not in the open project');
  const src = d.factId ? byId(w.facts, d.factId) : d.pageId ? byId(w.pages, d.pageId) : null;
  if (!src) throw new Error('the specification (fact or page) was not found');
  if (w.links.some((l: any) => l.activityId === d.activityId && l.factId === (d.factId || null) && l.pageId === (d.pageId || null))) return null;
  const l = { id: nid(w, 'l'), activityId: d.activityId, factId: d.factId || null, pageId: d.pageId || null, note: d.note || '' };
  w.links.push(l); return l;
}
export function specsFor(w: any, activityId: string) {
  return w.links.filter((l: any) => l.activityId === activityId).map((l: any) => ({ ...l, fact: l.factId ? byId(w.facts, l.factId) : null, page: l.pageId ? byId(w.pages, l.pageId) : null }));
}
export const unlinkSpec = (w: any, id: string) => { const n = w.links.length; w.links = w.links.filter((l: any) => l.id !== id); return n !== w.links.length; };

// ---------------------------------------------------------------- the agent answers from the knowledge base (KB-005)
const STOP = new Set(['what', 'which', 'the', 'is', 'are', 'of', 'for', 'a', 'an', 'and', 'to', 'in', 'on', 'does', 'do', 'how', 'many', 'much', 'our', 'we', 'my', 'it', 'be']);
const toks = (s: any) => norm(s).split(' ').filter(t => t && !STOP.has(t));
/** Facts whose key words all appear in the question. */
export function matchFacts(w: any, question: any) {
  const q = new Set(toks(question));
  return w.facts.filter((f: any) => { const k = toks(f.key); return k.length && k.every(t => q.has(t)); });
}
/**
 * -> null (nothing in the knowledge base) | { kind:'answer', text, sources } | { kind:'question', text, card, sources }.
 * One agreeing value = an answer with numbered citations. Disagreeing values (and no recorded decision) = a question card; never a pick.
 */
export function kbAnswer(w: any, question: any) {
  const hit = matchFacts(w, question);
  if (!hit.length) return null;
  const keys: string[] = [...new Set<string>(hit.map((f: any) => f.key))];
  const lines: string[] = [], sources: any[] = [], cards: any[] = [];
  for (const key of keys) {
    const fs = hit.filter((f: any) => f.key === key), c = conflicts(w).find(x => x.key === key);
    const note = (f: any) => { sources.push({ n: sources.length + 1, factId: f.id, cite: citeText(f) }); return `[${sources.length}]`; };
    if (c && c.decision) {
      const f = byId(w.facts, c.decision.factId); lines.push(`${f.label}: ${f.value} ${note(f)} (settled by ${c.decision.by}; other versions stay on record)`);
    } else if (c) {
      lines.push(`${fs[0].label} is not settled: ` + c.versions.map((v: any) => { const f = byId(w.facts, v.factId); return `${v.value} ${note(f)}`; }).join(' versus ') + '.');
      cards.push({ id: 'kb:' + key, question: c.question, options: c.versions.map((v: any) => ({ id: v.factId, label: `${v.value} (${v.label})`, recommended: false, factId: v.factId })), conflictKey: key });
    } else { const f = fs[0]; lines.push(`${f.label}: ${f.value} ${note(f)}`); }
  }
  return cards.length ? { kind: 'question', text: lines.join('\n'), card: cards[0], sources } : { kind: 'answer', text: lines.join('\n'), sources };
}

// ---------------------------------------------------------------- persistence
export function loadWiki(storage?: any) {
  try { const raw = (storage || globalThis.localStorage).getItem(KEY); const w = raw ? JSON.parse(raw) : null; if (w && w.v === 1 && Array.isArray(w.pages)) return w; } catch { /* corrupt or blocked: start fresh */ }
  return newWiki();
}
export function saveWiki(w: any, storage?: any) { try { (storage || globalThis.localStorage).setItem(KEY, JSON.stringify(w)); return true; } catch { return false; } }
