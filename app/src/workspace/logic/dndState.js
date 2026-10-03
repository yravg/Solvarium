// What is being dragged right now. A browser exposes a drag's data only at the drop, so the source (a row, a resource chip) says what it is
// at dragstart and the drag layer (workspace/quick/DndLayer.jsx) reads it on every dragover to preview the result before the drop.
//   { kind: 'rows', ids: ['A8'] }   { kind: 'res', resId: 'PIL', units: 1 }
// Pure JS: the store is a plain object with subscribe, node tests set and clear it.
export function createDnd() {
  let cur = null, ver = 0;
  const subs = new Set();
  const emit = () => { ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } }); };
  return {
    current: () => cur,
    set(d) { cur = d || null; emit(); },
    clear() { if (cur) { cur = null; emit(); } },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}
let shared = null;
export const getDnd = () => shared || (shared = createDnd());
