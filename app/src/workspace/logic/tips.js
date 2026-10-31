// The shared tooltip + context-menu kit (U12): ONE source for "what is this control, and what is its shortcut" and for the right-click menu
// of anything on screen. Pure: the TipLayer (quick/TipLayer.jsx) and QuickAccess read it; node tests audit it.
//
//   tooltip: after TIP_DELAY ms of hover or on keyboard focus, any control shows its name, one line of help and its shortcut. Sources, in order:
//            data-tip / data-tip-keys on the element (api.tip(text, keys) returns them), the element's title / aria-label, a window frame
//            (the feature's name, catalog description and hotkey), a Gantt row (id, name, duration), the command registry (the key of
//            "Level", "Undo" ...), else the visible text.
//   menu:    registerContextMenu(scope, items) / api.contextMenu(scope, items). scope = 'window:<featureId>' (the window's own frame and body),
//            'css:<selector>' (any element matching), or 'any'. items = [{ key, label, hint?, onClick(ctx), disabled?, reason? }] or a function
//            (ctx) => items. Every menu ends with the common group: What is this? (the help card), plus the window actions on a window.
import { formatCombo, canon } from './keys.js';
import { tr } from '../../i18n/index.js';

export const TIP_DELAY = 500;

// A control's own text often ends with its key: "Level (Ctrl+F9)", "Open (F2 or Ctrl+Shift+P)". The tooltip shows the keys as keycaps, so the name
// is returned without that trailing bracket; "Zoom (in)" is not a key and stays.
const KEY = '(?:(?:Ctrl|Alt|Shift|Cmd|Meta|Option)\\+)+[A-Za-z0-9?/]+|F\\d{1,2}|Esc|Del|Enter|\\?';
const TAIL = new RegExp('\\s*\\(\\s*(?:' + KEY + ')(?:\\s+(?:or|atau)\\s+(?:' + KEY + '))*\\s*\\)$');
export const stripKeys = (s) => String(s || '').replace(/\s+/g, ' ').replace(TAIL, '').trim();

// A feature's tooltip: its name, the catalog line and the key that opens it. A feature with no hotkey of its own is reached with the palette
// (Ctrl+K, type its name), and the tooltip says so: a shortcut is never missing.
export function featureTip(f, entry, platform = 'win') {
  const name = (f && f.name) || (entry && (entry.short || entry.name)) || '';
  const line = (entry && entry.name && entry.name !== name ? entry.name : '') || (f && f.keywords && f.keywords.length ? f.keywords.slice(0, 4).join(', ') : '');
  const own = f && f.hotkey ? canon(f.hotkey) : '';
  const keys = [own || 'Ctrl+K'];
  return { name, text: line ? name + ': ' + line : name, keys, shown: keys.map(k => formatCombo(k, platform)), viaPalette: !own };
}

// "A14 Steel frame A, 10 wd" for a Gantt / Data row.
// An aria-label on a grid, landmark or toolbar names it for screen readers; it is not a control, so hovering anywhere inside must show no tip.
const CONTAINER_ROLES = new Set(['grid', 'treegrid', 'tree', 'table', 'listbox', 'menu', 'menubar', 'tablist', 'toolbar', 'radiogroup', 'group', 'region', 'dialog', 'navigation', 'main', 'complementary']);
const CONTAINER_TAGS = new Set(['NAV', 'SECTION', 'MAIN', 'ASIDE']);
export const isLabelledContainer = (el) => {
  if (el.getAttribute('data-tip') || el.getAttribute('title')) return false;
  const role = el.getAttribute('role');
  return role ? CONTAINER_ROLES.has(role) : CONTAINER_TAGS.has(el.tagName);
};
export const rowTip = (a, unit = 'wd') => (a ? a.id + ' ' + a.name + (a.dur != null ? ', ' + a.dur + ' ' + unit : '') : '');

// ---------- the context-menu registry ----------
export function createCtxRegistry() {
  const list = []; // { scope, items }
  return {
    register(scope, items) {
      const e = { scope, items };
      list.push(e);
      return () => { const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); };
    },
    // every registered group that applies to this context: ctx = { featureId, el }
    collect(ctx) {
      const out = [];
      for (const e of list) {
        const s = e.scope;
        let hit = false;
        if (s === 'any') hit = true;
        else if (s.startsWith('window:')) hit = !!ctx.featureId && s.slice(7) === ctx.featureId;
        else if (s.startsWith('css:')) { try { hit = !!(ctx.el && ctx.el.closest && ctx.el.closest(s.slice(4))); } catch { hit = false; } }
        if (!hit) continue;
        let items = e.items;
        if (typeof items === 'function') { try { items = items(ctx); } catch { items = []; } }
        for (const it of items || []) if (it && it.label) out.push(it);
      }
      return out;
    },
    size: () => list.length,
  };
}
let shared = null;
export const getCtxRegistry = () => shared || (shared = createCtxRegistry());
export const registerContextMenu = (scope, items) => getCtxRegistry().register(scope, items);

/** api.contextMenu({ x, y, items: [{ id, label, run }] }) (the c10 kit form) -> the flat model of the shared menu */
export const menuFromItems = (items) => (items || []).filter(i => i && i.label).map(i => ({ type: 'item', key: i.id || i.label, label: i.label, hint: i.hint || '', disabled: !!i.disabled, reason: i.reason || '', run: i.run || i.onClick, ...(i.sub && i.sub.length ? { sub: menuFromItems(i.sub) } : {}) })); // sub: a nested menu (api.contextMenu items may carry one)

/** the help target of the first candidate scope that has a page of its own (data-help, data-ctx, the window, the tab); when none has, the first one's
 *  fallback (the documentation hub). `helpFor` is passed in (it is a lazy chunk). Candidates may be empty strings. */
export function pickHelp(cands, helpFor) {
  const list = cands.filter(Boolean);
  const hub = (r) => r.kind === 'window' && r.open === 'F38' && r.props && r.props.section === 'tags';
  for (const c of list) { const r = helpFor(c); if (!hub(r)) return r; }
  return helpFor(list[0] || '');
}

// The menu a right-click opens: registered items first, then (on a window) the window actions, then the common group. Returns the flat
// model ContextMenu.jsx renders: [{ type: 'head', title } | { type: 'item', key, label, hint, disabled, reason, run }].
// ctx = { app, t, featureId?, label?, cmd?, keys?, registry?, close? }; `t` = tr.
export function contextModel(ctx) {
  const { app, t, featureId, label, cmd, registry = getCtxRegistry() } = ctx;
  const out = [];
  const head = (title) => out.push({ type: 'head', title });
  const item = (key, text, run, extra = {}) => out.push({ type: 'item', key, label: text, hint: extra.hint || '', disabled: !!extra.disabled, reason: extra.reason || '', run });
  const own = registry.collect(ctx);
  if (own.length) { head(label || (featureId || t('ws.cm.here'))); for (const it of own) item(it.key || it.label, it.label, () => it.onClick && it.onClick(ctx), { hint: it.hint, disabled: it.disabled, reason: it.reason }); }
  if (cmd) {
    const st = stateOf(cmd, app);
    head(t('ws.cm.control'));
    item('run-cmd', t('ws.cm.run', { name: cmd.label }), () => cmd.run(app), { hint: ctx.keys ? ctx.keys.map(k => formatCombo(k)).join(' ') : '', disabled: !st.ok, reason: st.reason });
  }
  if (featureId) {
    head(t('ws.cm.window'));
    item('win-max', t('ws.cm.maximise'), () => { const g = groupOfFeature(app, featureId); if (g) app.wsToggleMax(g.gid); });
    for (const z of ['left', 'right', 'bottom', 'center']) item('win-dock-' + z, t('ws.win.dock_' + z), () => { const g = groupOfFeature(app, featureId); if (g) app.wsDock(g.gid, z); });
    item('win-float', t('ws.win.float'), () => { const g = groupOfFeature(app, featureId); if (g) app.wsDrop(g.gid, { kind: 'float' }); });
    item('win-close', t('ws.win.close'), () => app.wsClose(featureId));
  }
  head(t('ws.cm.help'));
  item('what-is-this', t('ws.cm.what'), () => ctx.help && ctx.help({ label: label || featureId || '', tab: app.state && app.state.tab, featureId: featureId || null }));
  return out;
}
function groupOfFeature(app, featureId) {
  const ws = app.state && app.state.ws;
  if (!ws) return null;
  const key = app.wsKeyOf ? app.wsKeyOf(featureId) : featureId;
  return ws.groups.find(g => g.keys.includes(key)) || null;
}

// Is a command available now: { ok, reason } (a command with no run is not available yet).
export function stateOf(cmd, app) {
  if (cmd.status === 'na' || !cmd.run) return cmd.owner ? { ok: true, reason: '' } : { ok: false, reason: cmd.reason || tr('ws.cmd.reason_na') };
  let why = null;
  try { why = cmd.enabled ? cmd.enabled(app) : null; } catch { why = null; }
  return why ? { ok: false, reason: why } : { ok: true, reason: '' };
}
