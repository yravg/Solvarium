// Skills (F206, the Solvarium port of Clausarium F306): each user's skill-list settings and own skills. Reference twin of
// engine-rs/crates/solvarium-server/src/routes/skills.rs; the parity gate sends app/scripts/server-rs/15-skills.mjs to both.
//
//   GET    /api/skills                                   -> { prefs, own }
//   PUT    /api/skills          { mode, off, groups, used } -> { prefs }   (cleaned like app/src/workspace/logic/skillGroups.js cleanPrefs)
//   POST   /api/skills/own      { name, description, body } -> the skill (409 when its id is a built-in skill or one of yours)
//   PUT    /api/skills/own/:id  { name, description, body } -> the skill (the id stays)
//   DELETE /api/skills/own/:id                           -> { ok: true }
//
// Who: anyone signed in, on their own rows only (another user's skill is 404). Nothing here reaches the model or a schedule; the
// client loads a skill's text into the prompt only when Auto mode or /name picks it. At most 50 own skills; prefs at most 32000 bytes.
import { HttpError } from './auth.mjs';

// the agent presets (app/src/agent/presets.js); app/scripts/test-skills-server.mjs checks this copy
export const BUILTIN_IDS = ['delay', 'accelerate', 'weather', 'weather-risk-mc', 'productivity', 'insert', 'lookahead', 'why-late', 'critical', 'dcma', 'fix-ends', 'level', 'summary', 'compare'];
const TEMPLATES = ['health', 'whatif', 'paths', 'plan'];
const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const L = { off: 200, groups: 30, groupIds: 60, used: 100, groupName: 60, own: 50, name: 60, description: 300, body: 8000, prefs: 32000 };
const str = (v) => (typeof v === 'string' ? v : '');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

export const slugId = (s) => str(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
const ids = (list, max) => {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) if (typeof v === 'string' && ID_RE.test(v) && !out.includes(v) && out.length < max) out.push(v);
  return out;
};

/** the same rules as cleanPrefs in skillGroups.js */
export function cleanPrefs(p) {
  p = obj(p) || {};
  const groups = [];
  for (const g of Array.isArray(p.groups) ? p.groups : []) {
    if (!obj(g) || groups.length >= L.groups) continue;
    const name = str(g.name).trim().slice(0, L.groupName), gi = ids(g.ids, L.groupIds);
    if (!name || !gi.length || groups.some(x => x.name.toLowerCase() === name.toLowerCase())) continue;
    const row = { name, ids: gi };
    if (TEMPLATES.includes(g.template)) row.template = g.template;
    groups.push(row);
  }
  const used = [];
  for (const u of Array.isArray(p.used) ? p.used : []) {
    if (!obj(u) || used.length >= L.used) continue;
    if (typeof u.id === 'string' && ID_RE.test(u.id) && typeof u.at === 'string' && ISO.test(u.at) && !used.some(x => x.id === u.id)) used.push({ id: u.id, at: u.at });
  }
  return { mode: p.mode === 'manual' ? 'manual' : 'auto', off: ids(p.off, L.off), groups, used };
}

/** name, description and body of a POST / PUT body, or HttpError 400 */
export function validateSkill(b) {
  b = obj(b) || {};
  const name = str(b.name).trim(), description = str(b.description).trim(), body = str(b.body).trim();
  if (!name || name.length > L.name || !slugId(name)) throw new HttpError(400, 'Name the skill: 1 to 60 characters with a letter or digit.');
  if (!description || description.length > L.description) throw new HttpError(400, 'Say what the skill does: 1 to 300 characters.');
  if (body.length > L.body) throw new HttpError(400, 'The instructions may have at most 8000 characters.');
  return { id: slugId(name), name, description, body };
}

const rowOf = (r) => ({ id: r.id, name: r.name, description: r.description, body: r.body, createdAt: r.created_at, updatedAt: r.updated_at });

export function createSkills({ db, now = () => Date.now() }) {
  const iso = () => new Date(now()).toISOString();
  const signedIn = (user) => { if (!user) throw new HttpError(401, 'Sign in first.'); };
  const one = (user, id) => db.get('SELECT id, name, description, body, created_at, updated_at FROM user_skills WHERE user_id = ? AND id = ?', user.id, id);
  const prefsOf = async (user) => {
    const r = await db.get('SELECT prefs_json FROM user_skill_prefs WHERE user_id = ?', user.id);
    let p = {}; try { p = r ? JSON.parse(r.prefs_json) : {}; } catch { p = {}; }
    return cleanPrefs(p);
  };
  return {
    async get(user) {
      signedIn(user);
      const own = await db.all('SELECT id, name, description, body, created_at, updated_at FROM user_skills WHERE user_id = ? ORDER BY created_at, id', user.id);
      return { prefs: await prefsOf(user), own: own.map(rowOf) };
    },
    async putPrefs(user, body) {
      signedIn(user);
      if (!obj(body)) throw new HttpError(400, 'Send the settings as an object.');
      const prefs = cleanPrefs(body), text = JSON.stringify(prefs);
      if (text.length > L.prefs) throw new HttpError(400, 'The settings are too large.');
      const at = iso();
      await db.run('INSERT INTO user_skill_prefs (user_id, prefs_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET prefs_json = excluded.prefs_json, updated_at = excluded.updated_at', user.id, text, at);
      return { prefs };
    },
    async create(user, body) {
      signedIn(user);
      const s = validateSkill(body);
      if (BUILTIN_IDS.includes(s.id)) throw new HttpError(409, 'A built-in skill already has this name.');
      if (await one(user, s.id)) throw new HttpError(409, 'You already have a skill with this name.');
      const n = Number((await db.get('SELECT COUNT(*) AS n FROM user_skills WHERE user_id = ?', user.id)).n);
      if (n >= L.own) throw new HttpError(400, 'At most 50 own skills.');
      const at = iso();
      await db.run('INSERT INTO user_skills (user_id, id, name, description, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', user.id, s.id, s.name, s.description, s.body, at, at);
      return rowOf(await one(user, s.id));
    },
    async update(user, id, body) {
      signedIn(user);
      if (!(await one(user, id))) throw new HttpError(404, 'Not found.');
      const s = validateSkill(body);
      await db.run('UPDATE user_skills SET name = ?, description = ?, body = ?, updated_at = ? WHERE user_id = ? AND id = ?', s.name, s.description, s.body, iso(), user.id, id);
      return rowOf(await one(user, id));
    },
    async remove(user, id) {
      signedIn(user);
      if (!(await one(user, id))) throw new HttpError(404, 'Not found.');
      await db.run('DELETE FROM user_skills WHERE user_id = ? AND id = ?', user.id, id);
      return { ok: true };
    },
  };
}

export function skillsRoutes(s) {
  const re = (x) => new RegExp('^\\/api\\/skills' + x + '$');
  const ID = '\\/own\\/([a-z0-9][a-z0-9-]{0,59})';
  return [
    ['GET', re(''), ({ user }) => s.get(user), true],
    ['PUT', re(''), ({ user, body }) => s.putPrefs(user, body), true],
    ['POST', re('\\/own'), ({ user, body }) => s.create(user, body), true],
    ['PUT', re(ID), ({ user, m, body }) => s.update(user, m[1], body), true],
    ['DELETE', re(ID), ({ user, m }) => s.remove(user, m[1]), true],
  ];
}
