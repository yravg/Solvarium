// Discoverability (U12): tips that never block, tooltips that show the shortcut, empty states that offer the next step, the F1 help
// target, and the role-aware onboarding checklist. Pure: node tests drive it with plain objects.
import { canon, formatCombo } from './keys.js';

// ---------- tips: one at a time, in a strip chip, remembered when dismissed ----------
// cmd = the command whose shortcut the tip names (read from the registry, never typed here).
export const TIPS = [
  { id: 'palette', cmd: 'palette' },
  { id: 'overlay', cmd: 'shortcut-overlay' },
  { id: 'goto', cmd: 'goto' },
  { id: 'multisel', cmd: null },
  { id: 'context', cmd: null },
  { id: 'preset', cmd: null },
  { id: 'focus', cmd: 'focus-mode' },
];
export const nextTip = (dismissed = [], tips = TIPS) => tips.find(t => !dismissed.includes(t.id)) || null;

// ---------- tooltips with the shortcut ----------
// A control's tooltip + its shortcut: "Level (Ctrl+F9)". Idempotent: a tooltip that already carries the key is returned as it is.
export function withShortcut(title, keys, platform = 'win') {
  const t = String(title || '').trim(), k = (keys || []).map(x => formatCombo(x, platform)).filter(Boolean)[0];
  if (!k) return t;
  if (t.includes(k)) return t; // already names the key
  return t ? t + ' (' + k + ')' : k;
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Header and view buttons whose text names a command: normalised visible text / title -> command id. Built from the registry labels
// plus the short names the buttons use ("Level", "Undo", "Optimize").
export function tooltipIndex(cmds, aliases = {}) {
  const m = new Map();
  for (const c of cmds) if (c.kind === 'cmd' && c.keys && c.keys.length && (c.run || c.owner)) m.set(norm(c.label), c.id);
  for (const [k, id] of Object.entries(aliases)) m.set(norm(k), id);
  return m;
}
export const TOOLTIP_ALIASES = { 'level airl': 'level', 'level now': 'level', 'level': 'level', 'undo': 'undo', 'find': 'find', 'project window': 'project-window', 'back to cpm': 'cpm', 'save version': 'save-version', 'import file': 'open-file', 'help': 'help' };

// ---------- empty states ----------
// kind -> { title, body, actions } keys (ws.dc.es_<kind>_*); active = the open project is in that state now.
export const EMPTY_KINDS = ['resources', 'baseline', 'risks'];
export function probeEmpty(p, extra = {}) {
  const ext = (p && p.ext) || {};
  return {
    resources: !!p && (p.resources || []).length === 0,
    baseline: !extra.baseline,
    risks: !('F43' in ext || 'F60' in ext || 'F66' in ext),
  };
}

// ---------- the F1 help target ----------
// ctx = { label, tab, featureId }: what the user pointed at. guides = parsed guides (help/guides.js loadGuides). Returns the card model.
export function helpTarget(ctx, guides, tabGuide) {
  const label = String(ctx.label || '').trim();
  const words = norm(label).split(' ').filter(w => w.length > 2);
  let best = null;
  for (const g of guides) for (const s of g.sections) {
    const hay = norm(s.title + ' ' + s.body);
    const score = words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) * 2 + (norm(s.title) && words.some(w => norm(s.title).includes(w)) ? 3 : 0);
    if (score > (best ? best.score : 0)) best = { score, guide: g, section: s };
  }
  const fallback = tabGuide ? guides.find(g => g.id === tabGuide) : null;
  const hit = best && best.score >= 2 ? best : fallback ? { guide: fallback, section: fallback.sections[0] || null, score: 0 } : null;
  return {
    label: label || null, tab: ctx.tab || null, featureId: ctx.featureId || null,
    guideId: hit ? hit.guide.id : null, guideTitle: hit ? hit.guide.title : null,
    sectionId: hit && hit.section ? hit.section.id : null, sectionTitle: hit && hit.section ? hit.section.title : null,
    snippet: hit && hit.section ? hit.section.body.split(/\n+/).filter(Boolean).slice(0, 2).join(' ').slice(0, 280) : '',
  };
}

// ---------- the role-aware onboarding checklist ----------
// ids: palette (opened the command palette), hotkeys (looked at the shortcuts), preset (applied a workspace preset), import / level /
// optimize / agent (the first-steps flags the Get started panel keeps), version (saved a version).
export const CHECKLIST = {
  planner: ['import', 'level', 'optimize', 'palette', 'preset', 'hotkeys'],
  admin: ['import', 'level', 'palette', 'preset', 'hotkeys', 'version'],
  viewer: ['palette', 'hotkeys', 'preset'],
};
export function checklistState(role, flags = {}, onboardingDone = {}) {
  const ids = CHECKLIST[role] || CHECKLIST.planner;
  const items = ids.map(id => ({ id, done: !!(flags[id] || onboardingDone[id]) }));
  return { items, done: items.filter(i => i.done).length, total: items.length };
}

export const canonKeys = (keys) => (keys || []).map(canon).filter(Boolean);

// ---------- first-steps flags (what the user has tried), per browser ----------
export const FLAGS_KEY = 'airl.ws.U12.flags';
export function readFlags(st = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { const v = JSON.parse(st && st.getItem(FLAGS_KEY)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export function tickFlag(id, st = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  const f = readFlags(st);
  if (f[id]) return false;
  try { st.setItem(FLAGS_KEY, JSON.stringify({ ...f, [id]: new Date().toISOString() })); return true; } catch { return false; }
}
