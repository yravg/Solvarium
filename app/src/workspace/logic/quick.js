// The quick-access overlays as one tiny store (palette, shortcut overlay, go to, find, context menu, focus mode, hints): a command
// opens an overlay without a reference to React, the QuickAccess component renders what the store says. Pure JS, node-testable.
//   quick.open('palette' | 'overlay' | 'goto' | 'find')   quick.close()   quick.toggle(name)   quick.get().open
//   quick.menu({ x, y, items })  a context menu at a point (items: logic/contextMenu.js shape)   quick.closeMenu()
//   quick.focus(on)  quick.get().focusMode        quick.find({ q, i })  the Find bar state (query, current match)
//   quick.chromeMin(on)  hides the title row (brand, project pill, Level); the tab row stays
import { bestEffort } from '../../util/safe.js';

const OVERLAYS = ['palette', 'overlay', 'goto', 'find', 'help'];
export const FOCUS_KEY = 'airl.ws.focus.v1';
export const CHROME_KEY = 'airl.ws.chromeMin.v1';

const readFlag = (store, key) => { try { return !!(store && store.getItem(key) === '1'); } catch { return false; } };
const writeFlag = (store, key, v) => { try { if (store) store.setItem(key, v ? '1' : '0'); } catch (e) { bestEffort('private mode: the flag lasts this visit')(e); } };
const defaultStore = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export function createQuick(opts = {}) {
  const persist = !!opts.persist;
  const store = persist ? (opts.storage || defaultStore()) : null;
  let s = { open: null, menu: null, focusMode: persist && readFlag(store, FOCUS_KEY), chromeMin: persist && readFlag(store, CHROME_KEY), mtOpen: null, note: null, helpCtx: null, find: { q: '', repl: '', scope: 'both', restrict: 'none', caseSensitive: false, i: 0, dir: 'fwd', from: 'all', cur: null, showRepl: false, showAll: false }, rev: 0 };
  const subs = new Set();
  const set = (patch) => { s = { ...s, ...patch, rev: s.rev + 1 }; subs.forEach(f => { try { f(); } catch (e) { bestEffort('a bad listener never breaks the others')(e); } }); };
  return {
    hooks: {}, // set by QuickAccess: ctx() -> { cmds, app, keymap, platform }, rowMenuAt(app), findStep(dir)
    get: () => s,
    open(name) { if (OVERLAYS.includes(name)) set({ open: name, menu: null }); },
    close() { if (s.open || s.menu) set({ open: null, menu: null }); },
    toggle(name) { if (s.open === name) set({ open: null }); else if (OVERLAYS.includes(name)) set({ open: name, menu: null }); },
    menu(m) { set({ menu: m && m.items && m.items.length ? { x: m.x || 0, y: m.y || 0, items: m.items, title: m.title || '' } : null }); },
    closeMenu() { if (s.menu) set({ menu: null }); },
    focus(on) { const v = on == null ? !s.focusMode : !!on; if (v !== s.focusMode) { writeFlag(store, FOCUS_KEY, v); set({ focusMode: v }); } },
    chromeMin(on) { const v = on == null ? !s.chromeMin : !!on; if (v !== s.chromeMin) { writeFlag(store, CHROME_KEY, v); set({ chromeMin: v }); } },
    // ask the mini toolbar to open one of its popovers ('duration' | 'delay' | 'assign'); null clears the request
    mt(name) { set({ mtOpen: name || null }); },
    // a short-lived note with its own undo ({ label, run }) shown in the strip; null clears it
    undoNote(n) { set({ note: n || null }); },
    // F1: the contextual help card for what the user pointed at ({ label, tab, featureId })
    help(ctx) { set({ open: 'help', helpCtx: ctx || {}, menu: null }); },
    find(patch) { set({ find: { ...s.find, ...patch } }); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => s.rev,
  };
}

let shared = null;
export const getQuick = () => shared || (shared = createQuick({ persist: true }));
