// Chat sessions for the scheduling agent: local-first, one JSON array under one key.
// A session is { id, title, project, version, preset, created, updated, turns, tags?, forkOf?, status?, pinned?, paneTabs?, outputs?, changes? }
// where turns are the agent messages exactly as App keeps them in state.agent.msgs.
import { STORAGE_KEYS } from '../ids.js';
const KEY = STORAGE_KEYS.sessions;
const MAX = 200;
const DAY = 86400000;

// AST-012: tags of a thread, typed as one comma-separated field: lower case, no duplicates, 24 characters each, 8 at most.
export const parseTags = (text) => [...new Set(String(text || '').split(',').map(x => x.trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, 8);

export function createSessions(storage, now = () => Date.now()) {
  const read = () => { try { return JSON.parse(storage.getItem(KEY) || '[]') || []; } catch { return []; } };
  const write = (list) => { try { storage.setItem(KEY, JSON.stringify(list.sort((a, b) => b.updated - a.updated).slice(0, MAX))); return true; } catch { return false; } };
  const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 6);
  return {
    list: () => read().sort((a, b) => b.updated - a.updated),
    get: (id) => read().find(s => s.id === id) || null,
    create({ project = '', version = '', preset = null } = {}) {
      const s = { id: uid(), title: '', project, version, preset, created: now(), updated: now(), turns: [] };
      write([s, ...read()]);
      return s;
    },
    save(id, turns) {
      const list = read(); const s = list.find(x => x.id === id); if (!s) return null;
      s.turns = turns; s.updated = now();
      const first = turns.find(t => t.role === 'user');
      if (!s.named) s.title = (first ? (s.preset ? s.preset + ': ' : '') + String(first.text).slice(0, 60) : turns.some(t => t.generated === 'insights') ? 'Insights' : '') + (s.forkOf ? ' (fork)' : ''); // 'Insights' = a chat the dock started with generated insights (agent/insights.js); a fork stays marked (fork())
      return write(list) ? s : null;
    },
    setTags(id, text) {
      const list = read(); const s = list.find(x => x.id === id); if (!s) return null;
      s.tags = parseTags(text);
      return write(list) ? s : null;
    },
    // home-hub SES-008: the Session rail's own fields (additive; workspace/logic/sessionRail.js `migrate` reads old records); `updated` stays
    patch(id, fields) {
      const list = read(); const s = list.find(x => x.id === id); if (!s) return null;
      for (const k of ['status', 'pinned', 'paneTabs', 'outputs', 'changes', 'archived', 'project', 'version']) if (fields && k in fields) s[k] = fields[k]; // project / version: WF-T07 retag (state/agent.js agentSessionRetag)
      return write(list) ? s : null;
    },
    // chat-shell CHS-003: Rename from the Home row menu; a named title survives later saves, a blank name goes back to the first question
    rename(id, title) {
      const list = read(); const s = list.find(x => x.id === id); if (!s) return null;
      const t = String(title || '').trim().slice(0, 120);
      if (t) { s.title = t; s.named = true; } else { delete s.named; const first = (s.turns || []).find(x => x.role === 'user'); s.title = first ? String(first.text).slice(0, 60) : ''; }
      return write(list) ? s : null;
    },
    fork(id, until) {
      const src = read().find(x => x.id === id); if (!src) return null;
      const s = { ...src, id: uid(), title: (src.title || 'chat') + ' (fork)', created: now(), updated: now(), turns: src.turns.slice(0, until + 1), forkOf: id };
      write([s, ...read()]);
      return s;
    },
    remove: (id) => write(read().filter(s => s.id !== id)),
  };
}

// home-hub SES-009: two devices write the one session list of an organisation (projects/remoteStorage.js). Merged three ways by id against
// `prior` (the list this device read): a session added on either side stays; a delete holds unless the other side changed that session;
// a session both changed keeps the newer `updated` (a tie keeps mine). Newest first, capped as the store is.
export function mergeSessionLists(prior, mine, theirs) {
  const map = (l) => new Map((Array.isArray(l) ? l : []).filter(s => s && s.id).map(s => [s.id, s]));
  const P = map(prior), M = map(mine), T = map(theirs), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = [];
  for (const id of new Set([...M.keys(), ...T.keys()])) {
    const p = P.get(id), m = M.get(id), t = T.get(id);
    if (m && t) out.push(same(m, p) ? t : same(t, p) ? m : (t.updated || 0) > (m.updated || 0) ? t : m);
    else if (m) { if (!p || !same(m, p)) out.push(m); } // they deleted it: gone unless I changed it
    else if (!p || !same(t, p)) out.push(t); // I deleted it: gone unless they changed it
  }
  return out.sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, MAX);
}
const parseList = (text) => { try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; } catch { return []; } };
export const mergeSessionText = (prior, mine, theirs) => JSON.stringify(mergeSessionLists(prior === undefined ? [] : parseList(prior), parseList(mine), parseList(theirs)));

export const providerOf =(s) => ((s.turns || []).some(t => /^llm/.test(t.mode || '')) ? 'llm' : 'rules');

export function bucketSessions(list, query = '', now = Date.now()) {
  const f = String(query).trim().toLowerCase();
  const hit = (s) => !f || (s.title || '').toLowerCase().includes(f) || (s.turns || []).some(t => String(t.text || '').toLowerCase().includes(f))
    || (s.tags || []).some(x => x.includes(f.replace(/^#/, '')));
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const groups = [['Today', t0], ['Yesterday', t0 - DAY], ['Last 7 days', t0 - 7 * DAY], ['Older', -Infinity]].map(([label, from]) => ({ label, from, items: [] }));
  for (const s of list) if (hit(s)) groups.find(g => s.updated >= g.from).items.push(s);
  return groups.filter(g => g.items.length);
}

// Assist / dock history: archived chats leave the date groups (Home contract). A search still finds them in those groups.
export function historySections(list, query = '', now = Date.now()) {
  if (String(query || '').trim()) return bucketSessions(list, query, now);
  const live = (list || []).filter(s => !s.archived);
  const archived = (list || []).filter(s => s.archived);
  const groups = bucketSessions(live, '', now);
  if (archived.length) groups.push({ label: 'Archived', items: archived, collapsed: true });
  return groups;
}

export function agoLabel(ms, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}

// T-61-05: the analysis answers a session holds, each with its record (module, revision, data date, parity,
// activity IDs, headline) and the source chips it was shown with.
export const analysisAnswers = (s) => ((s && s.turns) || []).filter(t => t.role === 'agent' && t.record).map(t => ({ ...t.record, refs: t.refs || [] }));
