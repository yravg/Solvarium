import { PRESETS } from '../../agent/presets.js'; // F206 Skills (port of Clausarium F306): the pure part behind the Home skills list (views/chat/SkillMenu.jsx) and the Skills health screen (windows/F206Window.jsx). Server twins: server/skills.mjs (Node) and engine-rs/.../routes/skills.rs (Rust) store the prefs and own skills; they clean prefs with the same rules as cleanPrefs here. prefs = { mode: 'auto' | 'manual', off: [id], groups: [{ name, ids, template? }], used: [{ id, at }] } skill = { id, name, description, body?, own }   (presets map label -> name, hint -> description)

export const BUILTIN_IDS = PRESETS.map(p => p.id);
export const MODES = ['auto', 'manual'];
export const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
export const LIMITS = { off: 200, groups: 30, groupIds: 60, used: 100, groupName: 60, own: 50, name: 60, description: 300, body: 8000 };
export const STALE_DAYS = 90, ALIKE = 0.6;

const str = (v) => (typeof v === 'string' ? v : '');
const isoOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(s);

export function slugId(s) {
  return str(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

const ids = (list, max) => {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) if (typeof v === 'string' && ID_RE.test(v) && !out.includes(v) && out.length < max) out.push(v);
  return out;
};

export function cleanPrefs(p) { // prefs as stored: unknown keys dropped, bad ids dropped, Auto the default mode
  p = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  const groups = [];
  for (const g of Array.isArray(p.groups) ? p.groups : []) {
    if (!g || typeof g !== 'object' || groups.length >= LIMITS.groups) continue;
    const name = str(g.name).trim().slice(0, LIMITS.groupName), gi = ids(g.ids, LIMITS.groupIds);
    if (!name || !gi.length || groups.some(x => x.name.toLowerCase() === name.toLowerCase())) continue;
    const row = { name, ids: gi };
    if (STARTER_GROUPS.some(s => s.key === g.template)) row.template = g.template;
    groups.push(row);
  }
  const used = [];
  for (const u of Array.isArray(p.used) ? p.used : []) {
    if (!u || typeof u !== 'object' || used.length >= LIMITS.used) continue;
    if (typeof u.id === 'string' && ID_RE.test(u.id) && isoOk(u.at) && !used.some(x => x.id === u.id)) used.push({ id: u.id, at: u.at });
  }
  return { mode: MODES.includes(p.mode) ? p.mode : 'auto', off: ids(p.off, LIMITS.off), groups, used };
}

export function allSkills(presets, own) { // the agent presets, then the user's own skills
  return [
    ...(presets || []).map(p => ({ id: p.id, name: p.label, description: p.hint || '', own: false })),
    ...(own || []).map(s => ({ id: s.id, name: s.name, description: s.description || '', body: s.body || '', own: true, createdAt: s.createdAt, updatedAt: s.updatedAt })),
  ];
}

export const STARTER_GROUPS = [ // groups
  { key: 'health', name: 'Schedule health', ids: ['dcma', 'fix-ends', 'summary'] },
  { key: 'whatif', name: 'What-if', ids: ['delay', 'accelerate', 'weather', 'weather-risk-mc', 'productivity'] },
  { key: 'paths', name: 'Critical path', ids: ['critical', 'compare', 'why-late'] },
  { key: 'plan', name: 'Planning', ids: ['lookahead', 'insert', 'level'] },
];

export function groupState(g, off) {
  const n = g.ids.filter(id => off.includes(id)).length;
  return n === 0 ? 'on' : n === g.ids.length ? 'off' : 'mixed';
}
export function toggleGroup(off, g, on) {
  return on ? off.filter(id => !g.ids.includes(id)) : [...off, ...g.ids.filter(id => !off.includes(id))];
}
export const onlyGroup = (allIds, g) => allIds.filter(id => !g.ids.includes(id)); // "Only this": every skill outside the group switched off
export const activeSkills = (all, prefs) => all.filter(s => !(prefs.off || []).includes(s.id));
export function addGroup(groups, name, gids) {
  const n = str(name).trim().slice(0, LIMITS.groupName), list = ids(gids, LIMITS.groupIds);
  if (!n || !list.length || groups.length >= LIMITS.groups || groups.some(g => g.name.toLowerCase() === n.toLowerCase())) return groups;
  return [...groups, { name: n, ids: list }];
}
export function addTemplate(groups, key, name) {
  const t = STARTER_GROUPS.find(s => s.key === key);
  if (!t) return groups;
  const next = addGroup(groups, name || t.name, t.ids);
  return next === groups ? groups : next.map((g, i) => (i === next.length - 1 ? { ...g, template: key } : g));
}
export const removeGroup = (groups, name) => groups.filter(g => g.name !== name);

const STOP = new Set('a an and are as at be by can do does for from get give how i in is it me my of on or our please show the this to up us we what when which with you your there hello hi'.split(' ')); // Auto mode: a /name wins, else BM25 over id, name and description of the active set
export function words(s) {
  return str(s).toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}
export function slashPick(text, all) {
  const m = /^\/([a-z0-9][a-z0-9-]*)/.exec(str(text).trim());
  return m && all.some(s => s.id === m[1]) ? m[1] : null;
}
export function autoPick(text, all) {
  const named = slashPick(text, all);
  if (named) return { load: [named], list: [], how: 'named' };
  const q = [...new Set(words(text))];
  if (!q.length || !all.length) return { load: [], list: [], how: 'auto' };
  const docs = all.map(s => words(s.id.replace(/-/g, ' ') + ' ' + s.name + ' ' + s.description));
  const avg = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1, N = docs.length, k1 = 1.2, b = 0.75;
  const df = (w) => docs.filter(d => d.includes(w)).length;
  const scored = all.map((s, i) => {
    const d = docs[i]; let score = 0, hit = 0;
    for (const w of q) {
      const tf = d.filter(x => x === w).length;
      if (!tf) continue;
      hit++;
      const n = df(w), idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d.length / avg));
    }
    return { id: s.id, score, hit };
  }).filter(r => r.hit >= 2).sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
  const load = [];
  if (scored[0]) {
    load.push(scored[0].id);
    if (scored[1] && scored[1].score >= 0.8 * scored[0].score) load.push(scored[1].id);
  }
  return { load, list: scored.slice(load.length, load.length + 5).map(r => r.id), how: 'auto' };
}

const norm = (s) => words(s).join(' '); // duplicates
const jacc = (a, b) => {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const x of A) if (B.has(x)) n++;
  return n / (A.size + B.size - n);
};
export function similarity(a, b) {
  if (norm(a.name) && norm(a.name) === norm(b.name)) return 1;
  return Math.round(Math.max(jacc(words(a.name), words(b.name)), jacc(words(a.description), words(b.description))) * 100) / 100;
}
export function alikeSkills(draft, all, min = ALIKE) {
  return all.map(s => ({ id: s.id, name: s.name, own: !!s.own, score: similarity(draft, s) }))
    .filter(r => r.score >= min && r.id !== draft.id).sort((x, y) => y.score - x.score).slice(0, 5);
}

export function markUsed(used, list, at) { // last used dates and the "Skills used" line
  let next = [...(used || [])];
  for (const id of list) { next = next.filter(u => u.id !== id); next.unshift({ id, at }); }
  return next.slice(0, LIMITS.used);
}
export const usedAt = (used, id) => ((used || []).find(u => u.id === id) || {}).at || null;
export function sortSkills(all, used, by) {
  const list = [...all];
  if (by === 'name') return list.sort((x, y) => x.name.localeCompare(y.name));
  if (by === 'recent') return list.sort((x, y) => String(usedAt(used, y.id) || '').localeCompare(String(usedAt(used, x.id) || '')));
  return list;
}
export function usedLine(pick, all) {
  if (!pick || !pick.load || !pick.load.length) return null;
  return { how: pick.how, names: pick.load.map(id => (all.find(s => s.id === id) || { name: id }).name) };
}

export function healthReport(all, prefs, nowMs) { // health (F206)
  const byName = new Map();
  for (const s of all) { const k = norm(s.name); if (k) byName.set(k, [...(byName.get(k) || []), s.id]); }
  const sameName = [...byName.entries()].filter(([, v]) => v.length > 1).map(([, v]) => ({ name: all.find(s => s.id === v[0]).name, ids: v }));
  const alike = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (!all[i].own && !all[j].own) continue;
    const score = similarity(all[i], all[j]);
    if (score >= ALIKE) alike.push({ a: all[i].id, b: all[j].id, score });
  }
  const cut = nowMs - STALE_DAYS * 864e5;
  const stale = all.filter(s => s.own).map(s => ({ id: s.id, name: s.name, at: usedAt(prefs.used, s.id) }))
    .filter(r => !r.at || Date.parse(r.at) < cut);
  const known = new Set(all.map(s => s.id));
  const broken = (prefs.groups || []).map(g => ({ group: g.name, ids: g.ids.filter(id => !known.has(id)) })).filter(r => r.ids.length);
  return { sameName, alike, stale, broken, issues: sameName.length + alike.length + stale.length + broken.length };
}

export function exportMarkdown(own, date) { // own skills as SKILL.md blocks, for a local download only (nothing is pushed anywhere)
  const one = (s) => str(s).replace(/\s+/g, ' ').trim();
  return `<!-- Solvarium skills export ${one(date)} -->\n` + (own || []).map(s =>
    `\n---\nname: ${s.id}\ndescription: ${one(s.description)}\n---\n\n# ${one(s.name)}\n\n${str(s.body).trim()}\n`).join('');
}
