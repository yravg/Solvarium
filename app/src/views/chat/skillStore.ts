// @ts-nocheck
import { PRESETS } from '../../agent/presets.ts'; // F206 Skills: the one client copy of the skill-list settings and own skills, shared by the Home skills menu (SkillMenu.tsx), the Skills health screen (F206Window.jsx) and the composer (prepareAuto). Signed in: GET / PUT /api/skills and /api/skills/own (server/skills.mjs, Rust routes/skills.rs). No server or signed out: the same data on this device only (localStorage).
import * as S from '../../workspace/logic/skillGroups.ts';
import { bestEffort } from '../../util/safe.ts';
import { isStandaloneServer } from '../../util/serverCaps.ts';

const KEY = 'solv.skills.v1';
let state = { ready: false, remote: false, prefs: S.cleanPrefs({}), own: [], error: null };
const subs = new Set();
const emit = () => subs.forEach(f => f(state));
const set = (patch) => { state = { ...state, ...patch }; emit(); };

const readLocal = () => {
  try { const j = JSON.parse(globalThis.localStorage.getItem(KEY) || '{}'); return { prefs: S.cleanPrefs(j.prefs), own: Array.isArray(j.own) ? j.own.filter(s => s && S.ID_RE.test(s.id)) : [] }; }
  catch { return { prefs: S.cleanPrefs({}), own: [] }; }
};
const writeLocal = () => { try { globalThis.localStorage.setItem(KEY, JSON.stringify({ prefs: state.prefs, own: state.own })); } catch (e) { bestEffort('skills: this device has no storage')(e); } };

async function api(method, path, body) {
  const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status });
  return j;
}

let loading = null;
export function loadSkills(force = false) {
  if (loading && !force) return loading;
  loading = isStandaloneServer()
    .then(standalone => {
      if (standalone) { set({ ready: true, remote: false, ...readLocal(), error: null }); return; }
      return api('GET', '/api/skills')
        .then(j => { if (!j || typeof j.prefs !== 'object' || !Array.isArray(j.own)) throw new Error('no skills server'); set({ ready: true, remote: true, prefs: S.cleanPrefs(j.prefs), own: j.own, error: null }); });
    })
    .catch(() => set({ ready: true, remote: false, ...readLocal(), error: null }));
  return loading;
}
export const getSkills = () => state;
export function subscribe(f) { subs.add(f); return () => subs.delete(f); }

export const allOf = (s = state) => S.allSkills(PRESETS, s.own); // every skill: the presets, then own skills

export async function savePrefs(next) {
  const prefs = S.cleanPrefs(next);
  set({ prefs });
  if (!state.remote) { writeLocal(); return prefs; }
  try { const j = await api('PUT', '/api/skills', prefs); set({ prefs: j.prefs, error: null }); return j.prefs; }
  catch (e) { set({ error: e.message }); throw e; }
}

export async function createSkill(draft) { // a new own skill; refusals keep the server's words (409 name taken)
  if (state.remote) {
    const row = await api('POST', '/api/skills/own', draft);
    set({ own: [...state.own, row] }); return row;
  }
  const name = String(draft.name || '').trim(), description = String(draft.description || '').trim(), body = String(draft.body || '').trim(), id = S.slugId(name);
  if (!id || name.length > S.LIMITS.name) throw Object.assign(new Error('Name the skill: 1 to 60 characters with a letter or digit.'), { status: 400 });
  if (!description || description.length > S.LIMITS.description) throw Object.assign(new Error('Say what the skill does: 1 to 300 characters.'), { status: 400 });
  if (body.length > S.LIMITS.body) throw Object.assign(new Error('The instructions may have at most 8000 characters.'), { status: 400 });
  if (S.BUILTIN_IDS.includes(id)) throw Object.assign(new Error('A built-in skill already has this name.'), { status: 409 });
  if (state.own.some(s => s.id === id)) throw Object.assign(new Error('You already have a skill with this name.'), { status: 409 });
  if (state.own.length >= S.LIMITS.own) throw Object.assign(new Error('At most 50 own skills.'), { status: 400 });
  const at = new Date().toISOString(), row = { id, name, description, body, createdAt: at, updatedAt: at };
  set({ own: [...state.own, row] }); writeLocal(); return row;
}
export async function updateSkill(id, draft) {
  if (state.remote) { const row = await api('PUT', '/api/skills/own/' + encodeURIComponent(id), draft); set({ own: state.own.map(s => (s.id === id ? row : s)) }); return row; }
  const row = { ...state.own.find(s => s.id === id), name: String(draft.name || '').trim(), description: String(draft.description || '').trim(), body: String(draft.body || '').trim(), updatedAt: new Date().toISOString() };
  set({ own: state.own.map(s => (s.id === id ? row : s)) }); writeLocal(); return row;
}
export async function removeSkill(id) {
  if (state.remote) await api('DELETE', '/api/skills/own/' + encodeURIComponent(id));
  set({ own: state.own.filter(s => s.id !== id) }); if (!state.remote) writeLocal();
}

const SKILL_TEXT_MAX = 4000; // per skill in the turn context (2 skills fit well under the 24 KB context cap)
export function prepareAuto(typed) { // Auto mode for one message -> { text (the user's text, unchanged), skills [{ id, name, text }] (own skills' instructions: hidden context, never the bubble), line ("Skills used"), pick }. Built-in presets add no instructions (the agent already knows them); the used dates are saved.
  const all = allOf(), active = S.activeSkills(all, state.prefs);
  const pick = S.autoPick(typed, active);
  const line = S.usedLine(pick, all);
  set({ line }); // the "Skills used" line of the last send, kept here so it outlives a composer remount
  if (!line) return { text: typed, skills: [], line: null, pick };
  const skills = pick.load.map(id => all.find(s => s.id === id)).filter(s => s && s.own && s.body).map(s => ({ id: s.id, name: s.name, text: s.body.slice(0, SKILL_TEXT_MAX) }));
  savePrefs({ ...state.prefs, used: S.markUsed(state.prefs.used, pick.load, new Date().toISOString()) }).catch(bestEffort('skills: the used date stays on this screen'));
  return { text: typed, skills, line, pick };
}
export const skillsPrompt = (skills) => (skills || []).map(s => `### Skill: ${s.name}\n${s.text}`).join('\n\n'); // the offline Assist path's hidden block (agentChatTurns.js o.skills)
