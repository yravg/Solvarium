// Rail pins: the feature ids a user pinned to the left rail (up to 16, user-chosen order). A tiny shared store so the Project
// Window (W1, drag an entry onto the rail) and the real left rail (W2) read and write the same list without knowing each other.
//
//   const p = getPins();  p.list() -> ['F07', ...]   p.pin(id, at?)  p.unpin(id)  p.move(id, to)  p.has(id)
//   p.subscribe(fn) -> unsubscribe   p.setDragging(id|null) / p.dragging()   (an entry is being dragged: the rail shows its drop slot)
//   React: useSyncExternalStore(p.subscribe, p.version)
// Stored in localStorage 'airl.ws.pins.v1:<user>'. Pure JS (no React) so node tests use it with a memory storage.
export const PINS_MAX = 16;

export function createPins(storage, user = 'local', max = PINS_MAX) {
  const key = 'airl.ws.pins.v1:' + user;
  let list = [];
  try { const v = JSON.parse(storage && storage.getItem(key)); if (Array.isArray(v)) list = v.filter(x => typeof x === 'string').slice(0, max); } catch { /* none saved */ }
  let drag = null, ver = 0;
  const subs = new Set();
  const save = () => { try { storage && storage.setItem(key, JSON.stringify(list)); } catch { /* storage blocked: pins stay for this session */ } };
  const emit = () => { ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } }); };
  const set = (next) => { list = next.slice(0, max); save(); emit(); };
  return {
    list: () => list,
    has: (id) => list.includes(id),
    pin(id, at) {
      if (!id || list.includes(id)) return;
      const next = [...list];
      next.splice(at == null ? next.length : Math.max(0, Math.min(at, next.length)), 0, id);
      if (next.length > max) return;
      set(next);
    },
    unpin(id) { if (list.includes(id)) set(list.filter(x => x !== id)); },
    move(id, to) {
      if (!list.includes(id)) return;
      const next = list.filter(x => x !== id);
      next.splice(Math.max(0, Math.min(to, next.length)), 0, id);
      set(next);
    },
    setDragging(id) { if (drag !== id) { drag = id; emit(); } },
    dragging: () => drag,
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}

let shared = null;
// The app's one store (signed-out / local user). W2 reads the same instance.
export function getPins() {
  if (!shared) shared = createPins(typeof localStorage !== 'undefined' ? localStorage : null, 'local');
  return shared;
}
