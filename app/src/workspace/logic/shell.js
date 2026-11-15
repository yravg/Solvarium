// Project shell helpers (F02): window title, view cycling, dirty flag, selection count and the shell keyboard map. Pure.

// Spider's window title: '<View> - <code> [<version>] - <name> - There are 30 activities in the project'.
export function windowTitle({ view, code, version, name, count } = {}) {
  const parts = [];
  if (view) parts.push(view);
  if (code) parts.push(code + (version ? ' [' + version + ']' : ''));
  if (name) parts.push(name);
  if (Number.isFinite(count)) parts.push(count === 1 ? 'There is 1 activity in the project' : 'There are ' + count + ' activities in the project');
  return parts.length ? parts.join(' - ') : 'Solvarium';
}

export function cycleTab(tabs, cur, dir) {
  if (!tabs.length) return cur;
  const i = tabs.indexOf(cur);
  if (i < 0) return tabs[0];
  return tabs[(i + dir + tabs.length) % tabs.length];
}

// clean = { cutoffId, rev } when the version was opened or saved; cur = the same now.
export const isDirty = (clean, cur) => !!(clean && cur && clean.cutoffId === cur.cutoffId && clean.rev !== cur.rev);

export const selectionCount = (sel) => (sel == null || sel === '' ? 0 : Array.isArray(sel) ? sel.length : 1);

// View launchers grouped like Spider's main window (SP-04-01): main views of the app plus feature screens; a feature launcher is
// available once its descriptor is registered, otherwise listed as not available.
export const LAUNCHERS = [
  { id: 'diagrams', items: [{ tab: 'gantt', label: 'Gantt' }, { tab: 'dash', label: 'Dashboard' }, { feature: 'F55' }, { feature: 'F72' }] },
  { id: 'activities', items: [{ tab: 'data', label: 'Activities' }, { feature: 'F15' }, { feature: 'F21' }, { feature: 'F69' }] },
  { id: 'resources', items: [{ feature: 'F17' }, { feature: 'F11' }, { feature: 'F14' }, { feature: 'F51' }] },
  { id: 'cost', items: [{ feature: 'F32' }, { feature: 'F58' }, { feature: 'F73' }] },
  { id: 'calendars', items: [{ feature: 'F03' }, { feature: 'F61' }] },
  { id: 'performance', items: [{ feature: 'F34' }, { feature: 'F46' }, { feature: 'F62' }] },
];
export function launcherModel(features, catalog) {
  const fs = new Map(features.map(f => [f.id, f])), cs = new Map(catalog.map(c => [c.id, c]));
  return LAUNCHERS.map(g => ({ id: g.id, items: g.items.map(it => it.tab
    ? { key: 'tab:' + it.tab, tab: it.tab, label: it.label, available: true }
    : { key: it.feature, feature: it.feature, label: fs.has(it.feature) ? fs.get(it.feature).name : ((cs.get(it.feature) || {}).short || it.feature), available: fs.has(it.feature) }) }));
}

// Keyboard map of the shell and the window manager. Returns an action name or null.
export function matchShellKey(e) {
  const k = e.key, c = !!(e.ctrlKey || e.metaKey), a = !!e.altKey, s = !!e.shiftKey;
  if (k === 'F2' && !c && !a && !s) return 'project-window';
  if ((c && s && !a && (k === 'W' || k === 'w')) || (c && a && !s && (k === 'U' || k === 'u'))) return 'project-window'; // Ctrl+Shift+P is the command palette (KEY-002)
  if (a && s && !c && e.code && /^Digit[0-9]$/.test(e.code)) return 'group-' + (e.code === 'Digit0' ? '10' : e.code.slice(5)); // 1..9, and 0 for position 10 (Learn, ADR 0010)
  if (k === 'F6' && !a) return s || c ? 'prev-view' : 'next-view'; // Spider: Next F6, Previous Ctrl+F6 (Shift+F6 kept as the usual reverse)
  if (k === 'F11' && !c && !a && !s) return 'home';
  if (k === 'F5' && !c && !a && !s) return 'maximise-ui';
  if (c && a && !s && (k === 's' || k === 'S')) return 'save-layout';
  if (k === 'F9' && !a && !s) return c ? 'calc-level' : 'calc-cpm';
  if (k === 'F8' && !a && !s) return c ? 'calc-peaks' : 'calc-costs';
  if (c && !a && !s && (k === 's' || k === 'S')) return 'save';
  if (a && !c && k.startsWith('Arrow')) return 'snap-' + k.slice(5).toLowerCase();
  if (c && a && /^[1-9]$/.test(k)) return 'focus-' + k;
  if (a && s && k === 'Enter') return 'max';
  if (c && !a && !s && k === '\\') return 'home-pane'; // HUB-005: Ctrl+\\ shows or hides the work pane on Home
  if (k === 'Escape') return 'esc';
  return null;
}

// Ctrl+Alt+1..9 focus targets: the open windows first (reading order), then the open panels in the board's order Navigator, main view,
// Inspector, Report. panelOrder lists the open panels; focusTarget says what number n means.
export const panelOrder = ({ nav, insp, bottom } = {}) => [nav ? 'nav' : null, 'main', insp ? 'insp' : null, bottom ? 'bottom' : null].filter(Boolean);
export function focusTarget(n, windowKeys, panels) {
  if (n < 1) return null;
  if (n <= windowKeys.length) return { kind: 'win', key: windowKeys[n - 1] };
  const id = panels[n - windowKeys.length - 1];
  return id ? { kind: 'panel', id } : null;
}

// Esc closes the topmost floating window (owner ask, 14 Oct): the key of the visible float group with the highest z, or null when none is open.
// Docked groups never; a minimised float is not on screen, so it is skipped.
export function topFloatKey(ws) {
  const fl = ((ws && ws.groups) || []).filter(g => g.mode === 'float' && !g.min).sort((a, b) => b.z - a.z);
  return fl[0] ? fl[0].active : null;
}
// true when something at the focus owns Esc first: a text field, a menu / list box, a modal (the window frames are role=dialog without aria-modal)
export function escOwned(el) {
  if (!el || !el.tagName) return false;
  const t = String(el.tagName).toUpperCase();
  if (t === 'TEXTAREA' || t === 'SELECT' || (t === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color'].includes(String(el.type || '').toLowerCase())) || el.isContentEditable) return true;
  return !!(el.closest && el.closest('[role="menu"],[role="listbox"],[role="combobox"],[aria-modal="true"]'));
}
