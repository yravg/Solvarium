// A tiny event bus between the kit's commands (hotkeys, palette, menus) and its UI (go to, find bar, quick-edit popovers, palette overlay).
// Pure: the commands only say what to open; KitHost.jsx listens. A command run from a test with no listener simply does nothing.
//   kitOn(name, fn) -> off      kitEmit(name, payload)      names: 'palette' | 'goto' | 'find' | 'find-next' | 'find-prev' | 'quick' | 'rename' | 'ctxkey'
const subs = new Map();
export function kitOn(name, fn) {
  if (!subs.has(name)) subs.set(name, new Set());
  subs.get(name).add(fn);
  return () => subs.get(name).delete(fn);
}
export function kitEmit(name, payload) {
  const s = subs.get(name);
  if (!s || !s.size) return false;
  for (const f of [...s]) { try { f(payload); } catch { /* one listener failing must not stop the others */ } }
  return true;
}
